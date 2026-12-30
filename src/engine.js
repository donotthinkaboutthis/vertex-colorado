import * as THREE from 'three';
import { World } from './world/stream.js';
import { U, treeUniforms } from './world/materials.js';
import { Post } from './render/post.js';
import { S, setTime } from './render/sky.js';
import { bake } from './render/detail.js';
import { Motes } from './render/motes.js';
import { Weather } from './render/weather.js';

// Renderer, lights, floating origin and the frame pipeline.
export class Engine {
  constructor(canvas, quality) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: true, logarithmicDepthBuffer: false });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.info.autoReset = false; this.renderer.setClearColor(0, 0);
    // over holds smoke, fire, beams and other see-through effects, drawn after the haze
    this.scene = new THREE.Scene(); this.over = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(50, 1, .6, 260000); this.abs = new THREE.Vector3(); // absolute camera position
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = true; this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .25; this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); this.scene.add(this.hemi);
    this.post = new Post(this.renderer); this.world = new World(this.scene, './world/', quality); this.world.paint.r = this.renderer; bake(this.renderer); this.motes = new Motes(this); this.weather = new Weather(this); this.mask = { near: 0, id: '', m: null }; this.hide = []; this.lakes = null; this.lt = 0; this.scale = 1; this.setQuality(quality); this.shadowR = 130;
    addEventListener('resize', () => this.resize());
    canvas.addEventListener('webglcontextrestored', () => location.reload()); // the map only lives on the graphics card, so if the browser takes that away, start again
  }
  setQuality(q) { this.quality = q; this.world.setQuality(q); this.post.hq = q > 0; const n = [1024, 2048, 2048][q]; if (this.sun.shadow.mapSize.x !== n) { this.sun.shadow.mapSize.set(n, n); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } this.maxPR = [.8, 1, 1.5][q]; this.resize(); }
  resize() { const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, this.maxPR) * this.scale; this.renderer.setPixelRatio(1); this.renderer.setSize(Math.round(w * pr), Math.round(h * pr), false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.post.size(Math.round(w * pr), Math.round(h * pr), this.quality ? 4 : 0); }
  rel(v, out = new THREE.Vector3()) { return out.copy(v).sub(this.world.origin); }
  recentre(p) { const o = this.world.origin; if (Math.hypot(p.x - o.x, p.z - o.z) > 1500 || Math.abs(p.y - o.y) > 1500) { this.world.setOrigin(Math.round(p.x / 1024) * 1024, Math.round(p.y / 512) * 512, Math.round(p.z / 1024) * 1024); return true; } return false; }
  render(focus, dt) { // focus: absolute position the shadows and grass follow
    { const W = this.weather, P = this.post, u = P.comp.uniforms; u.uVeil.value = W.now.veil; u.uFog.value = (W.haze || 1) / 17000; P.rayK = W.ray ?? 1; P.clouds.amt = W.now.cloud; }
    U.uTime.value += dt; const o = this.world.origin; this.cam.position.copy(this.abs).sub(o); this.cam.updateMatrixWorld(); this.hold?.(this.cam);
    U.uCam.value.copy(this.abs); U.uFocus.value.copy(focus); treeUniforms.uCamR.value.copy(this.cam.position);
    this.sun.color.copy(S.key); this.sun.intensity = S.ki; this.hemi.color.copy(S.sky); this.hemi.groundColor.copy(S.gnd); this.hemi.intensity = S.ai * 2.05;
    const R = this.shadowR, sh = this.sun.shadow, f = this.rel(focus); const c = sh.camera; if (c.right !== R) { c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 1400; c.updateProjectionMatrix(); }
    const tx = 2 * R / sh.mapSize.x; sh.normalBias = Math.min(.25, tx * 1.3); const L = S.light, r = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), L).normalize(), up = new THREE.Vector3().crossVectors(L, r); // snap to texels so edges do not crawl
    const abs = focus, a = abs.dot(r), b = abs.dot(up); f.addScaledVector(r, Math.round(a / tx) * tx - a).addScaledVector(up, Math.round(b / tx) * tx - b);
    this.sun.target.position.copy(f); this.sun.position.copy(f).addScaledVector(L, 700); this.sun.target.updateMatrixWorld();
    this.renderer.info.reset(); const e = this.cam.matrixWorld.elements; if ((this.lt -= dt) < 0) { this.lt = .3; this.lakes = this.quality ? this.world.lake(this.abs, -e[8], -e[10], 1500) : null; this.wet = []; for (const t of this.world.tiles.values()) for (const m of t.meshes) if (m.userData.r === 'water') this.wet.push(m); } this.post.render(this.scene, this.cam, this.abs, this.over, { dt, sun: this.sun, org: o, lake: this.scale > .8 ? this.lakes : null, hide: [...this.hide, ...(this.wet || [])], mask: this.mask });
  }
}
export { S, setTime, U };
