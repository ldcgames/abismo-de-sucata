// Caverna dos Guardiões: escada de pedra no morro, paredão com o arco da entrada, túnel escorado e o salão
// com as 3 portas-cofre redondas (FÁCIL, MÉDIO, DIFÍCIL). A forma vem de shared/world.js (cavSDF, cavTeto,
// ESCADA): o que se vê é onde se pisa.
import { Node } from '../engine/renderer.js';
import { Geo, MAT, sphere, cylinder, box, rbox, icosphere, torus, lathe } from '../engine/geometry.js';
import { CAV, CAV_SALAS, CAV_SALAO, CAV_PORTAS, CAV_BOCA_U, ESCADA, alturaEscada, cavXZ, cavSDF, cavYaw, terrainHeight, terrainNormal, noise3 } from '../../shared/world.js';
import { GUARDIOES } from '../../shared/bosses.js';
import { textQuad } from './station.js';
import { terrainColor } from '../world/terrain.js';

const FY = CAV.FY;
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cl = (x, a, b) => Math.max(a, Math.min(b, x));
export const W = (u, y, v) => { const [x, z] = cavXZ(u, v); return [x, y, z]; };
const YAW0 = cavYaw(0); // yaw do mundo de quem olha para dentro da caverna (+u)
const UF = CAV_BOCA_U;

function tetoVis(u, v, alarga) {
  let t = 0;
  for (const S of CAV_SALAS) {
    const d = S.sdf(u, v) - alarga; if (d >= 0) continue;
    const k = Math.min(1, -(S.tsdf ? S.tsdf(u, v) - alarga : d) / S.rd);
    t = Math.max(t, S.topo * Math.sqrt(1 - (1 - k) * (1 - k)));
  }
  return t;
}
const ROCHA_ESC = [0.2, 0.18, 0.17], ROCHA_MED = [0.33, 0.3, 0.27], ROCHA_CLARA = [0.47, 0.43, 0.38], FERRUGEM = [0.42, 0.24, 0.12], TERRA = [0.26, 0.21, 0.16];
export function corRocha(x, y, z, extra = 0) {
  const n = noise3(x * 0.35, y * 0.35, z * 0.35), n2 = noise3(x * 1.7, y * 1.7, z * 1.7), veio = Math.abs(noise3(x * 0.12 + 5, y * 0.6, z * 0.12));
  let c = mixc(ROCHA_ESC, ROCHA_MED, cl(0.5 + n * 0.8, 0, 1));
  c = mixc(c, ROCHA_CLARA, cl((n2 - 0.25) * 1.6, 0, 0.6));
  if (veio < 0.05) c = mixc(c, FERRUGEM, 0.6);
  return c.map((k) => k * (0.92 + extra));
}

// ------------------------------------------------------------------ casca: chão + domo (uma superfície fechada)
function casca() {
  const g = new Geo(), PASSO = 0.7;
  const u0 = UF - 0.7, u1 = CAV_SALAO.u + CAV_SALAO.r + 1.6, v0 = -CAV_SALAO.r - 1.6, v1 = CAV_SALAO.r + 1.6;
  const NU = Math.ceil((u1 - u0) / PASSO), NV = Math.ceil((v1 - v0) / PASSO);
  const alt = (u, v) => 0.3 + 0.7 * (0.5 + 0.5 * noise3(u * 0.21, 3.1, v * 0.21));
  const pts = [];
  for (let i = 0; i <= NU; i++) {
    const row = [];
    for (let j = 0; j <= NV; j++) {
      const u = Math.min(u1, u0 + i * PASSO), v = v0 + j * PASSO;
      const uS = Math.max(u, UF + 0.3); // antes do paredão o túnel só continua reto (o perfil do arco)
      const al = alt(uS, v), d = cavSDF(uS, v) - al, dF = cavSDF(uS, v);
      let chao = FY + (dF > -2.2 ? Math.min(2.2, dF + 2.2) * 0.2 : 0) + noise3(u * 0.8, 0, v * 0.8) * 0.04;
      if (dF > -0.45) chao += Math.max(0, dF + 0.45) * 0.5;
      if (u < UF + 1.25 && dF < -0.45) chao = FY - 0.08; // embaixo do patamar da escada
      let teto = FY + tetoVis(uS, v, al);
      const k = cl(-d / 2.5, 0, 1);
      teto -= (0.55 + 0.5 * noise3(u * 0.31, 7, v * 0.31) + 0.25 * noise3(u * 1.3, 9, v * 1.3)) * k * 1.1;
      teto = Math.max(teto, chao);
      row.push({ u, v, d, chao, teto });
    }
    pts.push(row);
  }
  const iF = [], iT = [];
  for (let i = 0; i <= NU; i++) {
    iF.push([]); iT.push([]);
    for (let j = 0; j <= NV; j++) {
      const P = pts[i][j];
      const [x, z] = cavXZ(P.u, P.v);
      iF[i].push(g.vcount); g.p.push(x, P.chao, z); g.n.push(0, 1, 0); g.u.push(P.u * 0.25, P.v * 0.25, MAT.ROCHA, 0);
      let cF = mixc(corRocha(x, P.chao, z, -0.12), TERRA, 0.45);
      if (noise3(P.u * 0.4, 1, P.v * 0.4) > 0.35) cF = mixc(cF, [0.12, 0.12, 0.12], 0.4);
      // caminho de lajes do túnel até o meio do salão
      const lajes = P.u < CAV_SALAO.u - 2 && Math.abs(P.v) < 1.8 && P.d < -1;
      if (lajes) cF = mixc(cF, [0.4, 0.38, 0.34], 0.55);
      g.c.push(...cF, 0);
      iT[i].push(g.vcount); g.p.push(x, P.teto, z); g.n.push(0, -1, 0); g.u.push(P.u * 0.25, P.v * 0.25, MAT.ROCHA, 0);
      g.c.push(...corRocha(x, P.teto, z, 0), 0);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    if (pts[i][j].d > 0.4 && pts[i + 1][j].d > 0.4 && pts[i][j + 1].d > 0.4 && pts[i + 1][j + 1].d > 0.4) continue;
    const a = iF[i][j], b = iF[i][j + 1], c = iF[i + 1][j], d = iF[i + 1][j + 1];
    g.i.push(a, b, c, b, d, c);
    const A = iT[i][j], Bt = iT[i][j + 1], Ct = iT[i + 1][j], D = iT[i + 1][j + 1];
    g.i.push(A, Ct, Bt, Bt, Ct, D);
  }
  g.recomputeNormals();
  return g;
}

// ------------------------------------------------------------------ paredão com o arco da entrada + teto de pedra
const ARCO_H = 5.6, ARCO_V = 3.6;
function smoothP(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function arcoV(h) { return h >= ARCO_H ? 0 : ARCO_V * Math.sqrt(Math.max(0, 1 - (h / ARCO_H) ** 2)); }
export function alturaTetoBoca(v) { const [x, z] = cavXZ(UF + 0.8, v); return Math.max(terrainHeight(x, z) + 0.8, FY + 8.8 + Math.abs(v) * 0.12); }
function paredao() {
  const g = new Geo();
  const VW = 12, LIN = 26, COL = 18;
  const rows = [];
  for (let r = 0; r <= LIN; r++) {
    const row = [];
    for (let c = 0; c <= COL * 2 + 1; c++) {
      const esq = c <= COL, t = esq ? c / COL : (c - COL - 1) / COL;
      const vGuess = esq ? -VW + t * VW : t * VW;
      const base = Math.min(FY - 0.5, terrainHeight(...cavXZ(UF - 1, vGuess)) - 0.5);
      // nas pontas o paredão vai baixando e some no morro (sem "asas" retas)
      const ponta = smoothP(VW - 5, VW, Math.abs(vGuess));
      const topo = alturaTetoBoca(vGuess) * (1 - ponta) + (base + 2.2) * ponta;
      const y = base + (topo - base + 0.4) * (r / LIN);
      const a = y < FY ? (esq ? 0 : 0) : arcoV(y - FY);
      const aa = y < FY - 0.02 ? ARCO_V : a;
      const v = esq ? -VW + t * (VW - aa) : aa + t * (VW - aa);
      const borda = Math.min(Math.abs(Math.abs(v) - aa), Math.max(0, y - FY) + 0.6, 2.5) / 2.5;
      const dsp = (0.35 + 0.9 * (0.5 + 0.5 * noise3(v * 0.4, y * 0.4, 1))) * (0.35 + 0.65 * borda) + noise3(v * 1.6, y * 1.6, 3) * 0.18;
      // acima do arco o paredão deita para trás (encosta de pedra) e as bordas entram no morro: a borda some dentro do terreno
      const entra = 2.6 * smoothP(0.72, 1, Math.max(r / LIN, Math.abs(vGuess) / VW));
      const [x, z] = cavXZ(UF - dsp + Math.max(0, y - FY - ARCO_H) * 0.3 + entra, v);
      row.push([x, y, z]);
    }
    rows.push(row);
  }
  // cor: rocha perto do arco, e vai virando a cor do morro nas bordas (o paredão "nasce" do morro, sem parecer um pano jogado)
  for (let r = 0; r <= LIN; r++) for (const p of rows[r]) {
    g.p.push(...p); g.n.push(-CAV.d[0], 0, -CAV.d[1]); g.u.push(p[0] * 0.3, p[1] * 0.3, MAT.ROCHA, 0);
    const v = p[0] * CAV.s[0] + p[2] * CAV.s[1];
    const borda = Math.max(r / LIN, Math.abs(v) / VW), k = 0.3 + 0.7 * smoothP(0.55, 1, borda);
    const tc = terrainColor(p[0], p[1], p[2], 0.55);
    g.c.push(...mixc(corRocha(p[0], p[1], p[2], 0.12), [tc[0], tc[1], tc[2]], k), 0);
  }
  const N = COL * 2 + 2;
  for (let r = 0; r < LIN; r++) for (let c = 0; c < N - 1; c++) {
    if (c === COL) continue;
    const a = r * N + c, b = a + 1, d = a + N, e = d + 1;
    g.i.push(a, d, b, b, d, e);
  }
  for (let r = 0; r < LIN; r++) {
    const a = r * N + COL, b = r * N + COL + 1, d = a + N, e = b + N;
    if (rows[r][COL][1] - FY >= ARCO_H - 0.05) g.i.push(a, d, b, b, d, e);
  }
  g.recomputeNormals();
  return g;
}
function tetoBoca() {
  const g = new Geo();
  const P = 0.8, uA = UF - 0.7, uB = 14, vA = -17.5, vB = 17.5; // passa bem do buraco do terreno: as bordas descem no morro longe dos vértices rebaixados
  const NU = Math.ceil((uB - uA) / P), NV = Math.ceil((vB - vA) / P);
  for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
    const u = uA + i * P, v = vA + j * P; const [x, z] = cavXZ(u, v);
    // nas bordas (lados e fundo) a tampa desce até o próprio morro: sem degrau nem "placa" saltada
    const t = terrainHeight(x, z), w = smoothP(0, 2.6, Math.min(uB - u, v - vA, vB - v));
    const wv = 1 - smoothP(8, 12, Math.abs(v)), alvo = Math.max(t, u < UF + 3 ? t + (alturaTetoBoca(v) - t) * wv : 0, Math.abs(v) < 5 ? FY + 8.6 : 0) + 0.2 + noise3(u * 0.5, 2, v * 0.5) * 0.25;
    const y = t - 0.06 + (alvo - t + 0.06) * w;
    g.p.push(x, y, z); g.n.push(0, 1, 0); g.c.push(1, 1, 1, 0);
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + 1, c = a + NV + 1, d = c + 1; g.i.push(a, b, c, b, d, c); }
  g.recomputeNormals();
  // mesma cor do morro em volta (antes era uma placa cinza/ferrugem que aparecia de longe)
  for (let k = 0; k < g.p.length / 3; k++) { const c = terrainColor(g.p[k * 3], g.p[k * 3 + 1], g.p[k * 3 + 2], Math.min(g.n[k * 3 + 1], terrainNormal(g.p[k * 3], g.p[k * 3 + 2])[1])); g.c[k * 4] = c[0]; g.c[k * 4 + 1] = c[1]; g.c[k * 4 + 2] = c[2]; g.c[k * 4 + 3] = 0; }
  return g;
}
// o terreno tira os quadrados que ficam inteiros atrás do paredão (a boca e o teto de pedra ocupam o lugar)
export function buracoBoca(x0, z0, x1, z1) {
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { const u = x * CAV.d[0] + z * CAV.d[1] - CAV.R0, v = x * CAV.s[0] + z * CAV.s[1]; if (u < UF + 0.2 || u > 7.5 || Math.abs(v) > 8) return false; }
  return true;
}

// só no desenho: os vértices logo atrás do paredão, na faixa do arco, descem para baixo do chão da caverna.
// Assim nenhum triângulo do terreno que cruza o paredão sobe atravessando a boca (o teto de pedra cobre por cima).
export function baixoBoca(x, z, y) {
  const u = x * CAV.d[0] + z * CAV.d[1] - CAV.R0, v = x * CAV.s[0] + z * CAV.s[1];
  if (u > UF + 0.1 && u < UF + 6.5 && Math.abs(v) < ARCO_V + 3.5) return Math.min(y, FY - 0.4);
  return y;
}
// ------------------------------------------------------------------ peças soltas
function pedra(g, u, y, v, r, achat = 0.75, seed = 0, cor = null) {
  const ic = icosphere(1, 2);
  for (let k = 0; k < ic.p.length; k += 3) {
    const x = ic.p[k], yy = ic.p[k + 1], z = ic.p[k + 2];
    const f = 1 + 0.28 * noise3(x * 1.8 + seed, yy * 1.8, z * 1.8 - seed) + 0.1 * noise3(x * 5 + seed, yy * 5, z * 5);
    ic.p[k] = x * f; ic.p[k + 1] = yy * f; ic.p[k + 2] = z * f;
  }
  ic.recomputeNormals();
  const [x, z] = cavXZ(u, v);
  g.put(ic, [x, y, z], [seed * 0.7, seed * 1.3, seed * 0.4], [r, r * achat, r * (0.85 + (seed % 1) * 0.3)], cor || ((px, py, pz) => corRocha(px, py, pz, 0.08)), MAT.ROCHA);
}
function cone(g, u, y, v, r, h, baixo, cor) {
  const [x, z] = cavXZ(u, v);
  const L = lathe([[r, 0], [r * 0.75, h * 0.3], [r * 0.4, h * 0.7], [0.02, h]], 10);
  g.put(L, [x, y, z], [baixo ? Math.PI : 0, u * 1.7, 0], 1, cor, MAT.ROCHA);
}
function madeira(g, a, b, esp, cor = [0.36, 0.25, 0.15]) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d);
  const yaw = Math.atan2(d[0], d[2]), pitch = -Math.asin(d[1] / L);
  g.put(box(esp, esp, L), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [pitch, yaw, 0], 1, (x, y, z) => cor.map((c) => c * (0.85 + 0.2 * noise3(x * 3, y * 9, z * 3))), MAT.MADEIRA);
}
function escora(g, u, meia, alto) {
  for (const s of [-1, 1]) madeira(g, W(u, FY - 0.1, s * meia), W(u, FY + alto, s * meia * 0.94), 0.3);
  madeira(g, W(u, FY + alto, -meia - 0.25), W(u, FY + alto, meia + 0.25), 0.34);
  for (const s of [-1, 1]) madeira(g, W(u, FY + alto - 0.7, s * meia * 0.95), W(u, FY + alto - 0.02, s * (meia - 0.7)), 0.16);
}
// tocha de parede (suporte de ferro + chama): devolve o ponto da chama
function tocha(g, p, yaw) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  g.put(box(0.18, 0.5, 0.08), [p[0] - fx * 0.05, p[1] - 0.35, p[2] - fz * 0.05], [0, yaw, 0], 1, [0.12, 0.11, 0.1], MAT.METAL);
  g.put(cylinder(0.035, 0.035, 0.55, 6), [p[0] + fx * 0.2, p[1] - 0.25, p[2] + fz * 0.2], [0.6, yaw, 0], 1, [0.14, 0.12, 0.1], MAT.METAL);
  g.put(cylinder(0.16, 0.09, 0.28, 10), [p[0] + fx * 0.36, p[1] - 0.02, p[2] + fz * 0.36], [0, 0, 0], 1, [0.16, 0.13, 0.1], MAT.METAL);
  return [p[0] + fx * 0.36, p[1] + 0.22, p[2] + fz * 0.36];
}

// ------------------------------------------------------------------ escada de pedra
function escada(g, luzes) {
  const E = ESCADA, d = (E.u1 - E.u0) / E.n;
  for (let i = 0; i < E.n; i++) {
    const u0 = E.u0 + i * d, u1 = u0 + d, top = alturaEscada(u0 + d * 0.5);
    const um = (u0 + u1) / 2;
    // base de cada degrau vai até o chão (a escada fica por cima do morro)
    let fundo = 1e9; for (const v of [-E.meia, 0, E.meia]) for (const u of [u0, u1]) fundo = Math.min(fundo, terrainHeight(...cavXZ(u, v)));
    const hb = top - fundo + 0.4;
    const [x, z] = cavXZ(um, 0);
    g.put(rbox(E.meia * 2, hb, d + 0.06, 0.05), [x, top - hb / 2, z], [0, YAW0, 0], 1, (px, py, pz) => mixc(corRocha(px, py, pz, 0.2), [0.5, 0.47, 0.42], 0.35), MAT.CONCRETO);
  }
  // mureta de pedra inclinada dos dois lados (acompanha a escada, entra no chão embaixo)
  {
    const ua = E.u0 - 0.3, ub = E.u1, ha = alturaEscada(E.u0 + 0.1) + 0.55, hbx = FY + 0.55, L = Math.hypot(ub - ua, hbx - ha), inc = Math.atan2(hbx - ha, ub - ua);
    for (const s of [-1, 1]) {
      const [x, z] = cavXZ((ua + ub) / 2, s * (E.meia + 0.32));
      g.put(box(0.62, 3.4, L), [x, (ha + hbx) / 2 - 1.7, z], [-inc, YAW0, 0], 1, (px, py, pz) => mixc(corRocha(px, py, pz, 0.12), [0.42, 0.39, 0.35], 0.3), MAT.CONCRETO);
      g.put(box(0.72, 0.12, L + 0.1), [x, (ha + hbx) / 2 + 0.03, z], [-inc, YAW0, 0], 1, [0.52, 0.49, 0.44], MAT.CONCRETO);
    }
  }
  // patamar na frente da boca
  { const u0 = E.u1, u1 = UF + 1.2, um = (u0 + u1) / 2, [x, z] = cavXZ(um, 0); const hb = FY - terrainHeight(x, z) + 0.6; g.put(rbox(E.meia * 2 + 1.2, hb, u1 - u0 + 0.1, 0.05), [x, FY - hb / 2, z], [0, YAW0, 0], 1, (px, py, pz) => mixc(corRocha(px, py, pz, 0.2), [0.5, 0.47, 0.42], 0.4), MAT.CONCRETO); }
  // pilares com tochas no pé e no alto da escada
  for (const [u, h] of [[E.u0 - 0.2, alturaEscada(E.u0 + 0.1)], [E.u1 - 0.3, FY]]) for (const s of [-1, 1]) {
    const [x, z] = cavXZ(u, s * (E.meia + 0.4));
    const hb = h - Math.min(terrainHeight(x, z), h) + 2.2;
    g.put(rbox(0.75, hb, 0.75, 0.1), [x, h + 1.9 - hb / 2, z], [0, YAW0, 0], 1, (px, py, pz) => corRocha(px, py, pz, 0.25), MAT.ROCHA);
    const ch = tocha(g, [x, h + 2.25, z], YAW0 + Math.PI);
    luzes.push({ pos: ch, col: [2.6, 1.4, 0.5], range: 11, fogo: true });
  }
}

// ------------------------------------------------------------------ porta-cofre redonda
const COR_NIVEL = { facil: [0.25, 0.95, 0.35], medio: [1, 0.6, 0.12], dificil: [1, 0.15, 0.1] };
function portaCofre(R, P, luzes) {
  const def = GUARDIOES[P.nivel];
  const root = new Node('porta_' + P.nivel);
  const yaw = P.yaw + Math.PI; // a porta olha para o centro do salão
  const p = W(P.u, FY, P.v);
  root.at(p[0], p[1], p[2]).rot(0, yaw, 0);
  const g = new Geo();
  const RA = 2.55; // raio da porta
  const cy = RA + 0.25;
  // bloco de rocha (a parede reta onde a porta fica embutida)
  { const bl = icosphere(1, 3); for (let k = 0; k < bl.p.length; k += 3) { const x = bl.p[k], y = bl.p[k + 1], z = bl.p[k + 2]; const f = 1 + 0.16 * noise3(x * 1.7 + p[0], y * 1.7, z * 1.7) + 0.06 * noise3(x * 5, y * 5, z * 5 + p[2]); bl.p[k] *= f; bl.p[k + 1] *= f; bl.p[k + 2] *= f; } bl.recomputeNormals(); g.put(bl, [0, cy + 0.3, -2.8], [0, 0, 0], [5.9, 5.6, 2.4], (x, y, z) => corRocha(x + p[0], y + p[1], z + p[2], 0.04), MAT.ROCHA); }
  // moldura de concreto/rocha cortada na parede
  g.put(cylinder(RA + 0.95, RA + 0.95, 0.9, 40), [0, cy, -0.35], [Math.PI / 2, 0, 0], 1, (x, y, z) => corRocha(x + p[0], y, z + p[2], 0.3), MAT.CONCRETO);
  // anel de aço grosso com parafusos
  g.put(torus(RA + 0.35, 0.32, 48, 12), [0, cy, 0.15], [Math.PI / 2, 0, 0], 1, [0.42, 0.43, 0.45], MAT.METAL);
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; g.put(sphere(0.11, 8, 6), [Math.cos(a) * (RA + 0.35), cy + Math.sin(a) * (RA + 0.35), 0.45], [0, 0, 0], 1, [0.6, 0.6, 0.6], MAT.METAL); }
  // dobradiça grossa do lado
  for (const dy of [-1.4, 1.4]) g.put(rbox(0.7, 0.8, 0.7, 0.1), [RA + 0.55, cy + dy, 0.25], [0, 0, 0], 1, [0.32, 0.33, 0.35], MAT.METAL);
  g.put(cylinder(0.22, 0.22, 3.6, 14), [RA + 0.55, cy, 0.45], [0, 0, 0], 1, [0.5, 0.5, 0.52], MAT.METAL);
  // gaiolas das lâmpadas
  for (const sx of [-1, 1]) { g.put(cylinder(0.27, 0.27, 0.5, 8, false), [sx * (RA + 1.5), cy + 1.7, 0.55], [0, 0, 0], 1, [0.15, 0.15, 0.15], MAT.METAL); g.put(box(0.3, 0.4, 0.3), [sx * (RA + 1.5), cy + 1.7, 0.3], [0, 0, 0], 1, [0.2, 0.2, 0.2], MAT.METAL); }
  const moldura = new Node('moldura'); moldura.mesh = R.createMesh(g, { rough: 0.55, metal: 0.4 }); root.add(moldura);
  // a porta em si (gira para abrir): disco com degraus, ferrolhos e o volante
  const porta = new Node('folha'); porta.at(RA + 0.55, cy, 0.25); root.add(porta);
  const f = new Geo();
  const X = -(RA + 0.55);
  f.put(cylinder(RA, RA, 0.55, 48), [X, 0, 0.1], [Math.PI / 2, 0, 0], 1, [0.5, 0.51, 0.53], MAT.METAL);
  f.put(cylinder(RA * 0.8, RA * 0.8, 0.16, 48), [X, 0, 0.42], [Math.PI / 2, 0, 0], 1, [0.6, 0.61, 0.63], MAT.METAL);
  f.put(torus(RA * 0.8, 0.06, 48, 6), [X, 0, 0.5], [Math.PI / 2, 0, 0], 1, [0.36, 0.37, 0.39], MAT.METAL);
  f.put(torus(RA * 0.93, 0.05, 48, 6), [X, 0, 0.4], [Math.PI / 2, 0, 0], 1, [0.36, 0.37, 0.39], MAT.METAL);
  // listras de aviso na borda
  for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; f.put(box(0.42, 0.18, 0.05), [X + Math.cos(a) * RA * 0.865, Math.sin(a) * RA * 0.865, 0.44], [0, 0, a + Math.PI / 2], 1, k % 2 ? [0.08, 0.08, 0.08] : COR_NIVEL[P.nivel].map((c) => c * 0.85), MAT.PINTADO); }
  // ferrolhos radiais
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; f.put(cylinder(0.13, 0.13, 0.75, 10), [X + Math.cos(a) * RA * 0.55, Math.sin(a) * RA * 0.55, 0.55], [0, 0, a + Math.PI / 2], 1, [0.72, 0.72, 0.7], MAT.METAL); }
  // volante (roda de leme) no meio
  f.put(cylinder(0.32, 0.32, 0.5, 18), [X, 0, 0.7], [Math.PI / 2, 0, 0], 1, [0.3, 0.3, 0.32], MAT.METAL);
  f.put(torus(1.05, 0.08, 40, 8), [X, 0, 0.92], [Math.PI / 2, 0, 0], 1, [0.75, 0.75, 0.72], MAT.METAL);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI; f.put(cylinder(0.05, 0.05, 2.1, 6), [X, 0, 0.92], [0, 0, a], 1, [0.7, 0.7, 0.68], MAT.METAL); }
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; f.put(sphere(0.1, 8, 6), [X + Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0.92], [0, 0, 0], 1, [0.8, 0.2, 0.15], MAT.PINTADO); }
  porta.mesh = R.createMesh(f, { rough: 0.4, metal: 0.6 });
  // lâmpada da cor do nível em cima e a placa
  const lg = new Geo();
  for (const sx of [-1, 1]) { lg.put(sphere(0.2, 12, 8), [sx * (RA + 1.5), cy + 1.7, 0.55], [0, 0, 0], [1, 1.2, 1], [1, 1, 1]); }
  const lamp = new Node('lamp'); lamp.mesh = R.createMesh(lg, { color: COR_NIVEL[P.nivel], emissive: COR_NIVEL[P.nivel], glow: 2.2, castShadow: false }); root.add(lamp);
  const cor = P.nivel === 'facil' ? '#3fe06a' : P.nivel === 'medio' ? '#ffa12a' : '#ff3b2b';
  const placa = textQuad(R, [def.rotulo, def.nome.toUpperCase()], 3.6, 1.35, { px: 720, bg: '#17130f', border: cor, color: cor });
  placa.at(0, cy + RA + 1.6, 0.8); root.add(placa);
  const wl = W(P.u - Math.cos(P.ang) * 1.6, FY + cy + RA + 0.6, P.v - Math.sin(P.ang) * 1.6);
  luzes.push({ pos: wl, col: COR_NIVEL[P.nivel].map((c) => c * 2.2), range: 9, porta: P.nivel });
  return { root, porta, lamp, nivel: P.nivel };
}

// ------------------------------------------------------------------ montagem
export function construirCaverna(R) {
  const root = new Node('caverna');
  const dentro = new Node('caverna_dentro'); root.add(dentro);
  const luzes = [];
  // casca, paredão e teto de pedra
  const sh = new Node('casca'); sh.mesh = R.createMesh(casca(), { rough: 0.95, doubleSide: true, castShadow: false }); dentro.add(sh);
  const pd = new Node('paredao'); pd.mesh = R.createMesh(paredao(), { rough: 0.95, doubleSide: true, castShadow: false }); root.add(pd);
  const tb = new Node('tetoBoca'); tb.mesh = R.createMesh(tetoBoca(), { rough: 0.95, castShadow: false, kind: MAT.TERRENO }); root.add(tb);
  // escada, escoras do túnel, pedras e estalactites
  const ge = new Geo(); // escada e pilares (aparecem de longe)
  escada(ge, luzes);
  const g = new Geo(); // o resto fica lá dentro
  for (const u of [UF + 0.6, -7.5, -2.5, 2.2]) escora(g, u, 3.15, 4.35);
  // viga do arco da entrada
  madeira(g, W(UF - 0.1, FY + 4.6, -3.4), W(UF - 0.1, FY + 4.6, 3.4), 0.42, [0.3, 0.21, 0.13]);
  let seed = 1;
  // pedras no pé da parede do salão e do túnel
  for (let k = 0; k < 70; k++) {
    const a = (k / 70) * Math.PI * 2 + Math.sin(k * 7.3) * 0.05;
    const r = CAV_SALAO.r - 0.6 - Math.abs(Math.sin(k * 3.1)) * 0.8;
    const u = CAV_SALAO.u + Math.cos(a) * r, v = Math.sin(a) * r;
    if (u < 7 && Math.abs(v) < 5) continue; // entrada do túnel
    if (CAV_PORTAS.some((P) => Math.hypot(P.u - u, P.v - v) < 3.6)) continue; // frente das portas
    pedra(g, u, FY + 0.1, v, 0.5 + Math.abs(Math.sin(k * 1.7)) * 0.9, 0.7, (seed += 0.37));
  }
  for (let u = UF + 1; u < 4; u += 1.3) for (const s of [-1, 1]) pedra(g, u + Math.sin(u) * 0.3, FY + 0.05, s * (3.1 - Math.abs(Math.sin(u * 2.1)) * 0.3), 0.32 + Math.abs(Math.sin(u * 3.7)) * 0.3, 0.6, (seed += 0.37));
  // estalactites e estalagmites (só no salão, longe do caminho)
  for (let k = 0; k < 46; k++) {
    const a = k * 2.399, rr = Math.sqrt((k + 0.5) / 46) * (CAV_SALAO.r - 1.5);
    const u = CAV_SALAO.u + Math.cos(a) * rr, v = Math.sin(a) * rr;
    const tt = FY + tetoVis(u, v, 0) - 0.25;
    cone(g, u, tt + 0.2, v, 0.22 + (k % 4) * 0.08, 0.9 + (k % 5) * 0.5, true, (x, y, z) => corRocha(x, y, z, 0.18));
    if (rr > 9.5 && k % 3 === 0 && !CAV_PORTAS.some((P) => Math.hypot(P.u - u, P.v - v) < 5 || Math.hypot(P.uf - u, P.vf - v) < 4.5)) cone(g, u, FY, v, 0.35 + (k % 3) * 0.12, 0.8 + (k % 4) * 0.4, false, (x, y, z) => corRocha(x, y, z, 0.15));
  }
  // tochas no salão (entre as portas) e no túnel
  const tochas = [];
  for (const a of [-1.55, -0.48, 0.48, 1.55, -2.35, 2.35]) {
    const r = CAV_SALAO.r - 0.45, u = CAV_SALAO.u + Math.cos(a) * r, v = Math.sin(a) * r;
    tochas.push({ p: W(u, FY + 3.2, v), yaw: cavYaw(a) + Math.PI });
  }
  for (const u of [-7.5, 2.2]) for (const s of [-1, 1]) tochas.push({ p: W(u + 0.4, FY + 3.0, s * 3.05), yaw: cavYaw(s > 0 ? -Math.PI / 2 : Math.PI / 2) });
  for (const T of tochas) luzes.push({ pos: tocha(g, T.p, T.yaw), col: [2.6, 1.45, 0.55], range: 12, fogo: true });
  // braseiro no meio do salão
  { const p = W(CAV_SALAO.u - 1, FY, 0); g.put(cylinder(0.9, 0.6, 0.7, 16), [p[0], FY + 0.35, p[2]], [0, 0, 0], 1, [0.14, 0.12, 0.1], MAT.METAL); g.put(cylinder(0.25, 0.4, 0.9, 10), [p[0], FY - 0.1, p[2]], [0, 0, 0], 1, [0.1, 0.1, 0.1], MAT.METAL); for (let k = 0; k < 7; k++) { const a = k * 0.9; g.put(box(0.12, 0.12, 1.1), [p[0] + Math.cos(a) * 0.25, FY + 0.8, p[2] + Math.sin(a) * 0.25], [0.6, a, 0], 1, [0.25, 0.15, 0.08], MAT.MADEIRA); } luzes.push({ pos: [p[0], FY + 1.6, p[2]], col: [3.4, 1.7, 0.6], range: 18, fogo: true, braseiro: true }); }
  const det = new Node('detalhes'); det.mesh = R.createMesh(g, { rough: 0.85 }); dentro.add(det);
  const esc = new Node('escada'); esc.mesh = R.createMesh(ge, { rough: 0.85 }); root.add(esc);
  // chamas (malha emissiva única)
  const fg = new Geo();
  for (const L of luzes) if (L.fogo) { const p = L.pos; const s = L.braseiro ? 2.2 : 1; fg.put(lathe([[0.14 * s, 0], [0.12 * s, 0.12 * s], [0.07 * s, 0.3 * s], [0.0, 0.5 * s]], 10), [p[0], p[1] - (L.braseiro ? 0.75 : 0.2), p[2]], [0, 0, 0], 1, [1, 0.6, 0.2]); }
  const chamas = new Node('chamas'); chamas.mesh = R.createMesh(fg, { emissive: [1, 0.55, 0.15], glow: 3, rough: 1, castShadow: false }); root.add(chamas);
  // placa sobre a entrada
  const pl = textQuad(R, ['CAVERNA DOS GUARDIÕES', 'Vença os bosses e conquiste as peças da estátua'], 5.6, 1.4, { px: 900, bg: '#1d1712', border: '#d9b44a', color: '#f3d892' });
  { const p = W(UF - 0.55, FY + ARCO_H + 1.05, 0); pl.at(p[0], p[1], p[2]).rot(0, YAW0 + Math.PI, 0); root.add(pl); }
  // portas
  const portas = CAV_PORTAS.map((P) => portaCofre(R, P, luzes));
  for (const P of portas) dentro.add(P.root);
  return { root, dentro, luzes, portas, chamas, centro: W(4, FY, 0) };
}
