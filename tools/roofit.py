"""Turns lidar points over a footprint into a few clean roof boxes: flat, gable, hip, shed or mansard."""
import numpy as np
from numba import njit
FLAT, GABLE, HIP, SHED, DECK = 0, 1, 2, 3, 4
# a part is [kind, x0, x1, y0, y1, eave, rise, q, along]; q is the hip length or the mansard width, along = 1 when the ridge runs along y,
# kind 3 with along 0 rises towards +y, 2 towards -y, 1 towards +x, 3 towards -x
MISS, FAR, OVER = .85, 1.2, 1.1  # cost of a bare roof cell, of a wrong height, of a roof over nothing

@njit(cache=True, fastmath=True, inline='always')
def phi(k, o, x0, x1, y0, y1, q, x, y):
    if k == 0: return 0.
    if o & 1: x, y, x0, x1, y0, y1 = y, x, y0, y1, x0, x1
    b = (y1 - y0) * .5; v = abs(y - (y0 + y1) * .5)
    if k == 1: return 1 - v / b
    if k == 3: return (y - y0) / (2 * b) if o < 2 else (y1 - y) / (2 * b)
    a = (x1 - x0) * .5; u = abs(x - (x0 + x1) * .5)
    if k == 2: return min(1 - v / b, (a - u) / (b * q))
    return min(1., min(b - v, a - u) / q)

@njit(cache=True, fastmath=True)
def cells(x0, x1, y0, y1, nx, ny, s):
    return max(0, int(np.ceil(x0 / s - .5))), min(nx - 1, int(np.floor(x1 / s - .5))), max(0, int(np.ceil(y0 / s - .5))), min(ny - 1, int(np.floor(y1 / s - .5)))

@njit(cache=True, fastmath=True)
def fit(p, H, C, W, Zo, s, base_e, base_r, its):
    """best eave and rise for this outline, and how much the total cost changes by adding it"""
    k = int(p[0]); o = int(p[8]); x0, x1, y0, y1, q = p[1], p[2], p[3], p[4], p[7]; ny, nx = H.shape; i0, i1, j0, j1 = cells(x0, x1, y0, y1, nx, ny, s); e, r = base_e, base_r
    slope = 1.7 * (q if k == 4 else ((x1 - x0) if o & 1 else (y1 - y0)) * (1. if k == 3 else .5)); w0 = .45
    for it in range(its):
        a = b = c = d = f = 1e-9; g = .5 if it == 0 and e < 0 else .22
        for j in range(j0, j1 + 1):
            for i in range(i0, i1 + 1):
                if C[j, i] < 1: continue
                h = H[j, i]; t = phi(k, o, x0, x1, y0, y1, q, (i + .5) * s, (j + .5) * s); zo = Zo[j, i]
                if e >= 0:
                    z = e + r * t
                    if zo > z and zo > h - .4: continue
                    w = 1 / (1 + ((h - z) / g) ** 2)
                else: w = 1. if zo < h - .4 or zo < 0 else .05
                w *= W[j, i]; a += w; b += w * t; c += w * t * t; d += w * h; f += w * t * h
        if k == 0: e = d / a; r = 0.
        else:
            D = a * c - b * b
            if D < 1e-6 * a * a + 1e-9: e = d / a; r = 0.
            else: r = (a * f - b * d) / D; e = (d - r * b) / a
            if r < 0: r = 0.; e = d / a
            elif r > slope: r = slope; e = (d - r * b) / a
    if e < 1.6: e = 1.6
    dc = 0.
    for j in range(j0, j1 + 1):
        for i in range(i0, i1 + 1):
            m = C[j, i]; h = H[j, i]; zo = Zo[j, i]; z = e + r * phi(k, o, x0, x1, y0, y1, q, (i + .5) * s, (j + .5) * s)
            if m >= 1:
                w = W[j, i] * (1. if m == 2 else .45); was = MISS * w if zo < 0 else min(abs(h - zo), FAR) * w; z = max(z, zo); dc += min(abs(h - z), FAR) * w - (was if m == 2 or zo >= 0 else .25 * W[j, i])
            elif zo < 0: dc += W[j, i] * (1. if m == 0 else OVER if m == -1 else 1.6)
    return dc, e, r

@njit(cache=True, fastmath=True)
def paint(p, Z, s):
    k = int(p[0]); o = int(p[8]); ny, nx = Z.shape; i0, i1, j0, j1 = cells(p[1], p[2], p[3], p[4], nx, ny, s)
    for j in range(j0, j1 + 1):
        for i in range(i0, i1 + 1):
            z = p[5] + p[6] * phi(k, o, p[1], p[2], p[3], p[4], p[7], (i + .5) * s, (j + .5) * s)
            if z > Z[j, i]: Z[j, i] = z

@njit(cache=True)
def maxrect(M):
    """largest full rectangle in a mask: x0, x1, y0, y1 in cells, end exclusive"""
    ny, nx = M.shape; up = np.zeros(nx + 1, np.int32); st = np.zeros(nx + 2, np.int32); best = 0; R = (0, 0, 0, 0)
    for j in range(ny):
        for i in range(nx): up[i] = up[i] + 1 if M[j, i] else 0
        n = 0
        for i in range(nx + 1):
            h = up[i] if i < nx else 0
            while n and up[st[n - 1]] >= h:
                n -= 1; t = up[st[n]]; l = st[n - 1] + 1 if n else 0
                if t * (i - l) > best and t > 2 and i - l > 2: best = t * (i - l); R = (l, i, j + 1 - t, j + 1)
                if t == 0: break
            st[n] = i; n += 1
    return R

@njit(cache=True)
def solid(M, need):
    """drops specks and fills pin holes by counting neighbours"""
    ny, nx = M.shape; O = np.zeros_like(M)
    for j in range(ny):
        for i in range(nx):
            c = 0
            for b in range(max(0, j - 1), min(ny, j + 2)):
                for a in range(max(0, i - 1), min(nx, i + 2)): c += M[b, a]
            O[j, i] = c >= need
    return O

@njit(cache=True, fastmath=True)
def descend(p, H, C, W, Zo, s, steps, rounds):
    """moves the four sides, one at a time, for as long as that helps"""
    dc, p[5], p[6] = fit(p, H, C, W, Zo, s, -1. if p[5] < 0 else p[5], p[6], 3); q = p.copy()
    for st in steps:
        for _ in range(rounds):
            any_ = False
            for side in range(4):
                for g in (1., -1.):
                    while True:
                        q[:] = p; q[1 + side] += g * st
                        if q[2] - q[1] < 2.2 or q[4] - q[3] < 2.2: break
                        if q[0] == 4 and 2 * q[7] > min(q[2] - q[1], q[4] - q[3]) * .9: break
                        c, q[5], q[6] = fit(q, H, C, W, Zo, s, p[5], p[6], 1)
                        if c < dc - .02 * (1 + abs(dc) * .002): dc = c; p[:] = q; any_ = True
                        else: break
            if p[0] == 2 or p[0] == 4:
                for g in (1.3, .77):
                    q[:] = p; q[7] *= g
                    if q[0] == 2 and not .5 < q[7] < 2.2 or q[0] == 4 and not .8 < q[7] < .45 * min(q[2] - q[1], q[4] - q[3]): continue
                    c, q[5], q[6] = fit(q, H, C, W, Zo, s, p[5], p[6], 1)
                    if c < dc - .05: dc = c; p[:] = q; any_ = True
            if not any_: break
    return fit(p, H, C, W, Zo, s, p[5], p[6], 2)[0]

@njit(cache=True, fastmath=True)
def best_shape(R, H, C, W, Zo, s, fine):
    x0, x1, y0, y1 = R; w = x1 - x0; d = y1 - y0; B = np.zeros((9, 9)); cs = np.zeros(9); n = 0; area = w * d / (s * s)
    for k, o in ((0, 0), (1, 0), (1, 1), (2, 0 if w >= d else 1), (4, 0), (3, 0), (3, 2), (3, 1), (3, 3)):
        p = B[n]; p[0] = k; p[1] = x0; p[2] = x1; p[3] = y0; p[4] = y1; p[5] = -1; p[7] = 1. if k == 2 else min(2.2, .3 * min(w, d)); p[8] = o
        if k == 4 and min(w, d) < 7: cs[n] = 1e9; n += 1; continue
        c, p[5], p[6] = fit(p, H, C, W, Zo, s, -1., 0., 3); cs[n] = c + area * (0. if k == 0 else .012 if k < 3 else .035 if k == 4 or not fine else .11); n += 1
    a = np.argsort(cs); bc = 1e9; bp = B[a[0]].copy()
    for t in range(2 if not fine else 3):
        p = B[a[t]].copy()
        if cs[a[t]] > 1e8 or t and cs[a[t]] > cs[a[0]] + .12 * area: continue
        c = descend(p, H, C, W, Zo, s, np.array([4 * s, 2 * s, s]) if fine else np.array([3 * s, s]), 4); k = p[0]; ar = (p[2] - p[1]) * (p[4] - p[3]) / (s * s); c += ar * (0. if k == 0 else .012 if k < 3 else .035 if k == 4 or not fine else .11)
        if c < bc: bc = c; bp = p
    return bc, bp

@njit(cache=True, fastmath=True)
def total(H, C, W, Z):
    t = 0.; n = 0.
    for j in range(H.shape[0]):
        for i in range(H.shape[1]):
            m = C[j, i]; z = Z[j, i]; w = W[j, i]
            if m == 2: n += w; t += w * (MISS if z < 0 else min(abs(H[j, i] - z), FAR))
            elif m == 1: t += w * (.25 if z < 0 else min(abs(H[j, i] - z), FAR) * .45)
            elif z >= 0: t += w * (1. if m == 0 else OVER if m == -1 else 1.6)
    return t, n

@njit(cache=True, fastmath=True)
def roof(H, C, W, s, most, lam):
    """returns the parts, the cost per roof cell before and after"""
    ny, nx = H.shape; P = np.zeros((most, 9)); n = 0; Z = np.full((ny, nx), -1.); E, N = total(H, C, W, Z); E0 = E
    if N < 12: return P[:0], 1., 1.
    for it in range(most + 2):
        if n >= most: break
        bc = 1e9; bp = np.zeros(9); M = np.zeros((ny, nx), np.uint8); cand = 2 if n == 0 else 1
        for t in range(cand):
            if n == 0:
                th = 0.
                if t == 1: v = np.sort(H.ravel()[C.ravel() == 2]); th = v[int(len(v) * .5)] - .12 * (v[int(len(v) * .95)])
                for j in range(ny):
                    for i in range(nx): M[j, i] = C[j, i] == 2 and H[j, i] > th
                S = solid(M, 5)
            else:
                for j in range(ny):
                    for i in range(nx): M[j, i] = C[j, i] == 2 and (Z[j, i] < 0 or H[j, i] - Z[j, i] > .5)
                S = solid(M, 6)
            R = maxrect(S)
            if (R[1] - R[0]) * (R[3] - R[2]) * s * s < 4.5: continue
            c, p = best_shape((R[0] * s, R[1] * s, R[2] * s, R[3] * s), H, C, W, Z, s, n == 0)
            if c < bc: bc = c; bp = p
        if bc > -lam - .012 * N: break
        P[n] = bp; n += 1; Z[:] = -1.
        for k in range(n): paint(P[k], Z, s)
        if n > 1:
            for k in range(n - 1): # let the older parts give way
                Zo = np.full((ny, nx), -1.)
                for l in range(n):
                    if l != k: paint(P[l], Zo, s)
                descend(P[k], H, C, W, Zo, s, np.array([s]), 2)
            Z[:] = -1.
            for k in range(n): paint(P[k], Z, s)
        E = total(H, C, W, Z)[0]
    k = 0
    while k < n and n > 1: # does every part still earn its place?
        Zo = np.full((ny, nx), -1.)
        for l in range(n):
            if l != k: paint(P[l], Zo, s)
        if total(H, C, W, Zo)[0] - E < lam + .008 * N:
            for l in range(k, n - 1): P[l] = P[l + 1]
            n -= 1; E = total(H, C, W, Zo)[0]
        else: k += 1
    return P[:n], E0 / N, E / N

@njit(cache=True)
def grid(x, y, h, last, own, s, rank=.5):
    """height and kind of every cell. own: 2 footprint, 1 rim beside it, -2 a neighbour. Gaps inside the footprint are filled from the cells around them."""
    ny, nx = own.shape; n = np.zeros((ny, nx), np.int32); lst = np.zeros((ny, nx, 16), np.float32)
    for k in range(len(x)):
        i = int(x[k] / s); j = int(y[k] / s)
        if x[k] < 0 or y[k] < 0 or i >= nx or j >= ny or not last[k]: continue
        if n[j, i] < 16: lst[j, i, n[j, i]] = h[k]; n[j, i] += 1
    H = np.full((ny, nx), -99.); C = np.zeros((ny, nx), np.int8); W = np.zeros((ny, nx), np.float32); known = 0
    for j in range(ny):
        for i in range(nx):
            if n[j, i]: v = np.sort(lst[j, i, :n[j, i]]); H[j, i] = v[int((n[j, i] - 1) * rank)]; W[j, i] = 1.; known += own[j, i] == 2
    for r in range(8):
        G = H.copy(); left = 0
        for j in range(ny):
            for i in range(nx):
                if H[j, i] > -90 or own[j, i] != 2: continue
                a = l = 0.; c = d = 0
                for b in range(max(0, j - 1), min(ny, j + 2)):
                    for e in range(max(0, i - 1), min(nx, i + 2)):
                        if H[b, e] < -90 or own[b, e] == -2: continue
                        if H[b, e] < 1.8: d += 1; l += H[b, e]
                        else: c += 1 if own[b, e] < 2 else 2; a += H[b, e] * (1 if own[b, e] < 2 else 2)
                if c + d == 0: left += 1; continue
                G[j, i] = a / c if c > d else l / d; W[j, i] = .55
        H = G
        if not left: break
    for j in range(ny):
        for i in range(nx):
            q = own[j, i]; h_ = H[j, i]
            if q == -2: C[j, i] = -2; W[j, i] = 1.
            elif h_ < -90: C[j, i] = 0; H[j, i] = 0.; W[j, i] = .12
            elif h_ < 1.8: C[j, i] = -1; W[j, i] = max(W[j, i], .7)
            else: C[j, i] = 2 if q == 2 else 1 if q == 1 else -1
            if q == 0 and C[j, i] == 0: C[j, i] = -1; W[j, i] = .8
    return H, C, W, known
