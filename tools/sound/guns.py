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

BIG = (.85, 120, 38, .13); MID = (.65, 135, 45, .09); SML = (.55, 160, 58, .06); FAST = (.5, 120, 52, .035)
S = {
  'ranger': [([('X_39P', i, 1, q), ('A_42P', 0, .5, 1.05)], dict(L=.36, sub=SML)) for i, q in ((0, 1), (0, 1.03), (1, .97))],
  'magnum': [([('V_27P', 0, 1, .82 * q), ('L_23P', 0, .8, .9 * q)], dict(L=.55, sub=BIG, d=2.8)) for q in (1, .96, 1.04)],
  'tommyknocker': [([('G_35P', i, 1, 1.06), ('X_39P', 0, .4, 1.1)], dict(L=.20, sub=(.45, 160, 62, .04))) for i in (3, 7, 11, 15)],
  'fourteener': [([('D_32P', 0, 1, q), ('C_27P', i, .55, 1)], dict(L=.34, sub=MID, d=2.5)) for i, q in ((2, 1), (6, .97), (10, 1.03), (14, .985))],
  'switchback': [([('P_34P', i, 1, .92), ('G_35P', i + 4, .6, 1)], dict(L=.22, sub=(.5, 150, 58, .045))) for i in (2, 5, 8, 11)],
  'avalanche': [([('C_27P', i, 1, .88), ('M_21P', 0, .7, q)], dict(L=.40, sub=(.8, 125, 42, .10), d=2.8)) for i, q in ((3, .9), (7, .87), (12, .93), (16, .9))],
  'powderkeg': [([('O_21P', 0, 1, .84 * q), ('K_22P', 0, .8, .9 * q), ('N_30P', 0, .5, .8)], dict(L=.62, sub=(1, 110, 36, .15), d=3.0)) for q in (1, .96, 1.04)],
  'timberline': [([('M_21P', 0, 1, .9 * q), ('W_29P', 0, .7, .95), ('T_27P', 0, .5, 1)], dict(L=.60, sub=BIG, d=2.8, air=.7)) for q in (1, .97, 1.03)],
  'chinook': [([('D_32P', 0, 1, q), ('C_27P', i, .6, .9)], dict(L=.12, sub=FAST, d=2.6)) for i, q in ((3, .9), (6, .93), (9, .87), (12, .91), (15, .95))],
  'launch': [([('O_21P', 0, 1, .55 * q), ('N_26P', 0, .7, .5)], dict(L=.70, sub=(1, 95, 32, .18), hi=5200, d=2.6, air=.2)) for q in (1, .95)],
  'rail': [([('M_21P', 0, 1, .7), ('B_24P', 0, .8, .62)], dict(L=.80, sub=(1, 150, 28, .22), d=3.2, air=.8))],
  'quiet': [([('J_1', i, 1, .9), ('J_0', 1, .4, .8)], dict(L=.22, sub=(.35, 150, 60, .03), d=1.4, air=.25, hi=6500)) for i in (0, 1)],
  'mech': [([('M_26P', 0, 1, .62 * q), ('O_21P', 0, .8, .6 * q)], dict(L=.24, sub=(.9, 110, 40, .07), d=3)) for q in (1, .95, 1.05, .98)],
  'jet': [([('C_27P', i, 1, .7), ('B_24P', 0, .7, .66 * q)], dict(L=.15, sub=(.8, 105, 46, .05), d=3.2)) for i, q in ((2, 1), (6, .95), (10, 1.05), (14, .98))],
}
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
    for n, x in [(k, shot(a, **o)) for k, L in S.items() for a, o in L] + list(T.items()):
        J['s'].setdefault(n, []).append([round(at, 5), round(len(x) / SR, 4)]); p = np.zeros((int(.06 * SR), 2)); out += [x, p]; at += (len(x) + len(p)) / SR
    del J['v'], J['d'], J['mark']; y = np.concatenate(out); d = os.path.join(ROOT, 'public', 'sound'); os.makedirs(d, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '160k', os.path.join(d, 'guns.mp3')], input=y.astype(np.float32).tobytes(), check=True)
    json.dump(J['s'], open(os.path.join(ROOT, 'src', 'ui', 'shots.json'), 'w')); y.astype(np.float32).tofile('/tmp/gs/mix.raw'); print(round(at, 1), 's', os.path.getsize(os.path.join(d, 'guns.mp3')))
