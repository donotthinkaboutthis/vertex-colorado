import { SLOTS, GUNS } from './guns.js';
// On foot: the cross that opens up as your aim gets worse, hit marks, rounds left, and what you can get into.
const $ = (s) => document.querySelector(s);
export class Hud {
  constructor() { this.k = {}; this.box = $('#gun'); this.x = $('#cross'); this.bars = [...this.x.querySelectorAll('i')]; this.hit = $('#mark'); this.t = 0; this.pr = $('#prompt'); this.sc = $('#scope'); this.dot = $('#dot'); this.sl = $('#slots'); this.sl.replaceChildren(...SLOTS.map((s, i) => { const e = document.createElement('div'); e.innerHTML = '<kbd></kbd><b></b>'; e.firstChild.textContent = i + 1; return e; })); }
  put(k, v, f) { if (this.k[k] !== v) { this.k[k] = v; f(v); } }
  mark(n) { this.t = n === 3 ? .34 : .2; const e = this.hit; e.className = n === 3 ? 'kill' : n === 2 ? 'head' : ''; e.style.opacity = 1; e.style.transform = `scale(${n === 1 ? 1 : 1.25})`; this.on?.(n); }
  prompt(key, text) { this.put('pr', text ? key + text : '', (v) => { this.pr.classList.toggle('hide', !v); if (v) { this.pr.firstElementChild.textContent = key; this.pr.lastElementChild.textContent = text; } }); }
  update(dt, g, p, foot, live) {
    if (this.t > 0) { this.t -= dt; this.hit.style.opacity = Math.max(0, Math.min(1, this.t * 8)).toFixed(2); } this.put('foot', foot, (v) => { this.box.classList.toggle('hide', !v); document.body.classList.toggle('foot', v); }); const P = p.person, third = P.third, can = foot && live && g.can, z = g.z, m = g.m;
    this.put('x', can && !P.sprint && (third || z < .5 || !m.eye) && !(m.scope && z > .5), (v) => this.x.classList.toggle('hide', !v)); this.put('sc', can && !third && !!m.scope && z > .86, (v) => this.sc.classList.toggle('hide', !v)); this.put('dot', can && !third && !!m.dot && z > .9, (v) => this.dot.classList.toggle('hide', !v)); if (!foot) return;
    if (this.k.x) { const cam = p.e.cam, r = Math.max(3, Math.tan(g.spread()) / Math.tan(cam.fov * Math.PI / 360) * innerHeight / 2), q = Math.round(r * 2) / 2; this.put('r', q, (v) => { const [a, b, c, d] = this.bars; a.style.transform = `translate(0,${-v}px)`; b.style.transform = `translate(0,${v}px)`; c.style.transform = `translate(${-v}px,0)`; d.style.transform = `translate(${v}px,0)`; }); this.put('hot', !!g.mark && !g.mark.dead, (v) => this.x.classList.toggle('hot', v)); }
    const n = g.now, s = n.s; this.put('n', n.n, (v) => { $('#gun > b').textContent = v; this.box.classList.toggle('low', v <= s.mag * .25); }); this.put('mag', s.mag, (v) => { $('#gun > span').textContent = '/ ' + v; }); this.put('name', s.name, (v) => { $('#gun > em').textContent = v; }); this.put('ld', g.load > 0, (v) => { this.box.classList.toggle('load', v); });
    this.put('slot', (g.next || g.slot) + SLOTS.map((k) => g.g[k].id).join(), () => { SLOTS.forEach((k, i) => { const e = this.sl.children[i]; e.classList.toggle('on', k === (g.next || g.slot)); e.lastChild.textContent = GUNS[g.g[k].id].name; }); });
  }
}
