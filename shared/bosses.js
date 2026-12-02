// DEEP LOOT — guardiões da caverna (regras autoritativas: servidor e sala local usam o mesmo código).
// Três portas-cofre no salão da caverna: FÁCIL (Colosso de Sucata), MÉDIO (Guardião da Fornalha) e
// DIFÍCIL (Escavador Cego). Quem abre a porta pode ir sozinho ou convidar jogadores do servidor (15 s para
// aceitar). A batalha acontece numa arena só daquele grupo; só se sai dela vencendo (volta para fora da
// caverna com o prêmio) ou morrendo (volta para a própria base).
import { ARENA, arenaCentro, arenaEm, CAV, CAV_PORTAS, CAV_SAIDA, cavXZ, cavUV, stationById, alturaEscada } from './world.js';
import { ESTATUA_PECAS } from './data.js';

export const VIDA_JOGADOR = 100;
export const CONVITE_MS = 15000;
export const MAX_GRUPO = 5;
// hp = vida para 1 jogador (cada jogador a mais soma 55%). Cada vitória dá a próxima peça da lista.
export const GUARDIOES = {
  facil: {
    nivel: 'facil', rotulo: 'FÁCIL', nome: 'Colosso de Sucata', hp: 3100, premio: 700,
    pecas: [['tenis_e'], ['tenis_d'], ['perna_e'], ['perna_d']],
    vel: 2.3, corre: 4.0, raio: 2.3, alto: 7.3, cad: 4300,
    ataques: { pedra: 5, onda: 3, soco: 3, investida: 2 },
    // esferas de acerto: [frente, altura, lado, raio, ponto fraco]
    corpo: [[0, 1.0, 0.95, 0.85], [0, 2.4, 0.95, 0.8], [0, 1.0, -0.95, 0.85], [0, 2.4, -0.95, 0.8], [0, 3.6, 0, 1.3], [0, 5.3, 0, 1.75], [0.55, 6.7, 0, 0.7], [0, 4.6, 2.25, 0.85], [0, 4.6, -2.25, 0.85], [0.3, 2.9, 2.3, 0.75], [0.3, 2.9, -2.3, 0.75], [1.2, 5.55, 0, 0.62, true]],
  },
  medio: {
    nivel: 'medio', rotulo: 'MÉDIO', nome: 'Guardião da Fornalha', hp: 6100, premio: 1500, giro: 25, // com 1.500 de vida: abre os braços e gira (25 de dano em todos na sala)
    pecas: [['mao_e'], ['mao_d'], ['braco_e'], ['braco_d']],
    vel: 2.5, corre: 4.4, raio: 2.2, alto: 7.0, cad: 3800,
    ataques: { lava: 5, chamas: 3, rachadura: 3, brasas: 2 },
    corpo: [[0, 1.0, 0.85, 0.8], [0, 2.1, 0.85, 0.75], [0, 1.0, -0.85, 0.8], [0, 2.1, -0.85, 0.75], [0, 3.8, 0, 1.25], [-0.1, 5.1, 0, 1.55], [0.6, 6.6, 0, 0.7], [0, 5.1, 2.0, 1.0], [0, 5.1, -2.0, 1.0], [0.2, 3.3, 2.1, 0.75], [0.2, 3.3, -2.1, 0.75], [1.15, 5.15, 0, 0.72, true]],
  },
  dificil: {
    nivel: 'dificil', rotulo: 'DIFÍCIL', nome: 'Escavador Cego', hp: 11000, premio: 2500, giro: 30, // com 1.500 de vida: giro (30 de dano em todos na sala)
    pecas: [['tronco_baixo', 'tronco_cima'], ['cabeca']],
    vel: 3.0, corre: 6.2, raio: 2.6, alto: 5.6, cad: 3300,
    ataques: { cavar: 5, broca: 4, garras: 3, tremor: 2 },
    corpo: [[0, 1.0, 1.0, 0.85], [0, 1.0, -1.0, 0.85], [0.2, 3.5, 0, 1.9], [-0.6, 4.3, 0, 1.6], [1.8, 4.1, 0, 1.0], [0.8, 2.9, 2.2, 0.95], [1.6, 2.0, -2.0, 0.95], [2.6, 1.3, -2.0, 0.7], [2.35, 3.45, 0, 0.62, true]],
  },
};
export const NIVEIS = ['facil', 'medio', 'dificil'];

// ---------- ataques: tempo de preparo (telegrafado) e de execução, alcance preferido e dano ----------
// Cada ataque gera "impactos" com hora marcada: o cliente desenha o aviso no chão e o servidor aplica o dano.
const ATQ = {
  // Colosso de Sucata
  pedra: { prep: 2000, exec: 1500, alcance: [6, 30] },
  onda: { prep: 1600, exec: 1800, alcance: [0, 14] },
  soco: { prep: 1300, exec: 900, alcance: [0, 7] },
  investida: { prep: 1500, exec: 1700, alcance: [8, 30] },
  // Guardião da Fornalha
  lava: { prep: 1800, exec: 1700, alcance: [6, 30] },
  chamas: { prep: 1400, exec: 2400, alcance: [0, 11] },
  rachadura: { prep: 1700, exec: 1500, alcance: [0, 22] },
  brasas: { prep: 1500, exec: 2400, alcance: [0, 30] },
  // Escavador Cego
  cavar: { prep: 1100, exec: 4300, alcance: [5, 40] },
  broca: { prep: 1300, exec: 2600, alcance: [5, 26] },
  garras: { prep: 900, exec: 800, alcance: [0, 6.5] },
  tremor: { prep: 1500, exec: 2600, alcance: [0, 40] },
  // médio e difícil: uma vez só, quando a vida cai para 1.500
  giro: { prep: 1400, exec: 2200, alcance: [0, 99] },
};
export const GIRO_HP = 1500;
const DANO = { facil: 1, medio: 1.25, dificil: 1.5 };

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ang = (x, z) => Math.atan2(x, z); // yaw (frente = (sin, cos))
const ida = (B) => B.id;

export function criarBatalhas() { return { lobbies: new Map(), lista: new Map(), seq: 0 }; }

// posição local (relativa ao centro da arena) de um jogador
function local(B, pl) { const c = arenaCentro(B.arena); return [pl.pos[0] - c[0], pl.pos[2] - c[2]]; }
function noChao(pl) { return pl.pos[1] < ARENA.y + 0.75; }

// ---------- porta, convites e começo ----------
export function acaoGuardiao(G, a, ctx) {
  const { slot, pl, players, now } = ctx;
  const fail = (msg) => ({ ok: false, msg, events: [] });
  if (a.tipo === 'guardiao_porta') {
    const def = GUARDIOES[a.nivel]; if (!def) return fail('Porta inválida');
    if (pl.batalha) return fail('Você já está numa batalha');
    for (const L of G.lobbies.values()) if (L.host === slot || L.aceitos.has(slot)) return fail('Você já está esperando outra batalha');
    const P = CAV_PORTAS.find((p) => p.nivel === a.nivel);
    const [u, v] = cavUV(pl.pos[0], pl.pos[2]);
    if (Math.hypot(u - P.uf, v - P.vf) > 7 || Math.abs(pl.pos[1] - CAV.FY) > 4) return fail('Chegue perto da porta');
    // quem pode ser convidado: conectado, fora de batalha e de outra espera
    const ocupado = (s) => { const o = players.get(s); if (!o || !o.conectado || o.batalha) return true; for (const L of G.lobbies.values()) if (L.host === s || L.aceitos.has(s)) return true; return false; };
    let quer = a.convidar === 'todos' ? [...players.keys()] : Array.isArray(a.convidar) ? a.convidar : [];
    quer = [...new Set(quer.filter((s) => typeof s === 'string' && s !== slot && players.has(s) && !ocupado(s)))].slice(0, MAX_GRUPO - 1);
    const L = { id: 'L' + (++G.seq), nivel: a.nivel, host: slot, aceitos: new Set([slot]), convidados: new Set(quer), recusou: new Set(), fim: now + (quer.length ? CONVITE_MS : 0) };
    G.lobbies.set(L.id, L);
    const ev = [];
    if (quer.length) ev.push({ t: 'guardiao_convite', id: L.id, nivel: L.nivel, de: slot, nome: pl.profile.nome, para: quer, fim: L.fim });
    ev.push(lobbyEv(L));
    if (!quer.length) ev.push(...comecar(G, L, players, now));
    return { ok: true, msg: quer.length ? `Convite enviado para ${quer.length} jogador(es). Começa em 15 s ou quando todos responderem.` : '', events: ev, lobby: L.id };
  }
  if (a.tipo === 'guardiao_resposta') {
    const L = G.lobbies.get(a.id); if (!L || !L.convidados.has(slot)) return fail('Esse convite já acabou');
    if (L.aceitos.has(slot) || L.recusou.has(slot)) return { ok: true, events: [] };
    if (a.sim) {
      if (pl.batalha) return fail('Você já está numa batalha');
      for (const O of G.lobbies.values()) if (O !== L && (O.host === slot || O.aceitos.has(slot))) return fail('Você já está esperando outra batalha');
      L.aceitos.add(slot);
    } else L.recusou.add(slot);
    const ev = [lobbyEv(L)];
    if (L.aceitos.size + L.recusou.size >= L.convidados.size + 1) ev.push(...comecar(G, L, players, now));
    return { ok: true, msg: a.sim ? 'Você aceitou! A batalha começa já já.' : '', events: ev };
  }
  if (a.tipo === 'guardiao_cancelar') {
    for (const L of G.lobbies.values()) if (L.host === slot) { G.lobbies.delete(L.id); return { ok: true, events: [{ t: 'guardiao_lobby', id: L.id, acabou: true, cancelado: true, host: slot, aceitos: [], convidados: [...L.convidados] }] }; }
    return fail('Nada para cancelar');
  }
  return fail('Ação desconhecida');
}
function lobbyEv(L) { return { t: 'guardiao_lobby', id: L.id, nivel: L.nivel, host: L.host, aceitos: [...L.aceitos], convidados: [...L.convidados], recusou: [...L.recusou], fim: L.fim }; }

function comecar(G, L, players, now) {
  G.lobbies.delete(L.id);
  const part = [...L.aceitos].filter((s) => { const o = players.get(s); return o && o.conectado && !o.batalha; });
  if (!part.length) return [{ t: 'guardiao_lobby', id: L.id, acabou: true, host: L.host, aceitos: [], convidados: [...L.convidados] }];
  const usadas = new Set([...G.lista.values()].map((B) => B.arena));
  let arena = 0; while (usadas.has(arena)) arena++;
  const def = GUARDIOES[L.nivel], n = part.length;
  const hpMax = Math.round(def.hp * (1 + 0.55 * (n - 1)));
  const B = {
    id: 'B' + (++G.seq), nivel: L.nivel, arena, ini: now, fase: 'intro', hpMax, hp: hpMax,
    part: new Map(part.map((s) => [s, { hp: VIDA_JOGADOR, vivo: true, dano: 0, nome: players.get(s).profile.nome }])),
    boss: { x: 0, z: 9, yaw: Math.PI, est: 'intro', desde: now, ate: now + 3200, atk: null, ultimo: null, alvo: null, oculto: false, invest: null },
    impactos: [], pocas: [], proxAtk: now + 3200 + 600, fimEm: 0,
  };
  G.lista.set(B.id, B);
  const c = arenaCentro(arena), spawn = {};
  part.forEach((s, i) => {
    const a = (i - (n - 1) / 2) * 0.32, r = ARENA.r - 4;
    const p = [c[0] + Math.sin(a) * r, ARENA.y + 0.05, c[2] - Math.cos(a) * r];
    const o = players.get(s); o.batalha = B.id; o.pos = p; o.teleLivreAte = now + 4000; o.modo = 'terra';
    spawn[s] = p;
  });
  return [
    { t: 'guardiao_lobby', id: L.id, acabou: true, host: L.host, aceitos: part, convidados: [...L.convidados] },
    { t: 'guardiao_inicio', id: B.id, nivel: B.nivel, arena, part, spawn, hpMax, nomes: Object.fromEntries(part.map((s) => [s, players.get(s).profile.nome])) },
  ];
}

// ---------- dano nos jogadores ----------
function golpe(B, s, o, dano, kb, now, ev, tipo) {
  const P = B.part.get(s); if (!P || !P.vivo) return;
  if ((P.imune || 0) > now) return;
  P.imune = now + 450;
  P.hp = Math.max(0, P.hp - Math.round(dano * DANO[B.nivel]));
  o.empurraoAte = now + 1500;
  ev.push({ t: 'guardiao_golpe', id: B.id, slot: s, dano: Math.round(dano * DANO[B.nivel]), hp: P.hp, kb, tipo });
  if (P.hp <= 0) morrer(B, s, o, now, ev);
}
function morrer(B, s, o, now, ev) {
  const P = B.part.get(s); P.vivo = false; P.hp = 0;
  if (o) {
    o.batalha = null; o.teleLivreAte = now + 4000; o.modo = 'terra';
    const st = stationById(s); if (st) o.pos = [st.pad[0] - st.dir[0] * 6, 1.6, st.pad[1] - st.dir[1] * 6];
  }
  ev.push({ t: 'guardiao_morreu', id: B.id, slot: s, nome: P.nome });
}
// só para testes automáticos (o servidor só chama com ABISMO_TESTE=1): o jogador cai e sai da batalha
export function testeCair(G, slot, players, now) {
  const o = players.get(slot); const B = o?.batalha && G.lista.get(o.batalha); if (!B) return [];
  const ev = []; morrer(B, slot, o, now, ev); return ev;
}
function vivos(B, players) { return [...B.part].filter(([s, P]) => P.vivo && players.get(s)?.conectado); }

// alvo: o jogador vivo mais perto (às vezes quem mais bateu)
function escolherAlvo(B, players, rnd) {
  const v = vivos(B, players); if (!v.length) return null;
  if (rnd() < 0.3) { v.sort((a, b) => b[1].dano - a[1].dano); return v[0][0]; }
  let best = null, bd = 1e9;
  for (const [s] of v) { const o = players.get(s), [x, z] = local(B, o), d = Math.hypot(x - B.boss.x, z - B.boss.z); if (d < bd) { bd = d; best = s; } }
  return best;
}

// ---------- plano de cada ataque (impactos com hora marcada) ----------
function plano(B, nome, alvoXZ, now, rnd) {
  const b = B.boss, A = ATQ[nome], imp = [], extra = {};
  let prep = A.prep;
  if (nome === 'pedra') { const pa = Math.atan2(b.x, b.z), RP = ARENA.rParede - 3.5, d = Math.hypot(Math.sin(pa) * RP - b.x, Math.cos(pa) * RP - b.z); prep = clamp(d / 4.2 * 1000 + 1200, 1500, 5200); }
  const t0 = now + prep;
  const dir = ang(alvoXZ[0] - b.x, alvoXZ[1] - b.z);
  const fx = Math.sin(dir), fz = Math.cos(dir);
  const dentro = (x, z, m = 2) => { const d = Math.hypot(x, z), R = ARENA.r - m; return d > R ? [x * R / d, z * R / d] : [x, z]; };
  switch (nome) {
    case 'pedra': {
      // vai até a parede, arranca uma pedra e joga no alvo (a pedra cai onde o alvo estava quando ela sai da mão)
      const pa = Math.atan2(b.x, b.z); // ponto da parede mais perto do boss
      extra.parede = [Math.sin(pa) * ARENA.rParede, Math.cos(pa) * ARENA.rParede];
      extra.lanca = t0 + 450;
      const [x, z] = dentro(alvoXZ[0], alvoXZ[1]);
      // o lugar onde a pedra cai é decidido quando ela sai da mão (dá para correr do círculo)
      imp.push({ t: t0 + 1350, tipo: 'circulo', x, z, r: 3.1, dano: 26, kb: 10, voa: true, fx: 'pedra', segue: true, fixaEm: t0 + 450 });
      break;
    }
    case 'onda': {
      // bate os dois punhos no chão: um anel de choque se espalha (pule por cima!)
      imp.push({ t: t0 + 250, tipo: 'circulo', x: b.x + fx * 2.2, z: b.z + fz * 2.2, r: 3.2, dano: 22, kb: 9, voa: true, fx: 'punhos' });
      imp.push({ t: t0 + 300, tipo: 'anel', x: b.x, z: b.z, r0: 3, v: 11, larg: 1.6, ate: t0 + 300 + 2200, dano: 18, kb: 7, fx: 'anel' });
      break;
    }
    case 'soco': {
      const x = b.x + fx * 3.6, z = b.z + fz * 3.6;
      imp.push({ t: t0 + 200, tipo: 'circulo', x, z, r: 3.4, dano: 30, kb: 14, voa: true, fx: 'soco' });
      break;
    }
    case 'investida': {
      const L = Math.min(26, Math.hypot(alvoXZ[0] - b.x, alvoXZ[1] - b.z) + 5);
      const [x1, z1] = dentro(b.x + fx * L, b.z + fz * L, 3.5);
      extra.de = [b.x, b.z]; extra.para = [x1, z1]; extra.ini = t0; extra.dur = 1100;
      imp.push({ t: t0, tipo: 'faixa', x0: b.x, z0: b.z, x1, z1, larg: 3.6, ate: t0 + 1100, dano: 28, kb: 15, voa: true, fx: 'investida' });
      break;
    }
    case 'lava': {
      // abre a grade do peito, tira 3 pedras de lava da fornalha e joga (deixam poças de lava)
      extra.lanca = t0 + 350;
      for (let k = 0; k < 3; k++) {
        const ox = k ? (rnd() - 0.5) * 9 : 0, oz = k ? (rnd() - 0.5) * 9 : 0;
        const [x, z] = dentro(alvoXZ[0] + ox, alvoXZ[1] + oz);
        imp.push({ t: t0 + 1100 + k * 380, tipo: 'circulo', x, z, r: 2.6, dano: 22, kb: 8, voa: false, fx: 'lava', poca: { r: 2.5, dps: 14, ms: 4500 }, segue: true, fixaEm: t0 + 350 + k * 380, ox, oz });
      }
      break;
    }
    case 'chamas': {
      // sopro de fogo pela grade da fornalha, varrendo um leque na frente
      imp.push({ t: t0, tipo: 'leque', x: b.x, z: b.z, yaw: dir, abre: 0.62, len: 12, ate: t0 + 2200, dps: 32, varre: 0.9, fx: 'chamas' });
      break;
    }
    case 'rachadura': {
      // pisa forte: 5 rachaduras de lava correm pelo chão e explodem
      for (let k = 0; k < 5; k++) {
        const a2 = dir + (k - 2) * 0.55;
        const [x1, z1] = dentro(b.x + Math.sin(a2) * 22, b.z + Math.cos(a2) * 22, 1);
        imp.push({ t: t0 + 450 + k * 60, tipo: 'faixa', x0: b.x, z0: b.z, x1, z1, larg: 2.0, ate: t0 + 700 + k * 60, dano: 24, kb: 9, voa: true, fx: 'rachadura' });
      }
      break;
    }
    case 'brasas': {
      // chuva de brasas: várias pedrinhas de lava caindo pela arena, perto de cada jogador
      const alvos = Object.values(B._pos || {});
      for (let k = 0; k < 9; k++) {
        const base = alvos.length ? alvos[k % alvos.length] : alvoXZ;
        const [x, z] = dentro(base[0] + (rnd() - 0.5) * 8, base[1] + (rnd() - 0.5) * 8);
        imp.push({ t: t0 + 300 + k * 220, tipo: 'circulo', x, z, r: 1.9, dano: 15, kb: 5, voa: false, fx: 'brasa' });
      }
      break;
    }
    case 'cavar': {
      // some no chão (sem deixar buraco), anda por baixo até o alvo e sai de baixo dele
      extra.desce = t0; extra.sobe = t0 + 3000;
      extra.de = [b.x, b.z];
      imp.push({ t: t0 + 3000, tipo: 'circulo', x: 0, z: 0, r: 3.6, dano: 34, kb: 12, voa: true, fx: 'emergir', segue: true, fixaEm: t0 + 3000 - 1100, noBoss: true });
      break;
    }
    case 'broca': {
      // arremessa a broca giratória presa na corrente e puxa de volta
      const L = 24;
      const [x1, z1] = dentro(b.x + fx * L, b.z + fz * L, 1);
      imp.push({ t: t0, tipo: 'broca', x0: b.x + fx * 1.5, z0: b.z + fz * 1.5, x1, z1, ida: 900, para: 250, volta: 900, larg: 2.0, dano: 26, kb: 10, fx: 'broca' });
      break;
    }
    case 'giro': {
      // abre os braços e gira: o golpe pega TODO MUNDO que está na sala (não dá para fugir nem pular)
      imp.push({ t: t0 + 500, tipo: 'todos', dano: B.giroDano, exato: true, kb: 9, voa: true, fx: 'giro' });
      break;
    }
    case 'garras': {
      imp.push({ t: t0 + 120, tipo: 'leque', x: b.x, z: b.z, yaw: dir, abre: 1.0, len: 6.8, ate: t0 + 320, dano: 30, kb: 12, voa: true, fx: 'garras' });
      break;
    }
    case 'tremor': {
      // ruge e bate no chão: pedras caem do teto em vários lugares
      imp.push({ t: t0 + 150, tipo: 'circulo', x: b.x, z: b.z, r: 5, dano: 18, kb: 10, voa: true, fx: 'tremor' });
      const alvos = Object.values(B._pos || {});
      for (let k = 0; k < 10; k++) {
        const base = alvos.length && k % 2 === 0 ? alvos[(k / 2) % alvos.length] : [(rnd() - 0.5) * 36, (rnd() - 0.5) * 36];
        const [x, z] = dentro(base[0] + (rnd() - 0.5) * 3, base[1] + (rnd() - 0.5) * 3);
        imp.push({ t: t0 + 700 + k * 170, tipo: 'circulo', x, z, r: 2.2, dano: 20, kb: 6, voa: false, fx: 'teto' });
      }
      break;
    }
  }
  return { imp, extra, prep, exec: A.exec + (nome === 'pedra' ? 0 : 0) };
}

function escolherAtaque(B, def, dist, rnd) {
  const ops = [];
  for (const [nome, peso] of Object.entries(def.ataques)) {
    const A = ATQ[nome]; let w = peso;
    if (dist < A.alcance[0] || dist > A.alcance[1]) w *= 0.12;
    if (nome === B.boss.ultimo) w *= 0.15;
    ops.push([nome, w]);
  }
  let tot = ops.reduce((s, o) => s + o[1], 0), r = rnd() * tot;
  for (const [n, w] of ops) { r -= w; if (r <= 0) return n; }
  return ops[0][0];
}

// ---------- tick (IA + impactos) ----------
export function tickGuardioes(G, players, now, dt, rnd) {
  const ev = [];
  for (const L of [...G.lobbies.values()]) {
    // quem convidou saiu: cancela; tempo acabou: começa com quem aceitou
    if (!players.get(L.host)?.conectado) { G.lobbies.delete(L.id); ev.push({ t: 'guardiao_lobby', id: L.id, acabou: true, cancelado: true, host: L.host, aceitos: [], convidados: [...L.convidados] }); continue; }
    if (now >= L.fim) ev.push(...comecar(G, L, players, now));
  }
  for (const B of [...G.lista.values()]) tickBatalha(G, B, players, now, dt, rnd, ev);
  return ev;
}

function tickBatalha(G, B, players, now, dt, rnd, ev) {
  const def = GUARDIOES[B.nivel], b = B.boss;
  // quem caiu da internet ou saiu da sala está fora da batalha
  for (const [s, P] of B.part) {
    const o = players.get(s);
    if (P.vivo && (!o || !o.conectado || o.batalha !== B.id)) { P.vivo = false; if (o && o.batalha === B.id) o.batalha = null; ev.push({ t: 'guardiao_morreu', id: B.id, slot: s, nome: P.nome, saiu: true }); }
  }
  // posições locais de quem está vivo
  B._pos = {};
  for (const [s, P] of B.part) if (P.vivo) { const o = players.get(s); if (o) B._pos[s] = local(B, o); }
  if (B.fase === 'vitoria') { if (now >= B.fimEm) finalizar(G, B, players, now, ev); return; }
  if (!Object.keys(B._pos).length) {
    // todos morreram: o guardião volta ao lugar e a arena fica livre
    G.lista.delete(B.id);
    ev.push({ t: 'guardiao_fim', id: B.id, venceu: false, nivel: B.nivel });
    return;
  }
  if (b.est === 'intro') { if (now >= b.ate) { b.est = 'anda'; b.desde = now; } return; }
  // ------- movimento e escolha de ataque
  if (b.est === 'anda') {
    if (!b.alvo || !B._pos[b.alvo] || rnd() < dt * 0.15) b.alvo = escolherAlvo(B, players, rnd);
    const alvo = B._pos[b.alvo]; if (!alvo) return;
    const dx = alvo[0] - b.x, dz = alvo[1] - b.z, d = Math.hypot(dx, dz);
    b.yaw = virar(b.yaw, ang(dx, dz), 2.4 * dt);
    const corre = now - b.desde > 1600 && d > 12;
    const v = (corre ? def.corre : def.vel);
    if (d > def.raio + 2.2) { b.x += Math.sin(b.yaw) * v * dt; b.z += Math.cos(b.yaw) * v * dt; }
    b.correndo = corre;
    limitar(b);
    const giro = def.giro && !B.giroFeito && B.hp <= GIRO_HP; // chegou em 1.500 de vida: o giro vem na hora
    if (now >= B.proxAtk || giro) {
      if (giro) { B.giroFeito = true; B.giroDano = def.giro; }
      const nome = giro ? 'giro' : escolherAtaque(B, def, d, rnd);
      const pl = plano(B, nome, alvo, now, rnd);
      b.est = 'atk'; b.atk = nome; b.desde = now; b.prep = pl.prep; b.exec = pl.exec; b.ate = now + pl.prep + pl.exec; b.ultimo = nome; b.yaw = ang(dx, dz);
      b.extra = pl.extra; b.alvoXZ = alvo.slice();
      for (const I of pl.imp) { I.hit = new Set(); I.uid = ++G.seq; B.impactos.push(I); }
      ev.push({ t: 'guardiao_ataque', id: B.id, atk: nome, ini: now, prep: pl.prep, exec: pl.exec, yaw: b.yaw, pos: [b.x, b.z], alvo: b.alvo, imp: pl.imp.map(semSet), extra: pl.extra });
    }
  } else if (b.est === 'atk') {
    const t0 = b.desde + b.prep, X = b.extra || {};
    if (b.atk === 'investida' && now >= X.ini) {
      const k = clamp((now - X.ini) / X.dur, 0, 1);
      b.x = X.de[0] + (X.para[0] - X.de[0]) * k; b.z = X.de[1] + (X.para[1] - X.de[1]) * k;
    }
    if (b.atk === 'pedra' && now < t0) {
      // vai andando até a parede para arrancar a pedra
      const [px, pz] = X.parede, kp = (ARENA.rParede - 3.5) / ARENA.rParede, alvoX = px * kp, alvoZ = pz * kp;
      const dx = alvoX - b.x, dz = alvoZ - b.z, d = Math.hypot(dx, dz);
      if (d > 0.6) { b.yaw = virar(b.yaw, ang(dx, dz), 4 * dt); const v = Math.min(d, def.corre * dt); b.x += dx / d * v; b.z += dz / d * v; }
      else b.yaw = virar(b.yaw, ang(px - b.x, pz - b.z), 4 * dt);
    } else if (b.atk === 'pedra' && now >= t0) {
      const al = B._pos[b.alvo] || b.alvoXZ; b.yaw = virar(b.yaw, ang(al[0] - b.x, al[1] - b.z), 5 * dt);
    }
    if (b.atk === 'cavar') {
      if (now >= X.desce && now < X.sobe) {
        b.oculto = true;
        // anda por baixo da terra atrás do alvo (deixa só um rastro de poeira)
        const al = B._pos[b.alvo] || Object.values(B._pos)[0];
        if (al && now < X.sobe - 1100) { const dx = al[0] - b.x, dz = al[1] - b.z, d = Math.hypot(dx, dz); if (d > 0.3) { const v = Math.min(d, 9.5 * dt); b.x += dx / d * v; b.z += dz / d * v; } }
      } else if (now >= X.sobe) b.oculto = false;
    }
    // impactos que seguem o alvo ficam fixos na hora marcada (o aviso no chão aparece aí)
    for (const I of B.impactos) if (I.segue && !I.fixo && now >= I.fixaEm) {
      let p = I.noBoss ? [b.x, b.z] : (B._pos[b.alvo] || b.alvoXZ);
      const d0 = Math.hypot(p[0] + (I.ox || 0), p[1] + (I.oz || 0)), R = ARENA.r - 2, k = d0 > R ? R / d0 : 1;
      I.x = (p[0] + (I.ox || 0)) * k; I.z = (p[1] + (I.oz || 0)) * k; I.fixo = true;
      ev.push({ t: 'guardiao_marca', id: B.id, uid: I.uid, x: I.x, z: I.z, r: I.r, t1: I.t, fx: I.fx });
    }
    if (now >= b.ate) { b.est = 'recupera'; b.desde = now; b.ate = now + 650; b.oculto = false; }
  } else if (b.est === 'recupera') {
    if (now >= b.ate) { b.est = 'anda'; b.desde = now; B.proxAtk = now + Math.max(900, def.cad - b.prep - b.exec) * (0.8 + rnd() * 0.4); b.atk = null; }
  }
  // ------- impactos
  for (let i = B.impactos.length - 1; i >= 0; i--) {
    const I = B.impactos[i];
    if (now < I.t || (I.segue && !I.fixo)) continue;
    const fimI = I.ate || (I.tipo === 'broca' ? I.t + I.ida + I.para + I.volta : I.t);
    for (const [s, P] of B.part) {
      if (!P.vivo || I.hit.has(s) && !I.dps) continue;
      const o = players.get(s); if (!o) continue;
      const [x, z] = local(B, o);
      let acertou = false, kbDir = null;
      if (I.tipo === 'circulo') { acertou = Math.hypot(x - I.x, z - I.z) < I.r && o.pos[1] < ARENA.y + 2.2; kbDir = [x - I.x, z - I.z]; }
      else if (I.tipo === 'anel') { const r = I.r0 + I.v * (now - I.t) / 1000, d = Math.hypot(x - I.x, z - I.z); acertou = Math.abs(d - r) < I.larg / 2 + 0.3 && noChao(o); kbDir = [x - I.x, z - I.z]; }
      else if (I.tipo === 'faixa') { const q = segDist(x, z, I.x0, I.z0, I.x1, I.z1); let k = 1; if (I.fx === 'investida') { k = clamp((now - I.t) / (I.ate - I.t), 0, 1); const bx = I.x0 + (I.x1 - I.x0) * k, bz = I.z0 + (I.z1 - I.z0) * k; acertou = Math.hypot(x - bx, z - bz) < def.raio + 0.8; } else acertou = q.d < I.larg / 2 + 0.25 && noChao(o); kbDir = [I.x1 - I.x0, I.z1 - I.z0]; if (I.fx !== 'investida') kbDir = [x - (I.x0 + (I.x1 - I.x0) * q.t), z - (I.z0 + (I.z1 - I.z0) * q.t)]; }
      else if (I.tipo === 'leque') { const yawI = I.yaw + (I.varre ? Math.sin((now - I.t) / 1000 * 2.4) * I.varre : 0), dx = x - I.x, dz = z - I.z, d = Math.hypot(dx, dz); let da = Math.abs(((ang(dx, dz) - yawI + Math.PI * 3) % (Math.PI * 2)) - Math.PI); acertou = d < I.len && d > 0.2 && da < I.abre && o.pos[1] < ARENA.y + 2.5; kbDir = [dx, dz]; }
      else if (I.tipo === 'todos') { acertou = true; kbDir = [x - b.x, z - b.z]; P.imune = 0; }
      else if (I.tipo === 'broca') { const p = posBroca(I, now); acertou = Math.hypot(x - p[0], z - p[1]) < I.larg / 2 + 0.5 && o.pos[1] < ARENA.y + 2; kbDir = [x - p[0], z - p[1]]; }
      if (!acertou) continue;
      const kd = Math.hypot(kbDir[0], kbDir[1]) || 1, kb = [kbDir[0] / kd * (I.kb || 6), kbDir[1] / kd * (I.kb || 6), I.voa ? 5.5 : 2.5];
      if (I.dps) { P.acum = (P.acum || 0) + I.dps * dt; if (P.acum >= 6) { const d = Math.floor(P.acum); P.acum -= d; P.imune = 0; golpe(B, s, o, d, [0, 0, 0], now, ev, I.fx); } continue; }
      I.hit.add(s);
      golpe(B, s, o, I.exato ? I.dano / DANO[B.nivel] : I.dano, kb, now, ev, I.fx); // exato: o dano é esse mesmo, sem o multiplicador do nível
    }
    if (I.poca && !I.pocaFeita) { I.pocaFeita = true; B.pocas.push({ x: I.x, z: I.z, r: I.poca.r, dps: I.poca.dps, ate: now + I.poca.ms }); }
    if (now >= fimI) B.impactos.splice(i, 1);
  }
  // poças de lava: queimam enquanto alguém pisa nelas
  for (let i = B.pocas.length - 1; i >= 0; i--) {
    const Pc = B.pocas[i]; if (now > Pc.ate) { B.pocas.splice(i, 1); continue; }
    for (const [s, P] of B.part) {
      if (!P.vivo) continue; const o = players.get(s); if (!o) continue;
      const [x, z] = local(B, o);
      if (Math.hypot(x - Pc.x, z - Pc.z) < Pc.r && noChao(o)) { P.queima = (P.queima || 0) + Pc.dps * dt; if (P.queima >= 5) { const d = Math.floor(P.queima); P.queima -= d; P.imune = 0; golpe(B, s, o, d, [0, 0, 0], now, ev, 'queimadura'); } }
    }
  }
}
function semSet(I) { const { hit, ...r } = I; return r; }
function virar(a, b, max) { let d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI; return a + clamp(d, -max, max); }
function limitar(b) { const d = Math.hypot(b.x, b.z), R = ARENA.rParede - 3.5; if (d > R) { b.x *= R / d; b.z *= R / d; } }
function segDist(px, pz, ax, az, bx, bz) { const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz || 1; const t = clamp(((px - ax) * vx + (pz - az) * vz) / L2, 0, 1); return { d: Math.hypot(px - ax - vx * t, pz - az - vz * t), t }; }
export function posBroca(I, now) {
  const t = now - I.t; let k;
  if (t < I.ida) k = t / I.ida; else if (t < I.ida + I.para) k = 1; else k = Math.max(0, 1 - (t - I.ida - I.para) / I.volta);
  const e = 1 - (1 - k) * (1 - k);
  return [I.x0 + (I.x1 - I.x0) * e, I.z0 + (I.z1 - I.z0) * e];
}

// ---------- dano no guardião (armas do jogo) ----------
// esferas do corpo no mundo
export function esferasGuardiao(B) {
  const def = GUARDIOES[B.nivel], b = B.boss, c = arenaCentro(B.arena);
  if (b.oculto || B.fase !== 'luta' && B.fase !== 'intro') return [];
  const s = Math.sin(b.yaw), co = Math.cos(b.yaw);
  return def.corpo.map(([f, y, l, r, fraco]) => ({ c: [c[0] + b.x + s * f + co * l, ARENA.y + y, c[2] + b.z + co * f - s * l], r, fraco: !!fraco }));
}
// raio (tiro instantâneo) contra o guardião da batalha do atirador: { t, fraco } ou null
export function raioGuardiao(G, slot, players, boca, dir, tMax) {
  const o = players.get(slot); const B = o?.batalha && G.lista.get(o.batalha); if (!B) return null;
  let best = null;
  for (const E of esferasGuardiao(B)) {
    const oc = [boca[0] - E.c[0], boca[1] - E.c[1], boca[2] - E.c[2]];
    const bq = oc[0] * dir[0] + oc[1] * dir[1] + oc[2] * dir[2], cq = oc[0] ** 2 + oc[1] ** 2 + oc[2] ** 2 - E.r * E.r, h = bq * bq - cq;
    if (h < 0) continue; const t = -bq - Math.sqrt(h);
    if (t > 0 && t < tMax && (!best || t < best.t - (E.fraco ? 0.25 : 0))) best = { t, fraco: E.fraco };
  }
  return best;
}
export function pontoNoGuardiao(G, slot, players, p, folga = 0.4) {
  const o = players.get(slot); const B = o?.batalha && G.lista.get(o.batalha); if (!B) return null;
  for (const E of esferasGuardiao(B)) if (Math.hypot(p[0] - E.c[0], p[1] - E.c[1], p[2] - E.c[2]) < E.r + folga) return { fraco: E.fraco };
  return null;
}
export function danoGuardiao(G, slot, players, dano, fraco, now) {
  const o = players.get(slot); const B = o?.batalha && G.lista.get(o.batalha); if (!B || B.fase === 'vitoria' || B.boss.oculto) return [];
  const P = B.part.get(slot); if (!P?.vivo) return [];
  if (B.fase === 'intro') B.fase = 'luta';
  const d = Math.round(dano * (fraco ? 2 : 1));
  B.hp = Math.max(0, B.hp - d); P.dano += d;
  const ev = [{ t: 'guardiao_dano', id: B.id, de: slot, dano: d, hp: B.hp, fraco: !!fraco }];
  if (B.hp <= 0) {
    B.fase = 'vitoria'; B.fimEm = now + 3800; B.impactos = []; B.pocas = []; B.boss.est = 'caindo'; B.boss.desde = now; B.boss.oculto = false;
    ev.push({ t: 'guardiao_caiu', id: B.id, nivel: B.nivel });
  }
  return ev;
}
// o chão e as paredes da arena param balas e foguetes
export function solidoArena(x, y, z) {
  const k = arenaEm(x, y, z); if (k < 0) return null;
  const c = arenaCentro(k), d = Math.hypot(x - c[0], z - c[2]);
  return y < ARENA.y + 0.02 || d > ARENA.rParede || y > ARENA.y + ARENA.teto;
}

// ---------- vitória: prêmio dividido e a próxima peça da estátua ----------
function finalizar(G, B, players, now, ev) {
  G.lista.delete(B.id);
  const def = GUARDIOES[B.nivel];
  const ganhadores = vivos(B, players).map(([s]) => s);
  const parte = ganhadores.length ? Math.floor(def.premio / ganhadores.length) : 0;
  const pecas = {}, saida = {};
  ganhadores.forEach((s, i) => {
    const o = players.get(s), p = o.profile;
    p.dinheiro += parte;
    p.guardioes ||= { facil: 0, medio: 0, dificil: 0 };
    p.guardioes[B.nivel] = (p.guardioes[B.nivel] || 0) + 1;
    const grupo = def.pecas.find((g) => g.some((id) => !p.estatua.colocadas.includes(id)));
    if (grupo) { const novas = grupo.filter((id) => !p.estatua.colocadas.includes(id)); p.estatua.colocadas.push(...novas); pecas[s] = novas; }
    o.batalha = null; o.teleLivreAte = now + 4000; o.modo = 'terra';
    const [x, z] = cavXZ(CAV_SAIDA.u, CAV_SAIDA.v + (i - (ganhadores.length - 1) / 2) * 1.0);
    o.pos = [x, alturaEscada(CAV_SAIDA.u) + 0.05, z]; saida[s] = o.pos;
    if (pecas[s]) ev.push({ t: 'estatua', slot: s, colocadas: p.estatua.colocadas.slice(), completa: p.estatua.colocadas.length >= ESTATUA_PECAS.length });
  });
  ev.push({ t: 'guardiao_vitoria', id: B.id, nivel: B.nivel, ganhadores, parte, pecas, saida, perfis: ganhadores });
  ev.push({ t: 'guardiao_fim', id: B.id, venceu: true, nivel: B.nivel });
}

// ---------- o que vai no snapshot ----------
export function guardioesPublico(G, now) {
  const lista = [];
  for (const B of G.lista.values()) {
    const b = B.boss;
    lista.push({ id: B.id, nivel: B.nivel, arena: B.arena, fase: B.fase, hp: B.hp, hpMax: B.hpMax, pos: [+b.x.toFixed(2), +b.z.toFixed(2)], yaw: +b.yaw.toFixed(3), est: b.est, atk: b.atk, desde: b.desde, oculto: b.oculto, correndo: !!b.correndo, part: Object.fromEntries([...B.part].map(([s, P]) => [s, { hp: P.hp, vivo: P.vivo, nome: P.nome }])), pocas: B.pocas.map((p) => [+p.x.toFixed(1), +p.z.toFixed(1), p.r, p.ate]) });
  }
  const lobbies = [...G.lobbies.values()].map((L) => ({ id: L.id, nivel: L.nivel, host: L.host, aceitos: [...L.aceitos], convidados: [...L.convidados], recusou: [...L.recusou], fim: L.fim }));
  return { lista, lobbies };
}
export { ida };
