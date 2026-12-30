// Servidor das salas na Cloudflare: um objeto por codigo de sala. Usa a hibernacao,
// entao sala parada nao gasta a cota gratis.
import { DurableObject } from 'cloudflare:workers';
import { codigoValido, entrar, sair, recebe, cabe, resumo, anota, listar } from './nucleo.mjs';

// Uma so para o jogo todo: quais salas estao abertas agora. Fica na memoria e no
// armazenamento, porque o objeto pode ser desligado entre uma visita e outra.
export class Lista extends DurableObject {
  salas = null;
  async abrir() { this.salas ??= new Map(await this.ctx.storage.get('salas') ?? []); return this.salas; }
  async por(cod, r) { const s = await this.abrir(); anota(s, cod, r, Date.now()); await this.ctx.storage.put('salas', [...s]); }
  async ver() { return listar(await this.abrir(), Date.now()); }
}
const lista = env => env.LISTA.get(env.LISTA.idFromName('todas'), { locationHint: 'sam' });

export class Sala extends DurableObject {
  freios = new Map();
  // Conta para a lista o que mudou. Sala que nunca abriu nao gasta nada.
  contar(gente, cod, sempre = false) {
    const r = resumo(gente), j = JSON.stringify(r);
    if (!cod || j === this.contado && !sempre || !sempre && !r && this.contado === undefined && !gente.some(p => p.d?.publica)) return;
    this.contado = j;
    this.ctx.waitUntil?.(lista(this.env).por(cod, r).catch(() => { this.contado = undefined; }));
  }
  gente(menos) {
    return this.ctx.getWebSockets().filter(w => w !== menos).map(w => this.pessoa(w));
  }
  pessoa(w) {
    return {
      w, d: w.deserializeAttachment(),
      manda(x) { try { w.send(x); } catch { } },
      fecha(c, m) { try { w.close(c, m); } catch { } },
      grava() { w.serializeAttachment(this.d); },
    };
  }
  async fetch(r) {
    const [la, ca] = Object.values(new WebSocketPair());
    const antes = this.gente();
    this.ctx.acceptWebSocket(ca);
    const u = new URL(r.url), cod = u.pathname.split('/')[2];
    entrar(antes, this.pessoa(ca), u.searchParams, cod);
    this.contar(this.gente(), cod);
    return new Response(null, { status: 101, webSocket: la });
  }
  webSocketMessage(w, m) {
    if (!this.freios.has(w)) this.freios.set(w, {});
    if (!cabe(this.freios.get(w), Date.now())) return;
    const g = this.gente();
    const quem = g.find(p => p.w === w) ?? this.pessoa(w);
    recebe(g, quem, m);
    // Texto e pedido do dono, ou o "vivo" de quem espera com a sala aberta.
    if (typeof m === 'string') this.contar(g, quem.d?.cod, m.includes('vivo'));
  }
  webSocketClose(w) { this.foi(w); }
  webSocketError(w) { this.foi(w); }
  foi(w) {
    this.freios.delete(w);
    const p = this.pessoa(w);
    const publica = p.d?.publica, resto = this.gente(w);
    sair(resto, p);
    if (publica) this.contar(resto, p.d.cod, true);
    try { p.grava(); w.close(); } catch { }
  }
}

export default {
  async fetch(r, env) {
    const c = new URL(r.url).pathname;
    if (c === '/salas') return new Response(JSON.stringify({ salas: await lista(env).ver() }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    const m = c.match(/^\/sala\/([^/]+)$/);
    if (!m) return env.ASSETS.fetch(r);
    if (!codigoValido(m[1])) return new Response('codigo', { status: 400 });
    if (r.headers.get('Upgrade') !== 'websocket') return new Response('sala', { status: 426 });
    return env.SALA.get(env.SALA.idFromName(m[1]), { locationHint: 'sam' }).fetch(r);
  },
};
