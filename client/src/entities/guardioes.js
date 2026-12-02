// Os três guardiões da caverna, modelados a partir das artes do jogo (turnarounds):
//  - Colosso de Sucata (FÁCIL): robô gigante de chapas remendadas, núcleo laranja numa engrenagem dourada no peito,
//    elmo de cavaleiro com olhos acesos, cano de escape e mangueira nas costas, engrenagem no ombro esquerdo.
//  - Guardião da Fornalha (MÉDIO): golem de pedra e ferro com chifres, viseira de grade acesa, fornalha com grade no
//    peito, rachaduras de lava pelo corpo, cinturão com rebites e pano vermelho rasgado.
//  - Escavador Cego (DIFÍCIL): monstro corcunda de pele vermelho-tijolo, barriga clara em placas, elmo blindado sem
//    olhos, presas enormes, placas com faixas de perigo nas costas, broca cônica no braço direito e punho de pedra.
// Cada um tem um esqueleto simples (quadril, tronco, cabeça, ombros, cotovelos, quadris, joelhos) animado por poses.
import { Node } from '../engine/renderer.js';
import { Geo, MAT, sphere, cylinder, box, rbox, torus, lathe, capsule, icosphere, noise3, tube } from '../engine/geometry.js';
import { quat } from '../engine/math.js';

const cl = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => { t = cl(t, 0, 1); return t * t * (3 - 2 * t); };
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const jit = (c, x, y, z, a = 0.12) => c.map((k) => k * (1 - a + a * 2 * (0.5 + 0.5 * noise3(x * 2.1, y * 2.1, z * 2.1))));

// tronco de cone de a até b (pontos locais), raio r0 → r1
function seg(g, a, b, r0, r1, cor, mat = MAT.METAL, lados = 14) {
  lados = Math.max(lados, Math.min(36, Math.round(lados * 1.7)));
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1e-3;
  const yaw = Math.atan2(d[0], d[2]), pitch = Math.acos(cl(d[1] / L, -1, 1));
  // cilindro em Y → inclina para a direção d
  const m = cylinder(r0, r1, L, lados);
  g.put(m, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [pitch, yaw, 0], 1, cor, mat);
}
// bolha (esfera deformada por ruído) — músculos, pedras, ombros
function bolha(g, p, s, cor, mat = MAT.LISO, amp = 0.08, seed = 0, sub = 2) {
  const ic = icosphere(1, Math.min(4, sub + 1)); // mais polígonos: superfície lisa e detalhe fino do ruído
  for (let k = 0; k < ic.p.length; k += 3) { const f = 1 + amp * noise3(ic.p[k] * 2.3 + seed, ic.p[k + 1] * 2.3, ic.p[k + 2] * 2.3 - seed) + amp * 0.3 * noise3(ic.p[k] * 7 - seed, ic.p[k + 1] * 7, ic.p[k + 2] * 7 + seed); ic.p[k] *= f; ic.p[k + 1] *= f; ic.p[k + 2] *= f; }
  ic.recomputeNormals();
  g.put(ic, p, [0, 0, 0], s, cor, mat);
}
// desgaste: sujeira fina, escorridos verticais e manchas de ferrugem (dá "textura" sem textura)
function desgaste(g) {
  for (let k = 0; k < g.vcount; k++) {
    const x = g.p[k * 3], y = g.p[k * 3 + 1], z = g.p[k * 3 + 2];
    let f = 0.9 + 0.1 * noise3(x * 6.3, y * 6.3, z * 6.3);
    if (noise3(x * 2.1 + 7, y * 9, z * 2.1) > 0.45) f *= 0.82; // escorrido
    const fer = Math.max(0, noise3(x * 1.3 - 4, y * 1.3, z * 1.3 + 9) - 0.35) * 1.4; // mancha de ferrugem
    g.c[k * 4] = (g.c[k * 4] * f) * (1 - fer) + 0.42 * fer * f;
    g.c[k * 4 + 1] = (g.c[k * 4 + 1] * f) * (1 - fer) + 0.19 * fer * f;
    g.c[k * 4 + 2] = (g.c[k * 4 + 2] * f) * (1 - fer) + 0.1 * fer * f;
  }
  return g;
}
function no(R, nome, g, opts) { const n = new Node(nome); if (g && g.vcount) { if (!opts?.emissive) desgaste(g); n.mesh = R.createMesh(g, opts); } return n; }
function filho(pai, nome, x, y, z) { const n = new Node(nome); n.at(x, y, z); pai.add(n); return n; }

// ====================================================================================== esqueleto genérico
// dims: alturas e larguras do esqueleto; cada parte recebe uma Geo montada pelo construtor do guardião
class Rig {
  constructor(d) {
    this.d = d;
    this.root = new Node('guardiao');
    this.corpo = filho(this.root, 'corpo', 0, 0, 0); // desce/sobe tudo (cavar, cair)
    this.quadril = filho(this.corpo, 'quadril', 0, d.quadril, 0);
    this.tronco = filho(this.quadril, 'tronco', 0, d.cintura, 0);
    this.cabeca = filho(this.tronco, 'cabeca', 0, d.pescoco, d.cabZ || 0);
    this.ombro = {}; this.cotovelo = {}; this.mao = {}; this.coxa = {}; this.joelho = {}; this.pe = {};
    for (const [L, s] of [['E', 1], ['D', -1]]) {
      // E = esquerda do personagem (+x local), D = direita (-x)
      this.ombro[L] = filho(this.tronco, 'ombro' + L, s * d.ombroX, d.ombroY, d.ombroZ || 0);
      this.cotovelo[L] = filho(this.ombro[L], 'cotovelo' + L, 0, -d.braco, 0);
      this.mao[L] = filho(this.cotovelo[L], 'mao' + L, 0, -d.antebraco, 0);
      this.coxa[L] = filho(this.quadril, 'coxa' + L, s * d.quadrilX, 0, 0);
      this.joelho[L] = filho(this.coxa[L], 'joelho' + L, 0, -d.coxa, 0);
      this.pe[L] = filho(this.joelho[L], 'pe' + L, 0, -d.canela, 0);
    }
    this.malhas = []; // para o clarão de dano
  }
  // pose: ângulos (radianos). Braço: [pitch(+ para trás), yaw, roll(+ abre)], cotovelo: pitch(- dobra para frente)
  aplicar(P) {
    this.corpo.at(0, P.y || 0, P.z || 0).rot(P.tomb || 0, 0, P.tombR || 0);
    this.quadril.pos[1] = this.d.quadril + (P.agacha || 0);
    this.quadril.rot(P.qp || 0, P.qy || 0, P.qr || 0);
    this.tronco.rot(P.lean || 0, P.twist || 0, P.roll || 0);
    this.cabeca.rot(P.hp || 0, P.hy || 0, 0);
    for (const [L, s] of [['E', 1], ['D', -1]]) {
      const S = P['s' + L] || [0, 0, 0];
      this.ombro[L].rot(S[0], S[1] * s, S[2] * s);
      this.cotovelo[L].rot(P['c' + L] || 0, 0, 0);
      const H = P['p' + L] || [0, 0]; // perna: [pitch, roll]
      this.coxa[L].rot(H[0], 0, (H[1] || 0) * s);
      this.joelho[L].rot(P['j' + L] || 0, 0, 0);
      this.pe[L].rot(-(H[0] + (P['j' + L] || 0)) * 0.7, 0, 0);
    }
  }
}
// mistura de poses (só números e listas)
function misturar(a, b, t) {
  const o = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k] ?? (Array.isArray(b[k]) ? b[k].map(() => 0) : 0), y = b[k] ?? (Array.isArray(a[k]) ? a[k].map(() => 0) : 0);
    o[k] = Array.isArray(x) ? x.map((v, i) => lerp(v, y[i] ?? 0, t)) : lerp(x, y, t);
  }
  return o;
}
function andar(ph, amp, base = {}) {
  const s = Math.sin(ph), c = Math.cos(ph);
  return {
    ...base,
    pE: [s * 0.5 * amp + (base.pE?.[0] || 0), base.pE?.[1] || 0], pD: [-s * 0.5 * amp + (base.pD?.[0] || 0), base.pD?.[1] || 0],
    jE: Math.max(0, -c) * 0.75 * amp + (base.jE || 0), jD: Math.max(0, c) * 0.75 * amp + (base.jD || 0),
    sE: [-s * 0.32 * amp + (base.sE?.[0] || 0), base.sE?.[1] || 0, base.sE?.[2] ?? 0.12], sD: [s * 0.32 * amp + (base.sD?.[0] || 0), base.sD?.[1] || 0, base.sD?.[2] ?? 0.12],
    y: Math.abs(Math.cos(ph)) * 0.12 * amp + (base.y || 0), roll: s * 0.04 * amp, twist: s * 0.08 * amp + (base.twist || 0),
  };
}

// ====================================================================================== COLOSSO DE SUCATA
const C = { base: [0.28, 0.215, 0.18], esc: [0.2, 0.155, 0.13], cinza: [0.42, 0.41, 0.4], cinzaE: [0.32, 0.31, 0.31], ferr: [0.47, 0.2, 0.16], ocre: [0.66, 0.5, 0.24], ouro: [0.8, 0.56, 0.2] };
function chapa(g, p, s, rot, cor, rebites = true) {
  g.put(rbox(s[0], s[1], s[2], Math.min(s[0], s[1], s[2]) * 0.25, 3), p, rot, 1, (x, y, z) => jit(cor, x, y, z, 0.06), MAT.PINTADO);
  if (!rebites) return;
  // rebites nos cantos (no plano da chapa, do lado de fora)
  const q = quat.fromEuler([0, 0, 0, 1], rot[0], rot[1], rot[2]);
  const rotv = (v) => { const [x, y, z, w] = q; const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2]; return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; };
  const pts = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]];
  for (const [sx, sy] of pts) { const o = rotv([sx * s[0] * 0.38, sy * s[1] * 0.38, s[2] * 0.5]); g.put(sphere(Math.min(s[0], s[1]) * 0.055, 10, 7), [p[0] + o[0], p[1] + o[1], p[2] + o[2]], [0, 0, 0], [1, 1, 0.6], [0.62, 0.6, 0.56], MAT.METAL); }
  // risco/solda no meio da chapa
  { const o = rotv([0, 0, s[2] * 0.5]); g.put(box(s[0] * 0.7, Math.min(s[0], s[1]) * 0.02, 0.01), [p[0] + o[0], p[1] + o[1], p[2] + o[2]], rot, 1, [0.12, 0.1, 0.09], MAT.METAL); }
}
function engrenagem(g, p, rot, r, esp, dentes, cor, mat = MAT.METAL) {
  const q = cylinder(r, r, esp, 44); g.put(q, p, rot, 1, cor, mat);
  g.put(cylinder(r * 0.35, r * 0.35, esp * 1.3, 24), p, rot, 1, cor.map((c) => c * 0.7), mat); // cubo
  const qq = quat.fromEuler([0, 0, 0, 1], rot[0], rot[1], rot[2]);
  for (let k = 0; k < dentes; k++) {
    const a = (k / dentes) * Math.PI * 2;
    // dente no plano XZ do cilindro (antes da rotação) → gira junto
    const loc = [Math.cos(a) * r * 1.08, 0, Math.sin(a) * r * 1.08];
    const [x, y, z, w] = qq, v = loc; const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
    const o = [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
    const dg = new Geo(); dg.put(box(r * 0.26, esp, r * 0.26), [0, 0, 0], [0, -a, 0], 1, cor, mat);
    g.put(dg, [p[0] + o[0], p[1] + o[1], p[2] + o[2]], rot, 1, null, mat);
  }
}
// anel de parafusos sextavados em volta de uma junta (ombro, quadril, joelho)
function anelParafusos(g, p, r, n, cor = [0.5, 0.48, 0.45], esp = 0.1) {
  g.put(torus(r, esp, 40, 10), p, [0, 0, 0], 1, cor.map((c) => c * 0.75), MAT.METAL);
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; g.put(cylinder(esp * 0.75, esp * 0.75, esp * 0.9, 6), [p[0] + Math.cos(a) * r, p[1] + esp * 0.7, p[2] + Math.sin(a) * r], [0, a, 0], 1, cor, MAT.METAL); }
}
// feixe de cabos pendurados (curva em "U"), cada um de uma cor
function cabos(g, a, b, n, queda = 0.5) {
  const cores = [[0.12, 0.12, 0.12], [0.55, 0.15, 0.1], [0.75, 0.55, 0.15], [0.15, 0.3, 0.55]];
  for (let c = 0; c < n; c++) {
    const pts = []; for (let k = 0; k <= 14; k++) { const t = k / 14; pts.push([a[0] + (b[0] - a[0]) * t + (c - n / 2) * 0.07, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * (queda + c * 0.06), a[2] + (b[2] - a[2]) * t + (c % 2) * 0.05]); }
    g.add(tube(pts, 0.045, 8), null, [...cores[c % cores.length], 1]);
  }
}
function construirColosso(R) {
  // alturas (mundo): tornozelo 0,55 · joelho 1,8 · quadril 3,05 · cintura 3,6 · ombro 5,5 · topo da cabeça ≈ 7
  const d = { quadril: 3.05, cintura: 0.55, pescoco: 2.62, ombroX: 2.15, ombroY: 1.9, braco: 1.35, antebraco: 1.3, quadrilX: 0.95, coxa: 1.25, canela: 1.25, cabZ: 0.62 };
  const rig = new Rig(d);
  const opts = { rough: 0.55, metal: 0.3 };
  const add = (pai, nome, g, o = opts) => { const n = no(R, nome, g, o); pai.add(n); if (n.mesh) rig.malhas.push(n.mesh); return n; };
  const B = (c) => (x, y, z) => jit(c, x, y, z, 0.07);
  // ---------- tronco (origem na cintura): barriga em gomos, peito em barril, chapas remendadas
  {
    const g = new Geo();
    for (let k = 0; k < 3; k++) g.put(rbox(1.95 - k * 0.05, 0.36, 1.55, 0.14), [0, 0.12 + k * 0.34, 0.05], [0, 0, 0], 1, B(k % 2 ? C.base : C.esc), MAT.PINTADO);
    g.put(rbox(3.4, 2.05, 2.25, 0.55, 3), [0, 1.78, 0], [0.04, 0, 0], 1, B(C.base), MAT.PINTADO);
    g.put(rbox(2.6, 1.1, 1.9, 0.45, 3), [0, 1.0, -0.05], [0, 0, 0], 1, B(C.esc), MAT.PINTADO);
    // gola alta atrás da cabeça
    g.put(rbox(2.0, 0.55, 1.2, 0.2), [0, 2.85, -0.45], [-0.2, 0, 0], 1, B(C.esc), MAT.PINTADO);
    // remendos
    chapa(g, [1.08, 2.25, 1.06], [0.85, 0.8, 0.12], [-0.05, 0.22, 0.06], C.cinza);
    chapa(g, [-1.15, 1.7, 1.02], [0.8, 0.95, 0.12], [0, -0.25, -0.05], C.cinzaE);
    chapa(g, [1.2, 1.2, 0.98], [0.65, 0.55, 0.12], [0, 0.3, 0.1], C.ferr);
    chapa(g, [-0.85, 0.72, 0.86], [0.6, 0.45, 0.1], [0, -0.15, 0], C.ocre);
    chapa(g, [0.5, 0.55, 0.84], [0.55, 0.38, 0.1], [0, 0.1, 0.05], C.cinza);
    chapa(g, [0.7, 1.85, -1.1], [1.2, 1.3, 0.12], [0, Math.PI, 0.05], C.cinzaE);
    chapa(g, [-0.8, 1.25, -1.05], [1.0, 0.85, 0.12], [0, Math.PI, -0.04], C.ferr);
    // faixa dourada e o emblema de engrenagem com o núcleo
    g.put(rbox(3.3, 0.34, 0.2, 0.07), [0, 1.72, 1.1], [0, 0, 0], 1, C.ocre, MAT.METAL);
    engrenagem(g, [0, 1.95, 1.12], [Math.PI / 2, 0, 0], 0.72, 0.24, 11, C.ouro);
    g.put(torus(0.55, 0.08, 28, 8), [0, 1.95, 1.25], [Math.PI / 2, 0, 0], 1, [0.55, 0.38, 0.13], MAT.METAL);
    // cano de escape (atrás do ombro esquerdo) e a mangueira curva
    seg(g, [0.85, 2.0, -1.1], [0.9, 4.15, -1.2], 0.3, 0.3, B(C.base), MAT.PINTADO);
    seg(g, [0.9, 4.05, -1.2], [0.9, 4.45, -1.2], 0.36, 0.36, B(C.esc), MAT.PINTADO);
    g.put(torus(0.33, 0.07, 18, 6), [0.9, 4.4, -1.2], [0, 0, 0], 1, C.cinzaE, MAT.METAL);
    let ant = [0.9, 3.5, -0.95];
    for (let k = 1; k <= 12; k++) { const t = k / 12, a = t * Math.PI; const p = [0.9 + Math.sin(a) * 0.25 + t * 1.05, 3.5 + Math.sin(a) * 0.55 - t * 1.4, -0.95 + Math.sin(a) * 0.55 + t * 0.2]; seg(g, ant, p, 0.15, 0.15, k % 2 ? C.esc : C.base, MAT.BORRACHA, 8); ant = p; }
    // cabos pendurados nas costas, válvulas e manômetro no peito
    cabos(g, [-1.3, 2.6, -1.15], [1.2, 2.5, -1.15], 4, 0.6);
    for (const [x, y] of [[-1.35, 2.55], [1.4, 1.2]]) { g.put(cylinder(0.09, 0.09, 0.3, 14), [x, y, 1.1], [Math.PI / 2, 0, 0], 1, C.cinzaE, MAT.METAL); g.put(torus(0.16, 0.035, 20, 6), [x, y, 1.27], [Math.PI / 2, 0, 0], 1, [0.7, 0.15, 0.1], MAT.METAL); }
    g.put(cylinder(0.22, 0.22, 0.1, 28), [-0.75, 2.6, 1.08], [Math.PI / 2, 0, 0], 1, C.ouro, MAT.METAL);
    g.put(cylinder(0.18, 0.18, 0.02, 28), [-0.75, 2.6, 1.14], [Math.PI / 2, 0, 0], 1, [0.92, 0.9, 0.82]);
    g.put(box(0.02, 0.15, 0.01), [-0.75, 2.64, 1.16], [0, 0, -0.7], 1, [0.6, 0.1, 0.05]);
    add(rig.tronco, 'tronco_m', g);
    const ng = new Geo(); ng.put(sphere(0.44, 18, 12), [0, 1.95, 1.18], [0, 0, 0], [1, 1, 0.55], [1, 1, 1]);
    rig.nucleo = no(R, 'nucleo', ng, { color: [1, 0.62, 0.12], emissive: [1, 0.55, 0.08], glow: 2.8, castShadow: false }); rig.tronco.add(rig.nucleo);
    rig.fumaca = [0.9, 4.55, -1.2];
  }
  // ---------- cabeça: elmo de cavaleiro, crista de lascas, olhos acesos
  {
    const g = new Geo();
    g.put(rbox(1.0, 1.0, 1.05, 0.3, 3), [0, 0.5, 0], [0, 0, 0], 1, B(C.base), MAT.PINTADO);
    g.put(rbox(0.86, 0.52, 0.26, 0.08), [0, 0.38, 0.5], [0, 0, 0], 1, C.esc, MAT.PINTADO);
    for (let k = 0; k < 4; k++) g.put(box(0.7, 0.045, 0.06), [0, 0.22 + k * 0.1, 0.64], [0, 0, 0], 1, [0.08, 0.07, 0.06], MAT.METAL);
    for (const [x, h, inc] of [[0, 0.8, 0], [-0.26, 0.58, 0.35], [0.26, 0.62, -0.35], [-0.42, 0.42, 0.7], [0.42, 0.44, -0.7]]) g.put(lathe([[0.17, 0], [0.11, h * 0.5], [0.0, h]], 4), [x, 0.97, -0.05], [0.15, 0.3 * x, inc], [1, 1, 0.55], B(C.cinzaE), MAT.METAL);
    for (const s of [-1, 1]) g.put(rbox(0.18, 0.58, 0.72, 0.06), [s * 0.53, 0.35, 0.12], [0, 0, 0], 1, C.cinzaE, MAT.METAL);
    add(rig.cabeca, 'cabeca_m', g);
    const og = new Geo(); for (const s of [-1, 1]) og.put(rbox(0.22, 0.1, 0.05, 0.02), [s * 0.18, 0.53, 0.65], [0, 0, s * -0.12], 1, [1, 1, 1]);
    rig.olhos = no(R, 'olhos', og, { color: [1, 0.6, 0.15], emissive: [1, 0.55, 0.1], glow: 3, castShadow: false }); rig.cabeca.add(rig.olhos);
  }
  // ---------- ombros, braços e punhos enormes
  for (const [L, s] of [['E', 1], ['D', -1]]) {
    const g = new Geo();
    bolha(g, [0, 0, 0], [1.0, 0.95, 1.0], B(C.base), MAT.PINTADO, 0.04, s);
    if (L === 'D') {
      g.put(rbox(1.6, 0.45, 1.75, 0.18), [s * 0.3, 0.72, 0], [0, 0, s * -0.35], 1, B(C.ferr), MAT.PINTADO);
      for (let k = 0; k < 5; k++) g.put(box(0.22, 0.6 + (k % 2) * 0.25, 0.08), [s * (0.1 + k * 0.2), 1.0 + (k % 2) * 0.1, -0.6 + k * 0.3], [0.2, 0, s * (-0.6 + k * 0.1)], 1, B(k % 2 ? C.cinzaE : C.ferr), MAT.METAL);
      chapa(g, [s * 0.15, 0.3, 0.88], [0.7, 0.45, 0.1], [0, 0, 0], C.ferr);
    } else {
      g.put(rbox(1.5, 0.42, 1.65, 0.18), [s * 0.25, 0.7, 0], [0, 0, s * -0.3], 1, B(C.cinza), MAT.PINTADO);
      engrenagem(g, [s * 0.92, 0.5, -0.2], [0, 0, Math.PI / 2], 0.6, 0.22, 10, C.cinzaE);
      g.put(cylinder(0.16, 0.16, 0.4, 10), [s * 1.0, 0.5, -0.2], [0, 0, Math.PI / 2], 1, C.esc, MAT.METAL);
    }
    seg(g, [0, -0.2, 0], [0, -d.braco, 0], 0.62, 0.55, B(C.base), MAT.PINTADO, 16);
    anelParafusos(g, [0, -0.35, 0], 0.68, 12);
    cabos(g, [s * 0.55, -0.3, -0.55], [s * 0.5, -1.2, -0.5], 3, 0.25);
    chapa(g, [s * 0.12, -0.75, 0.52], [0.65, 0.65, 0.1], [0, 0, 0], L === 'E' ? C.cinza : C.ferr);
    add(rig.ombro[L], 'ombro_m' + L, g);
    const ga = new Geo();
    bolha(ga, [0, 0, 0], 0.55, B(C.esc), MAT.PINTADO, 0.04, s + 2);
    seg(ga, [0, 0, 0], [0, -d.antebraco + 0.2, 0], 0.62, 0.74, B(C.base), MAT.PINTADO, 16);
    chapa(ga, [0, -0.6, 0.62], [0.9, 0.8, 0.12], [0.05, 0, 0], L === 'E' ? C.ferr : C.cinza);
    chapa(ga, [s * 0.66, -0.65, 0], [0.12, 0.75, 0.8], [0, 0, 0], C.cinzaE, false);
    if (L === 'E') chapa(ga, [s * -0.62, -0.4, 0.1], [0.12, 0.5, 0.5], [0, 0, 0], C.ocre, false);
    add(rig.cotovelo[L], 'antebraco_m' + L, ga);
    const gm = new Geo();
    gm.put(rbox(1.25, 1.05, 1.2, 0.25), [0, -0.55, 0.05], [0, 0, 0], 1, B(C.base), MAT.PINTADO);
    for (let k = 0; k < 4; k++) gm.put(rbox(0.28, 0.5, 0.42, 0.1), [-0.42 + k * 0.28, -1.0, 0.45], [0.3, 0, 0], 1, B(C.esc), MAT.PINTADO);
    gm.put(rbox(0.34, 0.55, 0.36, 0.1), [s * 0.64, -0.6, 0.3], [0, 0, s * 0.35], 1, C.esc, MAT.PINTADO);
    add(rig.mao[L], 'mao_m' + L, gm);
  }
  // ---------- quadril, pernas e pés
  {
    const g = new Geo();
    g.put(rbox(2.4, 1.0, 1.7, 0.3), [0, 0.15, 0], [0, 0, 0], 1, B(C.esc), MAT.PINTADO);
    chapa(g, [0, 0.05, 0.86], [1.0, 0.6, 0.12], [0.1, 0, 0], C.cinzaE);
    for (const s of [-1, 1]) chapa(g, [s * 1.12, -0.05, 0.35], [0.55, 0.8, 0.12], [0, s * 0.6, 0], C.ferr);
    add(rig.quadril, 'quadril_m', g);
  }
  for (const [L, s] of [['E', 1], ['D', -1]]) {
    const g = new Geo();
    bolha(g, [0, -0.1, 0], [0.75, 0.62, 0.75], B(C.esc), MAT.PINTADO, 0.04, s);
    seg(g, [0, -0.1, 0], [0, -d.coxa, 0], 0.72, 0.62, B(C.base), MAT.PINTADO, 16);
    anelParafusos(g, [0, -0.3, 0], 0.76, 12);
    chapa(g, [0, -0.65, 0.66], [0.85, 0.8, 0.12], [0, 0, 0], s > 0 ? C.cinza : C.ocre);
    add(rig.coxa[L], 'coxa_m' + L, g);
    const gc = new Geo();
    gc.put(rbox(1.0, 0.72, 0.55, 0.18), [0, 0, 0.45], [0.15, 0, 0], 1, B(C.cinzaE), MAT.PINTADO);
    seg(gc, [0, 0, 0], [0, -d.canela + 0.15, 0], 0.64, 0.8, B(C.base), MAT.PINTADO, 16);
    chapa(gc, [s * 0.05, -0.7, 0.72], [1.0, 1.0, 0.14], [-0.08, 0, s * 0.05], C.ferr);
    chapa(gc, [s * 0.72, -0.62, 0], [0.12, 0.8, 0.85], [0, 0, 0], C.cinza, false);
    add(rig.joelho[L], 'canela_m' + L, gc);
    const gp = new Geo();
    gp.put(rbox(1.25, 0.55, 1.6, 0.18), [0, -0.27, 0.3], [0, 0, 0], 1, B(C.esc), MAT.PINTADO);
    for (let k = 0; k < 3; k++) gp.put(rbox(0.36, 0.4, 0.6, 0.12), [-0.4 + k * 0.4, -0.35, 1.2], [0.1, 0, 0], 1, B(C.base), MAT.PINTADO);
    gp.put(rbox(0.85, 0.36, 0.45, 0.12), [0, -0.35, -0.6], [0, 0, 0], 1, C.esc, MAT.PINTADO);
    add(rig.pe[L], 'pe_m' + L, gp);
  }
  {
    const g = new Geo(); bolha(g, [0, -1.35, 0.15], [1.1, 1.0, 1.05], (x, y, z) => jit([0.4, 0.36, 0.31], x * 1.5, y * 1.5, z * 1.5, 0.2), MAT.ROCHA, 0.22, 3, 2);
    rig.pedraMao = no(R, 'pedra_mao', g, { rough: 0.95 }); rig.mao.D.add(rig.pedraMao); rig.pedraMao.visible = false;
  }
  rig.alturaCentro = 5.5;
  return rig;
}

// ====================================================================================== GUARDIÃO DA FORNALHA
const F = { pedra: [0.33, 0.2, 0.17], esc: [0.22, 0.13, 0.11], clara: [0.42, 0.27, 0.22], pano: [0.58, 0.16, 0.1], panoE: [0.4, 0.1, 0.07], ferro: [0.27, 0.19, 0.17], chifre: [0.25, 0.15, 0.12] };
const LAVA = [1, 0.42, 0.05];
// rachaduras de lava: segmentos finos emissivos espalhados numa superfície aproximada (caixa/cilindro)
function rachaduras(g, centro, raio, n, seed, alturaY = 1, comp = 0.35) {
  for (let k = 0; k < n; k++) {
    const a = noise3(seed + k * 1.31, 1.7, k) * Math.PI * 4, y = noise3(k * 0.77, seed, 3.3) * alturaY;
    let p = [centro[0] + Math.sin(a) * raio[0], centro[1] + y, centro[2] + Math.cos(a) * raio[2]];
    let dir = [noise3(k, seed, 9) * 0.5, -0.8 - Math.abs(noise3(seed, k, 4)) * 0.3, noise3(seed, 2, k) * 0.5];
    for (let j = 0; j < 4; j++) {
      const q = [p[0] + dir[0] * comp, p[1] + dir[1] * comp, p[2] + dir[2] * comp];
      // empurra para fora da superfície
      const ox = q[0] - centro[0], oz = q[2] - centro[2], dd = Math.hypot(ox, oz) || 1;
      q[0] = centro[0] + (ox / dd) * raio[0] * 1.01; q[2] = centro[2] + (oz / dd) * raio[2] * 1.01;
      seg(g, p, q, 0.05, 0.035, [1, 1, 1], MAT.LISO, 4);
      p = q; dir = [dir[0] + noise3(j, k, seed) * 0.8, dir[1], dir[2] + noise3(k, j, seed) * 0.8];
    }
  }
}
function construirFornalha(R) {
  const d = { quadril: 2.45, cintura: 1.2, pescoco: 2.55, ombroX: 1.9, ombroY: 1.5, braco: 1.2, antebraco: 1.25, quadrilX: 0.85, coxa: 1.1, canela: 1.05, cabZ: 0.62 };
  const rig = new Rig(d);
  const opts = { rough: 0.88, metal: 0.1 };
  const add = (pai, nome, g, o = opts) => { const n = no(R, nome, g, o); pai.add(n); if (n.mesh) rig.malhas.push(n.mesh); return n; };
  const lavaOpts = { color: LAVA, emissive: [1, 0.32, 0.02], glow: 2.2, castShadow: false, rough: 1 };
  const lavas = [];
  const addLava = (pai, g) => { const n = no(R, 'lava', g, lavaOpts); pai.add(n); lavas.push(n); return n; };
  const pedraCor = (c) => (x, y, z) => jit(c, x * 1.4, y * 1.4, z * 1.4, 0.18);
  // ---------- tronco: blocos de pedra, peitoral de ferro com a fornalha em arco
  {
    const g = new Geo(), gl = new Geo();
    bolha(g, [0, 1.55, -0.1], [1.65, 1.4, 1.15], pedraCor(F.pedra), MAT.ROCHA, 0.1, 1);
    bolha(g, [0, 0.45, 0], [1.25, 0.75, 0.95], pedraCor(F.esc), MAT.ROCHA, 0.1, 2);
    // peitoral de ferro com rebites ao redor da fornalha
    g.put(rbox(2.15, 1.75, 0.5, 0.25), [0, 1.55, 0.88], [0.04, 0, 0], 1, (x, y, z) => jit(F.ferro, x, y, z), MAT.METAL);
    // moldura em arco da fornalha
    g.put(torus(0.72, 0.13, 30, 8, ), [0, 1.65, 1.15], [Math.PI / 2, 0, 0], [1, 1, 1.2], [0.2, 0.13, 0.11], MAT.METAL);
    g.put(rbox(1.6, 0.22, 0.4, 0.06), [0, 0.95, 1.12], [0, 0, 0], 1, [0.2, 0.13, 0.11], MAT.METAL);
    for (let k = 0; k < 12; k++) { const a = (k / 11) * Math.PI; g.put(sphere(0.07, 6, 4), [Math.cos(a) * 0.95, 1.65 + Math.sin(a) * 0.95, 1.15], [0, 0, 0], 1, [0.45, 0.35, 0.3], MAT.METAL); }
    // rachaduras nas costas e nos lados
    rachaduras(gl, [0, 1.0, -0.1], [1.62, 1, 1.12], 9, 4.1, 1.6, 0.32);
    add(rig.tronco, 'tronco_m', g);
    addLava(rig.tronco, gl);
    // fogo dentro da fornalha (atrás da grade) + a grade (porta que abre)
    const ff = new Geo(); ff.put(sphere(0.74, 20, 12), [0, 1.5, 1.08], [0, 0, 0], [1, 0.95, 0.12], [1, 1, 1]);
    rig.nucleo = no(R, 'fornalha', ff, { color: [1, 0.62, 0.1], emissive: [1, 0.55, 0.08], glow: 3, castShadow: false }); rig.tronco.add(rig.nucleo);
    rig.grade = filho(rig.tronco, 'grade', 0, 0.98, 1.18);
    const gg = new Geo();
    for (let k = 0; k < 5; k++) { const x = -0.48 + k * 0.24, h = 1.25 - Math.abs(x) * 0.6; gg.put(rbox(0.1, h, 0.1, 0.03), [x, h / 2, 0], [0, 0, 0], 1, [0.16, 0.11, 0.1], MAT.METAL); }
    gg.put(rbox(1.1, 0.08, 0.1, 0.02), [0, 0.6, 0], [0, 0, 0], 1, [0.16, 0.11, 0.1], MAT.METAL);
    add(rig.grade, 'grade_m', gg, { rough: 0.5, metal: 0.6 });
    // cinturão com rebites redondos e o pano vermelho rasgado (frente e trás)
    const gc = new Geo();
    gc.put(rbox(2.35, 0.48, 1.75, 0.18), [0, 0.12, 0.05], [0, 0, 0], 1, (x, y, z) => jit([0.3, 0.2, 0.17], x, y, z), MAT.METAL);
    for (let k = 0; k < 7; k++) gc.put(cylinder(0.13, 0.13, 0.08, 12), [-0.9 + k * 0.3, 0.12, 0.92], [Math.PI / 2, 0, 0], 1, [0.48, 0.34, 0.28], MAT.METAL);
    const pano = (z, sz) => { for (let k = 0; k < 4; k++) { const x = -0.45 + k * 0.3, L = 1.35 + noise3(k, z, 1) * 0.35; gc.put(box(0.3, L, 0.05), [x, -0.1 - L / 2, z], [sz * 0.08, 0, (k - 1.5) * 0.04], 1, (xx, yy, zz) => mixc(F.pano, F.panoE, cl(0.5 + noise3(xx * 4, yy * 4, 1), 0, 1)), MAT.TECIDO); for (let j = 0; j < 2; j++) gc.put(box(0.12, 0.25, 0.05), [x + (j - 0.5) * 0.14, -0.1 - L - 0.08, z], [0, 0, j ? 0.3 : -0.3], 1, F.panoE, MAT.TECIDO); } };
    pano(0.95, 1); pano(-0.85, -1);
    add(rig.tronco, 'cinto_m', gc);
  }
  // ---------- cabeça: elmo arredondado, viseira em grade acesa e chifres curvos
  {
    const g = new Geo(), gl = new Geo();
    bolha(g, [0, 0.45, 0], [0.62, 0.7, 0.68], (x, y, z) => jit(F.ferro, x, y, z), MAT.METAL, 0.04, 3);
    g.put(rbox(0.85, 0.45, 0.3, 0.1), [0, 0.32, 0.55], [0, 0, 0], 1, [0.18, 0.11, 0.1], MAT.METAL);
    // chifres: tubo curvo que sobe e afina, com a ponta laranja
    for (const s of [-1, 1]) {
      let ant = [s * 0.55, 0.75, 0];
      for (let k = 1; k <= 9; k++) {
        const t = k / 9; const p = [s * (0.55 + Math.sin(t * 1.6) * 0.6), 0.75 + t * 1.15 + Math.sin(t * 3) * 0.05, -Math.sin(t * Math.PI) * 0.18 + t * 0.1];
        const cor = mixc(F.chifre, [0.85, 0.32, 0.08], ease((t - 0.45) / 0.55));
        seg(g, ant, p, 0.24 * (1 - t * 0.85) + 0.03, 0.24 * (1 - (t + 0.11) * 0.85) + 0.02, cor, MAT.LISO, 10); ant = p;
      }
    }
    // grade da viseira (barras verticais) — a luz fica atrás
    for (let k = 0; k < 5; k++) g.put(box(0.07, 0.36, 0.08), [-0.26 + k * 0.13, 0.3, 0.71], [0, 0, 0], 1, [0.12, 0.08, 0.07], MAT.METAL);
    add(rig.cabeca, 'cabeca_m', g);
    const og = new Geo(); og.put(box(0.6, 0.3, 0.05), [0, 0.3, 0.66], [0, 0, 0], 1, [1, 1, 1]);
    for (const s of [-1, 1]) og.put(box(0.16, 0.06, 0.04), [s * 0.15, 0.42, 0.72], [0, 0, s * -0.25], 1, [1, 1, 1]);
    rig.olhos = no(R, 'olhos', og, { color: [1, 0.75, 0.2], emissive: [1, 0.7, 0.15], glow: 2.8, castShadow: false }); rig.cabeca.add(rig.olhos);
    rachaduras(gl, [0, 0.45, 0], [0.62, 0.6, 0.68], 3, 7.7, 0.4, 0.15); addLava(rig.cabeca, gl);
  }
  // ---------- ombros enormes com ombreiras, braços de pedra e garras
  for (const [L, s] of [['E', 1], ['D', -1]]) {
    const g = new Geo(), gl = new Geo();
    bolha(g, [s * 0.1, 0.1, 0], [1.0, 0.95, 0.95], pedraCor(F.pedra), MAT.ROCHA, 0.12, s * 3);
    // ombreira com duas camadas e uma ponta
    g.put(rbox(1.5, 0.45, 1.6, 0.2), [s * 0.25, 0.75, 0], [0, 0, s * -0.32], 1, (x, y, z) => jit(F.ferro, x, y, z), MAT.METAL);
    g.put(rbox(1.2, 0.35, 1.3, 0.15), [s * 0.5, 0.4, 0], [0, 0, s * -0.5], 1, (x, y, z) => jit(F.clara, x, y, z), MAT.METAL);
    g.put(lathe([[0.22, 0], [0.12, 0.3], [0, 0.55]], 6), [s * 0.2, 1.0, -0.1], [0, 0, s * -0.3], 1, F.esc, MAT.METAL);
    seg(g, [0, -0.2, 0], [0, -d.braco, 0], 0.55, 0.48, pedraCor(F.pedra), MAT.ROCHA, 12);
    rachaduras(gl, [0, -0.6, 0], [0.55, 0.6, 0.55], 3, 11 + s, 0.6, 0.2);
    rachaduras(gl, [s * 0.1, 0.1, 0], [1.0, 0.5, 0.95], 3, 13 + s, 0.5, 0.22);
    add(rig.ombro[L], 'ombro_m' + L, g); addLava(rig.ombro[L], gl);
    const ga = new Geo(), gal = new Geo();
    bolha(ga, [0, 0, 0], 0.5, pedraCor(F.esc), MAT.ROCHA, 0.1, s + 5);
    seg(ga, [0, 0, 0], [0, -d.antebraco + 0.15, 0], 0.52, 0.62, pedraCor(F.pedra), MAT.ROCHA, 12);
    // braçadeira de ferro com rebites
    ga.put(cylinder(0.66, 0.68, 0.55, 18), [0, -0.75, 0], [0, 0, 0], 1, (x, y, z) => jit(F.ferro, x, y, z), MAT.METAL);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; ga.put(sphere(0.08, 6, 4), [Math.sin(a) * 0.68, -0.75, Math.cos(a) * 0.68], [0, 0, 0], 1, [0.5, 0.38, 0.3], MAT.METAL); }
    rachaduras(gal, [0, -0.35, 0], [0.55, 0.4, 0.55], 2, 21 + s, 0.4, 0.18);
    add(rig.cotovelo[L], 'antebraco_m' + L, ga); addLava(rig.cotovelo[L], gal);
    // mão com 3 garras e polegar
    const gm = new Geo();
    bolha(gm, [0, -0.35, 0.05], [0.6, 0.45, 0.55], pedraCor(F.pedra), MAT.ROCHA, 0.08, s + 9);
    for (let k = 0; k < 3; k++) { const x = -0.3 + k * 0.3; seg(gm, [x, -0.6, 0.2], [x, -1.05, 0.45], 0.16, 0.12, pedraCor(F.esc), MAT.ROCHA, 8); gm.put(lathe([[0.12, 0], [0.06, 0.15], [0, 0.32]], 6), [x, -1.05, 0.45], [2.4, 0, 0], 1, [0.18, 0.12, 0.1], MAT.LISO); }
    seg(gm, [s * 0.45, -0.4, 0.2], [s * 0.6, -0.75, 0.5], 0.15, 0.12, pedraCor(F.esc), MAT.ROCHA, 8);
    add(rig.mao[L], 'mao_m' + L, gm);
  }
  // ---------- pernas grossas com joelheiras e pés de casco com dedos
  {
    const g = new Geo(); bolha(g, [0, 0.1, 0], [1.25, 0.65, 0.9], pedraCor(F.esc), MAT.ROCHA, 0.08, 31); add(rig.quadril, 'quadril_m', g);
  }
  for (const [L, s] of [['E', 1], ['D', -1]]) {
    const g = new Geo(), gl = new Geo();
    seg(g, [0, 0, 0], [0, -d.coxa, 0], 0.66, 0.56, pedraCor(F.pedra), MAT.ROCHA, 12);
    rachaduras(gl, [0, -0.5, 0], [0.62, 0.5, 0.62], 3, 41 + s, 0.6, 0.2);
    add(rig.coxa[L], 'coxa_m' + L, g); addLava(rig.coxa[L], gl);
    const gc = new Geo(), gcl = new Geo();
    gc.put(rbox(0.85, 0.6, 0.45, 0.15), [0, 0, 0.4], [0.2, 0, 0], 1, (x, y, z) => jit(F.ferro, x, y, z), MAT.METAL);
    seg(gc, [0, 0, 0], [0, -d.canela + 0.1, 0], 0.56, 0.68, pedraCor(F.pedra), MAT.ROCHA, 12);
    gc.put(cylinder(0.72, 0.74, 0.45, 16), [0, -0.75, 0], [0, 0, 0], 1, (x, y, z) => jit(F.ferro, x, y, z), MAT.METAL);
    rachaduras(gcl, [0, -0.35, 0], [0.6, 0.4, 0.6], 2, 51 + s, 0.4, 0.2);
    add(rig.joelho[L], 'canela_m' + L, gc); addLava(rig.joelho[L], gcl);
    const gp = new Geo();
    bolha(gp, [0, -0.15, 0.15], [0.75, 0.38, 0.85], pedraCor(F.esc), MAT.ROCHA, 0.06, s + 61);
    for (let k = 0; k < 3; k++) gp.put(lathe([[0.2, 0], [0.16, 0.2], [0.05, 0.38]], 8), [-0.36 + k * 0.36, -0.28, 0.85], [1.45, 0, 0], [1, 1, 0.8], pedraCor(F.pedra), MAT.ROCHA);
    add(rig.pe[L], 'pe_m' + L, gp);
  }
  // pedra de lava que ele tira da fornalha (na mão direita)
  {
    const g = new Geo(); bolha(g, [0, -1.0, 0.25], 0.55, [1, 1, 1], MAT.LISO, 0.25, 7, 2);
    rig.pedraMao = no(R, 'lava_mao', g, { color: [1, 0.55, 0.1], emissive: [1, 0.45, 0.05], glow: 2.6, castShadow: false }); rig.mao.D.add(rig.pedraMao); rig.pedraMao.visible = false;
  }
  rig.lavas = lavas;
  rig.alturaCentro = 4.2;
  return rig;
}

// ====================================================================================== ESCAVADOR CEGO
const E = { pele: [0.4, 0.195, 0.165], peleE: [0.31, 0.14, 0.12], barriga: [0.78, 0.64, 0.47], placa: [0.27, 0.27, 0.29], placaE: [0.19, 0.19, 0.21], amarelo: [0.92, 0.66, 0.12], marfim: [0.93, 0.88, 0.76], boca: [0.62, 0.25, 0.27], broca: [0.47, 0.47, 0.48], pedra: [0.42, 0.42, 0.43] };
function listras(g, p, rot, w, h, n, esp = 0.06) {
  for (let k = 0; k < n; k++) g.put(box(w / n * 0.55, h, esp), [p[0], p[1], p[2]], rot, 1, E.amarelo, MAT.PINTADO);
}
function construirEscavador(R) {
  const d = { quadril: 1.75, cintura: 0.9, pescoco: 1.55, ombroX: 2.05, ombroY: 1.15, braco: 1.15, antebraco: 1.1, quadrilX: 1.0, coxa: 0.85, canela: 0.8, cabZ: 1.25 };
  const rig = new Rig(d);
  const opts = { rough: 0.78, metal: 0.05 };
  const add = (pai, nome, g, o = opts) => { const n = no(R, nome, g, o); pai.add(n); if (n.mesh) rig.malhas.push(n.mesh); return n; };
  const pele = (c = E.pele) => (x, y, z) => jit(c, x * 1.2, y * 1.2, z * 1.2, 0.1);
  // ---------- tronco: corcunda enorme, barriga em placas claras, placas blindadas nas costas
  {
    const g = new Geo();
    bolha(g, [0, 1.05, 0.15], [2.0, 1.55, 1.55], pele(), MAT.LISO, 0.06, 1);
    bolha(g, [0, 1.55, -0.45], [1.75, 1.25, 1.3], pele(E.peleE), MAT.LISO, 0.06, 2);
    // barriga: placas horizontais claras
    for (let k = 0; k < 4; k++) g.put(rbox(1.65 - Math.abs(k - 1.5) * 0.2, 0.36, 0.5, 0.15), [0, 0.15 + k * 0.42, 1.38 - Math.abs(k - 1.5) * 0.08], [-0.12, 0, 0], 1, (x, y, z) => jit(E.barriga, x, y, z, 0.07), MAT.LISO);
    g.put(rbox(1.9, 0.9, 0.6, 0.3), [0, 2.0, 1.15], [-0.35, 0, 0], 1, (x, y, z) => jit(E.barriga, x, y, z, 0.07), MAT.LISO);
    // placas das costas (escamas grandes com espinhos), as dos ombros com faixas amarelas
    for (let k = 0; k < 6; k++) {
      const t = k / 5, y = 2.55 - t * 1.6, z = -0.2 - t * 1.25 - Math.sin(t * 3) * 0.3;
      g.put(rbox(1.55 - t * 0.35, 0.45, 1.05, 0.15), [0, y, z], [0.9 + t * 0.7, 0, 0], 1, (x, yy, zz) => jit(k % 2 ? E.placa : E.placaE, x, yy, zz, 0.06), MAT.METAL);
      g.put(lathe([[0.32, 0], [0.18, 0.4], [0, 0.85]], 5), [0, y + 0.35, z - 0.15], [-0.5 - t * 0.6, 0, 0], [1, 1, 0.65], E.placaE, MAT.METAL);
      for (const s of [-1, 1]) g.put(lathe([[0.22, 0], [0.1, 0.3], [0, 0.55]], 5), [s * (0.85 - t * 0.2), y, z + 0.1], [-0.6, 0, s * -0.7], [1, 1, 0.6], E.placa, MAT.METAL);
    }
    // ombreiras blindadas com faixas de perigo
    for (const s of [-1, 1]) {
      g.put(rbox(1.3, 0.55, 1.45, 0.2), [s * 1.5, 2.55, 0.15], [0.2, 0, s * -0.45], 1, (x, y, z) => jit(E.placa, x, y, z, 0.06), MAT.METAL);
      for (let k = 0; k < 3; k++) g.put(box(0.16, 0.05, 1.3), [s * (1.25 + k * 0.28), 2.86 - k * 0.13, 0.15], [0.2, 0, s * -0.45], 1, E.amarelo, MAT.PINTADO);
    }
    add(rig.tronco, 'tronco_m', g);
  }
  // ---------- cabeça: elmo blindado (sem olhos), boca rosada e presas enormes
  {
    const g = new Geo();
    // elmo em gomos
    bolha(g, [0, 0.35, 0.1], [1.05, 0.85, 1.15], (x, y, z) => jit(E.placa, x, y, z, 0.05), MAT.METAL, 0.03, 5, 3);
    for (let k = -2; k <= 2; k++) g.put(box(0.06, 0.08, 2.2), [k * 0.42, 0.35 + 0.82 - Math.abs(k) * 0.18, 0.1], [0, 0, k * 0.42], 1, E.placaE, MAT.METAL);
    g.put(lathe([[0.3, 0], [0.15, 0.4], [0, 0.75]], 5), [0, 1.05, -0.05], [-0.35, 0, 0], [1, 1, 0.5], E.placaE, MAT.METAL);
    // aba do elmo cobrindo onde seriam os olhos
    g.put(rbox(2.0, 0.28, 0.7, 0.12), [0, 0.0, 0.9], [-0.25, 0, 0], 1, E.placaE, MAT.METAL);
    for (const s of [-1, 1]) g.put(sphere(0.07, 6, 4), [s * 0.75, 0.05, 1.22], [0, 0, 0], 1, [0.55, 0.55, 0.55], MAT.METAL);
    add(rig.cabeca, 'cabeca_m', g);
    // mandíbula (abre)
    rig.queixo = filho(rig.cabeca, 'queixo', 0, -0.3, 0.55);
    const gq = new Geo();
    gq.put(rbox(1.35, 0.5, 1.0, 0.25), [0, -0.25, 0.15], [0, 0, 0], 1, pele(), MAT.LISO);
    gq.put(rbox(1.05, 0.12, 0.8, 0.05), [0, 0.0, 0.2], [0, 0, 0], 1, E.boca, MAT.LISO);
    // presas curvas (sobem e curvam para frente)
    for (const s of [-1, 1]) { let ant = [s * 0.42, -0.05, 0.55]; for (let k = 1; k <= 7; k++) { const t = k / 7; const p = [s * (0.42 + t * 0.06), -0.05 + Math.sin(t * 1.4) * 0.95, 0.55 + t * 0.45 - t * t * 0.25]; seg(gq, ant, p, 0.17 * (1 - t * 0.85) + 0.03, 0.17 * (1 - (t + 0.14) * 0.85) + 0.02, E.marfim, MAT.LISO, 10); ant = p; } }
    for (let k = 0; k < 4; k++) gq.put(lathe([[0.05, 0], [0, 0.14]], 5), [-0.28 + k * 0.19, 0.03, 0.62], [0, 0, 0], 1, E.marfim, MAT.LISO);
    add(rig.queixo, 'queixo_m', gq);
    // céu da boca (rosado), dentro do elmo
    const gb = new Geo(); gb.put(rbox(1.2, 0.35, 0.9, 0.15), [0, -0.25, 0.65], [0, 0, 0], 1, E.boca, MAT.LISO);
    for (let k = 0; k < 4; k++) gb.put(lathe([[0.05, 0], [0, 0.16]], 5), [-0.28 + k * 0.19, -0.42, 1.0], [Math.PI, 0, 0], 1, E.marfim, MAT.LISO);
    add(rig.cabeca, 'boca_m', gb);
  }
  // ---------- braço direito: broca cônica com colar listrado (a broca é um nó à parte, para girar e ser arremessada)
  for (const [L, s] of [['E', 1], ['D', -1]]) {
    const g = new Geo();
    bolha(g, [0, 0, 0], [0.95, 0.9, 0.95], pele(), MAT.LISO, 0.06, s * 2);
    seg(g, [0, -0.1, 0], [0, -d.braco, 0], 0.68, 0.58, pele(), MAT.LISO, 14);
    add(rig.ombro[L], 'ombro_m' + L, g);
    const ga = new Geo();
    bolha(ga, [0, 0, 0], 0.6, pele(E.peleE), MAT.LISO, 0.05, s * 4);
    if (L === 'D') {
      seg(ga, [0, 0, 0], [0, -0.75, 0], 0.62, 0.72, pele(), MAT.LISO, 14);
      // colar de metal com faixas de perigo
      ga.put(cylinder(0.95, 0.95, 0.7, 24), [0, -1.0, 0], [0, 0, 0], 1, (x, y, z) => (Math.floor((Math.atan2(x, z) + Math.PI) / (Math.PI / 6) + (y + 1.35) * 2.5) % 2 ? [0.12, 0.12, 0.12] : E.amarelo), MAT.PINTADO);
      ga.put(torus(0.95, 0.09, 24, 6), [0, -0.65, 0], [0, 0, 0], 1, E.placaE, MAT.METAL);
      ga.put(torus(0.95, 0.09, 24, 6), [0, -1.35, 0], [0, 0, 0], 1, E.placaE, MAT.METAL);
      for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; ga.put(sphere(0.08, 6, 4), [Math.sin(a) * 0.97, -1.0, Math.cos(a) * 0.97], [0, 0, 0], 1, [0.6, 0.6, 0.6], MAT.METAL); }
    } else {
      seg(ga, [0, 0, 0], [0, -d.antebraco + 0.1, 0], 0.62, 0.74, pele(), MAT.LISO, 14);
    }
    add(rig.cotovelo[L], 'antebraco_m' + L, ga);
  }
  {
    // a broca: cone com degraus em espiral
    rig.broca = filho(rig.mao.D, 'broca', 0, -0.35, 0);
    const g = new Geo();
    const N = 7, Lb = 3.5;
    for (let k = 0; k < N; k++) {
      const t0 = k / N, t1 = (k + 1) / N, r0 = 1.05 * (1 - t0 * 0.92), r1 = 1.05 * (1 - t1 * 0.92);
      g.put(cylinder(r0, r1 * 1.08, Lb / N, 22), [0, -(t0 + t1) / 2 * Lb, 0], [Math.PI, 0, 0], 1, (x, y, z) => jit(k % 2 ? E.broca : [0.38, 0.38, 0.4], x, y, z, 0.04), MAT.PINTADO);
      g.put(torus(r0 * 0.98, 0.05, 22, 5), [0, -t0 * Lb, 0], [0, 0, 0], 1, [0.32, 0.32, 0.34], MAT.METAL);
    }
    g.put(lathe([[0.1, 0], [0, 0.35]], 10), [0, -Lb, 0], [Math.PI, 0, 0], 1, [0.3, 0.3, 0.32], MAT.METAL);
    // aresta em espiral
    for (let k = 0; k < 30; k++) { const t = k / 30, a = t * Math.PI * 8, r = 1.05 * (1 - t * 0.92) + 0.02; g.put(box(0.07, 0.12, 0.25), [Math.sin(a) * r, -t * Lb, Math.cos(a) * r], [0.5, a, 0], 1, [0.68, 0.68, 0.7], MAT.METAL); }
    const n = no(R, 'broca_m', g, { rough: 0.35, metal: 0.75 }); rig.broca.add(n); rig.malhas.push(n.mesh);
    rig.brocaGeo = g;
  }
  {
    // punho de pedra cinza (mão esquerda)
    const gm = new Geo();
    gm.put(rbox(1.25, 1.1, 1.2, 0.3), [0, -0.55, 0.1], [0, 0, 0], 1, (x, y, z) => jit(E.pedra, x * 1.5, y * 1.5, z * 1.5, 0.15), MAT.ROCHA);
    for (let k = 0; k < 4; k++) gm.put(rbox(0.3, 0.55, 0.45, 0.1), [-0.45 + k * 0.3, -1.05, 0.55], [0.4, 0, 0], 1, (x, y, z) => jit([0.36, 0.36, 0.37], x * 2, y * 2, z * 2, 0.12), MAT.ROCHA);
    gm.put(rbox(0.38, 0.6, 0.42, 0.1), [0.65, -0.6, 0.35], [0, 0, 0.4], 1, [0.38, 0.38, 0.39], MAT.ROCHA);
    add(rig.mao.E, 'punho_m', gm);
  }
  // ---------- pernas curtas e grossas, pés com garras claras
  { const g = new Geo(); bolha(g, [0, 0.15, -0.15], [1.45, 0.85, 1.2], pele(E.peleE), MAT.LISO, 0.05, 9); add(rig.quadril, 'quadril_m', g); }
  for (const [L, s] of [['E', 1], ['D', -1]]) {
    const g = new Geo(); bolha(g, [0, -0.35, 0.1], [0.78, 0.82, 0.8], pele(), MAT.LISO, 0.05, s + 13); add(rig.coxa[L], 'coxa_m' + L, g);
    const gc = new Geo(); seg(gc, [0, 0, 0], [0, -d.canela + 0.1, 0], 0.56, 0.5, pele(), MAT.LISO, 12); add(rig.joelho[L], 'canela_m' + L, gc);
    const gp = new Geo();
    bolha(gp, [0, -0.1, 0.25], [0.7, 0.32, 0.8], pele(E.peleE), MAT.LISO, 0.05, s + 17);
    for (let k = 0; k < 4; k++) gp.put(lathe([[0.13, 0], [0.07, 0.17], [0, 0.34]], 7), [-0.36 + k * 0.24, -0.25, 0.92], [1.6, 0, 0], [1, 1, 0.75], E.marfim, MAT.LISO);
    add(rig.pe[L], 'pe_m' + L, gp);
  }
  rig.alturaCentro = 2.9;
  return rig;
}

// ====================================================================================== guardião animado
const POSE_BASE = { facil: { sE: [0, 0, 0.14], sD: [0, 0, 0.14], cE: -0.25, cD: -0.25 }, medio: { sE: [0.05, 0, 0.2], sD: [0.05, 0, 0.2], cE: -0.35, cD: -0.35, lean: 0.06 }, dificil: { sE: [-0.35, 0, 0.22], sD: [-0.55, 0, 0.2], cE: -0.5, cD: -0.75, lean: 0.38, hp: -0.25, agacha: -0.18, jE: 0.35, jD: 0.35, pE: [-0.25, 0.05], pD: [-0.25, 0.05] } };
export class Guardiao {
  constructor(R, nivel) {
    this.nivel = nivel;
    this.rig = nivel === 'facil' ? construirColosso(R) : nivel === 'medio' ? construirFornalha(R) : construirEscavador(R);
    this.root = this.rig.root;
    this.ph = 0; this.pose = { ...POSE_BASE[nivel] }; this.flash = 0; this.giroBroca = 0;
    this.ult = null;
  }
  // st: { pos:[x,y,z], yaw, est, atk, tAtk (s desde o começo do ataque), prep, exec (s), correndo, oculto, fase, tFase (s), extra, lancas:[s] }
  update(dt, t, st) {
    const rig = this.rig, n = this.nivel;
    // passo: avança com o deslocamento
    if (this.ult) { const dd = Math.hypot(st.pos[0] - this.ult[0], st.pos[2] - this.ult[2]); this.ph += dd * (n === 'dificil' ? 1.15 : 0.95); }
    this.ult = st.pos.slice();
    let alvo = { ...POSE_BASE[n] };
    const anda = st.est === 'anda' || (st.atk === 'investida' && st.tAtk > st.prep) || (st.atk === 'pedra' && st.tAtk < st.prep - 0.9);
    if (anda) alvo = andar(this.ph, st.correndo || st.atk === 'investida' ? 1.35 : 1, alvo);
    else alvo = { ...alvo, y: Math.sin(t * 1.6) * 0.04, lean: (alvo.lean || 0) + Math.sin(t * 1.6) * 0.02 };
    if (st.correndo && anda) alvo.lean = (alvo.lean || 0) + 0.18;
    if (st.est === 'intro') alvo = this.poseIntro(alvo, st.tFase, t);
    if (st.atk && (st.est === 'atk')) alvo = this.poseAtaque(alvo, st, t);
    if (st.fase === 'vitoria') alvo = this.poseQueda(alvo, st.tFase);
    // suaviza (golpes rápidos ficam rápidos)
    const k = 1 - Math.exp(-dt * (st.atk ? 14 : 8));
    this.pose = misturar(this.pose, alvo, k);
    rig.aplicar(this.pose);
    // brilhos: núcleo pulsa, clarão quando leva tiro
    this.flash = Math.max(0, this.flash - dt * 3.5);
    const pul = 0.75 + 0.25 * Math.sin(t * 4) + this.flash * 1.5;
    if (rig.nucleo) rig.nucleo.mesh.mat.glow = (n === 'medio' ? 2.6 : 2.4) * pul * (st.atk === 'chamas' && st.tAtk > st.prep * 0.4 ? 1.8 : 1);
    if (rig.olhos) rig.olhos.mesh.mat.glow = 2.6 + Math.sin(t * 7) * 0.4;
    if (rig.lavas) for (const L of rig.lavas) L.mesh.mat.glow = 1.6 + 0.6 * Math.sin(t * 2.3 + L.pos[1]) + this.flash;
    for (const m of rig.malhas) m.mat.emissive = this.flash > 0.02 ? [this.flash * 0.9, this.flash * 0.35, this.flash * 0.15] : [0, 0, 0];
    // o Escavador: broca gira sempre (mais rápido nos ataques)
    if (rig.broca) { this.giroBroca += dt * (st.atk === 'broca' || st.atk === 'cavar' ? 22 : 5); rig.broca.rot(0, this.giroBroca, 0); rig.broca.visible = !st.brocaSolta; }
    if (rig.queixo) rig.queixo.rot(this.abreBoca || 0.08, 0, 0);
    // posição no mundo
    // giro: o corpo roda rápido durante a execução e desacelera no fim
    let giro = 0;
    if (st.atk === 'giro' && st.est === 'atk' && st.tAtk > st.prep) { const e = st.tAtk - st.prep, L = st.exec; giro = e < L ? (e * 9 - Math.max(0, e - L + 0.6) ** 2 * 7.5) : 0; }
    this.root.at(st.pos[0], st.pos[1], st.pos[2]).rot(0, st.yaw + giro, 0);
    this.root.visible = !st.escondido;
  }
  poseIntro(P, tf, t) {
    // rugido: braços abertos, cabeça para cima, tremendo
    const k = ease(tf / 0.8) * (1 - ease((tf - 2.6) / 0.5));
    this.abreBoca = 0.08 + k * 0.55;
    return misturar(P, { ...P, sE: [-0.4, 0, 1.1], sD: [-0.4, 0, 1.1], cE: -0.9, cD: -0.9, lean: -0.25, hp: -0.5, y: Math.sin(t * 40) * 0.03 * k, agacha: -0.15 }, k);
  }
  poseQueda(P, tf) {
    // cai de joelhos e depois de cara no chão
    const k1 = ease(tf / 0.9), k2 = ease((tf - 0.8) / 1.2);
    const ajoelhado = { ...P, agacha: -1.0, pE: [-1.2, 0.1], pD: [-1.2, 0.1], jE: 2.0, jD: 2.0, lean: 0.4, sE: [-0.3, 0, 0.3], sD: [-0.3, 0, 0.3], cE: -0.4, cD: -0.4, hp: 0.4 };
    const deitado = { ...ajoelhado, tomb: 1.35, y: -0.5, z: 0, lean: 0.2, sE: [-2.6, 0, 0.5], sD: [-2.6, 0, 0.5] };
    return misturar(misturar(P, ajoelhado, k1), deitado, k2);
  }
  poseAtaque(P, st, t) {
    const a = st.atk, x = st.tAtk, pr = st.prep, ex = st.exec, n = this.nivel, rig = this.rig;
    const e = x - pr; // tempo desde o fim do preparo
    this.abreBoca = 0.08;
    if (rig.pedraMao) rig.pedraMao.visible = false;
    if (rig.grade) rig.grade.rot(0, 0, 0);
    switch (a) {
      // --------------------------------------------------------------- Colosso
      case 'pedra': {
        // chega na parede, enfia a mão, arranca a pedra, gira e arremessa
        const tg = pr - 0.9; // começa a pegar
        if (x < tg) return P;
        if (x < pr) { // agarra
          const k = ease((x - tg) / 0.45), k2 = ease((x - tg - 0.5) / 0.4);
          rig.pedraMao.visible = x > tg + 0.45;
          return { ...P, sD: [lerp(-1.75, -0.6, k2), 0, 0.25], cD: lerp(-0.2, -1.4, k2) * k, lean: 0.25 * k - 0.1 * k2, twist: -0.25 * k, y: Math.sin(t * 30) * 0.03 * (k - k2) };
        }
        const L = 0.45; // solta a pedra em lanca (t0 + 0.45)
        rig.pedraMao.visible = e < L;
        if (e < L) { const k = ease(e / L); return { ...P, sD: [lerp(-0.6, 0.9, k), 0, 0.35], cD: lerp(-1.4, -1.9, k), twist: lerp(-0.25, 0.55, k), lean: -0.15 * k, sE: [-0.8 * k, 0, 0.4] }; }
        const k = ease((e - L) / 0.35);
        return { ...P, sD: [lerp(0.9, -1.9, k), 0, 0.2], cD: lerp(-1.9, -0.1, k), twist: lerp(0.55, -0.45, k), lean: lerp(-0.15, 0.35, k), sE: [0.4, 0, 0.35], pD: [0.3 * k, 0], pE: [-0.35 * k, 0], jE: 0.3 * k };
      }
      case 'onda': {
        if (x < pr) { const k = ease(x / pr); return { ...P, sE: [-2.9 * k, 0, 0.25], sD: [-2.9 * k, 0, 0.25], cE: -1.1 * k, cD: -1.1 * k, lean: -0.3 * k, hp: -0.3 * k, agacha: 0.1 * k }; }
        const k = ease(e / 0.25);
        return { ...P, sE: [lerp(-2.9, -1.0, k), 0, 0.2], sD: [lerp(-2.9, -1.0, k), 0, 0.2], cE: lerp(-1.1, -0.2, k), cD: lerp(-1.1, -0.2, k), lean: lerp(-0.3, 0.75, k), agacha: -0.85 * k, jE: 0.9 * k, jD: 0.9 * k, pE: [-0.5 * k, 0.15], pD: [-0.5 * k, 0.15], hp: 0.3 * k };
      }
      case 'soco': {
        if (x < pr) { const k = ease(x / pr); return { ...P, sD: [0.9 * k, 0, 0.3], cD: -2.0 * k, twist: 0.55 * k, lean: -0.1 * k, sE: [-0.5 * k, 0, 0.25], cE: -1.2 * k, agacha: -0.2 * k, jE: 0.3 * k, jD: 0.3 * k }; }
        const k = ease(e / 0.18);
        return { ...P, sD: [lerp(0.9, -1.75, k), 0, 0.1], cD: lerp(-2.0, -0.05, k), twist: lerp(0.55, -0.5, k), lean: lerp(-0.1, 0.4, k), sE: [0.4, 0, 0.3], pD: [-0.5 * k, 0], jD: 0.5 * k, pE: [0.3 * k, 0] };
      }
      case 'investida': {
        if (x < pr) { const k = ease(x / pr); return { ...P, agacha: -0.55 * k, lean: 0.55 * k, sE: [0.8 * k, 0, 0.35], sD: [0.8 * k, 0, 0.35], jE: 0.8 * k, jD: 0.8 * k, pE: [-0.4 * k, 0], pD: [-0.4 * k, 0], hp: -0.4 * k }; }
        return { ...P, lean: (P.lean || 0) + 0.5, sE: [(P.sE?.[0] || 0) * 1.4 - 0.2, 0, 0.6], sD: [(P.sD?.[0] || 0) * 1.4 - 0.2, 0, 0.6], hp: -0.35 };
      }
      // --------------------------------------------------------------- Guardião da Fornalha
      case 'lava': {
        // abre a grade, enfia a mão na fornalha e tira pedras de lava; joga uma, duas, três
        if (x < pr) {
          const k = ease(x / (pr * 0.5)), k2 = ease((x - pr * 0.5) / (pr * 0.4));
          rig.grade.rot(-1.7 * ease(x / 0.5), 0, 0);
          rig.pedraMao.visible = x > pr * 0.62;
          return { ...P, sD: [lerp(-0.9, 0.6, k2) * k, -0.6 * k * (1 - k2), 0.1], cD: lerp(-2.1, -1.8, k2) * k, twist: lerp(0.35, 0.45, k2) * k, lean: 0.25 * k - 0.2 * k2 };
        }
        rig.grade.rot(-1.7, 0, 0);
        const ciclo = 0.38, i = Math.floor(e / ciclo), f = (e - i * ciclo) / ciclo;
        if (i > 2) return P;
        rig.pedraMao.visible = f < 0.45;
        const k = ease(f / 0.45), k2 = ease((f - 0.45) / 0.3);
        return { ...P, sD: [lerp(0.6, 1.0, k) - 2.6 * k2, 0, 0.25], cD: lerp(-1.8, -2.0, k) + 1.8 * k2, twist: lerp(0.45, 0.6, k) - 1.0 * k2, lean: -0.15 + 0.4 * k2, sE: [0.3, 0, 0.4] };
      }
      case 'chamas': {
        rig.grade.rot(-1.7 * ease(x / 0.4), 0, 0);
        if (x < pr) { const k = ease(x / pr); return { ...P, lean: -0.35 * k, hp: -0.4 * k, sE: [0.5 * k, 0, 0.9 * k], sD: [0.5 * k, 0, 0.9 * k], cE: -0.6, cD: -0.6, agacha: -0.1 * k }; }
        const sw = Math.sin(e * 2.4) * 0.9;
        return { ...P, lean: 0.25, hp: 0.1, twist: sw * 0.55, qy: sw * 0.3, sE: [0.3, 0, 1.0], sD: [0.3, 0, 1.0], cE: -0.7, cD: -0.7, agacha: -0.2 };
      }
      case 'rachadura': {
        if (x < pr) { const k = ease(x / pr); return { ...P, pD: [-1.35 * k, 0.15], jD: 1.4 * k, sE: [-2.2 * k, 0, 0.5], sD: [-2.2 * k, 0, 0.5], cE: -1.0 * k, cD: -1.0 * k, lean: -0.25 * k, qr: 0.12 * k, y: 0.15 * k }; }
        const k = ease(e / 0.45);
        return { ...P, pD: [lerp(-1.35, -0.2, k), 0.15], jD: lerp(1.4, 0.4, k), sE: [lerp(-2.2, -0.6, k), 0, 0.45], sD: [lerp(-2.2, -0.6, k), 0, 0.45], cE: -0.4, cD: -0.4, lean: lerp(-0.25, 0.55, k), agacha: -0.6 * k, jE: 0.7 * k, qr: 0 };
      }
      case 'brasas': {
        const k = ease(x / Math.min(pr, 0.8));
        rig.grade.rot(-1.7 * k, 0, 0);
        const bate = x > pr ? Math.max(0, Math.sin((x - pr) * 9)) : 0;
        return { ...P, sE: [-2.7 * k + bate * 1.2, 0, 0.6], sD: [-2.7 * k + bate * 1.2, 0, 0.6], cE: -0.5, cD: -0.5, lean: -0.35 * k + bate * 0.2, hp: -0.55 * k, y: Math.sin(t * 25) * 0.02 };
      }
      // --------------------------------------------------------------- Escavador Cego
      case 'cavar': {
        // cava com a broca para baixo e afunda (sem deixar buraco); sai de baixo do alvo com um golpe para cima
        if (x < pr) { const k = ease(x / pr); this.abreBoca = 0.3 * k; return { ...P, sD: [-1.5 * k, 0, 0.1], cD: -0.2, lean: 0.75 * k, agacha: -0.4 * k, sE: [-1.2 * k, 0, 0.3], cE: -0.8 * k, jE: 0.7, jD: 0.7, y: Math.sin(t * 35) * 0.04 * k }; }
        const sobe = 3.0; // s depois de começar a afundar (igual ao servidor)
        if (e < sobe) { const k = ease(e / 0.6); return { ...P, y: -6.5 * k, sD: [-1.5, 0, 0.1], lean: 0.8, agacha: -0.4 }; }
        const k = ease((e - sobe) / 0.35), k2 = ease((e - sobe - 0.35) / 0.6);
        this.abreBoca = 0.6 * (1 - k2);
        return { ...P, y: lerp(-6.5, 0.5, k) - 0.5 * k2, sE: [-2.9 * (1 - k2), 0, 0.5], sD: [-2.9 * (1 - k2), 0, 0.4], cE: -0.3, cD: -0.2, lean: lerp(0.8, -0.45, k) * (1 - k2), hp: -0.6 * (1 - k2) };
      }
      case 'broca': {
        if (x < pr) { const k = ease(x / pr); return { ...P, sD: [0.9 * k, 0, 0.25], cD: -1.6 * k, twist: 0.6 * k, lean: 0.1, hp: -0.2 * k }; }
        // braço esticado enquanto a broca voa (a broca solta é desenhada pelo jogo)
        const k = ease(e / 0.18), volta = st.brocaVolta || 0;
        return { ...P, sD: [lerp(0.9, -1.55, k), 0, 0.1], cD: lerp(-1.6, -0.05, k), twist: lerp(0.6, -0.35, k), lean: 0.35 - volta * 0.2, pD: [-0.4 * k, 0], jD: 0.5 * k };
      }
      case 'garras': {
        this.abreBoca = 0.45;
        if (x < pr) { const k = ease(x / pr); return { ...P, sE: [-2.0 * k, 0, 0.9 * k], cE: -1.2 * k, twist: -0.55 * k, lean: 0.2 }; }
        const k = ease(e / 0.2);
        return { ...P, sE: [lerp(-2.0, -0.6, k), 0, lerp(0.9, -0.6, k)], cE: lerp(-1.2, -0.3, k), twist: lerp(-0.55, 0.7, k), lean: 0.45, pE: [-0.3 * k, 0] };
      }
      case 'giro': {
        // abre os braços bem abertos (preparo) e gira o corpo inteiro (o giro do corpo é feito no update)
        const k = ease(x / Math.min(pr, 0.8));
        this.abreBoca = 0.3 + 0.4 * k;
        return { ...P, sE: [-0.15 * k, 0, 1.45 * k], sD: [-0.15 * k, 0, 1.45 * k], cE: -0.15 * k, cD: -0.15 * k, lean: -0.1 * k, hp: -0.3 * k, agacha: 0.1 * k, y: x < pr ? Math.sin(t * 34) * 0.03 * k : 0 };
      }
      case 'tremor': {
        if (x < pr) { const k = ease(x / pr); this.abreBoca = 0.7 * k; return { ...P, lean: lerp(P.lean || 0, -0.35, k), agacha: 0.15 * k, sE: [-2.7 * k, 0, 0.7], sD: [-2.7 * k, 0, 0.6], cE: -0.6, cD: -0.3, hp: -0.7 * k, y: Math.sin(t * 30) * 0.04 * k, jE: 0.1, jD: 0.1 }; }
        const k = ease(e / 0.15);
        this.abreBoca = 0.5;
        return { ...P, lean: lerp(-0.35, 0.9, k), agacha: -0.55 * k, sE: [lerp(-2.7, -1.0, k), 0, 0.5], sD: [lerp(-2.7, -1.2, k), 0, 0.4], cE: -0.2, cD: -0.1, hp: 0.2, jE: 0.8 * k, jD: 0.8 * k };
      }
    }
    return P;
  }
  // ponto da mão no mundo (para pedras, lava e a corrente da broca)
  pontoMao(lado = 'D') {
    const n = this.rig.mao[lado]; this.root.updateWorld?.();
    const w = n.world; return w ? [w[12], w[13], w[14]] : this.root.pos.slice();
  }
  centro() { const n = this.rig.nucleo || this.rig.tronco; const w = n.world; return w ? [w[12], w[13], w[14]] : [this.root.pos[0], this.root.pos[1] + this.rig.alturaCentro, this.root.pos[2]]; }
  pontoFumaca() { const f = this.rig.fumaca; if (!f) return null; const w = this.rig.tronco.world; if (!w) return null; return [w[0] * f[0] + w[4] * f[1] + w[8] * f[2] + w[12], w[1] * f[0] + w[5] * f[1] + w[9] * f[2] + w[13], w[2] * f[0] + w[6] * f[1] + w[10] * f[2] + w[14]]; }
}
// broca solta (arremessada) — mesma malha da broca do braço
export function brocaSolta(R, guardiao) { const n = new Node('broca_solta'); n.mesh = R.createMesh(guardiao.rig.brocaGeo, { rough: 0.35, metal: 0.75 }); return n; }
