// Health of the player, health of the base you are fighting, and red arcs that point to where a hit came from.
const $ = (s) => document.querySelector(s);
export class Hud {
  constructor() { this.hp = $('#hp'); this.bar = $('#hp i'); this.num = $('#hp span'); this.base = $('#base'); this.arcs = [...$('#hits').children].map((e) => ({ e, t: 0 })); this.next = 0; this.k = {}; }
  put(k, v, f) { if (this.k[k] !== v) { this.k[k] = v; f(v); } } // the page is only touched when something changed
  from(a, soft) { let q = this.arcs.find((q) => q.t > 0 && Math.abs(Math.atan2(Math.sin(q.a - a), Math.cos(q.a - a))) < .3); if (!q) { q = this.arcs[this.next++ % this.arcs.length]; q.t = 0; } q.a = a; q.t = Math.max(q.t, soft ? .35 : 1); q.e.style.transform = `rotate(${(-a).toFixed(3)}rad)`; }
  update(dt, inv) {
    const on = inv.on || inv.pl.form === 'foot' || inv.hp < 100, h = Math.max(0, Math.ceil(inv.hp)); this.put('on', on, (v) => this.hp.classList.toggle('hide', !v)); this.put('hp', h, (v) => { this.bar.style.transform = `scaleX(${v / 100})`; this.num.textContent = v; this.hp.setAttribute('aria-valuenow', v); }); this.put('low', h < 31, (v) => this.hp.classList.toggle('low', v)); this.put('heal', on && inv.since > 5 && h < 100, (v) => this.hp.classList.toggle('heal', v));
    const t = inv.town, d = t ? Math.hypot(t.x - inv.you.x, t.z - inv.you.z) : 1e9, show = on && !!t && !inv.end?.big && d < (inv.you.form === 'jet' ? 3200 : 1300); this.put('base', show, (v) => this.base.classList.toggle('hide', !v)); if (show) { this.put('name', t.name + ' alien base', (v) => { this.base.querySelector('b').textContent = v; }); const p = Math.max(0, Math.ceil(t.hive.hp / t.hive.max * 100)); this.put('pct', p, (v) => { this.base.querySelector('span').textContent = v + '%'; this.base.querySelector('i').style.transform = `scaleX(${v / 100})`; this.base.setAttribute('aria-valuenow', v); }); }
    for (const q of this.arcs) if (q.t > 0 || q.o) { q.t -= dt * 1.4; const o = Math.max(0, Math.min(1, q.t * 1.6)); if (Math.abs(o - (q.o || 0)) > .03 || o === 0) { q.o = o; q.e.style.opacity = o; } }
  }
}
