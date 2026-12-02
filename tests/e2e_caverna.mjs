// Caverna, jogando SOZINHO numa sala do servidor: anda (sem teletransporte) da escada até cada porta, aperta E,
// "Entrar sozinho" e a batalha começa. E a câmera nunca escapa para cima do morro dentro da caverna.
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const A = await (await browser.newContext({ viewport: { width: 900, height: 560 } })).newPage();
const erros = []; A.on('pageerror', (e) => erros.push(e.message));
let ok = 0, falhas = 0; const check = (c, nome, extra = '') => { if (c) { ok++; console.log('  ✔', nome, extra); } else { falhas++; console.log('  ✘', nome, extra); } };
await A.goto((process.env.BASE || 'http://localhost:8090/') + '?q=0&semdesenho'); await A.fill('#nome', 'Solo');
await A.waitForFunction(() => /online/.test(document.getElementById('srvStatus').textContent), null, { timeout: 15000 });
await A.click('#btMundo');
await A.waitForFunction(() => window.__jogo?.me && window.__jogo.t > 0, null, { timeout: 150000 });
await A.evaluate(async () => { window.__W = await import('/shared/world.js'); });
for (const nivel of ['facil', 'medio', 'dificil']) {
  const r = await A.evaluate(async (nivel) => {
    const g = __jogo; g.net.enviar({ t: 'teste_guardiao', tele: true }); await new Promise((r) => setTimeout(r, 300));
    const [x, z] = __W.cavXZ(__W.ESCADA.u0 - 3, 0); g.me.pos = [x, g.groundAt(x, z), z]; g.me.modo = 'terra'; g.step(3, 1 / 30);
    await new Promise((r) => setTimeout(r, 4500)); // tele livre acaba: daqui em diante anda de verdade
    const Pm = __W.CAV_PORTAS.find((x) => x.nivel === nivel);
    const alvos = [__W.cavXZ(-5, 0), __W.cavXZ(Pm.uf, Pm.vf)];
    for (const [tx, tz] of alvos) for (let k = 0; k < 30 * 25; k++) { if (Math.hypot(tx - g.me.pos[0], tz - g.me.pos[2]) < 0.5) break; const yaw = Math.atan2(tx - g.me.pos[0], tz - g.me.pos[2]); g.me.camYaw = g.me.vYaw = yaw; g.input.keys.add('KeyW'); g.step(1, 1 / 30); if (k % 3 === 0) await new Promise((r) => setTimeout(r, 33)); }
    g.input.keys.delete('KeyW'); for (let k = 0; k < 10; k++) { g.step(1, 1 / 30); await new Promise((r) => setTimeout(r, 40)); }
    const [u, v] = __W.cavUV(g.me.pos[0], g.me.pos[2]);
    const prompt = document.getElementById('prompt').textContent;
    g.input.press('KeyE'); g.step(1); await new Promise((r) => setTimeout(r, 200));
    const b = document.querySelector('[data-gsozinho]'); if (!b) return { u, v, y: g.me.pos[1], prompt, erro: 'sem botão', aberto: g.ui.aberto };
    b.click();
    for (let k = 0; k < 40 && !g.gBat; k++) { await new Promise((r) => setTimeout(r, 100)); g.step(1); }
    const res = { nivel, u: u.toFixed(1), v: v.toFixed(1), y: g.me.pos[1].toFixed(2), du: Math.hypot(u - Pm.uf, v - Pm.vf).toFixed(2), prompt: prompt.slice(0, 40), bat: !!g.gBat, nivelBat: g.gBat?.nivel, toast: document.getElementById('toast')?.textContent };
    // sai: morre de teste
    if (g.gBat) { g.net.enviar({ t: 'teste_guardiao', cair: true }); for (let k = 0; k < 40 && g.gBat; k++) { await new Promise((r) => setTimeout(r, 100)); g.step(1); } res.saiu = !g.gBat; }
    return res;
  }, nivel);
  check(r.bat && r.nivelBat === nivel, `andando até a porta ${nivel} e "Entrar sozinho": a batalha começa`, JSON.stringify(r));
  await new Promise((r) => setTimeout(r, 1500));
}
const cam = await A.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  const W = __W, g = __jogo; let ruins = 0, pior = 0;
  for (let k = 0; k < 250; k++) {
    let u, v; do { u = -12 + Math.random() * 46; v = (Math.random() * 2 - 1) * 16; } while (W.cavSDF(u, v) > -0.6);
    const [x, z] = W.cavXZ(u, v); g.me.pos = [x, W.CAV.FY, z]; g.me.modo = 'terra';
    g.me.camYaw = g.me.vYaw = Math.random() * 6.28; g.me.camPitch = g.me.vPitch = -1.2 + Math.random() * 2.4; g.camAlvo = null; g.camDistAtual = undefined;
    for (let s = 0; s < 15; s++) g.step(1, 1 / 30);
    pior = Math.max(pior, g.cam.pos[1] - W.CAV.FY); if (g.cam.pos[1] > W.CAV.FY + 13) ruins++;
  }
  return { ruins, pior: +pior.toFixed(2) };
});
check(cam.ruins === 0, 'câmera dentro da caverna (250 poses, olhando para cima e para baixo) nunca sai por cima do morro', JSON.stringify(cam));
check(!erros.length, 'sem erros no navegador', erros.slice(0, 3).join(' | '));
console.log(`\n${ok} ok, ${falhas} falha(s)`);
await browser.close();
process.exit(falhas ? 1 : 0);
