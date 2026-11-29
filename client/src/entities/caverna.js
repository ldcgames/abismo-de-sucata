// Caverna do boss ("Mina Velha"): geometria estática + peças que se mexem (grade, portão, parede, botões, gerador).
// A forma (chão, teto, salas) vem de shared/world.js (cavSDF, cavTeto) e os obstáculos de shared/caverna.js:
// o que se vê é exatamente onde se pisa e onde as balas batem.
import { Node } from '../engine/renderer.js';
import { Geo, MAT, sphere, cylinder, box, rbox, icosphere, torus, tube, lathe } from '../engine/geometry.js';
import { CAV, CAV_SALAS, cavXZ, cavSDF, cavTeto, cavYaw, terrainHeight, noise3 } from '../../shared/world.js';
import { CAV_PARKOUR, CAV_BORDAS, CAV_BOTOES, CAV_GERADOR, CAV_GRADE, CAV_PORTAO, CAV_PAREDE, CAV_ESTATUA, CAV_DAIS } from '../../shared/caverna.js';
import { ESTATUA_PECAS } from '../../shared/data.js';
import { pieceGeo, ESCALA_ESTATUA, MAT_OURO, COR_OURO } from './statue.js';
import { ESTATUA } from '../../shared/world.js';
import { textQuad } from './station.js';

const FY = CAV.FY;
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cl = (x, a, b) => Math.max(a, Math.min(b, x));
// posição do mundo a partir de (u, y, v) da caverna
export const W = (u, y, v) => { const [x, z] = cavXZ(u, v); return [x, y, z]; };
const YAW0 = cavYaw(0); // yaw do mundo de quem olha para dentro da caverna (+u)

// ------------------------------------------------------------------ teto "visual" (paredes um pouco mais para fora que a colisão)
function tetoVis(u, v, alarga) {
  let t = 0;
  for (const S of CAV_SALAS) {
    const d = S.sdf(u, v) - alarga; if (d >= 0) continue;
    const k = Math.min(1, -(S.tsdf ? S.tsdf(u, v) - alarga : d) / S.rd);
    t = Math.max(t, S.topo * Math.sqrt(1 - (1 - k) * (1 - k)));
  }
  return t;
}
const ROCHA_ESC = [0.21, 0.19, 0.17], ROCHA_MED = [0.34, 0.31, 0.27], ROCHA_CLARA = [0.48, 0.44, 0.38], FERRUGEM = [0.42, 0.24, 0.12], TERRA = [0.27, 0.22, 0.17];
function corRocha(x, y, z, extra = 0) {
  const n = noise3(x * 0.35, y * 0.35, z * 0.35), n2 = noise3(x * 1.7, y * 1.7, z * 1.7), veio = Math.abs(noise3(x * 0.12 + 5, y * 0.6, z * 0.12));
  let c = mixc(ROCHA_ESC, ROCHA_MED, cl(0.5 + n * 0.8, 0, 1));
  c = mixc(c, ROCHA_CLARA, cl((n2 - 0.25) * 1.6, 0, 0.6));
  if (veio < 0.05) c = mixc(c, FERRUGEM, 0.6); // veios de minério
  return c.map((k) => k * (0.92 + extra));
}

// ------------------------------------------------------------------ casca: chão + domo (uma superfície fechada)
function casca() {
  const g = new Geo(), PASSO = 0.85;
  const u0 = -10, u1 = 117, v0 = -26.5, v1 = 26.5;
  const NU = Math.ceil((u1 - u0) / PASSO), NV = Math.ceil((v1 - v0) / PASSO);
  const alt = (u, v) => 0.3 + 0.7 * (0.5 + 0.5 * noise3(u * 0.21, 3.1, v * 0.21)); // quanto a parede visual fica para fora (0,3–1 m)
  const pts = [];
  for (let i = 0; i <= NU; i++) {
    const row = [];
    for (let j = 0; j <= NV; j++) {
      const u = Math.min(u1, u0 + i * PASSO), v = v0 + j * PASSO;
      const al = alt(u, v), d = cavSDF(u, v) - al;
      // chão: igual ao da física no meio; perto da parede sobe em cascalho
      const dF = cavSDF(u, v);
      let chao = FY + (dF > -2.2 ? Math.min(2.2, dF + 2.2) * 0.22 : 0) + noise3(u * 0.8, 0, v * 0.8) * 0.04;
      if (dF > -0.45) chao += Math.max(0, dF + 0.45) * 0.5; // o pé da parede
      let teto = FY + tetoVis(u, v, al);
      const k = cl(-d / 2.5, 0, 1);
      teto -= (0.55 + 0.5 * noise3(u * 0.31, 7, v * 0.31) + 0.25 * noise3(u * 1.3, 9, v * 1.3)) * k * 1.1;
      teto = Math.max(teto, chao);
      row.push({ u, v, d, chao, teto });
    }
    pts.push(row);
  }
  // vértices (chão e teto separados)
  const iF = [], iT = [];
  for (let i = 0; i <= NU; i++) {
    iF.push([]); iT.push([]);
    for (let j = 0; j <= NV; j++) {
      const P = pts[i][j];
      const [x, z] = cavXZ(P.u, P.v);
      iF[i].push(g.vcount); g.p.push(x, P.chao, z); g.n.push(0, 1, 0); g.u.push(P.u * 0.25, P.v * 0.25, MAT.ROCHA, 0);
      let cF = corRocha(x, P.chao, z, -0.12); cF = mixc(cF, TERRA, 0.45);
      if (noise3(P.u * 0.4, 1, P.v * 0.4) > 0.35) cF = mixc(cF, [0.12, 0.12, 0.12], 0.4); // poças úmidas
      g.c.push(...cF, 0);
      iT[i].push(g.vcount); g.p.push(x, P.teto, z); g.n.push(0, -1, 0); g.u.push(P.u * 0.25, P.v * 0.25, MAT.ROCHA, 0);
      g.c.push(...corRocha(x, P.teto, z, 0), 0);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    if (pts[i][j].d > 0.4 && pts[i + 1][j].d > 0.4 && pts[i][j + 1].d > 0.4 && pts[i + 1][j + 1].d > 0.4) continue;
    const a = iF[i][j], b = iF[i][j + 1], c = iF[i + 1][j], d = iF[i + 1][j + 1];
    g.i.push(a, b, c, b, d, c); // chão virado para cima
    const A = iT[i][j], Bt = iT[i][j + 1], Ct = iT[i + 1][j], D = iT[i + 1][j + 1];
    g.i.push(A, Ct, Bt, Bt, Ct, D); // teto virado para baixo
  }
  g.recomputeNormals();
  // garante a orientação: normais do chão para cima e do teto para baixo
  return g;
}

// ------------------------------------------------------------------ paredão da boca (arco) + teto de pedra por cima
const UF = -9.8; // onde fica o paredão
function arcoV(h) { return h >= 7.2 ? 0 : 5.2 * Math.sqrt(Math.max(0, 1 - (h / 7.2) ** 2)); }
export function alturaTetoBoca(v) { const [x, z] = cavXZ(UF, v); return Math.max(terrainHeight(x, z), FY + 9.4 + Math.abs(v) * 0.15); }
function paredao() {
  const g = new Geo();
  const VW = 13.5, LIN = 26, COL = 16;
  const rows = [];
  for (let r = 0; r <= LIN; r++) {
    const row = [];
    for (let c = 0; c <= COL * 2 + 1; c++) {
      // metade esquerda (c 0..COL) vai de -VW até -arco; direita (COL+1..) de +arco até +VW
      const esq = c <= COL, t = esq ? c / COL : (c - COL - 1) / COL;
      const vTopo = (v) => alturaTetoBoca(v);
      // a altura de cada linha vai do chão até o topo daquela coluna
      const vGuess = esq ? -VW + t * VW : t * VW;
      const topo = vTopo(vGuess);
      const y = FY - 0.6 + (topo - FY + 0.9) * (r / LIN);
      const a = arcoV(y - FY);
      const v = esq ? -VW + t * (VW - a) : a + t * (VW - a);
      const borda = Math.min(Math.abs(Math.abs(v) - a), y - FY + 0.6, 2.5) / 2.5; // perto do arco a rocha "entra"
      const dsp = (0.35 + 0.9 * (0.5 + 0.5 * noise3(v * 0.4, y * 0.4, 1))) * (0.35 + 0.65 * borda) + noise3(v * 1.6, y * 1.6, 3) * 0.18;
      const [x, z] = cavXZ(UF - dsp, v);
      row.push([x, y, z]);
    }
    rows.push(row);
  }
  for (let r = 0; r <= LIN; r++) for (const p of rows[r]) { g.p.push(...p); g.n.push(...CAV.d.map((k) => -k).slice(0, 1), 0, -CAV.d[1]); g.u.push(p[0] * 0.3, p[1] * 0.3, MAT.ROCHA, 0); g.c.push(...corRocha(p[0], p[1], p[2], 0.05), 0); }
  const N = COL * 2 + 2;
  for (let r = 0; r < LIN; r++) for (let c = 0; c < N - 1; c++) {
    if (c === COL) continue; // não liga as duas metades por cima do arco (o vão do arco)
    const a = r * N + c, b = a + 1, d = a + N, e = d + 1;
    g.i.push(a, d, b, b, d, e);
  }
  // acima do topo do arco as duas metades se encontram (fecha a faixa do meio)
  for (let r = 0; r < LIN; r++) {
    const a = r * N + COL, b = r * N + COL + 1, d = a + N, e = b + N;
    if (rows[r][COL][1] - FY >= 7.15) g.i.push(a, d, b, b, d, e);
  }
  g.recomputeNormals();
  return g;
}
// teto de pedra sobre a boca (de UF até dentro do morro): cobre o buraco do terreno
function tetoBoca() {
  const g = new Geo();
  const P = 0.9, uA = UF - 0.6, uB = 9, vA = -14, vB = 14;
  const NU = Math.ceil((uB - uA) / P), NV = Math.ceil((vB - vA) / P);
  for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
    const u = uA + i * P, v = vA + j * P; const [x, z] = cavXZ(u, v);
    let y = Math.max(terrainHeight(x, z), u < 0 ? alturaTetoBoca(v) : 0, FY + 9.4);
    y += 0.25 + noise3(u * 0.5, 2, v * 0.5) * 0.35;
    g.p.push(x, y, z); g.n.push(0, 1, 0); g.u.push(u * 0.3, v * 0.3, MAT.ROCHA, 0);
    g.c.push(...mixc(corRocha(x, y, z, 0.1), [0.3, 0.33, 0.2], 0.25), 0);
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + 1, c = a + NV + 1, d = c + 1; g.i.push(a, b, c, b, d, c); }
  g.recomputeNormals();
  return g;
}
// o terreno tira estes quadrados (a boca e o teto de pedra ocupam o lugar)
export function buracoBoca(x0, z0, x1, z1) {
  // só tira o quadrado inteiro que fica atrás do paredão (nenhum canto na frente dele)
  let ok = true;
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { const [u, v] = cavUVlocal(x, z); if (u < UF + 0.2 || u > 12 || Math.abs(v) > 15) ok = false; }
  return ok;
}
function cavUVlocal(x, z) { return [x * CAV.d[0] + z * CAV.d[1] - CAV.R0, x * CAV.s[0] + z * CAV.s[1]]; }

// ------------------------------------------------------------------ peças soltas (pedras, estalactites, escoras, trilhos, lampiões)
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
  // viga quadrada de a até b (pontos do mundo)
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d);
  const yaw = Math.atan2(d[0], d[2]), pitch = -Math.asin(d[1] / L);
  g.put(box(esp, esp, L), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [pitch, yaw, 0], 1, (x, y, z) => cor.map((c) => c * (0.85 + 0.2 * noise3(x * 3, y * 9, z * 3))), MAT.MADEIRA);
}
function escora(g, u, meia, alto, luzes, lamp = true) {
  // portal de mina: dois esteios, uma travessa e calços
  for (const s of [-1, 1]) madeira(g, W(u, FY - 0.1, s * meia), W(u, FY + alto, s * meia * 0.94), 0.28);
  madeira(g, W(u, FY + alto, -meia - 0.2), W(u, FY + alto, meia + 0.2), 0.32);
  for (const s of [-1, 1]) madeira(g, W(u, FY + alto - 0.7, s * meia * 0.95), W(u, FY + alto - 0.02, s * (meia - 0.7)), 0.16);
  if (lamp) {
    const p = W(u, FY + alto - 0.55, 0.0);
    g.put(cylinder(0.012, 0.012, 0.4, 4), [p[0], p[1] + 0.3, p[2]], [0, 0, 0], 1, [0.1, 0.1, 0.1], MAT.METAL);
    luzes.push({ pos: [p[0], p[1] - 0.1, p[2]], col: [2.4, 1.7, 0.9], range: 13, lamp: p });
  }
}
function lampiao(R, luzes) {
  // os bulbos acesos (malha emissiva única)
  const g = new Geo();
  for (const L of luzes) {
    if (!L.lamp) continue;
    const p = L.lamp;
    g.put(sphere(0.13, 10, 8), [p[0], p[1] + 0.02, p[2]], [0, 0, 0], [1, 1.25, 1], [1, 0.8, 0.45]);
    g.put(cylinder(0.16, 0.12, 0.08, 10), [p[0], p[1] + 0.22, p[2]], [0, 0, 0], 1, [0.2, 0.2, 0.2]);
  }
  const n = new Node('lampioes'); n.mesh = R.createMesh(g, { emissive: [1, 0.75, 0.4], glow: 2.2, rough: 0.4, castShadow: false }); return n;
}
function trilho(g, a, b) {
  // trilhos de mina de a até b (u), no meio da galeria
  for (let u = a; u < b; u += 0.9) madeira(g, W(u, FY + 0.05, -0.75), W(u, FY + 0.05, 0.75), 0.14, [0.28, 0.2, 0.13]);
  for (const s of [-0.5, 0.5]) { const p0 = W(a, FY + 0.16, s), p1 = W(b, FY + 0.16, s); const d = [p1[0] - p0[0], 0, p1[2] - p0[2]], L = Math.hypot(d[0], d[2]); g.put(box(0.07, 0.09, L), [(p0[0] + p1[0]) / 2, FY + 0.16, (p0[2] + p1[2]) / 2], [0, Math.atan2(d[0], d[2]), 0], 1, [0.35, 0.2, 0.12], MAT.METAL); }
}

// ------------------------------------------------------------------ peças do parkour (a física é a caixa; aqui é a aparência)
function blocoParkour(g, b, seed) {
  const cu = (b.u0 + b.u1) / 2, cv = (b.v0 + b.v1) / 2, su = b.u1 - b.u0, sv = b.v1 - b.v0, h = b.h;
  const [x, z] = cavXZ(cu, cv), yaw = YAW0;
  const P = (du, y, dv) => { const [px, pz] = cavXZ(cu + du, cv + dv); return [px, y, pz]; };
  if (b.tipo === 'caixa') {
    // caixotes empilhados até a altura
    const n = Math.max(1, Math.round(h / 0.9)), hh = h / n;
    for (let k = 0; k < n; k++) {
      const s = 1 - k * 0.04, r = (k % 2 ? 0.12 : -0.08);
      g.put(rbox(su * s, hh - 0.02, sv * s, 0.04), [x, FY + hh * (k + 0.5), z], [0, yaw + r, 0], 1, (px, py, pz) => [0.55, 0.4, 0.22].map((c) => c * (0.8 + 0.25 * noise3(px * 4, py * 11, pz * 4))), MAT.MADEIRA);
      for (const t of [-0.5, 0.5]) g.put(box(su * s + 0.03, 0.08, 0.1), [x, FY + hh * (k + 0.5) + t * (hh - 0.15), z], [0, yaw + r, 0], 1, [0.3, 0.2, 0.1], MAT.MADEIRA);
    }
  } else if (b.tipo === 'barril') {
    // tambores de óleo enferrujados (em pé, empilhados num estrado)
    const n = Math.max(1, Math.round(h / 0.95)), hh = h / n;
    for (let k = 0; k < n; k++) for (const [du, dv] of [[-0.38, -0.38], [0.38, 0.38], [0.38, -0.38], [-0.38, 0.38]]) {
      const p = P(du, FY + hh * (k + 0.5), dv);
      g.put(cylinder(0.38, 0.38, hh - 0.04, 16), p, [0, 0, 0], 1, (px, py, pz) => mixc([0.16, 0.3, 0.45], FERRUGEM, cl(0.5 + noise3(px * 3, py * 3, pz * 3), 0, 1)), MAT.METAL);
      g.put(torus(0.385, 0.025, 16, 4), [p[0], p[1] + hh * 0.2, p[2]], [0, 0, 0], 1, [0.25, 0.22, 0.2], MAT.METAL);
    }
  } else if (b.tipo === 'rocha') {
    // pilar de rocha com o topo plano (onde se pisa)
    const ic = icosphere(1, 2);
    for (let k = 0; k < ic.p.length; k += 3) {
      const yy = ic.p[k + 1]; const f = 1 + 0.2 * noise3(ic.p[k] * 2 + seed, yy * 2, ic.p[k + 2] * 2);
      ic.p[k] *= f; ic.p[k + 2] *= f; ic.p[k + 1] = yy > 0.55 ? 1 : yy; // topo achatado
    }
    ic.recomputeNormals();
    g.put(ic, [x, FY + h / 2 - 0.02, z], [0, seed, 0], [su * 0.62, h / 2 + 0.02, sv * 0.62], (px, py, pz) => corRocha(px, py, pz, 0.12), MAT.ROCHA);
  } else if (b.tipo === 'andaime' || b.tipo === 'viga') {
    // tablado/viga de madeira em cima de esteios
    const esp = 0.16;
    g.put(rbox(su, esp, sv, 0.03), [x, FY + h - esp / 2, z], [0, yaw, 0], 1, [0.52, 0.38, 0.22], MAT.MADEIRA);
    for (const du of [-su / 2 + 0.15, su / 2 - 0.15]) for (const dv of b.tipo === 'viga' ? [0] : [-sv / 2 + 0.15, sv / 2 - 0.15]) {
      const a = P(du, FY - 0.05, dv), c = P(du, FY + h - esp, dv); madeira(g, a, c, 0.18);
    }
    for (const du of [-su / 2 + 0.15, su / 2 - 0.15]) madeira(g, P(du, FY + 0.3, b.tipo === 'viga' ? 0 : -sv / 2 + 0.15), P(du, FY + h - 0.3, b.tipo === 'viga' ? 0 : sv / 2 - 0.15), 0.08);
  } else if (b.tipo === 'carrinho') {
    // vagonete de mina cheio de minério
    g.put(rbox(su * 0.95, h * 0.62, sv * 0.8, 0.06), [x, FY + h * 0.55, z], [0, yaw, 0], 1, (px, py, pz) => mixc([0.3, 0.3, 0.32], FERRUGEM, cl(0.4 + noise3(px * 3, py * 3, pz * 3), 0, 1)), MAT.METAL);
    for (const du of [-0.45, 0.45]) for (const dv of [-0.5, 0.5]) { const p = P(du, FY + 0.18, dv); g.put(cylinder(0.18, 0.18, 0.08, 14), p, [0, yaw, Math.PI / 2], 1, [0.15, 0.15, 0.15], MAT.METAL); }
    for (let k = 0; k < 7; k++) pedra(g, cu + (Math.sin(k * 2.3) * su * 0.3), FY + h - 0.05, cv + Math.cos(k * 1.7) * sv * 0.25, 0.22, 0.7, k + seed, (px, py, pz) => mixc(corRocha(px, py, pz), [0.5, 0.35, 0.18], 0.35));
  }
}
function borda(g, b, seed) {
  // prateleira de rocha saindo da parede (com o topo plano) + guarda-corpo de madeira na beira
  const cu = (b.u0 + b.u1) / 2, cv = (b.v0 + b.v1) / 2, su = b.u1 - b.u0, sv = b.v1 - b.v0;
  const [x, z] = cavXZ(cu, cv);
  const ic = icosphere(1, 3);
  for (let k = 0; k < ic.p.length; k += 3) { const yy = ic.p[k + 1]; const f = 1 + 0.18 * noise3(ic.p[k] * 2 + seed, yy * 2, ic.p[k + 2] * 2); ic.p[k] *= f; ic.p[k + 2] *= f; ic.p[k + 1] = yy > 0.6 ? 1 : yy; }
  ic.recomputeNormals();
  g.put(ic, [x, FY + b.h / 2, z], [0, YAW0, 0], [sv * 0.62, b.h / 2 + 0.02, su * 0.6], (px, py, pz) => corRocha(px, py, pz, 0.1), MAT.ROCHA);
}

// ------------------------------------------------------------------ montagem
export function construirCaverna(R) {
  const root = new Node('caverna');
  const luzes = []; // { pos, col, range }
  // casca
  const sh = casca();
  const nCasca = new Node('caverna_casca'); nCasca.mesh = R.createMesh(sh, { rough: 0.92, kind: MAT.ROCHA, texScale: 0.7, castShadow: false }); root.add(nCasca);
  // paredão e teto da boca
  const pa = new Node('caverna_paredao'); pa.mesh = R.createMesh(paredao(), { rough: 0.95, kind: MAT.ROCHA, texScale: 0.6, doubleSide: true, castShadow: false }); root.add(pa);
  const tb = new Node('caverna_teto_boca'); tb.mesh = R.createMesh(tetoBoca(), { rough: 1, kind: MAT.ROCHA, texScale: 0.6, castShadow: false }); root.add(tb);

  // ---- decoração de pedra
  const g = new Geo();
  let sd = 1;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  // pedregulhos encostados nas paredes
  for (let k = 0; k < 900 && sd; k++) {
    const u = -8 + rnd() * 124, v = (rnd() - 0.5) * 52, d = cavSDF(u, v);
    if (d > -0.3 || d < -1.6) continue;
    if (u > 4 && u < 28 && Math.abs(v) > 5) { // não atrapalha o parkour
      let perto = false; for (const k2 of ['A', 'B']) for (const b of [...CAV_PARKOUR[k2], CAV_BORDAS[k2]]) if (u > b.u0 - 2 && u < b.u1 + 2 && v > b.v0 - 2 && v < b.v1 + 2) perto = true;
      if (perto) continue;
    }
    if (rnd() < 0.55) continue;
    pedra(g, u, FY + 0.1, v, 0.35 + rnd() * 1.1, 0.55 + rnd() * 0.3, k);
  }
  // estalactites (teto alto) e estalagmites (perto das paredes)
  for (let k = 0; k < 700; k++) {
    const u = -6 + rnd() * 122, v = (rnd() - 0.5) * 50, t = cavTeto(u, v);
    if (t < 6.5 || rnd() < 0.72) continue;
    const h = 0.6 + rnd() * (t > 14 ? 3.4 : 1.6);
    cone(g, u, FY + t - 0.25, v, 0.18 + rnd() * 0.45, h, true, (px, py, pz) => mixc(corRocha(px, py, pz, 0.15), [0.62, 0.56, 0.46], 0.35));
  }
  for (let k = 0; k < 500; k++) {
    const u = 63 + rnd() * 53, v = (rnd() - 0.5) * 50, d = cavSDF(u, v);
    if (d > -1 || d < -3.5 || rnd() < 0.6) continue;
    cone(g, u, FY - 0.05, v, 0.25 + rnd() * 0.5, 0.8 + rnd() * 2.2, false, (px, py, pz) => mixc(corRocha(px, py, pz, 0.15), [0.6, 0.55, 0.45], 0.3));
  }
  // pedras e cascalho na frente da boca
  for (let k = 0; k < 26; k++) { const u = -16 + rnd() * 7, s = rnd() < 0.5 ? -1 : 1, v = s * (4.8 + rnd() * 2.5); pedra(g, u, FY - 0.15, v, 0.4 + rnd() * 0.9, 0.6, k * 3); }
  const nPed = new Node('caverna_pedras'); nPed.mesh = R.createMesh(g, { rough: 0.9, kind: MAT.ROCHA, texScale: 1.2 }); root.add(nPed);

  // ---- madeira de mina, trilhos, placas
  const m = new Geo();
  for (const u of [-8.4, -4.4, -0.4]) escora(m, u, 3.7, 4.9, luzes, u !== -8.4);
  for (const u of [32, 36.4, 44, 49, 54, 58.6]) escora(m, u, 2.55, 4.15, luzes, u !== 36.4);
  trilho(m, -6, 27.5); trilho(m, 30, 37); trilho(m, 40.5, 63);
  // lampiões pendurados na sala dos botões e no salão (em cabos)
  const pendurar = (u, v, y, alc = 15, col = [2.6, 1.8, 0.95]) => {
    const p = W(u, y, v), topo = FY + cavTeto(u, v) - 0.2;
    m.put(cylinder(0.012, 0.012, topo - y, 4), [p[0], (topo + y) / 2 + 0.2, p[2]], [0, 0, 0], 1, [0.08, 0.08, 0.08], MAT.METAL);
    luzes.push({ pos: [p[0], p[1] - 0.1, p[2]], col, range: alc, lamp: p });
  };
  pendurar(9, -3, FY + 7.5, 16); pendurar(22, 3, FY + 8, 16); pendurar(15, 9, FY + 8.6, 12); pendurar(19, -9, FY + 9.2, 12);
  pendurar(68, 0, FY + 9, 24, [3.4, 2.4, 1.3]); pendurar(84, 12, FY + 11, 24, [3.4, 2.4, 1.3]); pendurar(84, -13, FY + 11, 24, [3.4, 2.4, 1.3]); pendurar(100, 2, FY + 12, 24, [3.4, 2.4, 1.3]); pendurar(96, -16, FY + 9, 20, [3, 2.2, 1.2]); pendurar(74, 15, FY + 9, 20, [3, 2.2, 1.2]);
  root.add(lampiao(R, luzes));
  // refletores de obra no salão (tripés) virados para o meio
  for (const [u, v] of [[63, 13], [63, -13], [107, -15]]) {
    const p = W(u, FY, v);
    for (let k = 0; k < 3; k++) { const a = k * 2.1; m.put(cylinder(0.03, 0.03, 2.3, 6), [p[0] + Math.cos(a) * 0.35, FY + 1.1, p[2] + Math.sin(a) * 0.35], [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3], 1, [0.15, 0.15, 0.15], MAT.METAL); }
    m.put(rbox(0.7, 0.5, 0.25, 0.05), [p[0], FY + 2.4, p[2]], [0.3, Math.atan2(cavXZ(88, 0)[0] - p[0], cavXZ(88, 0)[1] - p[2]), 0], 1, [0.85, 0.65, 0.1], MAT.PINTADO);
    luzes.push({ pos: [p[0], FY + 2.6, p[2]], col: [5, 4.7, 4.2], range: 32, holofote: true });
  }
  const nMad = new Node('caverna_madeira'); nMad.mesh = R.createMesh(m, { rough: 0.85 }); root.add(nMad);
  // holofotes acesos (bulbos)
  const hb = new Geo(); for (const L of luzes) if (L.holofote) hb.put(sphere(0.2, 10, 8), [L.pos[0], L.pos[1] - 0.18, L.pos[2]], [0, 0, 0], [1.2, 0.8, 0.5], [1, 1, 0.9]);
  const nHb = new Node('holofotes'); nHb.mesh = R.createMesh(hb, { emissive: [1, 0.95, 0.85], glow: 3, castShadow: false }); root.add(nHb);

  // ---- parkour e bordas
  const pk = new Geo();
  let s2 = 1;
  for (const k of ['A', 'B']) { for (const b of CAV_PARKOUR[k]) blocoParkour(pk, b, s2++); borda(pk, CAV_BORDAS[k], s2++); }
  const nPk = new Node('parkour'); nPk.mesh = R.createMesh(pk, { rough: 0.85 }); root.add(nPk);

  // ---- botões (destaque: pedestal listrado, botão vermelho e anel que brilha)
  const botoes = {};
  for (const k of ['A', 'B']) {
    const bt = CAV_BOTOES[k], bd = CAV_BORDAS[k], y0 = FY + bd.h;
    const n = new Node('botao_' + k); const p = W(bt.u, y0, bt.v); n.at(p[0], p[1], p[2]).rot(0, YAW0, 0); root.add(n);
    const pg = new Geo();
    pg.put(rbox(0.7, 1.0, 0.7, 0.05), [0, 0.5, 0], [0, 0, 0], 1, (x, y, z) => (Math.floor((y + x * 0.7 + 10) * 4) % 2 ? [0.95, 0.75, 0.1] : [0.08, 0.08, 0.08]), MAT.PINTADO);
    pg.put(cylinder(0.32, 0.36, 0.1, 20), [0, 1.04, 0], [0, 0, 0], 1, [0.2, 0.2, 0.22], MAT.METAL);
    const ped = new Node('ped'); ped.mesh = R.createMesh(pg, { rough: 0.6 }); n.add(ped);
    const cab = new Node('cabeca'); cab.at(0, 1.1, 0); const cg = new Geo(); cg.put(sphere(0.27, 18, 12), [0, 0.02, 0], [0, 0, 0], [1, 0.55, 1], [1, 1, 1]);
    cab.mesh = R.createMesh(cg, { color: [0.9, 0.1, 0.08], emissive: [0.9, 0.08, 0.05], glow: 0.8, rough: 0.3 }); n.add(cab);
    const anel = new Node('anel'); const ag = new Geo(); ag.put(torus(0.75, 0.05, 32, 6), [0, 0.03, 0], [0, 0, 0], 1, [1, 1, 1]);
    anel.mesh = R.createMesh(ag, { color: [1, 0.3, 0.2], emissive: [1, 0.25, 0.1], glow: 2, castShadow: false }); n.add(anel);
    // seta luminosa no alto indicando o botão (some quando o portão abre)
    const seta = new Node('seta'); const sg = new Geo(); sg.put(lathe([[0, 0], [0.4, 0.55], [0.17, 0.55], [0.17, 1.3], [0, 1.3]], 4), [0, 0, 0], [Math.PI, 0, 0], 1, [1, 1, 1]);
    seta.mesh = R.createMesh(sg, { color: [1, 0.85, 0.2], emissive: [1, 0.75, 0.1], glow: 1.6, castShadow: false }); seta.at(0, 3.6, 0); n.add(seta);
    botoes[k] = { n, cab, anel, seta };
    luzes.push({ pos: [p[0], p[1] + 1.6, p[2]], col: [2.2, 0.5, 0.3], range: 7, botao: k });
  }

  // ---- gerador (entrega dos canos) na frente da boca
  const ger = new Node('gerador'); { const p = W(CAV_GERADOR.u, FY, CAV_GERADOR.v); ger.at(p[0], p[1], p[2]).rot(0, YAW0 + Math.PI / 2, 0); } root.add(ger);
  const gg = new Geo();
  const enf = (x, y, z) => mixc([0.25, 0.36, 0.22], FERRUGEM, cl(0.45 + noise3(x * 2.5, y * 2.5, z * 2.5) * 1.2, 0, 1));
  gg.put(rbox(2.8, 0.25, 1.6, 0.04), [0, 0.12, 0], [0, 0, 0], 1, [0.2, 0.18, 0.16], MAT.METAL);       // base (skid)
  gg.put(rbox(1.9, 1.3, 1.35, 0.08), [-0.25, 0.95, 0], [0, 0, 0], 1, enf, MAT.METAL);                  // motor
  gg.put(rbox(0.6, 1.5, 1.4, 0.06), [1.0, 1.0, 0], [0, 0, 0], 1, enf, MAT.METAL);                       // radiador
  for (let k = 0; k < 9; k++) gg.put(box(0.04, 1.2, 1.2), [1.31, 1.0, -0.55 + k * 0.137], [0, 0, 0], 1, [0.12, 0.12, 0.12], MAT.METAL);
  gg.put(cylinder(0.09, 0.09, 1.5, 10), [-0.9, 2.1, 0.4], [0, 0, 0], 1, [0.2, 0.18, 0.17], MAT.METAL); // escapamento
  gg.put(cylinder(0.13, 0.09, 0.2, 10), [-0.9, 2.9, 0.4], [0, 0, 0], 1, [0.1, 0.1, 0.1], MAT.METAL);
  // painel com 3 encaixes de cano
  gg.put(rbox(1.5, 0.2, 0.9, 0.04), [-0.3, 1.7, 0], [0, 0, 0], 1, [0.3, 0.3, 0.31], MAT.METAL);
  const encaixes = [];
  for (let k = 0; k < 3; k++) { const px = -0.8 + k * 0.5; gg.put(cylinder(0.11, 0.11, 0.14, 14), [px, 1.86, 0], [0, 0, 0], 1, [0.08, 0.08, 0.08], MAT.METAL); encaixes.push(px); }
  // alavanca
  gg.put(cylinder(0.035, 0.035, 0.9, 8), [0.55, 2.05, -0.5], [0, 0, -0.5], 1, [0.6, 0.1, 0.1], MAT.PINTADO);
  gg.put(sphere(0.08, 10, 8), [0.77, 2.45, -0.5], [0, 0, 0], 1, [0.1, 0.1, 0.1]);
  const gm = new Node('gerador_corpo'); gm.mesh = R.createMesh(gg, { rough: 0.7, metal: 0.4, rust: 1 }); ger.add(gm);
  // os canos encaixados (aparecem conforme entregam) e as luzinhas
  const canos = [], lampG = [];
  for (let k = 0; k < 3; k++) {
    const cn = new Node('cano_' + k); const cgg = new Geo(); cgg.put(cylinder(0.08, 0.08, 1.1, 12), [0, 0.55, 0], [0, 0, 0], 1, [0.78, 0.45, 0.25]); cgg.put(torus(0.085, 0.02, 12, 4), [0, 0.95, 0], [0, 0, 0], 1, [0.6, 0.35, 0.2]);
    cn.mesh = R.createMesh(cgg, { rough: 0.35, metal: 0.9 }); cn.at(encaixes[k], 1.8, 0); cn.visible = false; ger.add(cn); canos.push(cn);
    const lp = new Node('luz_' + k); const lg = new Geo(); lg.put(sphere(0.06, 8, 6), [0, 0, 0], [0, 0, 0], 1, [1, 1, 1]);
    lp.mesh = R.createMesh(lg, { color: [1, 0.1, 0.05], emissive: [1, 0.05, 0.02], glow: 2.5, castShadow: false }); lp.at(encaixes[k], 1.86, 0.4); ger.add(lp); lampG.push(lp);
  }
  luzes.push({ pos: W(CAV_GERADOR.u, FY + 2.6, CAV_GERADOR.v + 1.2), col: [1.6, 1.2, 0.6], range: 6, gerador: true });

  // ---- grade (1), portão de ferro (2)
  const grade = new Node('grade'); { const g2 = new Geo(); const p0 = W(2.6, FY, 0); grade.at(p0[0], p0[1], p0[2]).rot(0, YAW0, 0);
    for (let v = -5.1; v <= 5.1; v += 0.3) { const h = 7.2 * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, (5.2 - Math.abs(v)) / 5.2)) ** 2)) + 0.6; g2.put(cylinder(0.035, 0.035, h, 6), [v, h / 2 - 0.1, 0], [0, 0, 0], 1, [0.3, 0.2, 0.15], MAT.METAL); }
    for (const y of [0.6, 2.2, 3.8, 5.4]) { const w = 2 * arcoV(y + 0.4) + 0.6; if (w > 0.6) g2.put(box(w, 0.1, 0.08), [0, y, 0], [0, 0, 0], 1, [0.35, 0.22, 0.14], MAT.METAL); }
    g2.put(rbox(1.2, 0.8, 0.12, 0.03), [0, 2.9, -0.12], [0, 0, 0], 1, [0.85, 0.7, 0.1], MAT.PINTADO);
    grade.mesh = R.createMesh(g2, { rough: 0.6, metal: 0.6, rust: 1 }); } root.add(grade);
  const placaGrade = textQuad(R, ['MINA FECHADA', 'Ligue o gerador:', '3 canos de cobre'], 1.15, 0.75, { px: 512, bg: '#d8b21a', border: '#222', color: '#111' }); { const p = W(2.45, FY + 2.9, 0); placaGrade.at(p[0], p[1], p[2]).rot(0, YAW0 + Math.PI, 0); } root.add(placaGrade);
  const portao = new Node('portao'); { const g3 = new Geo(); const p0 = W(28.9, FY, 0); portao.at(p0[0], p0[1], p0[2]).rot(0, YAW0, 0);
    const perfil = (v) => { const S = CAV_SALAS[2]; const k = Math.min(1, (3.4 - Math.abs(v)) / S.rd); return S.topo * Math.sqrt(Math.max(0, 1 - (1 - k) ** 2)); };
    for (let v = -3.3; v < 3.3; v += 0.55) { const h = perfil(v + 0.27) + 0.4; g3.put(box(0.56, h, 0.32), [v + 0.27, h / 2, 0], [0, 0, 0], 1, (x, y, z) => mixc([0.32, 0.33, 0.35], FERRUGEM, cl(0.3 + noise3(x * 2, y * 2, z * 2), 0, 1)), MAT.METAL); }
    for (const y of [0.8, 2.6, 4.4]) g3.put(box(6.6, 0.25, 0.42), [0, y, 0], [0, 0, 0], 1, [0.25, 0.25, 0.27], MAT.METAL);
    for (let v = -3; v <= 3; v += 0.6) for (const y of [0.8, 2.6, 4.4]) g3.put(sphere(0.05, 6, 4), [v, y, -0.22], [0, 0, 0], 1, [0.4, 0.4, 0.42], MAT.METAL);
    for (let k = 0; k < 8; k++) g3.put(box(0.5, 0.28, 0.02), [-2.6 + k * 0.75, 0.25, -0.17], [0, 0, 0.7], 1, k % 2 ? [0.1, 0.1, 0.1] : [0.95, 0.75, 0.1], MAT.PINTADO);
    portao.mesh = R.createMesh(g3, { rough: 0.55, metal: 0.7, rust: 1 }); } root.add(portao);
  const placaPortao = textQuad(R, ['PORTÃO TRANCADO', 'Apertem os DOIS botões', 'AO MESMO TEMPO', '(precisa de 2 pessoas)'], 1.6, 0.9, { px: 600, bg: '#d8b21a', border: '#222', color: '#111' });
  { const p = W(28.3, FY + 2.6, 0); placaPortao.at(p[0], p[1], p[2]).rot(0, YAW0 + Math.PI, 0); } root.add(placaPortao);

  // ---- parede de pedra (3): pedras grandes empilhadas em 5 grupos (cada tiro de bazuca derruba um)
  const parede = { grupos: [], pedras: [] };
  { const S = CAV_SALAS[2]; const perfil = (v) => { const k = Math.min(1, (3.4 - Math.abs(v)) / S.rd); return S.topo * Math.sqrt(Math.max(0, 1 - (1 - k) ** 2)); };
    const lista = [];
    let k = 0;
    for (let y = 0.45; y < 6.6; y += 0.82) for (let v = -3.2 + (Math.round(y / 0.82) % 2) * 0.4; v <= 3.3; v += 0.95) {
      if (y > perfil(v) + 0.2) continue;
      const u = 38.7 + Math.sin(k * 3.1) * 0.25, r = 0.5 + ((k * 7) % 5) * 0.05;
      lista.push({ u, v, y: FY + y, r, k: k++ });
    }
    // 1º tiro: de cima; ... 5º: o resto
    lista.sort((a, b) => b.y - a.y);
    for (let gidx = 0; gidx < 5; gidx++) {
      const sub = lista.slice(Math.floor((gidx * lista.length) / 5), Math.floor(((gidx + 1) * lista.length) / 5));
      const gg2 = new Geo(); for (const P of sub) pedra(gg2, P.u, P.y, P.v, P.r, 0.85, P.k * 1.7, (px, py, pz) => corRocha(px, py, pz, 0.18));
      const n = new Node('parede_' + gidx); n.mesh = R.createMesh(gg2, { rough: 0.9, kind: MAT.ROCHA }); root.add(n);
      parede.grupos.push(n); parede.pedras.push(sub);
    }
  }
  const placaParede = textQuad(R, ['PAREDE DE PEDRA', 'Só uma BAZUCA derruba', '(5 tiros)'], 1.5, 0.8, { px: 560, bg: '#3a2a1a', border: '#d8a24a', color: '#ffe2b0' });
  { const p = W(37.0, FY + 3.4, -2.2); placaParede.at(p[0], p[1], p[2]).rot(0, YAW0 + Math.PI + 0.35, 0); } root.add(placaParede);

  // ---- pedestal e estátua de ouro (metade da original, caída de lado)
  const dg = new Geo(); { const p = W(CAV_DAIS.u, FY, CAV_DAIS.v); dg.put(cylinder(CAV_DAIS.r, CAV_DAIS.r + 0.4, CAV_DAIS.h + 0.1, 28), [p[0], FY + CAV_DAIS.h / 2, p[2]], [0, 0, 0], 1, (x, y, z) => corRocha(x, y, z, 0.25), MAT.ROCHA);
    for (let k = 0; k < 9; k++) { const a = k * 0.7; pedra(dg, CAV_DAIS.u + Math.cos(a) * (CAV_DAIS.r + 0.6), FY, CAV_DAIS.v + Math.sin(a) * (CAV_DAIS.r + 0.6), 0.5 + (k % 3) * 0.2, 0.6, k * 2.2); } }
  const nDais = new Node('dais'); nDais.mesh = R.createMesh(dg, { rough: 0.9, kind: MAT.ROCHA }); root.add(nDais);
  const estOuro = new Node('estatua_ouro');
  { const p = W(CAV_ESTATUA.u, FY + CAV_DAIS.h + 0.55, CAV_ESTATUA.v); estOuro.at(p[0], p[1], p[2]).rot(0, YAW0 + 1.2, Math.PI / 2 - 0.12).sc(ESCALA_ESTATUA * ESTATUA.escala * 0.5); }
  { const og = new Geo(); for (const pc of ESTATUA_PECAS) og.add(pieceGeo(pc.id)); og.colorize(() => COR_OURO); estOuro.mesh = R.createMesh(og, { ...MAT_OURO, emissive: [0.55, 0.38, 0.08], glow: 0.9 }); }
  root.add(estOuro);
  luzes.push({ pos: W(CAV_ESTATUA.u - 1.5, FY + 3, CAV_ESTATUA.v), col: [3.4, 2.4, 0.8], range: 18, ouro: true });

  return { root, luzes, botoes, gerador: { ger, canos, lampG }, grade, portao, parede, estOuro, placaGrade, placaPortao, placaParede };
}
