"""Building footprints shared by the lidar steps and the packer, in local metres."""
from common import *
import pyarrow.parquet as pq, shapely
def load(cols=('class', 'height', 'num_floors', 'roof_shape', 'names')):
    t = pq.read_table(RAW + 'buildings.parquet', columns=[*cols, 'geometry']).to_pandas()
    g = shapely.from_wkb(t.geometry.values)
    g = shapely.transform(g, lambda c: np.column_stack(to_xz(c[:, 0], c[:, 1])))
    mp = shapely.get_type_id(g) == 6
    g[mp] = [max(x.geoms, key=lambda q: q.area) for x in g[mp]]
    a = shapely.area(g); c = shapely.get_coordinates(shapely.centroid(g))
    ok = (a > 28) & (c[:, 0] > 0) & (c[:, 1] > 0) & (c[:, 0] < TX * TILE) & (c[:, 1] < TZ * TILE)
    t = t[ok].drop(columns='geometry').reset_index(drop=True); g = g[ok]; a = a[ok]; c = c[ok]
    g = shapely.orient_polygons(shapely.polygons(shapely.get_exterior_ring(g)))
    t['area'] = a; t['cx'] = c[:, 0]; t['cz'] = c[:, 1]; t['tile'] = (c[:, 0] // TILE).astype(int) * 100 + (c[:, 1] // TILE).astype(int)
    return t, g
