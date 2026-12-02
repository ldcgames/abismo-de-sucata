// Veículos da garagem: patinete, moto, moto esportiva, carro (sedã), carro de som (picape), caminhonete (cabine dupla),
// superesportivo e helicóptero. Modelos por código (frente em +z, chão em y = 0, x positivo = lado do motorista).
// Cada modelo devolve:
//   node (raiz), rodas [{n, piv, dianteira, r, raios}] para girar/esterçar, farol (nó que acende),
//   assentos [[x, y, z, pose, porta]], portas [{piv, eixo, abre, lado, fora:[x,z]}] (abrem para entrar/sair),
//   rotores [{n, eixo, vel}] (hélices do helicóptero).
import { Geo, sphere, cylinder, torus, rbox, box, lathe, tube, MAT } from '../engine/geometry.js';
import { Node } from '../engine/renderer.js';
import { VEICULOS } from '../../shared/data.js';
import { CARRO_META, CARRO_DADOS } from './carro_conceito_dados.js';

const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const PRETO = [0.035, 0.035, 0.04], BORRACHA = [0.055, 0.055, 0.06], CROMO = [0.8, 0.82, 0.85], PLASTICO = [0.09, 0.09, 0.1];
const FORRO = [0.16, 0.15, 0.15], BANCO = [0.12, 0.11, 0.11], GRAFITE = [0.22, 0.23, 0.25];

// casca por seções ao longo de z: anel = [z, meiaLargura, alturaCima, yCentro, n (quadrado), alturaBaixo]
function loftZ(aneis, seg = 28) {
  const g = new Geo(), N = aneis.length;
  for (let i = 0; i < N; i++) {
    const [z, a, bt, yc, n = 2, bb = bt] = aneis[i], e = 2 / n;
    for (let j = 0; j <= seg; j++) {
      const ang = (j / seg) * Math.PI * 2, c = Math.cos(ang), s = Math.sin(ang);
      g.p.push(spow(c, e) * a, yc + spow(s, e) * (s > 0 ? bt : bb), z); g.n.push(c, s, 0); g.u.push(j / seg, i / (N - 1), 0, 0); g.c.push(1, 1, 1, 1);
    }
  }
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; g.i.push(a, a + 1, b, a + 1, b + 1, b); }
  for (const [ri, fim] of [[0, false], [N - 1, true]]) {
    const [z, , , yc] = aneis[ri]; const ci = g.p.length / 3; g.p.push(0, yc, z); g.n.push(0, 0, fim ? 1 : -1); g.u.push(0.5, 0.5, 0, 0); g.c.push(1, 1, 1, 1);
    const base = ri * (seg + 1); for (let j = 0; j < seg; j++) { if (fim) g.i.push(ci, base + j, base + j + 1); else g.i.push(ci, base + j + 1, base + j); }
  }
  g.recomputeNormals();
  return g;
}
// interpola anéis (Catmull-Rom) para a carroceria não ficar facetada
function suave(aneis, sub = 3) {
  const out = [], P = (i) => aneis[Math.max(0, Math.min(aneis.length - 1, i))];
  for (let i = 0; i < aneis.length - 1; i++) for (let s = 0; s < sub; s++) {
    const t = s / sub, t2 = t * t, t3 = t2 * t, r = [];
    for (let k = 0; k < aneis[i].length; k++) {
      const p0 = P(i - 1)[k] ?? 0, p1 = P(i)[k] ?? 0, p2 = P(i + 1)[k] ?? 0, p3 = P(i + 2)[k] ?? 0;
      r.push(k === 4 ? p1 + (p2 - p1) * t : 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3));
    }
    out.push(r);
  }
  out.push(aneis[aneis.length - 1].slice());
  return out;
}

// roda: pneu com banda de cravos e flanco arredondado, aro de liga com raios em "Y", cubo com porcas e pinça de freio
function rodaGeo(r, w, aro = CROMO, raios = 5, pinca = null) {
  const g = new Geo();
  g.put(cylinder(r * 0.97, r * 0.97, w * 0.86, 36), [0, 0, 0], [0, 0, Math.PI / 2], 1, BORRACHA, MAT.BORRACHA);
  for (const s of [-1, 1]) g.put(torus(r - w * 0.14, w * 0.15, 36, 10), [s * w * 0.36, 0, 0], [0, 0, Math.PI / 2], 1, BORRACHA, MAT.BORRACHA);
  // cravos da banda em zigue-zague
  for (let k = 0; k < 30; k++) { const a = (k / 30) * Math.PI * 2, o = (k % 2 ? 0.16 : -0.16) * w; g.put(box(w * 0.34, 0.025, 0.06), [o, Math.cos(a) * (r + 0.004), Math.sin(a) * (r + 0.004)], [a, k % 2 ? 0.35 : -0.35, 0], 1, PRETO, MAT.BORRACHA); }
  const ra = r * 0.66;
  for (const s of [-1, 1]) {
    const x = s * w * 0.4;
    g.put(cylinder(ra, ra, 0.03, 30), [x, 0, 0], [0, 0, Math.PI / 2], 1, aro.map((c) => c * 0.35), MAT.METAL); // fundo escuro do aro
    g.put(torus(ra, 0.03, 30, 8), [x + s * 0.02, 0, 0], [0, 0, Math.PI / 2], 1, aro, MAT.METAL); // borda polida
    g.put(torus(ra * 0.93, 0.012, 30, 6), [x + s * 0.03, 0, 0], [0, 0, Math.PI / 2], 1, aro.map((c) => c * 0.7), MAT.METAL);
    for (let k = 0; k < raios; k++) {
      const a = (k / raios) * Math.PI * 2;
      for (const d of [-0.11, 0.11]) g.put(box(0.035, ra * 0.82, 0.05), [x + s * 0.035, Math.cos(a + d) * ra * 0.52, Math.sin(a + d) * ra * 0.52], [a + d, 0, 0], 1, aro, MAT.METAL);
    }
    g.put(cylinder(ra * 0.26, ra * 0.3, 0.06, 18), [x + s * 0.045, 0, 0], [0, 0, Math.PI / 2], 1, aro.map((c) => c * 0.85), MAT.METAL);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.put(cylinder(0.012, 0.012, 0.03, 6), [x + s * 0.075, Math.cos(a) * ra * 0.16, Math.sin(a) * ra * 0.16], [0, 0, Math.PI / 2], 1, [0.5, 0.5, 0.52], MAT.METAL); }
    g.put(sphere(ra * 0.09, 10, 6), [x + s * 0.08, 0, 0], [0, 0, 0], 1, [0.1, 0.1, 0.12], MAT.METAL);
  }
  // disco de freio ventilado + pinça
  g.put(cylinder(ra * 0.82, ra * 0.82, 0.03, 26), [w * 0.2, 0, 0], [0, 0, Math.PI / 2], 1, [0.42, 0.42, 0.44], MAT.METAL);
  if (pinca) g.put(rbox(0.07, ra * 0.62, ra * 0.42, 0.02), [w * 0.27, ra * 0.42, 0], [0, 0, 0], 1, pinca);
  return g;
}

class Montador {
  constructor(R, nome) {
    this.R = R; this.node = new Node(nome); this.rodas = []; this.assentos = []; this.portas = []; this.rotores = [];
    this.farolG = new Geo(); this.lanternaG = new Geo(); this.vidroG = new Geo(); this.drlG = new Geo(); this.cromoG = new Geo();
  }
  roda(x, y, z, r, w, dianteira, aro, raios, pinca) {
    const n = new Node('roda'); n.mesh = this.R.createMesh(rodaGeo(r, w, aro, raios, pinca), { rough: 0.5, metal: 0.45 });
    const piv = new Node('pivo_roda'); piv.at(x, y, z); piv.add(n); this.node.add(piv);
    this.rodas.push({ n, piv, dianteira, r, raios: raios || 5, lado: Math.sign(x) || 1 });
  }
  fechar(g, opts = {}) {
    const corpo = new Node('carroceria'); corpo.mesh = this.R.createMesh(g, { rough: 0.24, metal: 0.35, ...opts }); this.node.add(corpo);
    if (this.cromoG.vcount) { const c = new Node('cromados'); c.mesh = this.R.createMesh(this.cromoG, { rough: 0.12, metal: 0.95 }); this.node.add(c); }
    if (this.vidroG.vcount) { const v = new Node('vidros'); v.mesh = this.R.createMesh(this.vidroG, { opacity: 0.5, rough: 0.03, metal: 0.3, castShadow: false, doubleSide: true }); this.node.add(v); }
    if (this.lanternaG.vcount) { const l = new Node('lanternas'); l.mesh = this.R.createMesh(this.lanternaG, { emissive: [0.6, 0.05, 0.03], rough: 0.25, castShadow: false }); this.node.add(l); }
    if (this.drlG.vcount) { const d = new Node('drl'); d.mesh = this.R.createMesh(this.drlG, { emissive: [0.75, 0.85, 1], glow: 1.1, castShadow: false }); this.node.add(d); }
    const f = new Node('farol_aceso'); f.mesh = this.R.createMesh(this.farolG.vcount ? this.farolG : sphere(0.001, 3, 2), { emissive: [1, 0.95, 0.82], glow: 1.8, castShadow: false }); f.visible = false; this.node.add(f);
    return { node: this.node, rodas: this.rodas, farol: f, assentos: this.assentos, portas: this.portas, rotores: this.rotores, maos: this.maos || null };
  }
}

// ===================================================================== CARROCERIA
// perfil: [[z, topo, base, meiaLargura], ...] de trás para a frente. O corpo sabe dizer onde está a lateral (x) em cada (z, y),
// para as portas, frisos e maçanetas ficarem colados na lata.
class Corpo {
  constructor(perfil, n = 6) {
    this.aneis = suave(perfil.map(([z, top, bot, a]) => [z, a, (top - bot) / 2, (top + bot) / 2, n]), 8);
    this.z0 = this.aneis[0][0]; this.z1 = this.aneis[this.aneis.length - 1][0];
    this.cavidades = []; // [{s, z0, z1, y0, y1}] — lata por baixo da porta pintada de forro (aparece quando a porta abre)
  }
  secao(z) {
    const A = this.aneis; if (z <= A[0][0]) return A[0]; if (z >= A[A.length - 1][0]) return A[A.length - 1];
    let i = 0; while (A[i + 1][0] < z) i++;
    const a = A[i], b = A[i + 1], t = (z - a[0]) / ((b[0] - a[0]) || 1);
    return a.map((v, k) => v + (b[k] - v) * t);
  }
  // x da lateral na altura y (0 se fora da seção)
  x(z, y) { const [, a, bt, yc, n, bb = bt] = this.secao(z); const t = clamp01(Math.abs((y - yc) / (y > yc ? bt : bb))); return a * Math.pow(1 - Math.pow(t, n), 1 / n); }
  topo(z) { const [, , bt, yc] = this.secao(z); return yc + bt; }
  // z da superfície da frente (ou de trás) no ponto (x, y): onde o farol/lanterna encosta na lata, sem flutuar
  frente(x, y) { for (let z = this.z1; z > this.z1 - 1.2; z -= 0.004) if (this.x(z, y) >= Math.abs(x) && Math.abs(y - this.secao(z)[3]) <= this.secao(z)[2]) return z; return this.z1; }
  tras(x, y) { for (let z = this.z0; z < this.z0 + 1.2; z += 0.004) if (this.x(z, y) >= Math.abs(x) && Math.abs(y - this.secao(z)[3]) <= this.secao(z)[2]) return z; return this.z0; }
  // ângulo para a peça ficar rente à curva da quina
  yawFrente(x, y) { const d = 0.08, a = this.frente(x - d, y), b = this.frente(x + d, y); return Math.atan2(-(b - a), 2 * d); }
  yawTras(x, y) { const d = 0.08, a = this.tras(x - d, y), b = this.tras(x + d, y); return Math.atan2(-(b - a), 2 * d); }
  meia(z) { return this.secao(z)[1]; }
  geo(cor, arcos, { escuroBaixo = 0, interior = null, faixa = null } = {}) {
    const g = new Geo();
    g.put(loftZ(this.aneis, 96), [0, 0, 0], [0, 0, 0], 1, (x, y, z) => {
      // caixa de roda: por dentro do arco é escuro (o "buraco" da roda) e a borda tem um friso preto
      for (const C of this.cavidades) if (Math.sign(x) === C.s && z > C.z0 - 0.01 && z < C.z1 + 0.01 && y > C.y0 - 0.01 && y < C.y1 + 0.02) return FORRO;
      if (interior && z > interior[0] && z < interior[1] && y > this.topo(z) - 0.04 && Math.abs(x) < this.meia(z) * 0.82) return FORRO;
      if (escuroBaixo && y < escuroBaixo) return mix(cor, PRETO, 0.6);
      if (faixa && Math.abs(x) > faixa[0] && Math.abs(x) < faixa[1] && y > this.topo(z) - 0.12) return faixa[2];
      return cor;
    }, MAT.LISO);
    // caixas de roda: arco preto colado na lata (malha própria, borda nítida) e o vão escuro por dentro
    for (const [zw, r] of arcos) for (const s of [-1, 1]) {
      const NA = 40, an0 = -0.12, an1 = Math.PI + 0.12;
      for (const [r0, r1, c] of [[r - 0.12, r + 0.05, [0.012, 0.012, 0.014]], [r + 0.05, r + 0.11, [0.03, 0.03, 0.033]]]) {
        const b = g.vcount;
        for (let i = 0; i <= NA; i++) for (const rr of [r0, r1]) {
          const a = an0 + (an1 - an0) * (i / NA), z = zw + Math.cos(a) * rr, y = r + Math.sin(a) * rr;
          g.p.push(s * (this.x(z, y) + 0.006), y, z); g.n.push(s, 0, 0); g.u.push(0, 0, 0, 0); g.c.push(...c, 1);
        }
        for (let i = 0; i < NA; i++) { const a = b + i * 2; if (s < 0) g.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else g.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
    }
    return g;
  }
  // friso (linha fina) acompanhando a lata, de (z0,y0) a (z1,y1)
  friso(g, s, pts, cor = PRETO, r = 0.008) { g.add(tube(pts.map(([z, y]) => [s * (this.x(z, y) + 0.004), y, z]), r, 4), null, [...cor, 1]); }
}

// porta de verdade: casca externa pintada + forro por dentro, num pivô (dobradiça na frente). Abre girando para fora
// (ou para cima, se tesoura). O vão por baixo vira "forro" no corpo.
function porta(M, C, g, s, z0, z1, y0, y1, cor, { tesoura = false, macanetaY = null, jan = null } = {}) {
  C.cavidades.push({ s, z0, z1, y0, y1 });
  const ym = (y0 + y1) / 2, hx = s * C.x(z1, ym), piv = new Node('porta');
  piv.at(hx, 0, z1); M.node.add(piv);
  const NZ = 12, NY = 10, d = new Geo();
  const P = (z, y, dentro) => { const x = s * (C.x(z, y) + (dentro ? -0.06 : 0.008)); return [x - hx, y, z - z1]; };
  for (const dentro of [false, true]) {
    const b = d.vcount;
    for (let i = 0; i <= NZ; i++) for (let j = 0; j <= NY; j++) {
      const z = z0 + (z1 - z0) * (i / NZ), y = y0 + (y1 - y0) * (j / NY);
      d.p.push(...P(z, y, dentro)); d.n.push(s, 0, 0); d.u.push(0, 0, MAT.LISO, 0);
      const c = dentro ? (y > y1 - 0.12 ? GRAFITE : FORRO) : (y < y0 + 0.03 ? mix(cor, PRETO, 0.3) : cor); d.c.push(...c, 1);
    }
    // a normal do triângulo (a, c2, a+1) aponta para -x: inverte quando a face tem que olhar para +x
    const vira = (dentro ? -s : s) > 0;
    for (let i = 0; i < NZ; i++) for (let j = 0; j < NY; j++) { const a = b + i * (NY + 1) + j, c2 = a + NY + 1; if (vira) d.i.push(a, a + 1, c2, a + 1, c2 + 1, c2); else d.i.push(a, c2, a + 1, a + 1, c2, c2 + 1); }
  }
  // bordas (espessura da porta)
  const borda = (lista) => { const b = d.vcount; for (const [z, y] of lista) { d.p.push(...P(z, y, false), ...P(z, y, true)); d.n.push(0, 1, 0, 0, 1, 0); d.u.push(0, 0, 0, 0, 0, 0, 0, 0); d.c.push(...mix(cor, PRETO, 0.5), 1, ...mix(cor, PRETO, 0.5), 1); } for (let k = 0; k < lista.length - 1; k++) { const a = b + k * 2; d.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } };
  const ld = []; for (let i = 0; i <= NZ; i++) ld.push([z0 + (z1 - z0) * (i / NZ), y0]); borda(ld);
  const lu = []; for (let i = 0; i <= NZ; i++) lu.push([z0 + (z1 - z0) * (i / NZ), y1]); borda(lu);
  const lt = []; for (let j = 0; j <= NY; j++) lt.push([z0, y0 + (y1 - y0) * (j / NY)]); borda(lt);
  d.recomputeNormals();
  // maçaneta embutida (cromada) e friso cromado da janela na porta; painel com braço de apoio por dentro
  const mY = macanetaY ?? y1 - 0.12, mz = z0 + 0.16;
  d.put(rbox(0.03, 0.035, 0.17, 0.012), P(mz + 0.08, mY, false).map((v, k) => v + (k === 0 ? s * 0.012 : 0)), [0, 0, 0], 1, CROMO, MAT.METAL);
  d.put(rbox(0.012, 0.05, 0.2, 0.01), P(mz + 0.08, mY, false), [0, 0, 0], 1, PRETO);
  d.add(tube([P(z0 + 0.02, y1 - 0.01, false), P(z1 - 0.02, y1 - 0.01, false)].map((p) => [p[0] + s * 0.006, p[1], p[2]]), 0.012, 5), null, [...CROMO, 1]);
  d.put(rbox(0.06, 0.05, (z1 - z0) * 0.55, 0.02), P((z0 + z1) / 2, ym + 0.05, true).map((v, k) => v + (k === 0 ? -s * 0.03 : 0)), [0, 0, 0], 1, GRAFITE);
  if (jan) { // moldura preta da janela que vai junto com a porta
    const [zj0, zj1, yt] = jan;
    d.add(tube([[zj0, y1], [zj0 + 0.08, yt], [zj1 - 0.1, yt], [zj1, y1]].map(([z, y]) => P(z, y, false)), 0.018, 5), null, [...PRETO, 1]);
  }
  const n = new Node('folha_porta'); n.mesh = M.R.createMesh(d, { rough: 0.26, metal: 0.35, doubleSide: true, castShadow: false }); piv.add(n);
  // vão da porta (friso escuro na lata, em volta)
  C.friso(g, s, [[z0 - 0.012, y0 - 0.012], [z1 + 0.012, y0 - 0.012], [z1 + 0.012, y1 + 0.005]]);
  C.friso(g, s, [[z0 - 0.012, y1 + 0.005], [z0 - 0.012, y0 - 0.012]]);
  const k = M.portas.length;
  M.portas.push({ piv, eixo: tesoura ? 'x' : 'y', abre: tesoura ? 1.15 : -s * 1.05, lado: s, fora: [s * (C.meia((z0 + z1) / 2) + 0.75), (z0 + z1) / 2 - 0.1], t: -9, aberta: 0 });
  return k;
}

// ponto na superfície do vidro: anel interpolado em z, ângulo ang (0 = cintura, π/2 = teto), lado s; um pouco para fora
function vidroPonto(an, z, ang, s) {
  let i = 0; while (i < an.length - 2 && an[i + 1][0] < z) i++;
  const A = an[i], B = an[i + 1], t = clamp01((z - A[0]) / ((B[0] - A[0]) || 1)), r = A.map((v, k) => v + (B[k] - v) * t);
  const [, a, bt, yc, n] = r, e = 2 / n, c = Math.cos(ang), sn = Math.sin(ang);
  return [s * (spow(c, e) * a + c * 0.012), yc + spow(sn, e) * bt + sn * 0.012, z];
}
// cabine: vidro fumê + teto + colunas pintadas; perfil: [[z, alturaDoTopo, meiaLargura], ...] de trás para a frente; base = cintura
function cabine(M, g, perfil, base, cor, { colunaC = 0.07, colunaB = true, teto = null } = {}) {
  const an = suave(perfil.map(([z, top, a]) => [z, a, Math.max(0.02, top - base), base, 3, 0.06]), 6);
  M.vidroG.put(loftZ(an, 40), [0, 0, 0], [0, 0, 0], 1, [0.05, 0.07, 0.09]);
  const alto = perfil.filter(([, top]) => top > base + (Math.max(...perfil.map((q) => q[1])) - base) * 0.92);
  if (alto.length >= 2) {
    const z0 = alto[0][0], z1 = alto[alto.length - 1][0], topo = Math.max(...alto.map((q) => q[1])), a = Math.min(...alto.map((q) => q[2]));
    g.put(loftZ(suave([[z0 + 0.02, a * 0.9, 0.012, topo - 0.004, 5], [z0 + 0.12, a * 0.97, 0.03, topo + 0.004, 5], [z1 - 0.12, a * 0.97, 0.03, topo + 0.004, 5], [z1 - 0.02, a * 0.9, 0.012, topo - 0.004, 5]], 4), 40), [0, 0, 0], [0, 0, 0], 1, teto || cor, MAT.LISO);
    const fr = perfil[perfil.length - 1], tr = perfil[0];
    for (const s of [-1, 1]) {
      // colunas A, C e B coladas na superfície do vidro (antes eram retas e atravessavam o para-brisa)
      const pA = [], pC = [], pB = [];
      for (let k = 0; k <= 10; k++) { const t = k / 10; pA.push(vidroPonto(an, fr[0] - 0.02 + (z1 + 0.03 - fr[0]) * t, 0.5 + t * 0.85, s)); pC.push(vidroPonto(an, tr[0] + 0.03 + (z0 - 0.03 - tr[0]) * t, 0.5 + t * 0.85, s)); }
      g.add(tube(pA, 0.032, 7), null, [...cor, 1]); g.add(tube(pC, Math.min(colunaC, 0.045), 7), null, [...cor, 1]);
      if (colunaB) { const zm = (z0 + z1) / 2 - 0.1; for (let k = 0; k <= 8; k++) pB.push(vidroPonto(an, zm, 0.05 + (k / 8) * 1.3, s)); g.add(tube(pB, 0.035, 6), null, [...PRETO, 1]); }
      // friso cromado da cintura e borracha do teto
      g.add(tube([[s * tr[2] * 0.99, base + 0.01, tr[0] + 0.05], [s * fr[2] * 0.99, base + 0.01, fr[0] - 0.05]], 0.012, 5), null, [...CROMO, 1]);
      g.add(tube([[s * a * 0.985, topo - 0.03, z0], [s * a * 0.985, topo - 0.03, z1]], 0.014, 5), null, [...PRETO, 1]);
    }
    // limpadores do para-brisa
    for (const s of [-0.3, 0.25]) M.cromoG.put(box(0.55, 0.012, 0.025), [s, base + 0.05, fr[0] - 0.08], [0, s > 0 ? -0.15 : 0.1, 0.12], 1, PRETO);
  }
}
// bancos, painel e volante (aparecem pelo vidro e pela porta aberta)
function interior(g, bancos, { painelZ, painelY, larg, volanteX = 0.36, volanteY, volanteZ }, M = null) {
  if (M) M.maos = [[volanteX + 0.15, volanteY, volanteZ - 0.02], [volanteX - 0.15, volanteY, volanteZ - 0.02]]; // [esquerda (+x), direita]
  for (const [x, y, z, w = 0.48] of bancos) {
    g.put(rbox(w, 0.14, 0.5, 0.06), [x, y + 0.1, z], [0, 0, 0], 1, BANCO, MAT.TECIDO);
    g.put(rbox(w, 0.58, 0.13, 0.06), [x, y + 0.42, z - 0.26], [-0.18, 0, 0], 1, BANCO, MAT.TECIDO);
    g.put(rbox(w * 0.55, 0.14, 0.1, 0.04), [x, y + 0.8, z - 0.31], [-0.18, 0, 0], 1, BANCO, MAT.TECIDO);
  }
  g.put(rbox(larg, 0.18, 0.4, 0.06), [0, painelY, painelZ], [0.25, 0, 0], 1, GRAFITE);
  g.put(rbox(larg * 0.9, 0.03, 0.12, 0.01), [0, painelY + 0.1, painelZ - 0.1], [0.25, 0, 0], 1, [0.4, 0.33, 0.25]); // friso de madeira
  g.put(rbox(0.22, 0.12, 0.02, 0.02), [0, painelY + 0.02, painelZ - 0.22], [0.25, 0, 0], 1, [0.05, 0.12, 0.2]); // central multimídia
  g.put(torus(0.17, 0.022, 24, 6), [volanteX, volanteY, volanteZ], [Math.PI / 2 - 0.45, 0, 0], 1, PRETO);
  if (painelY > 0) g.add(tube([[volanteX, volanteY - 0.02, volanteZ + 0.04], [volanteX, painelY + 0.02, painelZ - 0.15]], 0.03, 8), null, [...GRAFITE, 1]);
  g.put(cylinder(0.05, 0.05, 0.04, 12), [volanteX, volanteY, volanteZ], [Math.PI / 2 - 0.45, 0, 0], 1, GRAFITE);
  for (const a of [0, 2.2, 4.1]) g.put(box(0.15, 0.025, 0.02), [volanteX + Math.cos(a) * 0.08, volanteY + Math.sin(a) * 0.07, volanteZ], [0, 0, a], 1, PRETO);
}

// ---------- faróis, lanternas, grade, placas ----------
// farol: carcaça escura, 2 refletores cromados, projetor, lente transparente e "sobrancelha" de LED (sempre acesa)
function farol(M, g, x, y, z, w, h, yaw, s, { drl = 'L', redondo = false } = {}) {
  const rot = [0, yaw, 0], dz = (k) => [x + Math.sin(yaw) * k, y, z + Math.cos(yaw) * k];
  if (redondo) {
    g.put(cylinder(h * 0.55, h * 0.55, 0.08, 24), dz(-0.02), [Math.PI / 2, yaw, 0], 1, PRETO);
    M.cromoG.put(lathe([[0.01, 0], [h * 0.3, 0.02], [h * 0.48, 0.06]], 22), dz(0.0), [Math.PI / 2, yaw, 0], 1, CROMO);
    M.farolG.put(cylinder(h * 0.18, h * 0.18, 0.01, 16), dz(0.03), [Math.PI / 2, yaw, 0], 1, [1, 1, 1]);
    M.vidroG.put(sphere(h * 0.5, 20, 10), dz(0.02), [Math.PI / 2, yaw, 0], [1, 0.25, 1], [0.8, 0.85, 0.9]);
    M.drlG.put(torus(h * 0.42, 0.012, 24, 5), dz(0.04), [Math.PI / 2, yaw, 0], 1, [1, 1, 1]);
    return;
  }
  g.put(rbox(w, h, 0.12, Math.min(0.05, h * 0.4)), dz(-0.04), rot, 1, [0.03, 0.03, 0.035]);
  for (const k of [-0.24, 0.12]) {
    const p = [x + Math.cos(yaw) * k * w * s, y - h * 0.05, z - Math.sin(yaw) * k * w * s];
    M.cromoG.put(lathe([[0.01, 0], [h * 0.22, 0.015], [h * 0.36, 0.05]], 20), p, [Math.PI / 2, yaw, 0], 1, CROMO);
    M.farolG.put(cylinder(h * 0.13, h * 0.13, 0.01, 14), [p[0] + Math.sin(yaw) * 0.02, p[1], p[2] + Math.cos(yaw) * 0.02], [Math.PI / 2, yaw, 0], 1, [1, 1, 1]);
    g.put(sphere(h * 0.1, 10, 8), [p[0] + Math.sin(yaw) * 0.03, p[1], p[2] + Math.cos(yaw) * 0.03], [0, 0, 0], 1, [0.6, 0.65, 0.75], MAT.METAL);
  }
  M.vidroG.put(rbox(w * 1.02, h * 1.02, 0.03, Math.min(0.05, h * 0.4)), dz(0.03), rot, 1, [0.75, 0.8, 0.85]);
  const lx = (k) => [x + Math.cos(yaw) * k * s, 0, z - Math.sin(yaw) * k * s];
  if (drl === 'L') { const a = lx(-w * 0.1); M.drlG.put(box(w * 0.8, 0.018, 0.012), [a[0], y + h * 0.36, a[2] + Math.cos(yaw) * 0.015], rot, 1, [1, 1, 1]); const b = lx(w * 0.45); M.drlG.put(box(0.018, h * 0.55, 0.012), [b[0], y + h * 0.1, b[2] + Math.cos(yaw) * 0.015], rot, 1, [1, 1, 1]); }
  else if (drl === 'linha') M.drlG.put(box(w * 0.95, 0.016, 0.012), [x, y - h * 0.38, z + Math.cos(yaw) * 0.015], rot, 1, [1, 1, 1]);
}
// farol e lanterna encostados na carroceria (z e ângulo tirados da própria lata, entrando 3 cm nela)
function farolC(M, g, C, x, y, w, h, s, op) { const z = C.frente(x, y) - 0.03; farol(M, g, x, y, z, w, h, C.yawFrente(x, y), s, op); }
function lanternaC(M, g, C, x, y, w, h, s) { const z = C.tras(x, y) + 0.03; lanterna(M, g, x, y, z, w, h, C.yawTras(x, y) + Math.PI, s); }
// lanterna: vermelha em camadas (acesa um pouco), luz de ré branca e pisca âmbar
function lanterna(M, g, x, y, z, w, h, yaw, s) {
  const rot = [0, yaw, 0];
  const fz = (k) => [x + Math.sin(yaw) * k, z + Math.cos(yaw) * k]; // k > 0: para fora (para trás do carro)
  { const [a, b] = fz(-0.02); g.put(rbox(w + 0.03, h + 0.03, 0.08, 0.03), [a, y, b], rot, 1, PRETO); }
  { const [a, b] = fz(0.01); M.lanternaG.put(rbox(w, h, 0.04, 0.03), [a, y, b], rot, 1, [0.55, 0.04, 0.03]); }
  for (let k = 0; k < 3; k++) { const [a, b] = fz(0.035); M.lanternaG.put(box(w * 0.85, 0.014, 0.01), [a, y - h * 0.3 + k * h * 0.3, b], rot, 1, [1, 0.12, 0.08]); }
  const rx = x - Math.cos(yaw) * w * 0.32 * s, rz = z + Math.sin(yaw) * w * 0.32 * s;
  g.put(rbox(w * 0.22, h * 0.3, 0.02, 0.01), [rx + Math.sin(yaw) * 0.04, y - h * 0.22, rz + Math.cos(yaw) * 0.04], rot, 1, [0.9, 0.9, 0.92]);
  g.put(rbox(w * 0.22, h * 0.22, 0.02, 0.01), [rx + Math.sin(yaw) * 0.04, y + h * 0.2, rz + Math.cos(yaw) * 0.04], rot, 1, [0.95, 0.55, 0.1]);
}
// grade: moldura + colmeia (ou barras) + emblema
function grade(M, g, y, z, w, h, { tipo = 'colmeia', moldura = CROMO, cor = PRETO } = {}) {
  M.cromoG.put(rbox(w + 0.05, h + 0.05, 0.05, Math.min(0.06, h * 0.3)), [0, y, z - 0.015], [0, 0, 0], 1, moldura);
  g.put(rbox(w, h, 0.05, Math.min(0.05, h * 0.3)), [0, y, z], [0, 0, 0], 1, [0.02, 0.02, 0.025]);
  if (tipo === 'colmeia') {
    const nx = Math.round(w / 0.07), ny = Math.max(2, Math.round(h / 0.06));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const px = -w / 2 + (i + 0.5 + (j % 2) * 0.5) * (w / nx); if (Math.abs(px) > w / 2 - 0.03) continue;
      g.put(cylinder(0.026, 0.026, 0.02, 6), [px, y - h / 2 + (j + 0.5) * (h / ny), z + 0.03], [Math.PI / 2, 0, 0], 1, cor, MAT.METAL);
    }
  } else for (let k = 0; k < Math.max(2, Math.round(h / 0.07)); k++) M.cromoG.put(box(w * 0.96, 0.018, 0.025), [0, y - h / 2 + (k + 0.6) * (h / Math.max(2, Math.round(h / 0.07))), z + 0.03], [0, 0, 0], 1, CROMO);
  M.cromoG.put(torus(0.06, 0.012, 20, 6), [0, y, z + 0.05], [Math.PI / 2, 0, 0], 1, CROMO);
  M.cromoG.put(box(0.07, 0.012, 0.01), [0, y, z + 0.055], [0, 0, 0.6], 1, CROMO);
  M.cromoG.put(box(0.07, 0.012, 0.01), [0, y, z + 0.055], [0, 0, -0.6], 1, CROMO);
}
function placa(g, z, y, s = 1, tras = false) {
  g.put(rbox(0.54 * s, 0.17 * s, 0.02, 0.012), [0, y, z], [0, 0, 0], 1, [0.95, 0.95, 0.93]);
  g.put(box(0.54 * s, 0.035 * s, 0.022), [0, y + 0.065 * s, z], [0, 0, 0], 1, [0.1, 0.25, 0.65]); // faixa azul (padrão Mercosul)
  for (let k = 0; k < 7; k++) g.put(box(0.035 * s, 0.065 * s, 0.024), [(-0.18 + k * 0.06) * s, y - 0.015 * s, z + (tras ? -0.002 : 0.002)], [0, 0, 0], 1, [0.08, 0.08, 0.1]); // "letras"
}
function retrovisor(M, g, x, y, z, cor) {
  const s = Math.sign(x);
  g.put(rbox(0.06, 0.05, 0.14, 0.015), [x * 0.99, y - 0.03, z], [0, 0, 0], 1, PLASTICO);
  g.put(rbox(0.2, 0.13, 0.1, 0.045), [x + s * 0.12, y + 0.02, z - 0.02], [0, -s * 0.15, 0], 1, cor, MAT.LISO);
  M.cromoG.put(box(0.16, 0.09, 0.01), [x + s * 0.12, y + 0.02, z - 0.075], [0, -s * 0.15, 0], 1, [0.75, 0.82, 0.9]);
  M.lanternaG.put(box(0.09, 0.012, 0.01), [x + s * 0.17, y - 0.03, z + 0.02], [0, -s * 0.15, 0], 1, [1, 0.55, 0.1]); // pisca no espelho
}
function para_choque(g, y, z, larg, alt, prof, cor, { frente = true, entrada = true, neblina = true } = {}) {
  const sgn = frente ? 1 : -1;
  g.put(rbox(larg, alt, prof, Math.min(0.08, alt * 0.45)), [0, y, z], [0, 0, 0], 1, cor, MAT.LISO);
  if (entrada) { g.put(rbox(larg * 0.5, alt * 0.42, 0.04, 0.03), [0, y - alt * 0.12, z + sgn * prof / 2], [0, 0, 0], 1, [0.02, 0.02, 0.025]); for (let k = 0; k < 3; k++) g.put(box(larg * 0.48, 0.012, 0.03), [0, y - alt * 0.25 + k * alt * 0.13, z + sgn * (prof / 2 + 0.01)], [0, 0, 0], 1, GRAFITE); }
  if (neblina && frente) for (const s of [-1, 1]) { g.put(rbox(0.2, 0.09, 0.04, 0.03), [s * larg * 0.36, y - alt * 0.08, z + prof / 2], [0, 0, 0], 1, PRETO); g.put(cylinder(0.035, 0.035, 0.02, 14), [s * larg * 0.36, y - alt * 0.08, z + prof / 2 + 0.02], [Math.PI / 2, 0, 0], 1, [0.95, 0.95, 0.9]); }
  if (!frente) { g.put(rbox(larg * 0.86, alt * 0.35, 0.06, 0.02), [0, y - alt * 0.38, z - prof / 2], [0, 0, 0], 1, PRETO); for (const s of [-1, 1]) g.put(rbox(0.06, 0.03, 0.01, 0.01), [s * larg * 0.44, y - alt * 0.1, z - prof / 2 - 0.01], [0, 0, 0], 1, [0.7, 0.08, 0.05]); }
}
function escapamento(M, x, y, z, r = 0.04, dois = false) { for (const dx of dois ? [-0.09, 0.09] : [0]) { M.cromoG.put(cylinder(r, r, 0.18, 14), [x + dx, y, z], [Math.PI / 2, 0, 0], 1, CROMO); M.cromoG.put(cylinder(r * 0.75, r * 0.75, 0.19, 14), [x + dx, y, z - 0.003], [Math.PI / 2, 0, 0], 1, PRETO); } }
function saia(g, C, s, z0, z1, y, cor) { const pts = []; for (let k = 0; k <= 8; k++) { const z = z0 + (z1 - z0) * k / 8; pts.push([s * (C.x(z, y + 0.06) + 0.01), y, z]); } g.add(tube(pts, 0.045, 6), null, [...cor, 1]); }

// ===================================================================== CARRO (sedã médio, 4 portas, 4 lugares)
function carro(R, cor) {
  const M = new Montador(R, 'carro'), g = new Geo();
  const rr = 0.34, zf = 1.34, zt = -1.32;
  const C = new Corpo([
    [-2.16, 0.86, 0.42, 0.76], [-2.1, 0.98, 0.34, 0.86], [-1.85, 1.01, 0.3, 0.9], [-1.0, 1.0, 0.29, 0.92], [0.4, 0.99, 0.29, 0.92],
    [1.0, 0.95, 0.29, 0.91], [1.6, 0.88, 0.3, 0.89], [1.95, 0.8, 0.32, 0.84], [2.1, 0.68, 0.36, 0.77], [2.17, 0.55, 0.42, 0.68],
  ], 5);
  const y0 = 0.4, y1 = 0.99;
  const pf = [], pt = [];
  for (const s of [1, -1]) { pf.push(porta(M, C, g, s, -0.12, 0.9, y0, y1, cor, { jan: [-0.12, 0.9, 1.42] })); pt.push(porta(M, C, g, s, -0.98, -0.16, y0 + 0.02, y1, cor, { jan: [-0.98, -0.16, 1.4] })); }
  g.add(C.geo(cor, [[zf, rr], [zt, rr]], { escuroBaixo: 0.36, interior: [-1.5, 1.0] }));
  cabine(M, g, [[-1.62, 0.99, 0.8], [-1.3, 1.25, 0.77], [-0.85, 1.43, 0.74], [0.25, 1.45, 0.74], [0.65, 1.32, 0.77], [1.15, 0.97, 0.84]], 0.98, cor);
  interior(g, [[0.36, 0.32, 0.0], [-0.36, 0.32, 0.0], [0.36, 0.34, -0.85], [-0.36, 0.34, -0.85]], { painelZ: 0.85, painelY: 0.95, larg: 1.5, volanteY: 1.08, volanteZ: 0.165 }, M);
  // vincos laterais (linha de caráter) e saias
  for (const s of [-1, 1]) {
    C.friso(g, s, [[-1.95, 0.8], [-1.0, 0.79], [0.5, 0.78], [1.7, 0.8]], mix(cor, [1, 1, 1], 0.25), 0.007);
    saia(g, C, s, -0.95, 0.92, 0.34, PRETO);
    retrovisor(M, g, s * 0.82, 1.06, 0.88, cor);
    farolC(M, g, C, s * 0.56, 0.72, 0.48, 0.13, s);
    lanternaC(M, g, C, s * 0.58, 0.84, 0.42, 0.15, s);
    g.put(rbox(0.12, 0.05, 0.03, 0.01), [s * 0.88, 0.62, 1.9], [0, s * 0.6, 0], 1, [0.95, 0.55, 0.12]); // pisca lateral
  }
  grade(M, g, 0.62, C.frente(0, 0.62) - 0.005, 0.62, 0.16, { tipo: 'colmeia' });
  para_choque(g, 0.47, C.frente(0, 0.47) - 0.06, 1.74, 0.2, 0.18, cor);
  para_choque(g, 0.52, C.tras(0, 0.52) + 0.06, 1.72, 0.22, 0.17, cor, { frente: false });
  placa(g, 2.18, 0.49); placa(g, -2.19, 0.72, 1, true);
  M.lanternaG.put(box(0.36, 0.025, 0.02), [0, 1.43, -1.3], [0.9, 0, 0], 1, [1, 0.1, 0.06]); // brake light
  escapamento(M, -0.55, 0.3, -2.12);
  g.put(rbox(0.06, 0.06, 0.02, 0.01), [0, 1.47, -0.9], [0, 0, 0], 1, PRETO); // antena "barbatana"
  g.put(sphere(0.06, 10, 6), [0, 1.5, -0.95], [0, 0, 0], [0.5, 0.55, 1.4], PRETO);
  g.put(cylinder(0.06, 0.06, 0.01, 14), [-0.92, 0.85, -1.45], [0, 0, Math.PI / 2], 1, mix(cor, PRETO, 0.2)); // tampa do tanque
  for (const [x, z] of [[0.8, zf], [-0.8, zf], [0.8, zt], [-0.8, zt]]) M.roda(x, rr, z, rr, 0.23, z > 0, CROMO, 5, [0.6, 0.6, 0.62]);
  M.assentos.push([0.36, 0.32, 0.05, 'banco', pf[0], { braco: [-1.15, 0, -1.0, -0.9] }], [-0.36, 0.32, 0.05, 'banco', pf[1]], [0.36, 0.34, -0.85, 'banco', pt[0]], [-0.36, 0.34, -0.85, 'banco', pt[1]]);
  return M.fechar(g);
}

// ===================================================================== CARRO DE SOM (picape compacta, 2 portas, 2 lugares)
function som(R, cor) {
  const M = new Montador(R, 'carro_som'), g = new Geo();
  const rr = 0.35, zf = 1.45, zt = -1.35;
  const C = new Corpo([
    [-2.32, 0.92, 0.42, 0.84], [-2.26, 1.0, 0.34, 0.9], [-1.0, 1.0, 0.32, 0.92], [0.8, 1.0, 0.32, 0.92], [1.2, 0.98, 0.32, 0.92],
    [1.85, 0.93, 0.33, 0.9], [2.2, 0.85, 0.35, 0.86], [2.3, 0.72, 0.4, 0.8], [2.35, 0.6, 0.45, 0.72],
  ]);
  const pp = []; for (const s of [1, -1]) pp.push(porta(M, C, g, s, -0.36, 1.02, 0.42, 0.99, cor, { jan: [-0.36, 1.02, 1.42] }));
  g.add(C.geo(cor, [[zf, rr], [zt, rr]], { escuroBaixo: 0.37, interior: [-0.38, 1.2] }));
  cabine(M, g, [[-0.4, 1.47, 0.8], [-0.3, 1.48, 0.79], [0.55, 1.48, 0.78], [0.85, 1.37, 0.8], [1.25, 1.0, 0.85]], 0.99, cor, { colunaC: 0.05, colunaB: false });
  interior(g, [[0.36, 0.33, 0.2], [-0.36, 0.33, 0.2]], { painelZ: 1.05, painelY: 0.97, larg: 1.55, volanteY: 1.09, volanteZ: 0.365 }, M);
  g.put(rbox(1.68, 0.52, 0.07, 0.03), [0, 1.23, -0.42], [0, 0, 0], 1, cor, MAT.LISO); // parede de trás da cabine
  for (const s of [-1, 1]) {
    retrovisor(M, g, s * 0.86, 1.06, 1.05, cor);
    farolC(M, g, C, s * 0.58, 0.8, 0.42, 0.15, s, { drl: 'linha' });
    lanternaC(M, g, C, s * 0.8, 0.78, 0.14, 0.3, s);
    C.friso(g, s, [[-2.1, 0.78], [-0.5, 0.77], [1.7, 0.79]], mix(cor, [1, 1, 1], 0.25), 0.007);
    g.put(rbox(0.07, 0.34, 1.9, 0.02), [s * 0.88, 1.16, -1.36], [0, 0, 0], 1, cor, MAT.LISO);
    g.put(rbox(0.1, 0.03, 1.9, 0.01), [s * 0.88, 1.34, -1.36], [0, 0, 0], 1, PRETO);
    saia(g, C, s, -0.35, 1.0, 0.36, PRETO);
  }
  g.put(box(1.68, 0.04, 1.9), [0, 1.0, -1.33], [0, 0, 0], 1, PRETO);
  for (let k = 0; k < 6; k++) g.put(box(0.04, 0.02, 1.9), [-0.7 + k * 0.28, 1.03, -1.33], [0, 0, 0], 1, [0.18, 0.18, 0.2]);
  g.put(rbox(1.82, 0.36, 0.07, 0.02), [0, 1.17, -2.29], [0, 0, 0], 1, cor, MAT.LISO);
  // paredão de som: caixas, alto-falantes com cone e domo, cornetas e fita de LED
  const caixa = [0.08, 0.08, 0.09];
  g.put(rbox(1.62, 0.8, 0.55, 0.03), [0, 1.44, -0.76], [0, 0, 0], 1, caixa, MAT.TECIDO);
  for (const x of [-0.42, 0.42]) {
    M.cromoG.put(torus(0.31, 0.02, 30, 6), [x, 1.44, -1.04], [Math.PI / 2, 0, 0], 1, CROMO);
    g.put(cylinder(0.3, 0.3, 0.04, 30), [x, 1.44, -1.04], [Math.PI / 2, 0, 0], 1, [0.2, 0.2, 0.22]);
    g.put(lathe([[0.28, 0], [0.19, 0.06], [0.09, 0.11], [0.07, 0.11]], 28), [x, 1.44, -1.04], [-Math.PI / 2, 0, 0], 1, [0.05, 0.05, 0.06], MAT.BORRACHA);
    g.put(sphere(0.07, 12, 8), [x, 1.44, -1.14], [0, 0, 0], [1, 1, 0.6], [0.3, 0.3, 0.32], MAT.METAL);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; M.cromoG.put(cylinder(0.012, 0.012, 0.02, 6), [x + Math.cos(a) * 0.33, 1.44 + Math.sin(a) * 0.33, -1.05], [Math.PI / 2, 0, 0], 1, CROMO); }
  }
  for (let k = 0; k < 4; k++) {
    const x = -0.6 + k * 0.4;
    g.put(rbox(0.34, 0.22, 0.4, 0.02), [x, 1.96, -0.8], [0, 0, 0], 1, caixa);
    M.cromoG.put(lathe([[0.04, 0], [0.13, 0.22], [0.15, 0.24]], 18), [x, 1.96, -1.0], [-Math.PI / 2, 0, 0], [1, 0.7, 1], [0.75, 0.75, 0.78]);
  }
  M.drlG.put(box(1.6, 0.03, 0.02), [0, 1.84, -1.04], [0, 0, 0], 1, [0.3, 0.6, 1]);
  M.lanternaG.put(box(1.6, 0.03, 0.02), [0, 1.04, -1.04], [0, 0, 0], 1, [0.9, 0.2, 0.9]);
  grade(M, g, 0.76, C.frente(0, 0.76) - 0.005, 0.78, 0.17, { tipo: 'barras' });
  para_choque(g, 0.48, 2.28, 1.82, 0.2, 0.17, mix(cor, PRETO, 0.2));
  para_choque(g, 0.48, -2.34, 1.82, 0.2, 0.15, PRETO, { frente: false });
  placa(g, 2.38, 0.48); placa(g, -2.43, 0.62, 1, true);
  for (const [x, z] of [[0.8, zf], [-0.8, zf], [0.8, zt], [-0.8, zt]]) M.roda(x, rr, z, rr, 0.24, z > 0, [0.15, 0.15, 0.17], 6, [0.85, 0.1, 0.1]);
  M.assentos.push([0.36, 0.33, 0.25, 'banco', pp[0], { braco: [-1.15, 0, -1.0, -0.9] }], [-0.36, 0.33, 0.25, 'banco', pp[1]]);
  return M.fechar(g);
}

// ===================================================================== CAMINHONETE (cabine dupla, 4 portas, 5 lugares)
function caminhonete(R, cor) {
  const M = new Montador(R, 'caminhonete'), g = new Geo();
  const rr = 0.45, zf = 1.75, zt = -1.65;
  const C = new Corpo([
    [-2.7, 1.3, 0.6, 0.94], [-2.64, 1.36, 0.52, 0.99], [-1.0, 1.38, 0.5, 1.0], [0.9, 1.38, 0.5, 1.0], [1.5, 1.37, 0.5, 1.0],
    [2.3, 1.33, 0.52, 0.99], [2.6, 1.25, 0.56, 0.96], [2.72, 1.12, 0.62, 0.92],
  ], 7);
  const pf = [], pt = [];
  for (const s of [1, -1]) { pf.push(porta(M, C, g, s, 0.22, 1.28, 0.64, 1.37, cor, { jan: [0.22, 1.28, 1.98] })); pt.push(porta(M, C, g, s, -0.7, 0.16, 0.64, 1.37, cor, { jan: [-0.7, 0.16, 1.98] })); }
  g.add(C.geo(cor, [[zf, rr], [zt, rr]], { escuroBaixo: 0.66, interior: [-0.75, 1.45] }));
  cabine(M, g, [[-0.8, 2.0, 0.88], [-0.68, 2.03, 0.88], [0.75, 2.03, 0.87], [1.05, 1.91, 0.88], [1.52, 1.37, 0.94]], 1.37, cor, { colunaC: 0.06 });
  interior(g, [[0.42, 0.88, 0.55], [-0.42, 0.88, 0.55], [0, 0.88, -0.35, 1.5]], { painelZ: 1.35, painelY: 1.36, larg: 1.7, volanteX: 0.42, volanteY: 1.64, volanteZ: 0.715 }, M);
  g.put(rbox(1.86, 0.66, 0.08, 0.03), [0, 1.69, -0.78], [0, 0, 0], 1, cor, MAT.LISO);
  for (const s of [-1, 1]) g.put(rbox(0.05, 0.05, 1.5, 0.02), [s * 0.7, 2.09, 0.05], [0, 0, 0], 1, PRETO);
  for (const z of [-0.5, 0.6]) g.put(rbox(1.46, 0.04, 0.05, 0.02), [0, 2.11, z], [0, 0, 0], 1, PRETO);
  for (const s of [-1, 1]) {
    retrovisor(M, g, s * 0.98, 1.43, 1.22, PRETO);
    g.put(rbox(0.24, 0.05, 2.1, 0.02), [s * 1.08, 0.52, 0.28], [0, 0, 0], 1, [0.2, 0.2, 0.22]); // estribo
    for (let k = 0; k < 6; k++) M.cromoG.put(box(0.2, 0.012, 0.12), [s * 1.08, 0.55, -0.6 + k * 0.36], [0, 0, 0], 1, CROMO);
    farolC(M, g, C, s * 0.64, 1.02, 0.4, 0.19, s);
    lanternaC(M, g, C, s * 0.86, 1.1, 0.14, 0.4, s);
    g.put(rbox(0.08, 0.42, 1.85, 0.02), [s * 0.96, 1.53, -1.7], [0, 0, 0], 1, cor, MAT.LISO);
    // alargadores de para-lama
    for (const zw of [zf, zt]) { const pts = []; for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI; pts.push([s * (C.x(zw + Math.cos(a) * (rr + 0.12), rr + 0.3) + 0.04), rr + Math.sin(a) * (rr + 0.12), zw + Math.cos(a) * (rr + 0.12)]); } g.add(tube(pts, 0.07, 6), null, [0.08, 0.08, 0.09, 1]); }
  }
  g.put(box(1.86, 0.05, 1.85), [0, 1.31, -1.7], [0, 0, 0], 1, PRETO);
  g.put(rbox(1.98, 0.44, 0.08, 0.02), [0, 1.53, -2.62], [0, 0, 0], 1, cor, MAT.LISO);
  for (const s of [-1, 1]) M.cromoG.add(tube([[s * 0.92, 1.73, -0.86], [s * 0.9, 2.13, -0.96], [s * 0.6, 2.21, -0.99]], 0.04, 10), null, [...CROMO, 1]);
  M.cromoG.put(cylinder(0.04, 0.04, 1.2, 10), [0, 2.21, -0.99], [0, 0, Math.PI / 2], 1, CROMO);
  grade(M, g, 0.98, C.frente(0, 0.98) - 0.005, 0.82, 0.32, { tipo: 'barras' });
  para_choque(g, 0.67, 2.63, 2.0, 0.28, 0.22, [0.15, 0.15, 0.17]);
  for (const s of [-1, 1]) g.add(tube([[s * 0.5, 0.55, 2.76], [s * 0.5, 1.06, 2.83], [0, 1.11, 2.85]], 0.035, 8), null, [0.2, 0.2, 0.22, 1]);
  para_choque(g, 0.67, -2.68, 2.0, 0.24, 0.2, [0.15, 0.15, 0.17], { frente: false });
  placa(g, 2.76, 0.62); placa(g, -2.79, 0.66, 1, true);
  escapamento(M, -0.6, 0.45, -2.62, 0.05);
  for (const [x, z] of [[0.94, zf], [-0.94, zf], [0.94, zt], [-0.94, zt]]) M.roda(x, rr, z, rr, 0.34, z > 0, [0.55, 0.55, 0.58], 6);
  M.assentos.push([0.42, 0.88, 0.6, 'banco', pf[0], { braco: [-1.15, 0, -1.0, -0.9] }], [-0.42, 0.88, 0.6, 'banco', pf[1]], [0.5, 0.88, -0.3, 'banco', pt[0]], [0, 0.88, -0.3, 'banco', pt[0]], [-0.5, 0.88, -0.3, 'banco', pt[1]]);
  return M.fechar(g);
}

// ===================================================================== SUPERESPORTIVO (cunha baixa, portas tesoura, 2 lugares)
function esportivo(R, cor) {
  const M = new Montador(R, 'esportivo'), g = new Geo();
  const rf = 0.35, rt = 0.38, zf = 1.42, zt = -1.32;
  const C = new Corpo([
    [-2.28, 0.88, 0.32, 0.9], [-2.2, 0.95, 0.24, 0.98], [-1.5, 0.96, 0.2, 1.0], [-0.9, 0.93, 0.19, 1.0], [0.2, 0.82, 0.19, 0.99],
    [0.9, 0.76, 0.19, 0.98], [1.6, 0.66, 0.2, 0.96], [2.05, 0.56, 0.22, 0.92], [2.25, 0.44, 0.24, 0.84], [2.31, 0.34, 0.26, 0.74],
  ], 8);
  const pp = []; for (const s of [1, -1]) pp.push(porta(M, C, g, s, -0.5, 0.82, 0.3, 0.8, cor, { tesoura: true, macanetaY: 0.66 }));
  g.add(C.geo(cor, [[zf, rf], [zt, rt]], { escuroBaixo: 0.24, interior: [-1.25, 0.9], faixa: [0.07, 0.13, [0.95, 0.95, 0.95]] }));
  cabine(M, g, [[-1.3, 0.94, 0.74], [-1.0, 1.08, 0.7], [-0.45, 1.13, 0.68], [0.15, 1.1, 0.7], [0.95, 0.8, 0.85]], 0.8, cor, { colunaC: 0.09, colunaB: false, teto: PRETO });
  interior(g, [[0.34, 0.08, -0.25, 0.44], [-0.34, 0.08, -0.25, 0.44]], { painelZ: 0.55, painelY: 0.7, larg: 1.5, volanteX: 0.34, volanteY: 0.74, volanteZ: 0.3 }, M);
  for (let k = 0; k < 6; k++) g.put(box(0.9, 0.02, 0.05), [0, 0.94 - k * 0.012, -1.35 - k * 0.13], [0.1, 0, 0], 1, PRETO); // aletas do motor
  for (const s of [-1, 1]) {
    retrovisor(M, g, s * 0.86, 0.9, 0.42, cor);
    farol(M, g, s * 0.62, 0.5, 2.03, 0.46, 0.08, s * -0.38, s, { drl: 'linha' });
    M.lanternaG.put(rbox(0.6, 0.05, 0.04, 0.02), [s * 0.5, 0.78, -2.26], [0, s * 0.12, 0], 1, [0.95, 0.06, 0.05]);
    g.put(rbox(0.36, 0.14, 0.06, 0.04), [s * 0.58, 0.32, 2.15], [0, 0, 0], 1, PRETO); // entradas de ar dianteiras
    // entrada de ar lateral grande, atrás da porta
    g.put(rbox(0.06, 0.24, 0.5, 0.05), [s * (C.x(-0.85, 0.55) - 0.01), 0.55, -0.85], [0, 0, 0], 1, PRETO);
    for (let k = 0; k < 4; k++) g.put(box(0.07, 0.015, 0.46), [s * (C.x(-0.85, 0.55) + 0.005), 0.46 + k * 0.06, -0.85], [0, 0, 0], 1, GRAFITE);
    saia(g, C, s, -0.95, 0.95, 0.2, [0.05, 0.05, 0.06]);
  }
  for (const s of [-1, 1]) g.put(rbox(0.05, 0.22, 0.12, 0.02), [s * 0.55, 1.0, -2.05], [0, 0, 0], 1, PRETO);
  g.put(rbox(1.84, 0.04, 0.34, 0.02), [0, 1.12, -2.08], [-0.08, 0, 0], 1, PRETO);
  for (const s of [-1, 1]) g.put(rbox(0.04, 0.16, 0.36, 0.01), [s * 0.92, 1.1, -2.08], [0, 0, 0], 1, cor);
  for (let k = 0; k < 7; k++) g.put(box(0.02, 0.15, 0.32), [-0.6 + k * 0.2, 0.26, -2.1], [0, 0, 0], 1, PRETO); // difusor
  escapamento(M, 0, 0.34, -2.25, 0.055, true);
  g.put(rbox(1.7, 0.05, 0.25, 0.02), [0, 0.2, 2.18], [0, 0, 0], 1, PRETO); // lâmina dianteira
  placa(g, -2.25, 0.5, 0.9, true);
  for (const [x, z, r] of [[0.99, zf, rf], [-0.99, zf, rf], [1.01, zt, rt], [-1.01, zt, rt]]) M.roda(x, r, z, r, z > 0 ? 0.27 : 0.33, z > 0, [0.12, 0.12, 0.13], 10, [0.95, 0.75, 0.1]);
  M.assentos.push([0.34, 0.06, -0.3, 'banco', pp[0]], [-0.34, 0.06, -0.3, 'banco', pp[1]]);
  return M.fechar(g);
}

// ===================================================================== MOTOS
// roda de moto: pneu redondo (toro) com cravos, aro fino, raios duplos e disco de freio perfurado
function rodaMotoGeo(r, w, aro, raios = 5) {
  const g = new Geo(), rt = w / 2;
  g.put(torus(r - rt, rt, 48, 16), [0, 0, 0], [0, 0, Math.PI / 2], [1, 1, 1], BORRACHA, MAT.BORRACHA);
  const ra = r - w * 0.95;
  g.put(torus(ra, 0.018, 40, 8), [0, 0, 0], [0, 0, Math.PI / 2], [1, 1, 1], aro, MAT.METAL);
  for (let k = 0; k < raios; k++) for (const d of [-0.14, 0.14]) {
    const a = (k / raios) * Math.PI * 2 + d;
    g.put(box(0.022, ra * 0.86, 0.03), [d * 0.15, Math.cos(a) * ra * 0.5, Math.sin(a) * ra * 0.5], [a, 0, 0], 1, aro, MAT.METAL);
  }
  g.put(cylinder(0.06, 0.06, w * 0.9, 18), [0, 0, 0], [0, 0, Math.PI / 2], 1, aro.map((c) => c * 0.8), MAT.METAL); // cubo
  for (const s of [-1, 1]) {
    g.put(cylinder(ra * 0.72, ra * 0.72, 0.008, 32), [s * w * 0.34, 0, 0], [0, 0, Math.PI / 2], 1, [0.62, 0.62, 0.64], MAT.METAL);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; g.put(cylinder(0.012, 0.012, 0.012, 6), [s * (w * 0.34 + 0.004), Math.cos(a) * ra * 0.55, Math.sin(a) * ra * 0.55], [0, 0, Math.PI / 2], 1, [0.2, 0.2, 0.22]); }
  }
  return g;
}
function rodaMoto(M, z, r, w, dianteira, aro) {
  const n = new Node('roda'); n.mesh = M.R.createMesh(rodaMotoGeo(r, w, aro), { rough: 0.5, metal: 0.45 });
  const piv = new Node('pivo_roda'); piv.at(0, r, z); piv.add(n); M.node.add(piv);
  M.rodas.push({ n, piv, dianteira, r, raios: 5, lado: 1 });
}
// peças comuns: garfo (com mesas), balança, quadro de alumínio, motor, guidão/semiguidão, pedaleiras
function motoChassi(M, g, { r, zf, zt, cabeca, pivo, garfo = CROMO, quadro = [0.55, 0.56, 0.58], guidao = 'alto' }) {
  // garfo inclinado: do eixo dianteiro até a mesa superior
  for (const s of [-1, 1]) {
    M.cromoG.add(tube([[s * 0.085, r, zf], [s * 0.085, cabeca[1] + 0.06, cabeca[2] + 0.02]], 0.026, 12), null, [...garfo, 1]);
    g.add(tube([[s * 0.085, r + 0.05, zf - 0.012], [s * 0.085, r + 0.28, zf - 0.1]], 0.036, 12), null, [0.12, 0.12, 0.13, 1]); // botas do garfo
    g.put(rbox(0.05, 0.12, 0.08, 0.015), [s * 0.085, r + 0.02, zf], [0, 0, 0], 1, [0.85, 0.12, 0.08]); // pinça
  }
  for (const dy of [-0.04, 0.12]) g.put(rbox(0.24, 0.035, 0.08, 0.012), [0, cabeca[1] + dy, cabeca[2] + 0.02 + dy * 0.4], [-0.42, 0, 0], 1, [0.2, 0.2, 0.22], MAT.METAL);
  // quadro duplo (vigas) da coluna de direção até o pivô da balança
  for (const s of [-1, 1]) g.add(tube([[s * 0.06, cabeca[1] - 0.02, cabeca[2]], [s * 0.15, cabeca[1] - 0.1, cabeca[2] - 0.25], [s * 0.15, pivo[1] + 0.12, pivo[2] + 0.05], [s * 0.12, pivo[1], pivo[2]]], 0.035, 10, null), null, [...quadro, 1]);
  // balança traseira (dupla) e amortecedor
  for (const s of [-1, 1]) g.add(tube([[s * 0.11, pivo[1], pivo[2]], [s * 0.1, r + 0.02, zt]], 0.03, 10), null, [...quadro, 1]);
  g.add(tube([[0, pivo[1] + 0.3, pivo[2] + 0.02], [0, pivo[1] - 0.02, pivo[2] - 0.2]], 0.028, 10), null, [0.12, 0.12, 0.13, 1]);
  M.cromoG.put(cylinder(0.075, 0.075, 0.008, 28), [0.075, r, zt], [0, 0, Math.PI / 2], 1, [0.6, 0.6, 0.62]);
  // motor: cárter, cilindros inclinados com aletas, tampa do alternador
  g.put(rbox(0.3, 0.26, 0.42, 0.06), [0, pivo[1] - 0.1, pivo[2] + 0.32], [0, 0, 0], 1, [0.18, 0.18, 0.2], MAT.METAL);
  g.put(rbox(0.26, 0.3, 0.2, 0.05), [0, pivo[1] + 0.12, pivo[2] + 0.45], [-0.5, 0, 0], 1, [0.3, 0.3, 0.32], MAT.METAL);
  for (let k = 0; k < 5; k++) g.put(box(0.3, 0.012, 0.22), [0, pivo[1] + 0.05 + k * 0.04, pivo[2] + 0.42 + k * 0.025], [-0.5, 0, 0], 1, [0.45, 0.45, 0.47], MAT.METAL);
  for (const s of [-1, 1]) g.put(cylinder(0.1, 0.1, 0.04, 22), [s * 0.16, pivo[1] - 0.08, pivo[2] + 0.28], [0, 0, Math.PI / 2], 1, [0.4, 0.4, 0.42], MAT.METAL);
  // pedaleiras (piloto e garupa)
  for (const s of [-1, 1]) { g.put(cylinder(0.014, 0.014, 0.1, 8), [s * 0.2, pivo[1] - 0.02, pivo[2] - 0.08], [0, 0, Math.PI / 2], 1, [0.6, 0.6, 0.62], MAT.METAL); g.put(cylinder(0.014, 0.014, 0.1, 8), [s * 0.2, pivo[1] + 0.08, pivo[2] - 0.42], [0, 0, Math.PI / 2], 1, [0.6, 0.6, 0.62], MAT.METAL); }
  // guidão: alto (naked) ou semiguidões baixos (esportiva), manoplas, manetes e espelhos
  const hy = guidao === 'alto' ? cabeca[1] + 0.2 : cabeca[1] + 0.13, hz = guidao === 'alto' ? cabeca[2] - 0.02 : cabeca[2] - 0.1;
  if (guidao === 'alto') g.add(tube([[-0.36, hy, hz - 0.05], [-0.2, hy - 0.02, hz], [0, hy - 0.04, hz + 0.02], [0.2, hy - 0.02, hz], [0.36, hy, hz - 0.05]], 0.016, 8), null, [0.2, 0.2, 0.22, 1]);
  for (const s of [-1, 1]) {
    if (guidao !== 'alto') g.add(tube([[s * 0.09, hy, hz], [s * 0.3, hy - 0.03, hz - 0.08]], 0.016, 8), null, [0.2, 0.2, 0.22, 1]);
    const mx = s * (guidao === 'alto' ? 0.36 : 0.3), my = guidao === 'alto' ? hy : hy - 0.03, mz = guidao === 'alto' ? hz - 0.05 : hz - 0.08;
    g.put(cylinder(0.024, 0.024, 0.12, 12), [mx + s * 0.03, my, mz], [0, 0, Math.PI / 2], 1, PRETO, MAT.BORRACHA);
    (M.maos ||= [null, null])[s > 0 ? 0 : 1] = [mx + s * 0.02, my, mz];
    g.add(tube([[mx - s * 0.05, my + 0.01, mz + 0.02], [mx + s * 0.04, my + 0.02, mz + 0.12]], 0.007, 4), null, [0.6, 0.6, 0.62, 1]);
  }
  return { hy, hz };
}
function lanternaMoto(M, g, z, y, larg = 0.16) {
  g.put(rbox(larg + 0.02, 0.06, 0.04, 0.02), [0, y, z + 0.005], [0.2, 0, 0], 1, PRETO);
  M.lanternaG.put(rbox(larg, 0.045, 0.02, 0.015), [0, y, z - 0.012], [0.2, 0, 0], 1, [0.9, 0.05, 0.04]);
}
function placaMoto(g, M, z, y, zSuporte, ySuporte) {
  g.add(tube([[0, ySuporte, zSuporte], [0, y + 0.06, z + 0.03]], 0.012, 6), null, [...PRETO, 1]); // suporte preso na rabeta
  g.put(rbox(0.2, 0.13, 0.012, 0.01), [0, y, z], [0.15, 0, 0], 1, [0.95, 0.95, 0.93]);
  g.put(box(0.2, 0.025, 0.014), [0, y + 0.05, z - 0.001], [0.15, 0, 0], 1, [0.1, 0.25, 0.65]);
  for (const s of [-1, 1]) g.put(rbox(0.04, 0.03, 0.03, 0.01), [s * 0.12, y + 0.07, z + 0.01], [0, 0, 0], 1, [0.95, 0.55, 0.1]); // piscas
}
// ---------- MOTO (naked/street, 2 lugares)
function moto(R, cor) {
  const M = new Montador(R, 'moto'), g = new Geo();
  const r = 0.31, zf = 0.7, zt = -0.66, cabeca = [0, 0.98, 0.46], pivo = [0, 0.48, -0.16];
  motoChassi(M, g, { r, zf, zt, cabeca, pivo, guidao: 'alto' });
  // tanque esculpido (loft), tampa e faixa
  g.put(loftZ(suave([[0.12, 0.11, 0.06, 0.94, 3, 0.06], [0.2, 0.18, 0.1, 0.96, 3, 0.1], [0.33, 0.19, 0.11, 0.99, 3, 0.11], [0.45, 0.13, 0.08, 0.99, 3, 0.09], [0.5, 0.07, 0.04, 0.97, 3, 0.05]], 6), 32), [0, 0, 0], [0, 0, 0], 1, (x, y) => (Math.abs(x) > 0.15 && y > 0.95 ? mix(cor, [1, 1, 1], 0.7) : cor), MAT.LISO);
  M.cromoG.put(cylinder(0.04, 0.04, 0.015, 16), [0, 1.1, 0.33], [0, 0, 0], 1, CROMO);
  // banco duplo com costura e rabeta curta
  g.put(loftZ(suave([[-0.62, 0.08, 0.03, 0.9, 4, 0.03], [-0.45, 0.13, 0.05, 0.9, 4, 0.04], [0.0, 0.14, 0.05, 0.88, 4, 0.04], [0.14, 0.11, 0.04, 0.9, 4, 0.03]], 5), 28), [0, 0, 0], [0, 0, 0], 1, [0.06, 0.055, 0.055], MAT.TECIDO);
  g.put(loftZ(suave([[-0.8, 0.04, 0.03, 0.84, 3, 0.03], [-0.66, 0.11, 0.06, 0.86, 3, 0.07], [-0.4, 0.13, 0.06, 0.82, 3, 0.08]], 5), 24), [0, 0, 0], [0, 0, 0], 1, cor, MAT.LISO);
  lanternaMoto(M, g, -0.8, 0.85);
  placaMoto(g, M, -0.86, 0.62, -0.72, 0.8);
  // para-lamas
  g.add(tube([[0, r + 0.12, zf + 0.24], [0, r + 0.2, zf + 0.06], [0, r + 0.18, zf - 0.14]], 0.03, 8, () => 0.03), null, [...cor, 1]);
  g.add(tube([[0, r + 0.16, zt - 0.05], [0, r + 0.2, zt + 0.15]], 0.025, 8), null, [...PRETO, 1]);
  // escapamento lateral
  M.cromoG.add(tube([[-0.1, pivo[1] + 0.05, pivo[2] + 0.5], [-0.16, pivo[1] - 0.18, pivo[2] + 0.3], [-0.18, pivo[1] - 0.12, pivo[2] - 0.1], [-0.18, pivo[1] + 0.02, pivo[2] - 0.35]], 0.032, 10), null, [...CROMO, 1]);
  g.put(cylinder(0.065, 0.055, 0.36, 18), [-0.19, pivo[1] + 0.07, pivo[2] - 0.48], [Math.PI / 2 - 0.3, 0, 0], 1, [0.2, 0.2, 0.22], MAT.METAL);
  // farol redondo, painel e piscas
  farol(M, g, 0, 1.0, 0.62, 0.2, 0.2, 0, 1, { redondo: true });
  g.put(cylinder(0.06, 0.06, 0.05, 18), [0, 1.18, 0.44], [-0.5, 0, 0], 1, PRETO);
  M.drlG.put(cylinder(0.045, 0.045, 0.01, 18), [0, 1.2, 0.46], [-0.5, 0, 0], 1, [0.3, 0.7, 1]);
  for (const s of [-1, 1]) g.put(rbox(0.05, 0.03, 0.04, 0.01), [s * 0.14, 0.98, 0.6], [0, 0, 0], 1, [0.95, 0.55, 0.1]);
  rodaMoto(M, zf, r, 0.12, true, CROMO); rodaMoto(M, zt, r, 0.15, false, CROMO);
  M.assentos.push([0, 0.55, 0.15, 'moto', undefined, { braco: [-0.5, -0.17, -1.05, 0] }], [0, 0.62, -0.35, 'moto']);
  return M.fechar(g);
}
// ---------- MOTO ESPORTIVA (carenada, 2 lugares, 100 km/h)
function motoesp(R, cor) {
  const M = new Montador(R, 'moto_esportiva'), g = new Geo();
  const r = 0.3, zf = 0.74, zt = -0.66, cabeca = [0, 0.9, 0.5], pivo = [0, 0.5, -0.14];
  motoChassi(M, g, { r, zf, zt, cabeca, pivo, garfo: [0.9, 0.72, 0.25], guidao: 'baixo' });
  const PR = [0.04, 0.04, 0.045];
  // carenagem inteira: bico pontudo na frente e laterais descendo até cobrir o motor (barriga preta embaixo)
  g.put(loftZ(suave([[-0.12, 0.15, 0.24, 0.64, 3, 0.18], [0.12, 0.2, 0.27, 0.64, 3, 0.27], [0.42, 0.205, 0.25, 0.67, 3, 0.26], [0.66, 0.16, 0.17, 0.74, 3, 0.12], [0.86, 0.09, 0.08, 0.78, 3, 0.07], [0.97, 0.03, 0.03, 0.78, 3, 0.02]], 6), 44), [0, 0, 0], [0, 0, 0], 1,
    (x, y, z) => (y < 0.45 ? PR : Math.abs(y - 0.58 - z * 0.12) < 0.018 ? [0.95, 0.95, 0.95] : Math.abs(x) < 0.03 && y > 0.82 ? [0.95, 0.95, 0.95] : cor), MAT.LISO);
  for (const s of [-1, 1]) { g.put(rbox(0.012, 0.1, 0.22, 0.04), [s * 0.205, 0.7, 0.35], [0.15, -s * 0.06, 0], 1, PR); for (let k = 0; k < 3; k++) g.put(box(0.014, 0.008, 0.2), [s * 0.207, 0.67 + k * 0.03, 0.35], [0.15, -s * 0.06, 0], 1, [0.25, 0.25, 0.27]); }
  // bolha (parabrisa) e faróis duplos afilados
  M.vidroG.put(loftZ(suave([[0.58, 0.14, 0.01, 1.0, 3, 0.01], [0.7, 0.13, 0.01, 0.96, 3, 0.01], [0.82, 0.1, 0.01, 0.92, 3, 0.01]], 4), 20), [0, 0, 0], [-0.0, 0, 0], 1, [0.15, 0.2, 0.25]);
  for (const s of [-1, 1]) { g.put(rbox(0.1, 0.045, 0.1, 0.02), [s * 0.07, 0.79, 0.88], [0.25, -s * 0.35, 0], 1, PR); M.farolG.put(rbox(0.08, 0.03, 0.02, 0.01), [s * 0.07, 0.795, 0.93], [0.25, -s * 0.35, 0], 1, [1, 1, 1]); M.drlG.put(box(0.08, 0.008, 0.01), [s * 0.07, 0.815, 0.93], [0.25, -s * 0.35, 0], 1, [1, 1, 1]); }
  // tanque largo, banco do piloto, banco do garupa e rabeta afilada que sobe
  g.put(loftZ(suave([[0.1, 0.13, 0.05, 0.9, 3, 0.06], [0.2, 0.2, 0.1, 0.93, 3, 0.12], [0.32, 0.2, 0.12, 0.95, 3, 0.14], [0.42, 0.15, 0.1, 0.93, 3, 0.12]], 6), 32), [0, 0, 0], [0, 0, 0], 1, cor, MAT.LISO);
  g.put(loftZ(suave([[-0.3, 0.1, 0.02, 0.88, 4, 0.03], [-0.1, 0.13, 0.03, 0.87, 4, 0.03], [0.1, 0.13, 0.03, 0.88, 4, 0.03]], 4), 24), [0, 0, 0], [0, 0, 0], 1, [0.05, 0.05, 0.055], MAT.TECIDO);
  g.put(loftZ(suave([[-0.86, 0.025, 0.02, 1.0, 3, 0.02], [-0.7, 0.08, 0.05, 0.98, 3, 0.08], [-0.45, 0.13, 0.05, 0.93, 3, 0.14], [-0.15, 0.15, 0.04, 0.86, 3, 0.2]], 6), 30), [0, 0, 0], [0, 0, 0], 1, (x, y) => (y > 1.0 ? PR : cor), MAT.LISO);
  g.put(rbox(0.16, 0.035, 0.24, 0.02), [0, 1.04, -0.62], [-0.18, 0, 0], 1, [0.05, 0.05, 0.055], MAT.TECIDO);
  lanternaMoto(M, g, -0.865, 0.99, 0.08);
  placaMoto(g, M, -0.78, 0.66, -0.7, 0.92);
  // escapamento curto embaixo (estilo racing) e ponteira
  M.cromoG.add(tube([[0, pivo[1] - 0.05, pivo[2] + 0.5], [0, pivo[1] - 0.2, pivo[2] + 0.3], [0.1, pivo[1] - 0.2, pivo[2] + 0.05]], 0.035, 10), null, [0.3, 0.3, 0.32, 1]);
  g.put(cylinder(0.07, 0.06, 0.3, 18), [0.17, pivo[1] - 0.12, pivo[2] - 0.1], [Math.PI / 2 - 0.15, 0, 0], 1, [0.15, 0.15, 0.17], MAT.METAL);
  M.cromoG.put(cylinder(0.05, 0.05, 0.02, 18), [0.17, pivo[1] - 0.1, pivo[2] - 0.26], [Math.PI / 2 - 0.15, 0, 0], 1, CROMO);
  // para-lama dianteiro
  g.add(tube([[0, r + 0.08, zf + 0.22], [0, r + 0.15, zf + 0.04], [0, r + 0.12, zf - 0.14]], 0.03, 8, () => 0.03), null, [...cor, 1]);
  rodaMoto(M, zf, r, 0.12, true, [0.12, 0.12, 0.13]); rodaMoto(M, zt, r, 0.18, false, [0.12, 0.12, 0.13]);
  M.assentos.push([0, 0.54, 0.2, 'moto', undefined, { braco: [-0.2, -0.37, -0.15, 0] }], [0, 0.72, -0.45, 'moto']);
  return M.fechar(g);
}

// ===================================================================== PATINETE (1 lugar, em pé)
function patinete(R, cor) {
  const M = new Montador(R, 'patinete'), g = new Geo();
  g.put(rbox(0.17, 0.05, 0.72, 0.02), [0, 0.12, -0.05], [0, 0, 0], 1, cor, MAT.LISO);
  g.put(box(0.15, 0.006, 0.6), [0, 0.148, -0.05], [0, 0, 0], 1, [0.12, 0.12, 0.13]);
  M.cromoG.add(tube([[0, 0.12, 0.32], [0, 0.18, 0.42], [0, 0.98, 0.38]], 0.025, 10), null, [...CROMO, 1]);
  M.cromoG.put(cylinder(0.018, 0.018, 0.5, 8), [0, 0.98, 0.38], [0, 0, Math.PI / 2], 1, CROMO);
  for (const s of [-1, 1]) g.put(cylinder(0.024, 0.024, 0.1, 8), [s * 0.22, 0.98, 0.38], [0, 0, Math.PI / 2], 1, PRETO);
  g.add(tube([[0, 0.12, -0.38], [0, 0.17, -0.48]], 0.02, 6), null, [...cor, 1]);
  M.farolG.put(cylinder(0.025, 0.025, 0.01, 10), [0, 0.86, 0.42], [Math.PI / 2, 0, 0], 1, [1, 1, 1]);
  M.roda(0, 0.09, 0.42, 0.09, 0.05, true, [0.6, 0.6, 0.62], 4); M.roda(0, 0.09, -0.45, 0.09, 0.05, false, [0.6, 0.6, 0.62], 4);
  M.assentos.push([0, 0.15, -0.02, 'pe']);
  return M.fechar(g);
}

// ===================================================================== HELICÓPTERO (4 lugares, 4 portas)
function heli(R, cor) {
  const M = new Montador(R, 'helicoptero'), g = new Geo();
  // fuselagem em duas partes: a parte de baixo da cabine (até a cintura) e o bloco do motor/cauda atrás;
  // a cabine de cima é toda de vidro (dá para ver quem está dentro), com teto e colunas
  const C = new Corpo([
    [-0.86, 1.28, 0.52, 0.86], [0.0, 1.28, 0.5, 0.87], [0.7, 1.28, 0.52, 0.86], [1.3, 1.24, 0.56, 0.82], [1.8, 1.14, 0.62, 0.72], [2.1, 1.0, 0.72, 0.56], [2.24, 0.88, 0.82, 0.34],
  ], 4);
  const T = new Corpo([[-1.8, 1.75, 1.15, 0.36], [-1.5, 2.05, 0.75, 0.62], [-1.15, 2.3, 0.56, 0.82], [-0.82, 2.33, 0.52, 0.87]], 4);
  const pf = [], pt = [];
  for (const s of [1, -1]) { pf.push(porta(M, C, g, s, 0.4, 1.45, 0.62, 1.27, cor, { macanetaY: 1.05, jan: [0.4, 1.45, 2.1] })); pt.push(porta(M, C, g, s, -0.78, 0.32, 0.6, 1.27, cor, { macanetaY: 1.05, jan: [-0.78, 0.32, 2.25] })); }
  g.add(C.geo(cor, [], { escuroBaixo: 0.78 }));
  g.add(T.geo(cor, [], { escuroBaixo: 0.8 }));
  for (const s of [-1, 1]) C.friso(g, s, [[-0.8, 1.15], [0.6, 1.12], [1.9, 1.02]], [0.95, 0.95, 0.95], 0.025);
  cabine(M, g, [[-0.82, 2.3, 0.84], [-0.5, 2.33, 0.84], [0.6, 2.31, 0.84], [1.25, 2.08, 0.8], [1.8, 1.66, 0.7], [2.14, 1.12, 0.48]], 1.27, cor, { colunaC: 0.05 });
  interior(g, [[0.36, 0.7, 0.8, 0.44], [-0.36, 0.7, 0.8, 0.44], [0.36, 0.72, -0.4, 0.44], [-0.36, 0.72, -0.4, 0.44]], { painelZ: 1.55, painelY: 1.25, larg: 1.2, volanteY: 1.46, volanteZ: 0.965 }, M);
  // cone de cauda, deriva, estabilizador e skid traseiro
  g.add(tube([[0, 1.6, -1.5], [0, 1.75, -3.0], [0, 1.9, -4.6], [0, 2.0, -5.2]], 0.3, 18, (t) => 0.32 - t * 0.2), null, [...cor, 1]);
  g.add(tube([[0, 1.62, -2.4], [0, 1.75, -3.6]], 0.02, 6), null, [0.95, 0.95, 0.95, 1]);
  g.put(rbox(0.06, 1.05, 0.55, 0.05), [0, 2.4, -5.05], [-0.35, 0, 0], 1, cor, MAT.LISO);
  g.put(rbox(1.3, 0.05, 0.38, 0.03), [0, 1.85, -4.4], [0, 0, 0], 1, cor, MAT.LISO);
  for (const s of [-1, 1]) g.put(rbox(0.04, 0.26, 0.3, 0.02), [s * 0.65, 1.9, -4.42], [0, 0, 0], 1, PRETO);
  g.add(tube([[0, 1.7, -4.9], [0, 1.35, -5.15]], 0.025, 6), null, [...PRETO, 1]);
  // capô do motor, entradas de ar, escapes e mastro
  // carenagem do motor aerodinâmica (gota) em cima da cabine
  g.put(loftZ(suave([[-1.55, 0.12, 0.08, 2.32, 3, 0.05], [-1.2, 0.36, 0.22, 2.36, 3, 0.1], [-0.4, 0.46, 0.3, 2.38, 3, 0.12], [0.3, 0.44, 0.24, 2.36, 3, 0.1], [0.75, 0.2, 0.06, 2.3, 3, 0.04]], 6), 36), [0, 0, 0], [0, 0, 0], 1, cor, MAT.LISO);
  // tubo de pitot, antenas e farol de busca
  M.cromoG.add(tube([[0.25, 1.25, 2.05], [0.25, 1.25, 2.45]], 0.012, 6), null, [...CROMO, 1]);
  for (const [x, z] of [[0, -1.3], [0.2, 0.5]]) g.add(tube([[x, 2.3, z], [x, 2.55, z - 0.12]], 0.008, 4), null, [...PRETO, 1]);
  g.put(cylinder(0.1, 0.12, 0.14, 16), [0.35, 0.62, 1.55], [Math.PI / 2 + 0.4, 0, 0], 1, [0.2, 0.2, 0.22], MAT.METAL);
  for (const s of [-1, 1]) { g.put(rbox(0.05, 0.22, 0.4, 0.04), [s * 0.45, 2.45, -0.1], [0, 0, 0], 1, PRETO); for (let k = 0; k < 4; k++) g.put(box(0.06, 0.012, 0.36), [s * 0.47, 2.37 + k * 0.05, -0.1], [0, 0, 0], 1, GRAFITE); }
  for (const s of [-1, 1]) M.cromoG.put(cylinder(0.08, 0.07, 0.3, 14), [s * 0.28, 2.45, -1.45], [Math.PI / 2 + 0.3, 0, 0], 1, [0.35, 0.35, 0.37]);
  M.cromoG.put(cylinder(0.09, 0.11, 0.45, 16), [0, 2.85, -0.2], [0, 0, 0], 1, [0.45, 0.45, 0.47]);
  // esquis com suportes
  for (const s of [-1, 1]) {
    g.add(tube([[s * 0.95, 0.06, -1.5], [s * 0.95, 0.05, 1.4], [s * 0.95, 0.12, 1.75], [s * 0.95, 0.3, 1.9]], 0.05, 10), null, [0.25, 0.25, 0.27, 1]);
    for (const z of [-0.8, 0.9]) g.add(tube([[s * 0.95, 0.06, z], [s * 0.85, 0.4, z], [s * 0.5, 0.72, z]], 0.045, 8), null, [0.25, 0.25, 0.27, 1]);
    g.put(rbox(0.3, 0.06, 0.5, 0.02), [s * 0.95, 0.42, 0.2], [0, 0, 0], 1, [0.2, 0.2, 0.22]); // degrau
  }
  // luzes: farol de pouso embaixo do nariz, anticolisão vermelha piscante e posição verde/vermelha
  M.farolG.put(cylinder(0.08, 0.08, 0.02, 14), [0, 0.88, 2.05], [Math.PI / 2 + 0.6, 0, 0], 1, [1, 1, 1]);
  M.lanternaG.put(sphere(0.07, 10, 8), [0, 2.88, -0.9], [0, 0, 0], 1, [1, 0.1, 0.05]);
  M.lanternaG.put(sphere(0.05, 10, 8), [0, 2.95, -5.25], [0, 0, 0], 1, [1, 0.1, 0.05]);
  M.drlG.put(sphere(0.045, 8, 6), [0.86, 1.6, 0.2], [0, 0, 0], 1, [0.2, 1, 0.3]);
  M.lanternaG.put(sphere(0.045, 8, 6), [-0.86, 1.6, 0.2], [0, 0, 0], 1, [1, 0.1, 0.05]);
  // rotor principal: cubo, 4 pás com ponta pintada (gira no eixo y)
  const rg = new Geo();
  rg.put(cylinder(0.2, 0.24, 0.16, 24), [0, 0, 0], [0, 0, 0], 1, [0.3, 0.3, 0.32], MAT.METAL);
  rg.put(cylinder(0.34, 0.34, 0.06, 28), [0, -0.22, 0], [0, 0, 0], 1, [0.55, 0.55, 0.57], MAT.METAL); // prato oscilante
  rg.put(sphere(0.12, 12, 8), [0, 0.1, 0], [0, 0, 0], 1, [0.4, 0.4, 0.42], MAT.METAL);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    rg.put(rbox(0.3, 0.06, 0.14, 0.02), [Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [0, -a, 0], 1, [0.35, 0.35, 0.37], MAT.METAL);
    // pá inteira (perfil de aerofólio: borda de ataque grossa e de fuga fina), com a ponta amarela
    { const L = 4.1;
      const blade = new Geo(); blade.put(rbox(L, 0.03, 0.27, 0.013, 3), [0, 0, 0], [0, 0, 0], 1, [0.1, 0.1, 0.11]);
      blade.put(rbox(0.36, 0.032, 0.272, 0.013, 3), [L / 2 - 0.18, 0.001, 0], [0, 0, 0], 1, [0.95, 0.8, 0.1]);
      rg.put(blade, [Math.cos(a) * (0.45 + L / 2), -0.04, Math.sin(a) * (0.45 + L / 2)], [0, -a, 0.03], 1); }
    rg.put(cylinder(0.05, 0.05, 0.3, 10), [Math.cos(a) * 0.2, 0.12, Math.sin(a) * 0.2], [0, 0, 0], 1, [0.5, 0.5, 0.52], MAT.METAL); // haste do passo
  }
  const rotor = new Node('rotor'); rotor.mesh = R.createMesh(rg, { rough: 0.4, metal: 0.4 }); rotor.at(0, 3.1, -0.2); M.node.add(rotor);
  // disco borrado (aparece girando rápido)
  const dg = new Geo(); dg.put(cylinder(4.6, 4.6, 0.01, 56, true), [0, 0, 0], [0, 0, 0], 1, [0.1, 0.1, 0.11]);
  const disco = new Node('rotor_disco'); disco.mesh = R.createMesh(dg, { opacity: 0.12, castShadow: false, doubleSide: true }); disco.at(0, 3.08, -0.2); disco.visible = false; M.node.add(disco);
  const tg = new Geo(); tg.put(cylinder(0.08, 0.08, 0.12, 12), [0, 0, 0], [0, 0, Math.PI / 2], 1, [0.3, 0.3, 0.32], MAT.METAL);
  for (let k = 0; k < 2; k++) tg.put(box(0.03, 0.62, 0.1), [0.04, 0, 0], [k * Math.PI / 2, 0, 0], 1, k ? [0.95, 0.8, 0.1] : [0.12, 0.12, 0.13]);
  const cauda = new Node('rotor_cauda'); cauda.mesh = R.createMesh(tg, { rough: 0.4, metal: 0.4 }); cauda.at(0.12, 2.55, -5.1); M.node.add(cauda);
  M.rotores.push({ n: rotor, eixo: 'y', vel: 26, disco }, { n: cauda, eixo: 'x', vel: 90 });
  M.assentos.push([0.36, 0.7, 0.85, 'banco', pf[0], { braco: [-1.15, 0, -1.0, -0.9] }], [-0.36, 0.7, 0.85, 'banco', pf[1]], [0.36, 0.72, -0.35, 'banco', pt[0]], [-0.36, 0.72, -0.35, 'banco', pt[1]]);
  return M.fechar(g, { rough: 0.3 });
}

// ===================================================================== SUPERESPORTIVO (modelo realista importado)
// "Car Concept" (Khronos glTF Sample Assets, CC-BY 4.0; base em domínio público de Unity Fan). Sem texturas: cada
// material vira uma cor (a pintura principal é a cor do jogador). Portas e rodas separadas para abrir e girar.
let carroCache = null;
function carroDecodificar() {
  if (carroCache) return carroCache;
  const bin = atob(CARRO_DADOS), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const out = {};
  for (const [k, G] of Object.entries(CARRO_META.grupos)) {
    let o = G.off;
    const P = new Int16Array(u8.buffer.slice(o, o + G.nv * 6)); o += G.nv * 6;
    const N = new Int8Array(u8.buffer.slice(o, o + G.nv * 3)); o += G.nv * 3;
    const C = new Uint8Array(u8.buffer.slice(o, o + G.nv)); o += G.nv; if (o % 2) o++;
    const I = new Uint16Array(u8.buffer.slice(o, o + G.ni * 2));
    out[k] = { P, N, C, I, nv: G.nv };
  }
  return (carroCache = out);
}
function carroGeo(G, pal, espelho = false) {
  const g = new Geo(), q = 1 / CARRO_META.q, sx = espelho ? -1 : 1;
  for (let v = 0; v < G.nv; v++) {
    g.p.push(G.P[v * 3] * q * sx, G.P[v * 3 + 1] * q, G.P[v * 3 + 2] * q);
    g.n.push(G.N[v * 3] / 127 * sx, G.N[v * 3 + 1] / 127, G.N[v * 3 + 2] / 127);
    const [c, m] = pal[G.C[v]] || pal[5]; g.c.push(c[0], c[1], c[2], 1); g.u.push(0, 0, m, 0);
  }
  for (let k = 0; k < G.I.length; k += 3) { if (espelho) g.i.push(G.I[k], G.I[k + 2], G.I[k + 1]); else g.i.push(G.I[k], G.I[k + 1], G.I[k + 2]); }
  return g;
}
function esportivoReal(R, cor) {
  const M = new Montador(R, 'esportivo'), D = carroDecodificar();
  const L = MAT.LISO, MT = MAT.METAL;
  const pal = {
    1: [cor, L], 2: [[0.05, 0.05, 0.06], L], 3: [[0.05, 0.07, 0.09], L], 4: [[0.1, 0.1, 0.11], MT], 5: [[0.08, 0.08, 0.09], L], 6: [[0.045, 0.045, 0.05], MAT.TECIDO],
    7: [mix(cor, PRETO, 0.35), MAT.TECIDO], 8: [[0.55, 0.56, 0.58], MT], 9: [[0.92, 0.92, 0.9], L], 10: [[0.95, 0.55, 0.12], L], 11: [[0.7, 0.04, 0.03], L],
    12: [[0.9, 0.92, 0.95], MT], 13: [[0.82, 0.84, 0.87], MT], 14: [[0.82, 0.12, 0.08], L], 15: [[0.45, 0.45, 0.47], MT], 16: [[0.045, 0.045, 0.05], MAT.BORRACHA],
    17: [[0.78, 0.8, 0.83], MT], 18: [[0.08, 0.08, 0.09], MT],
  };
  const g = carroGeo(D.corpo, pal);
  g.add(carroGeo(D.farol, pal));
  M.vidroG.add(carroGeo(D.vidro, pal));
  M.lanternaG.add(carroGeo(D.lanterna, pal));
  M.farolG.add(carroGeo(D.farol, pal));
  // portas: dobradiça na frente (posição do nó original), abrem para fora
  for (const [lado, s] of [['L', 1], ['R', -1]]) {
    const pp = CARRO_META.portas[lado], piv = new Node('porta'); piv.at(pp[0], pp[1], pp[2]); M.node.add(piv);
    const n = new Node('folha_porta'); n.mesh = R.createMesh(carroGeo(D['porta' + lado], pal), { rough: 0.24, metal: 0.35 }); piv.add(n);
    const v = new Node('vidro_porta'); v.mesh = R.createMesh(carroGeo(D['portaVidro' + lado], pal), { opacity: 0.45, rough: 0.03, metal: 0.3, castShadow: false, doubleSide: true }); piv.add(v);
    M.portas.push({ piv, eixo: 'y', abre: -s * 1.0, lado: s, fora: [s * 1.95, 0.25], t: -9, aberta: 0 });
  }
  // rodas: a dianteira esquerda é o molde (espelhada para o lado direito)
  const mL = R.createMesh(carroGeo(D.roda, pal), { rough: 0.45, metal: 0.5 }), mR = R.createMesh(carroGeo(D.roda, pal, true), { rough: 0.45, metal: 0.5 });
  for (const [k, pos] of Object.entries(CARRO_META.rodas)) {
    const n = new Node('roda'); n.mesh = pos[0] > 0 ? mL : mR;
    const piv = new Node('pivo_roda'); piv.at(pos[0], pos[1], pos[2]); piv.add(n); M.node.add(piv);
    M.rodas.push({ n, piv, dianteira: pos[2] > 0, r: pos[1], raios: 10, lado: Math.sign(pos[0]) });
  }
  const vg = new Geo(); interior(vg, [], { painelZ: 2, painelY: -5, larg: 0.01, volanteX: 0, volanteY: 0.82, volanteZ: 0.415 }, M);
  vg.add(tube([[0, 0.8, 0.45], [0, 0.7, 0.85]], 0.03, 8), null, [...GRAFITE, 1]); // coluna de direção até o painel
  g.add(vg);
  M.assentos.push([0, 0.06, 0.3, 'banco', 0, { braco: [-1.15, 0, -1.0, -0.9] }], [-0.45, 0.06, -0.25, 'banco', 1]);
  return M.fechar(g);
}

const FAB = { patinete, moto, motoesp, carro, som, caminhonete, esportivo: esportivoReal, heli };
export function modeloVeiculo(R, tipo, cor) { return (FAB[tipo] || patinete)(R, cor || [0.7, 0.1, 0.1]); }
// círculos de colisão no plano (frente/trás), em coordenadas do veículo
export function circulosVeiculo(tipo) {
  const v = VEICULOS[tipo] || VEICULOS.patinete;
  if (tipo === 'heli') return [[0, 1.2, 1.0], [0, -0.4, 1.0], [0, -2.6, 0.45], [0, -4.4, 0.45]];
  const r = v.larg / 2 + 0.05, m = Math.max(0, v.comp / 2 - r);
  return m > 0.05 ? [[0, m, r], [0, 0, r], [0, -m, r]] : [[0, 0, r]];
}
// anima as portas (0 = fechada, 1 = aberta) e as hélices; chamado a cada quadro
export function animarVeiculo(m, dt, agora, rotorLigado = 0) {
  for (const P of m.portas || []) {
    const t = (agora - P.t) / 1000; // abre em 0,3 s, fica aberta até 0,9 s, fecha até 1,25 s
    const alvo = t < 0 ? 0 : t < 0.3 ? t / 0.3 : t < 0.9 ? 1 : t < 1.25 ? 1 - (t - 0.9) / 0.35 : 0;
    const k = alvo * alvo * (3 - 2 * alvo);
    P.aberta = k;
    if (P.eixo === 'x') P.piv.rot(k * P.abre, -P.lado * k * 0.18, 0); else P.piv.rot(0, k * P.abre, 0);
  }
  for (const r of m.rotores || []) {
    r.giroVel = (r.giroVel || 0) + ((rotorLigado ? r.vel : 0) - (r.giroVel || 0)) * Math.min(1, dt * (rotorLigado ? 0.6 : 0.35));
    r.ang = ((r.ang || 0) + r.giroVel * dt) % (Math.PI * 2);
    if (r.eixo === 'y') r.n.rot(0, r.ang, 0); else r.n.rot(r.ang, 0, 0);
    if (r.disco) r.disco.visible = r.giroVel > r.vel * 0.55;
  }
}
// abre a porta do lugar (para entrar ou sair)
export function abrirPortaDoLugar(m, lugar, agora) {
  const a = m.assentos?.[lugar]; const P = a && a[4] !== undefined ? m.portas[a[4]] : null;
  if (P && agora - P.t > 1250) P.t = agora;
  return P;
}
