// Contas de verdade: nome de usuário + senha + e-mail (com código de verificação por e-mail quando o SMTP
// está configurado). Senhas com scrypt + sal; sessões por token (vários aparelhos); limite de tentativas.
// O progresso continua ligado ao id da conta (o mesmo de antes): quem cria a conta num aparelho que já
// jogava leva junto o progresso daquele aparelho.
import crypto from 'node:crypto';
import fss from 'node:fs';
import path from 'node:path';
import { Store } from './store.js';
import { emailConfigurado, enviarEmail } from './email.js';

export const USUARIO_OK = /^[A-Za-z0-9._]{3,9}$/;
const EMAIL_OK = /^[^\s@<>()",;:]{1,64}@[^\s@<>()",;:]+\.[A-Za-z]{2,}$/;
export const MSG = {
  nomeRegra: 'Só é permitido letra, número, . e _',
  nomeTam: 'O nome precisa ter de 3 a 9 caracteres',
  nomeExiste: 'Esse nome já existe.',
  emailExiste: 'Esse e-mail já está ligado a outro nome de usuário.',
  emailRuim: 'Digite um e-mail válido',
  senhaCurta: 'A senha precisa ter pelo menos 6 caracteres',
  login: 'A senha ou o nome da conta está incorreto.',
  codigo: 'Código incorreto ou vencido.',
};
export const AVATARES = 10;

// ---------- senha ----------
export function hashSenha(senha) {
  const sal = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(senha), sal, 32, { N: 16384, r: 8, p: 1 });
  return `s1$${sal.toString('base64')}$${h.toString('base64')}`;
}
export function confereSenha(senha, guardado) {
  try {
    const [v, sal, h] = String(guardado || '').split('$'); if (v !== 's1') return false;
    const a = crypto.scryptSync(String(senha), Buffer.from(sal, 'base64'), 32, { N: 16384, r: 8, p: 1 }), b = Buffer.from(h, 'base64');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch { return false; }
}
export function mascararEmail(e) { const [u, d] = String(e).split('@'); return (u.length <= 2 ? u[0] + '*' : u[0] + '*'.repeat(Math.min(6, u.length - 2)) + u.at(-1)) + '@' + d; }
export function validarUsuario(u) {
  if (typeof u !== 'string') return MSG.nomeTam;
  if (/[^A-Za-z0-9._]/.test(u)) return MSG.nomeRegra;
  if (!USUARIO_OK.test(u)) return MSG.nomeTam;
  return null;
}

export class Contas {
  constructor(store, segredo = '', { teste = false } = {}) {
    this.store = store; this.segredo = segredo; this.teste = teste;
    this.porUsuario = new Map(); this.porEmail = new Map(); // minúsculo -> id
    this.codigos = new Map(); // chave -> { h, expira, tent, dados }
    this.falhas = new Map(); // usuário minúsculo -> { n, ate }
    this.ultimoEnvio = new Map(); // e-mail -> ms
    this.ultimoCodigo = null; // só para os testes automáticos (ABISMO_TESTE)
    // índice de nomes e e-mails a partir das contas salvas
    try {
      const dir = path.join(store.dir, 'contas');
      for (const arq of fss.readdirSync(dir)) {
        if (!arq.endsWith('.json')) continue;
        try { const r = JSON.parse(fss.readFileSync(path.join(dir, arq), 'utf8')); if (r?.conta?.usuario) this.indexar(r.conta); } catch { /* arquivo ruim */ }
      }
    } catch { /* ainda não há */ }
  }
  get email() { return emailConfigurado(); }
  // pede código por e-mail? (com SMTP configurado; nos testes automáticos dá para ligar com CONTAS_CODIGO_TESTE=1)
  get comCodigo() { return this.email || process.env.CONTAS_CODIGO_TESTE === '1'; }
  indexar(conta) { this.porUsuario.set(conta.usuario.toLowerCase(), conta.id); if (conta.email) this.porEmail.set(conta.email.toLowerCase(), conta.id); }
  desindexar(conta) { if (conta.usuario && this.porUsuario.get(conta.usuario.toLowerCase()) === conta.id) this.porUsuario.delete(conta.usuario.toLowerCase()); if (conta.email && this.porEmail.get(conta.email.toLowerCase()) === conta.id) this.porEmail.delete(conta.email.toLowerCase()); }
  publica(conta) { return { usuario: conta.usuario || null, avatar: Number.isInteger(conta.avatar) ? conta.avatar : null, email: conta.email ? mascararEmail(conta.email) : null, emailOk: !!conta.emailOk, cor: conta.cor || 0 }; }

  // ---------- códigos por e-mail ----------
  async mandarCodigo(chave, email, assunto, texto, dados) {
    const agora = Date.now(), ult = this.ultimoEnvio.get(email) || 0;
    const ESPERA = +process.env.CONTAS_ESPERA_CODIGO_MS || 45_000; // um código por e-mail a cada 45 s
    if (agora - ult < ESPERA) { const s = Math.ceil((ESPERA - (agora - ult)) / 1000); throw new Error(`Espere ${s} s para pedir outro código`); }
    const codigo = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    this.codigos.set(chave, { h: Store.hash(codigo), expira: agora + 15 * 60_000, tent: 0, dados });
    this.ultimoEnvio.set(email, agora);
    if (this.teste) this.ultimoCodigo = codigo;
    if (this.email) await enviarEmail(email, assunto, texto.replace('{CODIGO}', codigo));
    else console.log(`[contas] (sem SMTP) código para ${mascararEmail(email)}: ${codigo}`);
  }
  conferirCodigo(chave, codigo) {
    const c = this.codigos.get(chave);
    if (!c || c.expira < Date.now()) { this.codigos.delete(chave); return null; }
    if (++c.tent > 5) { this.codigos.delete(chave); return null; }
    if (Store.hash(String(codigo || '').trim()) !== c.h) return null;
    this.codigos.delete(chave);
    return c.dados || {};
  }

  // ---------- cadastro ----------
  validarCadastro({ usuario, email, senha }) {
    const eu = validarUsuario(usuario); if (eu) return eu;
    if (typeof email !== 'string' || email.length > 120 || !EMAIL_OK.test(email.trim())) return MSG.emailRuim;
    if (typeof senha !== 'string' || senha.length < 6) return MSG.senhaCurta;
    if (senha.length > 72) return 'Senha longa demais';
    if (this.porUsuario.has(usuario.toLowerCase())) return MSG.nomeExiste;
    if (this.porEmail.has(email.trim().toLowerCase())) return MSG.emailExiste;
    return null;
  }
  // 1º passo: valida, e manda o código (ou cria direto, se o e-mail ainda não está configurado no servidor)
  async cadastrar(m) {
    const err = this.validarCadastro(m); if (err) return { erro: err };
    const email = m.email.trim(), dados = { usuario: m.usuario, email, senha: hashSenha(m.senha), herdar: m.herdar };
    if (!this.comCodigo) return this.criar(dados, false);
    await this.mandarCodigo('cad:' + email.toLowerCase(), email, 'DEEP LOOT — seu código de cadastro',
      `Olá, ${m.usuario}!\n\nSeu código para criar a conta no DEEP LOOT é: {CODIGO}\n\nEle vale por 15 minutos. Se não foi você, ignore este e-mail.\n\n— LDC Studio`, dados);
    return { codigo: true, email: mascararEmail(email) };
  }
  async confirmarCadastro(m) {
    const email = String(m.email || '').trim();
    const dados = this.conferirCodigo('cad:' + email.toLowerCase(), m.codigo);
    if (!dados) return { erro: MSG.codigo };
    // alguém pegou o nome/e-mail enquanto o código estava a caminho
    if (this.porUsuario.has(dados.usuario.toLowerCase())) return { erro: MSG.nomeExiste };
    if (this.porEmail.has(dados.email.toLowerCase())) return { erro: MSG.emailExiste };
    return this.criar(dados, true);
  }
  // cria a conta (ou transforma a conta anônima deste aparelho em conta com nome e senha, mantendo o progresso)
  async criar(d, emailOk) {
    let rec = null;
    if (d.herdar && typeof d.herdar.id === 'string' && typeof d.herdar.token === 'string') {
      const { id, token } = d.herdar;
      let c = await this.store.carregarConta(id, token).catch(() => null);
      // servidor reiniciou sem os arquivos: a conta antiga deste aparelho volta com o mesmo id (o progresso volta pela cópia)
      if (!c && /^[a-z0-9]{16,40}$/.test(id) && token.length >= 16 && !(await this.store.existeConta(id))) c = await this.store.recriarConta(id, Store.hash(token), d.usuario, 0);
      if (c && !c.usuario) rec = this.store.contas.get(id);
    }
    if (!rec) { const n = await this.store.criarConta(d.usuario, 0); rec = this.store.contas.get(n.id); }
    const conta = rec.conta;
    Object.assign(conta, { usuario: d.usuario, nome: d.usuario, email: d.email, emailOk, senha: d.senha, avatar: null });
    this.indexar(conta);
    const token = this.novaSessao(rec);
    await this.store.salvarConta(conta.id);
    return { ok: true, id: conta.id, token, conta: this.publica(conta) };
  }
  novaSessao(rec) {
    const token = crypto.randomBytes(24).toString('base64url');
    rec.sessoes = [...(rec.sessoes || []).slice(-7), Store.hash(token)];
    return token;
  }

  // ---------- login ----------
  async login(m) {
    const u = String(m.usuario || '').trim().toLowerCase();
    const f = this.falhas.get(u);
    if (f && f.ate > Date.now()) return { erro: `Muitas tentativas. Espere ${Math.ceil((f.ate - Date.now()) / 1000)} s.` };
    let id = this.porUsuario.get(u);
    // servidor esqueceu as contas (plano grátis sem disco): este aparelho guardava uma cópia cifrada
    if (!id && m.copia) { const c = await this.restaurar(m.copia); if (c && c.usuario.toLowerCase() === u) id = c.id; }
    const rec = id ? (await this.store.contaRec(id)) : null;
    if (!rec || !confereSenha(m.senha, rec.conta.senha)) {
      const g = this.falhas.get(u) || { n: 0, ate: 0 }; g.n++; if (g.n >= 5) { g.ate = Date.now() + 60_000 * Math.min(10, g.n - 4); }
      this.falhas.set(u, g);
      return { erro: MSG.login };
    }
    this.falhas.delete(u);
    const token = this.novaSessao(rec);
    await this.store.salvarConta(id);
    return { ok: true, id, token, conta: this.publica(rec.conta) };
  }
  async sair(id, token) { const rec = this.store.contas.get(id); if (!rec) return; const h = Store.hash(token); rec.sessoes = (rec.sessoes || []).filter((x) => x !== h); if (rec.tokenHash === h) rec.tokenHash = ''; await this.store.salvarConta(id); }

  // ---------- trocar foto, senha e nome ----------
  async avatar(conta, a) { conta.avatar = Number.isInteger(a) && a >= 0 && a < AVATARES ? a : null; await this.store.salvarConta(conta.id); return { ok: true, conta: this.publica(conta) }; }
  // com o e-mail configurado: código no e-mail; sem ele: confirma com a senha atual
  async pedirCodigo(conta, para) {
    if (!this.comCodigo) return { semEmail: true };
    if (!conta.email) return { erro: 'Esta conta não tem e-mail' };
    const oq = para === 'nome' ? 'trocar o nome de usuário' : 'trocar a senha';
    await this.mandarCodigo(`${para}:${conta.id}`, conta.email, `DEEP LOOT — código para ${oq}`,
      `Olá, ${conta.usuario}!\n\nSeu código para ${oq} no DEEP LOOT é: {CODIGO}\n\nEle vale por 15 minutos. Se não foi você, troque sua senha.\n\n— LDC Studio`, {});
    return { codigo: true, email: mascararEmail(conta.email) };
  }
  autorizar(conta, para, m) {
    if (!this.comCodigo) return confereSenha(m.senhaAtual, conta.senha);
    return !!this.conferirCodigo(`${para}:${conta.id}`, m.codigo);
  }
  async trocarSenha(conta, m, tokenAtual) {
    if (typeof m.nova !== 'string' || m.nova.length < 6) return { erro: MSG.senhaCurta };
    if (m.nova.length > 72) return { erro: 'Senha longa demais' };
    if (!this.autorizar(conta, 'senha', m)) return { erro: this.comCodigo ? MSG.codigo : 'Senha atual incorreta' };
    conta.senha = hashSenha(m.nova);
    const rec = this.store.contas.get(conta.id), h = Store.hash(tokenAtual || '');
    rec.sessoes = (rec.sessoes || []).filter((x) => x === h); rec.tokenHash = ''; // derruba os outros aparelhos
    await this.store.salvarConta(conta.id);
    return { ok: true, conta: this.publica(conta) };
  }
  async trocarNome(conta, m) {
    const err = validarUsuario(m.novo); if (err) return { erro: err };
    const dono = this.porUsuario.get(m.novo.toLowerCase());
    if (dono && dono !== conta.id) return { erro: MSG.nomeExiste };
    if (!this.autorizar(conta, 'nome', m)) return { erro: this.comCodigo ? MSG.codigo : 'Senha atual incorreta' };
    this.desindexar(conta); conta.usuario = m.novo; conta.nome = m.novo; this.indexar(conta);
    await this.store.salvarConta(conta.id);
    return { ok: true, conta: this.publica(conta) };
  }

  // ---------- cópia cifrada da conta no aparelho (o servidor grátis apaga os arquivos ao reiniciar) ----------
  chave() { return this.segredo ? crypto.createHash('sha256').update('conta:' + this.segredo).digest() : null; }
  copia(rec) {
    const k = this.chave(); if (!k || !rec?.conta?.usuario) return null;
    const c = rec.conta, dados = JSON.stringify({ v: 1, id: c.id, usuario: c.usuario, email: c.email, emailOk: !!c.emailOk, senha: c.senha, avatar: c.avatar ?? null, cor: c.cor || 0, sessoes: rec.sessoes || [], ts: Date.now() });
    const iv = crypto.randomBytes(12), cf = crypto.createCipheriv('aes-256-gcm', k, iv);
    const ct = Buffer.concat([cf.update(dados, 'utf8'), cf.final()]);
    return [iv, cf.getAuthTag(), ct].map((b) => b.toString('base64')).join('.');
  }
  async restaurar(copia) {
    const k = this.chave(); if (!k || typeof copia !== 'string' || copia.length > 8000) return null;
    let d; try {
      const [iv, tag, ct] = copia.split('.').map((s) => Buffer.from(s, 'base64'));
      const dc = crypto.createDecipheriv('aes-256-gcm', k, iv); dc.setAuthTag(tag);
      d = JSON.parse(Buffer.concat([dc.update(ct), dc.final()]).toString('utf8'));
    } catch { return null; }
    if (d?.v !== 1 || !/^[a-z0-9]{16,40}$/.test(d.id) || validarUsuario(d.usuario)) return null;
    let conta = null;
    if (await this.store.existeConta(d.id)) { conta = (await this.store.contaRec(d.id))?.conta || null; if (conta?.usuario) return conta; } // já está aqui
    if (this.porUsuario.has(d.usuario.toLowerCase()) || (d.email && this.porEmail.has(d.email.toLowerCase()))) return null; // outro pegou
    // (a conta pode ter voltado antes pela cópia de uma sala, sem nome nem senha: completa com a cópia da conta)
    if (!conta) conta = await this.store.recriarConta(d.id, '', d.usuario, d.cor);
    Object.assign(conta, { usuario: d.usuario, nome: d.usuario, email: d.email, emailOk: d.emailOk, senha: d.senha, avatar: d.avatar });
    { const rec = this.store.contas.get(d.id); rec.sessoes = [...new Set([...(rec.sessoes || []), ...(Array.isArray(d.sessoes) ? d.sessoes.slice(-8) : [])])].slice(-8); }
    this.indexar(conta); await this.store.salvarConta(d.id);
    console.log(`[contas] conta ${d.usuario} voltou pela cópia do aparelho`);
    return conta;
  }
}
