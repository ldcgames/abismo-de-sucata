// Caverna dos guardiões no jogo: chão/colisão (escada, caverna, arena), portas-cofre (E), painel de convite,
// convite recebido (15 s), batalha (guardião animado, avisos no chão, projéteis, efeitos), HUD e luzes.
// Misturado na classe Game (main.js) com Object.assign(Game.prototype, GuardioesJogo).
import { Node } from '../engine/renderer.js';
import { Geo, MAT, cylinder, torus, icosphere, box, sphere, lathe, noise3 } from '../engine/geometry.js';
import { CAV, CAV_SALAO, CAV_PORTAS, CAV_BOCA_U, ESCADA, cavUV, cavXZ, cavSDF, cavTeto, chaoEscada, colidirEscada, arenaCentro, arenaEm, ARENA, terrainHeight } from '../../shared/world.js';
import { GUARDIOES, VIDA_JOGADOR, CONVITE_MS, posBroca } from '../../shared/bosses.js';
import { ESTATUA_PECAS } from '../../shared/data.js';
import { construirCaverna, W } from '../entities/caverna.js';
import { construirArena } from '../entities/arena.js';
import { Guardiao, brocaSolta } from '../entities/guardioes.js';
import { damp } from '../engine/math.js';

const FY = CAV.FY;
const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('pt-BR');
const cl = (x, a, b) => Math.max(a, Math.min(b, x));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NOME_PECA = Object.fromEntries(ESTATUA_PECAS.map((p) => [p.id, p.nome]));
const AVISO = {
  pedra: '🪨 Ele está arrancando uma pedra da parede! Corra do círculo quando ela for jogada!',
  onda: '💥 ONDA DE CHOQUE! PULE quando o anel chegar em você!',
  soco: '👊 SOCO! Saia da frente dele!',
  investida: '🚚 INVESTIDA! Saia da faixa vermelha!',
  lava: '🌋 Pedras de lava! Saia dos círculos — e não pise na lava!',
  chamas: '🔥 SOPRO DE FOGO! Fique atrás dele ou longe!',
  rachadura: '⚡ RACHADURAS! Pule por cima ou saia das faixas!',
  brasas: '☄️ Chuva de brasas! Continue se mexendo!',
  cavar: '🕳️ Ele entrou na terra… CORRA quando o chão tremer embaixo de você!',
  broca: '🌀 BROCA! Saia da linha — ela volta!',
  garras: '✋ Garras! Afaste-se!',
  tremor: '⛰️ O teto vai desabar! Saia dos círculos!',
  giro: '🌪️ GIRO! Ele abriu os braços — o golpe pega TODO MUNDO na sala! Se você estiver com pouca vida, cuidado!',
};
const COR_MARCA = [1, 0.12, 0.05];

export const GuardioesJogo = {
  initGuardioes() {
    this.gCav = construirCaverna(this.R);
    this.scene.add(this.gCav.root);
    this.gArenas = {};    // nível → { root, luzes }
    this.gModelos = {};   // nível → Guardiao
    this.gFx = new Node('guardioes_fx'); this.scene.add(this.gFx);
    this.gSnap = { lista: [], lobbies: [] }; this.gSnapEm = 0;
    this.gBat = null;     // a minha batalha { id, nivel, arena, hpMax }
    this.gAtk = null;     // ataque em andamento (relógio local)
    this.gMarcas = []; this.gVoando = []; this.gPedras = []; this.gAneis = []; this.gPocas = []; this.gBroca = null;
    this.gConvite = null; this.gLobby = null; this.gSel = new Set();
    this.gVis = null;     // posição suavizada do guardião
    this.gPedraMesh = [0, 1, 2].map((s) => {
      const ic = icosphere(1, 1);
      for (let k = 0; k < ic.p.length; k += 3) { const f = 1 + 0.3 * noise3(ic.p[k] * 2 + s, ic.p[k + 1] * 2, ic.p[k + 2] * 2); ic.p[k] *= f; ic.p[k + 1] *= f * 0.85; ic.p[k + 2] *= f; }
      ic.recomputeNormals(); const g = new Geo(); g.put(ic, [0, 0, 0], [0, 0, 0], 1, [0.4, 0.36, 0.31], MAT.ROCHA);
      return this.R.createMesh(g, { rough: 0.9 });
    });
    { const g = new Geo(); const ic = icosphere(1, 1); g.put(ic, [0, 0, 0], [0, 0, 0], 1, [1, 1, 1]); this.gLavaMesh = this.R.createMesh(g, { color: [1, 0.36, 0.05], emissive: [1, 0.3, 0.03], glow: 1.5, castShadow: false }); }
    const hud = $('hud');
    for (const [id, cls] of [['bossHud', ''], ['gVida', ''], ['gAviso', ''], ['gConvite', ''], ['gBanner', '']]) { const d = document.createElement('div'); d.id = id; d.hidden = true; if (cls) d.className = cls; hud.appendChild(d); }
  },

  // ------------------------------------------------------------ estado vindo do servidor
  snapGuardioes(s) {
    const G = s.guardioes; if (!G) return;
    this.gSnap = G; this.gSnapEm = performance.now();
    const B = this.minhaBatalhaSnap();
    if (B) { if (!this.gVis) this.gVis = { x: B.pos[0], z: B.pos[1], yaw: B.yaw }; }
    else this.gVis = null;
    // ficou na arena sem batalha (caiu a internet, recarregou): volta para a base
    if (!B && !this.gBat && arenaEm(this.me.pos[0], this.me.pos[1], this.me.pos[2]) >= 0) {
      this.gPerdido = (this.gPerdido || 0) + 1;
      if (this.gPerdido > 6) { this.gPerdido = 0; this.irParaBase(); }
    } else this.gPerdido = 0;
  },
  minhaBatalhaSnap() { const id = this.gBat?.id; return id ? this.gSnap.lista.find((b) => b.id === id) || null : null; },
  irParaBase() {
    const st = this.stations[this.slot]; const me = this.me;
    me.pos = st.toWorld(-1.9, 1.55, 10); me.vel = [0, 0, 0]; me.voo = null; me.stunUntil = 0; me.modo = 'terra'; me.arma = null;
    this.camAlvo = null; this.sendAcc = 1;
  },
  teleportar(p) { const me = this.me; me.pos = p.slice(); me.vel = [0, 0, 0]; me.voo = null; me.stunUntil = 0; me.modo = 'terra'; me.grounded = true; this.camAlvo = null; this.sendAcc = 1; },

  // ------------------------------------------------------------ chão e colisão
  // chão da escada, da caverna (paredes = chão muito alto) e da arena; null fora delas
  chaoGuardioes(x, z, y = this.me?.pos[1] ?? 0) {
    if (y > ARENA.y - 60) {
      const k = arenaEm(x, y, z); if (k < 0) return null;
      const c = arenaCentro(k), d = Math.hypot(x - c[0], z - c[2]);
      return d < ARENA.r + 1.4 ? ARENA.y : ARENA.y + 3; // borda: degrau baixo (a parede de verdade é o colidir)
    }
    const [u, v] = cavUV(x, z);
    if (u < ESCADA.u0 - 1 || u > CAV_SALAO.u + CAV_SALAO.r + 3 || Math.abs(v) > CAV_SALAO.r + 3) return null;
    const he = chaoEscada(x, z); if (he !== null && u < CAV_BOCA_U + 0.4) return he;
    if (u > CAV_BOCA_U - 0.3) {
      if (y > FY + 15) return null; // por cima do morro
      const d = cavSDF(u, v);
      if (d < -0.45) return FY;
      if (u < CAV_BOCA_U + 0.4 && Math.abs(v) < 3.2) return FY; // a boca
      return FY + 60; // parede
    }
    return null;
  },
  // dentro da caverna, da escada ou da arena: sem escorregar e sem a parede invisível
  zonaGuardioes(x, z, y = this.me?.pos[1] ?? 0) {
    if (y > ARENA.y - 60) return arenaEm(x, y, z) >= 0;
    const [u, v] = cavUV(x, z);
    return (u > CAV_BOCA_U - 0.4 && cavSDF(u, v) < 0.5 && y < FY + 15) || (u > ESCADA.u0 - 3 && u <= CAV_BOCA_U && Math.abs(v) < ESCADA.meia + 1);
  },
  colidirGuardioes(pos) {
    // blocos de rocha das portas-cofre
    const [u, v] = cavUV(pos[0], pos[2]);
    if (u > 5 && Math.abs(pos[1] - FY) < 4) for (const P of CAV_PORTAS) {
      const fx = -Math.cos(P.ang), fv = -Math.sin(P.ang); // frente da porta (para o centro)
      const du = u - P.u, dv = v - P.v, lz = du * fx + dv * fv, lx = -du * fv + dv * fx;
      const fr = Math.abs(lx) < 4.6 ? 1.3 : -0.2;
      if (Math.abs(lx) < 5.1 && lz < fr && lz > -4) { const k = fr - lz; const [x1, z1] = cavXZ(u + fx * k, v + fv * k); pos[0] = x1; pos[2] = z1; }
    }
    // arena: o guardião é sólido
    colidirEscada(pos, 0.35); // muretas da escada
    // arena: o golpe nunca joga ninguém para fora da parede nem acima do teto (antes "parede" virava chão a +60 m: ia pro céu)
    if (pos[1] > ARENA.y - 60) {
      const k = this.gBat ? this.gBat.arena : arenaEm(pos[0], pos[1], pos[2]);
      if (k >= 0) {
        const c = arenaCentro(k), dx = pos[0] - c[0], dz = pos[2] - c[2], d = Math.hypot(dx, dz) || 1, R = ARENA.r + 0.6;
        if (d > R) { pos[0] = c[0] + dx / d * R; pos[2] = c[2] + dz / d * R; if (this.me?.voo) { this.me.voo.v[0] *= -0.3; this.me.voo.v[1] *= -0.3; } }
        if (pos[1] > ARENA.y + ARENA.teto * 0.55) { pos[1] = ARENA.y + ARENA.teto * 0.55; if (this.me && this.me.vel[1] > 0) this.me.vel[1] = 0; }
        if (pos[1] < ARENA.y - 1) pos[1] = ARENA.y;
      }
    }
    const B = this.minhaBatalhaSnap();
    if (B && this.gVis && !B.oculto && B.fase !== 'vitoria') {
      const c = arenaCentro(B.arena), bx = c[0] + this.gVis.x, bz = c[2] + this.gVis.z, R = GUARDIOES[B.nivel].raio;
      const dx = pos[0] - bx, dz = pos[2] - bz, d = Math.hypot(dx, dz) || 1;
      if (d < R && pos[1] < ARENA.y + 4) { pos[0] = bx + dx / d * R; pos[2] = bz + dz / d * R; }
    }
  },
  gTetoBate(x, y, z) {
    if (y > ARENA.y - 60) { const k = arenaEm(x, y, z); if (k < 0) return false; const c = arenaCentro(k); const d = Math.hypot(x - c[0], z - c[2]); return d > ARENA.rParede - 0.8 || y > ARENA.y + ARENA.teto * (0.62 + 0.38 * Math.sqrt(Math.max(0, 1 - (d / ARENA.rParede) ** 2))) - 1; }
    const [u, v] = cavUV(x, z); if (u < CAV_BOCA_U - 0.2 || u > 40 || Math.abs(v) > 20) return false;
    // portas-cofre e a rocha em volta delas
    if (u > 5 && y < FY + 9) for (const P of CAV_PORTAS) { const fx = -Math.cos(P.ang), fv = -Math.sin(P.ang), du = u - P.u, dv = v - P.v, lz = du * fx + dv * fv, lx = -du * fv + dv * fx; if (Math.abs(lx) < 5.2 && lz < 1.2 && lz > -4) return true; }
    if (u < 6.3 && Math.abs(v) < 3.6 && y > FY + 4.05 && y < FY + 16) return true; // vigas das escoras do túnel
    const d = cavSDF(u, v); return d < 0.6 && y > FY + cavTeto(u, v) - 0.45 && y < FY + 16;
  },

  // ------------------------------------------------------------ portas (E) e convites
  promptGuardioes(livre) {
    const me = this.me, I = this.input;
    if (me.modo !== 'terra' || this.gBat) return null;
    const [u, v] = cavUV(me.pos[0], me.pos[2]);
    if (u < 5 || u > 40 || Math.abs(me.pos[1] - FY) > 3) return null;
    for (const P of CAV_PORTAS) {
      if (Math.hypot(u - P.uf, v - P.vf) > 4.2) continue;
      const def = GUARDIOES[P.nivel];
      if (this.gLobby) return `⏳ Esperando os convidados… <span class="nota">(${Math.max(0, Math.ceil((this.gLobby.fimLocal - performance.now()) / 1000))} s)</span>`;
      if (livre && I.hit('KeyE')) { this.gPorta = P.nivel; this.gSel = new Set(); this.ui.abrir('porta'); }
      return `<kbd>E</kbd>Porta ${def.rotulo}: <b>${def.nome}</b> <span class="nota">(sozinho ou com amigos)</span>`;
    }
    return null;
  },
  proximaPeca(nivel) {
    const g = GUARDIOES[nivel].pecas.find((gr) => gr.some((id) => !this.perfil.estatua.colocadas.includes(id)));
    return g ? g.filter((id) => !this.perfil.estatua.colocadas.includes(id)).map((id) => NOME_PECA[id]).join(' + ') : null;
  },
  // painel da porta (no painel do jogo): sozinho, convidar todos ou escolher quem
  painelPortaHtml() {
    const nivel = this.gPorta, def = GUARDIOES[nivel];
    const prox = this.proximaPeca(nivel);
    const ocupados = new Set(); for (const b of this.gSnap.lista) for (const s of Object.keys(b.part)) if (b.part[s].vivo) ocupados.add(s);
    const outros = Object.entries(this.remotos).filter(([s, r]) => r.conectado !== false && s !== this.slot);
    let h = `<div class="portaInfo nivel-${nivel}"><div class="nivelTag">${def.rotulo}</div><h3>${esc(def.nome)}</h3>
      <p>Prêmio por vitória: <b>S$ ${fmt(def.premio)}</b>, dividido entre quem vencer junto. ${prox ? `Próxima peça da sua estátua: <b>${esc(prox)}</b>.` : 'Você já tem todas as peças deste guardião (agora é só o dinheiro).'}</p>
      <p class="nota">Vida do guardião: ${fmt(def.hp)} sozinho (+55% por jogador). Mire no ponto que brilha: ele leva o <b>dobro</b> de dano. Você aguenta ${VIDA_JOGADOR} de vida; se cair, volta para a sua base. Só sai da arena vencendo ou caindo.</p></div>`;
    if (this.gLobby) {
      const L = this.gLobby, rest = Math.max(0, Math.ceil((L.fimLocal - performance.now()) / 1000));
      h += `<h3>⏳ Esperando respostas — começa em ${rest} s</h3><div class="lista">`;
      for (const s of L.convidados) { const nome = this.remotos[s]?.nome || s; const st = L.aceitos.includes(s) ? '✅ aceitou' : L.recusou?.includes(s) ? '❌ recusou' : '… pensando'; h += `<div class="item"><div>${esc(nome)}</div><div class="nota">${st}</div></div>`; }
      return h + `</div><p><button data-gcancelar="1" class="fraco">Cancelar</button></p>`;
    }
    h += `<p><button data-gsozinho="1" class="grande">⚔️ Entrar sozinho agora</button></p>`;
    if (outros.length) {
      h += `<h3>Convidar jogadores deste servidor <span class="nota">(até 4 · eles têm 15 s para aceitar)</span></h3><div class="lista">`;
      for (const [s, r] of outros) {
        const oc = ocupados.has(s);
        h += `<div class="item"><label class="conv"><input type="checkbox" data-gsel="${s}" ${this.gSel.has(s) ? 'checked' : ''} ${oc ? 'disabled' : ''}> ${esc(r.nome || s)}</label><div class="nota">${oc ? 'em batalha' : ''}</div></div>`;
      }
      h += `</div><p><button data-gconvidar="sel" ${this.gSel.size ? '' : 'disabled'}>✉️ Convidar selecionados (${this.gSel.size})</button> <button data-gconvidar="todos">📣 Convidar todo mundo</button></p>`;
    } else h += `<p class="nota">Ninguém mais neste servidor agora. Para lutar com amigos, entre numa sala com eles.</p>`;
    return h;
  },
  ligarPainelPorta(corpo) {
    corpo.querySelectorAll('[data-gsel]').forEach((c) => (c.onchange = () => { if (c.checked && this.gSel.size < 4) this.gSel.add(c.dataset.gsel); else this.gSel.delete(c.dataset.gsel); this.ui.render(); }));
    const enviar = async (convidar) => {
      // manda a posição de agora antes do pedido (a sala confere se está na porta); se a sala ainda tiver a posição velha,
      // espera ela aceitar a nova e tenta de novo, sem mostrar erro à toa
      const pedir = async () => { this.enviarEstado(); await new Promise((ok) => setTimeout(ok, 150)); return this.net.action({ tipo: 'guardiao_porta', nivel: this.gPorta, convidar }); };
      let { res: r, perfil } = await pedir();
      for (let k = 0; k < 2 && !r?.ok && /perto da porta/.test(r?.msg || ''); k++) { await new Promise((ok) => setTimeout(ok, 900)); ({ res: r, perfil } = await pedir()); }
      if (perfil) this.perfil = perfil;
      if (!r?.ok) { this.ui.aviso(r?.msg || 'Ação recusada', 'ruim'); this.audio.erro(); this.ui.render(); return; }
      if (r?.ok && r.msg) this.ui.aviso(r.msg, 'info', 5000);
      if (!r?.ok) return;
      if (!convidar || (Array.isArray(convidar) && !convidar.length)) this.ui.fechar();
      else this.ui.render();
    };
    corpo.querySelectorAll('[data-gsozinho]').forEach((b) => (b.onclick = () => { b.disabled = true; enviar(null); }));
    corpo.querySelectorAll('[data-gconvidar]').forEach((b) => (b.onclick = () => { b.disabled = true; enviar(b.dataset.gconvidar === 'todos' ? 'todos' : [...this.gSel]); }));
    corpo.querySelectorAll('[data-gcancelar]').forEach((b) => (b.onclick = async () => { await this.acao({ tipo: 'guardiao_cancelar' }); this.gLobby = null; this.ui.render(); }));
  },
  responderGuardiao(sim) {
    const C = this.gConvite; if (!C) return;
    this.gConvite = null; $('gConvite').hidden = true;
    this.acao({ tipo: 'guardiao_resposta', id: C.id, sim }).then((r) => { if (r && !r.ok) this.ui.aviso(r.msg, 'ruim'); });
  },

  // ------------------------------------------------------------ eventos
  eventoGuardioes(e) {
    const nome = (s) => (s === this.slot ? 'Você' : this.remotos[s]?.nome || 'Alguém');
    const meu = (id) => this.gBat && this.gBat.id === id;
    switch (e.t) {
      case 'guardiao_convite':
        if (e.para.includes(this.slot) && !this.gBat) {
          this.gConvite = { id: e.id, nivel: e.nivel, de: e.de, nome: e.nome, fimLocal: performance.now() + CONVITE_MS - 300 };
          this.audio.alarm?.();
        }
        return true;
      case 'guardiao_lobby':
        if (e.host === this.slot) {
          if (e.acabou) { this.gLobby = null; if (this.ui.aberto === 'porta') this.ui.fechar(); if (e.cancelado) this.ui.aviso('Convite cancelado', 'info'); }
          else { const ant = this.gLobby; this.gLobby = { ...e, fimLocal: ant?.id === e.id ? ant.fimLocal : performance.now() + Math.max(0, CONVITE_MS - 200) }; if (this.ui.aberto === 'porta') this.ui.render(); }
        }
        if (e.acabou && this.gConvite?.id === e.id) { this.gConvite = null; $('gConvite').hidden = true; }
        return true;
      case 'guardiao_inicio': {
        const eu = e.part.includes(this.slot);
        if (eu) {
          this.gBat = { id: e.id, nivel: e.nivel, arena: e.arena, hpMax: e.hpMax, hp: VIDA_JOGADOR, ini: performance.now() };
          this.gConvite = null; $('gConvite').hidden = true; this.gLobby = null;
          if (this.ui.aberto) this.ui.fechar();
          if (this.pesca.estado !== 'off') this.cancelarPesca?.();
          this.teleportar(e.spawn[this.slot]);
          const c = arenaCentro(e.arena); this.me.camYaw = this.me.vYaw = Math.atan2(c[0] - this.me.pos[0], c[2] - this.me.pos[2]); this.me.camPitch = this.me.vPitch = 0.1;
          this.gLimparFx(); this.gVis = null; this.gAtk = null;
          const def = GUARDIOES[e.nivel];
          this.gBannerSet(`⚔️ ${def.rotulo}: ${def.nome.toUpperCase()}`, 3500);
          this.ui.aviso(e.part.length > 1 ? `⚔️ Batalha com ${e.part.map(nome).join(', ')}! Mire no ponto que brilha (dano em dobro).` : '⚔️ Batalha! Mire no ponto que brilha (dano em dobro).', 'ruim', 6000);
          this.audio.blip(60, 2.2, 'sawtooth', 0.18, -20); this.audio.noise?.(1.6, 120, 0.4, 1); this.shake = 0.6;
        } else if (e.part.some((s) => this.remotos[s])) this.ui.aviso(`⚔️ ${e.part.map(nome).join(', ')} entrou(aram) na porta ${GUARDIOES[e.nivel].rotulo} — ${GUARDIOES[e.nivel].nome}`, 'info', 5000);
        return true;
      }
      case 'guardiao_ataque':
        if (!meu(e.id)) return true;
        this.gAtk = { ...e, local: performance.now() - 40 };
        for (const I of e.imp) if (!I.segue && I.tipo !== 'todos') this.gMarca(I, this.gAtk);
        this.gAvisoTxt = { txt: AVISO[e.atk] || 'Cuidado!', ate: performance.now() + Math.min(3200, e.prep + 600) };
        this.audio.blip(e.atk === 'onda' || e.atk === 'tremor' ? 90 : 200, 1.2, 'sawtooth', 0.06, 80);
        if (e.atk === 'cavar') { this.gBrocaSom = true; }
        if (e.atk === 'giro') {
          // giro: a sala toda treme e um vendaval de poeira sai dele (o dano vem para todos)
          this.audio.blip(70, 2.4, 'sawtooth', 0.12, 160);
          setTimeout(() => { if (!this.gBat) return; const p = this.gW(e.pos[0], e.pos[1], 0.2); for (let k = 0; k < 4; k++) setTimeout(() => this.gPoeira(p, 50, 14), k * 300); this.shake = 1.2; this.audio.noise?.(1.6, 120, 0.6, 1); }, e.prep + 500);
        }
        return true;
      case 'guardiao_marca': {
        if (!meu(e.id) || !this.gAtk) return true;
        const I = this.gAtk.imp.find((x) => x.uid === e.uid); if (!I) return true;
        I.x = e.x; I.z = e.z; I.fixo = true; this.gMarca(I, this.gAtk);
        // pedra/lava saem da mão agora
        if (I.fx === 'pedra' || I.fx === 'lava') this.gArremesso(I, this.gAtk);
        return true;
      }
      case 'guardiao_golpe':
        if (meu(e.id) && e.slot === this.slot) {
          const me = this.me; this.gBat.hp = e.hp;
          if (Math.hypot(e.kb[0], e.kb[1]) > 0.5) { me.voo = { v: [e.kb[0], e.kb[1]], t: 0 }; me.vel[1] = e.kb[2]; me.grounded = false; me.pos[1] += 0.05; me.stunUntil = performance.now() + 450; }
          me.emote = null;
          this.shake = Math.max(this.shake || 0, 0.5); this.audio.bonk(); this.gDorEm = performance.now();
        }
        return true;
      case 'guardiao_morreu':
        if (e.slot === this.slot && meu(e.id)) {
          this.gBat = null; this.gAtk = null; this.gLimparFx();
          this.irParaBase();
          this.ui.aviso(e.saiu ? 'Você saiu da batalha.' : '☠️ O guardião te derrubou! Você voltou para a sua base.', 'ruim', 6000);
        } else if (meu(e.id)) this.ui.aviso(`☠️ ${e.nome || nome(e.slot)} caiu na batalha`, 'info');
        return true;
      case 'guardiao_dano':
        if (!meu(e.id)) return true;
        if (this.gModelo) this.gModelo.flash = e.fraco ? 1 : 0.4;
        if (e.de === this.slot) this.gNumero = { txt: e.fraco ? `-${fmt(e.dano)} PONTO FRACO!` : `-${fmt(e.dano)}`, fraco: e.fraco, ate: performance.now() + 700 };
        return true;
      case 'guardiao_caiu':
        if (!meu(e.id)) return true;
        this.gAtk = null; this.gLimparMarcas();
        this.gBannerSet('🏆 VOCÊS VENCERAM!', 4000);
        this.audio.blip(70, 1.6, 'sawtooth', 0.25, -30); this.audio.noise?.(1.5, 160, 0.45, 1); this.shake = 1;
        if (this.gModelo) { const c = this.gModelo.centro(); this.explosao(c, false); for (let k = 0; k < 5; k++) setTimeout(() => this.explosao([c[0] + (Math.random() - 0.5) * 5, c[1] + (Math.random() - 0.5) * 4, c[2] + (Math.random() - 0.5) * 5], false), 250 + k * 300); }
        return true;
      case 'guardiao_vitoria': {
        const ganhei = e.ganhadores.includes(this.slot);
        if (ganhei) {
          this.gBat = null; this.gLimparFx();
          this.teleportar(e.saida[this.slot]);
          const [u, v] = [0, 0]; void u; void v;
          this.me.camYaw = this.me.vYaw = Math.atan2(-CAV.d[0], -CAV.d[1]); this.me.camPitch = this.me.vPitch = 0.15;
          const pc = e.pecas[this.slot];
          const txt = `🏆 ${GUARDIOES[e.nivel].nome} derrotado! +S$ ${fmt(e.parte)}` + (pc ? ` · peça da estátua: ${pc.map((id) => NOME_PECA[id]).join(' + ')}` : '');
          this.ui.aviso(txt + (e.ganhadores.length > 1 ? ` (prêmio dividido entre ${e.ganhadores.length})` : ''), 'ok', 9000);
          this.gBannerSet(pc ? `🗿 +${pc.map((id) => NOME_PECA[id]).join(' + ')} · +S$ ${fmt(e.parte)}` : `🏆 +S$ ${fmt(e.parte)}`, 6000);
          this.audio.coin(); setTimeout(() => this.audio.coin(), 180); setTimeout(() => this.audio.coin(), 360);
        } else if (e.ganhadores.some((s) => this.remotos[s])) this.ui.aviso(`🏆 ${e.ganhadores.map(nome).join(', ')} venceu(ram) o ${GUARDIOES[e.nivel].nome}!`, 'ok', 5000);
        return true;
      }
      case 'guardiao_fim':
        if (meu(e.id)) { this.gBat = null; this.gAtk = null; this.gLimparFx(); if (!e.venceu) this.ui.aviso('A batalha acabou.', 'info'); }
        return true;
    }
    return false;
  },

  // ------------------------------------------------------------ avisos no chão (marcas) e projéteis
  // posição de mundo de um ponto local da minha arena
  gW(x, z, y = 0) { const c = arenaCentro(this.gBat?.arena ?? 0); return [c[0] + x, ARENA.y + y, c[2] + z]; },
  gMarca(I, A) {
    const local = (t) => A.local + (t - A.ini);
    const ini = performance.now(), fim = local(I.ate || I.t) + 80;
    const g = new Geo(); let n;
    const cor = I.fx === 'lava' || I.fx === 'brasa' || I.fx === 'chamas' || I.fx === 'rachadura' ? [1, 0.35, 0.03] : COR_MARCA;
    if (I.tipo === 'circulo') { g.put(cylinder(I.r, I.r, 0.04, 40), [0, 0, 0], [0, 0, 0], 1, [1, 1, 1]); g.put(torus(I.r, 0.07, 48, 4), [0, 0.03, 0], [0, 0, 0], 1, [1.6, 1.6, 1.6]); }
    else if (I.tipo === 'anel') { g.put(torus(1, 0.03, 64, 4), [0, 0.03, 0], [0, 0, 0], 1, [1.6, 1.6, 1.6]); }
    else if (I.tipo === 'faixa' || I.tipo === 'broca') { const L = Math.hypot(I.x1 - I.x0, I.z1 - I.z0); g.put(box(I.larg, 0.04, L), [0, 0, L / 2], [0, 0, 0], 1, [1, 1, 1]); }
    else if (I.tipo === 'leque') { const N = 20, ab = I.abre + (I.varre || 0); for (let k = 0; k < N; k++) { const a0 = -ab + (2 * ab * k) / N, a1 = -ab + (2 * ab * (k + 1)) / N; const vi = g.vcount; g.p.push(0, 0, 0, Math.sin(a0) * I.len, 0, Math.cos(a0) * I.len, Math.sin(a1) * I.len, 0, Math.cos(a1) * I.len); g.n.push(0, 1, 0, 0, 1, 0, 0, 1, 0); g.c.push(1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1); g.u.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); g.i.push(vi, vi + 2, vi + 1); } }
    n = new Node('marca'); n.mesh = this.R.createMesh(g, { color: cor, emissive: cor, glow: 1.2, opacity: 0.42, castShadow: false, doubleSide: true, rough: 1 });
    const ox = I.tipo === 'faixa' || I.tipo === 'broca' ? I.x0 : I.x, oz = I.tipo === 'faixa' || I.tipo === 'broca' ? I.z0 : I.z;
    const p = this.gW(ox, oz, 0.07); n.at(p[0], p[1], p[2]);
    if (I.tipo === 'faixa' || I.tipo === 'broca') n.rot(0, Math.atan2(I.x1 - I.x0, I.z1 - I.z0), 0);
    if (I.tipo === 'leque') n.rot(0, I.yaw, 0);
    // preenchimento que cresce até a hora do impacto
    let enche = null;
    if (I.tipo === 'circulo') { const ge = new Geo(); ge.put(cylinder(1, 1, 0.05, 36), [0, 0, 0], [0, 0, 0], 1, [1, 1, 1]); enche = new Node('enche'); enche.mesh = this.R.createMesh(ge, { color: cor, emissive: cor, glow: 1.6, opacity: 0.35, castShadow: false, rough: 1 }); enche.at(p[0], p[1] + 0.01, p[2]); this.gFx.add(enche); }
    this.gFx.add(n);
    this.gMarcas.push({ n, enche, I, ini, impacto: local(I.t), fim, r: I.r, t: 0, A, feito: false });
  },
  gArremesso(I, A) {
    if (!this.gModelo) return;
    const local = (t) => A.local + (t - A.ini);
    const de = this.gModelo.pontoMao('D');
    const dur = Math.max(0.25, (local(I.t) - performance.now()) / 1000);
    const lava = I.fx === 'lava';
    const n = new Node(lava ? 'lava' : 'pedra'); n.mesh = lava ? this.gLavaMesh : this.gPedraMesh[Math.floor(Math.random() * 3)]; n.sc(lava ? 0.38 : 1.0); this.gFx.add(n);
    this.gVoando.push({ n, de, para: this.gW(I.x, I.z, 0.5), t: 0, dur, alt: lava ? 5 : 6.5, tipo: I.fx });
    this.audio.noise?.(0.4, 300, 0.25, 1);
  },
  gLimparMarcas() { for (const M of this.gMarcas) { this.gFx.remove(M.n); if (M.enche) this.gFx.remove(M.enche); } this.gMarcas = []; },
  gLimparFx() {
    this.gLimparMarcas();
    for (const V of this.gVoando) this.gFx.remove(V.n); this.gVoando = [];
    for (const P of this.gPedras) this.gFx.remove(P.n); this.gPedras = [];
    for (const A of this.gAneis) this.gFx.remove(A.n); this.gAneis = [];
    for (const P of this.gPocas) this.gFx.remove(P.n); this.gPocas = [];
    if (this.gBroca) { this.gFx.remove(this.gBroca.n); for (const l of this.gBroca.elos) this.gFx.remove(l); this.gBroca = null; }
  },
  gNovaPedra(r) { const n = new Node('pedra'); n.mesh = this.gPedraMesh[Math.floor(Math.random() * 3)]; n.sc(r); this.gFx.add(n); return n; },
  gSoltarPedra(pos, r, vel) {
    const n = this.gNovaPedra(r * (0.6 + Math.random() * 0.5)); n.at(pos[0], pos[1], pos[2]);
    this.gPedras.push({ n, p: pos.slice(), v: vel.slice(), w: [(Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8], rot: [0, 0, 0], t: 0, r: n.scale[0] });
    if (this.gPedras.length > 60) { const o = this.gPedras.shift(); this.gFx.remove(o.n); }
  },
  gPoeira(p, n = 30, forca = 7, cor = [0.5, 0.45, 0.38, 0.6]) {
    for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, f = forca * (0.5 + Math.random() * 0.5); this.particles.emit({ p: [p[0] + Math.cos(a) * 0.6, p[1] + 0.1, p[2] + Math.sin(a) * 0.6], v: [Math.cos(a) * f, 0.8 + Math.random() * 2.2, Math.sin(a) * f], life: 1.1, size: 0.45 + Math.random() * 0.3, col: cor, g: 1, drag: 2.2, kind: 'poeira' }); }
  },
  gImpacto(M) {
    const I = M.I, p = this.gW(I.x ?? I.x0, I.z ?? I.z0, 0.1);
    const perto = this.gBat;
    if (!perto) return;
    switch (I.fx) {
      case 'pedra': for (let q = 0; q < 6; q++) this.gSoltarPedra([p[0], p[1] + 0.6, p[2]], 0.5, [(Math.random() - 0.5) * 7, 2 + Math.random() * 4, (Math.random() - 0.5) * 7]); this.gPoeira(p, 30, 7); this.shake = Math.max(this.shake || 0, 0.7); this.audio.noise?.(0.6, 140, 0.45, 1); break;
      case 'punhos': case 'soco': case 'tremor': this.gPoeira(p, 40, 8); this.shake = Math.max(this.shake || 0, 0.9); this.audio.noise?.(0.7, 90, 0.5, 1); this.audio.blip(50, 0.5, 'sine', 0.4, -20); break;
      case 'lava': case 'brasa': {
        for (let q = 0; q < (I.fx === 'lava' ? 26 : 10); q++) this.particles.emit({ p: [p[0], p[1] + 0.2, p[2]], v: [(Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6], life: 0.8, size: 0.12, col: [1, 0.55, 0.1, 1], g: 9, drag: 0.6 });
        if (I.poca) { const g = new Geo(); g.put(cylinder(I.poca.r, I.poca.r * 0.9, 0.08, 28), [0, 0, 0], [0, 0, 0], 1, [1, 1, 1]); const n = new Node('poca'); n.mesh = this.R.createMesh(g, { color: [1, 0.4, 0.05], emissive: [1, 0.35, 0.03], glow: 2, castShadow: false, rough: 1 }); n.at(p[0], ARENA.y + 0.05, p[2]); this.gFx.add(n); this.gPocas.push({ n, ate: performance.now() + I.poca.ms, t: 0 }); }
        this.audio.noise?.(0.5, 500, 0.3, 1.5); break;
      }
      case 'teto': for (let q = 0; q < 3; q++) this.gSoltarPedra([p[0], p[1] + 0.6, p[2]], 0.4, [(Math.random() - 0.5) * 5, 2 + Math.random() * 2, (Math.random() - 0.5) * 5]); this.gPoeira(p, 14, 4); this.audio.noise?.(0.3, 220, 0.25, 1); break;
      case 'emergir': this.gPoeira(p, 60, 10, [0.45, 0.33, 0.22, 0.7]); for (let q = 0; q < 8; q++) this.gSoltarPedra([p[0], p[1] + 0.8, p[2]], 0.45, [(Math.random() - 0.5) * 9, 5 + Math.random() * 5, (Math.random() - 0.5) * 9]); this.shake = 1; this.audio.noise?.(0.9, 100, 0.55, 1); break;
      case 'rachadura': { const L = Math.hypot(I.x1 - I.x0, I.z1 - I.z0); for (let k = 0; k < 18; k++) { const t = k / 18, q = this.gW(I.x0 + (I.x1 - I.x0) * t, I.z0 + (I.z1 - I.z0) * t, 0.1); this.particles.emit({ p: q, v: [(Math.random() - 0.5) * 1.5, 4 + Math.random() * 5, (Math.random() - 0.5) * 1.5], life: 0.9, size: 0.2, col: [1, 0.5, 0.08, 1], g: 6, drag: 0.5 }); } this.audio.noise?.(0.5, 200, 0.35, 1); void L; break; }
      case 'anel': {
        const g = new Geo(); g.put(cylinder(1, 1, 1, 64, false), [0, 0.5, 0], [0, 0, 0], 1, [1, 1, 1]);
        const n = new Node('anel'); n.mesh = this.R.createMesh(g, { color: [1, 0.7, 0.35], emissive: [1, 0.6, 0.25], glow: 1.4, opacity: 0.5, castShadow: false, doubleSide: true });
        this.gFx.add(n); this.gAneis.push({ n, I, ini: performance.now() }); this.audio.blip(55, 1.4, 'sawtooth', 0.25, 40); break;
      }
      case 'investida': this.audio.noise?.(1.2, 200, 0.35, 1); this.shake = Math.max(this.shake || 0, 0.4); break;
      case 'broca': {
        if (!this.gModelo) break;
        const n = brocaSolta(this.R, this.gModelo); this.gFx.add(n);
        const elos = []; const ge = new Geo(); ge.put(torus(0.16, 0.05, 10, 5), [0, 0, 0], [0, 0, 0], 1, [0.3, 0.3, 0.32], MAT.METAL); const me = this.R.createMesh(ge, { rough: 0.4, metal: 0.7 });
        for (let k = 0; k < 26; k++) { const l = new Node('elo'); l.mesh = me; this.gFx.add(l); elos.push(l); }
        this.gBroca = { n, elos, I, A: M.A, giro: 0 }; this.audio.blip(300, 0.9, 'sawtooth', 0.12, 400); break;
      }
    }
  },

  // ------------------------------------------------------------ por quadro
  updateGuardioes(dt, livre) {
    const agora = performance.now(), t = this.t;
    // portas: lâmpadas piscam devagar
    for (const P of this.gCav.portas) P.lamp.mesh.mat.glow = 1.6 + Math.sin(t * 2 + (P.nivel === 'medio' ? 1 : P.nivel === 'dificil' ? 2 : 0)) * 0.6;
    this.gCav.chamas.mesh.mat.glow = 2.6 + Math.sin(t * 13) * 0.3 + Math.sin(t * 7.3) * 0.25;
    // chamas das tochas soltam faíscas quando o jogador está perto
    if (Math.random() < 0.3 && this.cavPertoCam()) { const L = this.gCav.luzes[Math.floor(Math.random() * this.gCav.luzes.length)]; if (L?.fogo) this.particles.emit({ p: L.pos.slice(), v: [(Math.random() - 0.5) * 0.3, 1 + Math.random(), (Math.random() - 0.5) * 0.3], life: 0.7, size: 0.04, col: [1, 0.6, 0.2, 1], g: -1, drag: 0.5 }); }
    // convite recebido (Y aceita, N recusa; 15 s)
    const cv = $('gConvite');
    if (this.gConvite) {
      const C = this.gConvite, rest = Math.ceil((C.fimLocal - agora) / 1000);
      if (rest <= 0 || this.gBat) { this.gConvite = null; cv.hidden = true; }
      else {
        const def = GUARDIOES[C.nivel];
        const h = `<div class="t">⚔️ ${esc(C.nome || 'Alguém')} te chamou para a batalha <b>${def.rotulo}</b> contra o <b>${esc(def.nome)}</b></div><div class="b"><button data-r="1"><kbd>Y</kbd> Aceitar</button><button data-r="0" class="fraco"><kbd>N</kbd> Recusar</button><span class="seg">${rest} s</span></div>`;
        if (cv._h !== h) { cv.innerHTML = h; cv._h = h; cv.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => this.responderGuardiao(b.dataset.r === '1'))); }
        cv.hidden = false;
        const I = this.input; if (I.hit('KeyY')) this.responderGuardiao(true); else if (I.hit('KeyN')) this.responderGuardiao(false);
      }
    } else cv.hidden = true;
    if (this.gLobby && this.ui.aberto === 'porta' && Math.floor(agora / 1000) !== this.gLobbySeg) { this.gLobbySeg = Math.floor(agora / 1000); this.ui.render(); }
    // ---- a minha batalha
    const B = this.minhaBatalhaSnap();
    const bat = this.gBat;
    for (const [nv, a] of Object.entries(this.gArenas)) a.root.visible = !!bat && bat.nivel === nv;
    for (const [nv, m] of Object.entries(this.gModelos)) if (!bat || bat.nivel !== nv) m.root.visible = false;
    if (bat) {
      if (!this.gArenas[bat.nivel]) { this.gArenas[bat.nivel] = construirArena(this.R, bat.nivel); this.scene.add(this.gArenas[bat.nivel].root); }
      const Ar = this.gArenas[bat.nivel]; const c = arenaCentro(bat.arena); Ar.root.at(c[0], c[1], c[2]); Ar.root.visible = true;
      if (Ar.root.acesas) Ar.root.acesas.mesh.mat.glow = (bat.nivel === 'medio' ? 1.5 : 2.4) + Math.sin(t * 1.7) * 0.3;
      if (!this.gModelos[bat.nivel]) { this.gModelos[bat.nivel] = new Guardiao(this.R, bat.nivel); this.scene.add(this.gModelos[bat.nivel].root); }
      const M = this.gModelo = this.gModelos[bat.nivel];
      if (B) {
        if (!this.gVis) this.gVis = { x: B.pos[0], z: B.pos[1], yaw: B.yaw };
        const V = this.gVis, k = 1 - Math.exp(-dt * 9);
        V.x += (B.pos[0] - V.x) * k; V.z += (B.pos[1] - V.z) * k;
        V.yaw += ((((B.yaw - V.yaw) + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k;
        const A = this.gAtk && B.est === 'atk' ? this.gAtk : null;
        const tAtk = A ? (agora - A.local) / 1000 : 0;
        const brocaSolta = !!(this.gBroca);
        const tf = B.est === 'intro' ? (agora - bat.ini) / 1000 : B.fase === 'vitoria' ? (agora - (this.gCaiuEm || (this.gCaiuEm = agora))) / 1000 : 0;
        if (B.fase !== 'vitoria') this.gCaiuEm = 0;
        M.update(dt, t, { pos: this.gW(V.x, V.z), yaw: V.yaw, est: B.est, atk: A?.atk, tAtk, prep: A ? A.prep / 1000 : 0, exec: A ? A.exec / 1000 : 0, correndo: B.correndo, fase: B.fase, tFase: tf, brocaSolta, escondido: false });
        // fumaça do escape do Colosso
        const pf = M.pontoFumaca(); if (pf && Math.random() < 0.35) this.particles.emit({ p: pf, v: [(Math.random() - 0.5) * 0.4, 1.6, (Math.random() - 0.5) * 0.4], life: 2.2, size: 0.4, col: [0.22, 0.21, 0.2, 0.45], g: -0.3, drag: 0.6, kind: 'poeira' });
        // Escavador debaixo da terra: só o rastro de terra
        if (B.oculto && Math.random() < 0.7) { const p = this.gW(V.x, V.z, 0.1); this.particles.emit({ p: [p[0] + (Math.random() - 0.5) * 2, p[1], p[2] + (Math.random() - 0.5) * 2], v: [(Math.random() - 0.5) * 2, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 2], life: 0.9, size: 0.4, col: [0.42, 0.31, 0.2, 0.6], g: 3, drag: 1.5, kind: 'poeira' }); if (Math.random() < 0.1) this.shake = Math.max(this.shake || 0, 0.2); }
        // fogo saindo da fornalha (sopro)
        if (A?.atk === 'chamas' && tAtk > A.prep / 1000) {
          const I = A.imp[0], yaw = I.yaw + Math.sin((tAtk - A.prep / 1000) * 2.4) * (I.varre || 0), o = M.centro();
          for (let q = 0; q < 6; q++) { const sp = 9 + Math.random() * 5, a = yaw + (Math.random() - 0.5) * I.abre * 1.6; this.particles.emit({ p: [o[0] + Math.sin(yaw) * 1.2, o[1] - 0.3, o[2] + Math.cos(yaw) * 1.2], v: [Math.sin(a) * sp, (Math.random() - 0.6) * 2, Math.cos(a) * sp], life: 0.9, size: 0.35 + Math.random() * 0.3, col: [1, 0.45 + Math.random() * 0.3, 0.08, 0.9], g: -1.5, drag: 1.2 }); }
        }
        // lava pingando da fornalha quando ela abre
        if (bat.nivel === 'medio' && A && (A.atk === 'lava' || A.atk === 'brasas') && Math.random() < 0.4) { const o = M.centro(); this.particles.emit({ p: o, v: [(Math.random() - 0.5), Math.random() * 2, (Math.random() - 0.5)], life: 0.8, size: 0.08, col: [1, 0.55, 0.1, 1], g: 8, drag: 0.4 }); }
        // brasas subindo e caindo (chuva de brasas)
        if (A?.atk === 'brasas' && tAtk > 0.3 && Math.random() < 0.8) { const p = this.gW((Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40, ARENA.teto - 2); this.particles.emit({ p, v: [0, -8, 0], life: 1.6, size: 0.1, col: [1, 0.5, 0.1, 1], g: 4, drag: 0.1 }); }
      } else M.root.visible = false;
    }
    this.gFxUpdate(dt);
    this.hudGuardioes(B);
  },
  gFxUpdate(dt) {
    const agora = performance.now();
    // marcas: pulsam e enchem; somem no fim (o impacto dispara os efeitos)
    for (let i = this.gMarcas.length - 1; i >= 0; i--) {
      const M = this.gMarcas[i]; M.t += dt;
      M.n.mesh.mat.opacity = 0.22 + 0.22 * (0.5 + 0.5 * Math.sin(M.t * 14));
      if (M.enche) { const k = cl((agora - M.ini) / Math.max(1, M.impacto - M.ini), 0, 1); M.enche.sc([M.r * k + 0.001, 1, M.r * k + 0.001]); }
      if (M.I.tipo === 'anel') { const r = M.I.r0 + M.I.v * Math.max(0, (agora - M.impacto) / 1000); M.n.sc([r, 1, r]); }
      if (!M.feito && agora >= M.impacto) { M.feito = true; this.gImpacto(M); if (M.enche) { this.gFx.remove(M.enche); M.enche = null; } }
      if (agora > M.fim) { this.gFx.remove(M.n); if (M.enche) this.gFx.remove(M.enche); this.gMarcas.splice(i, 1); }
    }
    // pedras e lava voando em arco
    for (let i = this.gVoando.length - 1; i >= 0; i--) {
      const V = this.gVoando[i]; V.t += dt; const k = Math.min(1, V.t / V.dur);
      const x = V.de[0] + (V.para[0] - V.de[0]) * k, y = V.de[1] + (V.para[1] - V.de[1]) * k + Math.sin(k * Math.PI) * V.alt, z = V.de[2] + (V.para[2] - V.de[2]) * k;
      V.n.at(x, y, z).rot(V.t * 6, V.t * 4, 0);
      if (V.tipo === 'lava' && Math.random() < 0.7) this.particles.emit({ p: [x, y, z], v: [(Math.random() - 0.5), 0.5, (Math.random() - 0.5)], life: 0.5, size: 0.12, col: [1, 0.5, 0.1, 1], g: 2, drag: 1 });
      if (k >= 1) { this.gFx.remove(V.n); this.gVoando.splice(i, 1); }
    }
    // pedras soltas com física: quicam, rolam e afundam no chão depois de 5 s
    for (let i = this.gPedras.length - 1; i >= 0; i--) {
      const P = this.gPedras[i]; P.t += dt;
      P.v[1] -= 22 * dt; P.p[0] += P.v[0] * dt; P.p[1] += P.v[1] * dt; P.p[2] += P.v[2] * dt;
      const ch = ARENA.y + P.r * 0.6;
      if (P.p[1] < ch && P.t < 5) { P.p[1] = ch; if (P.v[1] < -1.5) P.v[1] *= -0.35; else P.v[1] = 0; P.v[0] *= 0.82; P.v[2] *= 0.82; P.w = P.w.map((w) => w * 0.85); }
      for (let k = 0; k < 3; k++) P.rot[k] += P.w[k] * dt;
      if (P.t > 5) P.p[1] -= dt * P.r * 1.4;
      P.n.at(P.p[0], P.p[1], P.p[2]).rot(P.rot[0], P.rot[1], P.rot[2]);
      if (P.t > 6.2) { this.gFx.remove(P.n); this.gPedras.splice(i, 1); }
    }
    // anéis de choque
    for (let i = this.gAneis.length - 1; i >= 0; i--) {
      const A = this.gAneis[i], s = (agora - A.ini) / 1000, I = A.I, dur = (I.ate - I.t) / 1000;
      const r = I.r0 + I.v * s, p = this.gW(I.x, I.z, 0);
      A.n.at(p[0], p[1], p[2]).sc([r, 0.7 + Math.sin(s * 30) * 0.1, r]); A.n.mesh.mat.opacity = 0.55 * (1 - s / dur);
      if (Math.random() < 0.8) { const a = Math.random() * 6.28; this.particles.emit({ p: [p[0] + Math.cos(a) * r, p[1] + 0.1, p[2] + Math.sin(a) * r], v: [Math.cos(a) * 2, 1, Math.sin(a) * 2], life: 0.5, size: 0.4, col: [0.5, 0.45, 0.38, 0.5], g: 1, drag: 2, kind: 'poeira' }); }
      if (s > dur) { this.gFx.remove(A.n); this.gAneis.splice(i, 1); }
    }
    // poças de lava (encolhem no fim)
    for (let i = this.gPocas.length - 1; i >= 0; i--) { const P = this.gPocas[i]; P.t += dt; const rest = (P.ate - agora) / 1000; P.n.sc(Math.max(0.01, Math.min(1, rest / 0.8)) * Math.min(1, P.t * 4)); P.n.mesh.mat.glow = 1.6 + Math.sin(P.t * 6) * 0.4; if (Math.random() < 0.15) this.particles.emit({ p: P.n.pos.slice(), v: [(Math.random() - 0.5) * 0.6, 1.2, (Math.random() - 0.5) * 0.6], life: 1, size: 0.3, col: [0.25, 0.22, 0.2, 0.4], g: -0.5, drag: 0.6, kind: 'poeira' }); if (rest <= 0) { this.gFx.remove(P.n); this.gPocas.splice(i, 1); } }
    // broca arremessada + corrente
    if (this.gBroca) {
      const Bk = this.gBroca, A = Bk.A, I = Bk.I, srvAgora = A.ini + (agora - A.local);
      const pb = posBroca(I, srvAgora), p = this.gW(pb[0], pb[1], 2.2);
      Bk.giro += dt * 30;
      Bk.n.at(p[0], p[1], p[2]).rot(Math.PI / 2, Math.atan2(I.x1 - I.x0, I.z1 - I.z0) + Math.PI, Bk.giro);
      const mao = this.gModelo ? this.gModelo.pontoMao('D') : p;
      Bk.elos.forEach((l, k) => { const t2 = (k + 0.5) / Bk.elos.length; l.at(mao[0] + (p[0] - mao[0]) * t2, mao[1] + (p[1] - mao[1]) * t2 - Math.sin(t2 * Math.PI) * 0.4, mao[2] + (p[2] - mao[2]) * t2).rot(k % 2 ? Math.PI / 2 : 0, Math.atan2(p[0] - mao[0], p[2] - mao[2]), 0); l.visible = true; });
      if (Math.random() < 0.6) this.particles.emit({ p: p.slice(), v: [(Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3], life: 0.4, size: 0.05, col: [1, 0.85, 0.5, 1], g: 6, drag: 0.4 });
      if (srvAgora > I.t + I.ida + I.para + I.volta) { this.gFx.remove(Bk.n); for (const l of Bk.elos) this.gFx.remove(l); this.gBroca = null; }
    }
  },
  gBannerSet(txt, ms) { this.gBanner = { txt, ate: performance.now() + ms }; },
  hudGuardioes(B) {
    const bh = $('bossHud'), vd = $('gVida'), av = $('gAviso'), bn = $('gBanner'), agora = performance.now();
    const bat = this.gBat;
    if (bat && B) {
      const def = GUARDIOES[bat.nivel], vivos = Object.values(B.part).filter((p) => p.vivo).length, tot = Object.keys(B.part).length;
      const h = `<div class="tit">${def.rotulo} · ${esc(def.nome.toUpperCase())} <span>${vivos}/${tot} de pé</span></div><div class="barra"><i style="width:${(100 * B.hp / B.hpMax).toFixed(1)}%"></i></div><small>${fmt(B.hp)} / ${fmt(B.hpMax)} · mire no ponto que brilha (2× dano) · prêmio S$ ${fmt(def.premio)}${tot > 1 ? ' dividido' : ''}</small>`;
      if (bh._h !== h) { bh.innerHTML = h; bh._h = h; } bh.hidden = false;
      const hp = bat.hp ?? VIDA_JOGADOR, hv = `<div class="rot">❤️ ${Math.max(0, Math.round(hp))}</div><div class="barra"><i style="width:${cl(hp / VIDA_JOGADOR * 100, 0, 100)}%"></i></div>`;
      if (vd._h !== hv) { vd.innerHTML = hv; vd._h = hv; } vd.hidden = false; vd.classList.toggle('pouca', hp < 35);
    } else { bh.hidden = true; vd.hidden = true; }
    if (bat && this.gAvisoTxt && agora < this.gAvisoTxt.ate) { av.hidden = false; av.classList.remove('fraco'); if (av._t !== this.gAvisoTxt.txt) { av.textContent = this.gAvisoTxt.txt; av._t = this.gAvisoTxt.txt; } }
    else if (bat && this.gNumero && agora < this.gNumero.ate) { av.hidden = false; if (av._t !== this.gNumero.txt) { av.textContent = this.gNumero.txt; av._t = this.gNumero.txt; } av.classList.toggle('fraco', !!this.gNumero.fraco); }
    else av.hidden = true;
    if (this.gBanner && agora < this.gBanner.ate) { bn.hidden = false; if (bn._t !== this.gBanner.txt) { bn.textContent = this.gBanner.txt; bn._t = this.gBanner.txt; } } else bn.hidden = true;
    const dor = this.gDorEm ? Math.max(0, 1 - (agora - this.gDorEm) / 700) : 0;
    if (dor !== this.gDorUlt) { this.gDorUlt = dor; document.body.style.setProperty('--dor', (dor * 0.45).toFixed(2)); }
  },

  // ------------------------------------------------------------ luzes (até 8) e câmera
  luzesGuardioes(cam) {
    const L = [];
    const bat = this.gBat;
    if (bat && this.gArenas[bat.nivel]) {
      const c = arenaCentro(bat.arena);
      for (const l of this.gArenas[bat.nivel].luzes) { const p = [c[0] + l.pos[0], c[1] + l.pos[1], c[2] + l.pos[2]]; L.push([Math.hypot(p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]) - 8, { pos: p, col: l.col, range: l.range }]); }
      if (this.gModelo?.root.visible) { const p = this.gModelo.centro(); const cor = bat.nivel === 'medio' ? [3.4, 1.4, 0.3] : bat.nivel === 'facil' ? [2.8, 1.4, 0.35] : [0, 0, 0]; if (cor[0]) L.push([-20, { pos: p, col: cor.map((x) => x * (0.7 + this.gModelo.flash)), range: 14 }]); }
      for (const P of this.gPocas) L.push([2, { pos: [P.n.pos[0], P.n.pos[1] + 0.6, P.n.pos[2]], col: [2.2, 0.8, 0.15], range: 6 }]);
      for (const V of this.gVoando) if (V.tipo === 'lava') L.push([1, { pos: V.n.pos.slice(), col: [2.5, 1, 0.2], range: 7 }]);
    } else if (this.cavPertoCam()) {
      for (const l of this.gCav.luzes) { const d = Math.hypot(l.pos[0] - cam[0], l.pos[1] - cam[1], l.pos[2] - cam[2]); const fl = l.fogo ? 0.85 + 0.15 * Math.sin(this.t * 11 + l.pos[0]) : 1; L.push([d - (l.porta ? 4 : 0), { pos: l.pos, col: l.col.map((x) => x * fl), range: l.range }]); }
    }
    L.sort((a, b) => a[0] - b[0]);
    return L.slice(0, 8).map((x) => x[1]);
  },
  cavPertoCam() { const [u, v] = cavUV(this.cam.pos[0], this.cam.pos[2]); return u > -45 && u < 45 && Math.abs(v) < 30 && this.cam.pos[1] < FY + 40; },
  cavCameraDentro() { const p = this.cam.pos; if (p[1] > ARENA.y - 60) return 'arena'; const [u, v] = cavUV(p[0], p[2]); return u > CAV_BOCA_U + 1.5 && cavSDF(u, v) < 0.3 && p[1] < FY + 14 ? 'caverna' : null; },
};
