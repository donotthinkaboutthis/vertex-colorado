# Mixes real gunfire into public/sound/guns.mp3 and where each shot sits into src/ui/shots.json.
# The recordings are the Free Firearm Sound Library (CC0) by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney:
# https://opengameart.org/content/the-free-firearm-sound-library  Usage: python tools/sound/guns.py <folder of the library>
# Every shot is the recorded crack and body, pressed together the way film mixers do, with a deep thump underneath.
# The tails are the recorded echoes, made longer for streets, valleys and open ground.
import json, os, subprocess, sys
import numpy as np
SR = 48000; LIB = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..'); rng = np.random.default_rng(67)
FILES = {f[:-4]: os.path.join(d, f) for d, _, fs in os.walk(LIB) for f in fs if f.endswith('.wav')}; _c = {}

def load(n):
    if n not in _c: _c[n] = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', FILES[n], '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).astype(float)
    return _c[n]
def band(x, lo=0, hi=1e9, s=1.0): # smooth edges, no ringing
    X = np.fft.rfft(x, axis=0, n=len(x) * 2); f = np.fft.rfftfreq(len(x) * 2, 1 / SR); g = np.ones(len(f))
    if lo: g *= 1 / (1 + (lo / np.maximum(f, 1e-3)) ** (4 * s))
    if hi < 1e8: g *= 1 / (1 + (f / hi) ** (4 * s))
    return np.fft.irfft(X * g.reshape((-1,) + (1,) * (x.ndim - 1)), axis=0)[:len(x)]
def env(x, ms): k = max(1, int(SR * ms / 1000)); m = (x ** 2).mean(1); return np.sqrt(np.convolve(m, np.ones(k) / k, 'same'))
def press(x, k, ms=6, floor=.004): e = env(x, ms); e = e / e.max(); return x * (np.maximum(e, floor) ** -k)[:, None] # quiet parts come up
def rate(x, r): n = int(len(x) / r); i = np.arange(n) * r; j = i.astype(int).clip(0, len(x) - 2); f = (i - j)[:, None]; return x[j] * (1 - f) + x[j + 1] * f
def onsets(n, th=.4):
    e = env(load(n), 1.5); e = e / e.max(); out = []; i = 0
    while i < len(e):
        if e[i] > th:
            j = max(0, i - 400); q = np.abs(load(n)[j:i + 400]).max(1); out.append(j + int(np.argmax(q > q.max() * .12))); i += int(SR * .07)
        else: i += 1
    return out
def cut(n, i=0, a=0, L=.4): o = onsets(n); s = o[min(i, len(o) - 1)] + int(a * SR); x = load(n)[max(0, s - 24):s + int(L * SR)].copy(); x[:24] *= np.linspace(0, 1, 24)[:, None]; return x
def fade(x, a=.55, p=1.6): n = len(x); t = np.clip((np.arange(n) / n - a) / (1 - a), 0, 1); return x * ((1 - t) ** p)[:, None]
def norm(x, v=1): return x * v / np.abs(x).max()
def thump(L, f0, f1, d, late=.002): t = np.arange(int(L * SR)) / SR; f = f1 + (f0 - f1) * np.exp(-t / (d * .35)); s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / d) * np.clip(t / late, 0, 1); return np.stack([s, s], 1)
def add(a, b, v=1, at=0): i = int(at * SR); n = max(len(a), len(b) + i); o = np.zeros((n, 2)); o[:len(a)] += a; o[i:i + len(b)] += b * v; return o
def warm(x, d): return np.tanh(x * d) / np.tanh(d)

# L length, r speed (lower is bigger), k how far quiet parts come up, d drive, sub how deep: level, start and end pitch, decay
def shot(srcs, L=.42, r=1, k=.42, d=2.2, sub=(.6, 130, 46, .09), air=.5, lo=45, hi=15000):
    x = np.zeros((int(L * SR), 2))
    for n, i, v, q in srcs: y = norm(rate(cut(n, i, 0, L * r * q + .01), r * q)); x = add(x, y, v)[:int(L * SR)]
    snap = norm(band(x, 2600)); x = norm(press(band(x, lo, hi), k)); w = x * np.exp(-np.arange(len(x)) / SR / (L * .36))[:, None]
    w = add(w, snap * np.exp(-np.arange(len(snap)) / SR / .012)[:, None], air); w = add(w, norm(band(x, 90, 420)) * np.exp(-np.arange(len(x)) / SR / .07)[:, None], .55) # chest
    w = norm(warm(norm(w), d * 1.7)); w = add(w, thump(L, *sub[1:]), sub[0] * .42); m = w.mean(1, keepdims=True); w = m + (w - m) * .8 # not too wide
    w = add(w, band(w, 2200), .55); return norm(fade(warm(norm(w), 1.5)), .95)

# What makes one weapon tell itself apart: ringing metal, a hollow tube, moving parts, a motor or a burning rocket
def T_(L): return np.arange(int(L * SR)) / SR
def two(m): return np.stack([m, m], 1)
def ring(L, hz, dec, at=0): t = T_(L); return two(sum(np.sin(2 * np.pi * f * t + i) * np.exp(-t / (dec / (1 + i * .5))) / (1 + i * .6) for i, f in enumerate(hz)) * (1 - np.exp(-t / .0008)))
def tube(x, hz, q=6, dry=.35): # a hollow resonance
    n = len(x) * 2; f = np.fft.rfftfreq(n, 1 / SR); g = np.full(len(f), dry, complex)
    for k, h in enumerate(hz): g += (1 / (1 + 1j * q * (f / h - h / np.maximum(f, 1)))) * (2.2 / (1 + k * .5))
    return np.fft.irfft(np.fft.rfft(x, n, axis=0) * g[:, None], n, axis=0)[:len(x)]
def click(hz, dec=.012, v=1): n = band(rng.standard_normal((int(.12 * SR), 2)), hz * .6, hz * 1.7); return norm(n * np.exp(-T_(.12) / dec)[:, None]) * v + ring(.12, [hz, hz * 1.52], dec * 1.6) * .3 * v
def rack(x, at, hz, v=.3, gap=.11): x = add(x, click(hz), v, at); x = add(x, click(hz * 1.35, .02), v * 1.15, at + gap); return add(x, thump(.08, 210, 120, .02), v * .6, at + gap)
def burn(L, lo, hi, up=.05, dec=.35, rough=0, turn=1): # a rocket motor: noise that opens up and goes away
    t = T_(L); n = rng.standard_normal((len(t), 2)); a = band(n, lo, hi * .35); b = band(n, lo * 2, hi); w = np.clip(t / (L * .35 * turn), 0, 1)[:, None]; e = np.clip(t / up, 0, 1) * np.exp(-np.maximum(0, t - up) / dec)
    if rough: e = e * (1 + .6 * np.sign(np.sin(2 * np.pi * rough * t)) * np.exp(-t / .4))
    return norm((norm(a) * w + norm(b) * (1 - w * .6)) * e[:, None])
def glide(L, f0, f1, dec, saw=0): t = T_(L); f = f1 + (f0 - f1) * np.exp(-t / (L * .22)); p = 2 * np.pi * np.cumsum(f) / SR; s = np.sin(p) + saw * sum(np.sin(p * k) / k for k in (2, 3, 4, 5)); return two(s * np.exp(-t / dec) * np.clip(t / .004, 0, 1))
def done(x, L=None, d=1.3): x = x[:int(L * SR)] if L else x; return norm(fade(warm(norm(x), d), .6), .95)

def ranger(i): x = shot([('X_39P', i % 2, 1, 1.06)], L=.26, sub=(.35, 190, 85, .035), lo=170, air=.7); return done(add(band(x, 150), click(3400), .22, .055), .3)
def magnum(i): x = shot([('V_27P', 0, .8, .66), ('B_24P', 0, .9, .74 + i * .02)], L=.75, sub=(.75, 118, 48, .15), d=3.2, hi=6500, air=.25); return done(add(x, ring(.5, [612, 1130], .10), .10, .004), .8, 1.6)
def tommy(i): x = shot([('S_14P', 0, 1, 1.16 + i * .03), ('R_35P', 0, .8, 1.2)], L=.13, sub=(.12, 260, 140, .02), lo=420, air=1); return done(band(tube(x, [1650, 2900], 3, .6), 380), .14)
def fourteener(i): x = shot([('D_32P', 0, 1, (1, .97, 1.03, .985)[i]), ('C_27P', (2, 6, 10, 14)[i], .35, 1)], L=.34, sub=(.6, 140, 52, .07), d=2.4); return done(add(x, ring(.22, [3150, 4720], .05), .10, .028), .36)
def switchback(i): x = shot([('P_34P', (2, 5, 8, 11)[i], 1, .80)], L=.17, sub=(.3, 180, 95, .03), hi=2600, air=.05); return done(add(tube(x, [430, 910], 4, .3), click(1500, .008), .20, .03), .19)
def avalanche(i): x = shot([('C_27P', (3, 7, 12, 16)[i], 1, .70), ('M_21P', 0, .6, .66)], L=.36, sub=(.7, 100, 44, .10), d=3.2, hi=5200, air=.2); x = add(x, click(1050, .02), .42, .05); return done(add(x, ring(.2, [840, 1290, 2210], .035), .26, .062), .40, 1.6)
def powderkeg(i): x = shot([('O_21P', 0, 1, .70), ('K_22P', 0, .9, .74 + i * .02), ('N_30P', 0, .6, .66)], L=.80, sub=(1.0, 88, 33, .20), d=3.4, hi=7800, k=.5, air=.35); x = add(x, burn(.35, 300, 3500, .004, .09), .35); return done(rack(np.vstack([x, np.zeros((int(.05 * SR), 2))]), .27, 1250, .30, .13), .85, 1.6)
def timberline(i): c = shot([('T_27P', 0, 1, 1.22), ('W_29P', 0, .5, 1.1)], L=.22, sub=(.1, 220, 120, .02), lo=700, air=1.3); b = shot([('M_21P', 0, 1, .72 + i * .015), ('W_29P', 0, .8, .8)], L=.70, sub=(.7, 96, 38, .15), d=2.6, hi=3000, air=0); return done(add(c * .85, b, 1, .060), .8)
def chinook(i): x = shot([('D_32P', 0, 1, .80 + i * .02)], L=.085, sub=(.4, 150, 78, .025), d=3, lo=120, hi=4200, air=.3); return done(tube(x, [240, 720], 2.5, .6), .09, 1.8)
def bigthompson(i): x = shot([('O_21P', 0, 1, .5), ('N_26P', 0, .7, .48)], L=.5, sub=(1.2, 80, 34, .16), hi=3200, d=2.6, air=.1); return done(add(x * .8, burn(1.5, 260, 5200, .09, .42), .75, .04), 1.5)
def hailstorm(i): x = shot([('F_47P', 0, 1, .52)], L=.24, sub=(.5, 230, 128, .06), hi=1300, d=1.6, air=0); x = add(tube(x, [168 + i * 5, 395], 9, .12), glide(.3, 330, 150, .07), .55); return done(add(x, click(900, .015), .16, .16), .34)
def alpenglow(i): t = T_(1.1); z = band(rng.standard_normal((len(t), 2)), 2500, 9000) * (np.exp(-t / .22) * (.4 + .6 * (np.sin(2 * np.pi * 61 * t) > .2)))[:, None]; x = add(glide(1.1, 3600, 95, .30, .7) * .5, norm(z), .42); return done(add(x, shot([('M_21P', 0, 1, .8)], L=.4, sub=(1.4, 170, 30, .2), d=3.2, lo=300), .7), 1.1, 1.7)
def quiet(i): return shot([('J_1', i, 1, .9), ('J_0', 1, .4, .8)], L=.22, sub=(.35, 150, 60, .03), d=1.4, air=.25, hi=6500)
def mech(i): x = shot([('M_26P', 0, 1, .52 + i * .012), ('O_21P', 0, .8, .5)], L=.24, sub=(1.0, 80, 36, .09), d=3.2, hi=4500, air=.2); return done(add(x, ring(.24, [227, 361, 742, 1180], .085), .36, .003), .26, 1.8)
def jet(i): x = shot([('C_27P', (2, 6, 10, 14)[i], 1, .58), ('B_24P', 0, .6, .6)], L=.10, sub=(.5, 125, 66, .03), d=3.6, lo=80, hi=2400, air=.05); return done(tube(x, [118, 350], 2, .5), .11, 2.4)
def mrocket(i): return done(add(thump(.3, 170, 58, .06) * .6, burn(.75, 500, 7500, .02, .20, 0, .7), .85), .75)
def jrocket(i): return done(add(burn(1.0, 180, 3000, .012, .26, 34), shot([('H_21P', 0, 1, .5)], L=.2, sub=(.8, 100, 45, .07), hi=2500, air=0), .6), .95, 1.7)
def mmissile(i): x = add(thump(.2, 260, 120, .05) * .5, click(1800, .02), .35); return done(add(x, burn(.95, 700, 9000, .22, .24, 0, 1.6) + glide(.95, 420, 1250, .5)[:int(.95 * SR)] * .10, .8, .05), 1.0)
def jmissile(i): x = add(ring(.25, [196, 523, 1310], .06) * .4, thump(.2, 120, 60, .05), .5); return done(add(x, add(burn(2.0, 90, 2600, .14, .60), burn(2.0, 1500, 8000, .10, .28), .35), .95, .20), 2.1, 1.6)
def mbomb(i): x = shot([('N_26P', 0, 1, .42)], L=.34, sub=(1.5, 150, 40, .13), hi=900, d=2, air=0); return done(add(tube(x, [96, 214], 7, .25), ring(.3, [330, 505], .08), .14), .5)
def jbomb(i): x = rack(np.zeros((int(.9 * SR), 2)), .0, 620, .9, .09); x = add(x, thump(.25, 130, 48, .07), .9, .09); t = T_(.75); w = band(rng.standard_normal((len(t), 2)), 300, 1400) * (np.sin(np.pi * t / .75) ** 2)[:, None]; return done(add(x, norm(w), .30, .15), .95)
S = {k.__name__: [k(i) for i in range(n)] for k, n in ((ranger, 2), (magnum, 3), (tommy, 4), (fourteener, 4), (switchback, 4), (avalanche, 4), (powderkeg, 3), (timberline, 3), (chinook, 4), (bigthompson, 2), (hailstorm, 3), (alpenglow, 2), (quiet, 2), (mech, 4), (jet, 4), (mrocket, 2), (jrocket, 2), (mmissile, 2), (jmissile, 2), (mbomb, 1), (jbomb, 1))}
S['tommyknocker'] = S.pop('tommy')
def tail(srcs, L, echoes, dull, k=.5, wash=.5, dec=.8): # recorded echoes, repeated by the walls around and washed together
    n = int(L * SR); x = np.zeros((n, 2))
    for s, v, r in srcs: y = rate(cut(s, 0, .06, 3.2), r); y = norm(press(y, k, 30, .003)); x = add(x, y, v)[:n]
    o = x.copy()
    for t, v, pan, hz in echoes: o = add(o, band(x[:int(1.2 * SR)], 60, hz) * np.array([1 - max(0, pan), 1 + min(0, pan)]), v, t)[:n]
    q = rng.standard_normal((n, 2)) * np.exp(-np.arange(n) / SR / dec)[:, None]; N = 2 * n; w = np.fft.irfft(np.fft.rfft(x, N, axis=0) * np.fft.rfft(q, N, axis=0), N, axis=0)[:n]; o = norm(o) + norm(w) * wash
    t = np.arange(n) / SR; o = band(o, 70, dull); o *= (np.clip(t / .035, 0, 1) * np.exp(-t / (L * .36)))[:, None]; return norm(fade(warm(norm(o), 1.6), .6), .8)
T = {
  'city': tail([('A_34P', 1, 1), ('W_24P', .8, .95)], 1.9, [(.045, .8, -.7, 6000), (.085, .7, .8, 5000), (.14, .6, -.5, 4000), (.21, .5, .6, 3200), (.33, .4, -.8, 2400), (.48, .3, .7, 1800)], 5200, wash=.55, dec=.45),
  'open': tail([('C_36P', .5, .9), ('W_24P', 1, .9), ('H_16P', .7, .9)], 2.4, [(.31, .35, .6, 2600)], 3600, wash=.35, dec=.7),
  'peaks': tail([('B_16P', 1, .85), ('M_26P', .9, .85), ('A_34P', .5, .8)], 4.2, [(.42, .7, -.8, 2600), (.78, .6, .8, 2000), (1.25, .5, -.6, 1500), (1.9, .38, .7, 1100), (2.7, .26, -.5, 850)], 3200, wash=.6, dec=1.3),
}
if __name__ == '__main__':
    out = [np.zeros((int(.1 * SR), 2))]; at = .1; J = {'v': 1, 'd': 0, 's': {}}
    out[0][:96] = .9; J['mark'] = 0 # a click at the start shows how much silence a decoder puts in front
    for n, x in [(k, x) for k, L in S.items() for x in L] + list(T.items()):
        J['s'].setdefault(n, []).append([round(at, 5), round(len(x) / SR, 4)]); p = np.zeros((int(.06 * SR), 2)); out += [x, p]; at += (len(x) + len(p)) / SR
    del J['v'], J['d'], J['mark']; y = np.concatenate(out); d = os.path.join(ROOT, 'public', 'sound'); os.makedirs(d, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '160k', os.path.join(d, 'guns.mp3')], input=y.astype(np.float32).tobytes(), check=True)
    json.dump(J['s'], open(os.path.join(ROOT, 'src', 'ui', 'shots.json'), 'w')); y.astype(np.float32).tofile('/tmp/gs/mix.raw'); print(round(at, 1), 's', os.path.getsize(os.path.join(d, 'guns.mp3')))
