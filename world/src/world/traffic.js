import * as THREE from 'three';
import { PITCH } from './textures.js';
import { GRID, HALF } from './city.js';
import { RNG } from '../core/rng.js';

const LANE=3.4;          // lane centre offset from the road centre line
const SPEED=13.5;        // m/s cruising
const CYCLE=26;          // traffic light cycle seconds

// merge simple geometry into one buffer with baked vertex colours
function mergeParts(parts){
  const pos=[], nor=[], col=[];
  const nm=new THREE.Matrix3();
  for(const p of parts){
    const g=p.geo.index? p.geo.toNonIndexed(): p.geo;
    const pa=g.attributes.position, na=g.attributes.normal;
    nm.getNormalMatrix(p.matrix);
    const c=new THREE.Color(p.color);
    const v=new THREE.Vector3(), n=new THREE.Vector3();
    for(let i=0;i<pa.count;i++){
      v.fromBufferAttribute(pa,i).applyMatrix4(p.matrix); pos.push(v.x,v.y,v.z);
      n.fromBufferAttribute(na,i).applyMatrix3(nm).normalize(); nor.push(n.x,n.y,n.z);
      col.push(c.r,c.g,c.b);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.computeBoundingSphere();
  return g;
}

// The body is built along X, but placeCar sets mesh.rotation.y = the travel yaw, whose forward is
// local +Z. Baking the quarter turn into the geometry is the same fix as the player's car in
// actors/car.js: without it every vehicle in the city drives broadside.
function carGeometry(kind){
  const L=kind==='van'?5.4:kind==='sports'?4.4:4.5;
  const W=kind==='van'?2.0:1.84;
  const H=kind==='van'?1.1:0.72;
  const parts=[];
  const M=(x,y,z,rx=0,ry=0,rz=0)=>new THREE.Matrix4().compose(
    new THREE.Vector3(x,y,z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)), new THREE.Vector3(1,1,1));
  parts.push({geo:new THREE.BoxGeometry(L,H,W), matrix:M(0,0.28+H/2,0), color:0xffffff});
  const cabH=kind==='van'?1.0:0.62;
  parts.push({geo:new THREE.BoxGeometry(L*0.52,cabH,W*0.9), matrix:M(-0.15,0.28+H+cabH/2,0), color:0x151a20});
  for(const sx of [-1,1]) for(const sz of [-1,1]){
    parts.push({geo:new THREE.CylinderGeometry(0.33,0.33,0.22,10), matrix:M(sx*L*0.31,0.33,sz*(W/2-0.02),Math.PI/2,0,0), color:0x101114});
  }
  const g=mergeParts(parts);
  g.rotateY(-Math.PI/2);
  return g;
}

export class Traffic{
  constructor(scene, city, opts={}){
    this.scene=scene; this.city=city; this.rng=new RNG(opts.seed||9091);
    this.count=opts.count||34;
    // keep the opening frame's near field clear: a van passing three metres from the camera owns a
    // third of the first picture anybody sees. Not a smarter traffic system, just a clear radius
    // for the first few seconds.
    this.clear=opts.clear||null;
    this.clearT=this.clear? this.clear.seconds : 0;
    this.cars=[];
    this.lights=this.buildLights();
    const mat=new THREE.MeshStandardMaterial({vertexColors:true, roughness:0.45, metalness:0.35});
    const geos={sedan:carGeometry('sedan'), van:carGeometry('van'), sports:carGeometry('sports')};
    const cols=[0x9b1c22,0x1c2a44,0x2b2d30,0xb8bcc0,0x2f4b3a,0x7a6a52,0x1a1c20,0x93552a,0x445566,0xd0d3d6,0xd9b23a];
    for(let i=0;i<this.count;i++){
      const kind=this.rng.pick(['sedan','sedan','sedan','van','sports']);
      const mesh=new THREE.Mesh(geos[kind], mat.clone());
      mesh.material.color.setHex(this.rng.pick(cols));
      mesh.castShadow=true; mesh.receiveShadow=true;
      scene.add(mesh);
      const car={mesh, kind, x:0, z:0, yaw:0, speed:0, from:null, to:null, t:0, len:1, waiting:false, colour:mesh.material.color.getHex()};
      this.cars.push(car);
      this.respawn(car, true);
    }
    // traffic light lamp instances
    this.buildLightMeshes();
  }

  buildLights(){
    const lights=[];
    for(let gx=0;gx<=GRID;gx++) for(let gz=0;gz<=GRID;gz++){
      lights.push({gx,gz,offset:((gx*7+gz*13)%CYCLE)});
    }
    return lights;
  }
  buildHeadlights(){
    const g=new THREE.PlaneGeometry(2.2,2.2);
    const m=new THREE.MeshBasicMaterial({map:this._glowTex(), transparent:true, opacity:0, blending:THREE.AdditiveBlending, depthWrite:false, color:0xfff2d0});
    this.headlights=new THREE.InstancedMesh(g,m,this.count);
    this.headlights.frustumCulled=false;
    this.scene.add(this.headlights);
    this._hlMat=m;
  }
  _glowTex(){
    if(this._gt) return this._gt;
    const c=document.createElement('canvas'); c.width=c.height=128;
    const x=c.getContext('2d');
    const gr=x.createRadialGradient(64,64,0,64,64,64);
    gr.addColorStop(0,'rgba(255,244,214,0.95)'); gr.addColorStop(0.4,'rgba(255,230,170,0.35)'); gr.addColorStop(1,'rgba(255,220,150,0)');
    x.fillStyle=gr; x.fillRect(0,0,128,128);
    const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; this._gt=t; return t;
  }
  buildLightMeshes(){
    const pole=new THREE.CylinderGeometry(0.09,0.09,4.2,6);
    const head=new THREE.BoxGeometry(0.34,0.95,0.3);
    const metal=new THREE.MeshStandardMaterial({color:0x2a2d30, roughness:0.6, metalness:0.5});
    const n=this.lights.length;
    this.poles=new THREE.InstancedMesh(pole,metal,n*2);
    this.heads=new THREE.InstancedMesh(head,metal,n*2);
    this.lamps=new THREE.InstancedMesh(new THREE.SphereGeometry(0.11,8,6),
      new THREE.MeshStandardMaterial({color:0xffffff, emissive:0xffffff, emissiveIntensity:2.2}), n*2*3);
    this.lamps.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(n*2*3*3),3);
    const m=new THREE.Matrix4(), q=new THREE.Quaternion(), v=new THREE.Vector3(), s=new THREE.Vector3(1,1,1);
    let pi=0, li=0;
    for(const L of this.lights){
      const x=L.gx*PITCH-HALF, z=L.gz*PITCH-HALF;
      for(const side of [-1,1]){
        const px=x+side*(7+0.9), pz=z+7+0.9;
        v.set(px,2.1,pz); q.identity(); s.set(1,1,1);
        m.compose(v,q,s); this.poles.setMatrixAt(pi,m);
        v.set(px,4.0,pz); m.compose(v,q,s); this.heads.setMatrixAt(pi,m);
        L['lampIdx'+side]=li;
        for(let k=0;k<3;k++){
          v.set(px, 4.32-k*0.28, pz+0.18); m.compose(v,q,s); this.lamps.setMatrixAt(li+k,m);
        }
        li+=3; pi++;
      }
    }
    this.poles.instanceMatrix.needsUpdate=true;
    this.heads.instanceMatrix.needsUpdate=true;
    this.lamps.instanceMatrix.needsUpdate=true;
    this.scene.add(this.poles,this.heads,this.lamps);
    this.buildHeadlights();
    this._lampPhase=-1;
  }
  phaseAt(L,t){
    const p=((t+L.offset)%CYCLE+CYCLE)%CYCLE;
    if(p<11) return 'NS';      // north-south green
    if(p<13) return 'NSy';
    if(p<24) return 'EW';
    return 'EWy';
  }
  updateLamps(t){
    const key=Math.floor(t/1);
    if(key===this._lampPhase) return;
    this._lampPhase=key;
    const arr=this.lamps.instanceColor.array;
    for(const L of this.lights){
      const ph=this.phaseAt(L,t);
      for(const side of [-1,1]){
        const li=L['lampIdx'+side];
        const set=(k,c)=>{ arr[(li+k)*3]=c[0]; arr[(li+k)*3+1]=c[1]; arr[(li+k)*3+2]=c[2]; };
        const off=[0.05,0.05,0.05];
        const red=[1.0,0.09,0.05], yel=[1.0,0.62,0.05], grn=[0.12,1.0,0.35];
        set(0, ph==='EW'? red : (ph==='EWy'? yel : off));
        set(1, (ph==='NSy'||ph==='EWy')? yel : off);
        set(2, ph==='NS'? grn : off);
      }
    }
    this.lamps.instanceColor.needsUpdate=true;
  }

  respawn(car, initial=false){
    const rng=this.rng;
    let gx=rng.int(0,GRID-1), gz=rng.int(0,GRID-1);
    if(this._near && !initial){
      const c=this._near;
      gx=Math.max(0,Math.min(GRID-1,Math.round((c.x+HALF)/PITCH)+rng.int(-4,4)));
      gz=Math.max(0,Math.min(GRID-1,Math.round((c.z+HALF)/PITCH)+rng.int(-4,4)));
    }
    const horiz=rng.chance(0.5);
    const dir=rng.chance(0.5)?1:-1;
    const from=horiz?[gx,gz]:[gx,gz];
    const to=horiz?[gx+dir,gz]:[gx,gz+dir];
    if(to[0]<0||to[0]>GRID||to[1]<0||to[1]>GRID){ this.respawn(car,initial); return; }
    car.from=from; car.to=to; car.t=initial?rng.f():0;
    car.speed=SPEED*(0.75+rng.f()*0.3);
    car.len=PITCH;
    this.placeCar(car);
  }
  nodePos(n){ return new THREE.Vector2(n[0]*PITCH-HALF, n[1]*PITCH-HALF); }

  placeCar(car){
    const a=this.nodePos(car.from), b=this.nodePos(car.to);
    const dx=b.x-a.x, dz=b.y-a.y;
    const len=Math.hypot(dx,dz);
    const ux=dx/len, uz=dz/len;
    // right-hand traffic: offset to the right of travel direction
    const rx=-uz, rz=ux;
    const px=a.x+dx*car.t + rx*LANE;
    const pz=a.y+dz*car.t + rz*LANE;
    // lx/lz is where the lane wants the car; ox/oz is how far a collision has knocked it off that
    // line, and it decays back over a second or two (see world/collide.js)
    car.lx=px; car.lz=pz;
    car.x=px+(car.ox||0); car.z=pz+(car.oz||0);
    car.yaw=Math.atan2(ux,uz);
    car.mesh.position.set(car.x,0,car.z);
    car.mesh.rotation.y=car.yaw+(car.knockYaw||0);
  }

  // distance along the current edge remaining to the stop line
  remaining(car){ return (1-car.t)*PITCH; }

  update(dt,t,playerPos){
    this._near=playerPos;
    this.updateLamps(t);
    if(this.clearT>0 && this.clear){
      this.clearT-=dt;
      for(const car of this.cars){
        if(Math.hypot(car.x-this.clear.x, car.z-this.clear.z) < this.clear.r){
          // respawn biases toward the player, so keep trying until it is properly away
          for(let k=0;k<8;k++){
            this.respawn(car);
            if(Math.hypot(car.x-this.clear.x, car.z-this.clear.z) > this.clear.r*2.2) break;
          }
        }
      }
    }
    for(const car of this.cars){
      // distance from player: skip far cars cheaply
      const dx=car.x-playerPos.x, dz=car.z-playerPos.z;
      const d2=dx*dx+dz*dz;
      if(d2>420*420){ this.respawn(car); continue; }
      const L=this.lights.find(l=>l.gx===car.to[0]&&l.gz===car.to[1]);
      const ph=L? this.phaseAt(L,t):'NS';
      const movingX=car.to[0]!==car.from[0];
      const green = movingX? (ph==='EW') : (ph==='NS');
      const yellow = movingX? (ph==='EWy') : (ph==='NSy');
      const rem=this.remaining(car);
      let target=SPEED*(0.8+((car.colour%7)/7)*0.25);
      // stop for red / amber at the line
      if(!green && rem<18){
        const stopDist=rem-1.2;
        target=Math.min(target, Math.max(0, stopDist*0.9));
        if(rem<2.2) target=0;
      } else if(yellow && rem<9) target=Math.min(target, rem*1.1);
      // follow the car ahead on the same edge
      let gap=1e9;
      for(const o of this.cars){
        if(o===car||!o.from) continue;
        if(o.from[0]!==car.from[0]||o.from[1]!==car.from[1]||o.to[0]!==car.to[0]||o.to[1]!==car.to[1]) continue;
        if(o.t>car.t) gap=Math.min(gap,(o.t-car.t)*PITCH);
      }
      if(gap<14) target=Math.min(target, Math.max(0,(gap-6)*1.6));
      car.speed += (target-car.speed)*Math.min(1,dt*(target<car.speed?3.2:1.6));
      if(car.speed<0.05) car.speed=0;
      // advance
      car.t += (car.speed*dt)/PITCH;
      if(car.t>=1){
        // arrive at the node: choose a new direction
        car.t=0; car.from=car.to;
        const prev=car.from;
        const options=[];
        const dirs=[[1,0],[-1,0],[0,1],[0,-1]];
        const back=[prev[0]-(car.to[0]-prev[0]), prev[1]-(car.to[1]-prev[1])];
        for(const d of dirs){
          const n=[prev[0]+d[0], prev[1]+d[1]];
          if(n[0]<0||n[0]>GRID||n[1]<0||n[1]>GRID) continue;
          if(d[0]===back[0]-prev[0] && d[1]===back[1]-prev[1]) continue;
          options.push(n);
        }
        if(!options.length){ this.respawn(car); continue; }
        // prefer going straight
        const straight=[prev[0]+(car.to[0]-prev[0]), prev[1]+(car.to[1]-prev[1])];
        let next=options.find(o=>o[0]===straight[0]&&o[1]===straight[1]);
        if(!next || this.rng.chance(0.45)) next=this.rng.pick(options);
        car.to=next;
      }
      this.placeCar(car);
    }
    if(this.headlights){
      const m=new THREE.Matrix4(), q=new THREE.Quaternion(), v=new THREE.Vector3(), sc=new THREE.Vector3(1,1,1);
      for(let i=0;i<this.cars.length;i++){
        const c=this.cars[i];
        const f=new THREE.Vector3(Math.sin(c.yaw),0,Math.cos(c.yaw));
        v.set(c.x+f.x*2.4, 0.62, c.z+f.z*2.4);
        q.setFromEuler(new THREE.Euler(-Math.PI/2, 0, -c.yaw));
        m.compose(v,q,sc); this.headlights.setMatrixAt(i,m);
      }
      this.headlights.instanceMatrix.needsUpdate=true;
    }
  }
  setNight(n){ if(this._hlMat) this._hlMat.opacity=n*0.55; }
}
