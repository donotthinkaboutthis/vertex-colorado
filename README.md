# Vertex Colorado

An open world exploration game in the browser. You are Johnny, who can climb into anything: a mech that turns into a '67 Mustang and an F-35, or any car and truck on the road. Free to roam a 1:1 scale map of Denver, the I-70 corridor and Summit County, Colorado.

## Play locally

```
npm install
npm run dev
```

Needs Node 20 or newer and a browser with WebGL2. `npm run build` writes the site to `dist`.

## Controls

### On foot

| Keyboard and mouse | Xbox controller | Action |
| --- | --- | --- |
| W A S D, Shift | Left stick, press it | Walk, sprint |
| Space | A | Jump. In the air: open the parachute |
| C | B | Crouch, or slide while sprinting |
| F or E | Y | Get in or out of any vehicle, jump out in the air |
| 4, 5, 6 | D-pad left, up, right | Call the mech, Mustang or F-35 to you |
| Left mouse, right mouse | RT, LT | Fire, aim |
| 1, 2, 3 or wheel | LB | Pistol, main gun, special gun |
| R | X | Reload |
| G, Q | RB | Grenade, punch (RB punches when something is close) |
| B | Hold LB | Loadout |
| V | Press the right stick | First or third person |

### In a vehicle

| Key | Action |
| --- | --- |
| F | Get out |
| 1, 2, 3 | Mech, Mustang, F-35 |
| W A S D | Move, steer, bank |
| Shift | Sprint or boost |
| Space | Jump jets, handbrake, climb |
| C | Dive (F-35), look behind (Mustang) |
| Left mouse or G, right mouse | Fire, aim (mech, F-35) |
| Z, X or 4 to 8 | Change weapon: guns, rockets, missiles, bombs, laser |
| V | Camera: near, far, first person |

Everywhere: M map and travel, N radio, T time of day, H horn, P photo, Esc menu.

| Controller | Action |
| --- | --- |
| Y | Get out |
| D-pad left, up, right | Mech, Mustang, F-35 |
| D-pad down | Radio, hold it to move time forward |
| Left stick | Walk, steer, fly |
| RT, LT | Mech: fire and aim. Mustang: gas and brake. F-35: throttle up and down |
| RB | Mech and F-35: fire. Mustang: handbrake |
| X, B | Weapon before, next weapon. In the Mustang, look behind and horn. In menus, B goes back |
| A | Jump jets, handbrake, climb |
| LB | Sprint, boost, afterburner |
| Right stick | Look. Press to change camera |
| View, Menu | Map and travel, menu |

To drift in the Mustang, turn in, tap the handbrake (RB, A or Space) and stay on the gas. Steering sets the angle of the slide, letting go straightens the car.

Vibration and flight stick direction are in the menu, and so are separate volumes for effects and for engine and wind.

## Alien invasion

Ten towns start with an alien base: Dillon, Keystone, Frisco, Breckenridge, Winter Park, Georgetown, Idaho Springs, Evergreen, Golden and downtown Denver. A green beam stands over each of them, and the map shows them too. Destroy the base to free the town.

- Soldiers on two legs keep their distance and fire in bursts. Every head, arm and leg is hit on its own and comes off: without a head they drop, without the right arm they lose the gun and use claws, without a leg they crawl.
- Creatures on the ground hunt people, leap at you and spit.
- Three legged war machines grab people with their tentacles, stomp and fire a heat ray.
- Saucers beam people up, circle you, chase the F-35 and can lift the mech or the Mustang.
- The base throws orbs that follow you, strikes with tentacles when you are close, and sends out replacements.

You have 100 health in every form. It comes back after five seconds without a hit, and a little with every alien you destroy. At zero you are rebuilt on a road outside the town and the base keeps its damage. Every creature, egg, war machine and saucer you destroy weakens the base, so the Mustang can fight by running them over. Free towns are saved in the browser. The menu can switch the aliens off or bring them back.

The code is in `src/alien`: `towns.js` has the places and how hard each one is.

Gangs roam everywhere else. Every minute or so a small group climbs out of the ground ahead of you, wanders from shop to shop and shoots at cars, people and you. Wiping out a gang gives you health back. The code is in `src/alien/gangs.js`.

## Towns, people and animals

- `src/town/town.js` and `shapes.js`: real shops, gas stations, bus stops, benches, campsites and viewpoints at their real locations. Names are plain painted signs, no logos. Gas pumps explode.
- `src/town/acts.js` and `goods.js`: what people do there. They fill up the car, push shopping carts, sit in cafes, walk dogs, cycle, jog, sweep, wash windows, grill, picnic, throw frisbees, fish, camp and ride horses. When something scares them they drop everything and run.
- `src/wild`: 121 kinds of animals, each with its own shape, gait and habits. `kinds.js` lists them with the zones they live in: forest, alpine, mountain meadow, prairie, water, ranch and town. In towns there are only town animals, such as raccoons, squirrels and pigeons.

## Guns

Twelve guns in `src/foot/guns.js`, three pistols, five main guns and four special guns. Each one has its own sight, barrel, magazine, grip and color, saved in the browser. `src/foot/frame.js` holds where each gun sits on screen and how it moves, `src/foot/hands.js` closes the fingers around it.

## Graphics

All of it is made by the game itself, nothing is downloaded. In `src/render`:

- `detail.js`: normal, roughness and height maps for asphalt, soil, rock, plaster, snow, brick, metal and cloth, painted from noise at the start.
- `env.js`: the sky as an HDR picture that follows the time of day. It lights shiny surfaces and shows in windows, cars and water.
- `light.js`: shadows that are sharp where things touch and soft further away, sun glints, and light that shines through leaves, grass, skin and snow.
- `post.js`: ambient occlusion, light shafts, mirrored lakes, haze, clouds, bloom, motion blur and the color looks.
- `air.js`: haze that thins with height, mist that lies in the valleys, cloud shadows and wind. All shaders read the same numbers.
- `weather.js`: clear, big clouds, valley mist, storm and after the storm. Each kind is one line of numbers, and the game glides between them.
- `sky.js`: the colors and strength of sun and shade for each height of the sun, from night over blue hour and golden hour to noon.
- `motes.js`: leaves, snow, dust and fireflies.

The menu has the weather, the graphics level, six color looks and a switch for motion blur. "Fast" turns most of it off, and the game lowers the resolution by itself when it runs slowly.

## Building destruction

Own code in `src/destruction`, no physics library:

- `grid.js`: every building that is hit becomes a grid of blocks. A block falls when nothing carries it: its floor may reach out two blocks over a gap, and a storey with less than 42 percent of its strength left drops everything above it.
- `ruins.js`: swaps a destroyed block for its chunks, lets unsupported parts fall and tip as one piece that breaks up from the bottom, spawns dust and shake, and remembers the damage when you leave and come back.
- `shards.js`: the ready-made chunks. Walls and floors are cut once at load, a block becomes 8 to 15 of them, and all chunks are one draw call.
- `pool.js`: at most 150 chunks at once. They sleep below 0.35 m/s, shrink and get reused after 4 seconds. The numbers are at the top of the file.

## The look

Real light on a painted world: strong warm sun, cool blue shade, mist and sun shafts, on simple shapes with painted surfaces. `src/render/clouds.js` paints heaped clouds with volume, `src/world/leaves.js` builds trees out of leaf clumps, and `src/render/post.js` lays brush strokes over everything further than arm's length, so hands and guns stay sharp.

- `src/people`: Johnny and everybody on the street. The graphics card bends the bodies, `folk.js` decides how they react when something hits them, `bones.js` lets them fall.
- `src/render/dent.js` and `src/player/damage.js`: crash damage. Up to four dents per vehicle, scraped paint, cracked glass, broken lamps and parts that come loose. Changing shape repairs your own machine.
- `tools/models`: the scripts that build the F-35, the Mustang, the mech, the traffic, the guns, the gloves and the aliens. `hands.py` sculpts the gloves and sleeves, `bake.py` paints the shading and worn edges of the guns. They need Blender as a Python module, for example `python tools/models/jet.py public/models/jet.bin`.
- `tools/sound/guns.py`: mixes the gunfire in `public/sound/guns.mp3` from the Free Firearm Sound Library (CC0) by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney. `src/ui/shots.js` plays it, with an echo for the city, open country or the mountains.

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
- Shops, gas stations, benches, campsites and viewpoints: Overture Maps places and OpenStreetMap, packed by steps 13 and 14 into `public/world/places.bin.gz`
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

- Bodies and movements of Johnny and the people on the street: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), MIT license, repainted for this game. The license text is in `public/people/LICENSE.txt`.

Vehicles, guns, aliens and landmarks are original models. This is a fan project with no link to Ford, Lockheed Martin, Funselektor or the ski resorts.
