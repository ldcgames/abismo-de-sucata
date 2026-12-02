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
  const g = new Geo(); aro = aro.map((c) => c * 0.78);
  g.put(cylinder(r * 0.97, r * 0.97, w * 0.86, 36), [0, 0, 0], [0, 0, Math.PI / 2], 1, BORRACHA, MAT.BORRACHA);
  for (const s of [-1, 1]) g.put(torus(r - w * 0.14, w * 0.15, 36, 10), [s * w * 0.36, 0, 0], [0, 0, Math.PI / 2], 1, BORRACHA, MAT.BORRACHA);
  // cravos da banda em zigue-zague
  for (let k = 0; k < 30; k++) { const a = (k / 30) * Math.PI * 2, o = (k % 2 ? 0.16 : -0.16) * w; g.put(box(w * 0.34, 0.014, 0.06), [o, Math.cos(a) * (r - 0.002), Math.sin(a) * (r - 0.002)], [a, k % 2 ? 0.35 : -0.35, 0], 1, PRETO, MAT.BORRACHA); }
  const ra = r * 0.66;
  for (const s of [-1, 1]) {
    const x = s * w * 0.4;
    g.put(cylinder(ra, ra, 0.03, 30), [x, 0, 0], [0, 0, Math.PI / 2], 1, aro.map((c) => c * 0.35), MAT.LISO); // fundo escuro do aro
    g.put(torus(ra, 0.03, 30, 8), [x + s * 0.02, 0, 0], [0, 0, Math.PI / 2], 1, aro, MAT.LISO); // borda polida
    g.put(torus(ra * 0.93, 0.012, 30, 6), [x + s * 0.03, 0, 0], [0, 0, Math.PI / 2], 1, aro.map((c) => c * 0.7), MAT.LISO);
    for (let k = 0; k < raios; k++) {
      const a = (k / raios) * Math.PI * 2;
      for (const d of [-0.11, 0.11]) g.put(box(0.035, ra * 0.82, 0.05), [x + s * 0.035, Math.cos(a + d) * ra * 0.52, Math.sin(a + d) * ra * 0.52], [a + d, 0, 0], 1, aro, MAT.LISO);
    }
    g.put(cylinder(ra * 0.26, ra * 0.3, 0.06, 18), [x + s * 0.045, 0, 0], [0, 0, Math.PI / 2], 1, aro.map((c) => c * 0.85), MAT.LISO);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.put(cylinder(0.012, 0.012, 0.03, 6), [x + s * 0.075, Math.cos(a) * ra * 0.16, Math.sin(a) * ra * 0.16], [0, 0, Math.PI / 2], 1, [0.5, 0.5, 0.52], MAT.LISO); }
    g.put(sphere(ra * 0.09, 10, 6), [x + s * 0.08, 0, 0], [0, 0, 0], 1, [0.1, 0.1, 0.12], MAT.LISO);
  }
  // disco de freio ventilado + pinça
  g.put(cylinder(ra * 0.82, ra * 0.82, 0.03, 26), [w * 0.2, 0, 0], [0, 0, Math.PI / 2], 1, [0.42, 0.42, 0.44], MAT.LISO);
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
    if (this.vidroG.vcount) { const v = new Node('vidros'); v.mesh = this.R.createMesh(this.vidroG, { opacity: 0.64, rough: 0.03, metal: 0.4, castShadow: false, doubleSide: true }); this.node.add(v); }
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
    this.perfil = perfil; this.n = n;
    this.aneis = suave(perfil.map(([z, top, bot, a]) => [z, a, (top - bot) / 2, (top + bot) / 2, n]), 8);
    this.z0 = this.aneis[0][0]; this.z1 = this.aneis[this.aneis.length - 1][0];
    this.cavidades = []; // [{s, z0, z1, y0, y1}] — lata por baixo da porta pintada de forro (aparece quando a porta abre)
    this.arcos = []; this.flare = 0.06; this.ombro = 0; // para-lama saltado sobre cada roda e vinco do ombro
  }
  rodas(arcos, flare = 0.06, ombro = 0.012) { this.arcos = arcos; this.flare = flare; this.ombro = ombro; return this; }
  // quanto a lateral "sai" além da seção básica: bolha do para-lama sobre a roda + vinco na linha do ombro
  fator(z, y) {
    let f = 1;
    for (const [zw, r] of this.arcos) {
      const gz = Math.exp(-(((z - zw) / (r * 1.55)) ** 2)), gy = Math.max(0, 1 - Math.abs(y - r * 1.25) / (r * 1.35));
      f += this.flare * gz * gy * gy * (3 - 2 * gy);
    }
    if (this.ombro) { const [, , bt, yc] = this.secao(z), ys = yc + bt * 0.45, ponta = clamp01(Math.min(z - this.z0, this.z1 - z) / 0.3); f += this.ombro * ponta * ponta * (3 - 2 * ponta) * Math.exp(-(((y - ys) / 0.05) ** 2)); } // o vinco some nas pontas
    return f;
  }
  secao(z) {
    const A = this.aneis; if (z <= A[0][0]) return A[0]; if (z >= A[A.length - 1][0]) return A[A.length - 1];
    let i = 0; while (A[i + 1][0] < z) i++;
    const a = A[i], b = A[i + 1], t = (z - a[0]) / ((b[0] - a[0]) || 1);
    return a.map((v, k) => v + (b[k] - v) * t);
  }
  // x da lateral na altura y (0 se fora da seção)
  x(z, y) { const [, a, bt, yc, n, bb = bt] = this.secao(z); const t = clamp01(Math.abs((y - yc) / (y > yc ? bt : bb))); return a * Math.pow(1 - Math.pow(t, n), 1 / n) * this.fator(z, y); }
  topo(z) { const [, , bt, yc] = this.secao(z); return yc + bt; }
  // z da superfície da frente (ou de trás) no ponto (x, y): onde o farol/lanterna encosta na lata, sem flutuar
  dentroLata(x, y, z) { const S = this.secao(z); return Math.abs(y - S[3]) <= (y > S[3] ? S[2] : (S[5] ?? S[2])) && this.x(z, y) >= Math.abs(x); }
  // varre de 1 em 1 cm e refina por bisseção (antes era degrau de 4 mm: farol e grade ficavam serrilhados)
  frente(x, y) { for (let z = this.z1; z > this.z1 - 1.2; z -= 0.01) if (this.dentroLata(x, y, z)) { let a = z, b = z + 0.01; for (let k = 0; k < 18; k++) { const m = (a + b) / 2; if (this.dentroLata(x, y, m)) a = m; else b = m; } return a; } return this.z1; }
  tras(x, y) { for (let z = this.z0; z < this.z0 + 1.2; z += 0.01) if (this.dentroLata(x, y, z)) { let a = z, b = z - 0.01; for (let k = 0; k < 18; k++) { const m = (a + b) / 2; if (this.dentroLata(x, y, m)) a = m; else b = m; } return a; } return this.z0; }
  // ângulo para a peça ficar rente à curva da quina
  yawFrente(x, y) { const d = 0.08, a = this.frente(x - d, y), b = this.frente(x + d, y); return Math.atan2(-(b - a), 2 * d); }
  yawTras(x, y) { const d = 0.08, a = this.tras(x - d, y), b = this.tras(x + d, y); return Math.atan2(-(b - a), 2 * d); }
  meia(z) { return this.secao(z)[1]; }
  geo(cor, arcos, { escuroBaixo = 0, interior = null, faixa = null, tampa = false, corte = null } = {}) {
    const g = new Geo();
    const L = loftZ(this.aneis, 112); for (let k = 0; k < L.p.length; k += 3) L.p[k] *= this.fator(L.p[k + 2], L.p[k + 1]); L.recomputeNormals();
    if (arcos.length) { // recorta o vão da roda: vértices dentro do arco são empurrados até a borda (corte redondo, sem serrilhado)
      const RA = 0.075, dentro = new Uint8Array(L.p.length / 3);
      for (let v = 0; v < L.p.length; v += 3) {
        const x = L.p[v], y = L.p[v + 1], z = L.p[v + 2]; if (Math.abs(x) < 0.25) continue;
        for (const [zw, r] of arcos) {
          const dz = z - zw, dy = y - r, d = Math.hypot(dz, dy), R = r + RA; if (d >= R) continue;
          const k = R / (d || 1e-6), nz = dy < 0 ? zw + Math.sign(dz || 1) * R : zw + dz * k, ny = dy < 0 ? y : r + dy * k;
          L.p[v + 2] = nz; L.p[v + 1] = ny; L.p[v] = Math.sign(x) * this.x(nz, ny); dentro[v / 3] = 1; break;
        }
      }
      const I = [];
      for (let t = 0; t < L.i.length; t += 3) { const a = L.i[t], b = L.i[t + 1], c = L.i[t + 2]; if (dentro[a] && dentro[b] && dentro[c]) continue; I.push(a, b, c); }
      L.i = I; L.recomputeNormals();
    }
    if (corte !== null) { const I = []; for (let t = 0; t < L.i.length; t += 3) { if (L.p[L.i[t] * 3 + 2] < corte && L.p[L.i[t + 1] * 3 + 2] < corte && L.p[L.i[t + 2] * 3 + 2] < corte) continue; I.push(L.i[t], L.i[t + 1], L.i[t + 2]); } L.i = I; } // parte coberta pela caçamba
    g.put(L, [0, 0, 0], [0, 0, 0], 1, (x, y, z) => {
      // caixa de roda: por dentro do arco é escuro (o "buraco" da roda) e a borda tem um friso preto
      for (const C of this.cavidades) if (Math.sign(x) === C.s && z > C.z0 - 0.01 && z < C.z1 + 0.01 && y > C.y0 - 0.01 && y < C.y1 + 0.02) return FORRO;
      if (interior && z > interior[0] && z < interior[1] && y > this.topo(z) - 0.04 && Math.abs(x) < (interior[2] ? this.x(z, Math.min(interior[2], this.topo(z) - 0.01) - 0.015) - 0.035 : this.meia(z) * 0.82)) return FORRO;
      if (tampa && z > this.z0 + 0.14 && y > this.topo(z) - 0.03 && Math.abs(x) < this.x(z, this.topo(z) - 0.03) - 0.06) return [0.07, 0.07, 0.075]; // capota marítima
      if (escuroBaixo && y < escuroBaixo) return mix(cor, PRETO, 0.6);
      if (faixa && Math.abs(x) > faixa[0] && Math.abs(x) < faixa[1] && y > this.topo(z) - 0.12) return faixa[2];
      return cor;
    }, MAT.LISO);
    // caixas de roda: friso preto na borda do vão e a caixa (meio cilindro escuro) por dentro
    for (const [zw, r] of arcos) for (const s of [-1, 1]) {
      const NA = 64, an0 = -0.25, an1 = Math.PI + 0.25, R0 = r + 0.075, R1 = r + 0.12;
      let b = g.vcount;
      for (let i = 0; i <= NA; i++) for (const rr of [R0, R1]) {
        const a = an0 + (an1 - an0) * (i / NA), z = zw + Math.cos(a) * rr, y = r + Math.sin(a) * rr;
        g.p.push(s * (this.x(z, Math.max(y, 0.05)) + 0.004), y, z); g.n.push(s, 0, 0); g.u.push(0, 0, MAT.BORRACHA, 0); g.c.push(0.03, 0.03, 0.033, 1);
      }
      for (let i = 0; i < NA; i++) { const a = b + i * 2; if (s < 0) g.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else g.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      // caixa: superfície cilíndrica do lado de fora até o meio do carro, visível pelos dois lados
      b = g.vcount; const xin = s * Math.max(0.2, this.meia(zw) * 0.45);
      for (let i = 0; i <= NA; i++) {
        const a = an0 + (an1 - an0) * (i / NA), z = zw + Math.cos(a) * (r + 0.075), y = r + Math.sin(a) * (r + 0.075);
        for (const x of [s * (this.x(z, Math.max(y, 0.05)) + 0.002), xin]) { g.p.push(x, y, z); g.n.push(0, -Math.sin(a), -Math.cos(a)); g.u.push(0, 0, 0, 0); g.c.push(0.02, 0.02, 0.022, 1); }
      }
      for (let i = 0; i < NA; i++) { const a = b + i * 2; g.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    return g;
  }
  // friso (linha fina) acompanhando a lata, de (z0,y0) a (z1,y1)
  friso(g, s, pts, cor = PRETO, r = 0.008) { g.add(tube(pts.map(([z, y]) => [s * (this.x(z, y) + 0.004), y, z]), r, 4), null, [...cor, 1]); }
}

// caçamba de picape: um segundo corpo, com a mesma planta da carroceria atrás de zCorte, só que mais alto (até 'topo').
// A lateral continua a da lata (sem degrau nem caixote por cima) e a frente fechada vira a parede atrás da cabine.
function cacamba(C, zCorte, topo, arcos) {
  const P = C.perfil, i = P.findIndex((r) => r[0] >= zCorte), A = P[i - 1], B = P[i], t = (zCorte - A[0]) / (B[0] - A[0]);
  const corte = A.map((v, k) => v + (B[k] - v) * t); corte[0] = zCorte;
  const dy = topo - corte[1], aneis = [...P.slice(0, i).filter((r) => r[0] < zCorte - 0.06), corte].map(([z, tp, b, a], k) => [k === 0 ? z - 0.012 : z, tp + dy, b - 0.004, a + 0.016]); // 1,6 cm mais larga: a lata de baixo não fura
  return new Corpo(aneis, C.n).rodas(arcos, C.flare, C.ombro);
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
  d.put(rbox(0.03, 0.035, 0.17, 0.012), P(mz + 0.08, mY, false).map((v, k) => v + (k === 0 ? s * 0.012 : 0)), [0, 0, 0], 1, CROMO, MAT.LISO);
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
  return [s * (spow(c, e) * a + c * 0.006), yc + spow(sn, e) * bt + sn * 0.006, z];
}
// cabine: vidro fumê + teto + colunas pintadas; perfil: [[z, alturaDoTopo, meiaLargura], ...] de trás para a frente; base = cintura
// faixa de uma loft só entre os ângulos a0..a1 (0 = lado +x na cintura, π/2 = topo), um pouco para fora (off)
function loftArco(aneis, seg, a0, a1, off = 0) {
  const g = new Geo(), N = aneis.length;
  for (let i = 0; i < N; i++) {
    const [z, a, bt, yc, n = 2, bb = bt] = aneis[i], e = 2 / n;
    for (let j = 0; j <= seg; j++) {
      const ang = a0 + (a1 - a0) * (j / seg), c = Math.cos(ang), sn = Math.sin(ang);
      g.p.push(spow(c, e) * a + c * off, yc + spow(sn, e) * (sn > 0 ? bt : bb) + sn * off, z); g.n.push(c, sn, 0); g.u.push(0, 0, 0, 0); g.c.push(1, 1, 1, 1);
    }
  }
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; g.i.push(a, a + 1, b, a + 1, b + 1, b); }
  g.recomputeNormals();
  return g;
}
// cabine: vidro fumê + teto + colunas. perfil: [[z, alturaDoTopo, meiaLargura], ...] de trás para a frente; base = cintura.
// Com o corpo (C), a largura do vidro na cintura é a da própria lata (o vidro nasce rente à carroceria, sem degrau),
// e o teto é a mesma superfície do vidro pintada (segue a curva, não fica "quadrado" para fora).
// superfície sobre o vidro: fn(u, v) -> [z, ang] no espaço da loft; vira para fora sozinha (testa contra a normal do anel)
function sobreVidro(an, s, fn, nu, nv, cor, off = 0.007, mat = MAT.LISO) {
  const g = new Geo();
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const [z, ang] = fn(i / nu, j / nv), p = vidroPontoOff(an, z, ang, s, off);
    g.p.push(...p); g.n.push(s * Math.cos(ang), Math.sin(ang), 0); g.u.push(0, 0, mat, 0); g.c.push(...cor, 1);
  }
  const P = (k) => g.p.slice(k * 3, k * 3 + 3), N = (k) => g.n.slice(k * 3, k * 3 + 3);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = a + nv + 1;
    for (const [x, y, z] of [[a, b, a + 1], [a + 1, b, b + 1]]) {
      const A = P(x), B = P(y), Cc = P(z), e1 = B.map((v, k) => v - A[k]), e2 = Cc.map((v, k) => v - A[k]);
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], n = N(x);
      if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0) g.i.push(x, y, z); else g.i.push(x, z, y);
    }
  }
  g.recomputeNormals();
  return g;
}
function vidroPontoOff(an, z, ang, s, off) {
  let i = 0; while (i < an.length - 2 && an[i + 1][0] < z) i++;
  const A = an[i], B = an[i + 1], t = clamp01((z - A[0]) / ((B[0] - A[0]) || 1)), r = A.map((v, k) => v + (B[k] - v) * t);
  const [, a, bt, yc, n] = r, e = 2 / n, c = Math.cos(ang), sn = Math.sin(ang);
  return [s * (spow(c, e) * a + c * off), yc + spow(sn, e) * bt + sn * off, z];
}
// cabine: vidro fumê inteiro + teto, colunas A/B/C e molduras pintados POR CIMA do vidro (mesma superfície, 7 mm para fora).
// perfil: [[z, alturaDoTopo, meiaLargura], ...] de trás para a frente; base = cintura. Com o corpo (C), a largura do vidro
// na cintura é a da própria lata: nada fica para fora da carroceria.
function cabine(M, g, perfil, base, cor, { colunaC = 0.07, colunaB = true, teto = null, C = null, aT = 0.98 } = {}) {
  // com o corpo: a base de cada anel acompanha a lata (capô/porta-malas mais baixos que a cintura) e a largura é a da lata ali
  const yb = (z) => (C ? Math.min(base, C.topo(z) - 0.012) : base);
  if (C) perfil = perfil.map(([z, top, a]) => [z, top, Math.max(0.2, C.x(z, yb(z) - 0.015) - 0.012)]);
  const an = suave(perfil.map(([z, top, a]) => [z, a, Math.max(0.02, top - yb(z)), yb(z), 3, 0.06]), 8);
  M.vidroG.put(loftZ(an, 64), [0, 0, 0], [0, 0, 0], 1, [0.04, 0.06, 0.08]);
  const hmax = Math.max(...perfil.map((q) => q[1]));
  const alto = perfil.filter(([, top]) => top > base + (hmax - base) * 0.9);
  if (alto.length < 2) return an;
  const z0 = alto[0][0], z1 = alto[alto.length - 1][0], fr = perfil[perfil.length - 1][0], tr = perfil[0][0];
  const corTeto = teto || cor, L = (a, b, t) => a + (b - a) * t; M.vidroAn = an;
  // teto: cobre o topo inteiro (os dois lados) e desce até a calha (aT)
  g.add(sobreVidro(an, 1, (u, v) => [L(z0 - 0.04, z1 + 0.05, u), L(aT, Math.PI - aT, v)], 30, 24, corTeto, 0.008));
  for (const s of [-1, 1]) {
    // calha/borracha preta entre o teto e as janelas laterais
    g.add(sobreVidro(an, s, (u, v) => [L(z0 - 0.02, z1 + 0.03, u), L(aT - 0.07, aT + 0.01, v)], 24, 2, PRETO, 0.0075));
    // coluna A: da base do para-brisa até a quina do teto (faixa larga em z, cor da lata)
    g.add(sobreVidro(an, s, (u, v) => { const zc = L(fr - 0.1, z1 + 0.02, u), w = L(0.11, 0.07, u); return [zc - w / 2 + w * v, L(0.0, aT + 0.02, u)]; }, 16, 3, cor, 0.0085));
    // coluna C (larga, inclinada)
    g.add(sobreVidro(an, s, (u, v) => { const zc = L(tr + 0.1, z0 - 0.02, u), w = L(colunaC * 3.2, colunaC * 1.6, u); return [zc - w / 2 + w * v, L(0.0, aT + 0.02, u)]; }, 16, 3, cor, 0.0085));
    // coluna B preta (entre as portas)
    if (colunaB) { const zm = (z0 + z1) / 2 - 0.1; g.add(sobreVidro(an, s, (u, v) => [zm - 0.04 + 0.08 * v, L(0.0, aT, u)], 8, 2, PRETO, 0.0085)); }
    // moldura de borracha preta em volta do para-brisa e do vidro de trás (logo depois das colunas)
    g.add(sobreVidro(an, s, (u, v) => { const zc = L(fr - 0.1, z1 + 0.02, u), w = L(0.11, 0.07, u); return [zc + w / 2 + 0.012 * v, L(0.0, aT + 0.02, u)]; }, 16, 1, PRETO, 0.008));
    // friso cromado da cintura
    { const pts = []; for (let k = 0; k <= 24; k++) pts.push(vidroPontoOff(an, L(tr + 0.14, fr - 0.16, k / 24), 0.0, s, 0.011)); g.add(tube(pts, 0.009, 5), null, [...CROMO, 1]); }
  }
  // moldura preta do para-brisa embaixo e em cima, do vidro traseiro em cima
  g.add(sobreVidro(an, 1, (u, v) => [L(z1 + 0.05, z1 + 0.075, v), L(aT - 0.02, Math.PI - aT + 0.02, u)], 24, 1, PRETO, 0.0082));
  g.add(sobreVidro(an, 1, (u, v) => [L(z0 - 0.065, z0 - 0.04, v), L(aT - 0.02, Math.PI - aT + 0.02, u)], 24, 1, PRETO, 0.0082));
  // faixa cerâmica preta na base do para-brisa (esconde o painel e casa o vidro com o capô) e embaixo do vidro traseiro
  g.add(sobreVidro(an, 1, (u, v) => [L(fr - 0.13, fr - 0.004, v), L(0.0, Math.PI, u)], 48, 4, [0.03, 0.03, 0.035], 0.0078));
  g.add(sobreVidro(an, 1, (u, v) => [L(tr + 0.004, tr + 0.16, v), L(0.0, Math.PI, u)], 48, 4, [0.03, 0.03, 0.035], 0.0078));
  // limpadores deitados no para-brisa (seguem a curva do vidro)
  for (const xs of [-0.32, 0.22]) {
    const pts = []; for (let k = 0; k <= 6; k++) { const t = k / 6, x = xs + t * 0.48, z = fr - 0.16 + t * 0.05; const hz = (() => { let lo = 0.05, hi = Math.PI / 2; for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (vidroPontoOff(an, z, m, 1, 0.014)[0] > Math.abs(x)) lo = m; else hi = m; } return lo; })(); const p = vidroPontoOff(an, z, hz, 1, 0.014); pts.push([x, p[1], z]); }
    M.cromoG.add(tube(pts, 0.008, 5), null, [...PRETO, 1]);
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
    g.put(sphere(h * 0.1, 10, 8), [p[0] + Math.sin(yaw) * 0.03, p[1], p[2] + Math.cos(yaw) * 0.03], [0, 0, 0], 1, [0.6, 0.65, 0.75], MAT.LISO);
  }
  M.vidroG.put(rbox(w * 1.02, h * 1.02, 0.03, Math.min(0.05, h * 0.4)), dz(0.03), rot, 1, [0.75, 0.8, 0.85]);
  const lx = (k) => [x + Math.cos(yaw) * k * s, 0, z - Math.sin(yaw) * k * s];
  if (drl === 'L') { const a = lx(-w * 0.1); M.drlG.put(box(w * 0.8, 0.018, 0.012), [a[0], y + h * 0.36, a[2] + Math.cos(yaw) * 0.015], rot, 1, [1, 1, 1]); const b = lx(w * 0.45); M.drlG.put(box(0.018, h * 0.55, 0.012), [b[0], y + h * 0.1, b[2] + Math.cos(yaw) * 0.015], rot, 1, [1, 1, 1]); }
  else if (drl === 'linha') M.drlG.put(box(w * 0.95, 0.016, 0.012), [x, y - h * 0.38, z + Math.cos(yaw) * 0.015], rot, 1, [1, 1, 1]);
}
// remendo na frente (lado = 1) ou na traseira (lado = -1) da carroceria: grade de pontos com z tirado da lata.
// forma: 'ret' (retângulo arredondado) ou 'elipse'; dz: quanto fica para fora da lata
function remendo(C, lado, x0, x1, y0, y1, dz, cor, { forma = 'ret', raio = 0.35, nx = 16, ny = 8, mat = MAT.LISO } = {}) {
  const g = new Geo(), dentro = (u, v) => { if (forma === 'elipse') return (u * 2 - 1) ** 2 + (v * 2 - 1) ** 2 <= 1.02; const rx = raio, ry = raio * (x1 - x0) / (y1 - y0); const cx = Math.min(u, 1 - u), cy = Math.min(v, 1 - v); return !(cx < rx && cy < ry && ((rx - cx) / rx) ** 2 + ((ry - cy) / ry) ** 2 > 1); };
  const zS = (x, y) => (lado > 0 ? C.frente(x, y) : C.tras(x, y));
  // ponto na lata + dz ao longo da normal (em quinas inclinadas o deslocamento só em z deixava a lata furar o remendo)
  const ponto = (x, y) => { const z = zS(x, y), h = 0.01, fx = (zS(x + h, y) - zS(x - h, y)) / (2 * h), fy = (zS(x, y + h) - zS(x, y - h)) / (2 * h); let nx = -fx * lado, ny = -fy * lado, nz = lado; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; return [x + nx * dz, y + ny * dz, z + nz * dz]; };
  const id = new Map();
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
    let u = i / nx, v = j / ny;
    { const uu = u * 2 - 1, vv = v * 2 - 1, m = Math.max(Math.abs(uu), Math.abs(vv)), pn = forma === 'elipse' ? 2 : 5, nr = Math.pow(Math.abs(uu) ** pn + Math.abs(vv) ** pn, 1 / pn); if (nr > 1e-6) { u = (uu * m / nr + 1) / 2; v = (vv * m / nr + 1) / 2; } }
    const x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * v;
    id.set(i * 100 + j, g.vcount); g.p.push(...ponto(x, y)); g.n.push(0, 0, lado); g.u.push(0, 0, mat, 0); g.c.push(...cor, 1);
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const a = id.get(i * 100 + j), b = id.get((i + 1) * 100 + j), c = id.get(i * 100 + j + 1), d = id.get((i + 1) * 100 + j + 1);
    if ((lado > 0) === (x1 > x0)) g.i.push(a, b, c, b, d, c); else g.i.push(a, c, b, b, c, d);
  }
  g.recomputeNormals();
  return g;
}
// farol moderno colado na lata: moldura preta, lente de vidro, dois projetores e o LED em "L"
function farolLata(M, g, C, s, xi, xo, y0, y1) {
  const x0 = s * xi, x1 = s * xo;
  g.add(remendo(C, 1, x0, x1, y0, y1, 0.004, [0.025, 0.025, 0.03], { raio: 0.3 }));
  M.vidroG.add(remendo(C, 1, x0, x1, y0, y1, 0.016, [0.7, 0.78, 0.85], { raio: 0.3 }));
  M.drlG.add(remendo(C, 1, x0 + s * 0.02, x1 - s * 0.02, y1 - 0.03, y1 - 0.014, 0.009, [1, 1, 1], { raio: 0.5, ny: 1 }));
  M.drlG.add(remendo(C, 1, x1 - s * 0.035, x1 - s * 0.02, y0 + 0.02, y1 - 0.03, 0.009, [1, 1, 1], { raio: 0.5, nx: 1, ny: 3 }));
  for (const k of [0.3, 0.62]) {
    const xc = x0 + (x1 - x0) * k, yc = (y0 + y1) / 2 - 0.006, rr = Math.min(0.045, (y1 - y0) * 0.32);
    g.add(remendo(C, 1, xc - rr * 1.25, xc + rr * 1.25, yc - rr * 1.25, yc + rr * 1.25, 0.007, [0.55, 0.57, 0.6], { forma: 'elipse', nx: 10, ny: 10, mat: MAT.LISO }));
    M.farolG.add(remendo(C, 1, xc - rr, xc + rr, yc - rr, yc + rr, 0.01, [1, 1, 1], { forma: 'elipse', nx: 10, ny: 10 }));
    g.add(remendo(C, 1, xc - rr * 0.8, xc + rr * 0.8, yc - rr * 0.8, yc + rr * 0.8, 0.009, [0.85, 0.88, 0.95], { forma: 'elipse', nx: 8, ny: 8, mat: MAT.LISO }));
  }
}
// lanterna traseira colada na lata, em camadas (vermelho escuro + barras acesas + ré branca)
function lanternaLata(M, g, C, s, xi, xo, y0, y1) {
  const x0 = s * xi, x1 = s * xo, e = 0.022;
  // carcaça preta brilhante (maior que a lente, para a lanterna "desenhar" mesmo em carro vermelho) + friso cromado
  M.cromoG.add(remendo(C, -1, x0 - s * (e + 0.008), x1 + s * (e + 0.008), y0 - e - 0.008, y1 + e + 0.008, 0.003, CROMO, { raio: 0.3 }));
  g.add(remendo(C, -1, x0 - s * e, x1 + s * e, y0 - e, y1 + e, 0.005, [0.015, 0.015, 0.018], { raio: 0.3 }));
  M.lanternaG.add(remendo(C, -1, x0, x1, y0, y1, 0.009, [0.42, 0.02, 0.02], { raio: 0.25 }));
  const vert = (y1 - y0) > (xo - xi) * 1.3;
  if (vert) for (const u of [0.22, 0.5, 0.78]) M.lanternaG.add(remendo(C, -1, x0 + s * 0.02, x1 - s * 0.02, y0 + (y1 - y0) * u - 0.012, y0 + (y1 - y0) * u + 0.012, 0.013, [1, 0.1, 0.07], { raio: 0.5, nx: 6, ny: 1 }));
  else for (const v of [0.3, 0.7]) M.lanternaG.add(remendo(C, -1, x0 + s * 0.03, x1 - s * 0.03, y0 + (y1 - y0) * v - 0.009, y0 + (y1 - y0) * v + 0.009, 0.013, [1, 0.1, 0.07], { raio: 0.5, ny: 1 }));
  // luz de ré (branca) e pisca (âmbar)
  g.add(remendo(C, -1, x0 + s * 0.015, x0 + s * 0.015 + (x1 - x0) * 0.3, y0 + 0.015, y0 + (y1 - y0) * (vert ? 0.12 : 0.32), 0.013, [0.95, 0.95, 0.97], { raio: 0.3, nx: 4, ny: 3 }));
  M.lanternaG.add(remendo(C, -1, x1 - s * 0.015 - (x1 - x0) * 0.3, x1 - s * 0.015, y0 + 0.015, y0 + (y1 - y0) * (vert ? 0.12 : 0.32), 0.013, [1, 0.5, 0.05], { raio: 0.3, nx: 4, ny: 3 }));
}
// placa colada na lata (branca com a faixa azul do Mercosul e os caracteres)
function placaLata(g, C, lado, y, k = 1) {
  g.add(remendo(C, lado, -0.26 * k, 0.26 * k, y - 0.085 * k, y + 0.085 * k, 0.006, [0.95, 0.95, 0.93], { raio: 0.12, nx: 12, ny: 4 }));
  g.add(remendo(C, lado, -0.26 * k, 0.26 * k, y + 0.055 * k, y + 0.085 * k, 0.008, [0.1, 0.25, 0.65], { raio: 0.1, nx: 12, ny: 1 }));
  for (let c = 0; c < 7; c++) { const x = (-0.19 + c * 0.063) * k; g.add(remendo(C, lado, x - 0.018 * k, x + 0.018 * k, y - 0.055 * k, y + 0.03 * k, 0.009, [0.08, 0.08, 0.1], { nx: 1, ny: 1 })); }
}
// para-choque desenhado na própria lata: entrada de ar preta com colmeia e faróis de neblina (frente) ou difusor (trás)
function paraChoqueLata(M, g, C, lado, y0, y1, xl) {
  g.add(remendo(C, lado, -xl, xl, y0, y1, 0.003, [0.02, 0.02, 0.025], { raio: 0.35, nx: 24, ny: 4 }));
  for (let k = 1; k < 4; k++) { const y = y0 + (y1 - y0) * k / 4; g.add(remendo(C, lado, -xl * 0.92, xl * 0.92, y - 0.004, y + 0.004, 0.006, [0.12, 0.12, 0.13], { raio: 0.5, nx: 24, ny: 1 })); }
  if (lado > 0) for (const s of [-1, 1]) {
    const xc = s * (xl + 0.12), yc = (y0 + y1) / 2;
    g.add(remendo(C, 1, xc - 0.07, xc + 0.07, yc - 0.035, yc + 0.035, 0.004, [0.02, 0.02, 0.025], { raio: 0.4, nx: 6, ny: 3 }));
    M.drlG.add(remendo(C, 1, xc - 0.05, xc + 0.05, yc - 0.015, yc + 0.015, 0.008, [1, 1, 1], { forma: 'elipse', nx: 6, ny: 4 }));
  } else for (const s of [-1, 1]) M.lanternaG.add(remendo(C, -1, s * (xl + 0.05) - 0.05, s * (xl + 0.05) + 0.05, y1 - 0.03, y1 - 0.01, 0.006, [0.7, 0.05, 0.03], { nx: 3, ny: 1 }));
}
// grade dianteira colada na lata: fundo preto, frisos cromados horizontais e emblema
function gradeLata(M, g, C, y0, y1, xl, { barras = 4 } = {}) {
  g.add(remendo(C, 1, -xl, xl, y0, y1, 0.003, [0.02, 0.02, 0.025], { raio: 0.25, nx: 20 }));
  for (let k = 0; k < barras; k++) { const y = y0 + (y1 - y0) * ((k + 0.7) / (barras + 0.4)); M.cromoG.add(remendo(C, 1, -xl * 0.94, xl * 0.94, y - 0.006, y + 0.006, 0.008, CROMO, { raio: 0.5, nx: 20, ny: 1, mat: MAT.LISO })); }
  M.cromoG.add(remendo(C, 1, -0.06, 0.06, (y0 + y1) / 2 - 0.04, (y0 + y1) / 2 + 0.04, 0.012, CROMO, { forma: 'elipse', nx: 10, ny: 10, mat: MAT.LISO }));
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
      g.put(cylinder(0.026, 0.026, 0.02, 6), [px, y - h / 2 + (j + 0.5) * (h / ny), z + 0.03], [Math.PI / 2, 0, 0], 1, cor, MAT.LISO);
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
  if (M.vidroAn) { const p = vidroPontoOff(M.vidroAn, z, 0.05, s, 0.0); x = p[0] + s * 0.01; y = p[1] + 0.05; } // nasce no canto do vidro
  g.put(rbox(0.05, 0.08, 0.16, 0.02), [x, y - 0.04, z], [0, 0, 0], 1, PLASTICO);
  g.put(rbox(0.12, 0.035, 0.05, 0.012), [x + s * 0.05, y - 0.005, z - 0.01], [0, 0, s * 0.2], 1, PLASTICO);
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
  ], 4).rodas([[1.34, 0.34], [-1.32, 0.34]], 0.07, 0.014);
  const y0 = 0.4, y1 = 0.99;
  const pf = [], pt = [];
  for (const s of [1, -1]) { pf.push(porta(M, C, g, s, -0.12, 0.9, y0, y1, cor)); pt.push(porta(M, C, g, s, -0.98, -0.16, y0 + 0.02, y1, cor)); }
  g.add(C.geo(cor, [[zf, rr], [zt, rr]], { escuroBaixo: 0.36, interior: [-1.5, 1.0, 0.98] }));
  cabine(M, g, [[-1.62, 0.99, 0.8], [-1.3, 1.25, 0.77], [-0.85, 1.43, 0.74], [0.25, 1.45, 0.74], [0.65, 1.32, 0.77], [1.15, 0.97, 0.84]], 0.98, cor, { C });
  interior(g, [[0.36, 0.32, 0.0], [-0.36, 0.32, 0.0], [0.36, 0.34, -0.85], [-0.36, 0.34, -0.85]], { painelZ: 0.85, painelY: 0.95, larg: 1.5, volanteY: 1.08, volanteZ: 0.165 }, M);
  // vincos laterais (linha de caráter) e saias
  for (const s of [-1, 1]) {
    C.friso(g, s, [[-1.95, 0.8], [-1.0, 0.79], [0.5, 0.78], [1.7, 0.8]], mix(cor, [1, 1, 1], 0.25), 0.007);
    saia(g, C, s, -0.95, 0.92, 0.34, PRETO);
    retrovisor(M, g, s * 0.82, 1.06, 0.88, cor);
    farolLata(M, g, C, s, 0.3, 0.8, 0.64, 0.76);
    lanternaLata(M, g, C, s, 0.34, 0.8, 0.74, 0.88);
    g.put(rbox(0.12, 0.05, 0.03, 0.01), [s * 0.88, 0.62, 1.9], [0, s * 0.6, 0], 1, [0.95, 0.55, 0.12]); // pisca lateral
  }
  gradeLata(M, g, C, 0.53, 0.635, 0.3);
  paraChoqueLata(M, g, C, 1, 0.33, 0.44, 0.42);
  paraChoqueLata(M, g, C, -1, 0.34, 0.44, 0.55);
  placaLata(g, C, 1, 0.445, 0.75); placaLata(g, C, -1, 0.62);
  { const q = vidroPontoOff(M.vidroAn, -1.28, Math.PI / 2, 1, 0.012); M.lanternaG.put(box(0.36, 0.022, 0.02), [0, q[1], q[2]], [0.75, 0, 0], 1, [1, 0.1, 0.06]); } // brake light no topo do vidro traseiro
  escapamento(M, -0.55, 0.3, -2.12);
  g.put(rbox(0.06, 0.06, 0.02, 0.01), [0, 1.47, -0.9], [0, 0, 0], 1, PRETO); // antena "barbatana"
  g.put(sphere(0.06, 10, 6), [0, 1.5, -0.95], [0, 0, 0], [0.5, 0.55, 1.4], PRETO);
  g.put(cylinder(0.06, 0.06, 0.01, 14), [-0.92, 0.85, -1.45], [0, 0, Math.PI / 2], 1, mix(cor, PRETO, 0.2)); // tampa do tanque
  for (const z of [zf, zt]) for (const s of [1, -1]) M.roda(s * (C.x(z, rr + 0.1) - 0.13), rr, z, rr, 0.23, z > 0, CROMO, 5, [0.6, 0.6, 0.62]); // roda rente à lata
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
  ], 5).rodas([[1.45, 0.35], [-1.35, 0.35]], 0.065, 0.012);
  const pp = []; for (const s of [1, -1]) pp.push(porta(M, C, g, s, -0.36, 1.02, 0.42, 0.99, cor));
  g.add(C.geo(cor, [[zf, rr]], { escuroBaixo: 0.37, interior: [-0.38, 1.2, 0.99], corte: -0.5 }));
  const K = cacamba(C, -0.42, 1.34, [[zt, rr]]);
  g.add(K.geo(cor, [[zt, rr]], { escuroBaixo: 0.37, tampa: true }));
  cabine(M, g, [[-0.4, 1.47, 0.8], [-0.3, 1.48, 0.79], [0.55, 1.48, 0.78], [0.85, 1.37, 0.8], [1.25, 1.0, 0.85]], 0.99, cor, { colunaC: 0.05, colunaB: false, C });
  interior(g, [[0.36, 0.33, 0.2], [-0.36, 0.33, 0.2]], { painelZ: 1.05, painelY: 0.97, larg: 1.55, volanteY: 1.09, volanteZ: 0.365 }, M);
  g.put(rbox(1.68, 0.52, 0.07, 0.03), [0, 1.23, -0.42], [0, 0, 0], 1, cor, MAT.LISO); // parede de trás da cabine
  for (const s of [-1, 1]) {
    retrovisor(M, g, s * 0.86, 1.06, 1.05, cor);
    farolLata(M, g, C, s, 0.34, 0.8, 0.72, 0.84);
    lanternaLata(M, g, K, s, 0.58, 0.82, 0.78, 1.2);
    C.friso(g, s, [[-0.3, 0.77], [1.7, 0.79]], mix(cor, [1, 1, 1], 0.25), 0.007);
    K.friso(g, s, [[-2.1, 0.78], [-0.48, 0.77]], mix(cor, [1, 1, 1], 0.25), 0.007);
    saia(g, C, s, -0.35, 1.0, 0.36, PRETO);
  }
  // tampa traseira: vinco e puxador cromado
  g.add(remendo(K, -1, -0.62, 0.62, 1.255, 1.265, 0.004, PRETO, { raio: 0.5, nx: 20, ny: 1 }));
  M.cromoG.add(remendo(K, -1, -0.12, 0.12, 1.15, 1.2, 0.008, CROMO, { raio: 0.4, nx: 6, ny: 2 }));
  // paredão de som: caixas, alto-falantes com cone e domo, cornetas e fita de LED
  const caixa = [0.08, 0.08, 0.09];
  g.put(rbox(1.62, 0.8, 0.55, 0.03), [0, 1.74, -0.76], [0, 0, 0], 1, caixa, MAT.TECIDO);
  for (const x of [-0.42, 0.42]) {
    M.cromoG.put(torus(0.31, 0.02, 30, 6), [x, 1.74, -1.04], [Math.PI / 2, 0, 0], 1, CROMO);
    g.put(cylinder(0.3, 0.3, 0.04, 30), [x, 1.74, -1.04], [Math.PI / 2, 0, 0], 1, [0.2, 0.2, 0.22]);
    g.put(lathe([[0.28, 0], [0.19, 0.06], [0.09, 0.11], [0.07, 0.11]], 28), [x, 1.74, -1.04], [-Math.PI / 2, 0, 0], 1, [0.05, 0.05, 0.06], MAT.BORRACHA);
    g.put(sphere(0.07, 12, 8), [x, 1.74, -1.14], [0, 0, 0], [1, 1, 0.6], [0.3, 0.3, 0.32], MAT.LISO);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; M.cromoG.put(cylinder(0.012, 0.012, 0.02, 6), [x + Math.cos(a) * 0.33, 1.74 + Math.sin(a) * 0.33, -1.05], [Math.PI / 2, 0, 0], 1, CROMO); }
  }
  for (let k = 0; k < 4; k++) {
    const x = -0.6 + k * 0.4;
    g.put(rbox(0.34, 0.22, 0.4, 0.02), [x, 2.26, -0.8], [0, 0, 0], 1, caixa);
    M.cromoG.put(lathe([[0.04, 0], [0.13, 0.22], [0.15, 0.24]], 18), [x, 2.26, -1.0], [-Math.PI / 2, 0, 0], [1, 0.7, 1], [0.75, 0.75, 0.78]);
  }
  M.drlG.put(box(1.6, 0.03, 0.02), [0, 2.14, -1.04], [0, 0, 0], 1, [0.3, 0.6, 1]);
  M.lanternaG.put(box(1.6, 0.03, 0.02), [0, 1.37, -1.04], [0, 0, 0], 1, [0.9, 0.2, 0.9]);
  gradeLata(M, g, C, 0.58, 0.72, 0.3, { barras: 3 });
  paraChoqueLata(M, g, C, 1, 0.36, 0.47, 0.42);
  paraChoqueLata(M, g, K, -1, 0.36, 0.46, 0.5);
  placaLata(g, C, 1, 0.52, 0.8); placaLata(g, K, -1, 0.7);
  for (const z of [zf, zt]) for (const s of [1, -1]) M.roda(s * (C.x(z, rr + 0.1) - 0.135), rr, z, rr, 0.24, z > 0, [0.15, 0.15, 0.17], 6, [0.85, 0.1, 0.1]);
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
  ], 6).rodas([[1.75, 0.45], [-1.65, 0.45]], 0.045, 0.012);
  const pf = [], pt = [];
  for (const s of [1, -1]) { pf.push(porta(M, C, g, s, 0.22, 1.28, 0.64, 1.37, cor)); pt.push(porta(M, C, g, s, -0.7, 0.16, 0.64, 1.37, cor)); }
  g.add(C.geo(cor, [[zf, rr]], { escuroBaixo: 0.66, interior: [-0.75, 1.45, 1.37], corte: -0.9 }));
  const K = cacamba(C, -0.82, 1.78, [[zt, rr]]);
  g.add(K.geo(cor, [[zt, rr]], { escuroBaixo: 0.66, tampa: true }));
  cabine(M, g, [[-0.8, 2.0, 0.88], [-0.68, 2.03, 0.88], [0.75, 2.03, 0.87], [1.05, 1.91, 0.88], [1.52, 1.37, 0.94]], 1.37, cor, { colunaC: 0.06, C });
  interior(g, [[0.42, 0.88, 0.55], [-0.42, 0.88, 0.55], [0, 0.88, -0.35, 1.5]], { painelZ: 1.35, painelY: 1.36, larg: 1.7, volanteX: 0.42, volanteY: 1.64, volanteZ: 0.715 }, M);
  g.put(rbox(1.86, 0.66, 0.08, 0.03), [0, 1.69, -0.78], [0, 0, 0], 1, cor, MAT.LISO);
  for (const s of [-1, 1]) g.put(rbox(0.05, 0.05, 1.5, 0.02), [s * 0.7, 2.09, 0.05], [0, 0, 0], 1, PRETO);
  for (const z of [-0.5, 0.6]) g.put(rbox(1.46, 0.04, 0.05, 0.02), [0, 2.11, z], [0, 0, 0], 1, PRETO);
  for (const s of [-1, 1]) for (const z of [-0.5, 0.6]) g.put(rbox(0.07, 0.1, 0.12, 0.02), [s * 0.7, 2.05, z], [0, 0, 0], 1, PRETO); // pés do rack
  for (const s of [-1, 1]) {
    retrovisor(M, g, s * 0.98, 1.43, 1.22, PRETO);
    g.put(rbox(0.24, 0.05, 2.1, 0.02), [s * 1.08, 0.52, 0.28], [0, 0, 0], 1, [0.2, 0.2, 0.22]); // estribo
    for (let k = 0; k < 6; k++) M.cromoG.put(box(0.2, 0.012, 0.12), [s * 1.08, 0.55, -0.6 + k * 0.36], [0, 0, 0], 1, CROMO);
    farolLata(M, g, C, s, 0.46, 0.86, 0.96, 1.12);
    lanternaLata(M, g, K, s, 0.7, 0.92, 1.0, 1.62);
    // alargadores de para-lama
    for (const zw of [zf, zt]) { const Q = zw < 0 ? K : C, pts = []; for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI; pts.push([s * (Q.x(zw + Math.cos(a) * (rr + 0.12), rr + 0.3) + 0.04), rr + Math.sin(a) * (rr + 0.12), zw + Math.cos(a) * (rr + 0.12)]); } g.add(tube(pts, 0.07, 6), null, [0.08, 0.08, 0.09, 1]); }
  }
  g.add(remendo(K, -1, -0.66, 0.66, 1.695, 1.705, 0.004, PRETO, { raio: 0.5, nx: 20, ny: 1 }));
  M.cromoG.add(remendo(K, -1, -0.14, 0.14, 1.52, 1.58, 0.008, CROMO, { raio: 0.4, nx: 6, ny: 2 }));
  for (const s of [-1, 1]) M.cromoG.add(tube([[s * 0.92, 1.73, -0.86], [s * 0.9, 2.13, -0.96], [s * 0.6, 2.21, -0.99]], 0.04, 10), null, [...CROMO, 1]);
  M.cromoG.put(cylinder(0.04, 0.04, 1.2, 10), [0, 2.21, -0.99], [0, 0, Math.PI / 2], 1, CROMO);
  gradeLata(M, g, C, 0.82, 1.14, 0.4, { barras: 4 });
  para_choque(g, 0.67, 2.63, 2.0, 0.28, 0.22, [0.15, 0.15, 0.17]);
  for (const s of [-1, 1]) g.add(tube([[s * 0.5, 0.55, 2.76], [s * 0.5, 1.06, 2.83], [0, 1.11, 2.85]], 0.035, 8), null, [0.2, 0.2, 0.22, 1]);
  para_choque(g, 0.67, -2.68, 2.0, 0.24, 0.2, [0.15, 0.15, 0.17], { frente: false });
  placaLata(g, K, -1, 1.05);
  escapamento(M, -0.6, 0.45, -2.62, 0.05);
  for (const z of [zf, zt]) for (const s of [1, -1]) M.roda(s * (C.x(z, rr + 0.12) - 0.15), rr, z, rr, 0.34, z > 0, [0.55, 0.55, 0.58], 6);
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
  g.put(torus(ra, 0.018, 40, 8), [0, 0, 0], [0, 0, Math.PI / 2], [1, 1, 1], aro, MAT.LISO);
  for (let k = 0; k < raios; k++) for (const d of [-0.14, 0.14]) {
    const a = (k / raios) * Math.PI * 2 + d;
    g.put(box(0.022, ra * 0.86, 0.03), [d * 0.15, Math.cos(a) * ra * 0.5, Math.sin(a) * ra * 0.5], [a, 0, 0], 1, aro, MAT.LISO);
  }
  g.put(cylinder(0.06, 0.06, w * 0.9, 18), [0, 0, 0], [0, 0, Math.PI / 2], 1, aro.map((c) => c * 0.8), MAT.LISO); // cubo
  for (const s of [-1, 1]) {
    g.put(cylinder(ra * 0.72, ra * 0.72, 0.008, 32), [s * w * 0.34, 0, 0], [0, 0, Math.PI / 2], 1, [0.62, 0.62, 0.64], MAT.LISO);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; g.put(cylinder(0.012, 0.012, 0.012, 6), [s * (w * 0.34 + 0.004), Math.cos(a) * ra * 0.55, Math.sin(a) * ra * 0.55], [0, 0, Math.PI / 2], 1, [0.2, 0.2, 0.22]); }
  }
  return g;
}
function rodaMoto(M, z, r, w, dianteira, aro) {
  const n = new Node('roda'); n.mesh = M.R.createMesh(rodaMotoGeo(r, w, aro), { rough: 0.5, metal: 0.45 });
  const piv = new Node('pivo_roda'); piv.at(0, r, z); piv.add(n); M.node.add(piv);
  M.rodas.push({ n, piv, dianteira, r, raios: 5, lado: 1 });
}
// casca fina dos dois lados (para-lama): arco em volta da roda no plano y-z, largura w, com a seção abaulada
function paraLama(g, zc, yc, R, a0, a1, w, cor, { na = 26, nu = 6, bojo = 0.025 } = {}) {
  const b = g.vcount;
  for (let i = 0; i <= na; i++) for (let j = 0; j <= nu; j++) {
    const a = a0 + (a1 - a0) * (i / na), u = j / nu * 2 - 1, rr = R + bojo * (1 - u * u);
    g.p.push(u * w / 2, yc + Math.sin(a) * rr, zc + Math.cos(a) * rr); g.n.push(0, Math.sin(a), Math.cos(a)); g.u.push(0, 0, MAT.LISO, 0); g.c.push(...cor, 1);
  }
  for (let i = 0; i < na; i++) for (let j = 0; j < nu; j++) { const q = b + i * (nu + 1) + j, r2 = q + nu + 1; g.i.push(q, r2, q + 1, q + 1, r2, r2 + 1, q, q + 1, r2, q + 1, r2 + 1, r2); }
}
// viga reta de seção retangular arredondada entre dois pontos do plano y-z (quadro, balança): loft ao longo do eixo
function viga(g, x, p0, p1, larg, alt0, alt1, cor, n = 4) {
  const [y0, z0] = p0, [y1, z1] = p1, L = Math.hypot(y1 - y0, z1 - z0), ang = Math.atan2(y1 - y0, z1 - z0);
  const an = []; for (let k = 0; k <= 6; k++) { const t = k / 6; an.push([t * L, larg / 2, (alt0 + (alt1 - alt0) * t) / 2, 0, n]); }
  g.put(loftZ(an, 16), [x, y0, z0], [-ang, 0, 0], 1, cor, MAT.LISO);
}
// peças comuns: garfo invertido com mesas, quadro de vigas, balança em caixa, motor com cabeçote e radiador,
// corrente com coroa e pinhão, monoamortecedor com mola, pedaleiras, guidão/semiguidões com manoplas, manetes e espelhos
function motoChassi(M, g, { r, zf, zt, cabeca, pivo, garfo = CROMO, quadro = [0.55, 0.56, 0.58], guidao = 'alto', motorCor = [0.16, 0.16, 0.18], tampaCor = [0.55, 0.56, 0.58] }) {
  const [, yh, zh] = cabeca, [, yp, zp] = pivo;
  // garfo: canela (embaixo, preta, com pinça radial) e tubo (em cima, cor do garfo), entre as mesas
  for (const s of [-1, 1]) {
    const pA = [s * 0.09, r, zf], pB = [s * 0.09, yh + 0.08, zh + 0.03], k = 0.45, pM = pA.map((v, i) => v + (pB[i] - v) * k);
    g.add(tube([pA, pM], 0.034, 14), null, [0.1, 0.1, 0.11, 1]);
    M.cromoG.add(tube([pM, pB], 0.027, 14), null, [...garfo, 1]);
    g.put(cylinder(0.022, 0.022, 0.05, 10), [s * 0.09, r, zf], [0, 0, Math.PI / 2], 1, [0.6, 0.6, 0.62]); // ponta do eixo
    g.put(rbox(0.045, 0.14, 0.06, 0.015), [s * 0.085, r + 0.1, zf - 0.07], [0.3, 0, 0], 1, [0.82, 0.14, 0.1]); // pinça radial
  }
  for (const dy of [-0.05, 0.1]) g.put(rbox(0.27, 0.04, 0.1, 0.018), [0, yh + dy, zh + 0.03 + dy * 0.3], [-0.3, 0, 0], 1, [0.18, 0.18, 0.2], MAT.LISO); // mesas
  g.put(cylinder(0.035, 0.035, 0.22, 14), [0, yh, zh], [-0.3, 0, 0], 1, quadro); // coluna de direção
  // quadro: duas vigas largas da coluna de direção até o pivô (por cima do motor) + placa do pivô
  for (const s of [-1, 1]) {
    viga(g, s * 0.12, [yh - 0.02, zh - 0.02], [yp + 0.24, zp + 0.04], 0.05, 0.13, 0.1, quadro);
    g.put(rbox(0.05, 0.3, 0.16, 0.03), [s * 0.12, yp + 0.1, zp], [0, 0, 0], 1, quadro);
    g.put(cylinder(0.035, 0.035, 0.06, 14), [s * 0.15, yp, zp], [0, 0, Math.PI / 2], 1, [0.6, 0.6, 0.62]);
  }
  // balança em caixa (afina até o eixo) + travessa; esticador e eixo traseiro
  for (const s of [-1, 1]) { viga(g, s * 0.12, [yp, zp], [r, zt], 0.04, 0.11, 0.07, quadro); g.put(cylinder(0.022, 0.022, 0.03, 10), [s * 0.14, r, zt], [0, 0, Math.PI / 2], 1, [0.6, 0.6, 0.62]); }
  g.put(rbox(0.24, 0.07, 0.08, 0.02), [0, yp - 0.02, zp - 0.14], [0, 0, 0], 1, quadro);
  // monoamortecedor com mola (hélice)
  { const a = [0, yp + 0.34, zp + 0.02], b2 = [0, yp + 0.03, zp - 0.22]; g.add(tube([a, b2], 0.018, 10), null, [0.12, 0.12, 0.13, 1]);
    const mola = []; for (let k = 0; k <= 60; k++) { const t = 0.15 + 0.6 * k / 60, ang = k * 0.9, c = a.map((v, i) => v + (b2[i] - v) * t); mola.push([c[0] + Math.cos(ang) * 0.034, c[1] + Math.sin(ang) * 0.02, c[2] + Math.sin(ang) * 0.02]); }
    g.add(tube(mola, 0.008, 5), null, [0.95, 0.75, 0.1, 1]); }
  // motor: cárter arredondado, bloco inclinado para a frente com aletas, cabeçote com tampa de válvulas, tampas laterais e cárter de óleo
  const mz = zp + 0.28, my = yp - 0.06;
  g.put(loftZ(suave([[mz - 0.27, 0.11, 0.1, my, 3, 0.12], [mz - 0.15, 0.15, 0.15, my, 3, 0.15], [mz + 0.05, 0.16, 0.16, my, 3, 0.16], [mz + 0.17, 0.14, 0.13, my, 3, 0.14]], 4), 28), [0, 0, 0], [0, 0, 0], 1, motorCor, MAT.LISO);
  const bc = [0, my + 0.23, mz + 0.1], tilt = -0.45;
  g.put(rbox(0.3, 0.22, 0.2, 0.04), bc, [tilt, 0, 0], 1, motorCor, MAT.LISO);
  for (let k = 0; k < 6; k++) g.put(box(0.33, 0.01, 0.23), [0, bc[1] - 0.08 + k * 0.032, bc[2] - (-0.08 + k * 0.032) * Math.tan(-tilt) * 0.6], [tilt, 0, 0], 1, [0.42, 0.42, 0.44], MAT.LISO);
  g.put(rbox(0.32, 0.08, 0.21, 0.035), [0, bc[1] + 0.15, bc[2] + 0.07], [tilt, 0, 0], 1, tampaCor, MAT.LISO); // tampa de válvulas
  for (const [s, zz, rr2] of [[1, mz - 0.02, 0.1], [-1, mz + 0.02, 0.095], [1, mz + 0.13, 0.06]]) { g.put(cylinder(rr2, rr2 * 0.92, 0.04, 26), [s * 0.165, my - 0.01, zz], [0, 0, -s * Math.PI / 2], 1, tampaCor, MAT.LISO); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; g.put(cylinder(0.008, 0.008, 0.012, 6), [s * 0.19, my - 0.01 + Math.cos(a) * rr2 * 0.85, zz + Math.sin(a) * rr2 * 0.85], [0, 0, Math.PI / 2], 1, [0.2, 0.2, 0.22]); } }
  g.put(rbox(0.2, 0.06, 0.24, 0.025), [0, my - 0.17, mz - 0.02], [0, 0, 0], 1, [0.1, 0.1, 0.11]);
  // radiador na frente do bloco (com grade e aletas)
  g.put(rbox(0.36, 0.26, 0.05, 0.02), [0, bc[1] + 0.02, bc[2] + 0.17], [-0.25, 0, 0], 1, [0.05, 0.05, 0.055]);
  for (let k = 0; k < 9; k++) g.put(box(0.005, 0.22, 0.01), [-0.16 + k * 0.04, bc[1] + 0.02, bc[2] + 0.198], [-0.25, 0, 0], 1, [0.3, 0.3, 0.32]);
  // corrente (lado esquerdo, +x): pinhão, coroa com dentes e os dois ramos
  const xs = 0.135, pin = [yp + 0.03, zp + 0.1], rp = 0.045, rc = 0.105;
  g.put(cylinder(rp, rp, 0.02, 16), [xs, pin[0], pin[1]], [0, 0, Math.PI / 2], 1, [0.3, 0.3, 0.32]);
  g.put(cylinder(rc, rc, 0.012, 30), [xs, r, zt], [0, 0, Math.PI / 2], 1, [0.7, 0.7, 0.72]);
  for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; g.put(cylinder(0.022, 0.022, 0.016, 10), [xs + 0.002, r + Math.cos(a) * rc * 0.55, zt + Math.sin(a) * rc * 0.55], [0, 0, Math.PI / 2], 1, [0.2, 0.2, 0.22]); }
  { const dz = pin[1] - zt, dy = pin[0] - r, L = Math.hypot(dz, dy), ux = dz / L, uy = dy / L, nx = -uy, ny = ux;
    for (const k of [1, -1]) { const ra = k > 0 ? rc : rc, rb = rp; g.add(tube([[xs, r + ny * k * ra, zt + nx * k * ra], [xs, pin[0] + ny * k * rb, pin[1] + nx * k * rb]], 0.009, 5), null, [0.22, 0.22, 0.24, 1]); } }
  // pedaleiras (piloto e garupa) com suportes, pedal de câmbio e de freio
  for (const s of [-1, 1]) {
    g.put(rbox(0.04, 0.14, 0.05, 0.012), [s * 0.17, yp - 0.0, zp - 0.04], [0.5, 0, 0], 1, quadro);
    g.put(cylinder(0.016, 0.016, 0.11, 10), [s * 0.22, yp - 0.06, zp - 0.06], [0, 0, Math.PI / 2], 1, [0.15, 0.15, 0.16], MAT.BORRACHA);
    g.put(cylinder(0.014, 0.014, 0.1, 8), [s * 0.2, yp + 0.1, zp - 0.42], [0, 0, Math.PI / 2], 1, [0.15, 0.15, 0.16], MAT.BORRACHA);
    g.add(tube([[s * 0.19, yp - 0.06, zp - 0.04], [s * 0.2, yp - 0.07, zp + 0.14]], 0.008, 5), null, [0.6, 0.6, 0.62, 1]);
  }
  // guidão: alto (naked) ou semiguidões baixos (esportiva), manoplas, manetes, punhos e espelhos
  const hy = guidao === 'alto' ? yh + 0.2 : yh + 0.13, hz = guidao === 'alto' ? zh - 0.02 : zh - 0.1;
  if (guidao === 'alto') { g.add(tube([[-0.36, hy, hz - 0.05], [-0.2, hy - 0.02, hz], [0, hy - 0.04, hz + 0.02], [0.2, hy - 0.02, hz], [0.36, hy, hz - 0.05]], 0.016, 10), null, [0.15, 0.15, 0.16, 1]); for (const s of [-1, 1]) g.put(rbox(0.04, 0.06, 0.04, 0.01), [s * 0.06, hy - 0.06, hz + 0.02], [0, 0, 0], 1, [0.18, 0.18, 0.2]); }
  for (const s of [-1, 1]) {
    if (guidao !== 'alto') g.add(tube([[s * 0.09, hy, hz], [s * 0.3, hy - 0.03, hz - 0.08]], 0.016, 10), null, [0.15, 0.15, 0.16, 1]);
    const mx = s * (guidao === 'alto' ? 0.36 : 0.3), my2 = guidao === 'alto' ? hy : hy - 0.03, mz2 = guidao === 'alto' ? hz - 0.05 : hz - 0.08;
    g.put(cylinder(0.024, 0.024, 0.12, 14), [mx + s * 0.03, my2, mz2], [0, 0, Math.PI / 2], 1, PRETO, MAT.BORRACHA);
    g.put(rbox(0.05, 0.045, 0.06, 0.015), [mx - s * 0.05, my2, mz2], [0, 0, 0], 1, [0.12, 0.12, 0.13]); // punho de comandos
    (M.maos ||= [null, null])[s > 0 ? 0 : 1] = [mx + s * 0.02, my2, mz2];
    g.add(tube([[mx - s * 0.05, my2 + 0.01, mz2 + 0.03], [mx + s * 0.05, my2 + 0.0, mz2 + 0.1]], 0.007, 4), null, [0.6, 0.6, 0.62, 1]); // manete
    if (guidao === 'alto') { g.add(tube([[mx - s * 0.08, my2 + 0.01, mz2], [mx - s * 0.06, my2 + 0.12, mz2 + 0.02], [mx + s * 0.0, my2 + 0.15, mz2 + 0.02]], 0.007, 5), null, [0.1, 0.1, 0.11, 1]); g.put(rbox(0.13, 0.07, 0.025, 0.025), [mx + s * 0.02, my2 + 0.16, mz2 + 0.02], [0, 0, 0], 1, PRETO); M.cromoG.put(box(0.11, 0.055, 0.004), [mx + s * 0.02, my2 + 0.16, mz2 + 0.006], [0, 0, 0], 1, [0.75, 0.82, 0.9]); }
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
  motoChassi(M, g, { r, zf, zt, cabeca, pivo, guidao: 'alto', garfo: [0.85, 0.66, 0.22], quadro: [0.62, 0.63, 0.66] });
  // tanque musculoso (mais largo em cima, recorte para os joelhos), entradas de ar laterais e tampa
  const T = new Corpo([[0.06, 0.98, 0.84, 0.1], [0.14, 1.07, 0.8, 0.17], [0.28, 1.12, 0.8, 0.2], [0.4, 1.1, 0.82, 0.19], [0.5, 1.03, 0.86, 0.14], [0.56, 0.98, 0.9, 0.07]], 3);
  g.add(T.geo(cor, [], {}));
  for (const s of [-1, 1]) { T.friso(g, s, [[0.12, 1.0], [0.3, 1.03], [0.5, 0.99]], [0.95, 0.95, 0.95], 0.012); T.friso(g, s, [[0.16, 0.9], [0.3, 0.88], [0.44, 0.9]], PRETO, 0.016); }
  M.cromoG.put(cylinder(0.045, 0.045, 0.014, 20), [0, 1.122, 0.3], [0, 0, 0], 1, CROMO);
  // tampas laterais (pintadas) entre o quadro e o banco
  const L = new Corpo([[-0.42, 0.9, 0.74, 0.1], [-0.25, 0.92, 0.7, 0.14], [-0.02, 0.92, 0.7, 0.15], [0.08, 0.9, 0.74, 0.13]], 4);
  g.add(L.geo(cor, [], {}));
  // banco em dois níveis com costura e rabeta afilada que sobe, com lanterna de LED na ponta
  g.put(loftZ(suave([[-0.42, 0.11, 0.035, 0.93, 4, 0.03], [-0.2, 0.14, 0.045, 0.92, 4, 0.04], [0.0, 0.15, 0.05, 0.93, 4, 0.04], [0.12, 0.11, 0.04, 0.96, 4, 0.03]], 5), 28), [0, 0, 0], [0, 0, 0], 1, [0.06, 0.055, 0.055], MAT.TECIDO);
  g.put(loftZ(suave([[-0.66, 0.09, 0.03, 1.0, 4, 0.03], [-0.48, 0.12, 0.04, 0.98, 4, 0.03], [-0.38, 0.12, 0.04, 0.97, 4, 0.03]], 4), 24), [0, 0, 0], [0, 0, 0], 1, [0.06, 0.055, 0.055], MAT.TECIDO);
  const K = new Corpo([[-0.86, 1.03, 0.98, 0.03], [-0.78, 1.03, 0.9, 0.07], [-0.6, 0.99, 0.82, 0.11], [-0.4, 0.95, 0.76, 0.14], [-0.3, 0.93, 0.74, 0.14]], 3);
  g.add(K.geo(cor, [], {}));
  for (const s of [-1, 1]) K.friso(g, s, [[-0.8, 0.96], [-0.6, 0.9], [-0.4, 0.84]], PRETO, 0.01);
  M.lanternaG.put(rbox(0.1, 0.03, 0.03, 0.012), [0, 0.995, -0.86], [0.3, 0, 0], 1, [1, 0.08, 0.05]);
  // suporte de placa curto embaixo da rabeta, com piscas
  g.add(tube([[0, 0.9, -0.7], [0, 0.78, -0.86], [0, 0.7, -0.9]], 0.016, 8), null, [...PRETO, 1]);
  g.put(rbox(0.2, 0.13, 0.012, 0.01), [0, 0.66, -0.92], [0.2, 0, 0], 1, [0.95, 0.95, 0.93]);
  g.put(box(0.2, 0.025, 0.014), [0, 0.71, -0.93], [0.2, 0, 0], 1, [0.1, 0.25, 0.65]);
  for (const s of [-1, 1]) { g.add(tube([[s * 0.05, 0.76, -0.86], [s * 0.14, 0.77, -0.88]], 0.008, 5), null, [...PRETO, 1]); M.lanternaG.put(rbox(0.045, 0.03, 0.03, 0.012), [s * 0.15, 0.77, -0.88], [0, 0, 0], 1, [1, 0.5, 0.05]); }
  // para-lamas: dianteiro (meia-lua por cima da roda) e o "hugger" traseiro
  paraLama(g, zf, r, r + 0.035, 0.55, 2.35, 0.13, cor);
  paraLama(g, zt, r, r + 0.035, 1.15, 2.6, 0.17, [0.08, 0.08, 0.09]);
  // escapamento: coletores saindo do cabeçote, panela embaixo do motor e ponteira curta do lado direito
  const yp = pivo[1], zp = pivo[2];
  for (const dx of [-0.07, 0.07]) M.cromoG.add(tube([[dx, yp + 0.25, zp + 0.55], [dx, yp + 0.08, zp + 0.66], [dx * 0.6, yp - 0.2, zp + 0.5], [0, yp - 0.25, zp + 0.25]], 0.022, 10), null, [0.62, 0.55, 0.45, 1]);
  g.put(rbox(0.22, 0.1, 0.28, 0.04), [0, yp - 0.26, zp + 0.1], [0, 0, 0], 1, [0.15, 0.15, 0.16]);
  M.cromoG.add(tube([[-0.08, yp - 0.24, zp - 0.02], [-0.17, yp - 0.12, zp - 0.2], [-0.19, yp + 0.0, zp - 0.36]], 0.032, 10), null, [0.5, 0.5, 0.52, 1]);
  g.put(cylinder(0.068, 0.058, 0.32, 22), [-0.2, yp + 0.06, zp - 0.5], [Math.PI / 2 - 0.35, 0, 0], 1, [0.18, 0.18, 0.2], MAT.LISO);
  M.cromoG.put(cylinder(0.05, 0.05, 0.02, 20), [-0.2, yp + 0.11, zp - 0.66], [Math.PI / 2 - 0.35, 0, 0], 1, CROMO);
  // farol redondo com aro, painel TFT e piscas
  farol(M, g, 0, 1.0, 0.64, 0.22, 0.22, 0, 1, { redondo: true });
  for (const s of [-1, 1]) g.add(tube([[s * 0.09, 1.03, 0.5], [s * 0.1, 1.0, 0.6]], 0.012, 6), null, [...PRETO, 1]);
  g.put(rbox(0.16, 0.1, 0.04, 0.02), [0, 1.2, 0.44], [-0.6, 0, 0], 1, PRETO);
  M.drlG.put(box(0.13, 0.07, 0.01), [0, 1.205, 0.462], [-0.6, 0, 0], 1, [0.25, 0.55, 0.95]);
  for (const s of [-1, 1]) { g.add(tube([[s * 0.1, 0.99, 0.54], [s * 0.18, 0.99, 0.56]], 0.008, 5), null, [...PRETO, 1]); M.lanternaG.put(rbox(0.045, 0.03, 0.035, 0.012), [s * 0.19, 0.99, 0.57], [0, 0, 0], 1, [1, 0.5, 0.05]); }
  rodaMoto(M, zf, r, 0.12, true, [0.12, 0.12, 0.13]); rodaMoto(M, zt, r, 0.17, false, [0.12, 0.12, 0.13]);
  M.assentos.push([0, 0.55, 0.15, 'moto', undefined, { braco: [-0.5, -0.17, -1.05, 0] }], [0, 0.62, -0.35, 'moto']);
  return M.fechar(g);
}
// ---------- MOTO ESPORTIVA (carenada, 2 lugares, 100 km/h)
function motoesp(R, cor) {
  const M = new Montador(R, 'moto_esportiva'), g = new Geo();
  const r = 0.3, zf = 0.74, zt = -0.66, cabeca = [0, 0.9, 0.5], pivo = [0, 0.5, -0.14];
  motoChassi(M, g, { r, zf, zt, cabeca, pivo, garfo: [0.9, 0.72, 0.25], guidao: 'baixo', quadro: [0.2, 0.2, 0.22], tampaCor: [0.22, 0.22, 0.24] });
  const PR = [0.035, 0.035, 0.04], BR = [0.95, 0.95, 0.95];
  // carenagem: um corpo só, do flanco (cobrindo o motor) até o bico pontudo; por baixo do bico sobra vão para a roda virar
  const F = new Corpo([
    [-0.1, 0.86, 0.5, 0.17], [0.02, 0.9, 0.32, 0.225], [0.2, 0.92, 0.3, 0.24], [0.34, 0.93, 0.38, 0.23], [0.46, 0.94, 0.62, 0.2],
    [0.6, 0.94, 0.7, 0.18], [0.74, 0.91, 0.72, 0.15], [0.86, 0.87, 0.73, 0.11], [0.96, 0.83, 0.75, 0.06], [1.01, 0.8, 0.77, 0.02],
  ], 3.4);
  g.add(F.geo(cor, [], { escuroBaixo: 0.4 }));
  for (const s of [-1, 1]) {
    // faixa branca de corrida e as "guelras" (saídas de ar) pretas no flanco
    F.friso(g, s, [[0.98, 0.79], [0.7, 0.8], [0.4, 0.74], [0.1, 0.66], [-0.08, 0.62]], BR, 0.012);
    for (let k = 0; k < 3; k++) F.friso(g, s, [[0.3 - k * 0.07, 0.62], [0.2 - k * 0.07, 0.48]], PR, 0.014);
    F.friso(g, s, [[0.52, 0.86], [0.4, 0.88], [0.25, 0.86]], PR, 0.01);
    // espelhos na carenagem
    g.add(tube([[s * 0.17, 0.92, 0.62], [s * 0.26, 0.98, 0.6]], 0.01, 5), null, [...PR, 1]);
    g.put(rbox(0.13, 0.06, 0.05, 0.022), [s * 0.29, 0.99, 0.59], [0, 0, 0], 1, cor);
    M.cromoG.put(box(0.11, 0.045, 0.004), [s * 0.29, 0.99, 0.564], [0, 0, 0], 1, [0.75, 0.82, 0.9]);
  }
  // faróis afilados no bico (colados na carenagem) e entrada de ar central
  for (const s of [-1, 1]) {
    g.add(remendo(F, 1, s * 0.025, s * 0.13, 0.775, 0.83, 0.004, PR, { raio: 0.4, nx: 10, ny: 5 }));
    M.vidroG.add(remendo(F, 1, s * 0.03, s * 0.125, 0.78, 0.825, 0.012, [0.7, 0.78, 0.85], { raio: 0.4, nx: 10, ny: 5 }));
    M.farolG.add(remendo(F, 1, s * 0.05, s * 0.1, 0.787, 0.815, 0.008, [1, 1, 1], { forma: 'elipse', nx: 8, ny: 6 }));
    M.drlG.add(remendo(F, 1, s * 0.03, s * 0.125, 0.823, 0.83, 0.014, [1, 1, 1], { raio: 0.5, nx: 8, ny: 1 }));
  }
  g.add(remendo(F, 1, -0.022, 0.022, 0.765, 0.8, 0.004, PR, { raio: 0.4, nx: 4, ny: 4 }));
  // bolha fumê seguindo a carenagem (sobe da frente para o piloto)
  M.vidroG.put(loftZ(suave([[0.42, 0.16, 0.15, 0.93, 2.6, 0.01], [0.52, 0.16, 0.13, 0.94, 2.6, 0.01], [0.66, 0.14, 0.07, 0.93, 2.6, 0.01], [0.8, 0.09, 0.015, 0.89, 2.6, 0.01]], 5), 24), [0, 0, 0], [0, 0, 0], 1, [0.1, 0.13, 0.17]);
  g.put(rbox(0.2, 0.08, 0.04, 0.02), [0, 0.99, 0.48], [-0.5, 0, 0], 1, PR); // painel
  M.drlG.put(box(0.16, 0.05, 0.01), [0, 0.995, 0.498], [-0.5, 0, 0], 1, [0.25, 0.55, 0.95]);
  // tanque (mais largo em cima) com tampa
  const T = new Corpo([[0.04, 0.95, 0.8, 0.12], [0.12, 1.03, 0.8, 0.19], [0.26, 1.07, 0.82, 0.2], [0.38, 1.04, 0.86, 0.17], [0.46, 0.98, 0.88, 0.12]], 3);
  g.add(T.geo(cor, [], {}));
  for (const s of [-1, 1]) T.friso(g, s, [[0.08, 0.92], [0.26, 0.96], [0.42, 0.94]], PR, 0.014);
  M.cromoG.put(cylinder(0.04, 0.04, 0.012, 18), [0, 1.07, 0.24], [0, 0, 0], 1, CROMO);
  // rabeta afilada que sobe, banco do piloto e do garupa (degrau), lanterna de LED na ponta
  const K = new Corpo([[-0.9, 1.06, 1.02, 0.02], [-0.82, 1.08, 0.97, 0.06], [-0.6, 1.04, 0.86, 0.12], [-0.36, 0.98, 0.76, 0.15], [-0.14, 0.92, 0.7, 0.16], [0.02, 0.9, 0.72, 0.13]], 2.6);
  g.add(K.geo(cor, [], {}));
  for (const s of [-1, 1]) { K.friso(g, s, [[-0.86, 1.0], [-0.6, 0.93], [-0.3, 0.84], [-0.1, 0.8]], BR, 0.01); K.friso(g, s, [[-0.7, 0.9], [-0.5, 0.85]], PR, 0.013); }
  g.put(loftZ(suave([[-0.34, 0.11, 0.03, 0.9, 4, 0.03], [-0.15, 0.14, 0.03, 0.89, 4, 0.03], [0.06, 0.14, 0.03, 0.9, 4, 0.03]], 4), 24), [0, 0, 0], [0, 0, 0], 1, [0.05, 0.05, 0.055], MAT.TECIDO);
  g.put(loftZ(suave([[-0.74, 0.07, 0.025, 1.06, 4, 0.02], [-0.6, 0.1, 0.03, 1.04, 4, 0.02], [-0.44, 0.11, 0.03, 1.0, 4, 0.02]], 4), 20), [0, 0, 0], [0, 0, 0], 1, [0.05, 0.05, 0.055], MAT.TECIDO);
  M.lanternaG.put(rbox(0.06, 0.025, 0.025, 0.01), [0, 1.04, -0.9], [0.2, 0, 0], 1, [1, 0.08, 0.05]);
  for (const s of [-1, 1]) M.lanternaG.put(rbox(0.035, 0.012, 0.15, 0.005), [s * 0.07, 1.0, -0.8], [0.25, s * 0.15, 0], 1, [1, 0.08, 0.05]);
  // suporte de placa em balanço com piscas
  g.add(tube([[0, 0.9, -0.6], [0, 0.74, -0.8], [0, 0.66, -0.84]], 0.014, 8), null, [...PR, 1]);
  g.put(rbox(0.2, 0.13, 0.012, 0.01), [0, 0.62, -0.86], [0.2, 0, 0], 1, [0.95, 0.95, 0.93]);
  g.put(box(0.2, 0.025, 0.014), [0, 0.67, -0.87], [0.2, 0, 0], 1, [0.1, 0.25, 0.65]);
  for (const s of [-1, 1]) M.lanternaG.put(rbox(0.04, 0.025, 0.03, 0.01), [s * 0.13, 0.72, -0.82], [0, 0, 0], 1, [1, 0.5, 0.05]);
  // escapamento curto embaixo da carenagem (saída triangular do lado direito)
  const yp = pivo[1], zp = pivo[2];
  for (const dx of [-0.07, 0.07]) M.cromoG.add(tube([[dx, yp + 0.2, zp + 0.58], [dx, yp - 0.05, zp + 0.62], [dx * 0.5, yp - 0.24, zp + 0.4], [0, yp - 0.27, zp + 0.15]], 0.022, 10), null, [0.62, 0.55, 0.45, 1]);
  g.put(loftZ(suave([[zp - 0.32, 0.05, 0.06, yp - 0.12, 3, 0.05], [zp - 0.12, 0.08, 0.08, yp - 0.18, 3, 0.07], [zp + 0.1, 0.1, 0.07, yp - 0.24, 3, 0.07]], 4), 20), [-0.1, 0, 0], [0, 0, 0], 1, [0.14, 0.14, 0.15]);
  M.cromoG.put(cylinder(0.04, 0.04, 0.02, 16), [-0.1, yp - 0.12, zp - 0.33], [Math.PI / 2, 0, 0], 1, CROMO);
  // para-lamas
  paraLama(g, zf, r, r + 0.03, 0.55, 2.4, 0.12, cor);
  paraLama(g, zt, r, r + 0.035, 1.15, 2.6, 0.19, PR);
  rodaMoto(M, zf, r, 0.12, true, [0.85, 0.65, 0.15]); rodaMoto(M, zt, r, 0.19, false, [0.85, 0.65, 0.15]);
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
  for (const s of [1, -1]) { pf.push(porta(M, C, g, s, 0.4, 1.45, 0.62, 1.27, cor, { macanetaY: 1.05 })); pt.push(porta(M, C, g, s, -0.78, 0.32, 0.6, 1.27, cor, { macanetaY: 1.05 })); }
  g.add(C.geo(cor, [], { escuroBaixo: 0.78 }));
  g.add(T.geo(cor, [], { escuroBaixo: 0.8 }));
  for (const s of [-1, 1]) C.friso(g, s, [[-0.8, 1.15], [0.6, 1.12], [1.9, 1.02]], [0.95, 0.95, 0.95], 0.025);
  cabine(M, g, [[-0.82, 2.3, 0.84], [-0.5, 2.33, 0.84], [0.6, 2.31, 0.84], [1.25, 2.08, 0.8], [1.8, 1.66, 0.7], [2.14, 1.12, 0.48]], 1.2, cor, { colunaC: 0.05, C });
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
  g.put(cylinder(0.1, 0.12, 0.14, 16), [0.35, 0.62, 1.55], [Math.PI / 2 + 0.4, 0, 0], 1, [0.2, 0.2, 0.22], MAT.LISO);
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
  rg.put(cylinder(0.2, 0.24, 0.16, 24), [0, 0, 0], [0, 0, 0], 1, [0.3, 0.3, 0.32], MAT.LISO);
  rg.put(cylinder(0.34, 0.34, 0.06, 28), [0, -0.22, 0], [0, 0, 0], 1, [0.55, 0.55, 0.57], MAT.LISO); // prato oscilante
  rg.put(sphere(0.12, 12, 8), [0, 0.1, 0], [0, 0, 0], 1, [0.4, 0.4, 0.42], MAT.LISO);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    rg.put(rbox(0.3, 0.06, 0.14, 0.02), [Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [0, -a, 0], 1, [0.35, 0.35, 0.37], MAT.LISO);
    // pá inteira (perfil de aerofólio: borda de ataque grossa e de fuga fina), com a ponta amarela
    { const L = 4.1;
      const blade = new Geo(); blade.put(rbox(L, 0.03, 0.27, 0.013, 3), [0, 0, 0], [0, 0, 0], 1, [0.1, 0.1, 0.11]);
      blade.put(rbox(0.36, 0.032, 0.272, 0.013, 3), [L / 2 - 0.18, 0.001, 0], [0, 0, 0], 1, [0.95, 0.8, 0.1]);
      rg.put(blade, [Math.cos(a) * (0.45 + L / 2), -0.04, Math.sin(a) * (0.45 + L / 2)], [0, -a, 0.03], 1); }
    rg.put(cylinder(0.05, 0.05, 0.3, 10), [Math.cos(a) * 0.2, 0.12, Math.sin(a) * 0.2], [0, 0, 0], 1, [0.5, 0.5, 0.52], MAT.LISO); // haste do passo
  }
  const rotor = new Node('rotor'); rotor.mesh = R.createMesh(rg, { rough: 0.4, metal: 0.4 }); rotor.at(0, 3.1, -0.2); M.node.add(rotor);
  // disco borrado (aparece girando rápido)
  const dg = new Geo(); dg.put(cylinder(4.6, 4.6, 0.01, 56, true), [0, 0, 0], [0, 0, 0], 1, [0.1, 0.1, 0.11]);
  const disco = new Node('rotor_disco'); disco.mesh = R.createMesh(dg, { opacity: 0.12, castShadow: false, doubleSide: true }); disco.at(0, 3.08, -0.2); disco.visible = false; M.node.add(disco);
  const tg = new Geo(); tg.put(cylinder(0.08, 0.08, 0.12, 12), [0, 0, 0], [0, 0, Math.PI / 2], 1, [0.3, 0.3, 0.32], MAT.LISO);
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
// ay: gira o grupo em torno de y antes (a roda do modelo original veio esterçada ~30°: o eixo não era o x e ela girava "de lado")
function carroGeo(G, pal, espelho = false, ay = 0) {
  const g = new Geo(), q = 1 / CARRO_META.q, sx = espelho ? -1 : 1, ca = Math.cos(ay), sa = Math.sin(ay);
  for (let v = 0; v < G.nv; v++) {
    const x = G.P[v * 3] * q, z = G.P[v * 3 + 2] * q, nx = G.N[v * 3] / 127, nz = G.N[v * 3 + 2] / 127;
    g.p.push((x * ca + z * sa) * sx, G.P[v * 3 + 1] * q, -x * sa + z * ca);
    g.n.push((nx * ca + nz * sa) * sx, G.N[v * 3 + 1] / 127, -nx * sa + nz * ca);
    const [c, m] = pal[G.C[v]] || pal[5]; g.c.push(c[0], c[1], c[2], 1); g.u.push(0, 0, m, 0);
  }
  for (let k = 0; k < G.I.length; k += 3) { if (espelho) g.i.push(G.I[k], G.I[k + 2], G.I[k + 1]); else g.i.push(G.I[k], G.I[k + 1], G.I[k + 2]); }
  return g;
}
function esportivoReal(R, cor) {
  const M = new Montador(R, 'esportivo'), D = carroDecodificar();
  const L = MAT.LISO, MT = MAT.LISO;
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
  const mL = R.createMesh(carroGeo(D.roda, pal, false, 0.534), { rough: 0.45, metal: 0.5 }), mR = R.createMesh(carroGeo(D.roda, pal, true, 0.534), { rough: 0.45, metal: 0.5 });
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
