// Arenas dos guardiões: uma câmara redonda fechada (chão, paredão e domo) com o tema de cada guardião.
//  - FÁCIL  (Colosso de Sucata): pedreira de sucata — pedras grandes encravadas na parede (ele arranca e joga),
//    montes de ferro-velho, pneus, tambores, vigas e holofotes.
//  - MÉDIO  (Guardião da Fornalha): forja de basalto — canal de lava em volta, rachaduras acesas no chão,
//    correntes, bigornas e cascatas de lava.
//  - DIFÍCIL (Escavador Cego): toca de terra — paredes de barro com raízes, túneis escavados, escoras de madeira,
//    cristais e cogumelos brilhantes.
import { Node } from '../engine/renderer.js';
import { Geo, MAT, sphere, cylinder, box, rbox, torus, lathe, icosphere, noise3 } from '../engine/geometry.js';
import { ARENA } from '../../shared/world.js';

const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cl = (x, a, b) => Math.max(a, Math.min(b, x));
const TEMAS = {
  facil: { chao: [0.3, 0.27, 0.23], chao2: [0.2, 0.18, 0.16], parede: [0.36, 0.32, 0.28], parede2: [0.22, 0.2, 0.18], luz: [2.2, 1.9, 1.5] },
  medio: { chao: [0.16, 0.12, 0.11], chao2: [0.09, 0.07, 0.07], parede: [0.18, 0.13, 0.12], parede2: [0.1, 0.08, 0.08], luz: [3.2, 1.3, 0.35] },
  dificil: { chao: [0.32, 0.24, 0.17], chao2: [0.22, 0.16, 0.11], parede: [0.36, 0.26, 0.18], parede2: [0.24, 0.17, 0.12], luz: [1.6, 2.0, 2.4] },
};
function pedra(g, p, s, cor, seed, amp = 0.28) {
  const ic = icosphere(1, 2);
  for (let k = 0; k < ic.p.length; k += 3) { const f = 1 + amp * noise3(ic.p[k] * 1.8 + seed, ic.p[k + 1] * 1.8, ic.p[k + 2] * 1.8 - seed); ic.p[k] *= f; ic.p[k + 1] *= f; ic.p[k + 2] *= f; }
  ic.recomputeNormals();
  g.put(ic, p, [seed * 0.7, seed * 1.3, seed * 0.4], s, cor, MAT.ROCHA);
}
// chão + paredão + domo numa malha só (coordenadas locais: centro da arena na origem, chão em y = 0)
function casca(T, nivel) {
  const g = new Geo();
  const RW = ARENA.rParede, NA = 96, NR = 22;
  const corC = (x, y, z) => {
    let c = mixc(T.chao, T.chao2, cl(0.5 + noise3(x * 0.25, 1, z * 0.25) * 0.9, 0, 1));
    c = c.map((k) => k * (0.85 + 0.3 * (0.5 + 0.5 * noise3(x * 1.7, 3, z * 1.7))));
    return c;
  };
  // chão (anéis concêntricos)
  const idx = [];
  for (let i = 0; i <= NR; i++) {
    const r = (i / NR) * (RW + 0.6); idx.push([]);
    for (let j = 0; j <= NA; j++) {
      const a = (j / NA) * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r;
      const y = (r > RW - 1.2 ? (r - RW + 1.2) * 0.6 : 0) + noise3(x * 0.6, 0, z * 0.6) * 0.03;
      idx[i].push(g.vcount); g.p.push(x, y, z); g.n.push(0, 1, 0); g.u.push(x * 0.25, z * 0.25, nivel === 'dificil' ? MAT.TERRENO : MAT.ROCHA, 0); g.c.push(...corC(x, y, z), 1);
    }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = idx[i][j], b = idx[i][j + 1], c = idx[i + 1][j], d = idx[i + 1][j + 1]; g.i.push(a, c, b, b, c, d); }
  // paredão + domo: perfil (r, y) com ruído, varrido em volta
  const perfil = [];
  const NP = 30;
  for (let k = 0; k <= NP; k++) {
    const t = k / NP;
    if (t < 0.45) { const u = t / 0.45; perfil.push([RW + 0.6 + Math.sin(u * Math.PI) * 0.8, u * ARENA.teto * 0.62]); }
    else { const u = (t - 0.45) / 0.55, a = u * Math.PI / 2; perfil.push([(RW + 0.6) * Math.cos(a) * (1 - u * 0.02), ARENA.teto * 0.62 + Math.sin(a) * ARENA.teto * 0.42]); }
  }
  const base = g.vcount, NA2 = 120;
  for (let k = 0; k <= NP; k++) for (let j = 0; j <= NA2; j++) {
    const a = (j / NA2) * Math.PI * 2; let [r, y] = perfil[k];
    const n1 = noise3(Math.sin(a) * 3.1, y * 0.25, Math.cos(a) * 3.1), n2 = noise3(Math.sin(a) * 9, y * 0.8, Math.cos(a) * 9);
    r += (n1 * 1.4 + n2 * 0.35) * (k < NP ? 1 : 0);
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    g.p.push(x, y, z); g.n.push(-Math.sin(a), 0, -Math.cos(a)); g.u.push(a * 8, y * 0.3, nivel === 'dificil' ? MAT.TERRENO : MAT.ROCHA, 0);
    let c = mixc(T.parede, T.parede2, cl(0.5 + n1 * 1.2, 0, 1));
    if (nivel === 'facil' && Math.abs(noise3(x * 0.2, y * 0.5, z * 0.2)) < 0.05) c = mixc(c, [0.45, 0.25, 0.13], 0.6); // veios de ferrugem
    if (nivel === 'dificil') c = mixc(c, [0.2, 0.14, 0.1], cl((y - 6) / 10, 0, 0.6));
    g.c.push(...c, 1);
  }
  for (let k = 0; k < NP; k++) for (let j = 0; j < NA2; j++) { const a = base + k * (NA2 + 1) + j, b = a + 1, c = a + NA2 + 1, d = c + 1; g.i.push(a, b, c, b, d, c); }
  g.recomputeNormals();
  return g;
}

export function construirArena(R, nivel) {
  const T = TEMAS[nivel];
  const root = new Node('arena_' + nivel);
  const luzes = []; // locais (somadas ao centro da arena)
  const sh = new Node('casca'); sh.mesh = R.createMesh(casca(T, nivel), { rough: 0.95, doubleSide: true, castShadow: false }); root.add(sh);
  const g = new Geo(), ge = new Geo(); // decoração e partes acesas
  const RW = ARENA.rParede;
  let seed = 1;
  if (nivel === 'facil') {
    // pedras encravadas na parede (as que o Colosso arranca) e pedregulhos no pé da parede
    for (let k = 0; k < 28; k++) { const a = (k / 28) * Math.PI * 2; for (const h of [1.4, 3.4]) pedra(g, [Math.sin(a + h * 0.1) * (RW + 0.1), h + noise3(k, h, 1) * 0.6, Math.cos(a + h * 0.1) * (RW + 0.1)], [1.1, 0.95, 0.9], (x, y, z) => mixc([0.42, 0.38, 0.33], [0.3, 0.27, 0.24], cl(0.5 + noise3(x, y, z), 0, 1)), (seed += 0.41)); }
    // montes de ferro-velho: chapas, pneus, tambores e vigas tortas
    for (const a of [0.6, 2.2, 3.5, 5.0]) {
      const cx = Math.sin(a) * (RW - 3.2), cz = Math.cos(a) * (RW - 3.2);
      for (let k = 0; k < 7; k++) g.put(rbox(1.2 + (k % 3) * 0.4, 0.12, 0.9, 0.04), [cx + noise3(k, a, 1) * 1.6, 0.2 + k * 0.18, cz + noise3(a, k, 2) * 1.6], [noise3(k, 1, a) * 0.6, k * 1.3, noise3(a, 2, k) * 0.6], 1, k % 2 ? [0.45, 0.22, 0.14] : [0.38, 0.37, 0.36], MAT.METAL);
      for (let k = 0; k < 3; k++) g.put(torus(0.48, 0.2, 18, 8), [cx + 1.2 * Math.cos(k * 2), 0.22 + k * 0.4, cz + 1.2 * Math.sin(k * 2)], [0.2 * k, k, 0], 1, [0.08, 0.08, 0.08], MAT.BORRACHA);
      g.put(cylinder(0.45, 0.45, 1.2, 14), [cx - 1.6, 0.6, cz + 0.6], [0, 0, 0], 1, [0.55, 0.15, 0.1], MAT.PINTADO);
      g.put(cylinder(0.45, 0.45, 1.2, 14), [cx - 1.1, 0.45, cz - 1.0], [Math.PI / 2, a, 0], 1, [0.2, 0.3, 0.45], MAT.PINTADO);
    }
    // holofotes nas vigas (a luz do lugar)
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4, x = Math.sin(a) * (RW - 0.8), z = Math.cos(a) * (RW - 0.8);
      g.put(box(0.35, 9, 0.35), [x, 4.5, z], [0, 0, 0], 1, [0.35, 0.2, 0.12], MAT.METAL);
      g.put(box(0.9, 0.6, 0.6), [x * 0.96, 8.7, z * 0.96], [0.5, a + Math.PI, 0], 1, [0.18, 0.18, 0.18], MAT.METAL);
      ge.put(cylinder(0.3, 0.3, 0.05, 12), [x * 0.94, 8.6, z * 0.94], [Math.PI / 2 - 0.5, a + Math.PI, 0], 1, [1, 1, 1]);
      luzes.push({ pos: [x * 0.8, 8.2, z * 0.8], col: T.luz, range: 30 });
    }
  } else if (nivel === 'medio') {
    // canal de lava em volta (emissivo) com pedras de basalto na beira
    ge.put(torus(RW - 1.3, 0.85, 120, 8), [0, -0.25, 0], [0, 0, 0], [1, 0.25, 1], (x, y, z) => mixc([1, 0.42, 0.05], [0.75, 0.16, 0.02], cl(0.5 + noise3(x * 0.5, 1, z * 0.5) * 1.2, 0, 1)));
    for (let k = 0; k < 44; k++) { const a = (k / 44) * Math.PI * 2; pedra(g, [Math.sin(a) * (RW - 2.6), 0.15, Math.cos(a) * (RW - 2.6)], [0.55, 0.35, 0.6], [0.14, 0.1, 0.09], (seed += 0.37)); }
    // rachaduras acesas no chão (radiais)
    for (let k = 0; k < 16; k++) { let a = (k / 16) * Math.PI * 2, r = 4 + (k % 3) * 2; let p = [Math.sin(a) * r, 0.03, Math.cos(a) * r]; for (let j = 0; j < 6; j++) { a += noise3(k, j, 3) * 0.4; r += 1.2; const q = [Math.sin(a) * r, 0.03, Math.cos(a) * r]; const d = [q[0] - p[0], q[2] - p[2]], L = Math.hypot(...d); ge.put(box(0.07 + (5 - j) * 0.012, 0.02, L), [(p[0] + q[0]) / 2, 0.025, (p[2] + q[2]) / 2], [0, Math.atan2(d[0], d[1]), 0], 1, [0.7 - j * 0.07, 0.17 - j * 0.02, 0.02]); p = q; } }
    // cascatas de lava descendo do paredão (4)
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 0.8; for (let j = 0; j < 7; j++) { const w = 0.35 + 0.25 * Math.abs(noise3(k, j, 5)); ge.put(cylinder(w, w * 0.8, 11.5, 8), [Math.sin(a) * (RW + 0.1) + Math.cos(a) * (j - 3) * 0.28, 5.6, Math.cos(a) * (RW + 0.1) - Math.sin(a) * (j - 3) * 0.28], [0, 0, 0], [1, 1, 0.45], (x, y, z) => mixc([1, 0.55, 0.08], [0.6, 0.12, 0.02], cl(0.5 + noise3(x * 2, y * 0.6 + j, z * 2) * 1.3, 0, 1))); } luzes.push({ pos: [Math.sin(a) * (RW - 2), 3, Math.cos(a) * (RW - 2)], col: T.luz, range: 22 }); }
    // bigornas, correntes penduradas e braseiros
    for (const a of [0.2, 1.9, 3.3, 4.6]) {
      const x = Math.sin(a) * (RW - 4.5), z = Math.cos(a) * (RW - 4.5);
      g.put(rbox(1.3, 0.5, 0.6, 0.08), [x, 1.05, z], [0, a, 0], 1, [0.2, 0.2, 0.22], MAT.METAL);
      g.put(rbox(0.6, 0.8, 0.45, 0.06), [x, 0.4, z], [0, a, 0], 1, [0.16, 0.16, 0.17], MAT.METAL);
    }
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 + 0.3, r = 10 + (k % 3) * 3; for (let j = 0; j < 9; j++) g.put(torus(0.16, 0.045, 10, 5), [Math.sin(a) * r, ARENA.teto - 1.6 - j * 0.3, Math.cos(a) * r], [j % 2 ? Math.PI / 2 : 0, j % 2 ? 0 : Math.PI / 2, 0], 1, [0.2, 0.18, 0.17], MAT.METAL); }
  } else {
    // túneis escavados nas paredes (bocas escuras com terra em volta)
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.25, x = Math.sin(a) * (RW + 0.3), z = Math.cos(a) * (RW + 0.3);
      g.put(cylinder(2.3, 2.3, 0.6, 20), [x, 2.3, z], [Math.PI / 2, a, 0], 1, [0.04, 0.03, 0.02], MAT.LISO);
      for (let j = 0; j < 9; j++) { const b = (j / 9) * Math.PI * 2; pedra(g, [x * 0.97 + Math.cos(a) * Math.cos(b) * 2.5, 2.3 + Math.sin(b) * 2.5, z * 0.97 - Math.sin(a) * Math.cos(b) * 2.5], [0.7, 0.55, 0.6], (xx, yy, zz) => mixc([0.38, 0.27, 0.18], [0.27, 0.19, 0.13], cl(0.5 + noise3(xx, yy, zz), 0, 1)), (seed += 0.33), 0.35); }
      // escoras de madeira do túnel
      for (const s of [-1, 1]) g.put(box(0.32, 5.2, 0.32), [x * 0.95 + Math.cos(a) * s * 2.6, 2.6, z * 0.95 - Math.sin(a) * s * 2.6], [0, 0, 0], 1, [0.32, 0.22, 0.13], MAT.MADEIRA);
      g.put(box(5.8, 0.36, 0.36), [x * 0.95, 5.2, z * 0.95], [0, a + Math.PI / 2, 0], 1, [0.3, 0.2, 0.12], MAT.MADEIRA);
    }
    // raízes penduradas do teto
    for (let k = 0; k < 40; k++) { const a = k * 2.399, r = Math.sqrt((k + 0.5) / 40) * (RW - 3); let p = [Math.sin(a) * r, ARENA.teto * 0.62 + Math.sqrt(Math.max(0, 1 - (r / RW) ** 2)) * ARENA.teto * 0.38 - 0.3, Math.cos(a) * r]; for (let j = 0; j < 5; j++) { const q = [p[0] + noise3(k, j, 1) * 0.4, p[1] - 0.55, p[2] + noise3(j, k, 2) * 0.4]; const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], L = Math.hypot(...d); g.put(cylinder(0.07 - j * 0.01, 0.06 - j * 0.01, L, 5), [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], [Math.acos(d[1] / L), Math.atan2(d[0], d[2]), 0], 1, [0.3, 0.21, 0.13], MAT.MADEIRA); p = q; } }
    // montes de terra e cristais azuis brilhando
    for (let k = 0; k < 14; k++) { const a = k * 0.45 + 0.1, r = RW - 2.5 - (k % 3); pedra(g, [Math.sin(a) * r, -0.2, Math.cos(a) * r], [1.4, 0.6, 1.2], (xx, yy, zz) => mixc([0.34, 0.25, 0.17], [0.25, 0.18, 0.12], cl(0.5 + noise3(xx, yy, zz), 0, 1)), (seed += 0.29), 0.25); }
    for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2 + 0.6, r = RW - 1.4; for (let j = 0; j < 3; j++) ge.put(lathe([[0.16, 0], [0.12, 0.5], [0, 0.9 + j * 0.2]], 6), [Math.sin(a) * r + j * 0.3, 0.1, Math.cos(a) * r - j * 0.2], [(j - 1) * 0.35, a, (j - 1) * 0.3], 1, [1, 1, 1]); if (k % 2 === 0) luzes.push({ pos: [Math.sin(a) * (r - 1), 1.6, Math.cos(a) * (r - 1)], col: T.luz, range: 16 }); }
    // lanternas penduradas nas escoras (luz quente)
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.25 + Math.PI / 6; luzes.push({ pos: [Math.sin(a) * 12, 7, Math.cos(a) * 12], col: [2.2, 1.5, 0.8], range: 20 }); }
  }
  const det = new Node('decor'); det.mesh = R.createMesh(g, { rough: 0.85, castShadow: false }); root.add(det);
  if (ge.vcount) {
    const cor = nivel === 'medio' ? [1, 0.45, 0.07] : nivel === 'dificil' ? [0.35, 0.8, 1] : [1, 0.95, 0.8];
    const ac = new Node('acesas'); ac.mesh = R.createMesh(ge, nivel === 'medio' ? { color: [1, 1, 1], emissive: [1, 1, 1], vertexEmissive: true, glow: 1.6, castShadow: false, rough: 1 } : { color: cor, emissive: cor, glow: 2.6, castShadow: false, rough: 1 }); root.add(ac);
    root.acesas = ac;
  }
  // luz geral no alto do domo (para enxergar o guardião)
  luzes.push({ pos: [0, ARENA.teto - 3, 0], col: T.luz.map((c) => c * 0.8), range: 34 });
  return { root, luzes };
}
