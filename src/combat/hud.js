import { Vector3 } from 'three';
import { WEAPONS, LABEL } from './arms.js';
import { AIM } from '../player/player.js';
// Weapon strip, crosshair and lock markers. Plain page elements that only change when something changed.
const $ = (s) => document.querySelector(s);
const ICON = {
  gun: '<path d="M4 14V8c0-2 1-3.4 1.8-4.4C6.600 4.600 7.600 6 7.600 8v6zM4 16h3.600v3H4zM10.200 14V8c0-2 1-3.400 1.800-4.400.8 1 1.800 2.400 1.800 4.400v6zM10.200 16h3.600v3h-3.600zM16.400 14V8c0-2 1-3.400 1.800-4.400.8 1 1.800 2.400 1.800 4.400v6zM16.400 16H20v3h-3.600z"/>',
  rocket: '<path d="M20.500 3.500c-4.800-.2-8.300 1.300-11.200 5L5.600 8.400 3 12l4 .9L11.100 17l.9 4 3.600-2.600-.1-3.700c3.700-2.900 5.200-6.400 5-11.200zM15 11a2 2 0 1 1 0-4 2 2 0 0 1 0 4zM6.500 15.500 3.500 20.500l5-3z"/>',
  missile: '<path d="M11 2.500c1.600 1.400 2.300 3 2.300 5V14l3 3v3l-3-1.300V21h-4.600v-2.300L5.700 20v-3l3-3V7.500c0-2 .7-3.600 2.300-5z"/><path d="M17 5h3.500v3.500M20.500 5l-3.200 3.200" fill="none" stroke="currentColor" stroke-width="1.700"/>',
  bomb: '<path d="M8 3h8v4l-2 1.500C16 9.800 17 12 17 14.500c0 3-2 5.500-5 7-3-1.500-5-4-5-7 0-2.500 1-4.700 3-6L8 7z"/>',
  laser: '<path d="M2 11h11v2H2z"/><path d="M17 4v4M17 16v4M21.500 7.500l-2.800 2.800M21.500 16.500l-2.800-2.800M22.500 12H19" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round"/><circle cx="15.500" cy="12" r="2.200"/>',
};
const RET = {
  gun: '<circle r="2"/><path d="M0-22v11M0 22V11M-22 0h11M22 0H11"/>', rocket: '<circle r="2"/><circle r="17" class="o"/><path d="M0-24v7M0 24v-7M-24 0h7M24 0h-7"/>', missile: '<path d="M-26-15v-11h11M26-15v-11H15M-26 15v11h11M26 15v11H15"/><circle r="2"/>', bomb: '<circle r="2"/><path d="M-20 12 0 20l20-8"/>', laser: '<circle r="2.500"/><path d="M-20 0h12M20 0H8M0-20v12"/>',
};
export class Hud {
  constructor(pick) {
    this.box = $('#arms'); this.ret = $('#ret'); this.locks = []; this.k = {}; this.box.replaceChildren(...WEAPONS.map((w, i) => { const b = document.createElement('button'); b.dataset.w = w; b.title = LABEL[w]; b.innerHTML = `<i></i><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[w]}</svg><span>${LABEL[w]}</span><kbd>${i + 4}</kbd>`; b.onclick = () => pick(w); return b; }));
    const L = $('#locks'); for (let i = 0; i < 7; i++) { const d = document.createElement('div'); d.innerHTML = '<svg viewBox="-16 -16 32 32"><path d="M-13-6v-7h7M13-6v-7H6M-13 6v7h7M13 6v7H6"/></svg>'; L.append(d); this.locks.push(d); }
  }
  show(form, w) { this.box.classList.toggle('hide', !form); if (!form) return; this.ret.style.top = 50 - AIM[form] * 50 + '%'; for (const b of this.box.children) { const on = b.dataset.w === w; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } if (this.w !== w) { this.w = w; this.ret.innerHTML = `<svg viewBox="-32 -32 64 64" class="${w}">${RET[w]}</svg>`; } }
  update(dt, a, live, h) {
    const on = live && !a.hidden; if (this.on !== on) { this.on = on; this.ret.classList.toggle('hide', !on); } if (on) { const hot = h.k === 'car' || h.k === 'man' || h.k === 'ski' || h.k === 'alien'; if (this.hot !== hot) { this.hot = hot; this.ret.classList.toggle('hot', hot); } }
    if (a.form && this.w) { const f = a.form + this.w, c = Math.max(0, a.cd[f] || 0), full = a.full || 1, k = c > .15 ? Math.round((1 - Math.min(1, c / full)) * 40) / 40 : 1, b = this.box.querySelector('.on i'); if (b && this.fill !== k + f) { this.fill = k + f; for (const e of this.box.querySelectorAll('i')) e.style.transform = 'scaleX(0)'; b.style.transform = `scaleX(${1 - k})`; } }
    const L = a.locks, cam = a.e.cam, o = a.w.origin; for (let i = 0; i < 7; i++) { const d = this.locks[i], l = on && L[i]; if (!l) { if (d.on) { d.on = false; d.style.opacity = 0; } continue; } V.set((l.cx ?? l.x) - o.x, (l.cy ?? l.y) - o.y, (l.cz ?? l.z) - o.z).project(cam); const x = (V.x + 1) / 2 * innerWidth, y = (1 - V.y) / 2 * innerHeight; if (!d.on) { d.on = true; d.style.opacity = 1; } d.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; }
  }
}
const V = new Vector3();
