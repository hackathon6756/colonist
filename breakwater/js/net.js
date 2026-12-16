// BREAKWATER netcode: Supabase Realtime rooms (presence + broadcast), host-authoritative snapshots,
// guest input prediction + reconciliation, interpolation, deterministic enemy-bullet emitters, disconnect flows.
(function () {
  'use strict';
  const BW = window.BW, reg = BW.reg;
  let E, G;
  const SB_URL = 'https://iijzxvtigayqhxjznnsy.supabase.co';
  const SB_KEY = 'sb_publishable_NrRXzNbGXrKUFtOi_ehByQ_axBcSxg0';
  const PV = 1; // protocol version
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
  function newCode() { let s = 'BW'; for (let i = 0; i < 5; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)]; return s; }
  function cleanCode(s) {
    s = String(s || ''); const m = s.match(/[?&]room=([A-Za-z0-9]+)/); if (m) s = m[1];
    s = s.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (s.length === 5) s = 'BW' + s;
    return /^BW[A-Z0-9]{5}$/.test(s) ? s : null;
  }
  function myId() { let id = null; try { id = sessionStorage.getItem('bw.id'); } catch (e) { } if (!id) { id = Math.random().toString(36).slice(2, 12).padEnd(10, 'x'); try { sessionStorage.setItem('bw.id', id); } catch (e) { } } return id; }
  async function registerRoom(code, hostId) {
    try { const c = await getClient(); const { error } = await c.rpc('hex_create', { p_room: code, p_state: { game: 'breakwater', host: hostId, created: Date.now() } }); if (error) throw error; return true; }
    catch (e) { console.warn('room register failed', e && e.message); return false; }
  }
  async function roomInfo(code) {
    try { const c = await getClient(); const { data, error } = await c.from('hex_games').select('state').eq('room', code).maybeSingle(); if (error) throw error; return data ? data.state : false; }
    catch (e) { console.warn('room lookup failed', e && e.message); return null; }
  }

  class Room {
    constructor(code, me, h) { this.code = code; this.me = me; this.h = h; this.chan = null; this.closed = false; this.present = {}; }
    async join() {
      const sb = await getClient();
      this.chan = sb.channel('breakwater:' + this.code, { config: { broadcast: { self: false, ack: false }, presence: { key: this.me.id } } });
      this.chan.on('presence', { event: 'sync' }, () => this._sync());
      this.chan.on('broadcast', { event: 'm' }, ({ payload }) => { if (payload && payload.from !== this.me.id && !this.closed) this.h.onMsg(payload); });
      return new Promise((ok, no) => {
        let done = false;
        const to = setTimeout(() => { if (!done) { done = true; no(new Error('Could not reach the room server')); } }, 12000);
        this.chan.subscribe(async (status) => {
          if (this.closed) return;
          if (status === 'SUBSCRIBED') {
            try { await this.chan.track({ id: this.me.id, name: this.me.name, at: Date.now() }); } catch (e) { }
            if (!done) { done = true; clearTimeout(to); ok(); }
            this.h.onStatus && this.h.onStatus('online');
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            this.h.onStatus && this.h.onStatus(status);
            if (!done) { done = true; clearTimeout(to); no(new Error('Could not join the room (' + status + ')')); }
          }
        });
      });
    }
    _sync() {
      const st = this.chan.presenceState(); const now = {};
      for (const k in st) { const metas = st[k]; if (metas && metas.length) now[metas[metas.length - 1].id || k] = metas[metas.length - 1]; }
      const prev = this.present; this.present = now;
      for (const id in prev) if (!now[id]) this.h.onLeave && this.h.onLeave(id);
      for (const id in now) if (!prev[id]) this.h.onJoin && this.h.onJoin(id, now[id]);
    }
    send(t, data) {
      if (!this.chan || this.closed) return 0;
      // socket reconnecting: drop rather than let the client fall back to slow REST posts (snapshots are replaced, events are resent)
      const ca = this.chan.channelAdapter;
      if (ca && typeof ca.canPush === 'function' ? !ca.canPush() : (this.chan.state && this.chan.state !== 'joined')) { this.dropped = (this.dropped || 0) + 1; return 0; }
      const payload = Object.assign({ t, from: this.me.id }, data);
      this.chan.send({ type: 'broadcast', event: 'm', payload }).catch(() => { });
      return payload;
    }
    async leave() {
      this.closed = true;
      try { if (this.chan) { await this.chan.untrack(); client.removeChannel(this.chan); } } catch (e) { }
      this.chan = null;
    }
  }

  // ---------- binary snapshot ----------
  const SNAP_BUF = new ArrayBuffer(1200), DV = new DataView(SNAP_BUF), U8 = new Uint8Array(SNAP_BUF);
  function b64(len) { let s = ''; for (let i = 0; i < len; i += 0x2000) s += String.fromCharCode.apply(null, U8.subarray(i, Math.min(len, i + 0x2000))); return btoa(s); }
  const RX_BUF = new ArrayBuffer(1200), RDV = new DataView(RX_BUF), RU8 = new Uint8Array(RX_BUF);
  function unb64(str) { const s = atob(str); const n = Math.min(s.length, RU8.length); for (let i = 0; i < n; i++) RU8[i] = s.charCodeAt(i); return n; }
  const q8 = a => (((Math.round(a / (Math.PI * 2) * 256)) % 256) + 256) % 256;
  function encodeSnapshot() {
    let o = 0; const room = G.room;
    const list = []; for (const e of E.EN) if (e.alive) list.push(e);
    const ne = Math.min(36, list.length);
    DV.setUint8(o++, 1); DV.setUint8(o++, 2); DV.setUint8(o++, ne);
    DV.setUint8(o++, (room.locked ? 1 : 0) | (room.type === 'boss' ? 2 : 0) | (room.cleared ? 4 : 0) | (room.dark ? 8 : 0));
    DV.setUint8(o++, room.idx); DV.setUint8(o++, G.floor.n);
    for (let i = 0; i < 2; i++) {
      const p = G.players[i];
      if (!p) { for (let k = 0; k < 16; k++) DV.setUint8(o++, 0); continue; }
      const w = E.curWeapon(p);
      DV.setInt16(o, Math.round(p.x * 2), true); o += 2; DV.setInt16(o, Math.round(p.y * 2), true); o += 2;
      DV.setUint8(o++, q8(p.aim)); DV.setUint8(o++, p.hp); DV.setUint8(o++, p.maxHp); DV.setUint8(o++, p.armor);
      DV.setUint8(o++, (p.firing ? 1 : 0) | (p.dashT > 0 ? 2 : 0) | (p.downed ? 4 : 0) | (p.iframes > 0 ? 8 : 0) | (p.abilityT > 0 ? 16 : 0) | (p.bot ? 32 : 0) | (p.connected ? 64 : 0));
      DV.setUint8(o++, w.def.idx); DV.setUint8(o++, w.max === Infinity ? 255 : Math.round(w.ammo / Math.max(1, w.max) * 255));
      const ab = p.char.ability; DV.setUint8(o++, ab && p.abilityCd > 0 ? Math.round(Math.min(1, p.abilityCd / ab.cd) * 255) : 0);
      DV.setUint8(o++, Math.round(Math.min(1, p.reviveProg || 0) * 255)); DV.setUint8(o++, p.bombs);
      DV.setUint16(o, Math.min(65535, p.scrap), true); o += 2;
    }
    for (let i = 0; i < ne; i++) {
      const e = list[i];
      DV.setUint16(o, e.netId, true); o += 2; DV.setUint8(o++, e.aIdx);
      DV.setInt16(o, Math.round(e.x * 2), true); o += 2; DV.setInt16(o, Math.round(e.y * 2), true); o += 2;
      DV.setUint8(o++, Math.max(e.hp > 0 ? 1 : 0, Math.round(Math.max(0, e.hp) / e.maxHp * 255)));
      const st = e.spawnT > 0 ? 5 : e.state;
      DV.setUint8(o++, (st << 4) | (e.flip ? 8 : 0) | (e.phase & 7));
      const laserPend = e.def.isBoss && e.st === 1 && e.curAtk && e.curAtk.laser;
      DV.setUint8(o++, (e.flash > 0 ? 1 : 0) | (e.state === 1 ? 2 : 0) | (e.elite ? 4 : 0) | ((e.laser || laserPend) ? 8 : 0) | (((Math.max(1, e.mod) - 1) & 3) << 4) | (e.shell ? 64 : 0) | (e.burnT > 0 ? 128 : 0));
      DV.setUint8(o++, q8(e.aim));
      let prog = e.spawnT > 0 ? Math.min(1, Math.max(0, 1 - e.spawnT / 0.8)) : e.laser ? Math.min(1, (e.laserCur || 0) / 1020) : Math.min(1, Math.max(0, e.prog || 0));
      DV.setUint8(o++, Math.round(prog * 255));
    }
    return o;
  }
  // guest snapshot ring
  const NS = 16; const snaps = [];
  for (let i = 0; i < NS; i++) snaps.push({ k: -1, room: 0, flags: 0, ne: 0, pl: [mkPS(), mkPS()], id: new Uint16Array(40), ty: new Uint8Array(40), x: new Float32Array(40), y: new Float32Array(40), hp: new Uint8Array(40), an: new Uint8Array(40), fl: new Uint8Array(40), aim: new Uint8Array(40), pr: new Uint8Array(40) });
  function mkPS() { return { x: 0, y: 0, aim: 0, hp: 0, mh: 0, ar: 0, fl: 0, wi: 0, am: 0, cd: 0, rv: 0, bo: 0, sc: 0 }; }
  let snapW = 0;
  function decodeSnapshot(k, n) {
    const s = snaps[snapW]; snapW = (snapW + 1) % NS;
    let o = 0; o++; const np = RDV.getUint8(o++); const ne = RDV.getUint8(o++); s.flags = RDV.getUint8(o++); s.room = RDV.getUint8(o++); s.floor = RDV.getUint8(o++); s.k = k; s.ne = ne;
    for (let i = 0; i < np; i++) {
      const p = s.pl[i];
      p.x = RDV.getInt16(o, true) / 2; o += 2; p.y = RDV.getInt16(o, true) / 2; o += 2;
      p.aim = RDV.getUint8(o++); p.hp = RDV.getUint8(o++); p.mh = RDV.getUint8(o++); p.ar = RDV.getUint8(o++); p.fl = RDV.getUint8(o++);
      p.wi = RDV.getUint8(o++); p.am = RDV.getUint8(o++); p.cd = RDV.getUint8(o++); p.rv = RDV.getUint8(o++); p.bo = RDV.getUint8(o++); p.sc = RDV.getUint16(o, true); o += 2;
    }
    for (let i = 0; i < ne; i++) {
      s.id[i] = RDV.getUint16(o, true); o += 2; s.ty[i] = RDV.getUint8(o++);
      s.x[i] = RDV.getInt16(o, true) / 2; o += 2; s.y[i] = RDV.getInt16(o, true) / 2; o += 2;
      s.hp[i] = RDV.getUint8(o++); s.an[i] = RDV.getUint8(o++); s.fl[i] = RDV.getUint8(o++); s.aim[i] = RDV.getUint8(o++); s.pr[i] = RDV.getUint8(o++);
    }
    return s;
  }

  // ---------- state ----------
  const N = BW.net = {
    role: 'solo', code: null, room: null, connected: false, rtt: 0, partner: null, lastSnapBytes: 0, myId: myId(), name: '',
    lobby: { players: [], mode: 'coop' }, inRun: false, hostId: null,
    stats: { sent: 0, recv: 0, snapBytes: 0, snapN: 0, maxSnap: 0, inBytes: 0, inN: 0, sentWin: [], recvWin: [] },
    onLobby: null, onStart: null, onError: null, onStatus: null,
    cleanCode, newCode, getClient,
  };
  // host side
  let evOut = [], evSeq = 0, guestAck = 0, emOut = [], guestQ = [], gLastQueued = 0, gLastApplied = 0, gEvApplied = 0, hostSnapT = 0;
  // guest side
  let seq = 0, inRing = [], stRing = [], lastAck = 0, evApplied = 0, evPending = {}, gEvOut = [], gEvSeq = 0, hostEst = 0, estInit = false, delay = 6, jitter = 0;
  let emPending = [], emSeen = new Set(), clearPending = [], zonePending = [], pendingHurts = [], swapSeq = 0, needT = 0;
  let lastFrom = 0, lastPingT = 0, pingSent = {}, rtts = [], lastAutoRejoin = 0, lastSnapAt = 0, lastResync = 0, lastFlush = 0, flushN = 0;
  let waitT = 0, waitKind = null, presenceGone = false, hostAway = false, awayAt = 0;
  // input epoch: bumped by the host on every (re)start so stale guest inputs from an earlier run or session are ignored
  let inEpoch = 0, myEpoch = 0;
  function bumpEpoch() { inEpoch = 1 + ((Math.random() * 1e6) | 0); guestQ = []; gLastQueued = 0; gLastApplied = 0; gEvApplied = 0; return inEpoch; }
  for (let i = 0; i < 128; i++) { inRing.push({ s: -1, mx: 0, my: 0, aim: 0, btn: 0 }); stRing.push({ s: -1, x: 0, y: 0, vx: 0, vy: 0, dashT: 0, dashI: 0, dashCd: 0, dvx: 0, dvy: 0 }); }

  function resetSession() {
    evOut = []; evSeq = 0; guestAck = 0; emOut = []; guestQ = []; gLastQueued = 0; gLastApplied = 0; gEvApplied = 0; hostSnapT = 0;
    seq = 0; lastAck = 0; evApplied = 0; evPending = {}; gEvOut = []; gEvSeq = 0; estInit = false; delay = 6; jitter = 0;
    emPending = []; emSeen = new Set(); clearPending = []; zonePending = []; pendingHurts = []; swapSeq = 0; needT = 0;
    for (const r of inRing) r.s = -1; for (const r of stRing) r.s = -1; for (const s of snaps) s.k = -1;
    waitT = 0; waitKind = null; hostAway = false;
  }

  function send(t, data) { if (!N.room) return null; const p = N.room.send(t, data); if (p) { N.stats.sent++; N.stats.sentWin.push(performance.now()); } return p; }

  // ---------- lobby / connect ----------
  N.host = async function (opts) {
    E = BW.E; G = BW.G;
    await N.leave();
    resetSession();
    N.role = 'host'; N.hostId = N.myId; N.name = opts.name || 'Diver';
    const code = opts.code || newCode(); N.code = code;
    if (!opts.code) await registerRoom(code, N.myId);
    try { sessionStorage.setItem('bw.host.' + code, '1'); } catch (e) { }
    N.lobby = { players: [{ id: N.myId, name: N.name, char: opts.char || 'rook', ready: true }], mode: 'coop' };
    N.room = new Room(code, { id: N.myId, name: N.name }, handlers());
    await N.room.join();
    N.connected = true; lastFrom = performance.now();
    if (N.lobbyTimer) clearInterval(N.lobbyTimer);
    N.lobbyTimer = setInterval(() => { if (N.role === 'host' && !N.inRun) sendLobby(); }, 2000);
    sendLobby();
    return code;
  };
  N.join = async function (codeIn, opts) {
    E = BW.E; G = BW.G;
    const code = cleanCode(codeIn); if (!code) throw new Error('That code does not look right. Codes look like BW7K2QX.');
    await N.leave();
    resetSession();
    const info = await roomInfo(code);
    if (info === false) throw new Error('No room called ' + code);
    if (info && info.game && info.game !== 'breakwater') throw new Error('No room called ' + code);
    // a refreshing host comes back as host
    let wasHost = false; try { wasHost = sessionStorage.getItem('bw.host.' + code) === '1'; } catch (e) { }
    if (info && info.host === N.myId || wasHost) return N.host(Object.assign({}, opts, { code, resume: true })).then(c => { N.resumeHost(code, opts); return c; });
    N.role = 'guest'; N.code = code; N.name = opts.name || 'Diver'; N.hostId = info && info.host || null;
    N.room = new Room(code, { id: N.myId, name: N.name }, handlers());
    await N.room.join();
    N.connected = true; lastFrom = performance.now();
    N.myChar = opts.char || 'rook';
    N.myReady = false;
    send('hello', { name: N.name, char: N.myChar, pv: PV });
    if (N.helloTimer) clearInterval(N.helloTimer);
    N.helloTimer = setInterval(() => { if (N.role === 'guest' && !N.gotLobby && !N.inRun) send('hello', { name: N.name, char: N.myChar, pv: PV }); }, 1500);
    return code;
  };
  N.resumeHost = function (code, opts) {
    let ck = null; try { ck = JSON.parse(sessionStorage.getItem('bw.ckpt.' + code)); } catch (e) { }
    if (ck && ck.players) {
      N.inRun = true;
      E.restoreCheckpoint(ck, [N.name, ck.players[1] ? ck.players[1].name : 'Partner']);
      N.partner = ck.players[1] ? { id: null, name: ck.players[1].name, char: ck.players[1].char } : null;
      N.everJoined = !!ck.players[1];
      G.players[1].connected = false;
      N.onStart && N.onStart({ resumed: true });
    }
  };
  N.leave = async function () {
    if (N.room) { try { send('bye', {}); } catch (e) { } const r = N.room; N.room = null; await r.leave(); }
    if (N.lobbyTimer) clearInterval(N.lobbyTimer); if (N.helloTimer) clearInterval(N.helloTimer);
    N.lobbyTimer = N.helloTimer = null; clearTimeout(N.lobbyGoneT);
    N.role = 'solo'; N.connected = false; N.partner = null; N.inRun = false; N.gotLobby = false; N.code = null;
  };
  function sendLobby() { send('lobby', { p: N.lobby.players.map(p => [p.id, p.name, p.char, p.ready ? 1 : 0]), mode: N.lobby.mode, pv: PV, locks: BW.E.save.unlocked.chars }); }
  N.setPick = function (ch, ready) {
    if (N.role === 'host') { const me = N.lobby.players[0]; me.char = ch; sendLobby(); N.onLobby && N.onLobby(N.lobby); }
    else if (N.role === 'guest') { N.myChar = ch; N.myReady = !!ready; send('pick', { char: ch, ready: !!ready }); }
  };
  N.startGame = function (opts) {
    if (N.role !== 'host') return;
    const g = N.lobby.players[1];
    const seed = (G.seedNext != null ? G.seedNext : (Math.random() * 2 ** 31) | 0) >>> 0; G.seedNext = null;
    const mode = g && N.lobby.mode === 'duel' ? 'duel' : 'coop';
    const chars = [N.lobby.players[0].char, g ? g.char : 'rook'], names = [N.lobby.players[0].name, g ? g.name : 'Partner'];
    N.partner = g ? { id: g.id, name: g.name, char: g.char } : null;
    N.inRun = true;
    N.everJoined = !!g; bumpEpoch(); evOut = []; evSeq = 0; guestAck = 0; emOut = []; hostSnapT = 0; waitKind = null; G.waitNet = false;
    E.startRun({ role: 'host', seed, chars, names, noPartner: !g, mode });
    if (g) send('start', { seed, mode, chars, names, pv: PV, floor: 1, ep: inEpoch });
    N.onStart && N.onStart({});
  };

  function handlers() {
    return {
      onMsg: onMsg,
      onStatus(s) { if (s !== 'online') { N.onStatus && N.onStatus(s); } },
      onJoin(id) {
        if (id === N.myId) return;
        lastFrom = performance.now();
        // the host came back (a refresh in the lobby): say hello again so it lists us
        if (N.role === 'guest' && id === N.hostId && !N.inRun) { clearTimeout(N.lobbyGoneT); setTimeout(() => { if (N.role === 'guest' && !N.inRun) send('hello', { name: N.name, char: N.myChar, pv: PV, ready: N.myReady ? 1 : 0 }); }, 400); }
      },
      onLeave(id) {
        if (id === N.myId) return;
        if (N.role === 'host') { if (N.partner && id === N.partner.id) partnerGone('presence'); const i = N.lobby.players.findIndex(p => p.id === id); if (i > 0 && !N.inRun) { N.lobby.players.splice(i, 1); sendLobby(); N.onLobby && N.onLobby(N.lobby); } }
        else if (N.role === 'guest' && id === N.hostId) hostGone('presence');
      },
    };
  }

  // ---------- messages ----------
  function onMsg(m) {
    N.stats.recv++; N.stats.recvWin.push(performance.now());
    if (N.role === 'host') {
      if (N.partner && m.from === N.partner.id) {
        lastFrom = performance.now();
        // a partner we marked gone (presence blip, long stall) is still sending inputs: take them back in and resync
        if (m.t === 'i' && N.inRun && G.players[1] && !G.players[1].connected && G.state === 'play' && lastFrom - lastAutoRejoin > 2500) {
          lastAutoRejoin = lastFrom; return onHello({ from: m.from, name: N.partner.name, char: N.partner.char, pv: PV });
        }
      }
      switch (m.t) {
        case 'hello': return onHello(m);
        case 'pick': { const p = N.lobby.players.find(q => q.id === m.from); if (p) { p.char = m.char; p.ready = m.ready; sendLobby(); N.onLobby && N.onLobby(N.lobby); } return; }
        case 'i': return onInput(m);
        case 'need': if (N.inRun) sendFull(); return;
        case 'away': if (N.partner && m.from === N.partner.id && N.inRun && m.on) partnerGone('away'); return;
        case 'ping': send('pong', { to: m.from, t0: m.t0, th: G.tick }); return;
        case 'bye': if (N.partner && m.from === N.partner.id) partnerGone('bye'); else { const i = N.lobby.players.findIndex(p => p.id === m.from); if (i > 0 && !N.inRun) { N.lobby.players.splice(i, 1); sendLobby(); N.onLobby && N.onLobby(N.lobby); } } return;
      }
    } else if (N.role === 'guest') {
      if (m.from === N.hostId || !N.hostId) { lastFrom = performance.now(); if (!N.hostId && (m.t === 'lobby' || m.t === 's')) N.hostId = m.from; }
      switch (m.t) {
        case 'lobby': {
          if (m.pv !== PV) { N.onError && N.onError('Different game versions. Refresh both pages.'); return; }
          N.gotLobby = true; N.hostId = m.from;
          N.lobby = { players: m.p.map(a => ({ id: a[0], name: a[1], char: a[2], ready: !!a[3] })), mode: m.mode };
          if (!N.lobby.players.some(p => p.id === N.myId) && N.lobby.players.length >= 2) { N.onError && N.onError('Room is full'); N.leave(); return; }
          N.onLobby && N.onLobby(N.lobby); return;
        }
        case 'full_room': if (m.to === N.myId) { N.onError && N.onError('Room is full'); N.leave(); } return;
        case 'start': return onStart(m);
        case 'full': return onFull(m);
        case 's': return onSnap(m);
        case 'pong': if (m.to === N.myId) { const rtt = performance.now() - m.t0; rtts.push(rtt); if (rtts.length > 5) rtts.shift(); N.rtt = Math.round(Math.min.apply(null, rtts)); } return;
        case 'pause': return;
        case 'away': if (m.from === N.hostId) { hostAway = !!m.on; if (m.on) { awayAt = performance.now(); hostGone('away'); } } return;
        case 'bye': if (m.from === N.hostId) hostGone('bye'); return;
      }
    }
  }
  function onHello(m) {
    if (m.pv !== PV) { send('lobby', { p: [], mode: 'coop', pv: PV }); return; }
    const known = N.partner && N.partner.id === m.from;
    if (N.inRun && G.state === 'results') { // the run is over; the end summary may still be resending
      if (known || N.lobby.players.length >= 2 && !N.lobby.players.some(p => p.id === m.from)) return;
      // someone (re)joined the room while the results are up: list them so the next dive includes them
      if (!N.lobby.players.some(p => p.id === m.from)) N.lobby.players.push({ id: m.from, name: m.name, char: m.char || 'rook', ready: true });
      N.partner = { id: m.from, name: m.name, char: m.char };
      sendLobby(); BW.ui && BW.ui.flash && BW.ui.flash(m.name + ' is in the room. Dive again takes you both.');
      return;
    }
    if (N.inRun) {
      if (!known && waitKind !== 'partner' && N.partner && N.partner.id && G.players[1] && G.players[1].connected) { send('full_room', { to: m.from }); return; }
      if (!known && G.floor && G.floor.n >= 2 && !(G.players[1] && G.players[1].name === m.name)) { send('full_room', { to: m.from }); return; }
      // (re)join during a run
      N.partner = { id: m.from, name: m.name, char: m.char };
      const p1 = G.players[1]; p1.connected = true; p1.name = m.name;
      if (!known && !N.everJoined) { p1.hp = Math.max(1, Math.ceil(p1.maxHp / 2)); }
      N.everJoined = true;
      bumpEpoch();
      evOut = []; guestAck = evSeq;
      p1.x = G.players[0].x + 10; p1.y = G.players[0].y; p1.downed = false;
      send('start', { seed: G.run.seed, mode: G.duel ? 'duel' : 'coop', chars: [G.players[0].char.id, p1.char.id], names: [G.players[0].name, p1.name], pv: PV, floor: G.floor.n, rejoin: true, ep: inEpoch });
      sendFull();
      if (G.duel && G.duel.phase === 'fight') E.duelRound(true); // a duel rejoin replays the round from the corners
      if (G.waitNet) { G.waitNet = false; waitKind = null; BW.ui && BW.ui.hideWait(); E.toast(p1.name + ' is back!', 1); }
      else E.toast(p1.name + ' joined!', 1);
      lastFrom = performance.now();
      return;
    }
    const i = N.lobby.players.findIndex(p => p.id === m.from);
    if (i < 0) {
      if (N.lobby.players.length >= 2) { send('full_room', { to: m.from }); return; }
      N.lobby.players.push({ id: m.from, name: m.name, char: m.char || 'rook', ready: !!m.ready });
      BW.E.sfx('chat_blip', 1);
    } else { N.lobby.players[i].name = m.name; }
    sendLobby(); N.onLobby && N.onLobby(N.lobby);
  }
  function sendFull() {
    const f = E.fullState();
    send('full', { run: f, evSeq });
  }
  function onStart(m) {
    if (m.pv !== PV) { N.onError && N.onError('Different game versions. Refresh both pages.'); return; }
    if (N.inRun && !m.rejoin && G.run && G.run.seed === m.seed) return;
    resetGuestRun(); myEpoch = m.ep | 0;
    N.inRun = true; N.partner = { id: m.from, name: m.names[0], char: m.chars[0] };
    E.startRun({ role: 'guest', seed: m.seed, chars: m.chars, names: m.names, floor: m.floor || 1, mode: m.mode });
    N.onStart && N.onStart({ rejoin: !!m.rejoin });
  }
  function laserDmg(def) { if (def._lzd == null) { def._lzd = 1; for (const ph of def.phases || []) for (const a of ph.attacks || []) if (a.laser) { def._lzd = a.laser.dmg || 2; break; } } return def._lzd; }
  function resetGuestRun() { seq = 0; lastAck = 0; evApplied = 0; evPending = {}; gEvOut = []; gEvSeq = 0; estInit = false; emPending = []; emSeen = new Set(); clearPending = []; zonePending = []; pendingHurts = []; for (const r of inRing) r.s = -1; for (const r of stRing) r.s = -1; for (const s of snaps) s.k = -1; }
  function onFull(m) {
    if (!N.inRun || !G.run) return;
    E.applyFull(m.run);
    evApplied = m.evSeq; evPending = {};
    for (const s of snaps) s.k = -1;
    for (const r of stRing) r.s = -1;
    N.gotFull = true;
  }

  // ---------- host: events, emitters, snapshots ----------
  N.pushEvent = function (type, args) {
    if (N.role !== 'host') return;
    evSeq++; evOut.push([evSeq, type].concat(args));
    if (evOut.length > 96) { evOut.splice(0, evOut.length - 96); }
  };
  N.queueEmitter = function (id, tick, src, pat, x, y, ang, seed) { if (!N.partner || !G.players[1].connected) return; emOut.push([id, tick, src, pat, Math.round(x * 2), Math.round(y * 2), Math.round(ang * 1000), seed]); };
  N.guestBacklog = function () { return guestQ.length; };
  N.nextGuestInput = function () {
    if (!guestQ.length) return null;
    const q = guestQ.shift(); gLastApplied = q.s; return q;
  };
  function onInput(m) {
    if ((m.ep | 0) !== inEpoch) return; // from an earlier run or session
    // inputs
    const d = m.d || [], s = m.s | 0;
    for (let i = 0; i < d.length; i++) {
      const sq = s - (d.length - 1) + i; if (sq <= gLastQueued) continue;
      const a = d[i]; guestQ.push({ s: sq, mx: a[0] / 100, my: a[1] / 100, aim: a[2], btn: a[3] }); gLastQueued = sq;
    }
    if (guestQ.length > 30) guestQ.splice(0, guestQ.length - 30);
    if (m.ea > guestAck) { guestAck = m.ea; let k = 0; while (k < evOut.length && evOut[k][0] <= guestAck) k++; if (k) evOut.splice(0, k); }
    if (m.ea < evSeq - 90) sendFull();
    // reliable guest events
    if (m.r) for (const ev of m.r) {
      if (ev[0] <= gEvApplied) continue;
      if (ev[0] !== gEvApplied + 1) break;
      gEvApplied = ev[0];
      const p1 = G.players[1];
      if (ev[1] === 'hurt') { if (G.god !== true) E.applyHurt(p1, ev[2]); }
      else if (ev[1] === 'chat') { E.showChat(p1, ev[2]); }
      else if (ev[1] === 'ping') { E.addPing(1, ev[2], ev[3]); }
    }
    N.stats.inBytes += JSON.stringify(m).length; N.stats.inN++;
  }
  N.hostTick = function () {
    if (!N.partner || !G.players[1] || !G.players[1].connected) { emOut.length = 0; return; }
    hostSnapT++;
    const combat = E.countAlive(E.EN) > 0;
    if (hostSnapT < (combat ? 4 : 6)) return;
    hostSnapT = 0;
    const n = encodeSnapshot();
    const msg = { k: G.tick, a: gLastApplied, ra: gEvApplied, b: b64(n) };
    // events not yet acked (oldest first)
    const ev = []; for (let i = 0; i < evOut.length && ev.length < 10; i++) if (evOut[i][0] > guestAck) ev.push(evOut[i]);
    if (ev.length) msg.ev = ev;
    // emitters from the last ~2 snapshots
    const cut = G.tick - 9; let k = 0; while (k < emOut.length && emOut[k][1] < cut) k++; if (k) emOut.splice(0, k);
    if (emOut.length) msg.em = emOut.slice(-24);
    let str = JSON.stringify(msg);
    while (str.length > 1400 && (msg.ev && msg.ev.length > 1 || msg.em && msg.em.length > 4)) {
      if (msg.em && msg.em.length > 4) msg.em = msg.em.slice(-Math.max(4, Math.floor(msg.em.length / 2)));
      else if (msg.ev && msg.ev.length > 1) msg.ev = msg.ev.slice(0, Math.ceil(msg.ev.length / 2));
      str = JSON.stringify(msg);
    }
    send('s', msg);
    const bytes = str.length + 30; N.lastSnapBytes = bytes; N.stats.snapBytes += bytes; N.stats.snapN++; if (bytes > N.stats.maxSnap) N.stats.maxSnap = bytes;
  };

  // ---------- guest: snapshots ----------
  function onSnap(m) {
    lastSnapAt = performance.now();
    if (!N.inRun || !G.run || !G.room) return;
    // clock
    const target = m.k + (N.rtt / 2) * 60 / 1000;
    if (!estInit) { hostEst = target; estInit = true; }
    else { const err = target - hostEst; jitter += (Math.abs(err) - jitter) * 0.1; hostEst += err * 0.1; if (Math.abs(err) > 30) hostEst = target; }
    delay = Math.max(6, Math.min(12, 6 + jitter * 1.5));
    // reliable events in order
    if (m.ev) for (const ev of m.ev) { if (ev[0] > evApplied) evPending[ev[0]] = ev; }
    let guard = 0;
    while (evPending[evApplied + 1] && guard++ < 50) { const ev = evPending[evApplied + 1]; delete evPending[evApplied + 1]; evApplied++; try { E.applyEvent(ev[1], ev.slice(2)); } catch (e) { console.warn('event', ev[1], e); } }
    let gap = false; for (const k in evPending) { if (+k > evApplied + 1) { gap = true; break; } }
    if (gap) { needT++; if (needT > 20) { needT = 0; send('need', { what: 'full' }); } } else needT = 0;
    if (!N.inRun || G.state === 'results') return;
    // emitters
    if (m.em) for (const em of m.em) { if (emSeen.has(em[0])) continue; emSeen.add(em[0]); if (emSeen.size > 300) { const it = emSeen.values(); for (let i = 0; i < 100; i++) emSeen.delete(it.next().value); } emPending.push(em); }
    // binary
    const n = unb64(m.b); const s = decodeSnapshot(m.k, n);
    if (s.room !== G.room.idx || s.floor !== G.floor.n) { s.k = -1; return; }
    applyPlayerState(s, m);
    // acks for our reliable events
    if (m.ra) { gEvOut = gEvOut.filter(e => e[0] > m.ra); pendingHurts = pendingHurts.filter(h => h.s > m.ra); }
    reconcile(m.a, s.pl[1].x, s.pl[1].y);
    N.lastSnapBytes = JSON.stringify(m).length + 30;
    // doors
    const locked = !!(s.flags & 1); if (locked !== G.room.locked) { G.room.locked = locked; }
    G.room.dark = (s.flags & 8) ? 1 : 0;
  }
  function applyPlayerState(s, m) {
    for (let i = 0; i < 2; i++) {
      const p = G.players[i], d = s.pl[i]; if (!p) continue;
      const wasDown = p.downed;
      p.maxHp = d.mh; p.bombs = d.bo; p.scrap = d.sc; p.reviveProg = d.rv / 255; p.downed = !!(d.fl & 4);
      if (i === G.me) {
        let dmg = 0, ar = 0; for (const h of pendingHurts) { if (h.armor) ar++; else dmg += h.dmg; }
        p.hp = Math.max(0, d.hp - dmg); p.armor = Math.max(0, d.ar - ar);
        p.abilityT = (d.fl & 16) ? 1 : 0;
        const ab = p.char.ability; p.abilityCd = ab ? d.cd / 255 * ab.cd : 0;
        // held weapon (unless we predicted a swap the host has not applied yet)
        if (m.a >= swapSeq) { const wi = p.weapons.findIndex(w => w.def.idx === d.wi); if (wi >= 0) p.slot = wi; }
        const w = E.curWeapon(p); if (w && w.max !== Infinity && d.am !== 255 && w.def.idx === d.wi) w.ammo = Math.round(d.am / 255 * w.max);
      } else {
        p.hp = d.hp; p.armor = d.ar; p.abilityT = (d.fl & 16) ? 1 : 0; p.bot = !!(d.fl & 32);
        const ab = p.char.ability; p.abilityCd = ab ? d.cd / 255 * ab.cd : 0;
        let wi = p.weapons.findIndex(w => w.def.idx === d.wi);
        if (wi < 0) { const def = reg.weaponList[d.wi]; if (def) { p.weapons.push(E.newWeapon(def.id)); wi = p.weapons.length - 1; } }
        if (wi >= 0) p.slot = wi;
      }
      if (wasDown && !p.downed) { /* revive event handles fx */ }
    }
  }
  function reconcile(a, hx, hy) {
    const me = G.players[G.me]; if (!me || a <= 0 || a < lastAck) return;
    lastAck = a;
    const st = stRing[a % 128];
    const ox = me.x, oy = me.y;
    if (st.s !== a) { // too old: snap to host and replay what we have
      me.x = hx; me.y = hy; replayFrom(a); return;
    }
    const err = Math.hypot(st.x - hx, st.y - hy);
    N.predErr = err;
    if (err <= 2) return;
    me.x = hx; me.y = hy; me.vx = st.vx; me.vy = st.vy; me.dashT = st.dashT; me.dashI = st.dashI; me.dashCd = st.dashCd; me.dvx = st.dvx; me.dvy = st.dvy;
    replayFrom(a);
    if (err < 48) { me.smx += ox - me.x; me.smy += oy - me.y; } else { me.smx = 0; me.smy = 0; }
    N.corrections = (N.corrections || 0) + 1;
  }
  function replayFrom(a) {
    const me = G.players[G.me];
    for (let s2 = a + 1; s2 <= seq; s2++) {
      const inp = inRing[s2 % 128]; if (inp.s !== s2) continue;
      E.movePlayer(me, inp, E.DT); me.justDashed = false; me.fellInPit = false;
      saveState(s2, me);
    }
  }
  function saveState(s, p) { const r = stRing[s % 128]; r.s = s; r.x = p.x; r.y = p.y; r.vx = p.vx; r.vy = p.vy; r.dashT = p.dashT; r.dashI = p.dashI; r.dashCd = p.dashCd; r.dvx = p.dvx; r.dvy = p.dvy; }

  // interpolate remote entities at render tick rt
  function interp(rt, logic) {
    let s0 = null, s1 = null;
    for (const s of snaps) { if (s.k < 0) continue; if (s.k <= rt && (!s0 || s.k > s0.k)) s0 = s; if (s.k > rt && (!s1 || s.k < s1.k)) s1 = s; }
    let t = 0;
    if (!s1) { // extrapolate a little past the newest
      if (!s0) return;
      s1 = s0; let prev = null; for (const s of snaps) if (s.k >= 0 && s.k < s0.k && (!prev || s.k > prev.k)) prev = s;
      if (prev && rt - s0.k < 4) { t = 1 + (rt - s0.k) / (s0.k - prev.k); s0 = prev; } else { s0 = s1; t = 0; }
    } else if (!s0) { s0 = s1; t = 0; }
    else t = (rt - s0.k) / (s1.k - s0.k);
    // remote player
    const op = G.players[G.me ^ 1];
    if (op) {
      const a = s0.pl[G.me ^ 1], b = s1.pl[G.me ^ 1];
      op.x = a.x + (b.x - a.x) * t; op.y = a.y + (b.y - a.y) * t;
      if (logic) { const prevX = op.px == null ? op.x : op.px, prevY = op.py == null ? op.y : op.py; op.vx = (op.x - prevX) * 60; op.vy = (op.y - prevY) * 60; op.px = op.x; op.py = op.y; }
      const nb = t > 0.5 ? b : a;
      op.aim = nb.aim / 256 * Math.PI * 2; op.firing = !!(nb.fl & 1) && !(nb.fl & 4); op.dashT = (nb.fl & 2) ? 0.05 : 0; op.dashing = !!(nb.fl & 2); op.iframes = (nb.fl & 8) ? 0.5 : 0;
      if (Math.abs(Math.cos(op.aim)) > 0.2) op.flip = Math.cos(op.aim) < 0;
      op.connected = !!(nb.fl & 64) || op.bot;
    }
    // enemies: the set comes from s1
    const EN = E.EN;
    if (logic) for (const e of EN) e.seen = false;
    for (let i = 0; i < s1.ne; i++) {
      const id = s1.id[i];
      let e = E.enemyByNet(id);
      if (!e) {
        if (!logic) continue;
        const def = reg.actorList[s1.ty[i]]; if (!def) continue;
        e = E.alloc(EN); if (!e) continue;
        e.def = def; e.netId = id; E.netSlot[id] = e.slot + 1; e.r = def.r; e.maxHp = 255; e.flash = 0; e.vx = e.vy = 0; e.phase = 0; e.laser = false; e.trapT = 0; e.burnT = 0;
        e.x = s1.x[i]; e.y = s1.y[i]; e.introDone = false;
      }
      let j = -1; if (s0 !== s1) for (let q = 0; q < s0.ne; q++) if (s0.id[q] === id) { j = q; break; }
      const x0 = j >= 0 ? s0.x[j] : s1.x[i], y0 = j >= 0 ? s0.y[j] : s1.y[i];
      const nx = x0 + (s1.x[i] - x0) * t, ny = y0 + (s1.y[i] - y0) * t;
      if (logic) { e.vx = (nx - e.x) * 60; e.vy = (ny - e.y) * 60; }
      e.x = nx; e.y = ny;
      if (logic) {
        e.seen = true;
        const an = s1.an[i], fl = s1.fl[i], st = an >> 4;
        e.hp = s1.hp[i]; e.state = st; e.flip = !!(an & 8); e.phase = an & 7;
        e.spawnT = st === 5 ? 0.01 : 0; e.prog = s1.pr[i] / 255;
        if ((fl & 1) && e.flash <= 0) e.flash = 3; else if (e.flash > 0) e.flash--;
        e.elite = !!(fl & 4); e.mod = e.elite ? ((fl >> 4) & 3) + 1 : 0; e.shell = !!(fl & 64); e.burnT = (fl & 128) ? 0.2 : 0;
        e.aim = s1.aim[i] / 256 * Math.PI * 2;
        e.laserPending = !!(fl & 8) && st === 1; e.laser = !!(fl & 8) && st !== 1; e.laserCur = e.prog * 1020; e.laserLen = e.laserCur;
        if (e.elite && e.r === e.def.r) e.r = Math.round(e.def.r * 1.3);
        if (e.def.isBoss && st !== 5 && !e.introDone) { e.introDone = true; E.bossIntro(e); }
        if (e.burnT > 0 && Math.random() < 0.15) E.fx('spark', e.x, e.y - 4, '#ff9a3c');
      }
    }
    if (logic) for (const e of EN) if (e.alive && !e.seen) { e.alive = false; E.netSlot[e.netId] = 0; if (e.spawnT <= 0 && e.state !== 5) E.deathFx(e.def, e.x, e.y, e.elite); }
  }

  // ---------- guest tick (called by the engine at 60 Hz) ----------
  const netIn = { mx: 0, my: 0, aim: 0, btn: 0 };
  N.guestTick = function () {
    const DT = E.DT; G.tick++; G.time += DT;
    if (estInit) hostEst += 1;
    const rtF = hostEst - delay, rt = Math.floor(rtF);
    G.renderTick = rtF;
    const me = G.players[G.me];
    // input + prediction
    const inp = E.sampleLocal(me);
    seq++;
    const r = inRing[seq % 128]; r.s = seq; r.mx = inp.mx; r.my = inp.my; r.aim = inp.aim; r.btn = inp.btn & 255; // social bits travel as reliable events
    predictStep(me, inp, DT);
    saveState(seq, me);
    me.smx *= 0.8; me.smy *= 0.8; if (Math.abs(me.smx) < 0.05) me.smx = 0; if (Math.abs(me.smy) < 0.05) me.smy = 0;
    me.rx = me.x + me.smx; me.ry = me.y + me.smy;
    if (seq % 3 === 0) sendInputs();
    // remote world
    if (estInit) interp(rtF, true);
    const op = G.players[G.me ^ 1];
    if (op && op.connected && !op.downed) { if (op.muzzle > 0) op.muzzle--; netIn.btn = op.firing ? 1 : 0; netIn.aim = 0; E.updateWeapon(op, netIn, false, DT); }
    // emitters / clears / zones on the render timeline
    if (emPending.length) {
      emPending.sort((a, b) => a[1] - b[1]);
      while (emPending.length && emPending[0][1] <= rt) {
        const em = emPending.shift(); const pat = reg.patternList[em[3]];
        if (pat && rt - em[1] < 120) E.startEmitter(pat, em[4] / 2, em[5] / 2, em[6] / 1000, em[7], em[1], em[2], em[0]);
      }
    }
    while (clearPending.length && clearPending[0][0] <= rt) { const c = clearPending.shift(); E.clearBullets(c[1], c[2], c[3]); }
    while (zonePending.length && zonePending[0][0] <= rt) { const z = zonePending.shift(); E.spawnZone(z[1], z[2], z[3], z[4] / 1000, z[5], z[6] / 100, z[7]); }
    E.updateEmitters(rt);
    E.rebuildHash();
    E.updatePB(DT);
    E.updateEB(DT);
    E.updateZones(DT);
    E.updatePickups(DT, false);
    E.updateParticles(DT);
    // victim-side contact + laser damage against interpolated enemies
    if (me && !me.downed) for (const e of E.EN) {
      if (!e.alive || e.spawnT > 0 || e.state === 4) continue;
      if (e.def.contact > 0) { const dx = me.x - e.x, dy = me.y - e.y, rr = e.r + 4; if (dx * dx + dy * dy < rr * rr) E.hurtPlayer(me, E.contactDmg(e), e.netId); }
      if (e.laser && E.laserHitsPlayer(e.x, e.y, e.aim, e.laserCur || 0, 8, me)) E.hurtPlayer(me, laserDmg(e.def), e.netId);
    }
    for (const p of G.players) if (p && p.idx !== G.me) { if (p.chatT > 0) p.chatT -= DT; if (p.hurtT > 0) p.hurtT -= DT; }
    E.commonTick(DT);
    // ping + connection watchdog
    const now = performance.now();
    if (now - lastPingT > 2000) { lastPingT = now; send('ping', { t0: now }); }
  };
  function predictStep(me, inp, dt) {
    if (me.iframes > 0) me.iframes -= dt; if (me.hurtT > 0) me.hurtT -= dt; if (me.chatT > 0) me.chatT -= dt; if (me.muzzle > 0) me.muzzle--;
    E.playerAimUpdate(me, inp);
    me.justDashed = false;
    E.movePlayer(me, inp, dt);
    if (me.justDashed) { E.sfx('dash', 0.8); E.fx('dust', me.x, me.y); }
    if (me.fellInPit) { me.fellInPit = false; E.hurtPlayer(me, 1, 0); }
    if (me.downed) return;
    if ((inp.btn & E.BTN.SWAP) && me.weapons.length > 1) { me.slot = (me.slot + 1) % me.weapons.length; swapSeq = seq; E.sfx('swap', 0.7); }
    if ((inp.btn & E.BTN.BOMB) && me.bombs > 0) { E.bombFx(me.x, me.y); E.clearBullets(me.x, me.y, 160); }
    if ((inp.btn & E.BTN.ABILITY) && me.abilityCd <= 0 && me.char.ability) { E.sfx('ability', 0.9); E.fx('ring', me.x, me.y, me.color); }
    if (inp.btn & E.BTN.INTERACT) { const k = E.interactTarget(me); if (k && k.price > 0 && me.scrap < k.price) E.sfx('broke', 0.8); }
    E.doSocial(me, inp);
    E.updateWeapon(me, inp, false, dt);
  }
  function sendInputs() {
    const d = []; const from = Math.max(1, seq - 5);
    for (let s = from; s <= seq; s++) { const r = inRing[s % 128]; if (r.s === s) d.push([Math.round(r.mx * 100), Math.round(r.my * 100), r.aim, r.btn]); }
    const msg = { s: seq, d, ea: evApplied, ep: myEpoch };
    if (gEvOut.length) msg.r = gEvOut.slice(0, 6);
    send('i', msg);
  }
  N.guestHurt = function (dmg, src) {
    const me = G.players[G.me];
    gEvSeq++; gEvOut.push([gEvSeq, 'hurt', dmg, src || 0]);
    pendingHurts.push({ s: gEvSeq, dmg, armor: me.armor > 0 });
    if (me.armor > 0) me.armor--; else me.hp = Math.max(0, me.hp - dmg);
  };
  N.guestEvent = function (type, a, b) { gEvSeq++; gEvOut.push(b == null ? [gEvSeq, type, a] : [gEvSeq, type, a, b]); };
  N.queueClear = function (tick, x, y, r) { clearPending.push([tick, x, y, r]); };
  N.queueZone = function (a) { zonePending.push(a); };
  N.dropZone = function (kind, owner) { zonePending = zonePending.filter(z => !(z[1] === kind && z[7] === owner)); };
  N.onRoomChange = function () { for (const s of snaps) s.k = -1; emPending = []; clearPending = []; zonePending = []; const me = G.players[G.me]; for (const r of stRing) r.s = -1; me.smx = me.smy = 0; };
  N.onInv = function (prevSlot) { };

  // ---------- disconnect flows ----------
  function partnerGone(why) {
    if (N.inRun && G.state === 'results') { // the run is over: no waiting screen, the next dive is solo unless they come back
      if (!N.partner) return;
      const i = N.lobby.players.findIndex(p => p.id === N.partner.id); if (i > 0) N.lobby.players.splice(i, 1);
      if (G.players[1]) G.players[1].connected = false;
      N.partner = null; BW.ui && BW.ui.partnerLeftResults && BW.ui.partnerLeftResults(true);
      return;
    }
    if (!N.inRun || !G.players[1] || !G.players[1].connected || G.state !== 'play') { if (!N.inRun) return; }
    if (waitKind) return;
    if (G.players[1]) { G.players[1].connected = false; G.players[1].firing = false; }
    waitKind = 'partner'; waitT = why === 'away' ? 90 : 45; G.waitNet = true;
    BW.ui && BW.ui.showWait('partner', waitT, why);
  }
  function hostGone(why) {
    if (N.inRun && G.state === 'results') { N.leave(); BW.ui && BW.ui.partnerLeftResults && BW.ui.partnerLeftResults(false); return; }
    if (!N.inRun || G.state === 'results') {
      if (!N.inRun) {
        const gone = () => { if (N.role === 'guest' && !N.inRun) { N.onError && N.onError('The host left the room.'); N.leave(); } };
        // a presence drop in the lobby may be a refresh: give the host a few seconds to come back
        if (why === 'presence') { clearTimeout(N.lobbyGoneT); N.lobbyGoneT = setTimeout(() => { if (!(N.room && N.room.present[N.hostId])) gone(); }, 8000); }
        else gone();
      }
      return;
    }
    if (waitKind) return;
    waitKind = 'host'; waitT = why === 'away' ? 90 : 30; G.waitNet = true;
    BW.ui && BW.ui.showWait('host', waitT, why);
  }
  document.addEventListener('visibilitychange', () => {
    if (!N.room || !N.inRun || !G || G.state !== 'play') return;
    if (!document.hidden) lastFrom = performance.now(); // grace: our own timers were asleep, not the partner
    send('away', { on: document.hidden ? 1 : 0 });
  });
  N.keepWaiting = function () { waitT = Math.max(waitT + 30, waitKind === 'host' ? 30 : 45); };
  N.continueSolo = function () {
    if (waitKind === 'partner') {
      const p1 = G.players[1]; p1.connected = false; p1.downed = false;
      waitKind = null; G.waitNet = false; BW.ui && BW.ui.hideWait();
      E.toast('Continuing solo. Your partner can rejoin with the link.', 0, 3);
    } else if (waitKind === 'host') promoteGuest();
  };
  N.endRunNow = function () {
    waitKind = null; G.waitNet = false; BW.ui && BW.ui.hideWait();
    if (N.role === 'guest') { const s = E.runSummary(); E.finishRun(s); N.leave(); }
    else E.endRun(false);
  };
  // the guest takes over the run from its mirrored state
  function promoteGuest() {
    waitKind = null; G.waitNet = false; BW.ui && BW.ui.hideWait();
    const me = G.players[G.me], host = G.players[G.me ^ 1];
    G.role = 'solo'; N.role = 'solo';
    host.connected = false; host.remote = false; host.downed = false;
    me.remote = false; me.local = true; me.rx = null; me.ry = null; me.smx = me.smy = 0;
    // enemies: restore real hp from the snapshot fractions
    const fm = G.floor.def ? G.floor.def.hpMul : 1;
    let maxId = 1;
    for (const e of E.EN) {
      if (!e.alive) continue;
      const def = e.def; const mul = (def.isBoss ? 1 : fm) * (e.elite ? 3 : 1);
      e.maxHp = Math.round(def.hp * mul); e.hp = Math.max(1, e.maxHp * (e.hp / 255)); e.hpMul = mul;
      e.spawnT = 0; e.state = 0; e.tele = 0; e.t = 0; e.kx = e.ky = 0; e.retarget = 0; e.target = G.me; e.invT = 0; e.laser = false; e.st = 0; e.restT = 1.5; e.atkIdx = 0; e.ox = e.x; e.oy = e.y;
      for (let i = 0; i < e.atk.length; i++) e.atk[i] = def.attacks[i] ? def.attacks[i].every * 0.7 : 0;
      if (e.netId > maxId) maxId = e.netId;
      if (def.isBoss) G.bossRef = e;
    }
    G.nextNetId = maxId + 1;
    E.clearBullets(0, 0, 0); E.clearPool(E.EM);
    me.iframes = 2;
    G.hostRng = E.mulberry((G.run.seed ^ G.tick) >>> 0);
    const room = G.room;
    if (room.locked && !room.cleared) { room.waves = 1; room.wave = 0; room.queue = []; room.lockT = -1; room.bossSpawned = true; }
    for (const k in G.run.roomState) if (G.run.roomState[k]) G.run.roomState[k].stocked = true;
    G.run.startTick = G.run.startTick || G.tick;
    E.toast('You are the host now. Solo from here.', 1, 3);
    N.leave();
  }
  N.frame = function (dt) {
    // window stats
    const now = performance.now();
    while (N.stats.sentWin.length && now - N.stats.sentWin[0] > 1000) N.stats.sentWin.shift();
    while (N.stats.recvWin.length && now - N.stats.recvWin[0] > 1000) N.stats.recvWin.shift();
    // the run just ended on the host: the sim no longer ticks, so keep sending the unacked events (the 'end' summary) until the guest has them
    if (N.role === 'host' && N.room && N.inRun && G.state === 'results' && G.players[1] && G.players[1].connected && evOut.some(e => e[0] > guestAck) && now - lastFlush > 250 && flushN < 60) { lastFlush = now; flushN++; hostSnapT = 99; N.hostTick(); }
    if (G && G.state !== 'results') flushN = 0;
    if (!N.room || !N.inRun || !G.run || G.state === 'results') return;
    if (N.role === 'guest' && estInit && G.room) interp(hostEst - delay + G.alpha, false);
    if (N.role === 'guest' && G.players[G.me]) { const me = G.players[G.me]; me.rx = me.x + me.smx; me.ry = me.y + me.smy; }
    const silent = now - lastFrom;
    if (N.role === 'host' && N.partner && G.players[1] && G.players[1].connected && silent > 3000) partnerGone('silent');
    if (N.role === 'guest' && silent > 3000) hostGone('silent');
    // the host still answers but sends no snapshots: it lost us, so say hello again to be taken back in
    if (N.role === 'guest' && !waitKind && !hostAway && G.state === 'play' && lastSnapAt && now - lastSnapAt > 4000 && now - lastResync > 3000) { lastResync = now; send('hello', { name: N.name, char: N.myChar, pv: PV }); }
    if (waitKind) {
      // partner came back?
      if (waitKind === 'host' && silent < 500 && (!hostAway || lastSnapAt > awayAt)) { hostAway = false; waitKind = null; G.waitNet = false; BW.ui && BW.ui.hideWait(); }
      waitT -= dt; BW.ui && BW.ui.updateWait(Math.max(0, Math.ceil(waitT)));
      if (waitT <= 0) N.continueSolo();
    }
    if (N.role === 'host' && now - lastPingT > 2000) { lastPingT = now; }
  };
  N.badge = function (ctx, text) {
    if (N.role === 'solo' || !N.inRun) return;
    const silent = performance.now() - lastFrom;
    const col = silent > 1500 ? '#ff4d5e' : N.rtt > 200 ? '#ffd34d' : '#7dff9a';
    const label = N.role === 'guest' ? (N.rtt ? N.rtt + ' ms' : '...') : (N.partner && G.players[1] && G.players[1].connected ? 'hosting' : 'solo host');
    ctx.fillStyle = col; ctx.fillRect(480 - 52, 55, 3, 3);
    text(label, 480 - 46, 57, 5.5, '#c9d2e3');
  };
  N.info = function () {
    const st = N.stats;
    return {
      role: N.role, code: N.code, connected: N.connected, rtt: N.rtt, partner: N.partner ? { id: N.partner.id, name: N.partner.name, char: N.partner.char } : null,
      lastSnapBytes: N.lastSnapBytes, avgSnapBytes: st.snapN ? Math.round(st.snapBytes / st.snapN) : 0, maxSnapBytes: st.maxSnap, snaps: st.snapN,
      sentPerSec: st.sentWin.length, recvPerSec: st.recvWin.length, avgInputBytes: st.inN ? Math.round(st.inBytes / st.inN) : 0,
      seq, lastAck, evSeq, evApplied, guestQueue: guestQ.length, delay: +delay.toFixed(1), corrections: N.corrections || 0, predErr: N.predErr || 0, waiting: waitKind, inRun: N.inRun,
      lobby: N.lobby.players.map(p => ({ id: p.id, name: p.name, char: p.char, ready: p.ready })),
    };
  };
})();
