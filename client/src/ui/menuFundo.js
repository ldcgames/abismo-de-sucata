// Fundo animado da tela inicial: o fundo do lago (raios de sol, algas, naufrágio, cardume, sucata boiando,
// o submarino com farol passando e o baú brilhando). Tudo desenhado em 2D, leve, e para sozinho quando o jogo começa.
const menu = document.getElementById('menu');
const cv = document.createElement('canvas');
cv.id = 'menuFundo';
menu.prepend(cv);
const ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

function medir() {
  DPR = Math.min(window.devicePixelRatio || 1, 1.5);
  W = Math.min(innerWidth, 1600); H = Math.min(innerHeight, 1000);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
addEventListener('resize', medir); medir();

const bolhas = Array.from({ length: 70 }, () => ({ x: rnd(), y: rnd(), r: 1 + rnd() * 4, v: 0.02 + rnd() * 0.05, f: rnd() * 6 }));
const neve = Array.from({ length: 90 }, () => ({ x: rnd(), y: rnd(), r: 0.5 + rnd() * 1.4, v: 0.004 + rnd() * 0.008 }));
const algas = Array.from({ length: 16 }, (_, i) => ({ x: (i + rnd() * 0.8) / 16, h: 0.18 + rnd() * 0.3, f: rnd() * 6, cor: rnd() < 0.5 ? '#0d4a3a' : '#0b3d33', w: 6 + rnd() * 8 }));
const peixes = Array.from({ length: 22 }, (_, i) => ({ o: rnd() * 6, dx: (rnd() - 0.5) * 0.12, dy: (rnd() - 0.5) * 0.08, s: 0.7 + rnd() * 0.6, i }));
const sucata = [
  { tipo: 'barril', x: 0.2, y: 0.35, s: 1, rot: 0.3, v: 0.4 },
  { tipo: 'engrenagem', x: 0.78, y: 0.28, s: 0.9, rot: 0, v: -0.6 },
  { tipo: 'caixa', x: 0.62, y: 0.52, s: 0.8, rot: -0.2, v: 0.25 },
  { tipo: 'pneu', x: 0.9, y: 0.45, s: 0.7, rot: 0, v: 0.5 },
  { tipo: 'garrafa', x: 0.35, y: 0.22, s: 0.8, rot: 1, v: 0.7 },
];

function raios(t) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 7; k++) {
    const x = W * (0.08 + k * 0.15) + Math.sin(t * 0.25 + k) * W * 0.03, w = W * (0.04 + (k % 3) * 0.02);
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.85);
    const a = 0.05 + 0.04 * Math.sin(t * 0.6 + k * 1.7);
    g.addColorStop(0, `rgba(160,230,255,${a + 0.05})`); g.addColorStop(1, 'rgba(160,230,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - w * 0.3, 0); ctx.lineTo(x + w * 0.3, 0); ctx.lineTo(x + w * 1.6 + W * 0.05, H * 0.85); ctx.lineTo(x - w * 0.4 + W * 0.05, H * 0.85); ctx.fill();
  }
  ctx.restore();
}
function superficie(t) {
  ctx.save();
  for (let l = 0; l < 3; l++) {
    ctx.strokeStyle = `rgba(190,245,255,${0.22 - l * 0.06})`; ctx.lineWidth = 2 - l * 0.5; ctx.beginPath();
    for (let x = 0; x <= W; x += 12) { const y = 10 + l * 9 + Math.sin(x * 0.012 + t * (1.2 + l * 0.3)) * 4 + Math.sin(x * 0.031 - t) * 2; x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
  }
  ctx.restore();
}
function rochas(base, cor, amp, seed, t) {
  ctx.fillStyle = cor; ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 16) { const y = H * base - (Math.sin(x * 0.006 + seed) * 0.5 + 0.5) * amp - Math.sin(x * 0.019 + seed * 2) * amp * 0.25; ctx.lineTo(x, y); }
  ctx.lineTo(W, H); ctx.fill();
}
function naufragio() {
  // casco de navio afundado, inclinado, ao fundo à direita
  ctx.save(); ctx.translate(W * 0.72, H * 0.74); ctx.rotate(-0.12); ctx.fillStyle = '#062433';
  ctx.beginPath(); ctx.moveTo(-170, 0); ctx.quadraticCurveTo(-150, 60, -40, 70); ctx.lineTo(160, 60); ctx.lineTo(200, -10); ctx.lineTo(-170, -10); ctx.fill();
  ctx.fillRect(-60, -70, 90, 60); ctx.fillRect(-20, -120, 18, 50); ctx.fillRect(60, -160, 8, 150);
  ctx.strokeStyle = '#062433'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(64, -150); ctx.lineTo(180, -10); ctx.stroke();
  ctx.fillStyle = 'rgba(80,200,230,.18)'; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(-120 + k * 55, 20, 7, 0, 7); ctx.fill(); }
  ctx.restore();
}
function alga(a, t) {
  const x = a.x * W, h = a.h * H;
  ctx.strokeStyle = a.cor; ctx.lineWidth = a.w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, H);
  for (let k = 1; k <= 10; k++) { const q = k / 10; ctx.lineTo(x + Math.sin(t * 0.9 + a.f + q * 3) * 18 * q, H - h * q); }
  ctx.stroke();
}
function peixe(x, y, s, cor, dir) {
  ctx.save(); ctx.translate(x, y); ctx.scale(dir * s, s); ctx.fillStyle = cor;
  ctx.beginPath(); ctx.ellipse(0, 0, 9, 4, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(-14, -5); ctx.lineTo(-14, 5); ctx.fill();
  ctx.restore();
}
function cardume(t) {
  const cx = ((t * 0.035) % 1.4 - 0.2) * W, cy = H * 0.42 + Math.sin(t * 0.4) * H * 0.05;
  for (const p of peixes) {
    const x = cx + p.dx * W + Math.sin(t * 1.3 + p.o) * 10, y = cy + p.dy * H + Math.cos(t * 1.1 + p.o) * 6;
    peixe(x, y, p.s, p.i % 5 ? 'rgba(140,210,230,.75)' : 'rgba(255,200,90,.85)', 1);
  }
}
function itemSucata(it, t) {
  const x = it.x * W + Math.sin(t * 0.3 + it.x * 9) * 20, y = it.y * H + Math.sin(t * 0.5 + it.y * 7) * 12;
  ctx.save(); ctx.translate(x, y); ctx.rotate(it.rot + t * 0.1 * it.v); ctx.scale(it.s, it.s); ctx.globalAlpha = 0.55;
  if (it.tipo === 'barril') { ctx.fillStyle = '#7a3b1c'; ctx.fillRect(-16, -22, 32, 44); ctx.fillStyle = '#4b2412'; ctx.fillRect(-16, -12, 32, 4); ctx.fillRect(-16, 8, 32, 4); }
  else if (it.tipo === 'engrenagem') { ctx.fillStyle = '#6b6f73'; for (let k = 0; k < 10; k++) { ctx.save(); ctx.rotate(k * 0.628); ctx.fillRect(-4, -26, 8, 10); ctx.restore(); } ctx.beginPath(); ctx.arc(0, 0, 18, 0, 7); ctx.fill(); ctx.fillStyle = '#0b2a3a'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.fill(); }
  else if (it.tipo === 'caixa') { ctx.fillStyle = '#8a6136'; ctx.fillRect(-20, -18, 40, 36); ctx.strokeStyle = '#5a3c1e'; ctx.lineWidth = 3; ctx.strokeRect(-20, -18, 40, 36); ctx.beginPath(); ctx.moveTo(-20, -18); ctx.lineTo(20, 18); ctx.stroke(); }
  else if (it.tipo === 'pneu') { ctx.strokeStyle = '#1a1c1e'; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(0, 0, 16, 0, 7); ctx.stroke(); }
  else { ctx.fillStyle = 'rgba(120,220,170,.8)'; ctx.fillRect(-6, -18, 12, 30); ctx.fillRect(-3, -26, 6, 8); }
  ctx.restore();
}
function submarino(t) {
  const x = ((t * 0.022 + 0.15) % 1.5 - 0.25) * W, y = H * 0.6 + Math.sin(t * 0.8) * 10, s = Math.max(0.7, Math.min(1.2, W / 1200));
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(Math.sin(t * 0.8) * 0.03);
  // cone do farol
  const g = ctx.createLinearGradient(70, 0, 420, 0); g.addColorStop(0, 'rgba(255,240,170,.35)'); g.addColorStop(1, 'rgba(255,240,170,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(72, -4); ctx.lineTo(420, -90); ctx.lineTo(420, 110); ctx.lineTo(72, 10); ctx.fill();
  ctx.fillStyle = '#f2b31d'; ctx.beginPath(); ctx.ellipse(0, 0, 78, 30, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#d9930f'; ctx.beginPath(); ctx.ellipse(0, 10, 74, 18, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = '#f2b31d'; ctx.fillRect(-18, -48, 40, 24); ctx.fillRect(4, -64, 6, 18);
  ctx.fillStyle = '#9fe6ff'; for (const px of [-36, -6, 24]) { ctx.beginPath(); ctx.arc(px, -2, 9, 0, 7); ctx.fill(); ctx.strokeStyle = '#7a5a10'; ctx.lineWidth = 3; ctx.stroke(); }
  ctx.fillStyle = '#ffe9a0'; ctx.beginPath(); ctx.arc(74, 2, 6, 0, 7); ctx.fill();
  ctx.fillStyle = '#6b4c0c'; ctx.save(); ctx.translate(-82, 0); ctx.rotate(t * 8); ctx.fillRect(-3, -16, 6, 32); ctx.restore();
  ctx.restore();
  // bolhas do motor
  for (let k = 0; k < 4; k++) { ctx.fillStyle = 'rgba(200,240,255,.5)'; ctx.beginPath(); ctx.arc(x - 90 * s - k * 14, y - ((t * 40 + k * 17) % 40), 2 + k % 2, 0, 7); ctx.fill(); }
}
function bau(t) {
  const x = W * 0.86, y = H * 0.9;
  const brilho = ctx.createRadialGradient(x, y - 18, 4, x, y - 18, 120);
  brilho.addColorStop(0, `rgba(255,200,60,${0.45 + 0.15 * Math.sin(t * 2)})`); brilho.addColorStop(1, 'rgba(255,200,60,0)');
  ctx.fillStyle = brilho; ctx.fillRect(x - 130, y - 140, 260, 200);
  ctx.fillStyle = '#5a3416'; ctx.fillRect(x - 40, y - 30, 80, 38);
  ctx.fillStyle = '#7a4a1e'; ctx.beginPath(); ctx.moveTo(x - 42, y - 30); ctx.lineTo(x - 34, y - 58); ctx.lineTo(x + 46, y - 50); ctx.lineTo(x + 42, y - 30); ctx.fill();
  ctx.fillStyle = '#ffcf3a'; for (let k = 0; k < 9; k++) { ctx.beginPath(); ctx.ellipse(x - 30 + k * 8, y - 31 - (k % 3) * 3, 6, 3, 0, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#c99a2a'; ctx.fillRect(x - 4, y - 24, 8, 12);
  if (Math.sin(t * 3) > 0.8) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + 12, y - 40, 2.5, 0, 7); ctx.fill(); }
}

let ultimo = performance.now(), T = 0, rodando = false;
function quadro(agora) {
  if (menu.hidden || getComputedStyle(menu).display === 'none') { rodando = false; return; } // o jogo começou: para de desenhar
  rodando = true;
  const dt = Math.min(0.05, (agora - ultimo) / 1000); ultimo = agora; T += dt;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2a9cc0'); g.addColorStop(0.25, '#10607e'); g.addColorStop(0.6, '#06304a'); g.addColorStop(1, '#020d16');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  raios(T); superficie(T);
  rochas(0.98, '#06283a', H * 0.22, 1, T);
  naufragio();
  for (const it of sucata) itemSucata(it, T);
  cardume(T);
  rochas(1.0, '#041b28', H * 0.12, 4, T);
  for (const a of algas) alga(a, T);
  submarino(T);
  bau(T);
  // bolhas e "neve marinha"
  ctx.fillStyle = 'rgba(210,245,255,.35)';
  for (const n of neve) { n.y += n.v * dt * 6; if (n.y > 1) n.y -= 1; ctx.beginPath(); ctx.arc(n.x * W + Math.sin(T + n.y * 9) * 6, n.y * H, n.r, 0, 7); ctx.fill(); }
  ctx.strokeStyle = 'rgba(210,245,255,.55)'; ctx.lineWidth = 1;
  for (const b of bolhas) { b.y -= b.v * dt * 3; if (b.y < 0) { b.y += 1; b.x = rnd(); } ctx.beginPath(); ctx.arc(b.x * W + Math.sin(T * 2 + b.f) * 4, b.y * H, b.r, 0, 7); ctx.stroke(); }
  // vinheta
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,6,12,.65)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  requestAnimationFrame(quadro);
}
rodando = true; requestAnimationFrame(quadro);
// quando o menu volta (sair para o menu recarrega a página, mas por garantia)
new MutationObserver(() => { if (!menu.hidden && !rodando) { rodando = true; ultimo = performance.now(); requestAnimationFrame(quadro); } }).observe(menu, { attributes: true, attributeFilter: ['hidden', 'style'] });
