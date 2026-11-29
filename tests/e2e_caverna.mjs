// Caverna do boss com dois jogadores no servidor de verdade: canos → parkour + 2 botões → 5 foguetes → boss → prêmio e estátua.
// O parkour é feito pulando de verdade (física normal do boneco), para provar que dá para subir.
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const base = process.env.BASE || 'http://localhost:8090/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const A = await (await browser.newContext({ viewport: { width: 900, height: 560 } })).newPage();
const B = await (await browser.newContext({ viewport: { width: 900, height: 560 } })).newPage();
const erros = []; for (const [n, p] of [['A', A], ['B', B]]) p.on('pageerror', (e) => erros.push(n + ': ' + e.message));
let ok = 0, falhas = 0; const check = (c, nome, extra = '') => { if (c) { ok++; console.log('  ✔', nome, extra); } else { falhas++; console.log('  ✘', nome, extra); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pronto = (p) => p.waitForFunction(() => window.__jogo?.me && window.__jogo.t > 0, null, { timeout: 150000 });
await A.goto(base + '?q=0&semdesenho'); await A.fill('#nome', 'Ana');
await A.waitForFunction(() => !document.getElementById('btSalas').disabled && /online/.test(document.getElementById('srvStatus').textContent), null, { timeout: 15000 });
await A.click('#btSalas'); await A.waitForFunction(() => !/Carregando/.test(document.getElementById('salasLista').textContent)); await A.click('#btCriar'); await pronto(A);
const code = await A.evaluate(() => __jogo.net.code);
await B.goto(base + `?q=0&semdesenho&sala=${code}`); await B.fill('#nome', 'Beto');
await B.waitForFunction((c) => document.getElementById('codigo').value === c, code); await B.click('#cores button:nth-child(2)'); await B.click('#btEntrar'); await pronto(B);
for (const P of [A, B]) await P.evaluate(async () => { window.__W = await import('/shared/world.js'); window.__C = await import('/shared/caverna.js'); });
await sleep(800);
// ---- ajudantes (rodam dentro da página)
const H = `
  window.__tele = async (u, v, y) => { const g = __jogo; g.net.enviar({ t: 'teste_caverna', tele: true }); await new Promise((r) => setTimeout(r, 250)); const [x, z] = __W.cavXZ(u, v); g.me.modo = 'terra'; g.me.pos = [x, y ?? g.groundAt(x, z), z]; g.me.vel = [0, 0, 0]; g.sendAcc = 1; g.step(2, 1 / 30); await new Promise((r) => setTimeout(r, 300)); };
  window.__uv = () => { const g = __jogo; const [u, v] = __W.cavUV(g.me.pos[0], g.me.pos[2]); return [u, v, g.me.pos[1] - __W.CAV.FY]; };
  window.__olhar = (u, v) => { const g = __jogo, [x, z] = __W.cavXZ(u, v); const yaw = Math.atan2(x - g.me.pos[0], z - g.me.pos[2]); g.me.camYaw = yaw; g.me.vYaw = yaw; };
  // anda até (u, v) segurando W (com a física de verdade); devolve onde parou
  window.__andar = async (u, v, maxS = 8) => { const g = __jogo; for (let k = 0; k < maxS * 30; k++) { const [pu, pv] = __uv(); if (Math.hypot(pu - u, pv - v) < 0.5) break; __olhar(u, v); g.input.keys.add('KeyW'); g.step(1, 1 / 30); if (k % 15 === 0) await new Promise((r) => setTimeout(r, 20)); } g.input.keys.delete('KeyW'); g.step(4, 1 / 30); return __uv(); };
  // pula de bloco em bloco até o topo de cada caixa (pula quando está perto da borda)
  window.__parkour = async (blocos) => {
    const g = __jogo, I = g.input, log = [];
    for (const b of blocos) {
      const cu = (b.u0 + b.u1) / 2, cv = (b.v0 + b.v1) / 2; let chegou = false;
      for (let k = 0; k < 30 * 8 && !chegou; k++) {
        __olhar(cu, cv); I.keys.add('KeyW');
        const [pu, pv, py] = __uv();
        const dentro = pu > b.u0 + 0.15 && pu < b.u1 - 0.15 && pv > b.v0 + 0.15 && pv < b.v1 - 0.15;
        if (dentro && Math.abs(py - b.h) < 0.2 && g.me.grounded) { chegou = true; break; }
        const borda = Math.max(b.u0 - pu, pu - b.u1, b.v0 - pv, pv - b.v1, 0);
        if (g.me.grounded && borda < 1.5 && py < b.h - 0.1) I.press('Space');
        g.step(1, 1 / 30); if (k % 15 === 0) await new Promise((r) => setTimeout(r, 15));
      }
      I.keys.delete('KeyW'); g.step(3, 1 / 30);
      log.push([b.tipo, b.h, chegou, __uv().map((x) => +x.toFixed(2))]);
      if (!chegou) return { ok: false, log };
    }
    return { ok: true, log };
  };`;
for (const P of [A, B]) await P.evaluate(H);
const st = () => A.evaluate(() => __jogo.cavSnap);

// 1) a mina fechada: a grade segura quem tenta entrar
await A.evaluate(() => __tele(-6, 0));
const bloq = await A.evaluate(() => __andar(8, 0, 4));
check(bloq[0] < 2.3, 'grade fechada: não dá para entrar', JSON.stringify(bloq.map((x) => +x.toFixed(1))));
// 2) gerador: sem canos → não; com 3 canos → abre
await A.evaluate(() => __tele(__C.CAV_GERADOR.u + 2.6, __C.CAV_GERADOR.v + 1.5));
const sem = await A.evaluate(() => __jogo.acao({ tipo: 'cav_entregar' }));
check(!sem.ok && /canos de cobre/.test(sem.msg), 'sem canos o gerador não liga', sem.msg);
await A.evaluate(async () => { __jogo.net.enviar({ t: 'teste_caverna', canos: 3, bazuca: true }); await new Promise((r) => setTimeout(r, 400)); });
const pr = await A.evaluate(() => { __jogo.step(1); return document.getElementById('prompt').textContent; });
await A.evaluate(() => { __jogo.input.press('KeyE'); __jogo.step(1); });
await sleep(800);
check((await st()).canos === 3, 'E no gerador encaixa os 3 canos e a grade sobe', pr);
await A.evaluate(() => { for (let k = 0; k < 120; k++) __jogo.step(1, 1 / 30); });
await A.evaluate(() => __tele(-6, 0));
const entrou = await A.evaluate(() => __andar(10, 0, 5));
check(entrou[0] > 8, 'com a grade aberta, entra na sala dos botões', JSON.stringify(entrou.map((x) => +x.toFixed(1))));
// 3) parkour de verdade até cada botão
const [pkA, pkB] = await Promise.all([
  A.evaluate(async () => { await __tele(4.5, -6); return __parkour([...__C.CAV_PARKOUR.A, __C.CAV_BORDAS.A]); }),
  B.evaluate(async () => { await __tele(27.5, 4.5); return __parkour([...__C.CAV_PARKOUR.B, __C.CAV_BORDAS.B]); }),
]);
check(pkA.ok, 'parkour da esquerda (botão A) dá para subir pulando', JSON.stringify(pkA.log.at(-1)));
check(pkB.ok, 'parkour da direita (botão B) dá para subir pulando', JSON.stringify(pkB.log.at(-1)));
if (!pkA.ok) console.log(JSON.stringify(pkA.log)); if (!pkB.ok) console.log(JSON.stringify(pkB.log));
// anda até o botão no alto
await A.evaluate(async () => { await __andar(__C.CAV_BOTOES.A.u, __C.CAV_BOTOES.A.v, 3); });
await B.evaluate(async () => { await __andar(__C.CAV_BOTOES.B.u, __C.CAV_BOTOES.B.v, 3); });
await sleep(500);
// só um botão: não abre
const a1 = await A.evaluate(() => { __jogo.step(1); const t = document.getElementById('prompt').textContent; __jogo.input.press('KeyE'); __jogo.step(1); return t; });
await sleep(2200);
check(!(await st()).portao, 'um botão sozinho não abre o portão', a1);
// os dois ao mesmo tempo
await A.evaluate(() => { __jogo.step(1); __jogo.input.press('KeyE'); __jogo.step(1); });
await sleep(300);
await B.evaluate(() => { __jogo.step(1); __jogo.input.press('KeyE'); __jogo.step(1); });
await sleep(800);
check((await st()).portao, 'os dois botões juntos abrem o portão de ferro');
// 4) parede: 5 tiros de bazuca
await A.evaluate(async () => { await __tele(33, 0); __jogo.me.arma = 'bazuca'; });
for (let k = 0; k < 5; k++) {
  const r = await A.evaluate(async () => { const g = __jogo; __olhar(38.7, 0); const [x, z] = __W.cavXZ(37.6, 0); const p = g.me.pos; return g.acao({ tipo: 'atirar', arma: 'bazuca', dir: [x - p[0], __W.CAV.FY + 2.2 - p[1] - 1.45, z - p[2]] }); });
  if (!r.ok) console.log('   tiro:', r.msg);
  await sleep(3000);
  await A.evaluate(() => { for (let k = 0; k < 10; k++) __jogo.step(1, 1 / 30); });
}
const par = await st();
check(par.parede === 5, '5 tiros de bazuca derrubam a parede', 'parede ' + par.parede);
await A.evaluate(() => { __jogo.me.arma = null; });
// 5) entram no salão e pegam a estátua
const passou = await A.evaluate(async () => { await __tele(36, 0); return __andar(46, 0, 5); });
check(passou[0] > 42, 'atravessa o buraco da parede', passou[0].toFixed(1));
await A.evaluate(() => __tele(107.5, 1.5)); await B.evaluate(() => __tele(80, 6));
await sleep(500);
const din0 = [await A.evaluate(() => __jogo.perfil.dinheiro), await B.evaluate(() => __jogo.perfil.dinheiro)];
await A.evaluate(() => { __jogo.step(1); __jogo.input.press('KeyE'); __jogo.step(1); });
await sleep(1000);
const lut = await st();
check(lut.luta?.fase === 'montando' && lut.luta.participantes.length === 2, 'pegar a estátua acorda o boss com os dois trancados', JSON.stringify(lut.luta?.participantes));
check(lut.parede === 0, 'as pedras fecham a parede de novo');
await B.evaluate(() => __jogo.step(2));
check(await B.evaluate(() => !document.getElementById('bossHud').hidden && /REI DA SUCATA/.test(document.getElementById('bossHud').textContent)), 'barra de vida do boss aparece');
await sleep(9500);
check((await st()).luta?.fase === 'luta', 'termina de se montar e começa a lutar');
// 6) derrota: vida baixa (teste) e um foguete no peito
await A.evaluate(async () => { __jogo.net.enviar({ t: 'teste_caverna', bossHp: 200, bazuca: true }); await new Promise((r) => setTimeout(r, 300)); });
let venceu = false;
for (let k = 0; k < 6 && !venceu; k++) {
  await A.evaluate(async () => { const g = __jogo, L = g.cavSnap.luta; if (!L) return; const [x, z] = __W.cavXZ(L.pos[0], L.pos[1]); const p = g.me.pos; return g.acao({ tipo: 'atirar', arma: 'bazuca', dir: [x - p[0], __W.CAV.FY + 6 - p[1] - 1.45, z - p[2]] }); });
  await sleep(2900);
  venceu = !(await st()).luta || (await st()).derrotado;
}
await sleep(1500);
const fim = await st();
check(fim.derrotado, 'o Rei da Sucata cai', JSON.stringify({ hp: fim.luta?.hp }));
await sleep(600);
const din1 = [await A.evaluate(() => __jogo.perfil.dinheiro), await B.evaluate(() => __jogo.perfil.dinheiro)];
check(din1[0] >= din0[0] + 10000 - 300 && din1[1] >= din0[1] + 10000, 'todo mundo online ganha S$ 10.000', JSON.stringify({ din0, din1 }));
check(fim.parede === 5, 'a parede reabre depois da vitória');
// 7) estátua de ouro completa a estátua da praça
await A.evaluate(async () => { __jogo.me.arma = null; await __tele(107.5, 1.5); });
await A.evaluate(() => { __jogo.step(1); __jogo.input.press('KeyE'); __jogo.step(1); }); await sleep(900);
const est = await A.evaluate(() => __jogo.perfil.estatua.colocadas.length);
check(est === 11, 'pegar a estátua de ouro completa a estátua (11/11)', est);
check(!erros.length, 'sem erros de JS', erros.slice(0, 3).join(' | '));
console.log(`caverna: ${ok} ok, ${falhas} falha(s)`); await browser.close();
