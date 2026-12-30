import { FINDS } from './places.js';
import { WORLD_W, WORLD_D } from '../world/format.js';
// Xbox style controllers through the browser's Gamepad API ("standard" layout, so PlayStation pads line up too).
export const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const stick = (x, y, dead = .15) => { const l = Math.hypot(x, y); if (l < dead) return [0, 0]; const k = Math.min(1, (l - dead) / (.97 - dead)) / l; return [x * k, y * k]; }; // round dead zone, then full range
const curve = (v) => v * (.45 + .55 * Math.abs(v));
const FOCUS = 'button:not(:disabled), select, input';

export class Pad {
  constructor(h) { // h: { sheet, close, menu, map, start, toast, lost, playing, on }
    this.h = h; this.i = -1; this.active = false; this.prev = []; this.held = new Set(); this.rep = 0; this.dir = ''; this.shake = 0; this.rumbleOn = true; this.invert = false; this.sheetWas = undefined;
    this.cross = document.querySelector('#map .cross'); this.fresh();
    addEventListener('gamepadconnected', () => { if (!this.active) h.toast('Controller connected', 'Press any button to use it'); });
    addEventListener('gamepaddisconnected', (e) => { if (e.gamepad.index !== this.i) return; const was = this.active; this.i = -1; this.fresh(); this.use(false); if (was) h.lost(); });
    const other = () => this.use(false); addEventListener('keydown', other); addEventListener('pointerdown', other); let mv = 0; addEventListener('pointermove', (e) => { if (!this.active) return; mv += Math.abs(e.movementX) + Math.abs(e.movementY); if (mv > 60) { mv = 0; other(); } });
  }
  fresh() { this.lx = this.ly = this.rx = this.ry = this.lt = this.rt = 0; this.down = []; this.hits = []; }
  use(on) { if (this.active === on) return; this.active = on; document.body.classList.toggle('pad', on); if (!on) document.querySelector('.pf')?.classList.remove('pf'); this.h.on(on); }
  is(b) { return !!this.down[b]; }
  hit(b) { return !!this.hits[b]; }
  hold() { this.down.forEach((d, i) => d && this.held.add(i)); this.down = []; this.hits = []; } // a button that closed a menu must not also act in the game
  poll(dt) {
    const all = [...(navigator.getGamepads?.() || [])].filter((g) => g && g.connected); let g = all.find((p) => p.index === this.i);
    const busy = (p) => p.buttons.some((b) => b.pressed) || p.axes.slice(0, 4).some((a) => Math.abs(a) > .5); const mine = g && busy(g); if (!mine) { const o = all.find((p) => p !== g && p.mapping === 'standard' && busy(p)) || (!g && all.find(busy)); if (o) { g = o; this.i = g.index; this.prev = []; } }
    if (!g) { this.fresh(); return; } if (busy(g)) this.use(true); if (!this.active) { this.fresh(); this.prev = g.buttons.map((b) => b.pressed); return; }
    [this.lx, this.ly] = stick(g.axes[0] || 0, g.axes[1] || 0); [this.rx, this.ry] = stick(g.axes[2] || 0, g.axes[3] || 0); const tr = (b) => { const v = b ? b.value || +b.pressed : 0; return v < .06 ? 0 : (v - .06) / .94; }; this.lt = tr(g.buttons[B.LT]); this.rt = tr(g.buttons[B.RT]);
    const raw = g.buttons.map((b) => b.pressed); for (const i of [...this.held]) if (!raw[i]) this.held.delete(i); this.down = raw.map((v, i) => v && !this.held.has(i)); this.hits = this.down.map((v, i) => v && !this.prev[i]); this.prev = raw; this.g = g;
    const s = this.h.sheet(); if (s !== this.sheetWas) { this.sheetWas = s; if (s && s !== 'map') this.focus(this.first(s)); }
    if (s === 'map') this.map(dt); else if (s) this.nav(s, dt);
  }
  // ---- menus: move a highlight between buttons, sliders and lists
  first(s) { return document.querySelector(s === 'menu' ? '#menu .go' : '#radio .st.on') || document.querySelector(`#${s} button`); }
  focus(e) { if (!e) return; document.querySelector('.pf')?.classList.remove('pf'); e.classList.add('pf'); this.at = e; this.n = [...e.parentNode.children].indexOf(e); e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest' }); if (e.classList.contains('go')) e.closest('.sheet').scrollTop = 0; }
  nav(s, dt) {
    if (!this.at?.isConnected || !this.at.closest('#' + s)) this.at = s === 'radio' && this.n >= 0 ? document.querySelectorAll('#radio .st')[this.n] : this.first(s); if (!this.at) return; if (!this.at.classList.contains('pf')) this.focus(this.at);
    const steer = s === 'menu' || s === 'kit', d = this.is(B.UP) || steer && this.ly < -.6 ? 'u' : this.is(B.DOWN) || steer && this.ly > .6 ? 'd' : this.is(B.LEFT) || steer && this.lx < -.6 ? 'l' : this.is(B.RIGHT) || steer && this.lx > .6 ? 'r' : ''; let go = false;
    if (d !== this.dir) { this.dir = d; this.rep = .38; go = !!d; } else if (d && (this.rep -= dt) < 0) { this.rep = .09; go = true; }
    if (go && !this.adjust(d)) this.move(s, d); if (steer && this.ry) (this.at.closest('.in') && s === 'kit' ? this.at.closest('.in') : this.at.closest('.sheet')).scrollTop += this.ry * 900 * dt;
    if (this.hit(B.A) && this.at.tagName === 'BUTTON') { this.at.click(); this.hold(); } else if (this.hit(B.A) && this.at.tagName === 'SELECT') this.adjust('r', true); else if (this.hit(B.A) && this.at.type === 'checkbox') this.at.click(); else if (this.hit(B.B)) this.h.close();
  }
  adjust(d, wrap) { const e = this.at; if (d !== 'l' && d !== 'r') return false; const k = d === 'r' ? 1 : -1;
    if (e.tagName === 'SELECT') { const n = e.options.length, i = e.selectedIndex + k; e.selectedIndex = wrap ? (i + n) % n : Math.max(0, Math.min(n - 1, i)); e.dispatchEvent(new Event('change', { bubbles: true })); return true; }
    if (e.type === 'range') { e.value = +e.value + k * (e.max - e.min) / 24; e.dispatchEvent(new Event('input', { bubbles: true })); return true; } return false; }
  move(s, d) { const a = this.at.getBoundingClientRect(), ax = (a.left + a.right) / 2, ay = (a.top + a.bottom) / 2, v = d === 'u' || d === 'd', k = d === 'd' || d === 'r' ? 1 : -1; let b = null, bs = 1e9; for (const e of document.querySelectorAll(`#${s} :is(${FOCUS})`)) { if (e === this.at) continue; const r = e.getBoundingClientRect(); if (!r.width) continue; const main = v ? (k > 0 ? r.top - a.bottom : a.top - r.bottom) : (k > 0 ? r.left - a.right : a.left - r.right); if (main < -6) continue; const side = v ? Math.max(0, r.left - ax, ax - r.right) : Math.max(0, r.top - ay, ay - r.bottom); if (!v && side > 12) continue; const q = Math.max(0, main) + side * (v ? .6 : 3); if (q < bs) { bs = q; b = e; } } this.focus(b); }
  // ---- map: the stick moves the map under a fixed cross, A travels to it
  map(dt) {
    const m = this.h.map(), z = (this.rt - this.lt) * 1.9 - this.ry * 1.9; let ch = this.sheetZ !== m; this.sheetZ = m; if (this.lx || this.ly) { const v = 760 * dt / m.s; m.cx += curve(this.lx) * v; m.cz += curve(this.ly) * v; ch = true; } const st = 260 * dt / m.s; if (this.is(B.LEFT)) { m.cx -= st; ch = true; } if (this.is(B.RIGHT)) { m.cx += st; ch = true; } if (this.is(B.UP)) { m.cz -= st; ch = true; } if (this.is(B.DOWN)) { m.cz += st; ch = true; } if (z) { m.z = Math.max(1, Math.min(40, m.z * Math.exp(z * dt))); ch = true; }
    // the view stops at the edge of the world, so let the cross slide the rest of the way
    if (ch) { const wx = Math.max(200, Math.min(WORLD_W - 200, m.cx)), wz = Math.max(200, Math.min(WORLD_D - 200, m.cz)); m.fit(); const X = (wx - m.cx) * m.s + innerWidth / 2, Y = (wz - m.cz) * m.s + innerHeight / 2; m.draw(); m.cx = wx; m.cz = wz; const M = m.w.meta; let near = null, d = 26; for (const f of FINDS) { const x = (f[2] - M.lon0) * M.kx, y = (M.lat0 - f[1]) * M.kz, e = Math.hypot(x - wx, y - wz) * m.s; if (e < d) { d = e; near = [x, y, f[0]]; } } for (const t of M.towns) { const e = Math.hypot(t[2] - wx, t[3] - wz) * m.s; if (t[1] < (m.z < 2.2 ? 2 : m.z < 5 ? 3 : 4) && e < d) { d = e; near = [t[2], t[3], t[0]]; } } this.near = near; this.to = near || [wx, wz]; this.cross.style.transform = `translate(${X}px,${Y}px)`; this.cross.querySelector('span').textContent = near ? near[2] : ''; }
    if (this.hit(B.A)) { m.pick(this.to[0], this.to[1], this.near?.[2]); this.hold(); this.sheetZ = null; } else if (this.hit(B.B)) { this.h.close(); this.sheetZ = null; }
  }
  // ---- playing
  walk(input, dt) { // on foot: the sticks move and look, a click on the left one starts to sprint
    const k = dt * 60; if (this.lx || this.ly) { input.x = this.lx; input.y = -this.ly; } if (this.hit(B.LS)) this.run = true; if (this.ly > -.45) this.run = false; if (this.run) input.boost = true; const a = (v) => v * (.30 + .70 * v * v); input.mx += a(this.rx) * 24 * k; input.my += a(this.ry) * 15 * k; if (this.is(B.A)) input.up = true; if (this.is(B.B)) input.down = true; if (this.rt > .25) input.fire = true; if (this.lt > .25) input.aim = true; if (this.hit(B.X)) input.reload = true; if (this.hit(B.RB)) input.nade = input.pad = true;
    if (this.is(B.LB)) { this.lbT = (this.lbT || 0) + dt; if (this.lbT > .45 && this.lbT - dt <= .45) return 'kit'; } else { if (this.lbT > 0 && this.lbT <= .45) input.swap = 1; this.lbT = 0; }
  }
  read(input, form, dt) { // adds the controller on top of the keyboard
    if (!this.active) return; if (form === 'foot') return this.walk(input, dt); const k = dt * 60, jet = form === 'jet', car = form === 'car'; if (this.lx) input.x = car ? curve(this.lx) : this.lx; if (car || jet) { if (this.rt || this.lt) input.y = this.rt - this.lt; input.gas = Math.max(input.gas, this.rt); input.stop = Math.max(input.stop, this.lt); } else if (this.ly) input.y = -this.ly;
    if (jet && this.ly) input.p = curve(this.ly) * (this.invert ? -1 : 1); input.mx += curve(this.rx) * 17 * k; input.my += curve(this.ry) * 12 * k; if (this.is(B.A)) input.up = input.brake = true; if (car && this.is(B.RB)) input.brake = true; if (this.is(B.LB) || !car && this.is(B.LS)) input.boost = true; if (car && this.is(B.X)) input.back = true;
    if (!car && (this.is(B.RB) || !jet && this.rt > .3)) input.fire = true; if (!car && !jet && this.lt > .3) input.aim = true;
  }
  rumble(strong, weak, ms) { if (!this.active || !this.rumbleOn) return; const v = this.g?.vibrationActuator; try { v?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch?.(() => {}); } catch { /* not every pad can */ } }
  feel(pl, dt, arms) { // knocks follow the camera shake, plus a light buzz from the engine, the tyres and the guns
    const s = pl.cam.shake; if (s > this.shake + .05) { this.rumble(s * 1.3, s * .8, 90 + s * 260); this.quiet = .2; } this.shake = s; if ((this.quiet = (this.quiet || 0) - dt) > 0) return; const sp = pl.speed; let a = 0, b = 0;
    if (pl.form === 'car' && pl.grounded) { b = pl.boost * .22; if (pl.slip > 2.5) b = Math.max(b, Math.min(.4, pl.slip * .05)); if (!pl.surf.road && sp > 6) a = Math.min(.28, sp * .008); } else if (pl.form === 'jet') { b = pl.boost * .3; a = pl.boost * .15; } else if (pl.jetting) { a = .2; b = .3; } if (arms.buzz > 0) { arms.buzz -= dt; b = Math.max(b, .42); a = Math.max(a, .16); } if (a + b > .04) { this.rumble(a, b, 140); this.quiet = .12; }
  }
}
