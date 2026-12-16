// Keyboard (two players), gamepads (up to 4) and touch controls.
const down = new Set();
const pressed = new Set(); // keys pressed since the last frame, so a tap shorter than a frame is never lost
const SCHEMES = {
  kb1: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], jump: ['Space', 'KeyF'], punch: ['KeyG'], grab: ['KeyH'] },
  kb2: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['ControlRight', 'KeyL'], punch: ['KeyK'], grab: ['KeyJ'] },
};
SCHEMES.kbAll = {};
for (const k of Object.keys(SCHEMES.kb1)) SCHEMES.kbAll[k] = [...SCHEMES.kb1[k], ...SCHEMES.kb2[k]];
const GAME_KEYS = new Set(Object.values(SCHEMES.kbAll).flat());
let mouse = { l: false, r: false };
export const touch = { mx: 0, mz: 0, jump: false, punch: false, grab: false, on: false };
export const keyListeners = [];

export function initInput(canvas) {
  addEventListener('keydown', e => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!e.repeat) { keyListeners.forEach(f => f(e)); pressed.add(e.code); }
    down.add(e.code);
  });
  addEventListener('keyup', e => down.delete(e.code));
  addEventListener('blur', () => { down.clear(); mouse.l = mouse.r = false; });
  // optional mouse extras (never required): the canvas can be swapped when graphics settings change
  addEventListener('mousedown', e => { if (!e.target || e.target.tagName !== 'CANVAS') return; if (e.button === 0) mouse.l = true; if (e.button === 2) mouse.r = true; });
  addEventListener('mouseup', e => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
  addEventListener('contextmenu', e => { if (e.target && e.target.tagName === 'CANVAS') e.preventDefault(); });
}
export function consumePresses() { pressed.clear(); }
const any = list => list.some(k => down.has(k) || pressed.has(k));

export function readKeys(scheme, useMouse) {
  const s = SCHEMES[scheme];
  let x = (any(s.right) ? 1 : 0) - (any(s.left) ? 1 : 0), y = (any(s.down) ? 1 : 0) - (any(s.up) ? 1 : 0);
  const l = Math.hypot(x, y) || 1;
  return { mx: x / l, mz: y / l, jump: any(s.jump), punch: any(s.punch) || (useMouse && mouse.l), grab: any(s.grab) || (useMouse && mouse.r) };
}
export function pads() {
  const out = [];
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of list) if (p && p.connected) out.push(p);
  return out;
}
export function readPad(index) {
  const p = (navigator.getGamepads ? navigator.getGamepads() : [])[index];
  if (!p || !p.connected) return { mx: 0, mz: 0, jump: false, punch: false, grab: false };
  const b = i => !!(p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.4));
  let x = p.axes[0] || 0, y = p.axes[1] || 0;
  if (b(14)) x = -1; if (b(15)) x = 1; if (b(12)) y = -1; if (b(13)) y = 1;
  const m = Math.hypot(x, y);
  if (m < 0.22) { x = 0; y = 0; } else if (m > 1) { x /= m; y /= m; }
  return { mx: x, mz: y, jump: b(0), punch: b(2) || b(3), grab: b(1) || b(4) || b(5) || b(6) || b(7) };
}
export function padPressedAny(index) {
  const p = (navigator.getGamepads ? navigator.getGamepads() : [])[index];
  return !!(p && p.buttons.some(x => x.pressed));
}
export function padStart(index) {
  const p = (navigator.getGamepads ? navigator.getGamepads() : [])[index];
  return !!(p && p.buttons[9] && p.buttons[9].pressed);
}

// on-screen controls for phones
export function initTouch(root) {
  const stick = root.querySelector('.stick'), knob = root.querySelector('.knob');
  let sid = null, cx = 0, cy = 0;
  const R = 50;
  stick.addEventListener('touchstart', e => { const t = e.changedTouches[0]; sid = t.identifier; const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; move(t); e.preventDefault(); }, { passive: false });
  const move = t => { let dx = t.clientX - cx, dy = t.clientY - cy; const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; } knob.style.transform = `translate(${dx}px,${dy}px)`; touch.mx = dx / R; touch.mz = dy / R; };
  root.addEventListener('touchmove', e => { for (const t of e.changedTouches) if (t.identifier === sid) move(t); e.preventDefault(); }, { passive: false });
  const end = e => { for (const t of e.changedTouches) if (t.identifier === sid) { sid = null; touch.mx = touch.mz = 0; knob.style.transform = ''; } };
  root.addEventListener('touchend', end); root.addEventListener('touchcancel', end);
  for (const btn of root.querySelectorAll('[data-btn]')) {
    const k = btn.dataset.btn;
    btn.addEventListener('touchstart', e => { touch[k] = true; btn.classList.add('on'); e.preventDefault(); }, { passive: false });
    const up = e => { touch[k] = false; btn.classList.remove('on'); };
    btn.addEventListener('touchend', up); btn.addEventListener('touchcancel', up);
  }
}
export function readTouch() { return { mx: touch.mx, mz: touch.mz, jump: touch.jump, punch: touch.punch, grab: touch.grab }; }
