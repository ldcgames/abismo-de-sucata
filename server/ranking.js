// Ranking global do mundo aberto: TOP DINHEIRO e CAÇADORES DE CHEFÕES (top 50).
// Vale para todos os servidores abertos (o progresso do mundo aberto é um só por conta, pasta PUBLIC) e
// inclui quem não está jogando agora. Salas privadas não entram.
// Guardado em disco (ranking.json) e, como o servidor grátis pode esquecer os arquivos ao dormir, também
// numa cópia assinada nos aparelhos dos jogadores — quem voltar primeiro devolve o ranking ao servidor.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { assinar } from './store.js';

const ID_OK = /^[a-z0-9]{16,40}$/;
export const TOP = 50;

export function totalChefoes(p) { const g = p?.guardioes || {}; return (g.facil || 0) + (g.medio || 0) + (g.dificil || 0); }

export class Ranking {
  constructor(dir, segredo = '') {
    this.dir = dir; this.segredo = segredo;
    this.f = path.join(dir, 'ranking.json');
    this.mapa = new Map(); // id -> { n: nome, d: dinheiro, c: chefões, ts }
    this.sujo = false; this.cache = null;
    try { for (const [id, e] of JSON.parse(fss.readFileSync(this.f, 'utf8'))) if (ID_OK.test(id)) this.mapa.set(id, e); } catch { /* ainda não há */ }
    // progresso salvo do mundo aberto (quem não aparece no arquivo ainda entra)
    try {
      const pub = path.join(dir, 'salas', 'PUBLIC');
      for (const arq of fss.readdirSync(pub)) {
        const id = arq.replace(/\.json$/, ''); if (!arq.endsWith('.json') || !ID_OK.test(id) || this.mapa.has(id)) continue;
        try { const p = JSON.parse(fss.readFileSync(path.join(pub, arq), 'utf8')); this.atualizar(id, p, 0); } catch { /* arquivo ruim */ }
      }
    } catch { /* sem pasta */ }
  }
  // dados do perfil do mundo aberto -> entrada do ranking
  atualizar(id, p, ts = Date.now()) {
    if (!ID_OK.test(id) || !p) return;
    const e = { n: String(p.nome || 'Explorador').slice(0, 18), d: Math.max(0, Math.floor(p.dinheiro || 0)), c: totalChefoes(p), ts };
    const v = this.mapa.get(id);
    if (v && v.n === e.n && v.d === e.d && v.c === e.c) return;
    this.mapa.set(id, e); this.sujo = true; this.cache = null;
  }
  listas() {
    if (this.cache) return this.cache;
    const todos = [...this.mapa];
    const ord = (k) => todos.filter(([, e]) => e[k] > 0).sort((a, b) => b[1][k] - a[1][k] || (b[1].ts || 0) - (a[1].ts || 0));
    const d = ord('d'), c = ord('c');
    const pos = (lista) => new Map(lista.map(([id], i) => [id, i + 1]));
    this.cache = { d, c, posD: pos(d), posC: pos(c) };
    return this.cache;
  }
  // mensagem para um jogador (o top 50 é igual para todos; a posição é a dele)
  mensagem(id) {
    const L = this.listas();
    const eu = this.mapa.get(id);
    return {
      t: 'ranking',
      dinheiro: L.d.slice(0, TOP).map(([i, e]) => [e.n, e.d, i === id ? 1 : 0]),
      chefoes: L.c.slice(0, TOP).map(([i, e]) => [e.n, e.c, i === id ? 1 : 0]),
      eu: { nome: eu?.n || '', d: L.posD.get(id) || 0, c: L.posC.get(id) || 0, vd: eu?.d || 0, vc: eu?.c || 0 },
    };
  }
  async gravar() {
    if (!this.sujo) return; this.sujo = false;
    try { await fs.writeFile(this.f + '.tmp', JSON.stringify([...this.mapa])); await fs.rename(this.f + '.tmp', this.f); } catch (e) { console.error('[ranking] falha ao salvar', e.message); }
  }
  // cópia (assinada) dos melhores, guardada nos aparelhos
  copia() {
    const L = this.listas(), ids = new Set([...L.d.slice(0, TOP + 10), ...L.c.slice(0, TOP + 10)].map(([id]) => id));
    const dados = { v: 1, ranking: true, ts: Date.now(), lista: [...ids].map((id) => [id, this.mapa.get(id)]) };
    return { dados, sig: assinar(dados, this.segredo) };
  }
  // cópia que voltou de um aparelho: só acrescenta quem o servidor esqueceu (o que está no servidor manda)
  restaurar(copia) {
    const d = copia?.dados;
    if (!d || d.v !== 1 || !d.ranking || !Array.isArray(d.lista) || d.lista.length > 150) return false;
    if (this.segredo) {
      const a = Buffer.from(String(copia.sig || '')), b = Buffer.from(assinar(d, this.segredo));
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    }
    let n = 0;
    for (const [id, e] of d.lista) {
      if (!ID_OK.test(String(id)) || !e || typeof e !== 'object' || this.mapa.has(id)) continue;
      this.mapa.set(id, { n: String(e.n || 'Explorador').slice(0, 18), d: Math.max(0, +e.d || 0), c: Math.max(0, +e.c || 0), ts: +e.ts || 0 }); n++;
    }
    if (n) { this.sujo = true; this.cache = null; }
    return n > 0;
  }
}
