// Contas: cadastro com código por e-mail (SMTP falso local, com STARTTLS), login, nome/e-mail únicos, regras do nome,
// trocar foto/senha/nome, sair, limite de tentativas, cópia cifrada da conta e o progresso que vem junto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import tls from 'node:tls';
import WebSocket from 'ws';

const PORT = 19000 + Math.floor(Math.random() * 900);
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'deeploot-contas-'));

// ---------- SMTP falso (STARTTLS na porta 587-like) que guarda as mensagens ----------
const caixa = [];
let smtpPorta = 0;
function smtpFalso() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smtp-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem'), '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' });
  const ctx = { key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) };
  const srv = net.createServer((sock) => {
    let s = sock, buf = '', dados = false, msg = '';
    const ouvir = (x) => x.on('data', (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const l = buf.slice(0, i); buf = buf.slice(i + 2);
        if (dados) { if (l === '.') { dados = false; caixa.push(msg); msg = ''; s.write('250 OK\r\n'); } else msg += l + '\n'; continue; }
        if (/^EHLO/.test(l)) s.write('250-ola\r\n250-STARTTLS\r\n250 AUTH LOGIN\r\n');
        else if (l === 'STARTTLS') { s.write('220 vai\r\n'); sock.removeAllListeners('data'); s = new tls.TLSSocket(sock, { isServer: true, ...ctx }); ouvir(s); }
        else if (l === 'AUTH LOGIN') s.write('334 VXNlcm5hbWU6\r\n');
        else if (l === Buffer.from('usuario').toString('base64')) s.write('334 UGFzc3dvcmQ6\r\n');
        else if (l === Buffer.from('senha-app').toString('base64')) s.write('235 ok\r\n');
        else if (/^MAIL FROM/.test(l) || /^RCPT TO/.test(l)) s.write('250 ok\r\n');
        else if (l === 'DATA') { dados = true; s.write('354 manda\r\n'); }
        else if (l === 'QUIT') s.end('221 tchau\r\n');
        else s.write('500 ?\r\n');
      }
    });
    ouvir(s); s.write('220 smtp falso\r\n');
  });
  return new Promise((r) => srv.listen(0, () => { smtpPorta = srv.address().port; r(srv); }));
}
function codigoDoEmail(i = caixa.length - 1) {
  const corpo = caixa[i].split('\n\n').slice(1).join('').replace(/\s/g, '');
  return Buffer.from(corpo, 'base64').toString('utf8').match(/\b(\d{6})\b/)[1];
}

let proc, smtp;
function subir(env = {}) {
  const pr = spawn(process.execPath, ['server/server.js'], { env: { ...process.env, ABISMO_TESTE: '', CONTAS_ANONIMAS: '', PORT: String(PORT), DATA_DIR: DATA, SEGREDO: 'seg-contas', SMTP_HOST: 'localhost', SMTP_PORT: String(smtpPorta), SMTP_USER: 'usuario', SMTP_PASS: 'senha-app', SMTP_TESTE_INSEGURO: '1', CONTAS_ESPERA_CODIGO_MS: '800', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  pr.stderr.on('data', (d) => process.stderr.write(d));
  return new Promise((r) => pr.stdout.on('data', (d) => { if (String(d).includes('servidor em')) r(pr); }));
}
function cliente() {
  const ws = new WebSocket(`ws://localhost:${PORT}`), fila = [], espera = [];
  ws.on('message', (b) => { const m = JSON.parse(b); const i = espera.findIndex((w) => w.p(m)); if (i >= 0) espera.splice(i, 1)[0].r(m); else fila.push(m); });
  let req = 0;
  const api = {
    open: () => new Promise((r) => ws.once('open', r)),
    send: (m) => ws.send(JSON.stringify({ v: 1, ...m })),
    wait: (p, ms = 8000) => new Promise((res, rej) => { const i = fila.findIndex(p); if (i >= 0) return res(fila.splice(i, 1)[0]); const t = setTimeout(() => rej(new Error('timeout')), ms); espera.push({ p, r: (m) => { clearTimeout(t); res(m); } }); }),
    pedir: async (m) => { const q = ++req; api.send({ ...m, req: q }); return api.wait((x) => x.t === 'conta_res' && x.req === q); },
    close: () => ws.close(),
  };
  return api;
}

test.before(async () => { smtp = await smtpFalso(); proc = await subir(); });
test.after(() => { proc.kill(); smtp.close(); });

test('cadastro com código no e-mail, regras do nome, nome/e-mail únicos, login e senha errada', { timeout: 60000 }, async () => {
  const s = await (await fetch(`http://localhost:${PORT}/saude`)).json();
  assert.equal(s.anonimo, false); assert.equal(s.email, true);
  const a = cliente(); await a.open();
  // sem conta não joga
  a.send({ t: 'ola', id: null, token: null }); const e = await a.wait((m) => m.t === 'erro'); assert.equal(e.codigo, 'login');
  // regras do nome
  assert.match((await a.pedir({ t: 'cadastro', usuario: 'le@o', email: 'a@b.com', senha: '123456' })).erro, /letra, número, \. e _/);
  assert.match((await a.pedir({ t: 'cadastro', usuario: 'nomegrande10', email: 'a@b.com', senha: '123456' })).erro, /3 a 9/);
  assert.match((await a.pedir({ t: 'cadastro', usuario: 'leo', email: 'semarroba', senha: '123456' })).erro, /e-mail válido/);
  assert.match((await a.pedir({ t: 'cadastro', usuario: 'leo', email: 'a@b.com', senha: '123' })).erro, /6 caracteres/);
  // código vai por e-mail (SMTP com STARTTLS e AUTH LOGIN)
  const r1 = await a.pedir({ t: 'cadastro', usuario: 'Leo.R_9', email: 'Leo@Exemplo.com', senha: 'minhasenha' });
  assert.equal(r1.codigo, true, JSON.stringify(r1)); assert.match(r1.email, /^L\*+o@exemplo\.com$|^L\*+o@Exemplo\.com$/);
  assert.equal(caixa.length, 1); const cod = codigoDoEmail();
  assert.equal((await a.pedir({ t: 'cadastro_confirmar', email: 'Leo@Exemplo.com', codigo: '000000' === cod ? '111111' : '000000' })).erro, 'Código incorreto ou vencido.');
  const ok = await a.pedir({ t: 'cadastro_confirmar', email: 'Leo@Exemplo.com', codigo: cod });
  assert.equal(ok.ok, true); assert.equal(ok.conta.usuario, 'Leo.R_9'); assert.equal(ok.conta.emailOk, true); assert.equal(ok.conta.avatar, null, 'começa sem foto');
  // nome e e-mail repetidos (sem diferenciar maiúsculas)
  const b = cliente(); await b.open();
  assert.equal((await b.pedir({ t: 'cadastro', usuario: 'leo.r_9', email: 'x@y.com', senha: '123456' })).erro, 'Esse nome já existe.');
  assert.equal((await b.pedir({ t: 'cadastro', usuario: 'outro', email: 'leo@exemplo.COM', senha: '123456' })).erro, 'Esse e-mail já está ligado a outro nome de usuário.');
  // login: senha errada e nome errado dão a MESMA mensagem
  assert.equal((await b.pedir({ t: 'login', usuario: 'leo.r_9', senha: 'errada' })).erro, 'A senha ou o nome da conta está incorreto.');
  assert.equal((await b.pedir({ t: 'login', usuario: 'ninguem', senha: 'minhasenha' })).erro, 'A senha ou o nome da conta está incorreto.');
  const lg = await b.pedir({ t: 'login', usuario: 'LEO.R_9', senha: 'minhasenha' });
  assert.equal(lg.ok, true); assert.equal(lg.id, ok.id, 'mesma conta');
  // a sessão entra no mundo aberto com o nome da conta
  const c = cliente(); await c.open();
  c.send({ t: 'ola', id: lg.id, token: lg.token, nome: 'IgnorarEsteNome' }); const bv = await c.wait((m) => m.t === 'bemvindo');
  assert.equal(bv.conta.usuario, 'Leo.R_9');
  c.send({ t: 'entrar_publico' }); const sala = await c.wait((m) => m.t === 'sala');
  assert.equal(sala.perfil.nome, 'Leo.R_9');
  [a, b, c].forEach((x) => x.close());
  // senha nunca vai para o arquivo em texto puro
  const arq = fs.readFileSync(path.join(DATA, 'contas', ok.id + '.json'), 'utf8');
  assert.ok(!arq.includes('minhasenha')); assert.match(arq, /"senha":"s1\$/);
});

test('trocar foto, senha (com código) e nome (com código), sair da conta e limite de tentativas', { timeout: 60000 }, async () => {
  const a = cliente(); await a.open();
  const lg = await a.pedir({ t: 'login', usuario: 'leo.r_9', senha: 'minhasenha' });
  // outro aparelho logado
  const outro = cliente(); await outro.open(); const lg2 = await outro.pedir({ t: 'login', usuario: 'leo.r_9', senha: 'minhasenha' });
  a.send({ t: 'ola', id: lg.id, token: lg.token, soConta: true }); await a.wait((m) => m.t === 'bemvindo');
  assert.equal((await a.pedir({ t: 'conta_avatar', avatar: 7 })).conta.avatar, 7);
  // senha: precisa do código do e-mail
  await new Promise((r) => setTimeout(r, 900)); // o mesmo e-mail só recebe outro código depois de um tempo (45 s; no teste 0,8 s)
  const pc = await a.pedir({ t: 'conta_codigo', para: 'senha' }); assert.equal(pc.codigo, true, JSON.stringify(pc));
  assert.equal((await a.pedir({ t: 'conta_senha', nova: 'nova123', codigo: '999999' === codigoDoEmail() ? '888888' : '999999' })).erro, 'Código incorreto ou vencido.');
  assert.equal((await a.pedir({ t: 'conta_senha', nova: 'nova123', codigo: codigoDoEmail() })).ok, true);
  // a sessão do outro aparelho caiu; a deste continua
  const o2 = cliente(); await o2.open(); o2.send({ t: 'ola', id: lg2.id, token: lg2.token, soConta: true });
  assert.equal((await o2.wait((m) => m.t === 'bemvindo')).semConta, true);
  const aqui = cliente(); await aqui.open(); aqui.send({ t: 'ola', id: lg.id, token: lg.token, soConta: true });
  assert.equal((await aqui.wait((m) => m.t === 'bemvindo')).conta.usuario, 'Leo.R_9');
  // nome: código também
  await new Promise((r) => setTimeout(r, 900));
  assert.equal((await a.pedir({ t: 'conta_codigo', para: 'nome' })).codigo, true);
  assert.equal((await a.pedir({ t: 'conta_nome', novo: 'novo nome', codigo: codigoDoEmail() })).erro, 'Só é permitido letra, número, . e _');
  const tn = await a.pedir({ t: 'conta_nome', novo: 'Leozin', codigo: codigoDoEmail() }); assert.equal(tn.ok, true, JSON.stringify(tn));
  assert.equal((await a.pedir({ t: 'login', usuario: 'leozin', senha: 'nova123' })).ok, true);
  assert.equal((await a.pedir({ t: 'login', usuario: 'leo.r_9', senha: 'nova123' })).erro, 'A senha ou o nome da conta está incorreto.', 'o nome antigo ficou livre');
  // sair da conta derruba a sessão
  assert.equal((await a.pedir({ t: 'sair_conta' })).ok, true);
  const dep = cliente(); await dep.open(); dep.send({ t: 'ola', id: lg.id, token: lg.token, soConta: true });
  assert.equal((await dep.wait((m) => m.t === 'bemvindo')).semConta, true);
  // 5 senhas erradas seguidas: espera
  const x = cliente(); await x.open();
  for (let i = 0; i < 5; i++) await x.pedir({ t: 'login', usuario: 'leozin', senha: 'chute' + i });
  assert.match((await x.pedir({ t: 'login', usuario: 'leozin', senha: 'nova123' })).erro, /Muitas tentativas/);
  [a, outro, o2, aqui, dep, x].forEach((c) => c.close());
});

test('quem já jogava sem conta leva o progresso; servidor que esqueceu tudo devolve a conta pela cópia cifrada', { timeout: 60000 }, async () => {
  proc.kill(); await new Promise((r) => setTimeout(r, 300));
  proc = await subir({ CONTAS_ANONIMAS: '1', SMTP_HOST: '' }); // sem e-mail: cria direto (sem código)
  const a = cliente(); await a.open();
  a.send({ t: 'ola', nome: 'Antigo', cor: 2 }); const anon = await a.wait((m) => m.t === 'bemvindo');
  a.send({ t: 'entrar_publico' }); await a.wait((m) => m.t === 'sala');
  a.close(); await new Promise((r) => setTimeout(r, 300));
  const b = cliente(); await b.open();
  const cad = await b.pedir({ t: 'cadastro', usuario: 'veterano', email: 'vet@exemplo.com', senha: 'abcdef', herdar: { id: anon.id, token: anon.token } });
  assert.equal(cad.ok, true, JSON.stringify(cad)); assert.equal(cad.id, anon.id, 'a conta antiga virou a conta com senha (mesmo progresso)');
  assert.equal(cad.conta.emailOk, false, 'sem SMTP configurado: e-mail ainda não verificado');
  const copia = await b.wait((m) => m.t === 'copia_conta'); assert.ok(typeof copia.copia === 'string' && !copia.copia.includes('abcdef'));
  b.close();
  // servidor "dorme" e perde os arquivos
  proc.kill(); await new Promise((r) => setTimeout(r, 300));
  for (const f of fs.readdirSync(DATA)) fs.rmSync(path.join(DATA, f), { recursive: true, force: true });
  proc = await subir();
  const c = cliente(); await c.open();
  assert.equal((await c.pedir({ t: 'login', usuario: 'veterano', senha: 'abcdef' })).erro, 'A senha ou o nome da conta está incorreto.', 'sem a cópia o servidor não conhece');
  const adulterada = copia.copia.slice(0, -6) + 'AAAAAA';
  assert.equal((await c.pedir({ t: 'login', usuario: 'veterano', senha: 'abcdef', copia: adulterada })).erro, 'A senha ou o nome da conta está incorreto.');
  const ok = await c.pedir({ t: 'login', usuario: 'veterano', senha: 'abcdef', copia: copia.copia });
  assert.equal(ok.ok, true, JSON.stringify(ok)); assert.equal(ok.id, anon.id);
  c.close();
});

test('e-mail pela API HTTPS da Brevo (o plano grátis do Render bloqueia SMTP)', { timeout: 30000 }, async () => {
  const http = await import('node:http');
  const recebidos = [];
  const api = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { recebidos.push({ chave: req.headers['api-key'], corpo: JSON.parse(b) }); res.writeHead(201, { 'content-type': 'application/json' }); res.end('{"messageId":"x"}'); }); });
  await new Promise((r) => api.listen(0, r));
  proc.kill(); await new Promise((r) => setTimeout(r, 300));
  proc = await subir({ SMTP_HOST: '', BREVO_API_KEY: 'chave-teste', EMAIL_DE: 'DEEP LOOT <jogo@exemplo.com>', BREVO_API_URL: `http://localhost:${api.address().port}/v3/smtp/email` });
  const a = cliente(); await a.open();
  const r = await a.pedir({ t: 'cadastro', usuario: 'brevo_1', email: 'b1@exemplo.com', senha: 'abcdef' });
  assert.equal(r.codigo, true, JSON.stringify(r));
  const m = recebidos.at(-1);
  assert.equal(m.chave, 'chave-teste'); assert.deepEqual(m.corpo.sender, { name: 'DEEP LOOT', email: 'jogo@exemplo.com' }); assert.equal(m.corpo.to[0].email, 'b1@exemplo.com');
  const cod = m.corpo.textContent.match(/\b(\d{6})\b/)[1];
  assert.equal((await a.pedir({ t: 'cadastro_confirmar', email: 'b1@exemplo.com', codigo: cod })).ok, true);
  a.close(); api.close();
});
