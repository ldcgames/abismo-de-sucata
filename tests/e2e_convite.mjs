// Convite temporário: o líder cria um link de 30 min (aqui o servidor roda com CONVITE_MS curto), o convidado entra
// direto pela página, joga, e quando o tempo acaba sai da sala; o link e o código da sala param de funcionar para ele.
// Rodar o servidor com: ABISMO_TESTE=1 CONVITE_MS=25000 PORT=8090 node server/server.js
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const base = process.env.BASE || 'http://localhost:8090/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const A = await (await browser.newContext({ viewport: { width: 900, height: 560 } })).newPage();
const ctxB = await browser.newContext({ viewport: { width: 900, height: 560 } });
let B = await ctxB.newPage();
const erros = []; A.on('pageerror', (e) => erros.push('A: ' + e.message)); B.on('pageerror', (e) => erros.push('B: ' + e.message));
let ok = 0, falhas = 0; const check = (c, nome, extra = '') => { if (c) { ok++; console.log('  ✔', nome, extra); } else { falhas++; console.log('  ✘', nome, extra); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pronto = (p) => p.waitForFunction(() => window.__jogo?.me && window.__jogo.t > 0, null, { timeout: 150000 });
await A.goto(base + '?q=0&semdesenho'); await A.fill('#nome', 'Lider');
await A.waitForFunction(() => !document.getElementById('btSalas').disabled && /online/.test(document.getElementById('srvStatus').textContent), null, { timeout: 15000 });
await A.click('#btSalas'); await A.waitForFunction(() => !/Carregando/.test(document.getElementById('salasLista').textContent)); await A.click('#btCriar'); await pronto(A);
const code = await A.evaluate(() => __jogo.net.code);
// o líder abre a aba da sala e cria o link
await A.evaluate(() => __jogo.ui.abrir('sala')); await sleep(400);
check(await A.evaluate(() => !!document.querySelector('[data-convite="criar"]')), 'líder vê o botão "Criar link de 30 min"');
await A.click('[data-convite="criar"]');
await A.waitForFunction(() => document.querySelector('.convTemp input')?.value.includes('?convite='), null, { timeout: 5000 });
const link = await A.evaluate(() => document.querySelector('.convTemp input').value);
check(/\?convite=[A-Z0-9]+-[0-9A-F]{10}$/.test(link), 'link de convite gerado', link);
const tempo = await A.evaluate(() => document.querySelector('.convTemp').textContent.match(/mais (\d+) min/)?.[1]);
check(+tempo >= 1, 'mostra quanto tempo falta', tempo + ' min');
await A.evaluate(() => __jogo.ui.fechar());
// convidado abre o link
const url = link.replace(/^https?:\/\/[^/]+\//, base) + '&q=0&semdesenho';
await B.goto(url);
await B.waitForFunction(() => !document.getElementById('conviteBox').hidden && /online/.test(document.getElementById('srvStatus').textContent), null, { timeout: 15000 });
check(await B.evaluate(() => document.getElementById('btSolo').hidden && document.getElementById('btSalas').hidden), 'a página do convite mostra só "Entrar no jogo"');
await B.fill('#nome', 'Seguidor'); await B.click('#cores button:nth-child(3)'); await B.click('#btConvite'); await pronto(B);
check(await B.evaluate(() => __jogo.net.code) === code, 'convidado entra direto na sala do líder');
await sleep(800);
check(await A.evaluate(() => Object.values(__jogo.remotos).some((r) => r.nome === 'Seguidor')), 'o líder vê o convidado na sala');
await B.evaluate(() => __jogo.ui.abrir('sala')); await sleep(300);
const painelB = await B.evaluate(() => document.getElementById('painelCorpo')?.textContent || document.querySelector('#painel')?.textContent || '');
check(!painelB.includes(code) && /convite temporário/.test(painelB), 'convidado não vê o código da sala, vê o tempo do convite');
check(await B.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith('abismo_copia_'))), 'convidado não guarda cópia da sala');
await B.evaluate(() => __jogo.ui.fechar());
// recarregar a página no meio: o link ainda vale
await B.reload(); await B.waitForFunction(() => !document.getElementById('conviteBox').hidden && /online/.test(document.getElementById('srvStatus').textContent), null, { timeout: 15000 });
await B.click('#btConvite'); await pronto(B);
check(await B.evaluate(() => __jogo.net.code) === code, 'dentro do tempo, o link funciona de novo (recarregou a página)');
// uso único: outra pessoa com o mesmo link não entra
{ const D = await (await browser.newContext({ viewport: { width: 900, height: 560 } })).newPage();
  await D.goto(url); await D.waitForFunction(() => /online/.test(document.getElementById('srvStatus').textContent)); await D.fill('#nome', 'Amigo'); await D.click('#cores button:nth-child(5)'); await D.click('#btConvite');
  await D.waitForFunction(() => /usado/.test(document.getElementById('srvStatus').textContent), null, { timeout: 15000 });
  check(true, 'link repassado não funciona para outra pessoa', await D.evaluate(() => document.getElementById('srvStatus').textContent)); await D.close(); }
// espera o tempo acabar
await B.waitForFunction(() => !!document.getElementById('conviteFim'), null, { timeout: 90000 });
check(true, 'quando o tempo acaba aparece "O convite acabou"');
await sleep(1500);
check(await A.evaluate(() => !Object.values(__jogo.remotos).some((r) => r.nome === 'Seguidor' && r.conectado)), 'o convidado sai da sala do líder');
// link de novo: não funciona
await B.goto(url); await B.waitForFunction(() => !document.getElementById('conviteBox').hidden && /online/.test(document.getElementById('srvStatus').textContent), null, { timeout: 15000 });
await B.click('#btConvite');
await B.waitForFunction(() => /expirou|não existe/.test(document.getElementById('srvStatus').textContent), null, { timeout: 15000 });
check(true, 'o link vencido não funciona mais', await B.evaluate(() => document.getElementById('srvStatus').textContent));
// e o código da sala também não
await B.goto(base + '?q=0&semdesenho'); await B.waitForFunction(() => /online/.test(document.getElementById('srvStatus').textContent));
await B.click('#btSalas'); await B.waitForFunction(() => !/Carregando/.test(document.getElementById('salasLista').textContent));
check(await B.evaluate((c) => !document.getElementById('salasLista').textContent.includes(c), code), 'a sala não aparece na lista do convidado');
await B.fill('#codigo', code); await B.click('#btEntrar');
await B.waitForFunction(() => /convite/.test(document.getElementById('srvStatus').textContent), null, { timeout: 15000 });
check(true, 'nem digitando o código ele entra', await B.evaluate(() => document.getElementById('srvStatus').textContent));
// encerrar convites antes da hora
await A.evaluate(() => __jogo.ui.abrir('sala')); await sleep(300); await A.click('[data-convite="criar"]');
await A.waitForFunction(() => document.querySelector('.convTemp input')?.value.includes('?convite='));
const link2 = (await A.evaluate(() => document.querySelector('.convTemp input').value)).replace(/^https?:\/\/[^/]+\//, base) + '&q=0&semdesenho';
const C = await (await browser.newContext({ viewport: { width: 900, height: 560 } })).newPage();
await C.goto(link2); await C.waitForFunction(() => /online/.test(document.getElementById('srvStatus').textContent)); await C.fill('#nome', 'Visita'); await C.click('#cores button:nth-child(4)'); await C.click('#btConvite'); await pronto(C);
await A.click('[data-convite="encerrar"]');
await C.waitForFunction(() => !!document.getElementById('conviteFim'), null, { timeout: 10000 });
check(await C.evaluate(() => /encerrou/.test(document.getElementById('conviteFim').textContent)), 'líder encerra o convite e o visitante sai na hora');
// link de 2 horas (aqui 4× o tempo de teste)
await A.click('[data-convite="criar120"]'); await sleep(1200);
const t2 = await A.evaluate(() => [...document.querySelectorAll('.convTemp .nota')].map((n) => n.textContent).join(' | '));
check(/mais (\d+ h )?\d+ min/.test(t2) && await A.evaluate(() => __jogo.net.convitesAtivos.some((c) => c.exp - Date.now() > 3 * 60000)), 'link de 2 horas dura 4× mais', t2.slice(-60));
check(!erros.length, 'sem erros de JS', erros.slice(0, 3).join(' | '));
console.log(`convite: ${ok} ok, ${falhas} falha(s)`); await browser.close();
