// Occupied towns: name, where the base stands, where you get back on your wheels after a defeat, and how hard it is (1 to 4).
// The spots were picked from the map: open ground near the middle of town, and a road with a clear view of the base.
export const TOWNS = [
  ['Dillon', 39.62987, -106.04358, 39.62767, -106.05024, 1],
  ['Keystone', 39.60695, -105.96849, 39.60637, -105.97463, 1],
  ['Frisco', 39.57695, -106.09309, 39.57571, -106.09905, 2],
  ['Breckenridge', 39.48344, -106.04667, 39.48843, -106.04579, 3],
  ['Winter Park', 39.91854, -105.78483, 39.91413, -105.78245, 2],
  ['Georgetown', 39.70528, -105.69539, 39.71056, -105.69635, 2],
  ['Idaho Springs', 39.74306, -105.51628, 39.73994, -105.52140, 2],
  ['Evergreen', 39.63279, -105.31859, 39.63565, -105.31242, 2],
  ['Golden', 39.75466, -105.22201, 39.75828, -105.22403, 3],
  ['Denver', 39.73925, -104.98849, 39.74011, -104.98388, 4],
];
// hp: health of the base, n: how many creatures, war machines, saucers and soldiers defend it, rate: how often they attack, bite: how much a hit takes off you
export const LEVELS = [null, { hp: 15000, n: [6, 1, 2, 5], rate: .75, bite: .62 }, { hp: 21000, n: [7, 1, 3, 6], rate: .92, bite: .74 }, { hp: 28000, n: [9, 2, 3, 8], rate: 1.08, bite: .87 }, { hp: 44000, n: [12, 3, 5, 11], rate: 1.35, bite: 1 }];
