// Servidor das salas na Cloudflare: um objeto por codigo de sala. Usa a hibernacao,
// entao sala parada nao gasta a cota gratis.
import { DurableObject } from 'cloudflare:workers';
import { codigoValido, entrar, sair, recebe, cabe } from './nucleo.mjs';

export class Sala extends DurableObject {
  freios = new Map();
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
    entrar(antes, this.pessoa(ca), new URL(r.url).searchParams);
    return new Response(null, { status: 101, webSocket: la });
  }
  webSocketMessage(w, m) {
    if (!this.freios.has(w)) this.freios.set(w, {});
    if (!cabe(this.freios.get(w), Date.now())) return;
    const g = this.gente();
    recebe(g, g.find(p => p.w === w) ?? this.pessoa(w), m);
  }
  webSocketClose(w) { this.foi(w); }
  webSocketError(w) { this.foi(w); }
  foi(w) {
    this.freios.delete(w);
    const p = this.pessoa(w);
    sair(this.gente(w), p);
    try { p.grava(); w.close(); } catch { }
  }
}

export default {
  async fetch(r, env) {
    const m = new URL(r.url).pathname.match(/^\/sala\/([^/]+)$/);
    if (!m) return env.ASSETS.fetch(r);
    if (!codigoValido(m[1])) return new Response('codigo', { status: 400 });
    if (r.headers.get('Upgrade') !== 'websocket') return new Response('sala', { status: 426 });
    return env.SALA.get(env.SALA.idFromName(m[1]), { locationHint: 'sam' }).fetch(r);
  },
};
