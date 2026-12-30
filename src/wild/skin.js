import * as THREE from 'three';
import { patch, U } from '../world/materials.js';
// How animals move, worked out on the graphics card: legs swing and fold at the knee, necks reach down and turn, tails wag, wings beat, snakes wind.
// aI: where the step is, how big it is (0 stands, 1 gallops, below 0 sits, below -2 lies down), head down, head turned. aJ: tail, wings open, wing beat, flash after a hit
const MOVE = `
attribute vec4 aK,aI,aJ; attribute vec2 aH;
vec2 tipd(vec2 q,float a){ float c=cos(a),s=sin(a); return vec2(q.x*c+q.y*s,q.y*c-q.x*s); }
void beast(inout vec3 p, inout vec3 n){
  float part=aK.x, amp=max(aI.y,0.), sit=aI.y<0.&&aI.y>-1.5?-aI.y:0., lie=aI.y<-1.5?-aI.y-2.:0., run=smoothstep(.5,.85,amp), ph=aI.x;
  if(part>.5&&part<4.5){ // legs: 1 front right, 2 front left, 3 and 4 behind
    float off=part<1.5?mix(1.571,3.2,run):part<2.5?mix(4.712,3.8,run):part<3.5?mix(0.,0.,run):mix(3.1416,.7,run), a=ph+off, w=clamp((aK.z-p.y)/aK.z,0.,1.), th=mix(amp*.84,.42+(amp-.5)*.75,step(.5,amp))*sin(a), ky=aK.z*.47, fl=max(0.,-cos(a))*(amp>.5?1.35:amp*2.2)*smoothstep(.0,.15,amp);
    float k=smoothstep(ky+aK.z*.09,ky-aK.z*.09,p.y)*fl; vec2 q=tipd(vec2(p.y-ky,p.z-aK.w),k); if(p.y<ky+aK.z*.12) p.yz=mix(p.yz,q+vec2(ky,aK.w),smoothstep(ky+aK.z*.12,ky+aK.z*.02,p.y)); n.yz=tipd(n.yz,k);
    float h=th*smoothstep(0.,.3,w); p.yz=tipd(p.yz-aK.zw,h)+aK.zw; n.yz=tipd(n.yz,h);
    if(sit>0.){ if(part<2.5){ vec2 s0=aK.zw-aH, s1=tipd(s0,-.85*sit)+aH*vec2(mix(1.,.42,sit),1.); float f=p.y/aK.z; p.y=mix(p.y,f*s1.x,sit); p.z+=(s1.y-aK.w)*sit; } else { p.y*=mix(1.,.42,sit); p.z-=(1.-w)*0.+w*aH.x*.42*sit; } }
    if(lie>0.){ float f=p.y/aK.z; p.y=mix(p.y,p.y*.34,lie); p.z-=w*aK.z*(part<2.5?.42:.30)*lie; }
  } else {
    if(part>4.5&&part<5.5){ float w=aK.y, g=(aI.z+(sit>0.?.62*sit:0.))*w, t=aI.w*w; vec2 q=tipd(p.yz-aK.zw,g); n.yz=tipd(n.yz,g); float c=cos(t),s=sin(t); vec3 r=vec3(p.x,q); p=vec3(r.x*c+r.z*s,r.y+aK.z,r.z*c-r.x*s+aK.w); n=vec3(n.x*c+n.z*s,n.y,n.z*c-n.x*s); }
    else if(part>5.5&&part<6.5){ float w=aK.y, t=w*(sin(uTime*2.1+aI.x*.3)*.16+aJ.x*sin(uTime*15.)*.75), g=-(amp*.25+aJ.x*.2)*w; vec2 q=tipd(p.yz-aK.zw,g); p.yz=q+aK.zw; vec2 d=vec2(p.x,p.z-aK.w); float c=cos(t),s=sin(t); p.x=d.x*c+d.y*s; p.z=d.y*c-d.x*s+aK.w; }
    else if(part>6.5&&part<7.5){ float sd=p.x<0.?-1.:1., w=aK.y, a=aJ.z*sin(ph)*.95+.10, b=aJ.z*sin(ph-1.)*.75-.06, ex=aK.w+.42*abs(p.x-sd*aK.w)/max(w,.001); vec2 d=vec2(abs(p.x)-aK.w,p.y-aK.z); float L=abs(d.x)/max(w,.001)*.42; if(d.x>L){ float c=cos(b),s=sin(b); d=vec2(L,0.)+vec2((d.x-L)*c-d.y*s,(d.x-L)*s+d.y*c); } float c=cos(a),s=sin(a); d=vec2(d.x*c-d.y*s,d.x*s+d.y*c); p.x=sd*(d.x+aK.w); p.y=d.y+aK.z; vec2 m=vec2(n.x*sd,n.y); float e=a+(w>.42?b:0.),ce=cos(e),se=sin(e); n.xy=vec2((m.x*ce-m.y*se)*sd,m.x*se+m.y*ce); p=mix(vec3(0.,aK.z,0.),p,aJ.y); }
    else if(part>8.5&&part<9.5) p=mix(p,vec3(0.,aK.z,0.),aJ.y);
    else if(part>9.5&&part<10.5){ float a=sin(ph+(p.x>0.?0.:3.1416))*amp*1.1; p.yz=tipd(p.yz-aK.zw,a)+aK.zw; p=mix(p,vec3(p.x*.4,aK.z,0.),aJ.y); }
    else if(part>10.5&&part<11.5) p.x+=sin(p.z*aK.z+ph)*aK.y*(.45+amp);
    else if(part>11.5) p.x+=sin(ph-p.z*aK.z)*aK.y*.09;
    if(sit>0.){ p.yz=tipd(p.yz-aH,-.85*sit)+aH*vec2(mix(1.,.42,sit),1.); n.yz=tipd(n.yz,-.85*sit); }
    if(lie>0.) p.y-=aH.x*.62*lie; if(part>5.5&&part<6.5&&sit+lie>0.) p.y=max(p.y,.03*aH.x+aK.y*.02);
  }
  if(aH.y>0.&&part<10.){ float b=sin(ph*2.)*.012*amp*(1.-run)*aH.x*2., g=sin(ph-.6)*.11*run; p.y+=b+max(0.,sin(ph+2.2))*.16*run*aH.x*1.4; p.yz=tipd(p.yz-vec2(aH.x,0.),g)+vec2(aH.x,0.); }
}`;
export const hideMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { key: 'beast', noCast: true, vPars: MOVE + ' varying float vHit; varying vec3 vP;', vNormal: 'vec3 bP=position,bN=normal; beast(bP,bN); objectNormal=bN;', vBody: 'transformed=bP; vHit=aJ.w; vP=position;', fPars: 'varying float vHit; varying vec3 vP;',
  fColor: 'vec3 bc=vColor.rgb; float dk=step(max(bc.r,max(bc.g,bc.b)),.012); gRough=mix(.85,.12,dk); gSpec=mix(.015,.06,dk); { vec2 q=vP.zy*vec2(26.,60.)/max(.35,length(vP)); bc*=.93+.14*vn(q+vP.x*9.); } diffuseColor.rgb=mix(bc,vec3(.9,.2,.15),vHit*.6);',
  fLight: '{ float f=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.4); reflectedLight.indirectDiffuse+=f*uSkyB*.22*(1.-uNight*.8)*(.3+diffuseColor.rgb); }' });
export const hideDepth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); hideDepth.onBeforeCompile = (s) => { s.uniforms.uTime = U.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime; ${MOVE}`).replace('#include <begin_vertex>', 'vec3 transformed=position,bN=vec3(0.,1.,0.); beast(transformed,bN);'); }; hideDepth.customProgramCacheKey = () => 'beastdepth';

export class Flock { // all animals of one shape
  constructor(scene, geo, max, shadow = true) { this.max = max; this.n = 0; const m = this.m = new THREE.InstancedMesh(geo, hideMat, max); this.i = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); this.j = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aI', this.i); geo.setAttribute('aJ', this.j); m.customDepthMaterial = hideDepth; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; scene.add(m); }
  add(M, a, b, c, d, e = 0, f = 0, g = 0, h = 0) { const i = this.n; if (i >= this.max) return; this.n++; this.m.setMatrixAt(i, M); this.i.setXYZW(i, a, b, c, d); this.j.setXYZW(i, e, f, g, h); }
  end() { this.m.count = this.n; this.m.visible = this.n > 0; if (this.n) this.m.instanceMatrix.needsUpdate = this.i.needsUpdate = this.j.needsUpdate = true; this.n = 0; }
  drop(scene) { scene.remove(this.m); this.m.geometry.dispose(); this.m.dispose(); }
}
