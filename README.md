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
| C | Dive (F-35) |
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
| LB, X, Y | Mech, Mustang, F-35 |
| Left stick | Walk, steer, fly |
| RT, LT | Mech: fire and aim. Mustang: gas and brake. F-35: throttle up and down |
| RB | Mech and F-35: fire. Mustang: boost |
| B | Next weapon, horn in the Mustang, back in menus |
| A | Jump jets, handbrake, climb |
| LS (press) | Sprint, boost, afterburner |
| Right stick | Look. Press to change camera |
| D-pad | Station left and right, radio down, time forward up |
| View, Menu | Map and travel, menu |

Vibration and flight stick direction are in the menu.

## Hosting

The site is static. On Cloudflare Pages use build command `npm run build` and output folder `dist`. The prebuilt map lives in `public/world` (about 87 MB in 3,750 small files).

## How the map is made

Scripts in `tools/` download the open data, then cut it into tiles. Run them in number order.

- Elevation: USGS 3DEP through AWS Terrain Tiles
- Roads, buildings, water, lifts, ski runs and places: Overture Maps, including OpenStreetMap data
- Forest and ground cover: ESA WorldCover 2021

## Credits

- (c) OpenStreetMap contributors, Overture Maps Foundation. Map data under the ODbL.
- ESA WorldCover 2021, contains modified Copernicus Sentinel data, CC BY 4.0.
- Terrain Tiles hosted on AWS, with USGS 3DEP elevation.
- Overpass font, SIL Open Font License.
- Radio streams belong to their stations: Colorado Public Radio, KUNC and The Colorado Sound.

Vehicles and landmarks are original low poly models. This is a fan project with no link to Ford, Lockheed Martin, Funselektor or the ski resorts.
