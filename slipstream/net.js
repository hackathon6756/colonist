// Slipstream online rooms over Supabase Realtime (presence for the lobby, broadcast for cars).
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
  client = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
  return client;
}

const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newRoomCode() { let s = 'SL'; for (let i = 0; i < 5; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)]; return s; }
export function cleanCode(s) { s = (s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (s.length === 5) s = 'SL' + s; return /^SL[A-Z0-9]{5}$/.test(s) ? s : null; }

export const MAX_PLAYERS = 8;

export class Room {
  constructor(code, me, h) {
    this.code = code; this.me = me; this.h = h; // h: {onPlayers, onMsg, onStatus}
    this.players = []; this.offset = 0; this.bestRtt = 1e9; this.chan = null; this.closed = false;
    this.joinedAt = Date.now();
  }
  get hostId() { return this.players.length ? this.players[0].id : this.me.id; }
  get isHost() { return this.hostId === this.me.id; }
  host() { return this.players[0] || null; }
  async join() {
    const sb = await getClient();
    this.chan = sb.channel('slipstream:' + this.code, { config: { broadcast: { self: false, ack: false }, presence: { key: this.me.id } } });
    this.chan.on('presence', { event: 'sync' }, () => this._sync());
    this.chan.on('broadcast', { event: 'm' }, ({ payload }) => this._msg(payload));
    return new Promise((ok, no) => {
      let done = false;
      const to = setTimeout(() => { if (!done) { done = true; no(new Error('Could not reach the race server')); } }, 12000);
      this.chan.subscribe(async (status) => {
        if (this.closed) return;
        if (status === 'SUBSCRIBED') {
          await this.chan.track(this.payload());
          // keep refining the host clock offset (the lowest round trip wins), so start times line up tighter
          if (!this.pingT) this.pingT = setInterval(() => { if (!this.closed && !this.isHost && this.players.length > 1) this.send('ping', { to: this.hostId, t0: Date.now() }); }, 2500);
          if (!done) { done = true; clearTimeout(to); ok(); }
          this.h.onStatus && this.h.onStatus('online');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          this.h.onStatus && this.h.onStatus(status);
          if (!done) { done = true; clearTimeout(to); no(new Error('Could not join the room (' + status + ')')); }
        }
      });
    });
  }
  payload() { return { ...this.me, joinedAt: this.joinedAt }; }
  update(patch) {
    Object.assign(this.me, patch);
    if (this.chan) this.chan.track(this.payload()).catch(() => { });
  }
  _sync() {
    const st = this.chan.presenceState();
    const list = [];
    for (const k in st) { const metas = st[k]; if (!metas || !metas.length) continue; const m = metas[metas.length - 1]; list.push({ ...m, id: m.id || k }); }
    list.sort((a, b) => (a.joinedAt - b.joinedAt) || (a.id < b.id ? -1 : 1));
    const prevHost = this.hostId;
    this.players = list;
    if (!this.isHost && (prevHost !== this.hostId || this.bestRtt > 5e8)) { this.bestRtt = 1e9; this.syncClock(); }
    if (this.isHost) { this.offset = 0; this.bestRtt = 0; }
    this.h.onPlayers && this.h.onPlayers(list, prevHost !== this.hostId);
  }
  send(type, data) {
    if (!this.chan) return;
    this.chan.send({ type: 'broadcast', event: 'm', payload: { t: type, from: this.me.id, ...data } }).catch(() => { });
  }
  _msg(m) {
    if (!m || m.from === this.me.id) return;
    if (m.t === 'ping') { if (this.isHost && m.to === this.me.id) this.send('pong', { to: m.from, t0: m.t0, th: Date.now() }); return; }
    if (m.t === 'pong') {
      if (m.to !== this.me.id) return;
      const now = Date.now(), rtt = now - m.t0;
      if (rtt < this.bestRtt) { this.bestRtt = rtt; this.offset = m.th + rtt / 2 - now; }
      return;
    }
    this.h.onMsg && this.h.onMsg(m);
  }
  // estimate host clock offset with a few pings
  syncClock() {
    if (this.isHost) { this.offset = 0; this.bestRtt = 0; return; }
    const host = this.hostId;
    for (let i = 0; i < 6; i++) setTimeout(() => { if (!this.closed && this.hostId === host && !this.isHost) this.send('ping', { to: host, t0: Date.now() }); }, i * 350);
  }
  hostNow() { return Date.now() + this.offset; }
  async leave() {
    this.closed = true; clearInterval(this.pingT);
    try { if (this.chan) { await this.chan.untrack(); await this.chan.unsubscribe(); } } catch (e) { }
    try { if (client && this.chan) client.removeChannel(this.chan); } catch (e) { }
    this.chan = null;
  }
}
