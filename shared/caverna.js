// ABISMO DE SUCATA — Caverna do boss ("Mina Velha") e o REI DA SUCATA.
// Regras compartilhadas: servidor (multiplayer) e servidor local do navegador (solo).
//   1) gerador na boca: entregar 3 canos de cobre → a grade sobe
//   2) dois botões no alto (parkour), apertados ao mesmo tempo por DUAS pessoas → o portão de ferro abre para sempre
//   3) parede de pedra no corredor: 5 tiros de bazuca → desmorona ("A PORTA DO BOSS FOI ABERTA!")
//   4) no salão, pegar a estátua de ouro acorda o boss: a caverna treme, pedras fecham a parede de novo e as
//      sucatas do salão se juntam no REI DA SUCATA. Um por sala: derrotado, não volta.
// O estado que fica salvo (room.caverna) é { canos, portao, parede, derrotado, vencedores, pegaram }.
import { CAV, cavUV, cavXZ, cavSDF, cavTeto, terrainHeight } from './world.js';
import { ARMAS, ESTATUA_PECAS } from './data.js';

export const BOSS = {
  nome: 'Rei da Sucata',
  hp: 15000,            // 5× o Kraken (3000)
  premio: 10000,        // para todo mundo online na sala
  vidas: 5,             // golpes que cada jogador aguenta
  montagemMs: 9000,     // animação das peças se juntando (sem levar dano)
  intervaloMs: 5000,    // anda/corre 5 s entre ataques
  cargaMs: 2000,        // para e "pensa" 2 s antes de atacar
  fraco: 3,             // o núcleo brilhante no peito leva 3× de dano
  velAnda: 2.6, velCorre: 4.6,
};
export const CAV_CANOS = 3, CAV_PAREDE_TIROS = 5, CAV_BOTAO_MS = 1500;

// ------------------------------------------------------------------ obstáculos (caixas em u, v com altura acima do chão)
// Parkour: no pulo do boneco (sobe até ~1,15 m) cada degrau sobe 0,8 m e os vãos têm 1 a 1,4 m.
const B = (u0, u1, v0, v1, h, tipo = 'caixa') => ({ u0, u1, v0, v1, h, tipo });
export const CAV_PARKOUR = {
  // lado esquerdo (v negativo) até o botão A
  A: [B(5.8, 7.4, -7.8, -6.2, 0.9, 'caixa'), B(8.3, 9.9, -9.4, -7.8, 1.7, 'barril'), B(10.9, 12.5, -10.4, -8.8, 2.5, 'rocha'),
      B(13.3, 14.9, -9.0, -7.4, 3.3, 'andaime'), B(15.6, 17.2, -10.8, -9.2, 4.1, 'rocha'), B(17.8, 19.4, -9.4, -7.8, 4.9, 'caixa'), B(20.0, 21.6, -10.8, -9.2, 5.7, 'rocha')],
  // lado direito (v positivo) até o botão B: tem uma viga estreita no meio
  B: [B(25.2, 26.8, 6.0, 7.6, 0.9, 'carrinho'), B(23.4, 25.0, 7.8, 9.4, 1.7, 'caixa'), B(21.2, 22.8, 9.1, 10.7, 2.5, 'rocha'),
      B(18.8, 20.4, 8.0, 9.6, 3.3, 'barril'), B(15.2, 18.0, 9.5, 10.4, 4.1, 'viga'), B(13.4, 14.8, 8.7, 10.1, 4.9, 'rocha')],
};
// bordas no alto com os botões
export const CAV_BORDAS = { A: B(22.4, 26.2, -11.4, -8.6, 6.5, 'borda'), B: B(8.8, 12.4, 8.6, 11.4, 5.7, 'borda') };
export const CAV_BOTOES = { A: { u: 25.0, v: -10.4 }, B: { u: 9.8, v: 10.4 } };
export const CAV_GERADOR = { u: -13.5, v: -4.6 };
export const CAV_ESTATUA = { u: 111, v: 0 };
export const CAV_GRADE = B(2.2, 3.0, -5.6, 5.6, 9, 'grade');     // 1) abre com os canos
export const CAV_PORTAO = B(28.4, 29.4, -3.8, 3.8, 9, 'portao');   // 2) abre com os botões
export const CAV_PAREDE = B(37.6, 39.8, -3.8, 3.8, 9, 'parede');   // 3) bazuca
export const CAV_TRANCA_U = 39.8; // daqui para dentro é a zona trancada durante a batalha
// sucatas do salão (viram o boss): [u, v, raio do obstáculo]
export const CAV_SUCATAS = [
  { id: 'sub', u: 77, v: -14, r: 3.2 }, { id: 'aquario', u: 93, v: 13.5, r: 2.4 }, { id: 'carro1', u: 70, v: 9, r: 2.3 },
  { id: 'carro2', u: 99, v: -12, r: 2.3 }, { id: 'caminhonete', u: 80, v: 16, r: 2.8 }, { id: 'som', u: 101, v: 16, r: 2.6 },
  { id: 'paredao1', u: 105.5, v: 11, r: 1.2 }, { id: 'paredao2', u: 106, v: 20, r: 1.2 }, { id: 'pier', u: 85, v: -2, r: 3.2 },
  { id: 'mina', u: 90.5, v: -7, r: 1 }, { id: 'pneus', u: 72, v: -4.5, r: 1.6 },
];
export const CAV_DAIS = { u: CAV_ESTATUA.u, v: 0, r: 4.2, h: 0.5 }; // degrau de pedra onde a estátua está caída

const dentro = (b, u, v) => u >= b.u0 && u <= b.u1 && v >= b.v0 && v <= b.v1;
// estado visível do que está fechado: e = { grade, portao, parede, sucatas } (true = fechado / no lugar)
export function cavFechados(cav, luta) {
  return { grade: (cav?.canos || 0) < CAV_CANOS, portao: !cav?.portao, parede: (cav?.parede || 0) < CAV_PAREDE_TIROS || !!luta, sucatas: !luta && !cav?.derrotado };
}
// chão da caverna (altura do mundo) em u, v, ou null fora dela; paredes e portões fechados ficam "altíssimos"
export const CAV_MURO = 60;
export function cavChaoUV(u, v, fech = null) {
  if (u < -10.2 || u > 120 || Math.abs(v) > 28) return null;
  const d = cavSDF(u, v);
  if (d > -0.45) return u < 8 && Math.abs(v) < 14 ? CAV.FY + CAV_MURO : null; // parede da caverna (perto da boca, o terreno não serve)
  let h = 0;
  // chão irregular junto das paredes (cascalho e pedras)
  if (d > -2.2) h = Math.max(h, (d + 2.2) * 0.22);
  for (const k of ['A', 'B']) for (const b of CAV_PARKOUR[k]) if (dentro(b, u, v)) h = Math.max(h, b.h);
  for (const k of ['A', 'B']) if (dentro(CAV_BORDAS[k], u, v)) h = Math.max(h, CAV_BORDAS[k].h);
  if (Math.hypot(u - CAV_DAIS.u, v - CAV_DAIS.v) < CAV_DAIS.r) h = Math.max(h, CAV_DAIS.h);
  if (Math.hypot(u - CAV_GERADOR.u, v - CAV_GERADOR.v) < 1.3) h = Math.max(h, 2.2);
  if (fech) {
    if (fech.grade && dentro(CAV_GRADE, u, v)) h = CAV_MURO;
    if (fech.portao && dentro(CAV_PORTAO, u, v)) h = CAV_MURO;
    if (fech.parede && dentro(CAV_PAREDE, u, v)) h = CAV_MURO;
    if (fech.sucatas) for (const s of CAV_SUCATAS) if (Math.hypot(u - s.u, v - s.v) < s.r) h = Math.max(h, 2.6);
  }
  return CAV.FY + h;
}
export function cavChao(x, z, fech = null) { const [u, v] = cavUV(x, z); return cavChaoUV(u, v, fech); }
// está no "ar" de dentro da caverna (entre o chão e o teto)?
export function cavAr(x, y, z, fech = null) {
  const [u, v] = cavUV(x, z);
  if (u < -10.2 || u > 120 || Math.abs(v) > 28) return false;
  if (cavSDF(u, v) > 0) return false;
  const ch = cavChaoUV(u, v, fech);
  return ch !== null && y > ch - 0.05 && y < CAV.FY + cavTeto(u, v);
}
// sólido para balas e foguetes (terreno, paredes da caverna e o que estiver fechado)
export function solidoEm(x, y, z, fech = null) {
  if (cavAr(x, y, z, fech)) return false;
  const [u, v] = cavUV(x, z);
  if (u > -10.2 && u < 120 && Math.abs(v) < 28 && cavSDF(u, v) < 0) return true; // dentro do volume, mas no chão/teto/obstáculo
  return y < terrainHeight(x, z) - 0.05;
}
export function naZonaTrancada(x, z) { const [u, v] = cavUV(x, z); return u > CAV_TRANCA_U && cavSDF(u, v) < 0; }
export function noSalao(x, z) { const [u, v] = cavUV(x, z); return u > 58 && cavSDF(u, v) < 0; }

// ------------------------------------------------------------------ o boss: corpo (esferas de acerto) em coordenadas da caverna
// frente do boss em (u, v) = (cos yaw, sin yaw); y relativo ao chão
const CORPO = [
  // [frente, lado, altura, raio, nome]
  [0, -1.75, 2.3, 1.3, 'perna'], [0, 1.75, 2.3, 1.3, 'perna'], [0, 0, 4.8, 1.8, 'quadril'], [0, 0, 7.3, 2.4, 'peito'],
  [0, 0, 10.4, 1.7, 'cabeca'], [0, -3.1, 8.7, 1.3, 'ombro'], [0, 3.1, 8.7, 1.3, 'ombro'], [0.3, -3.6, 5.6, 1.15, 'braco'], [0.3, 3.6, 5.6, 1.15, 'braco'],
];
export const NUCLEO = [2.25, 0, 7.3, 0.85]; // ponto fraco
export function bossEsferas(L) {
  if (!L) return [];
  const c = Math.cos(L.yaw), s = Math.sin(L.yaw), y0 = CAV.FY + (L.alt || 0);
  const ponto = (f, l, h) => { const u = L.pos[0] + c * f - s * l, v = L.pos[1] + s * f + c * l; const [x, z] = cavXZ(u, v); return [x, y0 + h, z]; };
  const out = [{ c: ponto(NUCLEO[0], NUCLEO[1], NUCLEO[2]), r: NUCLEO[3], fraco: true }];
  for (const [f, l, h, r, nome] of CORPO) out.push({ c: ponto(f, l, h), r, nome });
  return out;
}
// raio contra o boss: { t, fraco } da primeira esfera atingida, ou null
export function raioBoss(L, o, d, tMax) {
  if (!L || L.fase !== 'luta') return null;
  let best = null;
  for (const E of bossEsferas(L)) {
    const oc = [o[0] - E.c[0], o[1] - E.c[1], o[2] - E.c[2]];
    const b = oc[0] * d[0] + oc[1] * d[1] + oc[2] * d[2], cc = oc[0] ** 2 + oc[1] ** 2 + oc[2] ** 2 - E.r * E.r;
    const disc = b * b - cc; if (disc < 0) continue;
    const t = -b - Math.sqrt(disc);
    if (t > 0 && t <= tMax && (!best || t < best.t - (E.fraco ? -0.05 : 0.05))) best = { t, fraco: !!E.fraco };
  }
  return best;
}
// ponto dentro de alguma esfera (foguetes)
export function pontoNoBoss(L, p, folga = 0) {
  if (!L || L.fase !== 'luta') return null;
  let r = null;
  for (const E of bossEsferas(L)) { const d = Math.hypot(p[0] - E.c[0], p[1] - E.c[1], p[2] - E.c[2]); if (d < E.r + folga && (!r || E.fraco)) r = { fraco: !!E.fraco }; }
  return r;
}

// ------------------------------------------------------------------ estado
export function novaCaverna() { return { canos: 0, portao: false, parede: 0, derrotado: false, vencedores: [], pegaram: [] }; }
export function migrarCaverna(c) { return Object.assign(novaCaverna(), c || {}); }
const fail = (msg) => ({ ok: false, msg, events: [] });
const ok = (msg, events = [], extra = {}) => ({ ok: true, msg, events, ...extra });
const distUV = (pl, u, v) => { const [pu, pv] = cavUV(pl.pos[0], pl.pos[2]); return Math.hypot(pu - u, pv - v); };

// dano no boss (de tiro, foguete ou estilingue)
export function danoBoss(run, dano, slot, fraco, now) {
  const L = run.luta; if (!L || L.fase !== 'luta' || dano <= 0) return [];
  const d = Math.round(dano * (fraco ? BOSS.fraco : 1));
  L.hp = Math.max(0, L.hp - d);
  L.dano[slot] = (L.dano[slot] || 0) + d;
  L.ultimoAcerto = now; L.ultimoPor = slot;
  if (L.hp > 0) return [{ t: 'cav_boss_dano', d, fraco: !!fraco, por: slot, hp: L.hp }];
  L.fase = 'caido';
  return [{ t: 'cav_boss_dano', d, fraco: !!fraco, por: slot, hp: 0 }, { t: 'cav_boss_morto', por: slot }];
}
// foguete explodindo: acerta a parede (abre com 5) ou o boss
export function foguetecaverna(run, cav, pos, slot, arma, now) {
  const ev = [];
  const [u, v] = cavUV(pos[0], pos[2]);
  if (!run.luta && (cav.parede || 0) < CAV_PAREDE_TIROS && arma === 'bazuca' && u > CAV_PAREDE.u0 - 1.6 && u < CAV_PAREDE.u1 + 1.6 && Math.abs(v) < 4.4 && pos[1] < CAV.FY + 8) {
    cav.parede += 1; run.sujo = true;
    ev.push({ t: 'cav_parede', n: cav.parede, pos, por: slot });
    if (cav.parede >= CAV_PAREDE_TIROS) ev.push({ t: 'cav_parede_aberta', por: slot });
  }
  const acerto = pontoNoBoss(run.luta, pos, 1.2);
  if (acerto) ev.push(...danoBoss(run, (ARMAS[arma] || ARMAS.bazuca).danoKraken || 0, slot, acerto.fraco, now));
  return ev;
}

// ------------------------------------------------------------------ ações dos jogadores
// ctx: { room, slot, pl (runtime com .pos, .modo, .profile), now }
export function acaoCaverna(cav, run, a, ctx) {
  const { slot, pl, now, players } = ctx;
  const p = pl.profile;
  if (a.tipo === 'cav_entregar') {
    if (cav.canos >= CAV_CANOS) return fail('O gerador já está ligado');
    if (pl.modo !== 'terra' || distUV(pl, CAV_GERADOR.u, CAV_GERADOR.v) > 4.5) return fail('Chegue perto do gerador velho na entrada da mina');
    let n = 0;
    for (const lista of [p.carga, p.deposito]) {
      for (let i = lista.length - 1; i >= 0 && cav.canos + n < CAV_CANOS; i--) if (lista[i].tipo === 'cano') { lista.splice(i, 1); n++; }
    }
    if (!n) return fail('Você não tem canos de cobre. Pegue no fundo do lago com o submarino (eles vão para o compartimento ou para o depósito da estação).');
    cav.canos += n; run.sujo = true;
    const evs = [{ t: 'cav_canos', n: cav.canos, por: slot, nome: p.nome }];
    if (cav.canos >= CAV_CANOS) evs.push({ t: 'cav_grade_aberta', por: slot });
    return ok(cav.canos >= CAV_CANOS ? 'O gerador ligou! A grade da mina subiu.' : `Canos no gerador: ${cav.canos}/${CAV_CANOS}`, evs, { dirty: true });
  }
  if (a.tipo === 'cav_botao') {
    const k = a.b === 'B' ? 'B' : 'A', bt = CAV_BOTOES[k], borda = CAV_BORDAS[k];
    if (cav.portao) return fail('O portão já está aberto');
    if (cav.canos < CAV_CANOS) return fail('A mina ainda está fechada');
    if (pl.modo !== 'terra' || distUV(pl, bt.u, bt.v) > 2.4 || pl.pos[1] < CAV.FY + borda.h - 0.9) return fail('Suba até o botão');
    run.botoes[k] = { slot, ate: now + CAV_BOTAO_MS };
    const outro = run.botoes[k === 'A' ? 'B' : 'A'];
    if (outro && outro.ate > now && outro.slot !== slot) {
      cav.portao = true; run.botoes = {}; run.sujo = true;
      return ok('Os dois botões juntos! O portão de ferro abriu.', [{ t: 'cav_portao_aberto', por: [outro.slot, slot] }]);
    }
    return ok(outro && outro.ate > now ? 'Precisa ser OUTRA pessoa no outro botão!' : 'Botão apertado! Alguém precisa apertar o outro botão AGORA.', [{ t: 'cav_botao', b: k, slot, ms: CAV_BOTAO_MS }]);
  }
  if (a.tipo === 'cav_pegar') {
    if (pl.modo !== 'terra' || distUV(pl, CAV_ESTATUA.u, CAV_ESTATUA.v) > 5) return fail('Chegue perto da estátua de ouro');
    if (cav.derrotado) {
      if (!cav.vencedores.includes(p.id)) return fail('Só quem derrotou o Rei da Sucata pode pegar a estátua de ouro');
      if (cav.pegaram.includes(p.id)) return fail('Você já pegou a sua: a estátua da praça já está completa');
      cav.pegaram.push(p.id); run.sujo = true;
      p.estatua.colocadas = ESTATUA_PECAS.map((pc) => pc.id);
      return ok('ESTÁTUA DE OURO! A sua estátua da praça ficou completa — multiplicador no máximo!', [{ t: 'estatua', slot, colocadas: p.estatua.colocadas.slice(), completa: true }, { t: 'cav_estatua', slot, nome: p.nome }], { dirty: true });
    }
    if (run.luta) return fail('A batalha já começou!');
    if ((cav.parede || 0) < CAV_PAREDE_TIROS) return fail('A parede ainda está fechada');
    return ok('', iniciarLuta(cav, run, players, now));
  }
  return fail('Ação desconhecida');
}

function iniciarLuta(cav, run, players, now) {
  const part = [];
  for (const [slot, o] of players) if (o.conectado !== false && (o.modo === 'terra' || o.modo === 'nadando') && naZonaTrancada(o.pos[0], o.pos[2])) part.push(slot);
  cav.parede = 0; run.sujo = true; // as pedras caem e fecham a parede de novo
  const vidas = {}; for (const s of part) vidas[s] = BOSS.vidas;
  run.luta = {
    fase: 'montando', ini: now, hp: BOSS.hp, hpMax: BOSS.hp, pos: [88, 0], yaw: Math.PI, alt: 0, estado: 'parado',
    participantes: part, vidas, dano: {}, ids: {}, prox: now + BOSS.montagemMs + 2500, ataque: null, ultimo: null, alvo: part[0] || null, seq: 0,
  };
  for (const s of part) run.luta.ids[s] = players.get(s)?.profile?.id;
  return [{ t: 'cav_inicio', participantes: part, ms: BOSS.montagemMs }];
}

// ------------------------------------------------------------------ IA do boss (a cada tick do servidor)
const ATAQUES = ['onda', 'peixes', 'pisao', 'soco', 'pedra', 'investida', 'chuva'];
export const ATAQUE_NOME = { onda: 'Onda sonora', peixes: 'Chuva de peixes', pisao: 'Pisão', soco: 'Soco', pedra: 'Pedrada', investida: 'Investida', chuva: 'Desmoronamento' };
function sorteio(rnd, pesos) { let t = 0; for (const k in pesos) t += pesos[k]; let r = rnd() * t; for (const k in pesos) { r -= pesos[k]; if (r <= 0) return k; } return Object.keys(pesos)[0]; }
const SALAO = { cu: 88, ru: 28 - 6, rv: 25 - 6 };
function prenderNoSalao(p) {
  const du = (p[0] - SALAO.cu) / SALAO.ru, dv = p[1] / SALAO.rv, k = Math.hypot(du, dv);
  if (k > 1) { p[0] = SALAO.cu + (du / k) * SALAO.ru; p[1] = (dv / k) * SALAO.rv; }
  return p;
}
const uvDe = (o) => cavUV(o.pos[0], o.pos[2]);

export function tickCaverna(cav, run, players, now, dt, rnd = Math.random) {
  const ev = [];
  // botões expiram
  for (const k of ['A', 'B']) if (run.botoes[k] && run.botoes[k].ate < now) { delete run.botoes[k]; ev.push({ t: 'cav_botao_solto', b: k }); }
  const L = run.luta; if (!L) return ev;
  // quem continua na luta: conectado, vivo e dentro da zona trancada
  L.participantes = L.participantes.filter((s) => { const o = players.get(s); return o && o.conectado !== false && (L.vidas[s] || 0) > 0; });
  if (!L.participantes.length && L.fase !== 'caido') {
    run.luta = null; cav.parede = 0; run.sujo = true;
    ev.push({ t: 'cav_reset' });
    return ev;
  }
  if (L.fase === 'montando') { if (now - L.ini >= BOSS.montagemMs) { L.fase = 'luta'; ev.push({ t: 'cav_luta' }); } return ev; }
  if (L.fase === 'caido') {
    // vitória: prêmio para todo mundo online; quem lutou pode pegar a estátua de ouro
    if (!L.premiado) {
      L.premiado = true;
      cav.derrotado = true; cav.parede = CAV_PAREDE_TIROS; run.sujo = true;
      const perfis = [];
      for (const [s, o] of players) if (o.conectado !== false && o.profile) { o.profile.dinheiro += BOSS.premio; perfis.push(s); }
      for (const id of Object.values(L.ids)) if (id && !cav.vencedores.includes(id)) cav.vencedores.push(id);
      ev.push({ t: 'cav_vitoria', por: L.ultimoPor, premio: BOSS.premio, perfis, lutaram: Object.keys(L.ids), pos: L.pos.slice(), yaw: L.yaw });
      L.fimEm = now;
    } else if (now - L.fimEm > 4000) run.luta = null;
    return ev;
  }
  // ---- luta
  const vivos = L.participantes.map((s) => [s, players.get(s)]).filter(([, o]) => o);
  if (!vivos.length) return ev;
  // alvo: o mais perto (troca a cada ataque)
  if (!L.alvo || !vivos.some(([s]) => s === L.alvo)) L.alvo = vivos[0][0];
  const alvo = players.get(L.alvo), au = uvDe(alvo);
  const A = L.ataque;
  if (!A) {
    // anda / corre atrás do alvo
    const du = au[0] - L.pos[0], dv = au[1] - L.pos[1], dist = Math.hypot(du, dv);
    const ang = Math.atan2(dv, du);
    let dy = ((ang - L.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    L.yaw += Math.max(-2.4 * dt, Math.min(2.4 * dt, dy));
    const vel = dist > 14 ? BOSS.velCorre : dist > 5.5 ? BOSS.velAnda : 0;
    L.estado = vel > BOSS.velAnda ? 'correndo' : vel > 0 ? 'andando' : 'parado';
    if (vel) { L.pos[0] += Math.cos(L.yaw) * vel * dt; L.pos[1] += Math.sin(L.yaw) * vel * dt; prenderNoSalao(L.pos); }
    if (now >= L.prox) {
      // escolhe o ataque (perto: soco/onda; longe: arremessos, pisão e investida)
      const pesos = dist < 9.5 ? { soco: 4, onda: 3, pisao: 1.5, chuva: 1.5, investida: 0.5 } : { peixes: 2.5, pedra: 2.5, pisao: 2, investida: 2, onda: 1.5, chuva: 1.5 };
      if (L.ultimo) delete pesos[L.ultimo];
      const tipo = sorteio(rnd, pesos);
      const nv = { tipo, fase: 'carga', ini: now, id: ++L.seq, alvo: L.alvo };
      if (tipo === 'pisao' || tipo === 'pedra') { nv.ponto = prenderNoSalao(au.slice()); nv.raio = tipo === 'pisao' ? 5.5 : 3.4; }
      if (tipo === 'soco') { nv.dir = Math.atan2(dv, du); nv.raio = 10; L.yaw = nv.dir; }
      if (tipo === 'investida') { nv.dir = Math.atan2(dv, du); nv.ini0 = L.pos.slice(); const fim = prenderNoSalao([L.pos[0] + Math.cos(nv.dir) * 26, L.pos[1] + Math.sin(nv.dir) * 26]); nv.fim = fim; nv.raio = 2.6; L.yaw = nv.dir; }
      if (tipo === 'peixes' || tipo === 'chuva') {
        const pts = [];
        for (const [, o] of vivos) { const q = uvDe(o); for (let k = 0; k < (tipo === 'chuva' ? 2 : 2); k++) pts.push(prenderNoSalao([q[0] + (rnd() - 0.5) * 5, q[1] + (rnd() - 0.5) * 5])); }
        while (pts.length < (tipo === 'chuva' ? 9 : 6)) pts.push(prenderNoSalao([SALAO.cu + (rnd() - 0.5) * 36, (rnd() - 0.5) * 30]));
        nv.pontos = pts.map((q) => q.map((x) => +x.toFixed(2))); nv.raio = tipo === 'chuva' ? 2.3 : 1.9;
      }
      if (tipo === 'onda') nv.raio = 26;
      L.ataque = nv; L.estado = 'carregando';
      ev.push({ t: 'cav_ataque', a: nv, fase: 'carga' });
    }
    return ev;
  }
  // carregando: parado, "pensando"
  if (A.fase === 'carga') {
    if (now - A.ini >= BOSS.cargaMs) { A.fase = 'exec'; A.exec = now; A.acertou = []; L.estado = 'atacando'; ev.push({ t: 'cav_ataque', a: A, fase: 'exec' }); }
    return ev;
  }
  // execução
  const te = (now - A.exec) / 1000;
  const golpe = (s, o, de, forca, stunMs) => {
    if (A.acertou.includes(s) || (L.vidas[s] || 0) <= 0) return;
    A.acertou.push(s);
    L.vidas[s] -= 1;
    const q = uvDe(o); let du = q[0] - de[0], dv = q[1] - de[1]; const l = Math.hypot(du, dv) || 1; du /= l; dv /= l;
    // empurrão em x, z do mundo
    const [x0, z0] = cavXZ(0, 0), [x1, z1] = cavXZ(du, dv); const dir = [x1 - x0, z1 - z0];
    ev.push({ t: 'cav_golpe', slot: s, vidas: L.vidas[s], ataque: A.tipo, dir, forca, stunMs });
    if (L.vidas[s] <= 0) { o.teleLivreAte = now + 4000; ev.push({ t: 'cav_morreu', slot: s }); }
  };
  const noChao = (o) => { const ch = cavChao(o.pos[0], o.pos[2]); return ch !== null && o.pos[1] < ch + 0.6; };
  let fim = false;
  if (A.tipo === 'onda') {
    const r0 = 2 + 15 * Math.max(0, te - dt), r1 = 2 + 15 * te;
    for (const [s, o] of vivos) { const q = uvDe(o), d = Math.hypot(q[0] - L.pos[0], q[1] - L.pos[1]); if (d > r0 - 0.6 && d <= r1 + 0.6 && noChao(o)) golpe(s, o, L.pos, 7, 600); }
    fim = r1 > 27;
  } else if (A.tipo === 'peixes' || A.tipo === 'chuva' || A.tipo === 'pedra') {
    const voo = A.tipo === 'chuva' ? 0.7 : A.tipo === 'pedra' ? 1.1 : 0.9;
    if (te >= voo && !A.caiu) {
      A.caiu = true;
      for (const pt of A.pontos || [A.ponto]) for (const [s, o] of vivos) { const q = uvDe(o); if (Math.hypot(q[0] - pt[0], q[1] - pt[1]) < A.raio + 0.4) golpe(s, o, pt, A.tipo === 'pedra' ? 8 : 5, A.tipo === 'peixes' ? 1500 : 900); }
      ev.push({ t: 'cav_impacto', id: A.id, tipo: A.tipo });
    }
    fim = te > voo + 0.5;
  } else if (A.tipo === 'pisao') {
    const voo = 1.0, k = Math.min(1, te / voo);
    if (!A.de) A.de = L.pos.slice();
    L.pos[0] = A.de[0] + (A.ponto[0] - A.de[0]) * k; L.pos[1] = A.de[1] + (A.ponto[1] - A.de[1]) * k; L.alt = Math.sin(k * Math.PI) * 6;
    if (k >= 1 && !A.caiu) { A.caiu = true; L.alt = 0; for (const [s, o] of vivos) { const q = uvDe(o); if (Math.hypot(q[0] - A.ponto[0], q[1] - A.ponto[1]) < A.raio) golpe(s, o, A.ponto, 9, 900); } ev.push({ t: 'cav_impacto', id: A.id, tipo: 'pisao' }); }
    fim = te > voo + 0.6;
  } else if (A.tipo === 'soco') {
    if (te >= 0.35 && !A.caiu) {
      A.caiu = true;
      for (const [s, o] of vivos) {
        const q = uvDe(o), du = q[0] - L.pos[0], dv = q[1] - L.pos[1], d = Math.hypot(du, dv);
        let da = Math.abs(((Math.atan2(dv, du) - A.dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (d < A.raio && da < (75 * Math.PI) / 180) golpe(s, o, L.pos, 11, 900);
      }
    }
    fim = te > 1.1;
  } else if (A.tipo === 'investida') {
    const dist = Math.hypot(A.fim[0] - A.ini0[0], A.fim[1] - A.ini0[1]), dur = Math.max(0.3, dist / 16), k = Math.min(1, te / dur);
    L.pos[0] = A.ini0[0] + (A.fim[0] - A.ini0[0]) * k; L.pos[1] = A.ini0[1] + (A.fim[1] - A.ini0[1]) * k; L.estado = 'investindo';
    for (const [s, o] of vivos) { const q = uvDe(o); if (Math.hypot(q[0] - L.pos[0], q[1] - L.pos[1]) < A.raio + 0.5) golpe(s, o, L.pos, 12, 1000); }
    fim = te > dur + 0.5;
  }
  if (fim) {
    L.ultimo = A.tipo; L.ataque = null; L.prox = now + BOSS.intervaloMs; L.estado = 'andando'; L.alt = 0;
    // próximo alvo: o mais perto
    let melhor = null; for (const [s, o] of vivos) { const q = uvDe(o), d = Math.hypot(q[0] - L.pos[0], q[1] - L.pos[1]); if (!melhor || d < melhor[1]) melhor = [s, d]; }
    if (melhor) L.alvo = melhor[0];
  }
  return ev;
}

// ------------------------------------------------------------------ o que vai no snapshot
export function cavernaPublica(cav, run, now) {
  const L = run.luta;
  const bt = {}; for (const k of ['A', 'B']) if (run.botoes[k] && run.botoes[k].ate > now) bt[k] = { slot: run.botoes[k].slot, ms: run.botoes[k].ate - now };
  return {
    canos: cav.canos, portao: !!cav.portao, parede: cav.parede || 0, derrotado: !!cav.derrotado, vencedores: cav.vencedores.length, botoes: bt,
    luta: L ? {
      fase: L.fase, t: now - L.ini, hp: L.hp, hpMax: L.hpMax, pos: [+L.pos[0].toFixed(2), +L.pos[1].toFixed(2)], yaw: +L.yaw.toFixed(3), alt: +(L.alt || 0).toFixed(2), estado: L.estado,
      vidas: L.vidas, participantes: L.participantes, todos: Object.keys(L.ids),
      ataque: L.ataque ? { ...L.ataque, acertou: undefined, ms: now - (L.ataque.fase === 'exec' ? L.ataque.exec : L.ataque.ini) } : null,
    } : null,
  };
}
export { ATAQUES };
