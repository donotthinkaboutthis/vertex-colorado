// Gunfire: real recordings, mixed by tools/sound/guns.py. One file holds a few takes of every gun and the echo of a city, open country and mountains.
import AT from './shots.json';
// level of the shot, level of the echo, speed of the echo (lower is bigger)
const MIX = {
  ranger: [.74, .32, 1.15], magnum: [.94, .55, .92], tommyknocker: [.66, .22, 1.25], fourteener: [.78, .42, 1], switchback: [.68, .22, 1.08], avalanche: [.84, .44, .88], powderkeg: [1, .60, .82], timberline: [1, .75, .90], bigthompson: [.95, .34, .72], hailstorm: [.90, .16, .9], alpenglow: [.95, .60, 1.2], chinook: [.66, .38, .95],
  mech: [.72, .38, .78], jet: [.60, .32, .74], mrocket: [.62, .20, .95], jrocket: [.62, .18, .8], mmissile: [.50, .14, 1], jmissile: [.80, .22, .75], mbomb: [.85, .26, .7], jbomb: [.70, 0, 1], quiet: [.40, .05, 1.2],
};
// a silencer: its speed, and how much of the gun itself still comes through. Reloading: how light the metal sounds
export const HUSH = { ranger: [1.12, .10], magnum: [.70, .22], tommyknocker: [1.35, .05], fourteener: [.95, .16], switchback: [1.05, .22], avalanche: [.76, .22], powderkeg: [.60, .30], timberline: [.84, .24] }, TONE = { ranger: 1.22, magnum: .86, tommyknocker: 1.42, fourteener: 1, switchback: 1.12, avalanche: .72, powderkeg: .80, timberline: .92, bigthompson: .50, hailstorm: .60, alpenglow: 1.65, chinook: .66 };
export class Shots {
  constructor(c, out, vol) {
    this.c = c; this.bus = c.createGain(); this.bus.gain.value = vol; this.bus.connect(out); this.wet = c.createGain(); this.wet.connect(this.bus); this.place = 'open'; this.t = 0; this.turn = {}; this.last = null;
    fetch('sound/guns.mp3').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((b) => c.decodeAudioData(b)).then((b) => { const d = b.getChannelData(0), n = Math.min(d.length, b.sampleRate * .09); let i = 0; while (i < n && Math.abs(d[i]) < .3) i++; this.skip = i < n ? i / b.sampleRate : 0; this.b = b; }).catch(() => {}); // the click at the start shows how much silence the decoder added
  }
  quiet(n) { // the pop of the silencer over a muffled gun
    if (!this.b) return false; const [r, v] = HUSH[n] || [1, .15], c = this.c, f = c.createBiquadFilter(), L = AT[n].length; f.type = 'lowpass'; f.frequency.value = 850 * r; f.connect(this.bus); this.play('quiet', MIX.quiet[0], r * (.97 + Math.random() * .06), this.bus, (Math.random() * 2) | 0); this.play(n, v * 1.5, .98 + Math.random() * .04, f, (Math.random() * L) | 0); setTimeout(() => f.disconnect(), 2000); return true;
  }
  play(n, v, r, out, i, cut = 0) {
    const c = this.c, [at, len] = AT[n][i], s = c.createBufferSource(), g = c.createGain(); s.buffer = this.b; s.playbackRate.value = r; g.gain.value = v; s.connect(g); g.connect(out); s.start(c.currentTime + cut, at + this.skip, len); s.onended = () => g.disconnect(); return g;
  }
  fire(n) { // false while the recordings are still on their way
    if (!this.b) return false; const M = MIX[n], L = AT[n].length, c = this.c, t = c.currentTime; let i = (Math.random() * L) | 0; if (i === this.turn[n]) i = (i + 1) % L; this.turn[n] = i; // never the same take twice in a row
    const near = t - (this.was?.[n] ?? -9) < .16 && /rocket|missile/.test(n) ? .6 : 1; (this.was ||= {})[n] = t; this.play(n, near * M[0] * (.94 + Math.random() * .1), .97 + Math.random() * .06, this.bus, i);
    if (M[1] && t - this.t > .10) { this.t = t; const o = this.last; if (o) { o.gain.setValueAtTime(o.gain.value, t); o.gain.setTargetAtTime(0, t, .09); } const k = this.place === 'tunnel' ? 1.6 : 1; this.last = this.play(this.place === 'tunnel' ? 'city' : this.place, M[1] * k, M[2] * (.96 + Math.random() * .08), this.wet, 0, .012); } // in a burst every echo makes room for the next, and the last one rings out
    return true;
  }
  where(p) { let n = 0; if (p.inTunnel) this.place = 'tunnel'; else { p.w.buildingAt(p.pos.x, p.pos.z, 45, () => { n++; }); this.place = n > 2 && (p.agl || 0) < 60 ? 'city' : p.pos.y > 2050 ? 'peaks' : 'open'; } }
}
