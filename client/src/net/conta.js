// Conexão das telas de conta (entrar, criar conta, trocar foto/senha/nome, sair). Usa a mesma credencial
// (id + token da sessão) que o jogo usa para entrar nas salas.
import { serverUrl } from './net.js';

const url = () => serverUrl();
export const credKey = () => 'abismo_cred_' + url();
const copiaKey = () => 'deeploot_copia_conta_' + url();
export function lerCred() { try { return JSON.parse(localStorage.getItem(credKey()) || 'null'); } catch { return null; } }
function guardarCopia(usuario, copia) { try { const m = JSON.parse(localStorage.getItem(copiaKey()) || '{}'); m[String(usuario).toLowerCase()] = copia; localStorage.setItem(copiaKey(), JSON.stringify(m)); } catch { /* */ } }
export function copiaDe(usuario) { try { return JSON.parse(localStorage.getItem(copiaKey()) || '{}')[String(usuario || '').toLowerCase()] || null; } catch { return null; } }

export class ContaCliente {
  constructor() { this.req = 0; this.pend = new Map(); this.ws = null; this.conta = null; }
  abrir() {
    if (this.ws && this.ws.readyState <= 1) return this.pronto;
    this.ws = new WebSocket(url());
    this.pronto = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = () => rej(new Error('Não foi possível conectar ao servidor')); });
    this.ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'copia_conta') { if (this.ultimoUsuario) guardarCopia(this.ultimoUsuario, m.copia); this.copiaPendente = m.copia; return; }
      if (m.t === 'bemvindo' && this.esperaOla) { const f = this.esperaOla; this.esperaOla = null; f(m); return; }
      if (m.t === 'conta_res' && this.pend.has(m.req)) { const f = this.pend.get(m.req); this.pend.delete(m.req); f(m); return; }
      if (m.t === 'erro' && this.esperaOla) { const f = this.esperaOla; this.esperaOla = null; f({ semConta: true, erro: m.msg }); }
    };
    this.ws.onclose = () => { for (const f of this.pend.values()) f({ erro: 'Conexão perdida. Tente de novo.' }); this.pend.clear(); };
    return this.pronto;
  }
  async pedir(m) {
    await this.abrir();
    const req = ++this.req;
    return new Promise((res) => {
      const t = setTimeout(() => { this.pend.delete(req); res({ erro: 'O servidor não respondeu. Tente de novo.' }); }, 20000);
      this.pend.set(req, (r) => { clearTimeout(t); res(r); });
      this.ws.send(JSON.stringify({ ...m, req, v: 1 }));
    });
  }
  // quem está logado neste aparelho (ou semConta)
  async estado() {
    await this.abrir();
    const c = lerCred();
    const r = await new Promise((res) => { this.esperaOla = res; this.ws.send(JSON.stringify({ t: 'ola', v: 1, soConta: true, id: c?.id, token: c?.token, copiaConta: c?.usuario ? copiaDe(c.usuario) : null })); setTimeout(() => { if (this.esperaOla === res) { this.esperaOla = null; res({ erro: 'O servidor não respondeu' }); } }, 10000); });
    if (r.conta?.usuario) { this.conta = r.conta; this.ultimoUsuario = r.conta.usuario; if (this.copiaPendente) guardarCopia(r.conta.usuario, this.copiaPendente); localStorage.setItem(credKey(), JSON.stringify({ id: r.id, token: r.token, usuario: r.conta.usuario })); }
    return r;
  }
  entrouCom(r) {
    if (!r.ok) return r;
    localStorage.setItem(credKey(), JSON.stringify({ id: r.id, token: r.token, usuario: r.conta.usuario }));
    if (this.copiaPendente) guardarCopia(r.conta.usuario, this.copiaPendente);
    this.conta = r.conta; this.ultimoUsuario = r.conta.usuario;
    try { this.ws.close(); } catch { /* */ } // a próxima ação abre de novo, já com a sessão nova
    return r;
  }
  async cadastrar(usuario, email, senha) {
    const c = lerCred(); this.ultimoUsuario = usuario;
    return this.entrouCom(await this.pedir({ t: 'cadastro', usuario, email, senha, herdar: c && !c.usuario ? { id: c.id, token: c.token } : null }));
  }
  async confirmar(email, codigo) { return this.entrouCom(await this.pedir({ t: 'cadastro_confirmar', email, codigo })); }
  async login(usuario, senha) { this.ultimoUsuario = usuario; return this.entrouCom(await this.pedir({ t: 'login', usuario, senha, copia: copiaDe(usuario) })); }
  // as próximas precisam da sessão: faz o "ola" antes
  async logado(m) { const e = await this.estado(); if (!e.conta?.usuario) return { erro: 'Entre na sua conta de novo' }; const r = await this.pedir(m); if (r.conta) this.conta = r.conta; return r; }
  avatar(a) { return this.logado({ t: 'conta_avatar', avatar: a }); }
  pedirCodigo(para) { return this.logado({ t: 'conta_codigo', para }); }
  trocarSenha(nova, codigo, senhaAtual) { return this.logado({ t: 'conta_senha', nova, codigo, senhaAtual }); }
  async trocarNome(novo, codigo, senhaAtual) { const r = await this.logado({ t: 'conta_nome', novo, codigo, senhaAtual }); if (r.ok) { const c = lerCred(); localStorage.setItem(credKey(), JSON.stringify({ ...c, usuario: novo })); } return r; }
  async sair() { try { await this.logado({ t: 'sair_conta' }); } catch { /* */ } localStorage.removeItem(credKey()); this.conta = null; try { this.ws.close(); } catch { /* */ } }
}
