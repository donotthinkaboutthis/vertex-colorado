"""Shared constants for the Vertex map pipeline. Local metres: x east, z south, origin at the north west corner."""
import math, os
import numpy as np
RAW = os.environ.get('VERTEX_RAW', os.path.expanduser('~/gis/raw/'))
WORK = os.environ.get('VERTEX_WORK', os.path.expanduser('~/gis/work/'))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'world')
LON0, LAT0 = -106.47, 39.96
MID = math.radians(39.64)
KX = 111412.84 * math.cos(MID) - 93.5 * math.cos(3 * MID)      # metres per degree of longitude
KZ = 111132.92 - 559.82 * math.cos(2 * MID) + 1.175 * math.cos(4 * MID)  # metres per degree of latitude
TILE, N = 2048, 128
TX, TZ = 80, 35
STEP = TILE / N
GX, GZ = TX * N + 1, TZ * N + 1
def to_xz(lon, lat):
    return (np.asarray(lon) - LON0) * KX, (LAT0 - np.asarray(lat)) * KZ
def to_ll(x, z):
    return np.asarray(x) / KX + LON0, LAT0 - np.asarray(z) / KZ
