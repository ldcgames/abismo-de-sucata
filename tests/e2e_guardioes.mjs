// Caverna dos guardiões com dois jogadores no servidor: E na porta, convite (Y), arena, barra de vida, vitória,
// prêmio dividido, peça da estátua e saída na escada. Rodar com ABISMO_TESTE=1.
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
for (const P of [A, B]) await P.evaluate(async () => { window.__W = await import('/shared/world.js'); });
await sleep(800);
// Ana vai até a porta do MÉDIO (subindo a escada de verdade seria longo: teletransporte de teste)
const irPorta = (P, nivel) => P.evaluate(async (nivel) => { const g = __jogo; g.net.enviar({ t: 'teste_guardiao', tele: true, armas: true }); await new Promise((r) => setTimeout(r, 300)); const Pt = __W.CAV_PORTAS.find((x) => x.nivel === nivel); const [x, z] = __W.cavXZ(Pt.uf, Pt.vf); g.me.pos = [x, __W.CAV.FY, z]; g.me.modo = 'terra'; for (let k = 0; k < 6; k++) { g.sendAcc = 1; g.step(1, 1 / 30); } await new Promise((r) => setTimeout(r, 400)); g.step(1); return document.getElementById('prompt').textContent; }, nivel);
const pr = await irPorta(A, 'medio');
check(/Porta MÉDIO/.test(pr) && /Guardião da Fornalha/.test(pr), 'na frente da porta aparece "E — Porta MÉDIO"', pr);
// subir a escada andando: o boneco sobe os degraus sem pular
const subiu = await B.evaluate(async () => {
  const g = __jogo; g.net.enviar({ t: 'teste_guardiao', tele: true }); await new Promise((r) => setTimeout(r, 300));
  const [x, z] = __W.cavXZ(__W.ESCADA.u0 - 3, 0); g.me.pos = [x, g.groundAt(x, z), z]; g.me.modo = 'terra'; g.step(3, 1 / 30);
  const Pm = __W.CAV_PORTAS.find((x) => x.nivel === 'medio'); const [tx, tz] = __W.cavXZ(Pm.uf - 0.5, Pm.vf);
  for (let k = 0; k < 30 * 20; k++) { if (Math.hypot(tx - g.me.pos[0], tz - g.me.pos[2]) < 0.6) break; const yaw = Math.atan2(tx - g.me.pos[0], tz - g.me.pos[2]); g.me.camYaw = g.me.vYaw = yaw; g.input.keys.add('KeyW'); g.step(1, 1 / 30); if (k % 20 === 0) await new Promise((r) => setTimeout(r, 10)); }
  g.input.keys.delete('KeyW'); g.step(3, 1 / 30);
  g.step(1); const [u] = __W.cavUV(g.me.pos[0], g.me.pos[2]); return [u, g.me.pos[1], document.getElementById('prompt').textContent];
});
check(subiu[0] > 30 && Math.abs(subiu[1] - 9) < 0.3 && /Porta MÉDIO/.test(subiu[2]), 'sobe a escada, atravessa o túnel e chega andando na porta do MÉDIO', JSON.stringify(subiu));
// E abre o painel da porta; convida o Beto
await A.evaluate(() => { __jogo.input.press('KeyE'); __jogo.step(1); });
await sleep(300);
check(await A.evaluate(() => __jogo.ui.aberto === 'porta' && /Guardião da Fornalha/.test(document.getElementById('painelCorpo').textContent)), 'E abre o painel da porta-cofre');
await A.evaluate(() => { const c = document.querySelector('[data-gsel]'); c.checked = true; c.onchange(); });
await A.click('[data-gconvidar="sel"]');
await B.waitForFunction(() => { __jogo.step(1); return !document.getElementById('gConvite').hidden; }, null, { timeout: 5000, polling: 200 });
check(/Ana te chamou/.test(await B.textContent('#gConvite')), 'Beto recebe o convite com 15 s', (await B.textContent('#gConvite')).slice(0, 80));
await sleep(600);
await B.evaluate(() => { __jogo.input.press('KeyY'); __jogo.step(1); });
await A.waitForFunction(() => !!__jogo.gBat, null, { timeout: 5000 }); await B.waitForFunction(() => !!__jogo.gBat, null, { timeout: 5000 });
const ar = await A.evaluate(() => { const c = __W.arenaCentro(__jogo.gBat.arena); return [Math.hypot(__jogo.me.pos[0] - c[0], __jogo.me.pos[2] - c[2]), __jogo.me.pos[1]]; });
check(ar[0] < 26 && ar[1] > 990, 'os dois foram para a arena', JSON.stringify(ar));
await sleep(800);
await A.evaluate(() => __jogo.step(2));
check(await A.evaluate(() => !document.getElementById('bossHud').hidden && /GUARDIÃO DA FORNALHA/.test(document.getElementById('bossHud').textContent)), 'barra de vida do guardião');
check(await A.evaluate(() => !document.getElementById('gVida').hidden), 'a minha vida aparece');
// o guardião ataca (espera um ataque)
await A.waitForFunction(() => { __jogo.step(1); return !!__jogo.gAtk; }, null, { timeout: 12000, polling: 200 });
check(true, 'o guardião ataca com aviso no chão', await A.evaluate(() => __jogo.gAtk.atk + ' · ' + __jogo.gMarcas.length + ' marca(s)'));
// vitória: vida baixa (teste) e um tiro de sniper no ponto fraco
const din0 = [await A.evaluate(() => __jogo.perfil.dinheiro), await B.evaluate(() => __jogo.perfil.dinheiro)];
await A.evaluate(async () => { __jogo.net.enviar({ t: 'teste_guardiao', hp: 30 }); await new Promise((r) => setTimeout(r, 300)); });
for (let k = 0; k < 8; k++) {
  const fim = await A.evaluate(async () => {
    const g = __jogo, B = g.minhaBatalhaSnap(); if (!B) return true;
    const def = (await import('/shared/bosses.js')).GUARDIOES[B.nivel], c = __W.arenaCentro(B.arena);
    const fr = def.corpo.find((x) => x[4]); const s = Math.sin(B.yaw), co = Math.cos(B.yaw);
    const alvo = [c[0] + B.pos[0] + s * fr[0], c[1] + fr[1], c[2] + B.pos[1] + co * fr[0]];
    const boca = [g.me.pos[0], g.me.pos[1] + 1.45, g.me.pos[2]];
    await g.acao({ tipo: 'atirar', arma: 'sniper', dir: [alvo[0] - boca[0], alvo[1] - boca[1], alvo[2] - boca[2]] });
    return false;
  });
  if (fim) break; await sleep(1500);
}
await A.waitForFunction(() => !__jogo.gBat, null, { timeout: 10000 }).catch(() => {});
await sleep(800);
const din1 = [await A.evaluate(() => __jogo.perfil.dinheiro), await B.evaluate(() => __jogo.perfil.dinheiro)];
check(din1[0] - din0[0] === 750 && din1[1] - din0[1] === 750, 'vitória: S$ 1.500 divididos entre os 2', JSON.stringify({ din0, din1 }));
check(await A.evaluate(() => __jogo.perfil.estatua.colocadas.includes('mao_e')) && await B.evaluate(() => __jogo.perfil.estatua.colocadas.includes('mao_e')), 'cada um ganhou a mão esquerda da estátua');
const saida = await A.evaluate(() => { const [u, v] = __W.cavUV(__jogo.me.pos[0], __jogo.me.pos[2]); return [u, __jogo.me.pos[1]]; });
check(saida[0] < -12 && saida[1] < 10, 'saiu na escada da caverna com o prêmio', JSON.stringify(saida.map((x) => +x.toFixed(1))));
check(!erros.length, 'sem erros de JS', erros.slice(0, 3).join(' | '));
console.log(`guardiões: ${ok} ok, ${falhas} falha(s)`); await browser.close();
