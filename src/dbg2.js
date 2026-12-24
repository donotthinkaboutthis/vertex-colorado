import * as THREE from 'three';import { mustang, jet, mech } from './player/models.js';import { paintU } from './player/build.js';
const r=new THREE.WebGLRenderer({canvas:document.getElementById('c'),antialias:true});r.setSize(1500,1000);r.shadowMap.enabled=true;const s=new THREE.Scene();s.background=new THREE.Color('#c9a99a');
const d=new THREE.DirectionalLight('#ffd2a0',3.4);d.position.set(-6,8,-7);d.castShadow=true;s.add(d,new THREE.HemisphereLight('#9fb4e0','#8c6a5c',1.8));paintU.uSkyA.value.set('#7fa0c8');paintU.uSkyB.value.set('#e8c8b8');
const F=[mustang(),jet(),mech()];F.forEach(f=>s.add(f.root));const cam=new THREE.PerspectiveCamera(30,1.5,.1,100);
r.setScissorTest(true);const V=[[0,[-5.2,2.2,-7.2],.6],[0,[5.5,2.6,7],.6],[0,[-9,1.1,0.05],.6],[1,[-11,6,-15],1.4],[1,[10,7,16],1.4],[1,[0,26,.1],0],[2,[-6,4.5,-15],3.4],[2,[8,5,14],3.4],[2,[-17,4,0],3.4]];
V.forEach(([i,p,y],k)=>{F.forEach((f,j)=>f.root.visible=i===j);cam.position.set(...p);cam.lookAt(0,y,0);const x=k%3*500,yy=(k/3|0)*333;r.setViewport(x,667-yy,500,333);r.setScissor(x,667-yy,500,333);r.render(s,cam)});window.inited=1;
