"""Simplified interstate and highway lines for the full map view."""
from common import *
import pickle, json, shapely
R = pickle.load(open(WORK + 'roads.pkl', 'rb')); out = []
for ks, tol in ((0,), 60), ((2, 3), 60):
    g = [shapely.linestrings(r[3][:, :2]) for L in R.values() for r in L if r[0] in ks]
    m = shapely.line_merge(shapely.multilinestrings(g)); m = shapely.simplify(m, tol)
    for l in m.geoms:
        if l.length > 300: out.append(dict(k=int(ks[0] > 0), p=np.round(shapely.get_coordinates(l)).astype(int).ravel().tolist()))
json.dump(out, open(OUT + '/highways.json', 'w'), separators=(',', ':')); print(len(out), os.path.getsize(OUT + '/highways.json')/1e3, 'KB')
