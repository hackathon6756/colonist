// Noodle Tag online: lobby rows in hex_games, gameplay over Realtime broadcast + presence.
const SB_URL = 'https://iijzxvtigayqhxjznnsy.supabase.co';
const SB_KEY = 'sb_publishable_NrRXzNbGXrKUFtOi_ehByQ_axBcSxg0';
let client = null;
export async function getClient() {
  if (client) return client;
  if (!window.supabase) await new Promise((ok, no) => {
    const el = document.createElement('script'); el.src = '../hexhaven/supabase.js';
    el.onload = ok; el.onerror = () => no(new Error('Could not load the online module'));
    document.head.appendChild(el);
  });
  client = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 60 } } });
  return client;
}
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newCode() { let s = 'NT'; for (let i = 0; i < 5; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)]; return s; }
export function cleanCode(s) {
  s = (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.length === 5) s = 'NT' + s;
  return /^[A-Z0-9]{4,12}$/.test(s) ? s : null;
}
export const store = {
  async get(room) { const c = await getClient(); const { data, error } = await c.from('hex_games').select('state,version').eq('room', room).maybeSingle(); if (error) throw error; return data; },
  async create(room, state) { const c = await getClient(); const { error } = await c.rpc('hex_create', { p_room: room, p_state: state }); if (error) throw error; },
  async commit(room, ver, state) { const c = await getClient(); const { data, error } = await c.rpc('hex_commit', { p_room: room, p_version: ver, p_state: state }); if (error) throw error; return data; },
};

export class Room {
  // h: { onRow(state, version), onPresence(ids), onMsg(m), onStatus(s) }
  constructor(code, me, h) { this.code = code; this.me = me; this.h = h; this.chan = null; this.dbChan = null; this.closed = false; this.present = []; this.offsets = {}; this.row = null; this.ver = 0; this.poll = null; this.joinedAt = Date.now(); }
  async open() {
    const sb = await getClient();
    const d = await store.get(this.code);
    if (!d) throw new Error('No room called ' + this.code);
    this.applyRow(d.state, d.version);
    this.chan = sb.channel('noodletag:' + this.code, { config: { broadcast: { self: false, ack: false }, presence: { key: this.me.id } } });
    this.chan.on('presence', { event: 'sync' }, () => this.sync());
    this.chan.on('broadcast', { event: 'm' }, ({ payload }) => { if (payload && payload.from !== this.me.id && !this.closed) this.h.onMsg && this.h.onMsg(payload); });
    await new Promise((ok, no) => {
      let done = false; const to = setTimeout(() => { if (!done) { done = true; no(new Error('Could not reach the game server')); } }, 12000);
      this.chan.subscribe(async st => {
        if (this.closed) return;
        if (st === 'SUBSCRIBED') { try { await this.chan.track({ id: this.me.id, name: this.me.name, at: this.joinedAt }); } catch (e) { } if (!done) { done = true; clearTimeout(to); ok(); } this.h.onStatus && this.h.onStatus('online'); }
        else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') { this.h.onStatus && this.h.onStatus(st); if (!done) { done = true; clearTimeout(to); no(new Error('Could not join the room (' + st + ')')); } }
      });
    });
    this.dbChan = sb.channel('ntdb-' + this.code).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'hex_games', filter: 'room=eq.' + this.code }, p => {
      if (p.new && p.new.version > this.ver) this.applyRow(p.new.state, p.new.version);
    }).subscribe();
    this.poll = setInterval(() => this.refresh().catch(() => { }), 2500);
  }
  applyRow(state, ver) { if (ver < this.ver) return; this.row = state; this.ver = ver; this.h.onRow && this.h.onRow(state, ver); }
  async refresh() { const d = await store.get(this.code); if (d && d.version > this.ver) this.applyRow(d.state, d.version); }
  // optimistic update with retry
  async act(fn) {
    for (let i = 0; i < 6; i++) {
      const next = JSON.parse(JSON.stringify(this.row)); const r = fn(next);
      if (r === false) return false;
      const v = await store.commit(this.code, this.ver, next);
      if (v) { this.applyRow(next, typeof v === 'number' ? v : this.ver + 1); return true; }
      await this.refresh();
    }
    return false;
  }
  sync() {
    const st = this.chan.presenceState(); const ids = [];
    for (const k in st) { const metas = st[k]; if (metas && metas.length) ids.push(metas[metas.length - 1].id || k); }
    this.present = ids; this.h.onPresence && this.h.onPresence(ids);
  }
  send(t, data) { if (!this.chan || this.closed) return; this.chan.send({ type: 'broadcast', event: 'm', payload: Object.assign({ t, from: this.me.id, ts: Date.now() }, data) }).catch(() => { }); }
  // estimate a peer's clock offset: smallest (local - remote) seen
  remoteToLocal(from, ts) { const d = Date.now() - ts; const o = this.offsets[from]; if (o == null || d < o) this.offsets[from] = d; else this.offsets[from] = o + (d - o) * 0.002; return ts + this.offsets[from]; }
  async leave() {
    this.closed = true; if (this.poll) clearInterval(this.poll);
    try { if (this.chan) { await this.chan.untrack(); client.removeChannel(this.chan); } } catch (e) { }
    try { if (this.dbChan) client.removeChannel(this.dbChan); } catch (e) { }
    this.chan = null; this.dbChan = null;
  }
}
