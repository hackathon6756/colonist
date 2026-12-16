// Lamp Shady online: Supabase Realtime presence (who is here, who hosts) + broadcast (state, events).
// Pattern adapted from tethered/net.js. Host = earliest joined player still present, so when the host
// leaves every client agrees on the next host without any extra messages.
const SB_URL = 'https://iijzxvtigayqhxjznnsy.supabase.co';
const SB_KEY = 'sb_publishable_NrRXzNbGXrKUFtOi_ehByQ_axBcSxg0';
let client = null;

async function getClient() {
  if (client) return client;
  if (!window.supabase) await new Promise((ok, no) => {
    const el = document.createElement('script'); el.src = '../hexhaven/supabase.js';
    el.onload = ok; el.onerror = () => no(new Error('Could not load the online module'));
    document.head.appendChild(el);
  });
  client = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 40 } } });
  return client;
}

const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newRoomCode() { let s = 'PD'; for (let i = 0; i < 5; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)]; return s; }
export function cleanCode(s) { s = (s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (s.length === 5) s = 'PD' + s; return /^PD[A-Z0-9]{5}$/.test(s) ? s : null; }
export const MAX_PLAYERS = 8;

export class Room {
  constructor(code, me, h) {
    this.code = code; this.me = me; this.h = h; // h: {onPlayers(list, hostChanged), onMsg(m), onStatus(s)}
    this.players = []; this.chan = null; this.closed = false;
    this.joinedAt = me.joinedAt || Date.now();
  }
  get hostId() { return this.players.length ? this.players[0].id : null; }
  get isHost() { return this.hostId === this.me.id; }
  async join() {
    const sb = await getClient();
    this.chan = sb.channel('lampshady:' + this.code, { config: { broadcast: { self: false, ack: false }, presence: { key: this.me.id } } });
    this.chan.on('presence', { event: 'sync' }, () => this._sync());
    this.chan.on('broadcast', { event: 'm' }, ({ payload }) => { if (payload && payload.from !== this.me.id && !this.closed) this.h.onMsg && this.h.onMsg(payload); });
    return new Promise((ok, no) => {
      let done = false;
      const to = setTimeout(() => { if (!done) { done = true; no(new Error('Could not reach the server')); } }, 12000);
      this.chan.subscribe(async (status) => {
        if (this.closed) return;
        if (status === 'SUBSCRIBED') {
          try { await this.chan.track(this.payload()); } catch (e) { }
          if (!done) { done = true; clearTimeout(to); ok(); }
          this.h.onStatus && this.h.onStatus('online');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          this.h.onStatus && this.h.onStatus(status);
          if (!done) { done = true; clearTimeout(to); no(new Error('Could not join the room (' + status + ')')); }
        }
      });
    });
  }
  payload() { return { id: this.me.id, name: this.me.name, joinedAt: this.joinedAt }; }
  update(patch) { Object.assign(this.me, patch); if (this.chan) this.chan.track(this.payload()).catch(() => { }); }
  _sync() {
    const st = this.chan.presenceState();
    const list = [];
    for (const k in st) { const metas = st[k]; if (!metas || !metas.length) continue; const m = metas[metas.length - 1]; list.push({ ...m, id: m.id || k }); }
    list.sort((a, b) => (a.joinedAt - b.joinedAt) || (a.id < b.id ? -1 : 1));
    const prevHost = this.hostId;
    this.players = list;
    this.h.onPlayers && this.h.onPlayers(list, prevHost !== this.hostId);
  }
  send(type, data) {
    if (!this.chan || this.closed) return;
    this.chan.send({ type: 'broadcast', event: 'm', payload: { t: type, from: this.me.id, ...data } }).catch(() => { });
  }
  async leave() {
    this.closed = true;
    try { if (this.chan) { await this.chan.untrack(); await this.chan.unsubscribe(); } } catch (e) { }
    try { if (client && this.chan) client.removeChannel(this.chan); } catch (e) { }
    this.chan = null;
  }
}
