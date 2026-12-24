"""Reads USGS 3DEP lidar (public domain) from the public Entwine buckets on AWS."""
import io, json, os, pickle
import numpy as np, requests
from concurrent.futures import ThreadPoolExecutor
B = 'https://usgs-lidar-public.s3.us-west-2.amazonaws.com/'
_s = None
def get(u):
    global _s
    if _s is None or _s[0] != os.getpid():
        s = requests.Session(); s.mount('https://', requests.adapters.HTTPAdapter(pool_connections=64, pool_maxsize=64, max_retries=5)); _s = (os.getpid(), s)
    for i in range(6):
        try:
            r = _s[1].get(u, timeout=60)
            if r.status_code == 200: return r.content
            if r.status_code in (403, 404): return None
        except requests.RequestException:
            if i == 5: raise
    raise IOError(u)

class EPT:
    def __init__(s, name, cache):
        s.name = name; s.file = os.path.join(cache, name + '.hier.pkl')
        s.meta = json.loads(get(B + name + '/ept.json')); s.b = s.meta['bounds']; s.h = {}; s.loaded = set()
        if os.path.exists(s.file): s.h, s.loaded = pickle.load(open(s.file, 'rb'))
    def save(s): pickle.dump((s.h, s.loaded), open(s.file, 'wb'))
    def box(s, d, x, y):
        w = (s.b[3] - s.b[0]) / 2 ** d; return s.b[0] + x * w, s.b[1] + y * w, s.b[0] + (x + 1) * w, s.b[1] + (y + 1) * w
    def walk(s, boxes, dmax):
        """Node keys down to dmax that touch any of the boxes (EPSG:3857), with their point counts."""
        boxes = np.asarray(boxes, float).reshape(-1, 4); out = []; front = [(0, 0, 0, 0)]
        while front:
            need = [k for k in front if k not in s.loaded and (s.h.get(k, 0) == -1 or k == (0, 0, 0, 0))]
            if need:
                with ThreadPoolExecutor(32) as ex:
                    for k, j in zip(need, ex.map(lambda k: json.loads(get(B + s.name + '/ept-hierarchy/%d-%d-%d-%d.json' % k)), need)):
                        s.loaded.add(k)
                        for q, v in j.items():
                            t = tuple(map(int, q.split('-')))
                            if not (t == k and v == -1): s.h[t] = v
            nx = []
            for k in front:
                n = s.h.get(k, 0)
                if n <= 0: continue
                out.append((k, n)); d, x, y, z = k
                if d >= dmax: continue
                for i in range(8):
                    c = (d + 1, x * 2 + (i & 1), y * 2 + (i >> 1 & 1), z * 2 + (i >> 2))
                    if c not in s.h: continue
                    a = s.box(*c[:3])
                    if ((a[2] >= boxes[:, 0]) & (a[0] <= boxes[:, 2]) & (a[3] >= boxes[:, 1]) & (a[1] <= boxes[:, 3])).any(): nx.append(c)
            front = nx
        return out
    def raw(s, k): return get(B + s.name + '/ept-data/%d-%d-%d-%d.laz' % k)
