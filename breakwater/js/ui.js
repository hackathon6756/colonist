// BREAKWATER UI: DOM menus (keyboard + touchpad), lobby, settings, remapping, pause, results, disconnect overlays, touch controls.
(function () {
  'use strict';
  const BW = window.BW, reg = BW.reg;
  let E, G, N;
  const $ = s => document.querySelector(s);
  const h = (tag, attrs, ...kids) => { const el = document.createElement(tag); if (attrs) for (const k in attrs) { if (k === 'class') el.className = attrs[k]; else if (k === 'html') el.innerHTML = attrs[k]; else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), attrs[k]); else el.setAttribute(k, attrs[k]); } for (const c of kids) if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); return el; };
  const sfx = n => BW.audio && BW.audio.sfx(n, 0.8);
  let cur = null, stack = [], capture = null, soloChar = null, soloBuddy = false;

  // ---------- screens ----------
  const screens = {};
  function screen(id, cls, build) { screens[id] = { id, cls, build, el: null }; }
  function show(id, keepStack) {
    const ui = $('#ui'); ui.innerHTML = '';
    if (!keepStack && cur && cur !== id) stack.push(cur);
    cur = id;
    if (id === 'wait' || id === 'results') armT = performance.now() + 900; // these pop up mid-action: ignore keys still held from play
    const s = screens[id]; const el = h('div', { class: 'screen ' + (s.cls || 'dim'), id: 'scr-' + id });
    s.build(el); ui.appendChild(el); s.el = el;
    $('#back').classList.toggle('hidden', id !== 'title');
    setTimeout(() => focusFirst(el), 0);
  }
  function back() { sfx('menu_back'); const prev = stack.pop(); if (prev) show(prev, true); }
  function hideAll() { $('#ui').innerHTML = ''; cur = null; stack = []; $('#back').classList.add('hidden'); }
  function focusables(root) { return Array.from((root || document).querySelectorAll('#ui button:not(:disabled), #ui input, #ui .card:not(.locked)')).filter(el => el.offsetParent !== null); }
  function focusFirst(el) { const f = el.querySelector('[data-autofocus]') || focusables(el)[0]; if (f) f.focus({ preventScroll: true }); }
  function moveFocus(d) {
    const list = focusables(); if (!list.length) return;
    let i = list.indexOf(document.activeElement);
    i = i < 0 ? 0 : (i + d + list.length) % list.length;
    list[i].focus(); sfx('menu_move');
  }

  // ---------- keyboard navigation for menus ----------
  let armT = 0;
  const guard = e => {
    if (performance.now() >= armT) return;
    if (e.type === 'click') { if (e.detail === 0) { e.preventDefault(); e.stopImmediatePropagation(); } return; } // keyboard-made clicks only
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); if (e.type === 'keydown') e.stopImmediatePropagation(); }
  };
  window.addEventListener('keydown', guard, true); window.addEventListener('keyup', guard, true); window.addEventListener('click', guard, true);
  window.addEventListener('keydown', e => {
    if (capture) return;
    const menuOpen = !!cur;
    if (!menuOpen) return;
    const a = document.activeElement, isInput = a && a.tagName === 'INPUT';
    const k = e.code;
    if (k === 'ArrowDown' || (k === 'KeyS' && !isInput)) { e.preventDefault(); moveFocus(1); }
    else if (k === 'ArrowUp' || (k === 'KeyW' && !isInput)) { e.preventDefault(); moveFocus(-1); }
    else if ((k === 'ArrowLeft' || k === 'ArrowRight' || ((k === 'KeyA' || k === 'KeyD') && !isInput)) && a && a.dataset && a.dataset.lr) {
      e.preventDefault(); const d = (k === 'ArrowLeft' || k === 'KeyA') ? -1 : 1; a.dispatchEvent(new CustomEvent('lr', { detail: d })); sfx('menu_move');
    } else if ((k === 'ArrowLeft' || k === 'ArrowRight') && !isInput) { e.preventDefault(); moveFocus(k === 'ArrowLeft' ? -1 : 1); }
    else if ((k === 'Enter' || k === 'Space') && a && (a.classList.contains('card'))) { e.preventDefault(); a.click(); }
    else if (k === 'Escape') {
      e.preventDefault(); e.stopImmediatePropagation();
      if (cur === 'pause') resume(); else if (cur === 'title' || cur === 'results' || cur === 'wait') { } else if (cur === 'lobby') leaveLobby(); else back();
    }
  }, true);
  // remap capture: engine asks us first
  function captureKey(e) {
    if (!capture) return false;
    e.preventDefault(); e.stopPropagation();
    if (e.code === 'Escape') { capture = null; show('controls', true); return true; }
    const { action, slot } = capture; capture = null;
    if (e.code === 'Backspace' || e.code === 'Delete') E.settings.keys[action][slot] = '';
    else {
      for (const a in E.settings.keys) for (let s = 0; s < 2; s++) if (E.settings.keys[a][s] === e.code && !(a === action && s === slot)) E.settings.keys[a][s] = '';
      E.settings.keys[action][slot] = e.code;
    }
    E.saveSettings(); sfx('menu_ok'); show('controls', true);
    setTimeout(() => { const b = document.querySelector('[data-act="' + action + '"][data-slot="' + slot + '"]'); if (b) b.focus(); }, 10);
    return true;
  }

  // ---------- sprite previews ----------
  function preview(sprite, idx, size) {
    const c = document.createElement('canvas'); c.width = 32; c.height = 32; const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    const s = BW.art.get(sprite, 'p' + (idx || 0), { a: E.COLORS[idx || 0], A: idx ? '#2a8fb0' : '#b8742a' });
    const f = s.frames[0], sc = Math.floor(28 / Math.max(f.width, f.height)) || 1;
    x.drawImage(f, (32 - f.width * sc) / 2, (32 - f.height * sc) / 2, f.width * sc, f.height * sc);
    if (size) { c.style.width = size + 'px'; c.style.height = size + 'px'; }
    return c;
  }
  function charUnlocked(c) { return !c.locked || E.save.unlocked.chars.indexOf(c.id) >= 0; }

  // ---------- title ----------
  screen('title', 'clear', el => {
    const best = E.save;
    const bestLine = best.runs ? 'Runs ' + best.runs + '  |  Wins ' + best.wins + '  |  Deepest floor ' + best.bestFloor + '  |  Kills ' + best.kills : (E.touch.used ? 'Left thumb moves. Right thumb aims and fires.' : 'Keyboard only. No mouse needed. WASD move, arrow keys shoot.');
    el.appendChild(h('div', { style: 'text-align:center; width:100%' },
      h('h1', { class: 'logo' }, 'BREAKWATER'),
      h('p', { class: 'flavor' }, 'You and a friend are salvage divers breaking into a flooded, half-alive sea fortress to shut down whatever is waking up at the bottom.'),
      h('div', { class: 'menu' },
        h('button', { class: 'btn main', id: 'bOnline', 'data-autofocus': '1', onclick: () => { sfx('menu_ok'); pendingMode = 'coop'; show('online'); } }, 'Online Co-op'),
        h('button', { class: 'btn cyan', id: 'bSolo', onclick: () => { sfx('menu_ok'); show('solo'); } }, 'Solo'),
        h('button', { class: 'btn', id: 'bDuel', onclick: () => { sfx('menu_ok'); pendingMode = 'duel'; show('online'); } }, 'Duel (Online)'),
        h('button', { class: 'btn', onclick: () => { sfx('menu_ok'); show('howto'); } }, 'How to Play'),
        h('button', { class: 'btn', onclick: () => { sfx('menu_ok'); show('settings'); } }, 'Settings')),
      h('div', { id: 'best' }, bestLine)));
    if (BW.audio) BW.audio.music('title');
  });

  // ---------- solo ----------
  function diverCards(sel, idx, onPick) {
    const wrap = h('div', { class: 'cards' });
    for (const c of reg.charList) {
      const un = charUnlocked(c);
      const card = h('div', { class: 'card' + (c.id === sel ? ' on' : '') + (un ? '' : ' locked'), tabindex: un ? '0' : '-1', 'data-char': c.id, 'data-lr': '1' },
        preview(c.sprite, idx, 64), h('div', null, h('b', null, c.name), h('small', { style: 'display:block;margin-top:4px' }, un ? (c.ability ? c.ability.name + ': ' + c.ability.desc : '') : 'Locked: ' + c.unlockHint), un && c.passive ? h('small', { class: 'pas', style: 'display:block;margin-top:3px;color:#7dff9a' }, 'Passive: ' + c.passive) : null));
      if (un) card.addEventListener('click', () => { onPick(c.id); sfx('menu_ok'); });
      card.addEventListener('lr', ev => { const list = reg.charList.filter(charUnlocked); const i = list.findIndex(q => q.id === c.id); const n = list[(i + ev.detail + list.length) % list.length]; const t = wrap.querySelector('[data-char="' + n.id + '"]'); if (t) t.focus(); });
      wrap.appendChild(card);
    }
    return wrap;
  }
  screen('solo', 'dim', el => {
    if (!soloChar) soloChar = E.save.lastChar && reg.characters[E.save.lastChar] ? E.save.lastChar : reg.charList[0].id;
    const p = h('div', { class: 'panel' }, h('h2', null, 'Solo dive'), h('div', { class: 'note' }, 'Pick your diver. Enter or click to choose.'));
    const cards = diverCards(soloChar, 0, id => { soloChar = id; show('solo', true); setTimeout(() => { const t = document.querySelector('[data-char="' + id + '"]'); t && t.focus(); }, 5); });
    p.appendChild(cards);
    const bud = h('button', { class: 'btn small', 'data-lr': '1', onclick: () => { soloBuddy = !soloBuddy; bud.textContent = 'AI buddy: ' + (soloBuddy ? 'On' : 'Off'); sfx('menu_ok'); } }, 'AI buddy: ' + (soloBuddy ? 'On' : 'Off'));
    bud.addEventListener('lr', () => bud.click());
    p.appendChild(h('div', { class: 'row', style: 'margin-top:14px' }, bud, h('span', { class: 'note' }, 'A bot partner that revives you and shoots things.')));
    p.appendChild(h('div', { class: 'row center foot', style: 'margin-top:18px' },
      h('button', { class: 'btn main', id: 'bDive', 'data-autofocus': '1', onclick: () => startSolo() }, 'Dive!'),
      h('button', { class: 'btn small', onclick: back }, 'Back')));
    el.appendChild(p);
  });
  function startSolo() {
    sfx('menu_ok'); hideAll(); dive();
    E.startRun({ role: 'solo', char: soloChar, buddy: soloBuddy });
    hint();
  }
  let hintShown = false;
  function hint() {
    if (E.touch.used || !E.save.tutDone) return; // first runs get the in-game tips instead
    if (!hintShown) { hintShown = true; E.toast('WASD move. Arrows aim and fire. ' + BW.render.actionKey('dash') + ' dash.', 0, 4); E.toast('Hold ' + BW.render.actionKey('fireLock') + ' to auto aim. ' + BW.render.actionKey('ability') + ' ability.', 0, 4); }
  }
  function dive() {
    const d = $('#dive'); d.classList.remove('hidden'); let n = 0; const seq = ['3', '2', '1', 'DIVE!'];
    d.textContent = seq[0]; sfx('menu_move');
    const t = setInterval(() => { n++; if (n >= seq.length) { clearInterval(t); d.classList.add('hidden'); return; } d.textContent = seq[n]; sfx(n === 3 ? 'menu_ok' : 'menu_move'); }, 280);
  }

  // ---------- online ----------
  let onlineErr = '', pendingCode = '', pendingMode = 'coop';
  screen('online', 'dim', el => {
    const name = h('input', { type: 'text', id: 'inName', maxlength: '14', placeholder: 'Your name', value: E.save.name || '' });
    const code = h('input', { type: 'text', id: 'inCode', maxlength: '60', placeholder: 'BW code or link', value: pendingCode, style: 'text-transform:uppercase; width:230px' });
    const err = h('div', { class: 'err', id: 'onlineErr' }, onlineErr);
    const status = h('div', { class: 'note', id: 'onlineStatus' }, '');
    const hostB = h('button', { class: 'btn main', id: 'bHost', 'data-autofocus': pendingCode ? null : '1', onclick: async () => {
      saveName(name.value); err.textContent = ''; status.textContent = 'Creating a room...'; hostB.disabled = true;
      try { await hostOnline({ name: E.save.name, mode: pendingMode }); } catch (e) { err.textContent = e.message || 'Could not create a room.'; status.textContent = ''; hostB.disabled = false; }
    } }, 'Host a room');
    const joinB = h('button', { class: 'btn cyan', id: 'bJoin', onclick: async () => {
      saveName(name.value); err.textContent = ''; status.textContent = 'Joining...'; joinB.disabled = true;
      try { await joinOnline(code.value, { name: E.save.name }); } catch (e) { err.textContent = e.message || 'Could not join.'; status.textContent = ''; joinB.disabled = false; }
    } }, 'Join');
    if (pendingCode) joinB.setAttribute('data-autofocus', '1');
    code.addEventListener('keydown', e => { if (e.code === 'Enter') { e.preventDefault(); joinB.click(); } });
    name.addEventListener('keydown', e => { if (e.code === 'Enter') { e.preventDefault(); (pendingCode ? joinB : hostB).click(); } });
    el.appendChild(h('div', { class: 'panel' },
      h('h2', null, pendingMode === 'duel' ? 'Duel (Online)' : 'Online Co-op'),
      h('div', { class: 'note' }, pendingMode === 'duel' ? 'One on one, two devices. Host a room and share the code or link. First to 3 rounds wins.' : 'Two divers, two devices. One of you hosts and shares the code or link. Works on school wifi and phones.'),
      h('h3', null, 'Your name'), name,
      ...(pendingCode ? [h('h3', null, 'Join a friend'), h('div', { class: 'row' }, code, joinB), err, status, h('h3', null, 'Or start your own room'), h('div', { class: 'row' }, hostB)]
        : [h('h3', null, 'Start a room'), h('div', { class: 'row' }, hostB), h('h3', null, 'Join a friend'), h('div', { class: 'row' }, code, joinB), err, status]),
      h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn small', onclick: back }, 'Back'))));
  });
  function saveName(v) { v = String(v || '').trim().slice(0, 14) || 'Diver'; E.save.name = v; E.writeSave(); }
  function rememberName(opts) {
    if (opts.name && !E.save.name) { E.save.name = String(opts.name).slice(0, 14); E.writeSave(); }
    if (opts.char && reg.characters[opts.char]) { myPick = opts.char; E.save.lastChar = opts.char; E.writeSave(); }
  }
  async function hostOnline(opts) {
    N = BW.net; wireNet();
    rememberName(opts);
    const code = await N.host({ name: opts.name || E.save.name || 'Diver', char: opts.char || E.save.lastChar || 'rook' });
    if (opts.mode === 'duel' && N.lobby) N.lobby.mode = 'duel';
    setUrlRoom(code);
    if (!N.inRun) show('lobby');
    return code;
  }
  async function joinOnline(code, opts) {
    N = BW.net; wireNet();
    rememberName(opts);
    const c = await N.join(code, { name: opts.name || E.save.name || 'Diver', char: opts.char || E.save.lastChar || 'rook' });
    setUrlRoom(c);
    if (!N.inRun) show('lobby');
    return c;
  }
  function setUrlRoom(code) { try { const u = new URL(location.href); u.searchParams.set('room', code); history.replaceState(null, '', u.toString()); } catch (e) { } }
  function clearUrlRoom() { try { const u = new URL(location.href); u.searchParams.delete('room'); history.replaceState(null, '', u.toString()); } catch (e) { } }
  let wired = false;
  function wireNet() {
    if (wired) return; wired = true;
    N.onLobby = () => { if (cur === 'lobby') refreshLobby(); };
    N.onStart = info => { hideAll(); if (!info.resumed) dive(); hint(); if (info.resumed) E.toast('Run restored. Waiting for your partner to rejoin.', 0, 4); };
    N.onError = msg => { onlineErr = msg; flash(msg); if (G.state !== 'play') { clearUrlRoom(); show('online', true); } };
    N.onStatus = s => { if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') flash('Connection trouble. Retrying...'); };
  }
  function linkFor(code) { const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('room', code); return u.toString(); }

  // ---------- lobby ----------
  let myPick = null, myReady = false;
  screen('lobby', 'dim', el => {
    const isHost = N.role === 'host';
    if (!myPick) myPick = E.save.lastChar || 'rook';
    const link = linkFor(N.code);
    const p = h('div', { class: 'panel' },
      h('h2', null, isHost ? 'Your room' : 'Joined room'),
      h('div', { class: 'code', id: 'lobbyCode' }, N.code),
      h('div', { class: 'link', id: 'lobbyLink' }, link),
      h('div', { class: 'row center', style: 'margin-top:8px' }, h('button', { class: 'btn small', id: 'bCopy', onclick: () => copy(link) }, 'Copy link'), h('span', { class: 'note' }, 'Send it to your partner. Or they type the code.')),
      h('div', { class: 'pcards', id: 'pcards' }),
      h('h3', null, 'Your diver'),
      diverCards(myPick, isHost ? 0 : 1, id => { myPick = id; E.save.lastChar = id; E.writeSave(); N.setPick(id, myReady); show('lobby', true); }),
      h('div', { class: 'row center foot', style: 'margin-top:16px', id: 'lobbyBtns' }));
    el.appendChild(p);
    refreshLobby(el); // el is not in the document yet: look inside it
  });
  function refreshLobby(root) {
    const R = root || document;
    const pc = R.querySelector('#pcards'); if (!pc) return;
    pc.innerHTML = '';
    const pl = N.lobby.players;
    for (let i = 0; i < 2; i++) {
      const q = pl[i];
      const ch = q && reg.characters[q.char] || reg.charList[0];
      pc.appendChild(h('div', { class: 'pcard p' + (i + 1) }, q ? preview(ch.sprite, i, 56) : h('div', { style: 'width:56px;height:56px;border:2px dashed #34486c;border-radius:10px' }),
        h('div', null, h('div', { class: 'nm', style: 'color:' + E.COLORS[i] }, q ? q.name + (q.id === N.myId ? ' (you)' : '') : 'Waiting for partner...'),
          h('div', { class: 'st' }, q ? ch.name + (i === 0 ? '  |  host' : q.ready ? '  |  READY' : '  |  picking') : 'Share the code above'))));
    }
    const btns = R.querySelector('#lobbyBtns'); if (!btns) return;
    const had = document.activeElement && document.activeElement.id;
    btns.innerHTML = '';
    const duel = N.lobby.mode === 'duel';
    if (N.role === 'host') {
      const mb = h('button', { class: 'btn small', id: 'bMode', 'data-lr': '1' }, 'Mode: ' + (duel ? 'Duel (1v1)' : 'Co-op dive'));
      const flipMode = () => { N.lobby.mode = duel ? 'coop' : 'duel'; N.setPick(N.lobby.players[0].char, true); sfx('menu_ok'); refreshLobby(); const t = $('#bMode'); if (t) t.focus(); };
      mb.addEventListener('click', flipMode); mb.addEventListener('lr', flipMode);
      btns.appendChild(mb);
      const g = pl[1];
      const st = h('button', { class: 'btn main', id: 'bStart', onclick: () => { sfx('menu_ok'); N.startGame(); } }, g ? (g.ready ? (duel ? 'Start duel' : 'Start dive') : 'Waiting for ready...') : 'Waiting for partner...');
      st.disabled = !!g && !g.ready || !g;
      btns.appendChild(st);
      if (!duel) btns.appendChild(h('button', { class: 'btn small', id: 'bStartSolo', onclick: () => { sfx('menu_ok'); N.lobby.players.length = 1; N.startGame(); } }, 'Start without partner'));
    } else {
      btns.appendChild(h('button', { class: 'btn main', id: 'bReady', onclick: () => { myReady = !myReady; N.setPick(myPick, myReady); sfx('menu_ok'); refreshLobby(); } }, myReady ? 'Ready! (Enter to undo)' : 'Ready up'));
      btns.appendChild(h('span', { class: 'note' }, N.gotLobby ? (duel ? 'Duel! The host starts. First to 3 rounds.' : 'The host starts the dive.') : 'Connecting to host...'));
    }
    btns.appendChild(h('button', { class: 'btn small', id: 'bLeave', onclick: leaveLobby }, 'Leave'));
    if (had) { const t = document.getElementById(had); if (t) t.focus(); }
  }
  async function leaveLobby() { sfx('menu_back'); myReady = false; await N.leave(); clearUrlRoom(); stack = []; show('title', true); }
  function copy(text) {
    const done = () => flash('Link copied');
    try { navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text)); } catch (e) { fallbackCopy(text); }
  }
  function fallbackCopy(text) { const t = h('textarea', null); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); flash('Link copied'); } catch (e) { flash('Copy failed. Select the link text.'); } t.remove(); }
  let flashT = null;
  function flash(msg) { const t = $('#toast'); t.textContent = msg; t.style.opacity = 1; clearTimeout(flashT); flashT = setTimeout(() => t.style.opacity = 0, 2200); }

  // ---------- settings ----------
  function slider(label, key) {
    const bar = h('i', { style: 'width:' + Math.round(E.settings[key] * 100) + '%' });
    const val = h('span', { style: 'width:40px;text-align:right' }, Math.round(E.settings[key] * 100) + '%');
    const b = h('button', { class: 'btn small', 'data-lr': '1', 'aria-label': label }, '-');
    const plus = h('button', { class: 'btn small', 'data-lr': '1', 'aria-label': label + ' up' }, '+');
    const set = d => { E.settings[key] = Math.max(0, Math.min(1, Math.round((E.settings[key] + d) * 10) / 10)); bar.style.width = Math.round(E.settings[key] * 100) + '%'; val.textContent = Math.round(E.settings[key] * 100) + '%'; E.saveSettings(); sfx('menu_move'); };
    b.addEventListener('click', () => set(-0.1)); plus.addEventListener('click', () => set(0.1));
    b.addEventListener('lr', e => set(e.detail * 0.1)); plus.addEventListener('lr', e => set(e.detail * 0.1));
    return [h('label', null, label), h('div', { class: 'slider' }, b, h('div', { class: 'bar' }, bar), plus, val)];
  }
  function toggle(label, key, onText, offText) {
    const b = h('button', { class: 'btn small', 'data-lr': '1' }, E.settings[key] ? (onText || 'On') : (offText || 'Off'));
    const flip = () => { E.settings[key] = !E.settings[key]; b.textContent = E.settings[key] ? (onText || 'On') : (offText || 'Off'); E.saveSettings(); sfx('menu_ok'); updMute(); };
    b.addEventListener('click', flip); b.addEventListener('lr', flip);
    return [h('label', null, label), b];
  }
  function seg(label, key, opts) {
    const wrap = h('div', { class: 'seg' });
    const render = () => { wrap.innerHTML = ''; for (const [v, t] of opts) { const b = h('button', { class: 'btn' + (E.settings[key] === v ? ' on' : ''), 'data-lr': '1' }, t); b.addEventListener('click', () => { E.settings[key] = v; E.saveSettings(); sfx('menu_ok'); render(); wrap.querySelector('.on').focus(); }); b.addEventListener('lr', ev => { const i = opts.findIndex(o => o[0] === E.settings[key]); const n = opts[(i + ev.detail + opts.length) % opts.length]; E.settings[key] = n[0]; E.saveSettings(); render(); wrap.querySelector('.on').focus(); }); wrap.appendChild(b); } };
    render(); return [h('label', null, label), wrap];
  }
  let resetArm = 0;
  screen('settings', 'dim', el => {
    const grid = h('div', { class: 'set' });
    const add = arr => arr.forEach(x => grid.appendChild(x));
    add(slider('Master volume', 'master')); add(slider('Music', 'music')); add(slider('Sound effects', 'sfx'));
    add(toggle('Sound', 'mute', 'Muted', 'On'));
    add(toggle('Screen shake', 'shake'));
    add(toggle('Damage numbers', 'dmgNums'));
    add(seg('Aim assist', 'aimAssist', [['off', 'Off'], ['low', 'Low'], ['normal', 'Normal'], ['high', 'High']]));
    add(seg('Graphics', 'quality', [['auto', 'Auto'], ['high', 'Sharp'], ['low', 'Fast']]));
    add(toggle('Show FPS', 'showFps'));
    const rs = h('button', { class: 'btn small', onclick: () => { resetArm++; if (resetArm === 1) rs.textContent = 'Sure? Press again'; else if (resetArm === 2) rs.textContent = 'Really? Last chance'; else { localStorage.removeItem('breakwater.save.v1'); Object.assign(E.save, { runs: 0, wins: 0, bestFloor: 0, kills: 0, revives: 0, deaths: 0, bossKills: {}, unlocked: { chars: [], weapons: [], items: [] } }); E.writeSave(); rs.textContent = 'Save reset'; resetArm = 0; } } }, 'Reset save');
    grid.appendChild(h('label', null, 'Progress')); grid.appendChild(rs);
    el.appendChild(h('div', { class: 'panel' }, h('h2', null, 'Settings'), grid,
      h('div', { class: 'row', style: 'margin-top:16px' }, h('button', { class: 'btn', onclick: () => { sfx('menu_ok'); show('controls'); } }, 'Controls'), h('button', { class: 'btn small', onclick: back }, 'Back'))));
  });
  screen('controls', 'dim', el => {
    const grid = h('div', { class: 'keys' });
    for (const a in E.DEFAULT_KEYS) {
      grid.appendChild(h('label', null, E.ACTION_LABELS[a] || a));
      for (let s = 0; s < 2; s++) {
        const code = E.settings.keys[a][s];
        const b = h('button', { class: 'btn small', 'data-act': a, 'data-slot': String(s) }, code ? BW.render.keyLabel(code) : '-');
        b.addEventListener('click', () => { capture = { action: a, slot: s }; b.textContent = 'Press a key'; b.classList.add('wait'); });
        grid.appendChild(b);
      }
    }
    el.appendChild(h('div', { class: 'panel' }, h('h2', null, 'Controls'), h('div', { class: 'note', style: 'margin-bottom:10px' }, 'Pick a slot, then press a key. Backspace clears, Esc cancels. Every action has two slots.'), grid,
      h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'btn small', onclick: () => { for (const a in E.DEFAULT_KEYS) E.settings.keys[a] = E.DEFAULT_KEYS[a].slice(); E.saveSettings(); sfx('menu_ok'); show('controls', true); } }, 'Reset to defaults'), h('button', { class: 'btn small', onclick: back }, 'Back'))));
  });
  screen('howto', 'dim', el => {
    const k = a => h('span', { class: 'kbd' }, BW.render.actionKey(a));
    const rows = [
      [h('span', null, h('span', { class: 'kbd' }, 'W A S D')), 'Move'],
      [h('span', null, h('span', { class: 'kbd' }, 'Arrow keys')), 'Aim and fire in that direction (8 ways). Aim assist bends shots toward enemies.'],
      [h('span', null, k('fireLock')), 'Hold to fire at your target automatically. ' + BW.render.actionKey('cycleLock') + ' picks the next target.'],
      [h('span', null, k('dash')), 'Dash. You are invincible for a moment. Dash through bullets.'],
      [h('span', null, k('interact')), 'Pick up, open, buy'],
      [h('span', null, k('ability')), 'Diver ability'],
      [h('span', null, k('swap')), 'Swap weapon'],
      [h('span', null, k('bomb')), 'Pressure Bomb: clears nearby bullets'],
      [h('span', null, k('ping'), ' ', h('span', { class: 'kbd' }, '1-4')), 'Ping and quick chat'],
      [h('span', null, k('pause')), 'Pause'],
    ];
    const g = h('div', { class: 'howto' }); for (const r of rows) { g.appendChild(r[0]); g.appendChild(h('div', null, r[1])); }
    el.appendChild(h('div', { class: 'panel' }, h('h2', null, 'How to play'), g,
      h('h3', null, 'The dive'), h('div', { class: 'note' }, 'Clear rooms of the fortress floor by floor. Doors lock until the room is clear. Grab scrap, guns and relics, then beat the boss. In co-op, stand next to a downed partner to revive them. The run only ends when both divers are down.'),
      h('h3', null, 'Phones'), h('div', { class: 'note' }, 'Left thumb moves, right thumb aims and fires. Buttons for dash and skill sit on the right.'),
      h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'btn small', 'data-autofocus': '1', onclick: back }, 'Back'))));
  });

  // ---------- pause ----------
  screen('pause', 'dim', el => {
    const online = G.role !== 'solo';
    const quit = h('button', { class: 'btn small', onclick: () => { if (quit.dataset.arm) { quitRun(); } else { quit.dataset.arm = '1'; quit.textContent = 'Quit run? Press again'; } } }, 'Quit run');
    const me = G.players[G.me], t = G.run ? Math.round(G.run.time) : 0;
    const info = G.run && G.floor ? h('div', { class: 'note', style: 'margin:-6px 0 12px' }, 'Floor ' + G.floor.n + (G.floor.def ? ': ' + G.floor.def.name : '') + '  |  ' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0') + '  |  ' + (G.run.kills || 0) + ' kills') : null;
    const kit = h('div', { class: 'kit' });
    if (me) {
      for (const w of me.weapons) { const d = w.def; kit.appendChild(h('div', { class: 'kit-row' }, preview(d.sprite, 0, 28), h('div', null, h('b', { style: 'color:' + (BW.render.RAR_COL[d.rarity] || '#fff') }, d.name), h('small', null, d.desc || '')))); }
      for (const id of me.relics) { const it = reg.items[id]; if (!it) continue; kit.appendChild(h('div', { class: 'kit-row' }, preview('i_' + id, 0, 28), h('div', null, h('b', { style: 'color:' + (BW.render.RAR_COL[it.rarity] || '#fff') }, it.name), h('small', null, it.desc || '')))); }
    }
    el.appendChild(h('div', { class: 'panel', style: 'max-width:520px; text-align:center' }, h('h2', null, online ? 'Menu (the dive keeps going)' : 'Paused'), info,
      h('div', { class: 'menu' },
        h('button', { class: 'btn main', 'data-autofocus': '1', onclick: resume }, 'Resume'),
        h('button', { class: 'btn', onclick: () => { sfx('menu_ok'); show('settings'); } }, 'Settings'),
        h('button', { class: 'btn', onclick: () => { sfx('menu_ok'); show('controls'); } }, 'Controls'), quit),
      kit.childNodes.length ? h('h3', { style: 'text-align:left' }, 'Your kit') : null, kit.childNodes.length ? kit : null,
      online && N ? h('div', { class: 'note', style: 'margin-top:12px' }, 'Room ' + N.code) : null));
  });
  function openPause() {
    if (G.state !== 'play' || cur) return;
    sfx('menu_back');
    if (G.role === 'solo') G.state = 'pause'; else G.inputBlocked = true;
    show('pause');
  }
  function resume() { sfx('menu_ok'); hideAll(); if (G.state === 'pause') G.state = 'play'; G.inputBlocked = false; E.clearEdges(); }
  async function quitRun() {
    hideAll(); G.inputBlocked = false;
    if (N && N.role !== 'solo') { await N.leave(); clearUrlRoom(); }
    E.clearCheckpoint(); G.state = 'title'; G.room = null; G.run = null; show('title');
  }

  // ---------- results ----------
  function showResults(s) {
    G.inputBlocked = false;
    screen('results', 'dim', el => {
      if (s.duel) { showDuelResults(el, s); return; }
      const won = s.won;
      const t = s.time || 0, mm = Math.floor(t / 60), ss = String(t % 60).padStart(2, '0');
      const rec = s.rec || {};
      const tile = (lab, val, note) => h('div', { class: 'tile' }, h('b', null, val), h('span', null, lab), note ? h('i', null, note) : null);
      const tiles = h('div', { class: 'tiles' },
        tile('Floor', s.floor + ' / 3', rec.floor ? 'New best!' : null), tile('Time', mm + ':' + ss, rec.fastest ? 'Fastest win!' : null),
        tile('Kills', String(s.kills)), tile('Rooms', String(s.rooms || 0)));
      const grid = h('div', { class: 'res-grid' + (s.players.length < 2 ? ' one' : '') });
      for (const p of s.players) {
        const box = h('div', { class: 'res-p' }, h('div', { style: 'font-weight:900;font-size:18px;color:' + E.COLORS[p.idx] }, (p.bot ? 'BOT ' : '') + p.name),
          ...[['Kills', p.kills], ['Damage dealt', p.dmg], ['Hits taken', p.hitsTaken], ['Revives', p.revives], ['Favorite gun', p.fav]].map(([a, b]) => h('div', { class: 'stat' }, h('span', null, a), h('b', null, String(b)))),
          p.award ? h('div', { class: 'award' }, p.award.title, h('small', null, p.award.desc)) : null);
        grid.appendChild(box);
      }
      const unl = (s.unlocks || []).map(u => h('div', { class: 'unlock' }, 'Unlocked: ' + (u.type === 'char' ? (reg.characters[u.target] ? reg.characters[u.target].name : u.target) : u.type === 'item' ? (reg.items[u.target] ? reg.items[u.target].name : u.target) : (reg.weapons[u.target] ? reg.weapons[u.target].name : u.target)) + '!' + (u.hint ? '  (' + u.hint + ')' : '')));
      const online = N && N.role === 'host';
      const retry = h('button', { class: 'btn main', id: 'bRetry', 'data-autofocus': '1', onclick: () => {
        sfx('menu_ok');
        if (N && N.role === 'host' && N.room) { hideAll(); N.startGame(); }
        else if (N && N.role === 'guest') { flash('Waiting for the host to start again'); }
        else { hideAll(); dive(); E.startRun({ role: 'solo', char: soloChar || E.save.lastChar, buddy: soloBuddy }); }
      } }, N && N.role === 'guest' ? 'Waiting for host' : 'Dive again');
      el.appendChild(h('div', { class: 'panel' },
        h('div', { class: 'res-head', style: 'color:' + (won ? '#7dff9a' : '#ff8a9a') }, won ? 'THE FORTRESS GOES QUIET' : 'RUN OVER'),
        h('div', { class: 'res-sub' }, won ? (rec.firstWin ? 'For now. First clear! Tell your friends. Or don\'t, be mysterious.' : 'For now. Whatever was down there is having a very bad day.') : deathLine(s)),
        tiles, grid, ...unl,
        h('div', { class: 'note', style: 'text-align:center;margin-top:12px' }, tip()),
        h('div', { class: 'row center foot', style: 'margin-top:14px' }, retry, h('button', { class: 'btn small', onclick: () => quitRun() }, 'Title'))));
      void online;
    });
    stack = []; cur = null; show('results', true);
  }
  // the other diver left while the results were up: the main button now starts a solo dive
  function partnerLeftResults(amHost) {
    flash(amHost ? 'Your partner left. They can rejoin your next dive with the link.' : 'The host left the room.');
    if (!amHost) clearUrlRoom();
    const b = $('#bRetry'); if (!b || cur !== 'results') return;
    if (G.duel || !amHost) { // a duel needs two; a guest without a host goes solo
      const nb = b.cloneNode(true); nb.textContent = G.duel ? 'Back to title' : 'Dive again (solo)';
      nb.addEventListener('click', () => { if (G.duel) quitRun(); else { sfx('menu_ok'); hideAll(); dive(); E.startRun({ role: 'solo', char: E.save.lastChar || soloChar, buddy: false }); } });
      b.replaceWith(nb); nb.focus();
    }
  }
  function showDuelResults(el, s) {
    const w = s.players.find(p => p.idx === s.winner) || s.players[0];
    const me = G.me, iWon = s.winner === me;
    const retry = h('button', { class: 'btn main', id: 'bRetry', 'data-autofocus': '1', onclick: () => { sfx('menu_ok'); if (N && N.role === 'host' && N.room) { hideAll(); N.startGame(); } else flash('Waiting for the host to start a rematch'); } }, N && N.role === 'host' ? 'Rematch' : 'Waiting for host');
    el.appendChild(h('div', { class: 'panel', style: 'text-align:center' },
      h('div', { class: 'res-head', style: 'color:' + E.COLORS[w.idx] }, (w ? w.name.toUpperCase() : 'SOMEONE') + ' WINS THE DUEL'),
      h('div', { class: 'res-sub' }, (iWon ? 'Bragging rights acquired. ' : 'Rematch? Rematch. ') + s.score[0] + '  -  ' + s.score[1]),
      h('div', { class: 'row center', style: 'margin-top:14px' }, retry, h('button', { class: 'btn small', onclick: () => quitRun() }, 'Title'))));
  }
  function deathLine(s) {
    const lines = s.floor >= 3 ? ['So close you could hear it breathing.', 'The bottom floor sends its regards.'] : s.floor === 2 ? ['The Undercroft keeps the good stuff. And you, apparently.', 'Halfway down. Respectable. Barely.'] : ['The docks claim another tourist.', 'Floor 1 is a warm-up. It is fine. Totally fine.', 'Even pros die on floor 1. Just less.'];
    return lines[(s.kills + s.time) % lines.length];
  }
  function tip() { const t = reg.meta && reg.meta.tips; return t && t.length ? 'Tip: ' + t[(Math.random() * t.length) | 0] : ''; }

  // ---------- disconnect overlay ----------
  function showWait(kind, secs, why) {
    screen('wait', 'dim', el => {
      const host = kind === 'host', away = why === 'away';
      el.appendChild(h('div', { class: 'panel' }, h('h2', null, (host ? 'Host ' : 'Partner ') + (away ? 'switched away' : why === 'bye' ? 'left the dive' : 'lost connection')),
        h('div', { class: 'note' }, away ? 'Their game is in a background tab or app. The dive is paused until they come back.' : why === 'bye' ? 'They can come back with the same link. Or carry on without them.' : 'Waiting for them to come back...'), h('div', { class: 'count', id: 'waitCount' }, String(secs)),
        h('div', { class: 'menu' },
          h('button', { class: 'btn', 'data-autofocus': '1', onclick: () => { N.keepWaiting(); sfx('menu_ok'); } }, 'Keep waiting'),
          h('button', { class: 'btn main', id: 'bContSolo', onclick: () => { sfx('menu_ok'); N.continueSolo(); } }, host ? 'Continue solo from here' : 'Continue solo'),
          h('button', { class: 'btn small', onclick: () => { sfx('menu_ok'); N.endRunNow(); } }, 'End run'))));
    });
    stack = []; cur = null; show('wait', true);
  }
  function hideWait() { if (cur === 'wait') hideAll(); }
  function updateWait(n) { const c = $('#waitCount'); if (c && c.textContent !== String(n)) c.textContent = String(n); }

  // ---------- touch controls ----------
  function setupTouch() {
    const T = E.touch, layer = $('#touch');
    const stick = (zone, el, target, isAim) => {
      let id = null, ox = 0, oy = 0;
      zone.addEventListener('touchstart', e => { e.preventDefault(); enableTouch(); const t = e.changedTouches[0]; id = t.identifier; ox = t.clientX; oy = t.clientY; el.style.left = ox + 'px'; el.style.top = oy + 'px'; el.style.display = 'block'; target.on = true; target.x = 0; target.y = 0; el.firstChild.style.transform = ''; }, { passive: false });
      zone.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === id) { let dx = t.clientX - ox, dy = t.clientY - oy; const l = Math.hypot(dx, dy), R = 50; if (l > R) { dx = dx / l * R; dy = dy / l * R; } target.x = dx / R; target.y = dy / R; el.firstChild.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; } }, { passive: false });
      const end = e => { for (const t of e.changedTouches) if (t.identifier === id) { id = null; target.on = false; target.x = target.y = 0; el.style.display = 'none'; } };
      zone.addEventListener('touchend', end); zone.addEventListener('touchcancel', end);
    };
    stick($('#tzL'), $('#stL'), T.move, false);
    stick($('#tzR'), $('#stR'), T.aim, true);
    const btn = (id, edge, fn) => $(id).addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); enableTouch(); if (edge) T.edges[edge] = true; if (fn) fn(); $(id).style.transform = 'scale(.9)'; setTimeout(() => $(id).style.transform = '', 120); }, { passive: false });
    btn('#tbDash', 'dash'); btn('#tbAbil', 'ability'); btn('#tbSwap', 'swap'); btn('#tbBomb', 'bomb'); btn('#tbUse', 'interact'); btn('#tbPing', 'ping'); btn('#tbChat', 'chat1');
    btn('#tbPause', null, () => openPause());
    window.addEventListener('touchstart', () => enableTouch(), { passive: true });
    try { if (matchMedia('(hover: none) and (pointer: coarse)').matches) T.used = true; } catch (e) { }
    function enableTouch() { if (!T.used) { T.used = true; if (E.settings.aimAssist === 'normal') { /* touch forces high assist in input */ } } }
    void layer;
  }
  function updateTouchLayer() {
    const T = E.touch, layer = $('#touch'); const on = T.used && G.state === 'play' && !cur;
    layer.classList.toggle('on', on); layer.style.display = on ? 'block' : 'none';
    if (on) { const me = G.players[G.me]; const k = me && E.interactTarget(me); $('#tbUse').style.display = k ? 'flex' : 'none'; }
  }

  // ---------- frame + boot ----------
  function updMute() { const b = $('#muteBtn'); if (b) b.innerHTML = E.settings.mute ? '&#9835; Off' : '&#9835; On'; }
  let lastState = null;
  function frame() {
    updateTouchLayer();
    const hideMute = (G.state === 'play' || G.state === 'pause') && !cur; if (hideMute !== lastState) { lastState = hideMute; $('#muteBtn').classList.toggle('hidden', hideMute); $('#ver').classList.toggle('hidden', G.state === 'play' || G.state === 'pause'); }
  }
  function boot() {
    reg.finalize();
    E = BW.E; G = BW.G; N = BW.net;
    BW.render.init();
    BW.engineBoot();
    setupTouch();
    $('#muteBtn').addEventListener('click', () => { E.settings.mute = !E.settings.mute; E.saveSettings(); updMute(); $('#muteBtn').blur(); });
    updMute();
    // solo: switching tabs or windows pauses the dive (online keeps going; the partner is told via net.js)
    const autoPause = () => { if (G.role === 'solo' && G.state === 'play' && !cur && G.run) openPause(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
    window.addEventListener('blur', autoPause);
    // room link?
    const q = new URLSearchParams(location.search).get('room');
    show('title');
    if (q) {
      const code = N.cleanCode(q);
      if (code) {
        pendingCode = code;
        if (E.save.name) { show('online'); const st = $('#onlineStatus'); if (st) st.textContent = 'Joining ' + code + '...'; joinOnline(code, { name: E.save.name }).catch(e => { onlineErr = e.message; show('online', true); }); }
        else show('online');
      }
    }
  }
  BW.ui = { boot, show, hideAll, partnerLeftResults, openPause, resume, showResults, showWait, hideWait, updateWait, captureKey, hostOnline, joinOnline, frame, flash, get screen() { return cur; } };
  document.addEventListener('DOMContentLoaded', boot);
})();
