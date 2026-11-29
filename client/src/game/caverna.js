// Caverna do boss no jogo: chão/colisão/câmera dentro da caverna, luzes, interações (E), eventos, efeitos e HUD.
// Misturado na classe Game (main.js) com Object.assign(Game.prototype, CavernaJogo).
import { Node } from '../engine/renderer.js';
import { Geo, MAT, cylinder, torus, icosphere, box, sphere } from '../engine/geometry.js';
import { CAV, cavUV, cavXZ, cavSDF, cavTeto, terrainHeight, noise3 } from '../../shared/world.js';
import { cavFechados, cavChao, CAV_CANOS, CAV_BOTOES, CAV_BORDAS, CAV_GERADOR, CAV_ESTATUA, CAV_PAREDE_TIROS, BOSS, ATAQUE_NOME, naZonaTrancada } from '../../shared/caverna.js';
import { construirCaverna, W } from '../entities/caverna.js';
import { Boss } from '../entities/boss.js';
import { fishNode } from '../entities/station.js';
import { damp } from '../engine/math.js';

const FY = CAV.FY;
const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('pt-BR');
const cl = (x, a, b) => Math.max(a, Math.min(b, x));
const AVISO_ATAQUE = {
  onda: '🔊 ONDA SONORA! PULE quando ela chegar em você!', peixes: '🐟 Chuva de peixes! Saia dos círculos vermelhos!', pisao: '🦶 PISÃO! Corra para fora do círculo!',
  soco: '👊 SOCO! Saia da frente dele!', pedra: '🪨 PEDRADA! Saia do círculo!', investida: '🚚 INVESTIDA! Saia da faixa vermelha!', chuva: '⛰️ O teto vai desabar! Saia dos círculos!',
};

export const CavernaJogo = {
  initCaverna() {
    this.cav = construirCaverna(this.R);
    this.scene.add(this.cav.root);
    this.boss = new Boss(this.R);
    this.scene.add(this.boss.root);
    this.boss.onChegou = (p, pos) => {
      if (Math.hypot(pos[0] - this.cam.pos[0], pos[2] - this.cam.pos[2]) > 90) return;
      for (let k = 0; k < 18; k++) this.particles.emit({ p: pos.slice(), v: [(Math.random() - 0.5) * 7, Math.random() * 5, (Math.random() - 0.5) * 7], life: 0.5, size: 0.06, col: [1, 0.75, 0.3, 1], g: 9, drag: 0.5 });
      this.audio.clank(0.9); this.shake = Math.max(this.shake || 0, 0.25);
    };
    this.cavFxRoot = new Node('caverna_fx'); this.scene.add(this.cavFxRoot);
    this.cavSnap = null; this.cavSnapEm = 0; this.cavVis = { grade: 0, portao: 0, parede: 0 };
    this.cavPedras = [];   // pedras soltas com física (somem em 5 s)
    this.cavMarcas = [];   // avisos no chão dos ataques
    this.cavVoando = [];   // peixes/pedras arremessados
    this.cavOndas = [];    // anéis da onda sonora
    this.cavReconstruir = null; // animação das pedras fechando a parede
    // modelos das pedras soltas
    this.cavPedraMesh = [0, 1, 2].map((s) => {
      const ic = icosphere(1, 1);
      for (let k = 0; k < ic.p.length; k += 3) { const f = 1 + 0.3 * noise3(ic.p[k] * 2 + s, ic.p[k + 1] * 2, ic.p[k + 2] * 2); ic.p[k] *= f; ic.p[k + 1] *= f * 0.85; ic.p[k + 2] *= f; }
      ic.recomputeNormals(); const g = new Geo(); g.put(ic, [0, 0, 0], [0, 0, 0], 1, [0.4, 0.36, 0.31], MAT.ROCHA);
      return this.R.createMesh(g, { rough: 0.9 });
    });
    // painel do boss e corações
    const hud = $('hud');
    const bh = document.createElement('div'); bh.id = 'bossHud'; bh.hidden = true; hud.appendChild(bh);
    const vd = document.createElement('div'); vd.id = 'cavVidas'; vd.hidden = true; hud.appendChild(vd);
    const at = document.createElement('div'); at.id = 'cavAtaque'; at.hidden = true; hud.appendChild(at);
  },

  // ------------------------------------------------------------ estado
  snapCaverna(s) {
    const c = s.caverna; if (!c) return;
    const antes = this.cavSnap;
    this.cavSnap = c; this.cavSnapEm = performance.now();
    // posição do boss suavizada entre snapshots
    if (c.luta) {
      if (!this.bossVis || !antes?.luta) this.bossVis = { pos: c.luta.pos.slice(), yaw: c.luta.yaw, alt: c.luta.alt };
    } else this.bossVis = null;
  },
  cavEst() { return this.cavSnap || { canos: 0, portao: false, parede: 0, derrotado: false, luta: null, botoes: {} }; },
  cavFech() { const c = this.cavEst(); return cavFechados(c, c.luta); },
  // chão (ou parede) da caverna em x, z — null fora dela
  chaoCaverna(x, z) { return cavChao(x, z, this.cavFech()); },
  // dentro da caverna ou no desfiladeiro: sem escorregar e sem a parede invisível
  zonaCaverna(x, z) { const [u, v] = cavUV(x, z); return (u > -10.4 && cavSDF(u, v) < 0.5) || (u > -42 && u <= -10 && Math.abs(v) < 7.5); },
  // a câmera não atravessa o teto da caverna
  cavTetoBate(x, y, z) { const [u, v] = cavUV(x, z); if (u < -10 || u > 118 || Math.abs(v) > 27) return false; const d = cavSDF(u, v); return d < 0.6 && y > FY + cavTeto(u, v) - 0.45; },
  colidirCaverna(pos) {
    // gerador (fora da boca)
    const g = W(CAV_GERADOR.u, 0, CAV_GERADOR.v); const dx = pos[0] - g[0], dz = pos[2] - g[2], d = Math.hypot(dx, dz) || 1;
    if (d < 1.9 && pos[1] < terrainHeight(g[0], g[2]) + 2) { pos[0] = g[0] + (dx / d) * 1.9; pos[2] = g[2] + (dz / d) * 1.9; }
  },

  // ------------------------------------------------------------ "aperte E"
  promptCaverna(livre) {
    const me = this.me, I = this.input, c = this.cavEst();
    if (!this.cavSnap || me.modo !== 'terra') return null;
    const [u, v] = cavUV(me.pos[0], me.pos[2]);
    if (u < -22 || u > 118 || Math.abs(v) > 26) return null;
    // gerador
    if (Math.hypot(u - CAV_GERADOR.u, v - CAV_GERADOR.v) < 4.2) {
      if (c.canos >= CAV_CANOS) return '⚡ Gerador ligado — a mina está aberta';
      const tem = [...this.perfil.carga, ...this.perfil.deposito].filter((x) => x.tipo === 'cano').length;
      if (livre && I.hit('KeyE')) this.acao({ tipo: 'cav_entregar' });
      return `<kbd>E</kbd>Encaixar canos de cobre no gerador <span class="nota">(${c.canos}/${CAV_CANOS} · você tem ${tem} no submarino/depósito)</span>`;
    }
    // botões
    for (const k of ['A', 'B']) {
      const b = CAV_BOTOES[k], bd = CAV_BORDAS[k];
      if (Math.hypot(u - b.u, v - b.v) < 2.3 && me.pos[1] > FY + bd.h - 0.9) {
        if (c.portao) return '✔ O portão de ferro está aberto';
        const outro = c.botoes?.[k === 'A' ? 'B' : 'A'];
        if (livre && I.hit('KeyE')) this.acao({ tipo: 'cav_botao', b: k });
        return `<kbd>E</kbd>Apertar o botão <span class="nota">${outro ? '— o outro botão está apertado, VAI!' : '(junto com um amigo no outro botão)'}</span>`;
      }
    }
    // estátua de ouro
    if (Math.hypot(u - CAV_ESTATUA.u, v - CAV_ESTATUA.v) < 4.8) {
      if (c.luta) return null;
      if (c.derrotado) { if (livre && I.hit('KeyE')) this.acao({ tipo: 'cav_pegar' }); return '<kbd>E</kbd>Pegar a estátua de ouro <span class="nota">(completa a estátua da praça de quem derrotou o boss)</span>'; }
      if (c.parede < CAV_PAREDE_TIROS) return null;
      if (livre && I.hit('KeyE')) this.acao({ tipo: 'cav_pegar' });
      return '<kbd>E</kbd>Pegar a estátua de ouro';
    }
    return null;
  },

  // ------------------------------------------------------------ eventos do servidor
  eventoCaverna(e) {
    const nome = (s) => (s === this.slot ? 'Você' : this.remotos[s]?.nome || 'Alguém');
    const perto = () => this.zonaCaverna(this.me.pos[0], this.me.pos[2]);
    switch (e.t) {
      case 'cav_canos': this.ui.aviso(`🔧 ${e.por === this.slot ? 'Você encaixou' : (e.nome || 'Alguém') + ' encaixou'} cano(s) no gerador da mina: ${e.n}/${CAV_CANOS}`, 'ok'); this.audio.clank(1); return true;
      case 'cav_grade_aberta': this.ui.aviso('⚡ O gerador ligou! A grade da Mina Velha subiu — dentro dela, dois botões abrem o portão de ferro.', 'ok', 6000); this.audio.crane?.(); this.cavFumaca = 4; return true;
      case 'cav_botao': if (perto()) this.audio.blip(660, 0.12, 'square', 0.06); return true;
      case 'cav_botao_solto': return true;
      case 'cav_portao_aberto': this.ui.aviso(`🚪 ${e.por.map(nome).join(' e ')} apertaram juntos: o PORTÃO DE FERRO ABRIU! Lá dentro, uma parede de pedra… só a bazuca derruba.`, 'ok', 7000); if (perto()) { this.audio.crane?.(); this.shake = 0.3; } return true;
      case 'cav_parede': {
        const g = this.cav.parede.pedras[Math.min(4, e.n - 1)] || [];
        for (const P of g) this.soltarPedra(W(P.u, P.y, P.v), P.r, [-(2 + Math.random() * 5), 2 + Math.random() * 4, (Math.random() - 0.5) * 4]);
        if (e.n < CAV_PAREDE_TIROS) this.ui.aviso(`🪨 A parede rachou! ${e.n}/${CAV_PAREDE_TIROS} tiros de bazuca`, 'info');
        return true;
      }
      case 'cav_parede_aberta':
        this.ui.aviso('🪨 A PORTA DO BOSS FOI ABERTA! (Mina Velha, entre as estações Sudoeste e Oeste)', 'ruim', 8000);
        this.cavBanner = { txt: '🪨 A PORTA DO BOSS FOI ABERTA!', ate: performance.now() + 8000 };
        this.audio.alarm?.(); this.audio.noise?.(2, 120, 0.4, 1);
        if (perto()) this.shake = 0.7;
        for (const g of this.cav.parede.pedras) for (const P of g) if (Math.random() < 0.6) this.soltarPedra(W(P.u, P.y, P.v), P.r * 0.8, [-(1 + Math.random() * 4), Math.random() * 3, (Math.random() - 0.5) * 4]);
        return true;
      case 'cav_inicio': {
        const eu = e.participantes.includes(this.slot);
        this.ui.aviso(eu ? '⚠️ A caverna está tremendo! As pedras fecharam a saída… as sucatas estão se mexendo!' : `⚔️ ${e.participantes.length} jogador(es) ficaram trancados com o REI DA SUCATA na Mina Velha!`, 'ruim', 7000);
        this.cavReconstruir = { t: 0 }; this.cavTremor = eu || perto() ? 3.5 : 0;
        this.audio.noise?.(3, 90, 0.5, 1); this.audio.blip(45, 2.5, 'sawtooth', 0.15, -10);
        return true;
      }
      case 'cav_luta': if (perto()) { this.ui.aviso('🤖 O REI DA SUCATA ACORDOU! Mire no NÚCLEO brilhante do peito (3× de dano)!', 'ruim', 6000); this.audio.blip(70, 1.6, 'sawtooth', 0.25, -30); this.audio.noise?.(1.2, 300, 0.3, 1); this.shake = 0.6; } return true;
      case 'cav_ataque': this.ataqueBoss(e.a, e.fase); return true;
      case 'cav_impacto': this.impactoBoss(e); return true;
      case 'cav_golpe':
        if (e.slot === this.slot) {
          const me = this.me;
          me.voo = { v: [e.dir[0] * e.forca, e.dir[1] * e.forca], t: 0 }; me.vel[1] = 5.5; me.grounded = false; me.pos[1] += 0.05;
          me.stunUntil = performance.now() + (e.stunMs || 600); me.emote = null; this.roda = null;
          if (this.pesca.estado !== 'off') this.cancelarPesca();
          this.shake = 0.7; this.audio.bonk(); this.cavDorEm = performance.now();
          this.ui.aviso(e.vidas > 0 ? `💥 ${ATAQUE_NOME[e.ataque] || 'Golpe'}! Você aguenta mais ${e.vidas} golpe(s)` : '💥 Golpe final…', 'ruim', 2500);
        }
        return true;
      case 'cav_morreu':
        if (e.slot === this.slot) {
          this.ui.aviso('☠️ O Rei da Sucata te derrubou! Você voltou para a sua estação.', 'ruim', 6000);
          const st = this.stations[this.slot]; this.me.pos = st.toWorld(-1.9, 1.55, 10); this.me.vel = [0, 0, 0]; this.me.voo = null; this.me.stunUntil = 0;
          this.me.arma = null;
        } else this.ui.aviso(`☠️ ${nome(e.slot)} caiu na batalha contra o Rei da Sucata`, 'info');
        return true;
      case 'cav_reset': this.ui.aviso('🪨 Todos caíram… O Rei da Sucata se desmontou e as pedras fecharam a passagem. Quebrem a parede de novo com a bazuca!', 'ruim', 8000); this.cavMarcasLimpar(); return true;
      case 'cav_boss_dano':
        this.boss.flash = e.fraco ? 1 : 0.35;
        if (e.por === this.slot) this.cavNumero = { txt: e.fraco ? `-${fmt(e.d)} NÚCLEO!` : `-${fmt(e.d)}`, fraco: e.fraco, ate: performance.now() + 700 };
        return true;
      case 'cav_boss_morto': { const c = this.boss.centro(); this.explosao(c, false); for (let k = 0; k < 4; k++) setTimeout(() => this.explosao([c[0] + (Math.random() - 0.5) * 6, c[1] + (Math.random() - 0.5) * 6, c[2] + (Math.random() - 0.5) * 6], false), 200 + k * 250); this.shake = 1; this.cavMarcasLimpar(); return true; }
      case 'cav_vitoria': {
        const lutei = e.lutaram.includes(this.slot);
        this.ui.aviso(`🏆 O REI DA SUCATA FOI DERROTADO! ${nome(e.por)} deu o golpe final. Todo mundo online ganhou S$ ${fmt(e.premio)}!` + (lutei ? ' Pegue a ESTÁTUA DE OURO (E) para completar a sua estátua!' : ''), 'ok', 10000);
        this.cavBanner = { txt: '🏆 REI DA SUCATA DERROTADO! +S$ ' + fmt(e.premio), ate: performance.now() + 8000 };
        this.audio.coin(); setTimeout(() => this.audio.coin(), 180); setTimeout(() => this.audio.coin(), 360); setTimeout(() => this.audio.coin(), 540);
        return true;
      }
      case 'cav_estatua': if (e.slot !== this.slot) this.ui.aviso(`🏆 ${e.nome} pegou a estátua de ouro e completou a estátua da praça!`, 'ok', 5000); return true;
    }
    return false;
  },

  // ------------------------------------------------------------ ataques: avisos no chão e efeitos
  marca(tipo, u, v, raio, cor = [1, 0.12, 0.05], extra = {}) {
    const g = new Geo();
    if (tipo === 'disco') { g.put(cylinder(raio, raio, 0.04, 40), [0, 0, 0], [0, 0, 0], 1, [1, 1, 1]); g.put(torus(raio, 0.08, 48, 4), [0, 0.03, 0], [0, 0, 0], 1, [1.5, 1.5, 1.5]); }
    else if (tipo === 'leque') { const N = 18, ab = extra.ab; for (let k = 0; k < N; k++) { const a0 = -ab + (2 * ab * k) / N, a1 = -ab + (2 * ab * (k + 1)) / N; const vi = g.vcount; g.p.push(0, 0, 0, Math.sin(a0) * raio, 0, Math.cos(a0) * raio, Math.sin(a1) * raio, 0, Math.cos(a1) * raio); g.n.push(0, 1, 0, 0, 1, 0, 0, 1, 0); g.c.push(1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1); g.u.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); g.i.push(vi, vi + 2, vi + 1); } }
    else if (tipo === 'faixa') g.put(box(raio * 2, 0.04, extra.L), [0, 0, extra.L / 2], [0, 0, 0], 1, [1, 1, 1]);
    const n = new Node('marca'); n.mesh = this.R.createMesh(g, { color: cor, emissive: cor, glow: 1.2, opacity: 0.42, castShadow: false, doubleSide: true, rough: 1 });
    const p = W(u, FY + 0.06, v); n.at(p[0], p[1], p[2]);
    if (extra.yawLocal !== undefined) { const [x1, z1] = cavXZ(u + Math.cos(extra.yawLocal), v + Math.sin(extra.yawLocal)); n.rot(0, Math.atan2(x1 - p[0], z1 - p[2]), 0); }
    this.cavFxRoot.add(n);
    const m = { n, ate: performance.now() + (extra.ms || 3200), t: 0 }; this.cavMarcas.push(m); return m;
  },
  cavMarcasLimpar() { for (const m of this.cavMarcas) this.cavFxRoot.remove(m.n); this.cavMarcas = []; },
  ataqueBoss(A, fase) {
    const vejo = this.zonaCaverna(this.me.pos[0], this.me.pos[2]);
    if (fase === 'carga') {
      if (vejo) { this.cavAvisoAtaque = { txt: AVISO_ATAQUE[A.tipo] || 'Cuidado!', ate: performance.now() + 2300 }; this.audio.blip(A.tipo === 'onda' ? 110 : 220, 1.8, 'sawtooth', 0.06, A.tipo === 'onda' ? 300 : 120); }
      if (A.tipo === 'pisao' || A.tipo === 'pedra') this.marca('disco', A.ponto[0], A.ponto[1], A.raio, [1, 0.1, 0.05], { ms: 3300 });
      if (A.tipo === 'peixes' || A.tipo === 'chuva') for (const p of A.pontos) this.marca('disco', p[0], p[1], A.raio, A.tipo === 'peixes' ? [1, 0.35, 0.05] : [1, 0.1, 0.05], { ms: 3100 });
      if (A.tipo === 'soco') { const L = this.cavEst().luta; if (L) this.marca('leque', L.pos[0], L.pos[1], A.raio, [1, 0.1, 0.05], { ab: (75 * Math.PI) / 180, yawLocal: A.dir, ms: 2600 }); }
      if (A.tipo === 'investida') this.marca('faixa', A.ini0[0], A.ini0[1], A.raio, [1, 0.1, 0.05], { L: Math.hypot(A.fim[0] - A.ini0[0], A.fim[1] - A.ini0[1]), yawLocal: A.dir, ms: 3400 });
      return;
    }
    // execução
    const mao = this.boss.pontoMao('D');
    if (A.tipo === 'onda') { this.cavOndas.push({ t: 0, u: this.cavEst().luta?.pos[0] ?? 88, v: this.cavEst().luta?.pos[1] ?? 0, n: null }); if (vejo) { this.audio.blip(55, 1.4, 'sawtooth', 0.3, 40); this.audio.noise?.(1.2, 140, 0.35, 1); } }
    if (A.tipo === 'peixes') { const esp = ['tilapia', 'traira', 'pacu', 'carpa', 'tambaqui', 'bagre']; A.pontos.forEach((p, k) => this.cavVoando.push({ de: mao.slice(), para: W(p[0], FY + 0.3, p[1]), t: 0, dur: 0.9, alt: 5 + k % 3, n: fishNode(this.R, esp[k % esp.length], 70 + (k % 3) * 20), tipo: 'peixe' })); if (vejo) this.audio.noise?.(0.4, 900, 0.2, 2); }
    if (A.tipo === 'pedra') { this.cavVoando.push({ de: mao.slice(), para: W(A.ponto[0], FY + 0.6, A.ponto[1]), t: 0, dur: 1.1, alt: 6, n: this.novaPedraNode(1.1), tipo: 'pedra' }); }
    if (A.tipo === 'chuva') { for (const p of A.pontos) { const topo = FY + cavTeto(p[0], p[1]) - 0.5; this.cavVoando.push({ de: W(p[0], topo, p[1]), para: W(p[0], FY + 0.5, p[1]), t: 0, dur: 0.7, alt: 0, n: this.novaPedraNode(0.7 + Math.random() * 0.4), tipo: 'pedra' }); } if (vejo) { this.shake = 0.6; this.audio.noise?.(1.5, 120, 0.4, 1); } }
    if (A.tipo === 'soco' && vejo) { this.audio.noise?.(0.3, 600, 0.3, 2); this.audio.blip(90, 0.3, 'square', 0.2, -40); }
    if (A.tipo === 'investida' && vejo) { this.audio.noise?.(1.4, 200, 0.35, 1); this.shake = 0.4; }
  },
  impactoBoss(e) {
    const vejo = this.zonaCaverna(this.me.pos[0], this.me.pos[2]);
    if (e.tipo === 'pisao' && vejo) { const L = this.cavEst().luta; if (L) { const p = W(L.pos[0], FY + 0.2, L.pos[1]); for (let k = 0; k < 40; k++) { const a = Math.random() * 6.28; this.particles.emit({ p: [p[0] + Math.cos(a) * 2, p[1], p[2] + Math.sin(a) * 2], v: [Math.cos(a) * 9, 1 + Math.random() * 2, Math.sin(a) * 9], life: 1.2, size: 0.5, col: [0.5, 0.45, 0.38, 0.6], g: 1, drag: 2, kind: 'poeira' }); } } this.shake = 1; this.audio.noise?.(0.8, 80, 0.6, 1); this.audio.blip(50, 0.5, 'sine', 0.4, -20); }
  },
  novaPedraNode(r) { const n = new Node('pedra'); n.mesh = this.cavPedraMesh[Math.floor(Math.random() * 3)]; n.sc(r); this.cavFxRoot.add(n); return n; },
  soltarPedra(pos, r, vel) {
    const n = this.novaPedraNode(r * (0.6 + Math.random() * 0.5));
    n.at(pos[0], pos[1], pos[2]);
    // velocidade em (u, v) → mundo
    const [x0, z0] = cavXZ(0, 0), [x1, z1] = cavXZ(vel[0], vel[2]);
    this.cavPedras.push({ n, p: pos.slice(), v: [x1 - x0, vel[1], z1 - z0], w: [(Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8], rot: [0, 0, 0], t: 0, r: n.scale[0] });
    if (this.cavPedras.length > 70) { const o = this.cavPedras.shift(); this.cavFxRoot.remove(o.n); }
  },

  // ------------------------------------------------------------ por quadro
  updateCaverna(dt, livre) {
    const c = this.cavEst(), agora = performance.now(), t = this.t;
    const C = this.cav;
    // perto o suficiente para animar?
    const pertoDe = (q) => { const [cu, cv] = cavUV(q[0], q[2]); return cu > -80 && cu < 140 && Math.abs(cv) < 60; };
    const perto = pertoDe(this.cam.pos) || pertoDe(this.me.pos) || (this.camOverride && pertoDe(this.camOverride.pos));
    // ---- portões e parede
    const f = cavFechados(c, c.luta);
    this.cavVis.grade = damp(this.cavVis.grade, f.grade ? 0 : 1, 1.2, dt);
    this.cavVis.portao = damp(this.cavVis.portao, f.portao ? 0 : 1, 0.9, dt);
    { const g0 = W(2.6, FY, 0); C.grade.at(g0[0], FY + this.cavVis.grade * 7.6, g0[2]); C.placaGrade.visible = this.cavVis.grade < 0.05; }
    { const p0 = W(28.9, FY, 0); C.portao.at(p0[0], FY + this.cavVis.portao * 6.9, p0[2]); C.placaPortao.visible = this.cavVis.portao < 0.05; }
    // parede: grupos já derrubados somem; quando a luta começa, as pedras caem do teto e fecham de novo
    const n = c.luta ? 0 : c.parede;
    if (this.cavReconstruir) {
      const R2 = this.cavReconstruir; R2.t += dt;
      C.parede.grupos.forEach((g, i) => { const k = cl((R2.t - i * 0.3) / 0.7, 0, 1); g.visible = k > 0; g.pos[1] = (1 - k * k) * 6; });
      if (R2.t > 3) { this.cavReconstruir = null; C.parede.grupos.forEach((g) => { g.pos[1] = 0; }); }
      if (Math.random() < 0.5 && perto) { const p = W(38.7, FY + 6, (Math.random() - 0.5) * 6); this.particles.emit({ p, v: [0, -2, 0], life: 1.4, size: 0.5, col: [0.5, 0.45, 0.4, 0.5], g: 2, drag: 1, kind: 'poeira' }); }
    } else C.parede.grupos.forEach((g, i) => { g.visible = i >= n; });
    // ---- gerador
    C.gerador.canos.forEach((cn, k) => { cn.visible = k < c.canos; C.gerador.lampG[k].mesh.mat.color = k < c.canos ? [0.1, 1, 0.2] : [1, 0.1, 0.05]; C.gerador.lampG[k].mesh.mat.emissive = k < c.canos ? [0.1, 1, 0.2] : [1, 0.05, 0.02]; });
    if (c.canos >= CAV_CANOS && perto && Math.random() < 0.25) { const p = C.gerador.ger.pos; const ex = W(CAV_GERADOR.u, 0, CAV_GERADOR.v); this.particles.emit({ p: [ex[0], terrainHeight(ex[0], ex[2]) + 3.1, ex[2]], v: [(Math.random() - 0.5) * 0.4, 1.4, (Math.random() - 0.5) * 0.4], life: 2.2, size: 0.3, col: [0.25, 0.25, 0.25, 0.4], g: -0.3, drag: 0.6, kind: 'poeira' }); }
    { const ex = W(CAV_GERADOR.u, 0, CAV_GERADOR.v); C.gerador.ger.pos[1] = terrainHeight(ex[0], ex[2]) + (c.canos >= CAV_CANOS ? Math.sin(t * 40) * 0.008 : 0); }
    // ---- botões: vermelho piscando → verde quando apertado (com o tempo correndo); somem as setas quando o portão abre
    for (const k of ['A', 'B']) {
      const B = C.botoes[k], ap = c.botoes?.[k], ms = ap ? ap.ms - (agora - this.cavSnapEm) : 0;
      const on = ap && ms > 0;
      B.cab.at(0, on ? 1.04 : 1.1, 0);
      const col = c.portao ? [0.2, 0.9, 0.3] : on ? [0.15, 1, 0.25] : [1, 0.12, 0.08];
      B.cab.mesh.mat.color = col; B.cab.mesh.mat.emissive = col.map((x) => x * 0.9); B.cab.mesh.mat.glow = c.portao ? 0.5 : on ? 2 : 0.6 + Math.sin(t * 5) * 0.5;
      B.anel.mesh.mat.color = col; B.anel.mesh.mat.emissive = col; B.anel.sc(on ? Math.max(0.05, ms / 1500) : 1); B.anel.mesh.mat.glow = c.portao ? 0.3 : 1.6 + Math.sin(t * 6) * 0.8;
      B.seta.visible = !c.portao && c.canos >= CAV_CANOS; B.seta.at(0, 3.6 + Math.sin(t * 3) * 0.25, 0).rot(0, t * 1.5, 0);
    }
    // ---- estátua de ouro (some da mão de quem já pegou? fica: é decoração)
    C.estOuro.mesh.mat.glow = 0.7 + Math.sin(t * 2) * 0.25;
    // ---- boss
    let L = c.luta;
    if (L && this.bossVis) {
      const B = this.bossVis, dk = Math.min(1, dt * 10);
      B.pos[0] += (L.pos[0] - B.pos[0]) * dk; B.pos[1] += (L.pos[1] - B.pos[1]) * dk; B.alt += (L.alt - B.alt) * dk;
      let dy = ((L.yaw - B.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; B.yaw += dy * dk;
      const dms = agora - this.cavSnapEm;
      L = { ...L, pos: B.pos, yaw: B.yaw, alt: B.alt, t: L.t + dms, ataque: L.ataque ? { ...L.ataque, ms: L.ataque.ms + dms } : null };
    }
    if (perto) this.boss.update(dt, t, { derrotado: c.derrotado, luta: L });
    for (const p of this.boss.parts) if (!perto) p.node.visible = false;
    // ---- efeitos
    this.cavFx(dt);
    // ---- tremor
    if (this.cavTremor > 0) { this.cavTremor -= dt; this.shake = Math.max(this.shake || 0, 0.35); if (Math.random() < 0.3) { const [mu, mv] = cavUV(this.me.pos[0], this.me.pos[2]); const p = W(mu + (Math.random() - 0.5) * 16, FY + cavTeto(mu, mv) - 0.5, mv + (Math.random() - 0.5) * 16); this.particles.emit({ p, v: [0, -3, 0], life: 1.5, size: 0.35, col: [0.45, 0.4, 0.35, 0.5], g: 4, drag: 0.5, kind: 'poeira' }); } }
    this.hudCaverna(c);
  },
  cavFx(dt) {
    const agora = performance.now();
    // pedras soltas: gravidade, quique no chão, giram e afundam/somem depois de 5 s
    for (let i = this.cavPedras.length - 1; i >= 0; i--) {
      const P = this.cavPedras[i]; P.t += dt;
      P.v[1] -= 22 * dt;
      P.p[0] += P.v[0] * dt; P.p[1] += P.v[1] * dt; P.p[2] += P.v[2] * dt;
      const ch = (this.chaoCaverna(P.p[0], P.p[2]) ?? terrainHeight(P.p[0], P.p[2])) + P.r * 0.6;
      if (P.p[1] < ch && P.t < 5) { P.p[1] = ch; if (P.v[1] < -1.5) { P.v[1] *= -0.35; if (Math.random() < 0.3 && Math.hypot(P.p[0] - this.me.pos[0], P.p[2] - this.me.pos[2]) < 30) this.audio.noise?.(0.08, 300 + Math.random() * 300, 0.05, 2); } else P.v[1] = 0; P.v[0] *= 0.82; P.v[2] *= 0.82; P.w = P.w.map((w) => w * 0.85); }
      for (let k = 0; k < 3; k++) P.rot[k] += P.w[k] * dt;
      if (P.t > 5) P.p[1] -= dt * P.r * 1.4; // afunda no chão
      P.n.at(P.p[0], P.p[1], P.p[2]).rot(P.rot[0], P.rot[1], P.rot[2]);
      if (P.t > 5 + 1.2) { this.cavFxRoot.remove(P.n); this.cavPedras.splice(i, 1); }
    }
    // marcas no chão (pulsam)
    for (let i = this.cavMarcas.length - 1; i >= 0; i--) { const M = this.cavMarcas[i]; M.t += dt; M.n.mesh.mat.opacity = 0.25 + 0.25 * (0.5 + 0.5 * Math.sin(M.t * 14)); if (agora > M.ate) { this.cavFxRoot.remove(M.n); this.cavMarcas.splice(i, 1); } }
    // arremessos (arco)
    for (let i = this.cavVoando.length - 1; i >= 0; i--) {
      const V = this.cavVoando[i]; V.t += dt; const k = Math.min(1, V.t / V.dur);
      if (!V.n.parent) this.cavFxRoot.add(V.n);
      const x = V.de[0] + (V.para[0] - V.de[0]) * k, y = V.de[1] + (V.para[1] - V.de[1]) * k + Math.sin(k * Math.PI) * V.alt, z = V.de[2] + (V.para[2] - V.de[2]) * k;
      V.n.at(x, y, z).rot(V.t * 6, V.t * 4, 0);
      if (k >= 1) {
        this.cavFxRoot.remove(V.n); this.cavVoando.splice(i, 1);
        if (V.tipo === 'pedra') { for (let q = 0; q < 4; q++) this.soltarPedra(V.para, 0.45, [(Math.random() - 0.5) * 6, 2 + Math.random() * 3, (Math.random() - 0.5) * 6]); this.audio.noise?.(0.4, 160, 0.3, 1); }
        else { this.particles.confetti?.(V.para, 6); this.audio.splat?.(); }
        for (let q = 0; q < 16; q++) this.particles.emit({ p: V.para.slice(), v: [(Math.random() - 0.5) * 5, Math.random() * 2.5, (Math.random() - 0.5) * 5], life: 0.9, size: 0.35, col: [0.5, 0.45, 0.38, 0.55], g: 1, drag: 2, kind: 'poeira' });
      }
    }
    // ondas sonoras: anel que se expande (15 m/s)
    for (let i = this.cavOndas.length - 1; i >= 0; i--) {
      const O = this.cavOndas[i]; O.t += dt;
      if (!O.n) { const g = new Geo(); g.put(cylinder(1, 1, 1, 64, false), [0, 0.5, 0], [0, 0, 0], 1, [1, 1, 1]); O.n = new Node('onda'); O.n.mesh = this.R.createMesh(g, { color: [0.2, 0.9, 1], emissive: [0.2, 0.9, 1], glow: 1.6, opacity: 0.45, castShadow: false, doubleSide: true }); this.cavFxRoot.add(O.n); }
      const r = 2 + 15 * O.t, p = W(O.u, FY, O.v);
      O.n.at(p[0], FY, p[2]).sc([r, 0.9 + Math.sin(O.t * 30) * 0.1, r]); O.n.mesh.mat.opacity = 0.5 * (1 - O.t / 1.75);
      if (O.t > 1.75) { this.cavFxRoot.remove(O.n); this.cavOndas.splice(i, 1); }
    }
  },
  hudCaverna(c) {
    const bh = $('bossHud'), vd = $('cavVidas'), at = $('cavAtaque'), L = c.luta, agora = performance.now();
    const meuTrancado = L && L.participantes.includes(this.slot);
    if (L && L.fase !== 'caido') {
      bh.hidden = false;
      const vivos = L.participantes.length, tot = L.todos?.length || vivos;
      const h = `<div class="tit">🤖 REI DA SUCATA <span>${L.fase === 'montando' ? 'se montando…' : `${vivos}/${tot} de pé`}</span></div><div class="barra"><i style="width:${(100 * L.hp / L.hpMax).toFixed(1)}%"></i></div><small>${fmt(L.hp)} / ${fmt(L.hpMax)} · prêmio: S$ ${fmt(BOSS.premio)} para todos online · núcleo do peito = 3× dano</small>`;
      if (bh._h !== h) { bh.innerHTML = h; bh._h = h; }
    } else if (this.cavBanner && agora < this.cavBanner.ate) {
      bh.hidden = false; const h = `<div class="tit">${this.cavBanner.txt}</div>`; if (bh._h !== h) { bh.innerHTML = h; bh._h = h; }
    } else bh.hidden = true;
    if (meuTrancado) {
      vd.hidden = false; const v = L.vidas[this.slot] || 0;
      const h = '❤️'.repeat(v) + '🖤'.repeat(Math.max(0, BOSS.vidas - v)); if (vd._h !== h) { vd.textContent = h; vd._h = h; }
    } else vd.hidden = true;
    if (this.cavAvisoAtaque && agora < this.cavAvisoAtaque.ate && meuTrancado) { at.hidden = false; if (at._t !== this.cavAvisoAtaque.txt) { at.textContent = this.cavAvisoAtaque.txt; at._t = this.cavAvisoAtaque.txt; } }
    else if (this.cavNumero && agora < this.cavNumero.ate) { at.hidden = false; const tx = this.cavNumero.txt; if (at._t !== tx) { at.textContent = tx; at._t = tx; } at.classList.toggle('fraco', !!this.cavNumero.fraco); }
    else at.hidden = true;
    // vermelho na tela quando leva golpe
    const dor = this.cavDorEm ? Math.max(0, 1 - (agora - this.cavDorEm) / 700) : 0; // some em 0,7 s
    if (dor !== this.cavDorUlt) { this.cavDorUlt = dor; document.body.style.setProperty('--dor', (dor * 0.45).toFixed(2)); }
  },

  // ------------------------------------------------------------ luzes da caverna (até 8, as mais perto da câmera)
  luzesCaverna(cam) {
    const [u] = cavUV(cam[0], cam[2]);
    if (u < -40 || !this.cavPertoCam()) return [];
    const L = [];
    for (const l of this.cav.luzes) {
      if (l.botao && this.cavEst().portao) continue;
      if (l.gerador && this.cavEst().canos < CAV_CANOS) continue;
      const d = Math.hypot(l.pos[0] - cam[0], l.pos[1] - cam[1], l.pos[2] - cam[2]);
      L.push([d - (l.ouro ? 10 : 0), l]);
    }
    // núcleo do boss (laranja) e onda sonora (ciano)
    const c = this.cavEst();
    if (c.luta) { const p = this.boss.centro(); L.push([0, { pos: p, col: [3.2, 1.4, 0.3].map((x) => x * (0.7 + this.boss.flash)), range: 16 }]); }
    for (const O of this.cavOndas) { const p = W(O.u, FY + 1, O.v); L.push([1, { pos: p, col: [0.4, 2, 2.4], range: 6 + 15 * O.t }]); }
    L.sort((a, b) => a[0] - b[0]);
    return L.slice(0, 8).map((x) => x[1]);
  },
  cavPertoCam() { const [u, v] = cavUV(this.cam.pos[0], this.cam.pos[2]); return u > -40 && u < 125 && Math.abs(v) < 40; },
  cavCameraDentro() { const [u, v] = cavUV(this.cam.pos[0], this.cam.pos[2]); return u > -9 && cavSDF(u, v) < 0.3; },
};
