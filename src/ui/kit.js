import { SLOTS, SLOTNAME, GUNS, MODS, FINISH, partsFor, kitOf, spec } from '../foot/guns.js';
// The loadout: a pistol, a main gun and a special one, each with its own parts and color. Everything is saved right away.
const el = (t, c, s) => { const e = document.createElement(t); if (c) e.className = c; if (s !== undefined) e.textContent = s; return e; }, PART = { sight: 'Sight', muzzle: 'Barrel', mag: 'Magazine', grip: 'Grip' };
const BARS = [['Damage', (g) => Math.min(1, (g.dmg * (g.pellets || 1) / 330) ** .45)], ['Fire rate', (g) => Math.min(1, (g.rpm / 1100) ** .6)], ['Accuracy', (g) => 1 - Math.min(.95, g.hip / .055)], ['Range', (g) => Math.min(1, ((g.fall || 260) / 420) ** .5)], ['Control', (g) => 1 - Math.min(.92, (g.kick * Math.sqrt(g.rpm / 400)) / 4.6)], ['Handling', (g) => 1 - Math.min(.92, (g.ready - .1) / .36)]];
export class Kit {
  constructor(shoot, save) { this.s = shoot; this.save = save; this.tab = 'main'; this.root = document.querySelector('#kit .in'); }
  open() { this.tab = this.s.slot; this.s.shown = true; this.draw(); }
  close() { this.s.shown = false; this.s.wear(); }
  show(slot) { this.tab = slot; if (this.s.slot !== slot) { this.s.slot = slot; this.s.next = null; this.s.wear(); } this.draw(); }
  change(f) { const y = this.root.scrollTop, a = document.activeElement?.dataset?.k; f(); this.s.refit(this.tab); this.save(this.s.kit); this.draw(); this.root.scrollTop = y; const e = a && this.root.querySelector(`[data-k="${a}"]`); if (e) { e.focus({ preventScroll: true }); if (document.body.classList.contains('pad')) e.classList.add('pf'); } }
  draw() {
    const K = this.s.kit, id = K.pick[this.tab], fit = kitOf(K, id), g = spec(id, fit), out = [], btn = (k, on, name, say, f) => { const b = el('button', on ? 'on' : ''); b.dataset.k = k; b.setAttribute('aria-pressed', on); b.append(el('b', '', name)); if (say) b.append(el('span', '', say)); b.onclick = f; return b; };
    const tabs = el('div', 'tabs'); SLOTS.forEach((s) => tabs.append(btn('t' + s, s === this.tab, SLOTNAME[s], GUNS[K.pick[s]].name, () => this.show(s)))); out.push(el('h2', 'big', 'Loadout'), tabs);
    const list = el('div', 'opts'); for (const q in GUNS) if (GUNS[q].slot === this.tab) list.append(btn('g' + q, q === id, GUNS[q].name, GUNS[q].say, () => this.change(() => { K.pick[this.tab] = q; }))); out.push(list);
    const bars = el('div', 'bars'); for (const [n, f] of BARS) { const r = el('div'), i = el('i'); i.style.transform = `scaleX(${Math.max(.04, f(g)).toFixed(3)})`; const w = el('p'); w.append(i); r.append(el('span', '', n), w); bars.append(r); } bars.append(el('em', '', `${g.mag} rounds, reloads in ${g.load.toFixed(1)} seconds`)); out.push(bars);
    const set = (k, v) => this.change(() => { K.fit[id] = { ...kitOf(K, id), [k]: v }; }); for (const c of partsFor(id)) { const o = el('div', 'opts small'); for (const m in MODS[c]) o.append(btn('m' + c + m, fit[c] === m, MODS[c][m].name, MODS[c][m].say, () => set(c, m))); out.push(el('h3', '', PART[c]), o); }
    const col = el('div', 'cols'); for (const f in FINISH) { const b = el('button', fit.color === f ? 'on' : ''); b.dataset.k = 'c' + f; b.style.background = `linear-gradient(135deg, ${FINISH[f][1]} 55%, ${FINISH[f][2]} 55%)`; b.title = FINISH[f][0]; b.setAttribute('aria-label', FINISH[f][0]); b.onclick = () => set('color', f); col.append(b); } out.push(el('h3', '', 'Color'), col); const done = el('button', 'done', 'Done'); done.onclick = () => this.done(); out.push(done); this.root.replaceChildren(...out);
  }
}
