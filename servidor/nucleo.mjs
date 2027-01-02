// Regras da sala, sem nada da Cloudflare: o mesmo codigo roda no ar e no teste local.
// A sala so repassa bytes: nao guarda posicao nem voz. O apelido fica so enquanto a pessoa esta na sala.
export const MAX = 8;
// O mundo mudou de mapa e de monstros na 2 e virou livros na 3: todas valem, mas nao se misturam na mesma sala.
export const VERSOES = [1, 2, 3, 4];
const LIMITE = 45, FOLGA = 120, TAMANHO = 16 * 1024;

const quantos = n => Math.min(MAX, Math.max(2, Math.floor(Number(n)) || MAX));
export const codigoValido = c => /^[A-HJ-NP-Z2-9]{6}$/.test(c);
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

// Apelido: letras, ate 3 numeros e nada de palavrao. O que nao passa vira '' e o jogo mostra a cor.
const FEIAS = ['caralh', 'porra', 'puta', 'merda', 'bucet', 'xoxota', 'piroca', 'punhet', 'viado', 'foder', 'fodase', 'fodid', 'foda', 'cacete', 'boquet', 'siririca', 'estupr', 'pedof', 'nazis', 'hitler', 'fuck', 'shit', 'bitch', 'nigg', 'penis', 'vagina', 'pussy', 'porn', 'sexo', 'arromb', 'corno', 'vadia', 'babaca', 'otario', 'macaco', 'retardad'];
const FEIAS_SOS = ['cu', 'cuzao', 'pau', 'pinto', 'rola', 'pica', 'sex', 'dick', 'cock', 'ass', 'fdp', 'vsf', 'pqp', 'vtnc', 'gay', 'bosta', 'kkk'];
export function apelido(n) {
  let numeros = 0;
  n = String(n ?? '').normalize('NFC').replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9 ]/g, '').replace(/[0-9]/g, d => ++numeros > 3 ? '' : d).replace(/ +/g, ' ').trim().slice(0, 12).trim();
  const liso = n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[013457]/g, d => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' })[d]);
  const junto = liso.replace(/ /g, '').replace(/(.)\1+/g, '$1');
  if (FEIAS.some(f => junto.includes(f.replace(/(.)\1+/g, '$1'))) || FEIAS_SOS.includes(junto) || liso.split(' ').some(p => FEIAS_SOS.includes(p))) return '';
  return n;
}

// O que a lista de salas mostra. null: nao aparece (fechada, trancada ou vazia).
export function resumo(gente) {
  const l = vivos(gente), d = l.find(p => p.d.id === dono(gente))?.d;
  return d?.aberta && !d.trancada ? { cod: d.cod, nome: d.nome || '', dono: d.id, n: l.length, cabe: d.cabe } : null;
}

// "gente" e a lista de quem esta ligado: { d: dados, manda(x), fecha(codigo, motivo), grava() }.
const vivos = gente => gente.filter(p => p.d && !p.d.fora);
export const dono = gente => vivos(gente).sort((a, b) => a.d.ordem - b.d.ordem)[0]?.d.id ?? -1;

export function entrar(gente, novo, q, cod = '') {
  const recusa = m => { novo.d = null; novo.manda(JSON.stringify({ t: 'nao', m })); novo.fecha(4000, m); };
  const v = Number(q.get('v'));
  if (!VERSOES.includes(v)) return recusa('versao');
  const eu = (q.get('eu') || '').slice(0, 32);
  if (eu.length < 8) return recusa('versao');
  // Voltou depois de cair: a ligacao velha sai e o lugar e o mesmo.
  const velho = vivos(gente).find(p => p.d.eu === eu);
  const outros = vivos(gente).filter(p => p !== velho);
  if (!outros.length && !velho && q.get('modo') === 'entrar') return recusa('vazia');
  if ((outros.length || velho) && q.get('modo') === 'criar') return recusa('ocupada');
  if (outros.length && (outros[0].d.v ?? 1) !== v) return recusa('versao');
  if (!velho && outros[0]?.d.trancada) return recusa('trancada');
  // O dono diz quantos cabem ao criar; quem nao diz (versoes antigas) tem a sala inteira.
  const cabem = outros[0]?.d.cabe || velho?.d.cabe || quantos(q.get('cabe'));
  // Sala que ja ficou aberta: as versoes antigas mandariam voz e endereco de internet a desconhecidos.
  const nova = q.get('nova') === '1', base = outros[0]?.d || velho?.d;
  const publica = base ? !!base.publica : nova && q.get('aberta') === '1', aberta = base ? !!base.aberta : publica;
  if (publica && !nova) return recusa('versao');
  if (outros.length >= cabem) return recusa('cheia');
  const usados = new Set(outros.map(p => p.d.id));
  let id = velho ? velho.d.id : 0;
  while (usados.has(id)) id++;
  const ordem = velho ? velho.d.ordem : Math.max(0, ...outros.map(p => p.d.ordem)) + 1;
  if (velho) { velho.d.fora = true; velho.grava(); velho.fecha(4001, 'trocou'); }
  novo.d = { id, eu, v, ordem, chave: outros[0]?.d.chave || velho?.d.chave || hex(32), trancada: outros[0]?.d.trancada || false, cabe: cabem, nome: apelido(q.get('nome')), nova, aberta, publica, cod };
  novo.grava();
  const todos = [...outros, novo];
  novo.manda(JSON.stringify({ t: 'oi', id, chave: novo.d.chave, dono: dono(todos), gente: todos.map(p => p.d.id), trancada: novo.d.trancada, cabe: cabem, aberta, publica, nomes: Object.fromEntries(todos.map(p => [p.d.id, p.d.nome || ''])) }));
  for (const p of outros) p.manda(JSON.stringify({ t: 'entrou', id, dono: dono(todos), nome: novo.d.nome }));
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
    if (m.length > 200) return;
    let x; try { x = JSON.parse(m); } catch { return; }
    if (x?.t === 'nome') { quem.d.nome = apelido(x.nome); quem.grava(); for (const p of vivos(gente)) p.manda(JSON.stringify({ t: 'nome', id: quem.d.id, nome: quem.d.nome })); return; }
    // Pedidos do dono: abrir, trancar a sala e tirar alguem.
    if (!x || dono(gente) !== quem.d.id) return;
    if (x.t === 'aberta') {
      // Com alguem numa versao antiga dentro, nao abre.
      const sim = !!x.sim && vivos(gente).every(p => p.d.nova);
      for (const p of vivos(gente)) { p.d.aberta = sim; p.d.publica ||= sim; p.grava(); p.manda(JSON.stringify({ t: 'aberta', sim, publica: p.d.publica, negou: !!x.sim && !sim })); }
    }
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

// A lista de salas abertas. "salas": Map codigo -> resumo com a hora da ultima noticia.
export const VENCE = 150e3;
export function anota(salas, cod, r, agora) { if (r) salas.set(cod, { ...r, t: agora }); else salas.delete(cod); }
export function listar(salas, agora) {
  for (const [c, r] of salas) if (agora - r.t > VENCE) salas.delete(c);
  // Primeiro as que tem lugar e, entre elas, as mais cheias: ninguem fica esperando sozinho.
  return [...salas.values()].sort((a, b) => (a.n >= a.cabe) - (b.n >= b.cabe) || b.n - a.n || b.t - a.t).slice(0, 40).map(({ t, ...r }) => r);
}
