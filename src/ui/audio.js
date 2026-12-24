// All sound effects are synthesised, so the game ships no audio files.
export class Sound {
  constructor() { this.on = false; this.vol = .8; }
  start() {
    if (this.on) { this.c.resume(); return; } const c = this.c = new AudioContext(); this.on = true; this.master = c.createGain(); this.master.gain.value = this.vol; const comp = c.createDynamicsCompressor(); this.master.connect(comp); comp.connect(c.destination);
    const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = n;
    const g = (v = 0) => { const q = c.createGain(); q.gain.value = v; return q; }, f = (t, hz, Q = .7) => { const q = c.createBiquadFilter(); q.type = t; q.frequency.value = hz; q.Q.value = Q; return q; }, loop = () => { const s = c.createBufferSource(); s.buffer = n; s.loop = true; s.start(); return s; };
    // V8: two detuned saws through a shaper, with an uneven burble
    this.eng = g(); this.engF = f('lowpass', 420, 1.2); const sh = c.createWaveShaper(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) { const x = i / 128 - 1; cv[i] = Math.tanh(x * 2.6); } sh.curve = cv; this.o = [1, .5, 1.007, .25].map((m, i) => { const o = c.createOscillator(), a = g([.35, .5, .3, .35][i]); o.type = i === 1 ? 'square' : 'sawtooth'; o.connect(a); a.connect(sh); o.start(); o.m = m; return o; }); this.trem = g(.8); const lfo = this.lfo = c.createOscillator(), la = g(.28); lfo.connect(la); la.connect(this.trem.gain); lfo.start(); sh.connect(this.engF); this.engF.connect(this.trem); this.trem.connect(this.eng); this.eng.connect(this.master);
    this.wind = g(); this.windF = f('bandpass', 500, .5); loop().connect(this.windF); this.windF.connect(this.wind); this.wind.connect(this.master);
    this.jet = g(); this.jetF = f('lowpass', 600); loop().connect(this.jetF); this.jetF.connect(this.jet); this.whine = c.createOscillator(); this.whine.type = 'triangle'; this.wg = g(); this.whine.connect(this.wg); this.wg.connect(this.jet); this.whine.start(); this.jet.connect(this.master);
    this.skid = g(); const sf = f('bandpass', 1900, 3); loop().connect(sf); sf.connect(this.skid); this.skid.connect(this.master);
  }
  setVol(v) { this.vol = v; if (this.on) this.master.gain.setTargetAtTime(v, this.c.currentTime, .05); }
  hit(freq, len, vol, type = 'sine', to = freq * .4, delay = 0) { if (!this.on) return; const c = this.c, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + len + .02); }
  burst(hz, len, vol, delay = 0, Q = 1, type = 'bandpass') { if (!this.on) return; const c = this.c, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.frequency.value = hz; f.Q.value = Q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + len + .02); }
  transform(to) { // ratchets, servos and a heavy lock at the end
    for (let i = 0; i < 9; i++) { const t = i * .075 + Math.random() * .02; this.burst(1800 + Math.random() * 2600, .05, .30, t, 5); this.hit(190 + Math.random() * 420, .07, .10, 'square', 120, t); } this.hit(110, .8, .20, 'sawtooth', to === 'jet' ? 620 : 300); this.hit(420, .5, .09, 'triangle', 1300, .25); this.hit(92, .35, .75, 'sine', 38, .82); this.burst(700, .16, .5, .82, .8); if (to === 'jet') this.burst(300, 1.4, .5, .5, .4, 'lowpass'); }
  step(run) { this.hit(74, .22, .30 + run * .25, 'sine', 32); this.burst(240, .09, .22, 0, .8); this.burst(2600, .05, .05, .05, 4); }
  thud(v) { const a = Math.min(1, v / 30); this.hit(85, .3, .25 + a * .5, 'sine', 30); this.burst(420, .16, .15 + a * .4, 0, .7); }
  horn() { for (const f of [370, 466]) this.hit(f, .4, .07, 'square', f); }
  chime() { [523, 659, 784, 1047].forEach((f, i) => this.hit(f, .9, .10, 'sine', f, i * .09)); }
  click() { this.burst(2400, .03, .16, 0, 2); }
  update(p, k) {
    if (!this.on) return; const t = this.c.currentTime, S = (a, v, s = .06) => a.setTargetAtTime(v, t, s), sp = p.speed, car = p.form === 'car', jet = p.form === 'jet', v = Math.abs(p.vf || 0);
    const gears = [0, 12, 22, 34, 48, 66, 120]; let g = 1; while (g < 5 && v > gears[g]) g++; const r = car ? (v - gears[g - 1] * .55) / (gears[g] - gears[g - 1] * .55) : 0, rpm = 38 + Math.max(0, Math.min(1.1, r)) * 118 + (k.y > 0 ? 10 : 0) + p.boost * 16; this.rpm = (this.rpm || 40) + (rpm - (this.rpm || 40)) * .12; this.gear = g; for (const o of this.o) S(o.frequency, this.rpm * o.m, .02); S(this.lfo.frequency, this.rpm / 6, .05); S(this.engF.frequency, 260 + this.rpm * 7 + (k.y > 0 ? 700 : 0)); S(this.eng.gain, car ? .075 + (k.y > 0 ? .085 : 0) + p.boost * .03 : 0, .09);
    const alt = Math.min(1, sp / 90); S(this.wind.gain, alt * alt * .32 + (p.air > .5 ? .05 : 0) + .012, .2); S(this.windF.frequency, 320 + sp * 7); const j = jet ? .16 + p.throttle * .26 + p.boost * .3 : p.jetting ? .30 : 0; S(this.jet.gain, j, .12); S(this.jetF.frequency, 380 + p.throttle * 1500 + p.boost * 1700); S(this.whine.frequency, jet ? 700 + p.throttle * 1500 : 300, .2); S(this.wg.gain, jet ? .07 : 0); S(this.skid.gain, car && p.grounded && p.slip > 3 && p.surf.road ? Math.min(.10, p.slip * .012) : 0);
  }
}
