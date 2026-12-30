import * as THREE from 'three';
import { patch } from '../world/materials.js';
// How guns, gloves and sleeves are drawn: dark and cool where parts meet, rubbed bright along the edges, dull cloth beside shiny steel.
// shade: x light that reaches the spot, y edge, z an uneven surface. The number that comes with the colour says what it is: 0 painted, .3 bare metal, .45 rubber and cloth, 1 and up glows
const COL = (get) => `vec3 gs=${get}; vec3 bc=vColor.rgb; float met=step(.2,vK)*step(vK,.4), dull=step(.4,vK)*step(vK,.5), lum=dot(bc,vec3(.3,.6,.1)); bc*=mix(vec3(.15,.17,.26),vec3(1.),smoothstep(.0,.95,gs.x)); bc*=.86+.26*gs.z;
  bc=mix(bc,bc*1.45+(met>.5?vec3(.25):dull>.5?bc*.45+.01:vec3(.105,.108,.115)),gs.y*smoothstep(.15,.75,gs.z)*(dull>.5?.6:.85)); gRough=met>.5?mix(.42,.30,gs.y):dull>.5?.92:.55; gSpec=met>.5?.22:dull>.5?.02:.05; if(vK>.9){ bc=vColor.rgb*.4; } diffuseColor.rgb=bc;`;
const GLOW = 'if(vK>.9) reflectedLight.indirectDiffuse+=vColor.rgb*vColor.rgb*1.9;';
export const white = new THREE.DataTexture(new Uint8Array([255, 0, 128, 255]), 1, 1); white.needsUpdate = true;
// map: the baked picture of a gun
export const gunMat = (map = white) => patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'gear', uniforms: { uBake: { value: map } }, vPars: 'attribute float aGlow; attribute vec2 aT; varying float vK; varying vec2 vT; varying vec3 vP;', vBody: 'vK=aGlow; vT=aT; vP=position;', fPars: 'varying float vK; varying vec2 vT; varying vec3 vP; uniform sampler2D uBake;', fColor: COL('vec3(texture2D(uBake,vT).rg,vn(vP.zy*160.+vP.x*90.)*.55+.45*vn(vP.yz*52.+vP.x*37.))'), fLight: GLOW, still: true });
// q and t: turn and shift of the 18 bones
export const armMat = (q, t) => patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'arms', uniforms: { uQ: { value: q }, uT: { value: t } }, still: true,
  vPars: `attribute vec4 aJ,aW; attribute vec2 aS; varying float vK; varying vec2 vS; varying vec3 vR; uniform vec4 uQ[18]; uniform vec3 uT[18]; vec3 qr(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }`,
  vNormal: 'ivec3 bj=ivec3(aJ.xyz+.5); { vec3 n=vec3(0.); for(int i=0;i<3;i++) n+=aW[i]*qr(uQ[bj[i]],normal); objectNormal=normalize(n); }', vBody: 'transformed=vec3(0.); for(int i=0;i<3;i++) transformed+=aW[i]*(qr(uQ[bj[i]],position)+uT[bj[i]]); vK=.45; vS=aS; vR=position;',
  fPars: 'varying float vK; varying vec2 vS; varying vec3 vR;', fColor: COL('vec3(vS,vn(vR.xy*210.+vR.z*130.)*.6+.4*vn(vR.zy*70.))') });
