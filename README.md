# Vertex Colorado

An open world exploration game in the browser. You are a mech that turns into a '67 Mustang and an F-35, free to roam a 1:1 scale map of Denver, the I-70 corridor and Summit County, Colorado.

## Play locally

```
npm install
npm run dev
```

Needs Node 20 or newer and a browser with WebGL2. `npm run build` writes the site to `dist`.

## Controls

| Key | Action |
| --- | --- |
| 1, 2, 3 or F | Mech, Mustang, F-35 |
| W A S D | Move, steer, bank |
| Shift | Sprint or boost |
| Space | Jump jets, handbrake, climb |
| C | Dive (F-35), look behind (Mustang) |
| Left mouse or G | Fire (mech, F-35) |
| Right mouse | Aim |
| Z, X or 4 to 8 | Change weapon: guns, rockets, missiles, bombs, laser |
| M | Map and travel |
| R, Q, E | Radio on or off, previous and next station |
| V, T, H, P | Camera, time of day, horn, photo |
| Esc | Menu |

### Xbox controller

Plug in or pair the controller, then press any button.

| Control | Action |
| --- | --- |
| D-pad left, up, right | Mech, Mustang, F-35 |
| D-pad down | Choose a radio station |
| Left stick | Walk, steer, fly |
| RT, LT | Mech: fire and aim. Mustang: gas and brake. F-35: throttle up and down |
| RB | Mech and F-35: fire. Mustang: handbrake |
| X, B | Weapon before, next weapon. In the Mustang, look behind and horn. In menus, B goes back |
| A | Jump jets, handbrake, climb |
| LB | Sprint, boost, afterburner. Pressing the left stick does the same, but in the Mustang it is the horn |
| Y | Next radio station, hold it to move time forward |
| Right stick | Look. Press to change camera |
| View, Menu | Map and travel, menu |

To drift in the Mustang, turn in, tap the handbrake (RB, A or Space) and stay on the gas. Steering sets the angle of the slide, letting go straightens the car.

Vibration and flight stick direction are in the menu, and so are separate volumes for effects and for engine and wind.

## Alien invasion

Ten towns start with an alien base: Dillon, Keystone, Frisco, Breckenridge, Winter Park, Georgetown, Idaho Springs, Evergreen, Golden and downtown Denver. A green beam stands over each of them, and the map shows them too. Destroy the base to free the town.

- Creatures on the ground hunt people, leap at you and spit.
- Three legged war machines grab people with their tentacles, stomp and fire a heat ray.
- Saucers beam people up, circle you, chase the F-35 and can lift the mech or the Mustang.
- The base throws orbs that follow you, strikes with tentacles when you are close, and sends out replacements.

You have 100 health in every form. It comes back after five seconds without a hit, and a little with every alien you destroy. At zero you are rebuilt on a road outside the town and the base keeps its damage. Every creature, egg, war machine and saucer you destroy weakens the base, so the Mustang can fight by running them over. Free towns are saved in the browser. The menu can switch the aliens off or bring them back.

The code is in `src/alien`: `towns.js` has the places and how hard each one is.

## Building destruction

Own code in `src/destruction`, no physics library:

- `grid.js`: every building that is hit becomes a grid of blocks. A block falls when nothing carries it: its floor may reach out two blocks over a gap, and a storey with less than 42 percent of its strength left drops everything above it.
- `ruins.js`: swaps a destroyed block for its chunks, lets unsupported parts fall and tip as one piece that breaks up from the bottom, spawns dust and shake, and remembers the damage when you leave and come back.
- `shards.js`: the ready-made chunks. Walls and floors are cut once at load, a block becomes 8 to 15 of them, and all chunks are one draw call.
- `pool.js`: at most 150 chunks at once. They sleep below 0.35 m/s, shrink and get reused after 4 seconds. The numbers are at the top of the file.

## Hosting

The site is static. On Cloudflare Pages use build command `npm run build` and output folder `dist`. The prebuilt map lives in `public/world` (about 135 MB in 3,800 small files, the largest is 200 KB).

## How the map is made

Scripts in `tools/` download the open data, then cut it into tiles. Run them in number order. Steps 04 to 08 take folders, for example:

```
python3 tools/04_lidar.py ~/gis/lidar/
python3 tools/05_roofs.py ~/gis/lidar/ ~/gis/roof/
python3 tools/06_trees.py ~/gis/lidar/ ~/gis/roof/
python3 tools/08_ground.py ~/gis/lidar/ ~/gis/roof/ ~/gis/ground/
```

- Elevation: USGS 3DEP through [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)
- Roads, buildings, water, lifts, ski runs and places: [Overture Maps](https://overturemaps.org), including OpenStreetMap data
- Roof shapes, building heights and single trees: laser surveys from the [USGS 3DEP lidar collection](https://registry.opendata.aws/usgs-lidar/)
- Ground colors: [Sentinel-2](https://registry.opendata.aws/sentinel-2-l2a-cogs/) satellite pictures from late summer 2023, simplified until they look painted
- Forest and ground cover: ESA WorldCover 2021

All of it is free to use and needs no key. The laser points become clean, simple roofs (gable, hip, flat with steps), so the city keeps its cartoon look.

## Credits

- (c) OpenStreetMap contributors, Overture Maps Foundation. Map data under the ODbL.
- ESA WorldCover 2021, contains modified Copernicus Sentinel data, CC BY 4.0.
- Terrain Tiles hosted on AWS, with USGS 3DEP elevation. Lidar by the U.S. Geological Survey, public domain.
- Contains modified Copernicus Sentinel data 2023.
- Overpass font, SIL Open Font License.
- Radio streams belong to their stations: Colorado Public Radio, KUNC and The Colorado Sound.

Vehicles and landmarks are original low poly models. This is a fan project with no link to Ford, Lockheed Martin, Funselektor or the ski resorts.
