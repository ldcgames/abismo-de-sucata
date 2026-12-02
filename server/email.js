// Envio dos códigos por e-mail, de dois jeitos (sem dependências):
//  1) API HTTPS da Brevo (funciona no plano GRÁTIS do Render, que bloqueia as portas de SMTP 25/465/587):
//     BREVO_API_KEY  chave da API (brevo.com → SMTP & API → API Keys)
//     EMAIL_DE       remetente confirmado na Brevo, ex.: "DEEP LOOT <deeploot.jogo@gmail.com>"
//  2) SMTP (Gmail com senha de app, Zoho, Outlook...) — só em plano pago do Render (o grátis bloqueia SMTP).
// Variáveis do SMTP (painel do Render → Environment):
//   SMTP_HOST   ex.: smtp.gmail.com        SMTP_PORT  465 (SSL) ou 587 (STARTTLS)
//   SMTP_USER   usuário do SMTP            SMTP_PASS  senha (no Gmail: "senha de app", não a senha normal)
//   EMAIL_DE    remetente (opcional; padrão = SMTP_USER), ex.: "DEEP LOOT <deeploot.jogo@gmail.com>"
import net from 'node:net';
import tls from 'node:tls';

const smtpConfigurado = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
export function emailConfigurado() { return !!(process.env.BREVO_API_KEY && process.env.EMAIL_DE) || smtpConfigurado(); }

// "Nome <email@x>" -> { name, email }
function remetente(de) { const m = String(de).match(/^\s*(.*?)\s*<([^>]+)>\s*$/); return m ? { name: m[1] || 'DEEP LOOT', email: m[2] } : { name: 'DEEP LOOT', email: String(de).trim() }; }
async function enviarBrevo(para, assunto, texto) {
  const url = process.env.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email';
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { method: 'POST', signal: ctl.signal, headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: remetente(process.env.EMAIL_DE), to: [{ email: para }], subject: assunto, textContent: texto }) });
    if (!r.ok) throw new Error(`Brevo respondeu ${r.status}: ${(await r.text()).slice(0, 160)}`);
  } finally { clearTimeout(t); }
}

const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
const cabecalho = (s) => `=?UTF-8?B?${b64(s)}?=`;

// conversa SMTP: manda um comando e espera a resposta (com as linhas "250-..." de várias linhas)
function conversa(sock) {
  let buf = '', espera = null;
  const tentar = () => {
    if (!espera) return;
    const linhas = buf.split('\r\n'); if (linhas.length < 2) return;
    for (let i = 0; i < linhas.length - 1; i++) {
      const l = linhas[i];
      if (/^\d{3} /.test(l) || /^\d{3}$/.test(l)) { const resp = linhas.slice(0, i + 1).join('\n'); buf = linhas.slice(i + 1).join('\r\n'); const e = espera; espera = null; e(resp); return; }
    }
  };
  const ouvir = (s) => { s.on('data', (d) => { buf += d.toString('utf8'); tentar(); }); };
  ouvir(sock);
  return {
    ouvir,
    esperar: () => new Promise((r) => { espera = r; tentar(); }),
    async cmd(s, linha, ok) {
      s.write(linha + '\r\n');
      const resp = await new Promise((r) => { espera = r; tentar(); });
      if (ok && !ok.test(resp)) throw new Error(`SMTP recusou "${linha.split(' ')[0]}": ${resp.slice(0, 120)}`);
      return resp;
    },
  };
}

export async function enviarEmail(para, assunto, texto) {
  if (!emailConfigurado()) throw new Error('E-mail não configurado');
  if (process.env.BREVO_API_KEY && process.env.EMAIL_DE) return enviarBrevo(para, assunto, texto);
  const host = process.env.SMTP_HOST, porta = +process.env.SMTP_PORT || 465, user = process.env.SMTP_USER, pass = process.env.SMTP_PASS;
  const de = process.env.EMAIL_DE || `DEEP LOOT <${user}>`;
  const deEnd = (de.match(/<([^>]+)>/) || [null, de])[1];
  let sock = porta === 465 ? tls.connect({ host, port: porta, servername: host, rejectUnauthorized: process.env.SMTP_TESTE_INSEGURO !== '1' }) : net.connect({ host, port: porta });
  sock.setTimeout(15000, () => sock.destroy(new Error('SMTP: tempo esgotado')));
  const erro = new Promise((_, rej) => sock.once('error', rej));
  const fluxo = (async () => {
    let c = conversa(sock);
    const r0 = await c.esperar(); if (!/^220/.test(r0)) throw new Error('SMTP: ' + r0);
    await c.cmd(sock, 'EHLO deeploot', /^250/);
    if (porta !== 465) {
      await c.cmd(sock, 'STARTTLS', /^220/);
      sock.removeAllListeners('data');
      sock = tls.connect({ socket: sock, servername: host, rejectUnauthorized: process.env.SMTP_TESTE_INSEGURO !== '1' });
      sock.once('error', () => {});
      await new Promise((r, j) => { sock.once('secureConnect', r); sock.once('error', j); });
      c = conversa(sock);
      await c.cmd(sock, 'EHLO deeploot', /^250/);
    }
    await c.cmd(sock, 'AUTH LOGIN', /^334/);
    await c.cmd(sock, b64(user), /^334/);
    await c.cmd(sock, b64(pass), /^235/);
    await c.cmd(sock, `MAIL FROM:<${deEnd}>`, /^250/);
    await c.cmd(sock, `RCPT TO:<${para}>`, /^25[01]/);
    await c.cmd(sock, 'DATA', /^354/);
    const corpo = b64(texto).replace(/.{1,76}/g, '$&\r\n');
    const msg = [
      `From: ${de.replace(/^([^<]+)</, (_, n) => cabecalho(n.trim()) + ' <')}`, `To: <${para}>`, `Subject: ${cabecalho(assunto)}`,
      `Date: ${new Date().toUTCString()}`, `Message-ID: <${Date.now()}.${Math.random().toString(36).slice(2)}@deeploot>`,
      'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', corpo,
    ].join('\r\n');
    await c.cmd(sock, msg + '\r\n.', /^250/);
    try { sock.write('QUIT\r\n'); } catch { /* */ }
    sock.end();
  })();
  await Promise.race([fluxo, erro]);
}
