// Regras da sala, sem nada da Cloudflare: o mesmo codigo roda no ar e no teste local.
// A sala so repassa bytes: nao guarda posicao, voz nem nome de ninguem.
export const MAX = 8;
export const VERSAO = 1;
const LIMITE = 45, FOLGA = 120, TAMANHO = 16 * 1024;

const quantos = n => Math.min(MAX, Math.max(2, Math.floor(Number(n)) || MAX));
export const codigoValido = c => /^[A-HJ-NP-Z2-9]{6}$/.test(c);
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

// "gente" e a lista de quem esta ligado: { d: dados, manda(x), fecha(codigo, motivo), grava() }.
const vivos = gente => gente.filter(p => p.d && !p.d.fora);
export const dono = gente => vivos(gente).sort((a, b) => a.d.ordem - b.d.ordem)[0]?.d.id ?? -1;

export function entrar(gente, novo, q) {
  const recusa = m => { novo.d = null; novo.manda(JSON.stringify({ t: 'nao', m })); novo.fecha(4000, m); };
  if (Number(q.get('v')) !== VERSAO) return recusa('versao');
  const eu = (q.get('eu') || '').slice(0, 32);
  if (eu.length < 8) return recusa('versao');
  // Voltou depois de cair: a ligacao velha sai e o lugar e o mesmo.
  const velho = vivos(gente).find(p => p.d.eu === eu);
  const outros = vivos(gente).filter(p => p !== velho);
  if (!outros.length && !velho && q.get('modo') === 'entrar') return recusa('vazia');
  if ((outros.length || velho) && q.get('modo') === 'criar') return recusa('ocupada');
  if (!velho && outros[0]?.d.trancada) return recusa('trancada');
  // O dono diz quantos cabem ao criar; quem nao diz (versoes antigas) tem a sala inteira.
  const cabem = outros[0]?.d.cabe || velho?.d.cabe || quantos(q.get('cabe'));
  if (outros.length >= cabem) return recusa('cheia');
  const usados = new Set(outros.map(p => p.d.id));
  let id = velho ? velho.d.id : 0;
  while (usados.has(id)) id++;
  const ordem = velho ? velho.d.ordem : Math.max(0, ...outros.map(p => p.d.ordem)) + 1;
  if (velho) { velho.d.fora = true; velho.grava(); velho.fecha(4001, 'trocou'); }
  novo.d = { id, eu, ordem, chave: outros[0]?.d.chave || velho?.d.chave || hex(32), trancada: outros[0]?.d.trancada || false, cabe: cabem };
  novo.grava();
  const todos = [...outros, novo];
  novo.manda(JSON.stringify({ t: 'oi', id, chave: novo.d.chave, dono: dono(todos), gente: todos.map(p => p.d.id), trancada: novo.d.trancada, cabe: cabem }));
  for (const p of outros) p.manda(JSON.stringify({ t: 'entrou', id, dono: dono(todos) }));
}

export function sair(gente, quem) {
  if (!quem.d || quem.d.fora) return;
  const id = quem.d.id;
  quem.d.fora = true;
  const resto = vivos(gente).filter(p => p !== quem);
  for (const p of resto) p.manda(JSON.stringify({ t: 'saiu', id, dono: dono(resto) }));
}

// Freio: quem manda mensagens demais perde as que passam da conta.
export function cabe(freio, agora) {
  freio.n = Math.min(FOLGA, (freio.n ?? FOLGA) + (agora - (freio.t ?? agora)) * LIMITE / 1000);
  freio.t = agora;
  if (freio.n < 1) return false;
  freio.n--;
  return true;
}

export function recebe(gente, quem, m) {
  if (!quem.d || quem.d.fora) return;
  if (typeof m === 'string') {
    // Pedidos do dono: trancar a sala e tirar alguem.
    if (m.length > 200 || dono(gente) !== quem.d.id) return;
    let x; try { x = JSON.parse(m); } catch { return; }
    if (x.t === 'tranca') for (const p of vivos(gente)) { p.d.trancada = !!x.sim; p.grava(); p.manda(JSON.stringify({ t: 'tranca', sim: !!x.sim })); }
    if (x.t === 'cabe') { const n = Math.max(quantos(x.n), quem.d.cabe || MAX); for (const p of vivos(gente)) { p.d.cabe = n; p.grava(); p.manda(JSON.stringify({ t: 'cabe', n })); } }
    if (x.t === 'tira') {
      const p = vivos(gente).find(p => p.d.id === x.id && p !== quem);
      if (p) { p.manda(JSON.stringify({ t: 'nao', m: 'tirado' })); sair(gente, p); p.grava(); p.fecha(4002, 'tirado'); }
    }
    return;
  }
  const b = new Uint8Array(m);
  if (b.length < 2 || b.length > TAMANHO) return;
  // Primeiro byte: para quem vai (um bit por pessoa). Na saida ele vira o de quem veio.
  const para = b[0], sai = b.slice();
  sai[0] = quem.d.id;
  for (const p of vivos(gente)) if (p !== quem && para >> p.d.id & 1) p.manda(sai);
}
