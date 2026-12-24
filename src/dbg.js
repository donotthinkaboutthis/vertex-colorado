import * as THREE from 'three';import { Engine, S, setTime, U } from './engine.js';
document.body.style.margin=0;const c=document.getElementById('c');c.style.cssText='width:100vw;height:100vh;display:block';
const e=new Engine(c,1);window.e=e;window.THREE=THREE;window.U=U;window.setTime=setTime;
(async()=>{await e.world.init();window.inited=1;
window.shot=async(x,z,yaw,pitch,h,hr=17.6,secs=25)=>{setTime(hr);const g=()=>e.world.heightAt(x,z);e.abs.set(x,g()+h,z);e.recentre(e.abs);const t0=performance.now();let q=0;
 while(performance.now()-t0<secs*1000){e.world.update(e.abs,.016,20);await new Promise(r=>setTimeout(r,60));if(!e.world.queue.length&&!e.world.upload.length&&!(e.world.flight?.size)){if(++q>4)break}else q=0}
 for(let i=0;i<8;i++)e.world.update(e.abs,.016,20);e.abs.y=g()+h;e.cam.rotation.set(pitch,yaw,0,'YXZ');e.world.update(e.abs,.016);e.world.select(e.abs);e.render(new THREE.Vector3(x,g(),z),.016);
 return {ms:performance.now()-t0|0,rev:e.cam.reversedDepth,calls:e.renderer.info.render.calls,tris:e.renderer.info.render.triangles,nodes:e.world.drawn.length}}})();
