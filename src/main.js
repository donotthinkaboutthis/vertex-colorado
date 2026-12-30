import './ui/style.css';
import * as THREE from 'three';
import { Engine, S, setTime, U } from './engine.js';
import { Player, FORMS, NAMES } from './player/player.js';
import { FX } from './player/fx.js';
import { paintU } from './player/build.js';
import { Props } from './world/props.js';
import { Life } from './life/life.js';
import { Sound } from './ui/audio.js';
import { Radio, STATIONS } from './ui/radio.js';
import { MapUI } from './ui/map.js';
import { Pad, B } from './ui/pad.js';
import { PLACES, FINDS } from './ui/places.js';
import { Arms, WEAPONS } from './combat/arms.js';
import { Hud } from './combat/hud.js';
import { Invasion } from './alien/invasion.js';
const $ = (s) => document.querySelector(s), store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('vertex.' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('vertex.' + k, JSON.stringify(v)); } catch {} } };
const Qp = new URLSearchParams(location.search);
let quality = +(Qp.get('q') ?? store.get('q', 1)), hours = store.get('time', 17.2), season = store.get('season', 'autumn'), placeI = store.get('place', 0), playing = false, photo = false, open = null; if (!PLACES[placeI]) placeI = 0;
const eng = new Engine($('#c'), quality), sound = new Sound(), fx = new FX(eng), found = new Set(store.get('found', []));
let pad, pl, props, life, arms, inv, map, radio, told = false, last = performance.now(), hudT = 0, acc = [], sunK = 1, spin = 0;
const input = { x: 0, y: 0, gas: 0, stop: 0, p: 0, up: false, down: false, boost: false, brake: false, back: false, fire: false, aim: false, mx: 0, my: 0, wheel: 0 }, keys = new Set();

// ---- settings ----------------------------------------------------------------
const SEASONS = { summer: { snow: 4350, aut: 0 }, autumn: { snow: 3680, aut: 1 }, winter: { snow: 2150, aut: .35 } };
function applySeason() { const s = SEASONS[season]; U.uSnow.value = s.snow; U.uAutumn.value = s.aut; }
const PAINTS = ['#c22a22', '#1f4f8f', '#23523a', '#e0a020', '#2b2c31', '#e8e4da'];
function paint(c) { paintU.uPaint.value.set(c); store.set('paint', c); document.querySelectorAll('.sw button').forEach((b) => b.classList.toggle('on', b.dataset.c === c)); }

// ---- travel ------------------------------------------------------------------
const ll = (la, lo) => { const M = eng.world.meta; return [(lo - M.lon0) * M.kx, (M.lat0 - la) * M.kz]; };
let going = null;
function travel(x, z, yaw, form, label, snap = 90, say = '') { const g = inv.gate(x, z, form || pl.form); if (g) [x, z, yaw] = g; life.reset(); // never right under an alien base
  arms.air = []; arms.later = []; pl.teleport(x, z, yaw, form); eng.abs.set(x, eng.world.heightAt(x, z) + 30, z); eng.recentre(eng.abs); going = { x, z, snap, form: pl.form, t: performance.now(), label }; $('#fade').textContent = say || (label ? 'Heading to ' + label : 'Travelling'); $('#fade').classList.remove('hide'); showForm(); }
function arrive() { // wait for the ground, then line the car up with the nearest road
  const w = eng.world, g = going; if (!w.ready(g.x, g.z) && performance.now() - g.t < 15000 || !w.tileAt(g.x, g.z)) return; let { x, z } = g; if (pl.form !== 'jet') { let r = null; for (const e of [10, 30, 60, g.snap, 200]) if ((r = near(x, z, e))) break; if (r) { const s = -Math.sin(pl.yaw) * r.dx - Math.cos(pl.yaw) * r.dz >= 0 || r.flags & 4 ? 1 : -1, o = r.flags & 4 ? 0 : r.hw * .45; pl.yaw = Math.atan2(-r.dx * s, -r.dz * s); pl.pos.set(r.cx - r.dz * s * o, r.y, r.cz + r.dx * s * o); pl.cam.yaw = pl.yaw; } }
  pl.settle(); if (pl.form === 'jet') { pl.pos.y += 160; pl.throttle = .5; pl.hover = 0; pl.forward(pl.vel).multiplyScalar(130); } going = null; $('#fade').classList.add('hide'); inv.arrived(); if (playing) toast(place()[0], place()[1]);
  if (playing && !told && inv.on && inv.left.length) { told = true; setTimeout(() => { const [t] = inv.near(); if (t && !t.met && !going) toast('Alien invasion', `${inv.left.length} ${inv.left.length > 1 ? 'towns are' : 'town is'} occupied. Follow the green beam to ${t.name}, ${way(t)}`, 7500); }, 4300); }
}
function near(x, z, R) { const w = eng.world; let b = null, d = 1e9; for (let a = 0; a < 24; a++) for (const f of [0, .35, .7, 1]) { const X = x + Math.cos(a / 24 * 6.283) * R * f, Z = z + Math.sin(a / 24 * 6.283) * R * f, r = w.roadAt(X, Z, w.heightAt(X, Z) + 1.5, 6); if (!r || r.kind > 7 || r.flags & 3) continue; const q = Math.hypot(r.cx - x, r.cz - z) + (r.kind > 6 ? 90 : r.kind > 5 ? 20 : r.kind === 1 ? 30 : 0); if (q < d) { d = q; b = r; } } return b; }

// ---- interface ---------------------------------------------------------------
let toastT; function toast(a, b = '', ms = 3600) { const t = $('#toast'); t.querySelector('b').textContent = a; t.querySelector('span').textContent = b; t.classList.remove('hide'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hide'), ms); }
let tipT; function tip(s, ms = 6500) { const t = $('#tip'); t.textContent = s; t.classList.remove('hide'); clearTimeout(tipT); tipT = setTimeout(() => t.classList.add('hide'), ms); }
// ---- the invasion ------------------------------------------------------------
const way = (t) => { const x = t.x - pl.pos.x, z = t.z - pl.pos.z, d = Math.hypot(x, z) / 1609.34; return `${d < 10 ? d.toFixed(1) : Math.round(d)} miles ${['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(Math.atan2(x, -z) / (Math.PI / 4) + 8) % 8]}`; };
const WAR = {
  save: (s) => { store.set('aliens', s); warUI(); },
  met: (t) => { toast(`${t.name} is occupied`, 'Destroy the alien base to free the town', 5500); tip(pl.form === 'car' ? 'Run over the creatures and the glowing eggs, or transform to fight back' : 'Every alien you destroy weakens the base. Stay out of the fire for five seconds and you repair', 9000); },
  lost: (t) => toast('Destroyed', t ? `Rebuilding outside ${t.name}. The base keeps its damage` : 'Rebuilding', 2600),
  back: (t) => { if (!t) return travel(pl.pos.x, pl.pos.z, pl.yaw, pl.form); const [x, z] = t.free ? t.gate : [t.x, t.z]; travel(x, z, pl.yaw, pl.form, '', 90, 'Rebuilding outside ' + t.name); },
  freed: (t, k, n, q) => { toast(`${t.name} is free`, k === n ? 'That was the last one. Every town is free' : `${k} of ${n} towns. Next: ${q.name}, ${way(q)}`, 8500); if (k === n) tip('Bring the aliens back from the menu whenever you like', 14000); },
};
function warUI() { const n = inv.towns.length, L = inv.left, k = n - L.length; $('#aliens').checked = inv.on; $('#again').classList.toggle('hide', !k || !inv.on); $('.war').textContent = !inv.on ? 'The towns are quiet and nothing attacks you.' : !L.length ? `You freed all ${n} towns.` : `${k ? `You freed ${k} of ${n} towns.` : `${n} towns are occupied.`} A green beam stands over every alien base. Destroy the base to free the town. Your health comes back when nothing hits you for five seconds. Still occupied: ${L.map((t) => t.name).join(', ')}.`;
  document.querySelectorAll('.pl button').forEach((b, i) => { const [x, z] = ll(PLACES[i][1], PLACES[i][2]), on = inv.on && L.some((t) => Math.hypot(t.x - x, t.z - z) < 900), e = b.querySelector('em'); if (on && !e) { const m = document.createElement('em'); m.textContent = 'Occupied'; b.firstChild.append(m); } else if (!on && e) e.remove(); }); }
const TIPS = { car: 'W A S D to drive, Shift to boost. To drift, turn in, tap Space and stay on the gas', mech: 'Click to fire, right click to aim, Z and X change weapon. Space fires the jump jets', jet: 'W and S set the throttle, A and D bank. Click to fire, Z and X change weapon' }, tipped = new Set(store.get('tips4', []));
const PADTIPS = { car: 'RT gas, LT brake, LB boost. To drift, turn in, tap RB and stay on the gas', mech: 'RT fires, LT aims, X and B change weapon, A fires the jump jets, LB sprints', jet: 'RT and LT set the throttle, RB fires, X and B change weapon, LB lights the afterburner' }, HOW = { true: '. The D-pad changes vehicle', false: '. Press 1, 2 or 3 to transform' }, tipFor = (f, how) => (pad.active ? PADTIPS : TIPS)[f] + (how ? HOW[pad.active] : '');
function setForm(f) { if (inv.down <= 0 && pl.transform(f)) { showForm(); const k = (pad.active ? 'pad ' : '') + f; if (!tipped.has(k)) { tipped.add(k); store.set('tips4', [...tipped]); tip(tipFor(f)); } } }
function showForm() { document.querySelectorAll('#forms button').forEach((b) => { b.classList.toggle('on', b.dataset.f === pl.form); b.setAttribute('aria-pressed', b.dataset.f === pl.form); }); arms.hud.show(arms.form, arms.now); }
function place() { const M = eng.world.meta, p = pl.pos; if (!M.dia) { M.dia = 1; M.towns.push(['Denver International Airport', 0, ...ll(39.855, -104.673)]); } let b = null, d = 1e9; for (const t of M.towns) { const q = Math.hypot(t[2] - p.x, t[3] - p.z) - [6500, 2600, 1200, 0][t[1]]; if (q < d) { d = q; b = t; } } let pk = null, pd = 700; for (const q of M.peaks) { const e = Math.hypot(q[1] - p.x, q[2] - p.z); if (e < pd) { pd = e; pk = q; } } const road = pl.form !== 'jet' && pl.surf.road && pl.surf.road.kind < 9 ? pl.surf.road.name : '', lake = M.lakes.reduce((a, l) => { const e = Math.hypot(l[1] - p.x, l[2] - p.z) - Math.sqrt(l[3] / Math.PI) * .75; return e < 0 && l[3] > 60000 && (!a || l[3] < a[3]) ? l : a; }, null), near2 = lake ? lake[0] : d < 1500 ? b[0] : 'Near ' + b[0]; const el = Math.round(p.y * 3.2808).toLocaleString('en-US') + ' ft'; return pk ? [pk[0], `Summit ${Math.round(pk[3] * 3.2808).toLocaleString('en-US')} ft, you are at ${el}`] : [road || near2, (road ? near2 + ', ' : '') + el]; }
function hud(dt) { if ((hudT -= dt) > 0) return; hudT = .12; const [a, b] = place(); $('#where b').textContent = a; $('#where span').textContent = b; const mph = pl.speed * 2.2369; $('#speed b').textContent = Math.round(mph); $('#speed div').textContent = pl.form === 'jet' ? (pl.hover > .6 ? 'Hover, ' : `Mach ${(pl.speed / 320).toFixed(1)}, `) + Math.round(Math.max(0, pl.agl || 0) * 3.2808).toLocaleString('en-US') + ' ft up' : clock(); map.drawMini();
  for (const f of FINDS) if (!found.has(f[0])) { const [x, z] = f.xz ||= ll(f[1], f[2]), d = Math.hypot(x - pl.pos.x, z - pl.pos.z); if (d < (f[0].includes('Resort') || f[0].includes('Peak') || f[0].includes('Mount') ? 420 : 190) && (pl.agl || 0) < 260) { found.add(f[0]); store.set('found', [...found]); toast(f[0], `Found ${found.size} of ${FINDS.length}`); sound.chime(); break; } } }
const clock = () => { const h = Math.floor(hours) % 24, m = Math.floor(hours % 1 * 60); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
function show(id) { for (const s of ['menu', 'map', 'radio']) $('#' + s).classList.toggle('hide', s !== id); open = id; if (id) document.exitPointerLock?.(); $('#ui').classList.toggle('hide', id === 'menu' || id === 'map' || photo || !playing); if (id === 'map') { $('#map .bar span').textContent = `${found.size} of ${FINDS.length} places found. ${pad.active ? 'Left stick moves, triggers zoom.' : 'Drag to move, scroll to zoom.'}`; $('#map .bar b').textContent = pad.active ? 'Press A to travel to the cross' : 'Click anywhere to travel there'; map.open(); } keys.clear(); if (!id) $('#c').focus(); }
function radioUI(r) { const s = r.station; $('#rad b').textContent = s ? s.name : 'Radio off'; $('#rad span').textContent = s ? { tuning: 'Tuning in', on: s.tag, error: 'No signal, try another station' }[r.state] : pad?.active ? 'D-pad down to choose, Y for the next one' : 'R to choose a station'; const l = $('#radio .list'); l.replaceChildren(...[null, ...STATIONS].map((q, i) => { const b = document.createElement('button'); b.className = 'st' + (r.i === i - 1 ? ' on' : ''); const n = document.createElement('b'), t = document.createElement('span'); n.textContent = q ? q.name : 'Off'; t.textContent = q ? (r.i === i - 1 && r.state === 'error' ? 'No signal right now' : q.tag) : 'Just the engine and the wind'; b.append(n, t); b.onclick = () => { r.set(i - 1); store.set('radio', i - 1); }; return b; })); }

const tune = (d) => { radio.next(d); store.set('radio', radio.i); };

// ---- input -------------------------------------------------------------------
addEventListener('keydown', (e) => { if (e.target.matches?.('input,select') && e.code !== 'Escape') return; if (e.repeat) { if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault(); return; } const k = e.code; if (!playing) return; if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(k) && !open) e.preventDefault();
  if (k === 'Escape') return show(open ? null : 'menu'); if (k === 'KeyM') return show(open === 'map' ? null : 'map'); if (k === 'KeyR') return show(open === 'radio' ? null : 'radio'); if (open === 'menu' || open === 'map') return; keys.add(k);
  const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(k); if (i >= 0) setForm(FORMS[i]); else if (/^Digit[4-8]$/.test(k)) arms.choose(WEAPONS[+k[5] - 4]); else if (k === 'KeyX') arms.choose(1); else if (k === 'KeyZ') arms.choose(-1); else if (k === 'KeyF') setForm(FORMS[(FORMS.indexOf(pl.form) + 1) % 3]); else if (k === 'KeyV') pl.cam.mode ^= 1; else if (k === 'KeyE') tune(1); else if (k === 'KeyQ') tune(-1); else if (k === 'KeyT') jump = 1.5; else if (k === 'KeyH') sound.horn(); else if (k === 'KeyP') { photo = !photo; $('#ui').classList.toggle('hide', photo); } });
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear()); let jump = 0, drag = false; const mouse = { fire: false, aim: false };
$('#c').addEventListener('pointerdown', (e) => { if (!playing) return; if (open === 'radio') show(null); drag = true; if (e.pointerType === 'mouse') $('#c').requestPointerLock?.()?.catch?.(() => {}); }); addEventListener('pointerup', () => { drag = false; }); addEventListener('pointermove', (e) => { if (playing && !open && (document.pointerLockElement || drag)) { input.mx += e.movementX; input.my += e.movementY; } }); $('#c').addEventListener('wheel', (e) => { input.wheel += e.deltaY; }, { passive: true });
// the first click only takes hold of the mouse, after that the left button fires and the right one aims
addEventListener('mousedown', (e) => { if (!playing || open || !document.pointerLockElement) return; if (e.button === 0) mouse.fire = true; else if (e.button === 2) mouse.aim = true; }); addEventListener('mouseup', (e) => { if (e.button === 0) mouse.fire = false; else if (e.button === 2) mouse.aim = false; }); const off = () => { mouse.fire = mouse.aim = false; }; addEventListener('blur', off); document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) off(); }); $('#c').addEventListener('contextmenu', (e) => e.preventDefault());
let yT = 0;
function readInput(dt) {
  const K = (...a) => a.some((k) => keys.has(k)); input.x = (K('KeyD', 'ArrowRight') ? 1 : 0) - (K('KeyA', 'ArrowLeft') ? 1 : 0); const jet = pl.form === 'jet'; input.y = (K('KeyW', ...(jet ? [] : ['ArrowUp'])) ? 1 : 0) - (K('KeyS', ...(jet ? [] : ['ArrowDown'])) ? 1 : 0); input.gas = K('KeyW', 'ArrowUp') ? 1 : 0; input.stop = K('KeyS', 'ArrowDown') ? 1 : 0; input.p = jet ? (K('ArrowDown') ? 1 : 0) - (K('ArrowUp') ? 1 : 0) : 0; input.boost = K('ShiftLeft', 'ShiftRight'); input.up = K('Space'); input.brake = K('Space'); input.down = input.back = K('KeyC', 'ControlLeft'); input.fire = mouse.fire || K('KeyG'); input.aim = mouse.aim;
  pad.read(input, pl.form, dt); if (!open) { if (pad.hit(B.LEFT)) setForm('mech'); if (pad.hit(B.UP)) setForm('car'); if (pad.hit(B.RIGHT)) setForm('jet'); if (pad.hit(B.X) && pl.form !== 'car') arms.choose(-1); if (pad.hit(B.B)) { if (pl.form === 'car') sound.horn(); else arms.choose(1); } if (pl.form === 'car' && pad.hit(B.LS)) sound.horn();
    if (pad.is(B.Y)) { yT += dt; if (yT > .5 && yT - dt <= .5) jump = 1.5; } else { if (yT > 0 && yT <= .5) tune(1); yT = 0; } // tap: next station, hold: time moves on
    if (pad.hit(B.DOWN)) show('radio'); } else if (pad.active) input.up = input.brake = input.fire = input.aim = false; if (pad.hit(B.RS)) pl.cam.mode ^= 1;
}
document.querySelectorAll('#forms button').forEach((b) => (b.onclick = () => { setForm(b.dataset.f); $('#c').focus(); })); $('#radb').onclick = () => show(open === 'radio' ? null : 'radio'); $('#map .x').onclick = () => show(null); $('#radio input').oninput = (e) => radio.volume(+e.target.value);

// ---- loop --------------------------------------------------------------------
const still = { ...input, mx: 0, my: 0 };
export function frame(dt) {
  const w = eng.world, paused = open === 'menu' || open === 'map'; hours = (hours + dt / 150 + (jump > 0 ? dt * 1.2 : 0)) % 24; jump = Math.max(0, jump - dt * 1.2); setTime(hours, season === 'winter' ? 20 : season === 'summer' ? 190 : 264);
  pad.poll(dt); if (playing) { if (pad.hit(B.VIEW)) { show(open === 'map' ? null : 'map'); pad.hold(); } else if (pad.hit(B.MENU)) { show(open ? null : 'menu'); pad.hold(); } } else if (pad.hit(B.MENU) && !$('.go').disabled) { $('.go').click(); pad.hold(); }
  if (going) arrive();
  if (!playing) { spin += dt * .012; const [x, z] = ll(39.612, -106.055), g = w.heightAt(x, z); eng.abs.set(x + Math.sin(2.35 + spin) * 900, g + 210, z + Math.cos(2.35 + spin) * 900); eng.recentre(eng.abs); eng.cam.rotation.set(-.055, 2.62 + spin, 0, 'YXZ'); eng.world.update(eng.abs, dt, true); props.update(dt, eng.abs, 200); inv.show(dt); life.traffic(dt, { pos: eng.abs, form: 'jet', agl: 100, speed: 0, vel: _z }); for (const f of FORMS) pl.f[f].root.visible = false; fx.update(dt, pl); eng.shadowR = 260; eng.render(eng.abs, dt); return; }
  readInput(dt); if (paused || going || inv.down > 0) { Object.assign(input, still); } if (!paused || going) { pl.update(dt, input); } input.mx = input.my = input.wheel = 0;
  eng.recentre(pl.pos); if (!going) { life.update(paused ? 0 : dt, pl); } const agl = pl.pos.y - w.heightAt(pl.pos.x, pl.pos.z); if (pl.form !== 'jet') pl.agl = agl; w.update(going ? _g.set(going.x, w.heightAt(going.x, going.z) + 10, going.z) : eng.abs, dt, !!going);
  props.update(dt, pl.pos, agl); inv.update(paused || going ? 0 : dt); arms.steady = pad.active; if (!paused || going) arms.update(dt, input, !going); if (performance.now() - (frame.s || 0) > 200) { frame.s = performance.now(); sunK = U.uCast.value > .5 ? w.sunAt(pl.pos, S.light) : 1; }
  pl.lights(S.night, sunK); fx.update(paused ? 0 : dt, pl); if (!paused) { hud(dt); inv.screen(dt); sound.update(pl, input); pad.feel(pl, dt, arms); } const P = eng.post; P.fin.uniforms.uBoost.value = pl.boost * Math.min(1, pl.speed / 60) + (pl.form === 'jet' ? Math.min(.3, pl.speed / 1500) : 0); P.fin.uniforms.uHurt.value = inv.on ? Math.max(inv.red, inv.hp < 31 && inv.down <= 0 ? .34 + .12 * Math.sin(U.uTime.value * 6) : 0) : 0; P.comp.uniforms.uTun.value += ((pl.inTunnel ? 1 : 0) - P.comp.uniforms.uTun.value) * Math.min(1, dt * 4);
  const R = pl.form === 'jet' ? Math.min(420, 110 + agl * .5) : pl.form === 'mech' ? 120 : 95, q = [60, 90, 120, 170, 260, 420]; eng.shadowR = q.find((v) => v >= R) || 420; eng.render(pl.pos, dt);
}
const _z = new THREE.Vector3(), _g = new THREE.Vector3();
const AD = { slow: 0, good: 0, need: 14 };
function adapt(ms) { // hold a smooth frame rate by nudging the render resolution: down after a few slow seconds, up again only after a long good spell
  if (going || !playing) { acc.length = 0; return; } acc.push(ms); if (acc.length < 60) return; acc.sort((a, b) => a - b); const m = acc[30]; acc.length = 0; AD.slow = m > 21.5 ? AD.slow + 1 : 0; AD.good = m < 17.8 ? AD.good + 1 : 0;
  if (AD.slow >= 3) { AD.slow = 0; if (AD.up && performance.now() - AD.up < 25000) AD.need = Math.min(240, AD.need * 3); AD.up = 0; if (eng.scale > .6) { eng.scale = Math.max(.55, eng.scale * .85); eng.resize(); } else if (eng.quality > 0) { eng.scale = .85; quality = eng.quality - 1; eng.setQuality(quality); $('#q').value = quality; toast('Graphics turned down a step', 'You can change this in the menu'); } }
  else if (AD.good >= AD.need && eng.scale < 1) { AD.good = 0; AD.up = performance.now(); eng.scale = Math.min(1, eng.scale / .85); eng.resize(); }
}
function loop(t) { requestAnimationFrame(loop); const ms = t - last; last = t; if (ms > 0 && ms < 400 && !document.hidden) adapt(ms); frame(Math.min(.05, Math.max(.001, ms / 1000))); }

// ---- warm up: build every shader and draw everything once, small and unseen, so the first minute has no surprises
async function warm() {
  const R = eng.renderer, all = []; eng.scene.traverse((o) => { if (!o.isMesh && !o.isLine && !o.isPoints) return; all.push([o, o.visible, o.frustumCulled, o.isInstancedMesh ? o.count : -1, o.geometry.isInstancedBufferGeometry ? o.geometry.instanceCount : -1]); });
  await Promise.race([Promise.all([R.compileAsync(eng.scene, eng.cam), R.compileAsync(eng.over, eng.cam)]), new Promise((r) => setTimeout(r, 9000))]).catch(() => {});
  const par = new Set(); for (const [o] of all) for (let p = o.parent; p && !p.visible; p = p.parent) par.add(p); for (const p of par) p.visible = true;
  for (let k = 0; k < all.length; k += 90) { // a slice at a time, so the menu keeps moving
    const part = all.slice(k, k + 90); for (const [o] of all) o.visible = false; for (const [o, , , n, m] of part) { o.visible = true; o.frustumCulled = false; if (n === 0) o.count = 1; if (m === 0) o.geometry.instanceCount = 1; } const t = R.getRenderTarget(); R.setRenderTarget(eng.post.m[3]); R.shadowMap.needsUpdate = true; R.render(eng.scene, eng.cam); R.setRenderTarget(t); for (const [o, v, f, n, m] of all) { o.visible = v; o.frustumCulled = f; if (n >= 0) o.count = n; if (m >= 0) o.geometry.instanceCount = m; } await new Promise((r) => setTimeout(r, 4));
  }
  for (const p of par) p.visible = false;
  const fxs = []; eng.over.traverse((o) => { if (o.isMesh) { fxs.push([o, o.visible, o.frustumCulled, o.isInstancedMesh ? o.count : -1, o.geometry.isInstancedBufferGeometry ? o.geometry.instanceCount : -1]); } }); for (const [o, , , n, m] of fxs) { o.visible = true; o.frustumCulled = false; if (n === 0) o.count = 1; if (m === 0) o.geometry.instanceCount = 1; } const t = R.getRenderTarget(); R.setRenderTarget(eng.post.m[3]); R.render(eng.over, eng.cam); R.setRenderTarget(t); for (const [o, v, f, n, m] of fxs) { o.visible = v; o.frustumCulled = f; if (n >= 0) o.count = n; if (m >= 0) o.geometry.instanceCount = m; }
}

// ---- start -------------------------------------------------------------------
(async () => {
  applySeason(); setTime(hours); const go = $('.go');
  try { await Promise.all([eng.world.init(), fetch('./world/highways.json').then((r) => r.json()).then((h) => { eng.world.hw = h; })]); } catch (e) { console.error(e); go.textContent = 'The map did not load. Refresh to try again'; return; }
  try { sessionStorage.removeItem('again'); } catch {} pl = new Player(eng, fx, sound); props = new Props(eng); life = new Life(eng); life.fresh = true; arms = new Arms(eng, fx, life, props, sound, pl, new Hud((k) => { arms.choose(k); $('#c').focus(); })); Object.assign(arms.pick, store.get('arms', {})); arms.changed = () => store.set('arms', arms.pick); inv = new Invasion(eng, fx, life, sound, pl, arms, WAR, store.get('aliens', {})); radio = new Radio(sound, radioUI); map = new MapUI(eng.world, pl, $('#map'), $('#mini canvas'), (x, z, name) => { show(null); travel(x, z, pl.yaw, pl.form, name || ''); }, found); map.inv = inv;
  pad = new Pad({ sheet: () => open || (playing ? null : 'menu'), close: () => { if (playing) { show(null); pad.hold(); } }, map: () => map, toast: (a, b) => toast(a, b), lost: () => { if (playing) { show('menu'); toast('Controller disconnected', 'Reconnect it, or carry on with keyboard and mouse'); } }, on: () => { radioUI(radio); if (open === 'map') show('map'); } }); radioUI(radio);
  for (const [id, k, d] of [['rumble', 'rumbleOn', true], ['invert', 'invert', false]]) { const e = $('#' + id); e.checked = pad[k] = store.get(id, d); e.onchange = () => { pad[k] = e.checked; store.set(id, e.checked); }; }
  const wake = () => { if (!sound.on || sound.c.state === 'running') return; sound.c.resume(); if (radio.state === 'error') radio.set(radio.i); }; addEventListener('pointerdown', wake); addEventListener('keydown', wake);
  const list = $('.pl'); PLACES.forEach((p, i) => { const b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span'); n.textContent = p[0]; s.textContent = p[5]; b.append(n, s); b.className = i === placeI ? 'on' : ''; b.onclick = () => { placeI = i; store.set('place', i); [...list.children].forEach((c, j) => c.classList.toggle('on', j === i)); if (playing) begin(true); }; list.append(b); });
  const begin = (move) => { sound.setVol(+$('#vol').value, +$('#engvol').value); sound.start(); const p = PLACES[placeI], fresh = !playing; playing = true; show(null); if (fresh || move) { travel(...ll(p[1], p[2]), -p[4] * Math.PI / 180, p[3], p[0]); showForm(); } if (fresh) { const r = store.get('radio', 0); radio.set(r); tip(tipFor(pl.form, true), 9000); setTimeout(() => { if (sound.c.state !== 'running') tip('Click the game once to turn on the sound', 12000); }, 1200); } go.textContent = 'Keep exploring'; }; go.onclick = () => begin(false); const ok = () => { go.disabled = false; go.textContent = 'Start exploring'; };
  warUI(); $('#aliens').onchange = (e) => inv.set(e.target.checked); $('#again').onclick = () => inv.again();
  $('#fix').onclick = () => { const n = [...arms.wreck.ruins.all.values()].filter((r) => r.g.left < r.g.count).length + arms.count.bld; arms.rebuild(); $('#fix').textContent = n ? `Rebuilt ${n.toLocaleString('en-US')} building${n > 1 ? 's' : ''}` : 'Everything is standing'; setTimeout(() => { $('#fix').textContent = 'Rebuild everything'; }, 2500); };
  const sw = $('.sw'); PAINTS.forEach((c) => { const b = document.createElement('button'); b.style.background = c; b.dataset.c = c; b.setAttribute('aria-label', 'Paint ' + c); b.onclick = () => paint(c); sw.append(b); }); paint(store.get('paint', PAINTS[0]));
  $('#season').value = season; $('#season').onchange = (e) => { season = e.target.value; store.set('season', season); applySeason(); }; $('#time').value = hours; $('#time').oninput = (e) => { hours = +e.target.value; store.set('time', hours); }; $('#q').value = quality; $('#q').onchange = (e) => { quality = +e.target.value; store.set('q', quality); eng.scale = 1; eng.setQuality(quality); }; $('#vol').value = store.get('vol', .8); $('#vol').oninput = (e) => { store.set('vol', +e.target.value); sound.setVol(+e.target.value); }; $('#engvol').value = store.get('engine', .5); $('#engvol').oninput = (e) => { store.set('engine', +e.target.value); sound.setVol(undefined, +e.target.value); };
  if (Qp.has('debug')) window.game = { pad, sound, eng, pl, props, life, arms, inv, fx, map, radio, input, keys, frame, travel, ll, setForm, begin, U, THREE, time: (h) => { hours = h; }, season: (s) => { season = s; applySeason(); }, going: () => going };
  if (Qp.has('debug')) { window.game.warm = warm; ok(); } else { last = performance.now(); requestAnimationFrame(loop); go.textContent = 'Warming up the engine'; warm().catch((e) => console.warn(e)).then(ok); }
})();
