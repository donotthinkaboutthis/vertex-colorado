import * as THREE from 'three';
import { U } from '../world/materials.js';
// Surface detail made from noise when the game starts, nothing is downloaded. One picture per kind of surface, all of them tile.
// Red and green hold the slope (the normal map), blue how rough the surface is, alpha how high it stands (dark in the pits).
export const KIND = { asphalt: 0, soil: 1, rock: 2, plaster: 3, snow: 4, brick: 5, metal: 6, cloth: 7 };
const SIZE = 512, FS = `precision highp float; in vec2 vUv; out vec4 o; uniform float uK;
float h2(vec2 p,float s){ vec3 q=fract(vec3(p.xyx)*.1031+s*.137); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n(vec2 u,float f,float s){ vec2 p=u*f,i=floor(p),k=p-i; k=k*k*k*(k*(k*6.-15.)+10.); return mix(mix(h2(mod(i,f),s),h2(mod(i+vec2(1,0),f),s),k.x),mix(h2(mod(i+vec2(0,1),f),s),h2(mod(i+vec2(1,1),f),s),k.x),k.y); }
float fb(vec2 u,float f,float s){ float a=.5,v=0.; for(int i=0;i<5;i++){ v+=a*n(u,f,s+float(i)); f*=2.; a*=.5; } return v/.97; }
vec2 wo(vec2 u,float f,float s){ vec2 p=u*f,i=floor(p),k=p-i; float a=9.,b=9.; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec2 g=vec2(x,y),c=mod(i+g,f),r=g+vec2(h2(c,s),h2(c,s+3.))-k; float d=dot(r,r); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return sqrt(vec2(a,b)); }
vec2 hr(vec2 u){ int K=int(uK+.5); float h,r;
  if(K==0){ vec2 w=wo(u,46.,1.),z=wo(u,90.,5.); h=.55*(1.-smoothstep(.1,.75,w.x))+.25*(1.-smoothstep(.1,.7,z.x))+.35*fb(u,8.,2.); vec2 c=wo(u+.03*vec2(fb(u,6.,7.),fb(u,6.,8.)),3.,9.); float cr=smoothstep(.030,.0,c.y-c.x)*smoothstep(.45,.6,n(u,4.,11.)); h-=cr*.8; r=.80+.16*h-.18*smoothstep(.5,.75,fb(u,3.,14.)); }
  else if(K==1){ float a=fb(u,10.,1.),b=fb(u,44.,4.); vec2 w=wo(u,22.,6.); h=.6*a+.35*b+.35*smoothstep(.36,.05,w.x)*step(.62,h2(floor(u*22.),2.)); r=.94; }
  else if(K==2){ vec2 q=u+.05*vec2(fb(u,5.,1.),fb(u,5.,2.)); vec2 w=wo(q,6.,3.),z=wo(q,17.,6.); h=.55*smoothstep(0.,.30,w.y-w.x)+.25*smoothstep(0.,.35,z.y-z.x)+.5*abs(fb(u,7.,8.)-.5)*2.+.15*fb(u,40.,9.); r=.78+.14*fb(u,9.,12.); }
  else if(K==3){ h=.5*fb(u,26.,1.)+.35*fb(u,90.,3.)+.4*fb(u,5.,5.); r=.86+.08*fb(u,6.,7.); }
  else if(K==4){ h=.8*fb(u,5.,1.)+.12*fb(u,60.,3.); r=.46+.30*n(u,220.,5.); }
  else if(K==5){ vec2 b=vec2(u.x*8.,u.y*20.); float k=floor(b.y); b.x+=.5*mod(k,2.); vec2 f=fract(b),e=min(f,1.-f)*vec2(1.,.42); float m=smoothstep(.015,.075,min(e.x,e.y)); float id=h2(vec2(mod(floor(b.x),8.),k),3.); h=m*(.72+.22*id)+.22*fb(u,50.,4.); r=mix(.95,.76+.1*id,m); }
  else if(K==6){ h=.5+.10*fb(vec2(u.x,u.y*1.),70.,1.); float s=0.; for(int i=0;i<3;i++){ float g=n(vec2(u.x*1.,u.y),float(9+i*7),20.+float(i)); s+=smoothstep(.016,.0,abs(g-.5))*step(.55,n(u,14.,30.+float(i))); } h-=.25*min(s,1.); r=.30+.22*fb(u,6.,8.)+.22*min(s,1.); }
  else { vec2 g=u*64.; h=.5+.25*sin(g.x*6.2832)*sin(g.y*6.2832)+.2*fb(u,30.,2.); r=.9; }
  return vec2(h,r); }
void main(){ float e=1./${SIZE}.; vec2 a=hr(vUv); float x=hr(vUv+vec2(e,0.)).x-hr(vUv-vec2(e,0.)).x, y=hr(vUv+vec2(0.,e)).x-hr(vUv-vec2(0.,e)).x; float k=uK>4.5&&uK<5.5?2.4:uK>5.5&&uK<6.5?3.:uK<.5?2.6:uK>1.5&&uK<2.5?5.:uK>3.5&&uK<4.5?5.:3.6; o=vec4(clamp(vec2(x,y)*k*.5+.5,0.,1.),clamp(a.y,0.,1.),clamp(a.x,0.,1.)); }`;
export function bake(renderer) {
  const N = Object.keys(KIND).length, rt = new THREE.WebGLArrayRenderTarget(SIZE, SIZE, N, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 }), m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: FS.replace('precision highp float;', ''), uniforms: { uK: { value: 0 } }, depthTest: false, depthWrite: false }), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), s = new THREE.Scene(), c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); q.frustumCulled = false; s.add(q);
  for (let i = 0; i < N; i++) { m.uniforms.uK.value = i; renderer.setRenderTarget(rt, i); renderer.render(s, c); } renderer.setRenderTarget(null); q.geometry.dispose(); m.dispose(); U.uTex.value = rt.texture; return rt;
}
