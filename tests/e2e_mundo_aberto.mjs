// Mundo aberto (servidores públicos) direto no protocolo: enche o 1º, cria o 2º só quando lota,
// quem sai libera vaga no 1º, e o progresso é o mesmo em qualquer servidor aberto (mas separado da sala privada).
// Rodar com o servidor de teste no ar: ABISMO_TESTE=1 PORT=8090 node server/server.js
import WebSocket from 'ws';
const URL = process.env.WS || 'ws://localhost:8090';
let ok = 0, falhas = 0; const check = (c, n, x = '') => { if (c) { ok++; console.log('  ✔', n, x); } else { falhas++; console.log('  ✘', n, x); } };
function cliente(nome, cor, cred) {
  const ws = new WebSocket(URL); const fila = []; let esperando = null;
  ws.on('message', (b) => { const m = JSON.parse(b); if (esperando && esperando.f(m)) { const e = esperando; esperando = null; e.r(m); } else fila.push(m); });
  const c = {
    ws, nome,
    abrir: () => new Promise((r) => ws.on('open', r)),
    enviar: (m) => ws.send(JSON.stringify(m)),
    esperar: (f, ms = 4000) => new Promise((r, rej) => { const i = fila.findIndex(f); if (i >= 0) return r(fila.splice(i, 1)[0]); esperando = { f, r }; setTimeout(() => rej(new Error('timeout ' + nome)), ms); }),
  };
  c.ola = async () => { await c.abrir(); c.enviar({ t: 'ola', v: 1, nome, cor, id: cred?.id, token: cred?.token }); const b = await c.esperar((m) => m.t === 'bemvindo'); c.cred = { id: b.id, token: b.token }; return b; };
  return c;
}
const nomes = ['Ana', 'Beto', 'Caio', 'Duda', 'Eva', 'Fabi'];
const cs = [];
for (let i = 0; i < 6; i++) { const c = cliente(nomes[i], i % 7); await c.ola(); c.enviar({ t: 'entrar_publico' }); c.sala = await c.esperar((m) => m.t === 'sala' || m.t === 'erro'); cs.push(c); }
check(cs.slice(0, 5).every((c) => c.sala.code === 'MUNDO2' && c.sala.publica), 'os 5 primeiros caem no Mundo aberto 1', cs.map((c) => c.sala.code).join(','));
check(cs[5].sala.code === 'MUNDO3', 'o 6º abre o Mundo aberto 2 (o 1 lotou)', cs[5].sala.code);
check(cs[1].sala.slot !== cs[0].sala.slot, 'cada um numa estação');
// cor repetida no mundo aberto: troca sozinho em vez de recusar
const g = cliente('Gil', 1); await g.ola();
// Ana ganha dinheiro no mundo aberto e sai
cs[0].enviar({ t: 'teste_dinheiro', v: 123456 }); await cs[0].esperar((m) => m.t === 'perfil');
cs[0].enviar({ t: 'sair' }); await new Promise((r) => setTimeout(r, 400));
g.enviar({ t: 'entrar_publico' }); const sg = await g.esperar((m) => m.t === 'sala');
check(sg.code === 'MUNDO2', 'vaga liberada no Mundo 1: o próximo entra nele (não no 2)', sg.code);
check(sg.perfil.cor !== 1, 'cor repetida não impede de entrar (a cor foi trocada sozinha)', 'cor ' + sg.perfil.cor);
// Ana volta: o 1 está cheio de novo, então vai para o 2 — com o mesmo dinheiro
cs[0].ws.close(); await new Promise((r) => setTimeout(r, 300));
const a2 = cliente('Ana', 0, cs[0].cred); await a2.ola(); a2.enviar({ t: 'entrar_publico' }); const sa = await a2.esperar((m) => m.t === 'sala');
check(sa.code === 'MUNDO3', 'Ana volta e cai no Mundo 2 (o 1 lotou)', sa.code);
check(sa.perfil.dinheiro === 123456, 'o progresso do mundo aberto vai junto para outro servidor', sa.perfil.dinheiro);
// numa sala privada nova o progresso começa do zero; voltando ao aberto, continua o de antes
a2.enviar({ t: 'sair' }); await new Promise((r) => setTimeout(r, 300));
a2.enviar({ t: 'criar_sala' }); const sp = await a2.esperar((m) => m.t === 'sala');
check(!sp.publica && sp.perfil.dinheiro !== 123456, 'sala privada nova começa do zero', sp.perfil.dinheiro);
a2.enviar({ t: 'sair' }); await new Promise((r) => setTimeout(r, 300));
a2.enviar({ t: 'entrar_publico' }); const sa3 = await a2.esperar((m) => m.t === 'sala');
check(sa3.perfil.dinheiro === 123456, 'voltou ao mundo aberto com as coisas de antes', sa3.perfil.dinheiro);
const cp = await a2.esperar((m) => m.t === 'copia_publico', 6000).catch(() => null);
check(!!cp?.copia?.sig !== undefined && cp?.copia?.dados?.perfil?.dinheiro === 123456, 'o aparelho recebe a cópia assinada do progresso do mundo aberto');
console.log(`mundo aberto: ${ok} ok, ${falhas} falha(s)`);
for (const c of [...cs, g, a2]) try { c.ws.close(); } catch { /* */ }
process.exit(falhas ? 1 : 0);
