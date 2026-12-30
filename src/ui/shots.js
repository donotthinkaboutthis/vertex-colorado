// Gunfire: real recordings, mixed by tools/sound/guns.py. One file holds a few takes of every gun and the echo of a city, open country and mountains.
import AT from './shots.json';
// level of the shot, level of the echo, speed of the echo (lower is bigger)
const MIX = { ranger: [.70, .34, 1.12], magnum: [.92, .55, .92], tommyknocker: [.56, .28, 1.15], fourteener: [.76, .42, 1], switchback: [.60, .30, 1.1], avalanche: [.84, .46, .92], powderkeg: [1, .60, .86], timberline: [.98, .70, .88], chinook: [.66, .40, .95], launch: [.95, .45, .8], rail: [1, .75, .78], quiet: [.42, .05, 1.2], mech: [.70, .40, .80], jet: [.60, .34, .74] };
export class Shots {
  constructor(c, out, vol) {
    this.c = c; this.bus = c.createGain(); this.bus.gain.value = vol; this.bus.connect(out); this.wet = c.createGain(); this.wet.connect(this.bus); this.place = 'open'; this.t = 0; this.turn = {}; this.last = null;
    fetch('sound/guns.mp3').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((b) => c.decodeAudioData(b)).then((b) => { const d = b.getChannelData(0), n = Math.min(d.length, b.sampleRate * .09); let i = 0; while (i < n && Math.abs(d[i]) < .3) i++; this.skip = i < n ? i / b.sampleRate : 0; this.b = b; }).catch(() => {}); // the click at the start shows how much silence the decoder added
  }
  play(n, v, r, out, i, cut = 0) {
    const c = this.c, [at, len] = AT[n][i], s = c.createBufferSource(), g = c.createGain(); s.buffer = this.b; s.playbackRate.value = r; g.gain.value = v; s.connect(g); g.connect(out); s.start(c.currentTime + cut, at + this.skip, len); s.onended = () => g.disconnect(); return g;
  }
  fire(n) { // false while the recordings are still on their way
    if (!this.b) return false; const M = MIX[n], L = AT[n].length, c = this.c, t = c.currentTime; let i = (Math.random() * L) | 0; if (i === this.turn[n]) i = (i + 1) % L; this.turn[n] = i; // never the same take twice in a row
    this.play(n, M[0] * (.94 + Math.random() * .1), .97 + Math.random() * .06, this.bus, i);
    if (t - this.t > .10) { this.t = t; const o = this.last; if (o) { o.gain.setValueAtTime(o.gain.value, t); o.gain.setTargetAtTime(0, t, .09); } const k = this.place === 'tunnel' ? 1.6 : 1; this.last = this.play(this.place === 'tunnel' ? 'city' : this.place, M[1] * k, M[2] * (.96 + Math.random() * .08), this.wet, 0, .012); } // in a burst every echo makes room for the next, and the last one rings out
    return true;
  }
  where(p) { let n = 0; if (p.inTunnel) this.place = 'tunnel'; else { p.w.buildingAt(p.pos.x, p.pos.z, 45, () => { n++; }); this.place = n > 2 && (p.agl || 0) < 60 ? 'city' : p.pos.y > 2050 ? 'peaks' : 'open'; } }
}
