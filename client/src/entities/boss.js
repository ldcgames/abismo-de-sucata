// REI DA SUCATA: o boss da caverna. Dormindo, as peças são as sucatas do salão (submarino, carros, carro de som,
// paredões de som, aquário com 3 tubarões, píer quebrado, mina naval, pneus, peixes). Quando alguém pega a estátua
// de ouro, cada peça voa para o seu lugar no corpo, do pé à cabeça (tipo Megazord):
//   pernas = 2 carros de pé · quadril = pedaço do píer · peito = aquário com os tubarões · núcleo = mina naval (ponto fraco)
//   braços = caminhonete e carro de som · ombros = paredões de som (ondas sonoras) · cabeça = submarino · peixes no topo
// Posição, vida e ataques vêm do servidor (shared/caverna.js); aqui é só o visual e as animações.
import { Node } from '../engine/renderer.js';
import { Geo, MAT, sphere, cylinder, box, rbox, torus, lathe, icosphere } from '../engine/geometry.js';
import { m4, quat } from '../engine/math.js';
import { CAV, cavXZ, cavYaw, noise3 } from '../../shared/world.js';
import { CAV_SUCATAS, BOSS } from '../../shared/caverna.js';
import { modeloVeiculo } from './veiculos.js';
import { buildSubModel } from './submarine.js';
import { fishNode } from './station.js';

const FY = CAV.FY;
const cl = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (t) => t * t * (3 - 2 * t);
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const FERR = [0.45, 0.24, 0.11];

// matriz 4×4 (coluna) → quaternion
function quatDeMat(m) {
  const t = m[0] + m[5] + m[10];
  let x, y, z, w;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = 0.25 * s; x = (m[6] - m[9]) / s; y = (m[8] - m[2]) / s; z = (m[1] - m[4]) / s; }
  else if (m[0] > m[5] && m[0] > m[10]) { const s = Math.sqrt(1 + m[0] - m[5] - m[10]) * 2; w = (m[6] - m[9]) / s; x = 0.25 * s; y = (m[4] + m[1]) / s; z = (m[8] + m[2]) / s; }
  else if (m[5] > m[10]) { const s = Math.sqrt(1 + m[5] - m[0] - m[10]) * 2; w = (m[8] - m[2]) / s; x = (m[4] + m[1]) / s; y = 0.25 * s; z = (m[9] + m[6]) / s; }
  else { const s = Math.sqrt(1 + m[10] - m[0] - m[5]) * 2; w = (m[1] - m[4]) / s; x = (m[8] + m[2]) / s; y = (m[9] + m[6]) / s; z = 0.25 * s; }
  const l = Math.hypot(x, y, z, w); return [x / l, y / l, z / l, w / l];
}
function slerp(a, b, t) {
  let [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  let c = ax * bx + ay * by + az * bz + aw * bw;
  if (c < 0) { c = -c; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  if (c > 0.9995) { const r = [ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, aw + (bw - aw) * t]; const l = Math.hypot(...r); return r.map((k) => k / l); }
  const th = Math.acos(c), s = Math.sin(th), k0 = Math.sin((1 - t) * th) / s, k1 = Math.sin(t * th) / s;
  return [ax * k0 + bx * k1, ay * k0 + by * k1, az * k0 + bz * k1, aw * k0 + bw * k1];
}
const qE = (p, y, r = 0) => quat.fromEuler([0, 0, 0, 1], p, y, r);
const qMul = (a, b) => quat.mul([0, 0, 0, 1], a, b);
// pose do mundo a partir de (u, v) da caverna, altura e yaw local
function poseUV(u, v, y, yawLocal, extra = [0, 0, 0]) { const [x, z] = cavXZ(u, v); return { pos: [x, y, z], quat: qMul(qE(0, cavYaw(yawLocal), 0), qE(...extra)) }; }

// ------------------------------------------------------------------ modelos próprios (aquário, mina naval, paredão, píer, pneu)
function aquario(R) {
  const root = new Node('aquario');
  const W = 3.3, H = 3.3, D = 2.3;
  const f = new Geo();
  const met = (x, y, z) => mixc([0.32, 0.34, 0.36], FERR, cl(0.35 + noise3(x * 3, y * 3, z * 3), 0, 1));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.put(box(0.14, H, 0.14), [sx * W / 2, 0, sz * D / 2], [0, 0, 0], 1, met, MAT.METAL);
  for (const sy of [-1, 1]) { for (const sz of [-1, 1]) f.put(box(W, 0.14, 0.14), [0, sy * H / 2, sz * D / 2], [0, 0, 0], 1, met, MAT.METAL); for (const sx of [-1, 1]) f.put(box(0.14, 0.14, D), [sx * W / 2, sy * H / 2, 0], [0, 0, 0], 1, met, MAT.METAL); }
  f.put(box(W - 0.1, 0.35, D - 0.1), [0, -H / 2 + 0.25, 0], [0, 0, 0], 1, (x, y, z) => mixc([0.75, 0.68, 0.5], [0.4, 0.35, 0.28], 0.5 + noise3(x * 6, y * 6, z * 6) * 0.5), MAT.AREIA); // cascalho
  for (let k = 0; k < 5; k++) f.put(icosphere(0.22 + (k % 3) * 0.1, 1), [-1.1 + k * 0.55, -H / 2 + 0.45, Math.sin(k * 2.1) * 0.5], [k, k * 2, 0], 1, [0.4, 0.38, 0.33], MAT.ROCHA);
  const fr = new Node('aq_moldura'); fr.mesh = R.createMesh(f, { rough: 0.5, metal: 0.6, rust: 1 }); root.add(fr);
  const ag = new Geo(); ag.put(box(W - 0.14, H - 0.6, D - 0.14), [0, -0.12, 0], [0, 0, 0], 1, [0.2, 0.55, 0.62]);
  const agua = new Node('aq_agua'); agua.mesh = R.createMesh(ag, { color: [0.25, 0.6, 0.7], emissive: [0.05, 0.22, 0.28], glow: 0.8, opacity: 0.38, rough: 0.1, castShadow: false, doubleSide: true }); root.add(agua);
  const vg = new Geo(); vg.put(box(W, H, D), [0, 0, 0], [0, 0, 0], 1, [0.85, 0.95, 1]);
  const vidro = new Node('aq_vidro'); vidro.mesh = R.createMesh(vg, { color: [0.85, 0.95, 1], opacity: 0.16, rough: 0.05, metal: 0.2, castShadow: false, doubleSide: true }); root.add(vidro);
  const tubs = [];
  for (let k = 0; k < 3; k++) { const t = fishNode(R, 'tubarao', 110); root.add(t); tubs.push({ n: t, fase: k * 2.1, r: 0.55 + k * 0.18, y: -0.6 + k * 0.55 }); }
  return { root, tubs, agua };
}
function minaNaval(R) {
  const root = new Node('mina');
  const g = new Geo();
  g.put(sphere(0.72, 22, 16), [0, 0, 0], [0, 0, 0], 1, (x, y, z) => mixc([0.16, 0.17, 0.18], FERR, cl(0.4 + noise3(x * 4, y * 4, z * 4) * 1.2, 0, 1)), MAT.METAL);
  const pinos = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7], [0.7, -0.7, 0], [0, -0.7, 0.7]];
  for (const [a, b, c] of pinos) { const l = Math.hypot(a, b, c); const d = [a / l, b / l, c / l]; g.put(cylinder(0.06, 0.09, 0.32, 8), [d[0] * 0.82, d[1] * 0.82, d[2] * 0.82], [Math.acos(d[1]) * (d[2] >= 0 ? 1 : -1) * 0 + Math.atan2(Math.hypot(d[0], d[2]), d[1]), Math.atan2(d[0], d[2]), 0], 1, [0.22, 0.2, 0.18], MAT.METAL); }
  const casca = new Node('mina_casca'); casca.mesh = R.createMesh(g, { rough: 0.6, metal: 0.7, rust: 1 }); root.add(casca);
  // brilho do núcleo (rachaduras) — pisca quando leva tiro
  // brilho do núcleo: um halo laranja em volta (pisca quando leva tiro)
  const bg = new Geo(); bg.put(sphere(0.86, 20, 14), [0, 0, 0], [0, 0, 0], 1, [1, 1, 1]);
  const brilho = new Node('mina_brilho'); brilho.mesh = R.createMesh(bg, { color: [1, 0.45, 0.08], emissive: [1, 0.4, 0.06], glow: 0.0, opacity: 0.28, castShadow: false, doubleSide: true }); root.add(brilho);
  return { root, brilho };
}
function paredao(R) {
  // caixa de som de carro de som: 2 graves, 2 cornetas, grade de metal
  const root = new Node('paredao');
  const g = new Geo();
  g.put(rbox(1.5, 2.0, 1.15, 0.05), [0, 0, 0], [0, 0, 0], 1, (x, y, z) => [0.2, 0.19, 0.2].map((c) => c * (0.8 + 0.3 * noise3(x * 5, y * 5, z * 5))), MAT.PINTADO);
  for (const y of [-0.98, 0.98]) g.put(box(1.54, 0.06, 1.19), [0, y, 0], [0, 0, 0], 1, [0.55, 0.55, 0.57], MAT.METAL); // cantoneiras
  for (const y of [-0.5, 0.42]) {
    g.put(cylinder(0.52, 0.52, 0.06, 28), [0, y, 0.58], [Math.PI / 2, 0, 0], 1, [0.25, 0.25, 0.27], MAT.METAL);
    g.put(lathe([[0.48, 0], [0.32, -0.12], [0.1, -0.22], [0.0, -0.2]], 24), [0, y, 0.62], [-Math.PI / 2, 0, 0], 1, [0.12, 0.12, 0.13]);
    g.put(sphere(0.12, 12, 8), [0, y, 0.48], [0, 0, 0], [1, 1, 0.5], [0.3, 0.3, 0.32], MAT.METAL);
  }
  for (const x of [-0.42, 0.42]) g.put(lathe([[0.02, 0], [0.18, 0.28], [0.22, 0.3]], 16), [x, 0.92, 0.45], [Math.PI / 2, 0, 0], 1, [0.75, 0.75, 0.78], MAT.METAL);
  g.put(rbox(1.42, 0.1, 0.06, 0.02), [0, 0.03, 0.6], [0, 0, 0], 1, [0.9, 0.7, 0.1], MAT.PINTADO);
  const caixa = new Node('pa_caixa'); caixa.mesh = R.createMesh(g, { rough: 0.6 }); root.add(caixa);
  // luz dos alto-falantes (pulsa na onda sonora)
  const lg = new Geo(); for (const y of [-0.5, 0.42]) lg.put(torus(0.5, 0.035, 28, 4), [0, y, 0.62], [Math.PI / 2, 0, 0], 1, [1, 1, 1]);
  const anel = new Node('pa_anel'); anel.mesh = R.createMesh(lg, { color: [0.2, 0.9, 1], emissive: [0.2, 0.9, 1], glow: 0.4, castShadow: false }); root.add(anel);
  return { root, anel };
}
function pier(R) {
  // pedaço de píer quebrado: tábuas sobre vigas, estacas penduradas e uma corda
  const root = new Node('pier');
  const g = new Geo();
  const mad = (x, y, z) => [0.42, 0.31, 0.2].map((c) => c * (0.75 + 0.3 * noise3(x * 2, y * 7, z * 2)));
  for (let k = 0; k < 7; k++) g.put(rbox(0.36, 0.1, 3.0 - (k % 3) * 0.35, 0.02), [-1.1 + k * 0.37, 0.25, (k % 2) * 0.15], [0, 0.04 * Math.sin(k * 3), 0.05 * Math.sin(k)], 1, mad, MAT.MADEIRA);
  for (const z of [-1, 0.9]) g.put(box(2.8, 0.22, 0.22), [0, 0.08, z], [0, 0, 0], 1, mad, MAT.MADEIRA);
  for (const x of [-1.15, 1.15]) g.put(cylinder(0.17, 0.15, 2.0, 10), [x, -0.8, 0.9], [0.15 * x, 0, 0], 1, mad, MAT.MADEIRA);
  g.put(torus(0.25, 0.04, 12, 5), [1.2, 0.5, -1.1], [0.3, 0, 0], 1, [0.7, 0.6, 0.4], MAT.TECIDO);
  const n = new Node('pier_m'); n.mesh = R.createMesh(g, { rough: 0.9 }); root.add(n);
  return { root };
}
function pneu(R) {
  const root = new Node('pneu'); const g = new Geo();
  g.put(torus(0.48, 0.2, 24, 10), [0, 0, 0], [0, 0, 0], 1, [0.08, 0.08, 0.08], MAT.BORRACHA);
  g.put(cylinder(0.3, 0.3, 0.12, 14), [0, 0, 0], [0, 0, 0], 1, [0.35, 0.3, 0.27], MAT.METAL);
  root.mesh = R.createMesh(g, { rough: 0.85 }); return { root };
}
function olho(R) { const n = new Node('olho'); const g = new Geo(); g.put(sphere(0.2, 12, 8), [0, 0, 0], [0, 0, 0], 1, [1, 1, 1]); n.mesh = R.createMesh(g, { color: [1, 0.08, 0.05], emissive: [1, 0.08, 0.04], glow: 0, castShadow: false }); return n; }

// carro de ferro-velho: pintura gasta e enferrujada, vidros encardidos
function sucatear(node) {
  const vai = (n) => { if (n.mesh) { if (n.name === 'carroceria') { n.mesh.mat.rust = 1; n.mesh.mat.rough = 0.78; n.mesh.mat.metal = 0.35; } if (n.name === 'vidros') { n.mesh.mat.opacity = 0.8; n.mesh.mat.color = [0.25, 0.27, 0.24]; } } for (const c of n.children || []) vai(c); };
  vai(node); return node;
}
// ------------------------------------------------------------------ o boss
export class Boss {
  constructor(R) {
    this.R = R;
    this.root = new Node('rei_da_sucata'); // as peças ficam no mundo; os "ossos" só calculam onde cada uma vai
    // ---- esqueleto (não desenha)
    const N = (nome, pai, x, y, z) => { const n = new Node(nome); n.at(x, y, z); pai.add(n); return n; };
    const osso = this.osso = {};
    osso.raiz = new Node('osso_raiz');
    osso.quadril = N('quadril', osso.raiz, 0, 4.6, 0);
    osso.pernaE = N('pernaE', osso.quadril, 1.75, -0.2, 0); osso.pernaD = N('pernaD', osso.quadril, -1.75, -0.2, 0);
    osso.tronco = N('tronco', osso.quadril, 0, 0.5, 0);
    osso.cabeca = N('cabeca', osso.tronco, 0, 5.2, 0.1);
    osso.ombroE = N('ombroE', osso.tronco, 3.05, 3.6, 0); osso.ombroD = N('ombroD', osso.tronco, -3.05, 3.6, 0);
    osso.bracoE = N('bracoE', osso.ombroE, 0.35, -0.6, 0.1); osso.bracoD = N('bracoD', osso.ombroD, -0.35, -0.6, 0.1);
    // ---- peças
    const parts = this.parts = [];
    const add = (id, node, bone, lpos, lrot, decor, t0, t1, extra = {}) => { this.root.add(node); const p = { id, node, bone, lpos, lq: qE(...lrot), decor, t0, t1, ...extra }; parts.push(p); return p; };
    const S = Object.fromEntries(CAV_SUCATAS.map((s) => [s.id, s]));
    const PI = Math.PI;
    // pernas: carros de pé (o nariz vira o pé)
    const c1 = modeloVeiculo(R, 'carro', [0.33, 0.1, 0.08]), c2 = modeloVeiculo(R, 'carro', [0.12, 0.17, 0.26]);
    add('carro1', sucatear(c1.node), osso.pernaE, [0, -2.15, -0.2], [PI / 2, 0, 0], poseUV(S.carro1.u, S.carro1.v, FY, 2.2, [0, 0, 0.08]), 0.2, 2.0);
    add('carro2', sucatear(c2.node), osso.pernaD, [0, -2.15, -0.2], [PI / 2, 0, 0], poseUV(S.carro2.u, S.carro2.v, FY + 0.05, -0.7, [0.05, 0, -0.1]), 0.6, 2.4);
    // pneus nas juntas (quadril e ombros)
    const pnD = [[72, -4.5, 0.2], [72.5, -3.4, 0.62], [71.4, -4.9, 1.04], [72.2, -4.2, 1.46]];
    const pnS = [[osso.quadril, [1.75, -0.15, 0], [0, PI / 2, PI / 2]], [osso.quadril, [-1.75, -0.15, 0], [0, PI / 2, PI / 2]], [osso.tronco, [2.45, 3.6, 0], [0, PI / 2, PI / 2]], [osso.tronco, [-2.45, 3.6, 0], [0, PI / 2, PI / 2]]];
    for (let k = 0; k < 4; k++) add('pneu' + k, pneu(R).root, pnS[k][0], pnS[k][1], pnS[k][2], poseUV(pnD[k][0], pnD[k][1], FY + pnD[k][2], k, [PI / 2, 0, 0]), 1.4 + k * 0.25, 2.6 + k * 0.25);
    // quadril: pedaço do píer
    add('pier', pier(R).root, osso.quadril, [0, 0.1, 0], [0, 0, 0], poseUV(S.pier.u, S.pier.v, FY + 0.95, 0.3, [0.1, 0, -0.18]), 2.2, 3.5);
    // peito: aquário com os tubarões (e a mina naval presa na frente: o ponto fraco)
    this.aq = aquario(R);
    add('aquario', this.aq.root, osso.tronco, [0, 2.0, 0], [0, 0, 0], poseUV(S.aquario.u, S.aquario.v, FY + 1.66, -1.2), 3.2, 4.8);
    this.mina = minaNaval(R);
    add('mina', this.mina.root, osso.tronco, [0, 2.0, 1.55], [0, 0, 0], poseUV(S.mina.u, S.mina.v, FY + 0.62, 0, [0.4, 0, 0.3]), 4.6, 5.6);
    // braços: caminhonete (esquerdo) e carro de som (direito), pendurados pelo capô... o punho é o para-choque
    const cam = modeloVeiculo(R, 'caminhonete', [0.36, 0.3, 0.12]), som = modeloVeiculo(R, 'som', [0.52, 0.5, 0.45]);
    add('caminhonete', sucatear(cam.node), osso.bracoE, [0, -2.55, 0], [-PI / 2, 0, 0], poseUV(S.caminhonete.u, S.caminhonete.v, FY, -2.6, [0, 0, 0.12]), 5.0, 6.5);
    add('som', sucatear(som.node), osso.bracoD, [0, -2.25, 0], [-PI / 2, 0, 0], poseUV(S.som.u, S.som.v, FY, 1.9), 5.6, 7.0);
    // ombros: os dois paredões de som (de onde sai a onda sonora)
    this.pa = [paredao(R), paredao(R)];
    for (const P of this.pa) P.root.sc(1.25);
    add('paredao1', this.pa[0].root, osso.tronco, [3.35, 4.05, 0.05], [0.12, -0.25, -0.12], poseUV(S.paredao1.u, S.paredao1.v, FY + 1.0, -2.2), 6.4, 7.6);
    add('paredao2', this.pa[1].root, osso.tronco, [-3.35, 4.05, 0.05], [0.12, 0.25, 0.12], poseUV(S.paredao2.u, S.paredao2.v, FY + 1.0, -1.4), 6.6, 7.8);
    // cabeça: o submarino (meio enterrado no salão)
    const sub = buildSubModel(R, { casco: 1, propulsor: 1, bateria: 1, farol: 1, sonar: 1, braco: 1, carga: 1, oxigenio: 1 }, 2);
    this.sub = sub;
    add('sub', sub.root, osso.cabeca, [0, 0.4, 0.2], [0, 0, 0], poseUV(S.sub.u, S.sub.v, FY + 0.55, 0.9, [-0.25, 0, 0.35]), 7.2, 8.5);
    // peixes no topo da cabeça
    const esp = ['pirarucu', 'tucunare', 'dourado', 'tambaqui', 'pintado'];
    this.peixes = [];
    for (let k = 0; k < 5; k++) {
      const n = fishNode(R, esp[k], [130, 60, 70, 75, 90][k]); const a = (k / 5) * PI * 2;
      const p = add('peixe' + k, n, osso.cabeca, [Math.cos(a) * 0.7, 1.75 + (k % 2) * 0.2, Math.sin(a) * 0.9], [-0.9 - (k % 2) * 0.3, a, 0], poseUV(94 + Math.cos(k * 1.3) * 3.5, 9 + Math.sin(k * 1.9) * 1.5, FY + 0.12, k * 1.4, [0, 0, PI / 2]), 8.0 + k * 0.12, 8.7 + k * 0.12);
      this.peixes.push(p);
    }
    // olhos vermelhos (acendem no fim)
    this.olhos = [olho(R), olho(R)];
    for (const [k, s] of [[0, 1], [1, -1]]) add('olho' + k, this.olhos[k], osso.cabeca, [s * 0.45, 0.62, 2.0], [0, 0, 0], null, 8.8, 9);
    // pedra na mão (ataque da pedrada) e peixes arremessados
    this.pedraMao = new Node('pedra_mao'); { const g = new Geo(); const ic = icosphere(1, 2); for (let k = 0; k < ic.p.length; k += 3) { const f = 1 + 0.25 * noise3(ic.p[k] * 2, ic.p[k + 1] * 2, ic.p[k + 2] * 2); ic.p[k] *= f; ic.p[k + 1] *= f; ic.p[k + 2] *= f; } ic.recomputeNormals(); g.put(ic, [0, 0, 0], [0, 0, 0], [1.1, 0.9, 1], [0.38, 0.34, 0.3], MAT.ROCHA); this.pedraMao.mesh = R.createMesh(g, { rough: 0.9 }); }
    this.pedraMao.visible = false; this.root.add(this.pedraMao);
    // estado de animação
    this.fase = 'dormindo'; this.tFase = 0; this.passo = 0; this.carga = 0; this.flash = 0; this.pose = null;
    this.ultimaPose = null; this.queda = null;
  }

  // posições dos "destroços" quando ele cai (espalhadas em volta de onde morreu)
  calcularQueda(u, v) {
    let s = 7;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    this.queda = {};
    for (const p of this.parts) {
      const a = rnd() * Math.PI * 2, r = 2 + rnd() * 7;
      const yb = p.id.startsWith('carro') || p.id === 'caminhonete' || p.id === 'som' ? 0 : p.id === 'aquario' ? 1.66 : p.id === 'sub' ? 0.6 : p.id.startsWith('paredao') ? 1.0 : 0.3;
      this.queda[p.id] = poseUV(u + Math.cos(a) * r, v + Math.sin(a) * r, FY + yb, rnd() * 6.28, p.id.startsWith('peixe') || p.id.startsWith('pneu') ? [Math.PI / 2, 0, 0] : [0, 0, (rnd() - 0.5) * 0.3]);
    }
  }

  // ------------------------------------------------------------ pose dos ossos
  posicionarOssos(L, dt, t) {
    const o = this.osso;
    const [x, z] = cavXZ(L.pos[0], L.pos[1]);
    o.raiz.at(x, FY + (L.alt || 0), z);
    o.raiz.rot(0, cavYaw(Math.atan2(L.pos[1] * 0, 1) * 0) + 0, 0);
    // yaw do servidor: frente = (cos yaw, sin yaw) em (u, v) → yaw do mundo
    const fu = Math.cos(L.yaw), fv = Math.sin(L.yaw);
    const [x1, z1] = cavXZ(L.pos[0] + fu, L.pos[1] + fv);
    o.raiz.rot(0, Math.atan2(x1 - x, z1 - z), 0);
    // passos
    const vel = L.estado === 'investindo' ? 3.2 : L.estado === 'correndo' ? 1.9 : L.estado === 'andando' ? 1.1 : 0;
    this.passo += dt * vel * 3.2;
    const sw = Math.sin(this.passo), amp = vel ? Math.min(0.55, 0.28 * vel) : 0;
    let quadY = 4.6 + Math.abs(Math.cos(this.passo)) * 0.16 * (vel ? 1 : 0), inclina = L.estado === 'investindo' ? 0.4 : vel > 1.5 ? 0.15 : 0.03;
    let bE = [amp * -sw * 0.8, 0, 0.12], bD = [amp * sw * 0.8, 0, -0.12], tronco = [inclina, Math.sin(this.passo) * 0.06 * (vel ? 1 : 0), 0], cab = [0, 0, 0];
    const A = L.ataque; this.pedraMao.visible = false;
    let pulso = 0;
    if (A) {
      const k = A.fase === 'carga' ? cl(A.ms / BOSS.cargaMs, 0, 1) : 1, ke = ease(k), ex = A.fase === 'exec' ? A.ms / 1000 : 0;
      const respira = Math.sin(t * 9) * 0.04 * (A.fase === 'carga' ? 1 : 0);
      switch (A.tipo) {
        case 'onda': quadY -= 0.6 * ke; bE = [-0.4 * ke, 0, 1.1 * ke]; bD = [-0.4 * ke, 0, -1.1 * ke]; pulso = A.fase === 'carga' ? ke : Math.max(0, 1 - ex); if (A.fase === 'exec') { bE[2] = 1.4; bD[2] = -1.4; } break;
        case 'peixes': bD = A.fase === 'carga' ? [-2.4 * ke, 0, -0.3] : [Math.min(1.3, -2.4 + ex * 9), 0, -0.2]; tronco[1] = -0.35 * ke; break;
        case 'pisao': quadY -= A.fase === 'carga' ? 1.3 * ke : 0; bE = [0.6 * ke, 0, 0.4]; bD = [0.6 * ke, 0, -0.4]; if (A.fase === 'exec') { bE = [-1.2, 0, 0.6]; bD = [-1.2, 0, -0.6]; } break;
        case 'soco': tronco[1] = A.fase === 'carga' ? 0.55 * ke : -0.6; bD = A.fase === 'carga' ? [-1.6 * ke, 0, -0.5 * ke] : [Math.min(1.5, -1.6 + ex * 12), 0, -0.2]; break;
        case 'pedra': tronco[0] = A.fase === 'carga' ? 0.45 * Math.sin(k * Math.PI) : 0; bD = A.fase === 'carga' ? [k < 0.5 ? 0.9 * k * 2 : -2.6 * (k - 0.5) * 2, 0, -0.2] : [Math.min(1.2, -2.6 + ex * 10), 0, -0.2]; this.pedraMao.visible = A.fase === 'carga' && k > 0.35; break;
        case 'investida': tronco[0] = 0.45 * ke; cab[0] = 0.3 * ke; bE = [0.5 * ke, 0, 0.3]; bD = [0.5 * ke, 0, -0.3]; break;
        case 'chuva': bE = [-2.7 * ke, 0, 0.25]; bD = [-2.7 * ke, 0, -0.25]; if (A.fase === 'exec') { const s2 = Math.min(1, ex * 6); bE = [-2.7 + 3.3 * s2, 0, 0.25]; bD = [-2.7 + 3.3 * s2, 0, -0.25]; quadY -= 0.5 * s2; } break;
      }
      tronco[0] += respira;
    }
    this.pulso = pulso;
    o.quadril.at(0, quadY, 0);
    o.pernaE.rot(amp * sw, 0, 0); o.pernaD.rot(-amp * sw, 0, 0);
    o.tronco.rot(...tronco); o.cabeca.rot(...cab);
    o.bracoE.rot(...bE); o.bracoD.rot(...bD);
    o.raiz.updateWorld(null);
  }
  posicaoPeca(p) {
    const m = m4.create(); m4.compose(m, p.lpos, p.lq, [1, 1, 1]);
    const w = m4.create(); m4.mul(w, p.bone.world, m);
    return { pos: [w[12], w[13], w[14]], quat: quatDeMat(w) };
  }
  pontoMao(lado = 'D') { const b = lado === 'D' ? this.osso.bracoD : this.osso.bracoE; const m = m4.create(); m4.compose(m, [0, -4.4, 0.3], [0, 0, 0, 1], [1, 1, 1]); const w = m4.create(); m4.mul(w, b.world, m); return [w[12], w[13], w[14]]; }
  centro() { const w = this.osso.tronco.world; return [w[12], w[13] + 2, w[14]]; }

  // ------------------------------------------------------------ por quadro
  // est: { derrotado, luta (snapshot interpolado) }
  update(dt, t, est) {
    const L = est.luta;
    let fase = L ? (L.fase === 'caido' ? 'caido' : L.fase) : est.derrotado ? 'derrotado' : this.fase === 'luta' || this.fase === 'montando' ? 'desmontando' : this.fase === 'desmontando' && this.tFase < 3 ? 'desmontando' : 'dormindo';
    if (fase !== this.fase) {
      if (fase === 'caido' || fase === 'derrotado') { const pu = L ? L.pos : [88, 0]; if (!this.queda) this.calcularQueda(pu[0], pu[1]); }
      if (fase === 'caido' || fase === 'desmontando') this.ultimaPose = this.parts.map((p) => ({ pos: p.node.pos.slice(), quat: p.node.quat.slice() }));
      this.fase = fase; this.tFase = 0;
    }
    this.tFase += dt;
    if (L) this.posicionarOssos(L, dt, t);
    const tm = L?.fase === 'montando' ? L.t / 1000 : 99;
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      let pos, q;
      if (fase === 'dormindo' || (fase === 'derrotado' && !this.queda)) { if (!p.decor) { p.node.visible = false; continue; } pos = p.decor.pos; q = p.decor.quat; p.node.visible = true; }
      else if (fase === 'derrotado') { const Q = this.queda[p.id]; if (!Q || p.id.startsWith('olho')) { p.node.visible = false; continue; } p.node.visible = true; pos = Q.pos; q = Q.quat; }
      else if (fase === 'montando' || fase === 'luta') {
        const alvo = this.posicaoPeca(p);
        if (!p.decor) { p.node.visible = tm >= p.t0; pos = alvo.pos; q = alvo.quat; }
        else {
          p.node.visible = true;
          const k = fase === 'luta' ? 1 : cl((tm - p.t0) / (p.t1 - p.t0), 0, 1);
          if (k <= 0) {
            // tremendo no lugar antes de voar
            const tr = tm > p.t0 - 1.2 ? (tm - (p.t0 - 1.2)) * 0.05 : 0;
            pos = [p.decor.pos[0] + Math.sin(t * 47 + i) * tr, p.decor.pos[1] + Math.abs(Math.sin(t * 31 + i)) * tr * 2, p.decor.pos[2] + Math.cos(t * 41 + i) * tr]; q = p.decor.quat;
          } else if (k >= 1) { pos = alvo.pos; q = alvo.quat; }
          else {
            const e = ease(k), sobe = Math.sin(k * Math.PI) * (3 + (i % 3));
            pos = [p.decor.pos[0] + (alvo.pos[0] - p.decor.pos[0]) * e, p.decor.pos[1] + (alvo.pos[1] - p.decor.pos[1]) * e + sobe, p.decor.pos[2] + (alvo.pos[2] - p.decor.pos[2]) * e];
            q = slerp(p.decor.quat, qMul(alvo.quat, qE(Math.sin(k * Math.PI) * 1.2, Math.sin(k * Math.PI) * 2.5, 0)), e);
          }
          // chegou: faísca (o jogo escuta)
          if (fase === 'montando' && k >= 1 && !p.chegou) { p.chegou = true; this.onChegou?.(p, alvo.pos); }
          if (k < 1) p.chegou = false;
        }
      } else if (fase === 'caido' || fase === 'desmontando') {
        const de = this.ultimaPose?.[i] || { pos: p.node.pos, quat: p.node.quat };
        const Q = fase === 'caido' ? this.queda[p.id] : p.decor;
        if (!Q) { p.node.visible = false; continue; }
        const dur = fase === 'caido' ? 1.4 + (i % 5) * 0.25 : 2.6, k = cl(this.tFase / dur, 0, 1);
        const e = fase === 'caido' ? k * k : ease(k);
        pos = [de.pos[0] + (Q.pos[0] - de.pos[0]) * e, de.pos[1] + (Q.pos[1] - de.pos[1]) * e + (fase === 'caido' ? Math.sin(k * Math.PI) * 1.5 : Math.sin(k * Math.PI) * 4), de.pos[2] + (Q.pos[2] - de.pos[2]) * e];
        q = slerp(de.quat, Q.quat, e);
        p.node.visible = true;
        if (fase === 'desmontando' && k >= 1) p.chegou = false;
      }
      p.node.pos[0] = pos[0]; p.node.pos[1] = pos[1]; p.node.pos[2] = pos[2];
      p.node.quat[0] = q[0]; p.node.quat[1] = q[1]; p.node.quat[2] = q[2]; p.node.quat[3] = q[3];
    }
    // detalhes vivos: tubarões nadando no aquário, peixes se debatendo, paredões pulsando, núcleo e olhos
    for (const tb of this.aq.tubs) { tb.fase += dt * 0.9; const a = tb.fase; tb.n.at(Math.cos(a) * tb.r * 1.15, tb.y, Math.sin(a) * tb.r * 0.75).rot(0, -a, 0); }
    const vivo = fase === 'luta' || fase === 'montando';
    for (const [k, p] of this.peixes.entries()) if (vivo && p.chegou) { const w = Math.sin(t * 7 + k * 1.3) * 0.25; const qq = qMul(p.node.quat, qE(0, w, 0)); p.node.quat.splice(0, 4, ...qq); }
    for (const P of this.pa) P.anel.mesh.mat.glow = 0.3 + (this.pulso || 0) * 4 * (0.6 + 0.4 * Math.sin(t * 30));
    this.flash = Math.max(0, this.flash - dt * 3);
    this.mina.brilho.mesh.mat.glow = vivo ? 0.9 + Math.sin(t * 5) * 0.35 + this.flash * 4 : fase === 'dormindo' ? 0.15 + Math.sin(t * 1.5) * 0.08 : 0;
    const olhoOn = fase === 'luta' ? 2.2 + (L?.ataque?.fase === 'carga' ? Math.sin(t * 20) * 1.5 + 1.5 : 0) : fase === 'montando' && tm > 8.8 ? 2.5 : 0;
    for (const o of this.olhos) o.mesh.mat.glow = olhoOn;
    if (this.pedraMao.visible) { const m = this.pontoMao('D'); this.pedraMao.at(m[0], m[1], m[2]); }
  }
}
