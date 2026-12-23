import * as THREE from 'three';
import { PITCH } from './textures.js';
import { GRID, HALF, WALK_Y } from './city.js';
import { RNG } from '../core/rng.js';

const SHIRTS=[0x2c3e50,0x7a2e2e,0x2e4a35,0x3a3a42,0x6b5a3a,0x9aa0a6,0x1f2b3a,0x4a2f45,0xc9c2b4,0x243a5a,0x5a2a2a,0xd9d4c8];
const PANTS=[0x22262e,0x2c3038,0x3a3630,0x1d2128,0x35404a,0x4a4238];
const SKINS=[0x8d5a3b,0xa9714a,0x6b4229,0xc08a5e,0x7d4a2e,0xd9a97e];

export class Crowd{
  constructor(scene, city, opts={}){
    this.scene=scene; this.city=city; this.rng=new RNG(opts.seed||5511);
    this.count=opts.count||120;
    const fx=opts.focus?opts.focus.x:0, fz=opts.focus?opts.focus.z:0;
    this.peds=[];
    this.parts={};
    const mat=new THREE.MeshStandardMaterial({roughness:0.85});
    const add=(name,geo,n)=>{
      const im=new THREE.InstancedMesh(geo,mat.clone(),n);
      im.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(n*3),3);
      im.castShadow=true; im.receiveShadow=true; im.frustumCulled=false;
      scene.add(im); this.parts[name]=im; return im;
    };
    const n=this.count;
    add('torso', new THREE.BoxGeometry(0.40,0.56,0.24), n);
    add('head', new THREE.SphereGeometry(0.115,10,8), n);
    add('legL', new THREE.BoxGeometry(0.16,0.84,0.18).translate(0,-0.42,0), n);
    add('legR', new THREE.BoxGeometry(0.16,0.84,0.18).translate(0,-0.42,0), n);
    add('armL', new THREE.BoxGeometry(0.12,0.58,0.14).translate(0,-0.29,0), n);
    add('armR', new THREE.BoxGeometry(0.12,0.58,0.14).translate(0,-0.29,0), n);
    add('hair', new THREE.SphereGeometry(0.118,10,6,0,Math.PI*2,0,Math.PI*0.6), n);

    const setCol=(name,i,hex)=>{ const c=new THREE.Color(hex); const a=this.parts[name].instanceColor.array; a[i*3]=c.r;a[i*3+1]=c.g;a[i*3+2]=c.b; };

    for(let i=0;i<n;i++){
      // Blocks were chosen within 260 m of the CITY ORIGIN, so the crowd clustered downtown while
      // the player spawns at the edge of the map: 620 pedestrians in the scene, nearest one 92 m
      // from the spawn camera. Centre the pool on where the player actually is.
      const near=city.blocks.filter(bb=>Math.hypot(bb.cx-fx,bb.cz-fz)<200);
      const pool=near.length?near:city.blocks;
      const b=pool[this.rng.int(0,pool.length-1)];
      const half=(PITCH-14)/2-1.3;
      const ped={block:b, half, s:this.rng.f()*8*half, dir:this.rng.chance(0.5)?1:-1,
        speed:this.rng.range(1.1,1.7), phase:this.rng.f()*6.28, x:0, z:0, yaw:0, scale:this.rng.range(0.9,1.06),
        tw:this.rng.range(0.82,1.16), hw:this.rng.range(0.92,1.08), lean:this.rng.range(-0.05,0.05)};
      this.peds.push(ped);
      const shirt=this.rng.pick(SHIRTS);
      setCol('torso',i,shirt); setCol('armL',i,shirt); setCol('armR',i,shirt);
      const pant=this.rng.pick(PANTS); setCol('legL',i,pant); setCol('legR',i,pant);
      setCol('head',i,this.rng.pick(SKINS));
      setCol('hair',i,this.rng.pick([0x191413,0x2a1d16,0x3a2a1c,0x101010,0x5a4a3a]));
    }
    for(const k in this.parts) this.parts[k].instanceColor.needsUpdate=true;
  }
  update(dt, t, playerPos){
    const P=this.parts;
    const zero=new THREE.Vector3(0.0001,0.0001,0.0001);
    for(let i=0;i<this.peds.length;i++){
      const p=this.peds[i];
      p.s += p.speed*dt*p.dir;
      const per=8*p.half;
      if(p.s>per) p.s-=per;
      if(p.s<0) p.s+=per;
      const seg=Math.floor(p.s/(2*p.half))%4;
      const u=(p.s%(2*p.half))/(2*p.half);
      let lx,lz,yaw;
      const h=p.half;
      if(seg===0){ lx=-h+u*2*h; lz=-h; yaw=Math.PI/2; }
      else if(seg===1){ lx=h; lz=-h+u*2*h; yaw=0; }
      else if(seg===2){ lx=h-u*2*h; lz=h; yaw=-Math.PI/2; }
      else { lx=-h; lz=h-u*2*h; yaw=Math.PI; }
      if(p.dir<0) yaw+=Math.PI;
      p.x=p.block.cx+lx; p.z=p.block.cz+lz; p.yaw=yaw;
      const dist=Math.hypot(p.x-playerPos.x,p.z-playerPos.z);
      // Near field: a blocky figure at 3 m is a foreground character, not street texture, and ours
      // are not good enough for that. Fade them out between 9 and 15 m so nothing crude fills the
      // frame, and keep the crowd for the middle distance where it reads as a crowd.
      const nearK=THREE.MathUtils.smoothstep(dist, 9, 15);
      const vis=dist<300 && nearK>0.02;
      p.phase += dt*p.speed*3.7;
      const sw=Math.sin(p.phase)*0.5;
      const sw2=Math.cos(p.phase)*0.5;
      const base=new THREE.Matrix4().compose(
        new THREE.Vector3(p.x,WALK_Y,p.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0,yaw,0)),
        new THREE.Vector3(p.scale*nearK,p.scale*nearK,p.scale*nearK));
      const put=(name,ox,oy,oz,rx,sx,sz)=>{
        const local=new THREE.Matrix4().compose(
          new THREE.Vector3(ox,oy,oz),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(rx||0,0,0)),
          new THREE.Vector3(sx||1,1,sz||1));
        const out=base.clone().multiply(local);
        if(!vis) out.scale(zero);
        P[name].setMatrixAt(i,out);
      };
      put('torso',0,1.18,0,0,p.tw,1,p.tw*0.9);
      put('head',0,1.60,0,0,p.hw,1,p.hw);
      put('hair',0,1.615,0,0,p.hw,1,p.hw);
      put('legL',0.10,0.86,0, sw);
      put('legR',-0.10,0.86,0, -sw);
      put('armL',0.26,1.34,0, -sw2);
      put('armR',-0.26,1.34,0, sw2);
    }
    for(const k in P) P[k].instanceMatrix.needsUpdate=true;
  }
}
