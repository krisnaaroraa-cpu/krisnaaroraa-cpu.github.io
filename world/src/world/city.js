import * as THREE from 'three';
import { RNG } from '../core/rng.js';
import { PITCH, makeRoadTexture, makeWalkTexture, makeGrassTexture, makeGlowTexture, makeFacadeTextures, makeShopInteriorTexture, makeShopGlassTexture, makeSignNameTexture } from './textures.js';

export const ROAD=14, WALK=4, LOT=54, GRID=14, HALF=(GRID*PITCH)/2, WALK_Y=0.16;

// `?trees=old` keeps the previous single-ball crown so a before/after crop can compare two tree
// designs with everything else identical. Nothing ships with this on.
const OLD_TREES = new URLSearchParams(location.search).get('trees')==='old';

const PAL = {
  glass:    [0x4e5b66,0x59656f,0x44505a,0x63707a,0x3d4852,0x6b7a80,0x546a72,0x3f5560],
  concrete: [0x9c968c,0x8e8a83,0xa7a29a,0x847f78,0xb0aaa0,0xbfb4a2,0x9a8f7e,0xc2b8a6,0x8c8478],
  brick:    [0x8b5a46,0x7b4f3e,0x96624c,0x6d4638,0xa06a52,0xb07a5e,0x6a4238],
  ind:      [0x74787c,0x646a6d,0x7e8079,0x6b6f66,0x8a8478],
  trim:     [0x2a2c2e,0x33342f,0x24262a],
};

/* ---------- facade material: mipmapped window atlas, vertex-tinted ---------- */
// The atlas holds a grid of window cells, so one texture tile is ATLAS_CELLS windows wide. UVs
// are world/(pitch*ATLAS_CELLS): using the pitch alone made every window 0.5 m across, which is
// why the skyline read as graph paper.
let ATLAS_CELLS=6;
function makeFacadeMaterial(tex){
  if(tex && tex.cells) ATLAS_CELLS=tex.cells;
  return new THREE.MeshStandardMaterial({
    map: tex.map, emissiveMap: tex.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0,
    vertexColors: true, roughness: 0.88, metalness: 0.02,
  });
}

/* ---------- building geometry accumulator ---------- */
class Mesher{
  constructor(){
    this.p=[]; this.n=[]; this.c=[]; this.uv=[];
    this.rp=[]; this.rn=[]; this.rc=[];
  }
  // Floor height varies per building. A single cell size for the whole city is what makes the
  // skyline read as cubes: every tower ends up with the same window rhythm. Seeded per building,
  // the rhythm differs from one to the next while staying consistent within a facade.
  cellFor(style, seed=0){
    const PITCHES=[2.9, 3.8, 4.8];   // three rhythms, assigned by style, jittered within a few %
    const pi = style>1.5 ? 0 : (style>0.5 ? 1 : 2);
    const k = 0.95 + (((seed*2654435761)>>>0)%17)/17*0.10;
    const base=PITCHES[Math.max(0,Math.min(2,pi))]*k*ATLAS_CELLS;
    return [base, base*0.92];
  }
  quad(a,b,c,d,nrm,col,style,seed){
    const roof=Math.abs(nrm[1])>0.5;
    const solid=style===-2;
    const cell=this.cellFor(style, seed||0);
    const along=Math.abs(nrm[0])>0.5 ? 2 : 0;
    const ou=(seed*0.1371)%1.0, ov=(seed*0.2197)%1.0;
    const tri=(v0,v1,v2)=>{
      if(roof){
        this.rp.push(...v0,...v1,...v2);
        for(let i=0;i<3;i++) this.rn.push(nrm[0],nrm[1],nrm[2]);
        this.rc.push(col.r*0.7,col.g*0.7,col.b*0.7);
        return;
      }
      this.p.push(...v0,...v1,...v2);
      for(let i=0;i<3;i++) this.n.push(nrm[0],nrm[1],nrm[2]);
      for(let i=0;i<3;i++) this.c.push(col.r,col.g,col.b);
      if(solid){ for(let i=0;i<3;i++) this.uv.push(0.035,0.035); }
      else this.uv.push(v0[along]/cell[0]+ou, v0[1]/cell[1]+ov,
                    v1[along]/cell[0]+ou, v1[1]/cell[1]+ov,
                    v2[along]/cell[0]+ou, v2[1]/cell[1]+ov);
    };
    tri(a,b,c); tri(a,c,d);
  }
  box(x0,y0,z0,x1,y1,z1,col,style,seed){
    const n=(x,y,z)=>[x,y,z];
    this.quad([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],n(1,0,0),col,style,seed);
    this.quad([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],n(-1,0,0),col,style,seed);
    this.quad([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],n(0,0,1),col,style,seed);
    this.quad([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],n(0,0,-1),col,style,seed);
    this.quad([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],n(0,1,0),col,-1,seed);
  }
  build(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p,3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n,3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c,3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv,2));
    g.computeBoundingSphere();
    return g;
  }
  buildRoof(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.rp,3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.rn,3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rc,3));
    g.computeBoundingSphere();
    return g;
  }
}

/* ---------- instanced prop helper ---------- */
class Batch{
  constructor(geo, mat){ this.geo=geo; this.mat=mat; this.mats=[]; this.cols=[]; }
  add(m,col){ this.mats.push(m.clone()); this.cols.push(col||null); }
  commit(parent, shadows=true){
    if(!this.mats.length) return null;
    const im=new THREE.InstancedMesh(this.geo,this.mat,this.mats.length);
    this.mats.forEach((m,i)=>im.setMatrixAt(i,m));
    im.instanceMatrix.needsUpdate=true;
    if(this.cols.some(c=>c)){
      const arr=new Float32Array(this.mats.length*3);
      this.cols.forEach((c,i)=>{ const cc=c||new THREE.Color(0xffffff); arr[i*3]=cc.r; arr[i*3+1]=cc.g; arr[i*3+2]=cc.b; });
      im.instanceColor=new THREE.InstancedBufferAttribute(arr,3);
    }
    im.castShadow=shadows; im.receiveShadow=shadows;
    parent.add(im); return im;
  }
}

export class City{
  constructor(scene, opts={}){
    this.scene=scene; this.rng=new RNG(opts.seed||20261218);
    this.group=new THREE.Group(); scene.add(this.group);
    this.colliders=[]; this.grid=new Map(); this.cell=20; this.buildingList=[];
    this.parking=[]; this.lampPositions=[]; this.parkBlocks=[];
    this.blocks=[]; this.PITCH=PITCH;
    this.tex=makeFacadeTextures();
    this.mat=makeFacadeMaterial(this.tex);
    this.roofMat=new THREE.MeshStandardMaterial({vertexColors:true, roughness:0.95, metalness:0.0});
    // shared materials for rooftop clutter: these used to be built per building, which
    // cost ~700 unique materials and one draw call each
    this.beaconMat=new THREE.MeshStandardMaterial({color:0xff3322, emissive:0xff2211, emissiveIntensity:2});
    this.tankMat=new THREE.MeshStandardMaterial({color:0x6b5344, roughness:0.9});
    this.coneMat=new THREE.MeshStandardMaterial({color:0x4a3a30, roughness:0.9});
    this.legMat=new THREE.MeshStandardMaterial({color:0x3a3a3a});
    this.build();
    this.indexColliders();
  }

  /* ---------- collision ---------- */
  addCollider(x0,z0,x1,z1,h=10){
    this.colliders.push({x0,z0,x1,z1,h});
  }
  indexColliders(){
    this.grid.clear();
    for(const b of this.colliders){
      const cx0=Math.floor(b.x0/this.cell), cx1=Math.floor(b.x1/this.cell);
      const cz0=Math.floor(b.z0/this.cell), cz1=Math.floor(b.z1/this.cell);
      for(let cx=cx0;cx<=cx1;cx++) for(let cz=cz0;cz<=cz1;cz++){
        const k=cx+','+cz; let a=this.grid.get(k); if(!a){ a=[]; this.grid.set(k,a); } a.push(b);
      }
    }
  }
  nearBoxes(x,z,r=1){
    const out=[];
    const cx0=Math.floor((x-r)/this.cell), cx1=Math.floor((x+r)/this.cell);
    const cz0=Math.floor((z-r)/this.cell), cz1=Math.floor((z+r)/this.cell);
    for(let cx=cx0;cx<=cx1;cx++) for(let cz=cz0;cz<=cz1;cz++){
      const a=this.grid.get(cx+','+cz); if(a) for(const b of a) if(!out.includes(b)) out.push(b);
    }
    return out;
  }
  // push a circle out of buildings; returns {x,z,hit}
  resolveCircle(x,z,r){
    let hit=false;
    for(const b of this.nearBoxes(x,z,r+1)){
      const nx=Math.max(b.x0,Math.min(x,b.x1)), nz=Math.max(b.z0,Math.min(z,b.z1));
      let dx=x-nx, dz=z-nz; let d=Math.hypot(dx,dz);
      if(d<r){
        hit=true;
        if(d<1e-4){ // centre inside box: push to nearest face
          const l=x-b.x0, rr=b.x1-x, t=z-b.z0, bt=b.z1-z;
          const m=Math.min(l,rr,t,bt);
          if(m===l) x=b.x0-r; else if(m===rr) x=b.x1+r; else if(m===t) z=b.z0-r; else z=b.z1+r;
        } else {
          const k=(r-d)/d; x+=dx*k; z+=dz*k;
        }
      }
    }
    return {x,z,hit};
  }
  rayBoxes(ox,oz,dx,dz,maxT){
    let best=maxT;
    const steps=Math.ceil(maxT/4);
    for(let i=1;i<=steps;i++){
      const t=Math.min(maxT, i*4);
      const px=ox+dx*t, pz=oz+dz*t;
      for(const b of this.nearBoxes(px,pz,0.5)){
        if(px>b.x0-0.35&&px<b.x1+0.35&&pz>b.z0-0.35&&pz<b.z1+0.35){ return Math.max(0,t-2); }
      }
    }
    return best;
  }
  groundY(x,z){
    // sidewalk / lot platforms sit at WALK_Y; roads at 0
    const cx=Math.floor((x+HALF)/PITCH), cz=Math.floor((z+HALF)/PITCH);
    if(cx<0||cz<0||cx>=GRID||cz>=GRID) return 0;
    const lx=(x+HALF)-cx*PITCH, lz=(z+HALF)-cz*PITCH;
    const inset=ROAD/2;
    if(lx>inset && lx<PITCH-inset && lz>inset && lz<PITCH-inset) return WALK_Y;
    return 0;
  }

  /* ---------- build ---------- */
  build(){
    this.buildGround();
    this.buildBlocks();
    this.buildProps();
    this.buildStreetDetail();
    this.buildContactAO();
  }

  buildGround(){
    const road=makeRoadTexture(); road.repeat.set(GRID,GRID);
    const size=GRID*PITCH;
    const g=new THREE.PlaneGeometry(size,size);
    const m=new THREE.MeshStandardMaterial({map:road, roughness:0.94, metalness:0.0, color:0xffffff});
    const mesh=new THREE.Mesh(g,m); mesh.rotation.x=-Math.PI/2; mesh.receiveShadow=true;
    this.group.add(mesh);
    // outer apron so the world doesn't end at the last block
    const apron=new THREE.Mesh(new THREE.PlaneGeometry(4000,4000), new THREE.MeshStandardMaterial({color:0x24262a, roughness:0.95}));
    apron.rotation.x=-Math.PI/2; apron.position.y=-0.02; apron.receiveShadow=false; this.group.add(apron);
  }

  buildBlocks(){
    const rng=this.rng;
    const walkTex=makeWalkTexture();
    const grassTex=makeGrassTexture();
    const walkMat=new THREE.MeshStandardMaterial({map:walkTex, roughness:0.92});
    const grassMat=new THREE.MeshStandardMaterial({map:grassTex, roughness:1.0});
    const mid=(GRID-1)/2;

    for(let i=0;i<GRID;i++) for(let j=0;j<GRID;j++){
      const cx=(i+0.5)*PITCH-HALF, cz=(j+0.5)*PITCH-HALF;
      const d=Math.max(Math.abs(i-mid), Math.abs(j-mid));
      let zone = d<=2 ? 'core' : d<=4 ? 'mid' : 'outer';
      if(zone==='outer' && j>=GRID-3 && i>=4 && i<=9) zone='industrial';
      const isPark = (zone!=='core') && rng.chance(zone==='outer'?0.16:0.05);
      const block={i,j,cx,cz,zone,park:isPark};
      this.blocks.push(block);

      // sidewalk slab (full block footprint)
      const bw=PITCH-ROAD;
      const slab=new THREE.Mesh(new THREE.BoxGeometry(bw,WALK_Y,bw), walkMat);
      slab.position.set(cx,WALK_Y/2,cz); slab.receiveShadow=true; slab.castShadow=false;
      this.group.add(slab);
      // kerb line
      const kerbMat=new THREE.MeshStandardMaterial({color:0x9a9890, roughness:0.9});
      const kerbGeo=new THREE.BoxGeometry(bw,0.18,0.5);
      for(const s of [-1,1]){
        const k1=new THREE.Mesh(kerbGeo,kerbMat); k1.position.set(cx,WALK_Y/2,cz+s*(bw/2-0.25)); this.group.add(k1);
        const k2=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.18,bw),kerbMat); k2.position.set(cx+s*(bw/2-0.25),WALK_Y/2,cz); this.group.add(k2);
      }

      if(isPark){ this.parkBlocks.push(block); this.buildPark(block, grassMat); continue; }

      // lot area for buildings
      const lotHalf=LOT/2;
      const plots=this.splitPlots(rng, zone, lotHalf);
      for(const p of plots) this.buildBuilding(cx+p.x, cz+p.z, p.w, p.d, zone, rng);
    }
  }

  splitPlots(rng, zone, half){
    const plots=[];
    const k = zone==='core' ? rng.int(1,2) : zone==='mid' ? rng.int(2,3) : rng.int(2,4);
    if(k===1){ plots.push({x:0,z:0,w:half*2-3,d:half*2-3}); return plots; }
    const alongX = rng.chance(0.5);
    const total = half*2;
    const gap=2.4;
    const each=(total-gap*(k-1))/k;
    for(let n=0;n<k;n++){
      const off=-half+each/2+n*(each+gap);
      let w=each-1.5, d=total-3;
      if(rng.chance(0.45)){
        // split in depth
        const dd=(total-3-gap)/2;
        const zoff=(total-3)/2-dd/2;
        const d1=dd-1.2, d2=dd-1.2;
        if(alongX){
          plots.push({x:off,z:-zoff,w:w*0.92,d:d1});
          plots.push({x:off,z:zoff,w:w*0.92,d:d2});
        } else {
          plots.push({x:-zoff,z:off,w:d1,d:w*0.92});
          plots.push({x:zoff,z:off,w:d2,d:w*0.92});
        }
        continue;
      }
      if(alongX) plots.push({x:off,z:0,w:w,d:d});
      else plots.push({x:0,z:off,w:d,d:w});
    }
    return plots;
  }

  buildBuilding(cx,cz,w,d,zone,rng){
    const style = zone==='core' ? (rng.chance(0.75)?0:1)
      : zone==='mid' ? (rng.chance(0.4)?0:1)
      : zone==='industrial' ? 2 : (rng.chance(0.2)?0:1);
    const pal = zone==='core'?PAL.glass : zone==='mid'?(rng.chance(0.5)?PAL.concrete:PAL.glass)
      : zone==='industrial'?PAL.ind : (rng.chance(0.55)?PAL.brick:PAL.concrete);
    const base=new THREE.Color(rng.pick(pal));
    base.offsetHSL(rng.range(-0.02,0.02), rng.range(-0.05,0.05), rng.range(-0.06,0.06));
    let h = zone==='core' ? rng.range(38,150) : zone==='mid' ? rng.range(18,46)
      : zone==='industrial' ? rng.range(8,15) : rng.range(9,24);
    if(zone==='core' && rng.chance(0.12)) h=rng.range(150,210);

    const x0=cx-w/2, x1=cx+w/2, z0=cz-d/2, z1=cz+d/2;
    this.buildingList.push({x0,x1,z0,z1,h,zone,style,cx,cz,w,d});
    const seed=rng.range(1,999);
    const m=this.mesher||(this.mesher=new Mesher());

    // tiered massing for taller buildings
    const tiers = h>34 ? (h>80?3:2) : 1;
    let y=0, cw=w, cd=d, ccx=cx, ccz=cz;
    const heights = tiers===1?[h]: tiers===2?[h*0.62,h*0.38]:[h*0.5,h*0.3,h*0.2];
    for(let t=0;t<tiers;t++){
      const th=heights[t];
      const nx0=ccx-cw/2, nx1=ccx+cw/2, nz0=ccz-cd/2, nz1=ccz+cd/2;
      const col=base.clone().offsetHSL(0,0,t*0.012);
      m.box(nx0,y,nz0,nx1,y+th,nz1,col,style,seed);
      // the shaft stops before the parapet: a solid cornice band is the vertical break that
      // stops a facade reading as one grid from kerb to roof
      const cor=col.clone().multiplyScalar(0.86);
      m.box(nx0-0.22,y+th-0.95,nz0-0.22,nx1+0.22,y+th,nz1+0.22,cor,-2,seed);
      if(th>26) m.box(nx0-0.10,y+th*0.52,nz0-0.10,nx1+0.10,y+th*0.52+0.38,nz1+0.10,cor,-2,seed);
      // Floor rhythm. A tower is a stack of floors, and at 80 m one floor is a single pixel, so the
      // thing that reads is the group: a shallow band every four floors, catching the light on its
      // top edge and shadowing under it. Without this a 40-storey tower is one texture from kerb to
      // parapet, which is why the skyline read as flat-topped boxes even with the setbacks in.
      if(h>40 && th>18){
        const bandCol=col.clone().multiplyScalar(0.90);
        const step=14.4;
        for(let by=y+step; by<th-4+y; by+=step){
          m.box(nx0-0.11,by,nz0-0.11,nx1+0.11,by+0.16,nz1+0.11,bandCol,-2,seed);
        }
      }
      // parapet: the same heavy dark cap on every roof made the skyline look like a uniform.
      // Height, depth and value vary, and a low building has no cap at all.
      if(h>=12){
        const pc=col.clone().multiplyScalar(0.70+((seed*13)%5)*0.045);
        const ph=0.45+((seed*7)%4)*0.24;
        const pt=0.20+((seed*11)%3)*0.13;
        m.box(nx0,y+th,nz0,nx1,y+th+ph,nz0+pt,pc,-1,seed);
        m.box(nx0,y+th,nz1-pt,nx1,y+th+ph,nz1,pc,-1,seed);
        m.box(nx0,y+th,nz0,nx0+pt,y+th+ph,nz1,pc,-1,seed);
        m.box(nx1-pt,y+th,nz0,nx1,y+th+ph,nz1,pc,-1,seed);
      }
      y+=th;
      const shrink = tiers===2 ? 0.72 : 0.66;
      cw*=shrink; cd*=shrink;
      if(t===0){ this.addCollider(nx0-0.2,nz0-0.2,nx1+0.2,nz1+0.2,h); }
    }
    // rooftop clutter, placed on the TOP TIER's footprint rather than the ground footprint: the
    // towers are set back, so anything positioned from w/d was hanging in the air past the setback.
    const top=y, topW=cw, topD=cd;
    const rc=new THREE.Color(0x55585c);
    const nAC=rng.int(1,4);
    for(let k=0;k<nAC;k++){
      const aw=rng.range(1.6,3.4), ad=rng.range(1.6,3.4), ah=rng.range(0.8,1.8);
      const ax=rng.range(-topW/4,topW/4), az=rng.range(-topD/4,topD/4);
      m.box(cx+ax-aw/2,top,cz+az-ad/2,cx+ax+aw/2,top+ah,cz+az+ad/2,rc,-1,seed);
    }
    if(h>40 && rng.chance(0.6)){
      const mx=cx+rng.range(-topW/6,topW/6), mz=cz+rng.range(-topD/6,topD/6);
      m.box(mx-0.12,top,mz-0.12,mx+0.12,top+rng.range(6,18),mz+0.12,new THREE.Color(0x8a8d90),-1,seed);
      const bl=new THREE.Mesh(this.beaconGeo||(this.beaconGeo=new THREE.SphereGeometry(0.22,6,5)), this.beaconMat);
      bl.position.set(mx,top+16,mz); this.group.add(bl);
    }
    if(zone==='outer' && style===1 && rng.chance(0.35)){
      // rooftop water tank
      const tx=cx+rng.range(-topW/5,topW/5), tz=cz+rng.range(-topD/5,topD/5);
      const tank=new THREE.Mesh(this.tankGeo||(this.tankGeo=new THREE.CylinderGeometry(1.5,1.5,3,10)), this.tankMat);
      tank.position.set(tx,top+2.6,tz); tank.castShadow=true; this.group.add(tank);
      const cone=new THREE.Mesh(this.coneGeo||(this.coneGeo=new THREE.ConeGeometry(1.65,0.9,10)), this.coneMat);
      cone.position.set(tx,top+4.5,tz); this.group.add(cone);
      for(const sx of [-1,1]) for(const sz of [-1,1]){
        const leg=new THREE.Mesh(this.legGeo||(this.legGeo=new THREE.BoxGeometry(0.12,2.6,0.12)), this.legMat);
        leg.position.set(tx+sx*1.1,top+1.3,tz+sz*1.1); this.group.add(leg);
      }
    }
  }

  buildPark(block, grassMat){
    const rng=this.rng;
    const {cx,cz}=block;
    const w=PITCH-ROAD-6;
    // a margin of bare earth under and around the lawn: real ground does not stop at a hard
    // line against the pavement, and one flat green rectangle reads as a rug
    const soil=new THREE.Mesh(new THREE.BoxGeometry(w+1.6,0.04,w+1.6), new THREE.MeshStandardMaterial({color:0x6b6152, roughness:1}));
    soil.position.set(cx,WALK_Y+0.012,cz); soil.receiveShadow=true; this.group.add(soil);
    const grass=new THREE.Mesh(new THREE.BoxGeometry(w-1.1,0.05,w-1.1), grassMat);
    grass.position.set(cx,WALK_Y+0.03,cz); grass.receiveShadow=true; this.group.add(grass);
    // paths
    const pathMat=new THREE.MeshStandardMaterial({color:0xb8b2a4, roughness:0.95});
    const p1=new THREE.Mesh(new THREE.BoxGeometry(w,0.06,3.2), pathMat); p1.position.set(cx,WALK_Y+0.03,cz); p1.receiveShadow=true; this.group.add(p1);
    const p2=new THREE.Mesh(new THREE.BoxGeometry(3.2,0.06,w), pathMat); p2.position.set(cx,WALK_Y+0.03,cz); p2.receiveShadow=true; this.group.add(p2);
    // trees
    const n=rng.int(10,18);
    for(let k=0;k<n;k++){
      const x=cx+rng.range(-w/2+2,w/2-2), z=cz+rng.range(-w/2+2,w/2-2);
      if(Math.abs(x-cx)<2.4||Math.abs(z-cz)<2.4) continue;
      this.addTree(x,z,rng.range(0.9,1.5));
    }
    // benches
    for(let k=0;k<4;k++){
      const x=cx+rng.range(-w/2+3,w/2-3), z=cz+rng.range(-w/2+3,w/2-3);
      if(Math.abs(x-cx)<2.6&&Math.abs(z-cz)<2.6) continue;
      this.addBench(x,z, rng.range(0,Math.PI));
    }
  }

  addTree(x,z,s=1){
    if(!this.treeBatch) return;
    // Deterministic from the position: the same tree grows in the same place on every load, so a
    // before/after crop compares two designs rather than two rolls of the dice.
    let hh=((Math.floor(x*97)*73856093)^(Math.floor(z*97)*19349663))|0;
    const rnd=()=>{ hh=(hh*1664525+1013904223)&0x7fffffff; return hh/0x7fffffff; };
    const rot=rnd()*6.28;
    if(OLD_TREES){
      const m=new THREE.Matrix4();
      m.compose(new THREE.Vector3(x,WALK_Y,z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0,rot,0)), new THREE.Vector3(s,s,s));
      this.treeBatch.add(m);
      const cs=s*(0.78+rnd()*0.85);
      const l1=new THREE.Matrix4();
      l1.compose(new THREE.Vector3(x, WALK_Y+3.2*s+0.45*cs, z),
                 new THREE.Quaternion().setFromEuler(new THREE.Euler(0,rot*1.7,0)),
                 new THREE.Vector3(cs, cs*0.82, cs));
      this.leafBatch.add(l1, this.leafTones[(rnd()*this.leafTones.length)|0]);
      if(rnd()<0.65){
        const l2=new THREE.Matrix4();
        l2.compose(new THREE.Vector3(x+(rnd()-0.5)*1.1*s, WALK_Y+3.2*s+1.25*cs, z+(rnd()-0.5)*1.1*s),
                   new THREE.Quaternion().setFromEuler(new THREE.Euler(0,rot,0)),
                   new THREE.Vector3(cs*0.62, cs*0.55, cs*0.62));
        this.leafBatch.add(l2, this.leafTones[(rnd()*this.leafTones.length)|0]);
      }
      return;
    }
    // Trunk. The old one sat centred on the pavement, so half its length was under the ground and
    // the crown floated on the stub: height and thickness now vary and the base sits on the kerb.
    const th=s*(0.8+rnd()*0.45), tw=0.8+rnd()*0.5, lean=(rnd()-0.5)*0.1;
    const trunkH=3.2*th;
    this.treeBatch.add(new THREE.Matrix4().compose(
      new THREE.Vector3(x,WALK_Y+trunkH*0.5,z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(lean,rot,lean*0.7)),
      new THREE.Vector3(tw,th,tw)));
    // Branches off the top third, so the crown sits on something and the silhouette breaks the
    // vertical line. Two or three, at uneven angles, is enough at street distance.
    const topY=WALK_Y+trunkH;
    const branches=2+((rnd()*2)|0);
    for(let i=0;i<branches;i++){
      const a=rot+i*2.1+rnd()*0.9, bl=0.5+rnd()*0.3;
      this.treeBatch.add(new THREE.Matrix4().compose(
        new THREE.Vector3(x+Math.sin(a)*0.3*tw, topY-trunkH*(0.18+rnd()*0.2), z+Math.cos(a)*0.3*tw),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.cos(a)*0.8,a,Math.sin(a)*0.8)),
        new THREE.Vector3(tw*0.5,bl,tw*0.5)));
    }
    // Crown: four to five lobes instead of one ball. One faceted sphere has a hard polygon edge
    // against the sky and a single tone inside it, which is exactly why it read as a cutout.
    if(!this.leafBatch) return;
    const cs=s*(0.8+rnd()*0.5);
    const nT=this.leafTones.length;
    const i0=(rnd()*nT)|0, i1=(i0+1+((rnd()*2)|0))%nT;
    const lobes=4+((rnd()*2)|0);
    for(let i=0;i<lobes;i++){
      const a=(i/lobes)*6.28+rnd()*0.8;
      const rad=(i===0?0:(0.38+rnd()*0.5))*cs;
      const yy=topY-0.3*cs+(i===0?0.35*cs:rnd()*1.0*cs);
      const lc=cs*(i===0?0.92:(0.5+rnd()*0.42));
      this.leafBatch.add(new THREE.Matrix4().compose(
        new THREE.Vector3(x+Math.sin(a)*rad, yy, z+Math.cos(a)*rad),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd()*0.5,rnd()*6.28,rnd()*0.5)),
        new THREE.Vector3(lc,lc*(0.7+rnd()*0.32),lc)), (i%2)?this.leafTones[i1]:this.leafTones[i0]);
    }
  }

  // Contact darkening where the pavement meets the kerb and where a wall meets the ground.
  // The sun's shadow edge is crisp because half a degree of sun is a one-pixel penumbra at street
  // distance, so the softness has to come from occlusion at the joint, not from blurring the map.
  // Alpha is deliberately low: if removing it is not noticeable, it is tuned right.
  buildContactAO(){
    const c=document.createElement('canvas'); c.width=4; c.height=64;
    const g2=c.getContext('2d');
    const grd=g2.createLinearGradient(0,0,0,64);
    grd.addColorStop(0,'rgba(0,0,0,0.34)');
    grd.addColorStop(0.30,'rgba(0,0,0,0.15)');
    grd.addColorStop(1,'rgba(0,0,0,0)');
    g2.fillStyle=grd; g2.fillRect(0,0,4,64);
    const tex=new THREE.CanvasTexture(c);
    tex.wrapS=THREE.RepeatWrapping; tex.wrapT=THREE.ClampToEdgeWrapping;
    const mat=new THREE.MeshBasicMaterial({map:tex, transparent:true, depthWrite:false, color:0xffffff});
    const geo=new THREE.PlaneGeometry(1,1);
    const mats=[];
    // A strip whose dark edge faces +x, -x, +z or -z. Rotation order YXZ lays the quad flat first,
    // then yaws it, so the gradient runs across the joint in the direction asked for.
    const strip=(cx,cz,len,y,depth,dir)=>{
      const rotY = dir==='+z'?Math.PI : dir==='-z'?0 : dir==='+x'?-Math.PI/2 : Math.PI/2;
      const ox = dir==='+x'?depth/2 : dir==='-x'?-depth/2 : 0;
      const oz = dir==='+z'?depth/2 : dir==='-z'?-depth/2 : 0;
      mats.push(new THREE.Matrix4().compose(
        new THREE.Vector3(cx+ox,y,cz+oz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI/2,rotY,0,'YXZ')),
        new THREE.Vector3(len,depth,1)));
    };
    const bw=PITCH-ROAD-2.2;
    for(const b of this.blocks){
      const e=bw/2;
      // road side of the kerb: dark at the kerb, fading out over 0.9 m of asphalt
      strip(b.cx, b.cz+e+0.02, bw+1.2, 0.012, 0.9, '+z');
      strip(b.cx, b.cz-e-0.02, bw+1.2, 0.012, 0.9, '-z');
      strip(b.cx+e+0.02, b.cz, bw+1.2, 0.012, 0.9, '+x');
      strip(b.cx-e-0.02, b.cz, bw+1.2, 0.012, 0.9, '-x');
      // pavement side: the same joint seen from the walk, over 0.5 m
      strip(b.cx, b.cz+e-0.02, bw+1.0, WALK_Y+0.006, 0.5, '-z');
      strip(b.cx, b.cz-e+0.02, bw+1.0, WALK_Y+0.006, 0.5, '+z');
      strip(b.cx+e-0.02, b.cz, bw+1.0, WALK_Y+0.006, 0.5, '-x');
      strip(b.cx-e+0.02, b.cz, bw+1.0, WALK_Y+0.006, 0.5, '+x');
    }
    // wall base: 0.55 m of darkening where every facade meets the pavement
    for(const bd of this.buildingList){
      const w=bd.x1-bd.x0, d=bd.z1-bd.z0;
      strip(bd.cx, bd.z1, w+0.5, WALK_Y+0.007, 0.55, '+z');
      strip(bd.cx, bd.z0, w+0.5, WALK_Y+0.007, 0.55, '-z');
      strip(bd.x1, bd.cz, d+0.5, WALK_Y+0.007, 0.55, '+x');
      strip(bd.x0, bd.cz, d+0.5, WALK_Y+0.007, 0.55, '-x');
    }
    const im=new THREE.InstancedMesh(geo,mat,mats.length);
    mats.forEach((m,i)=>im.setMatrixAt(i,m));
    im.instanceMatrix.needsUpdate=true;
    im.renderOrder=1; im.name='contactAO';
    this.group.add(im);
    this.aoMesh=im;
  }
  addBench(x,z,rot=0){
    if(!this.benchBatch) return;
    const m=new THREE.Matrix4();
    m.compose(new THREE.Vector3(x,WALK_Y,z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0,rot,0)), new THREE.Vector3(1,1,1));
    this.benchBatch.add(m);
  }

  buildProps(){
    const rng=this.rng;
    const metal=new THREE.MeshStandardMaterial({color:0x3a3d40, roughness:0.55, metalness:0.65});
    const lampHead=new THREE.MeshStandardMaterial({color:0xfff0d0, emissive:0xffdca8, emissiveIntensity:0.2, roughness:0.4});
    const glow=makeGlowTexture();
    const poolMat=new THREE.MeshBasicMaterial({map:glow, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, opacity:0, color:0xffcf90});
    this.poolMat=poolMat;
    const trunkMat=new THREE.MeshStandardMaterial({color:0x4a3a2c, roughness:0.95});
    // In a city of browns, greys and slate the saturated green was the loudest thing in the frame:
    // the eye went to a leaf blob instead of down the avenue. These are memories of green, and
    // every tree draws one of them, so a row of trees is not one repeated material.
    const leafMat=new THREE.MeshStandardMaterial({color:0xffffff, roughness:0.96, flatShading:true});
    this.leafTones=[0x59614b,0x4e5744,0x616751,0x535c46,0x666b55,0x4a5240].map(h=>new THREE.Color(h));
    const woodMat=new THREE.MeshStandardMaterial({color:0x6b4a32, roughness:0.85});

    // geometries
    const poleGeo=new THREE.CylinderGeometry(0.085,0.11,7.4,7);
    const armGeo=new THREE.BoxGeometry(1.9,0.12,0.14);
    const headGeo=new THREE.BoxGeometry(0.9,0.16,0.42);
    const trunkGeo=new THREE.CylinderGeometry(0.14,0.2,3.2,6);
    const leafGeo=new THREE.IcosahedronGeometry(1.5,1);
    const benchGeo=new THREE.BoxGeometry(1.8,0.12,0.6);

    this.poleBatch=new Batch(poleGeo, metal);
    this.armBatch=new Batch(armGeo, metal);
    this.headBatch=new Batch(headGeo, lampHead);
    this.treeBatch=new Batch(trunkGeo, trunkMat);
    this.leafBatch=new Batch(leafGeo, leafMat);
    this.benchBatch=new Batch(benchGeo, woodMat);
    this.poolBatch=new Batch(new THREE.PlaneGeometry(16,16), poolMat);

    const m=new THREE.Matrix4(), q=new THREE.Quaternion(), v=new THREE.Vector3(), s=new THREE.Vector3(1,1,1);
    const place=(batch,x,y,z,rotY=0,sc=1)=>{
      q.setFromEuler(new THREE.Euler(0,rotY,0)); v.set(x,y,z); s.set(sc,sc,sc);
      m.compose(v,q,s); batch.add(m);
    };

    // street lamps along block perimeters, trees on sidewalks
    for(const b of this.blocks){
      const bw=PITCH-ROAD-2.2;
      for(const side of [0,1,2,3]){
        const n=3;
        for(let k=0;k<n;k++){
          const t=(k+0.5)/n;
          let x,z,rot;
          if(side===0){ x=b.cx-bw/2+t*bw; z=b.cz-bw/2; rot=0; }
          else if(side===1){ x=b.cx-bw/2+t*bw; z=b.cz+bw/2; rot=Math.PI; }
          else if(side===2){ x=b.cx-bw/2; z=b.cz-bw/2+t*bw; rot=Math.PI/2; }
          else { x=b.cx+bw/2; z=b.cz-bw/2+t*bw; rot=-Math.PI/2; }
          if(k===1 && (side===0||side===2)){
            place(this.poleBatch,x,WALK_Y+3.7,z,rot);
            // arm points into the road
            const dx=Math.sin(rot+Math.PI/2)*0.95, dz=Math.cos(rot+Math.PI/2)*0.95;
            const am=new THREE.Matrix4().compose(new THREE.Vector3(x+dx,WALK_Y+7.3,z+dz),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0,rot+Math.PI/2,0)), new THREE.Vector3(1,1,1));
            this.armBatch.add(am);
            const hm=new THREE.Matrix4().compose(new THREE.Vector3(x+dx*2,WALK_Y+7.22,z+dz*2),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0,rot+Math.PI/2,0)), new THREE.Vector3(1,1,1));
            this.headBatch.add(hm);
            const pm=new THREE.Matrix4().compose(new THREE.Vector3(x+dx*2.6,WALK_Y+0.03,z+dz*2.6),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI/2,0,0)), new THREE.Vector3(1,1,1));
            this.poolBatch.add(pm);
            this.lampPositions.push({x:x+dx*2.6,z:z+dz*2.6});
          }
          // trees on residential sidewalks
          if(b.zone!=='core' && k===2 && rng.chance(0.55)){
            this.addTree(x+rng.range(-0.4,0.4), z+rng.range(-0.4,0.4), rng.range(0.85,1.25));
          }
        }
      }
    }
    // commit batches
    this.poles=this.poleBatch.commit(this.group);
    this.arms=this.armBatch.commit(this.group);
    this.heads=this.headBatch.commit(this.group);
    this.trees=this.treeBatch.commit(this.group);
    this.leaves=this.leafBatch.commit(this.group);
    this.benches=this.benchBatch.commit(this.group);
    this.pools=this.poolBatch.commit(this.group,false);
    if(this.pools) this.pools.renderOrder=2;

    // buildings mesh
    if(this.mesher){
      const mesh=new THREE.Mesh(this.mesher.build(), this.mat);
      mesh.castShadow=true; mesh.receiveShadow=true;
      this.group.add(mesh);
      this.buildingMesh=mesh;
      const roof=new THREE.Mesh(this.mesher.buildRoof(), this.roofMat);
      roof.castShadow=true; roof.receiveShadow=true;
      this.group.add(roof);
      this.roofMesh=roof;
    }
  }
  buildStreetDetail(){
    const rng=this.rng;
    const metal=new THREE.MeshStandardMaterial({color:0x4a4e52, roughness:0.5, metalness:0.7});
    const redM=new THREE.MeshStandardMaterial({color:0xa8322a, roughness:0.6});
    const darkM=new THREE.MeshStandardMaterial({color:0x1e2124, roughness:0.8});
    const awnCols=[0x8a2b2b,0x1f3a4a,0x2f4a34,0x6b5a2a,0x3a2f4a,0x8a6a2a,0x2a3a2a];
    // One parade of shops shares a sign family: muted paints and a single brass accent, not a
  // primary per shop. The variety has to come from shape and the mark, not from hue.
  const signCols=[0x8c3f30,0x6d5a3c,0x2f4750,0x394048,0x9a7f45,0xcfc7b6,0x54402f,0x3f4a44];
    const awnMat=new THREE.MeshStandardMaterial({color:0xffffff, roughness:0.9, vertexColors:false});
    const signMat=new THREE.MeshStandardMaterial({color:0xffffff, emissive:0xffffff, emissiveIntensity:0.0, roughness:0.5});
    this.signMat=signMat;

    const awnGeo=new THREE.BoxGeometry(1,0.14,1);
    const binGeo=new THREE.CylinderGeometry(0.3,0.26,1.0,9);
    const hydGeo=new THREE.CylinderGeometry(0.1,0.12,0.72,8);
    const bolGeo=new THREE.CylinderGeometry(0.08,0.08,0.92,7);
    const doorGeo=new THREE.BoxGeometry(1,1,0.12);
    const planterGeo=new THREE.BoxGeometry(1.1,0.6,1.1);
    const signGeo=new THREE.BoxGeometry(0.12,1.0,0.7);
    const shopGeo=new THREE.BoxGeometry(1,1,1);
    const bladeGeo=new THREE.BoxGeometry(0.16,2.2,0.5);

    const awnB=new Batch(awnGeo,awnMat);
    const binB=new Batch(binGeo,darkM);
    const hydB=new Batch(hydGeo,redM);
    const bolB=new Batch(bolGeo,metal);
    const doorB=new Batch(doorGeo,darkM);
    const planterB=new Batch(planterGeo,new THREE.MeshStandardMaterial({color:0x6a6258,roughness:0.9}));
    const signB=new Batch(signGeo,signMat);
    const bladeB=new Batch(bladeGeo,signMat);
    const bandB=new Batch(new THREE.BoxGeometry(1,1,1),signMat);
    // Shop names. One batch per name so each keeps its own texture: 18 extra draw calls for 434
    // units, which is nothing next to the 2181 interiors, and it means a real painted word on every
    // fascia instead of a dark smudge. Family name plus trade, the way the street actually reads.
    // A real high street mixes scripts unevenly, so this does too: most boards Latin only, some
    // Latin with the Devanagari underneath, and a couple in Devanagari alone. It is deliberately
    // not a pattern - the owner's call, and it is what stops the street reading as a set.
    const SIGN_NAMES=[
      {en:'SHARMA TAILORS'},{en:'GUPTA MOBILE REPAIR',sub:'गुप्ता मोबाइल'},{en:'VERMA HARDWARE'},
      {en:'YADAV SWEETS',sub:'यादव मिष्ठान'},{en:'TIWARI CHEMIST'},{en:'BANSAL PHOTOCOPY',sub:'बंसल फोटोकॉपी'},
      {en:'JAIN ELECTRONICS'},{en:'SINGH TEA STALL',dv:'सिंह चाय भंडार'},{en:'KUMAR STATIONERY'},
      {en:'MISHRA DAIRY',sub:'मिश्रा डेयरी'},{en:'AGARWAL CLOTH HOUSE'},{en:'PANDEY PROVISIONS'},
      {en:'SETHI OPTICIANS'},{en:'RASTOGI BOOKS'},{en:'CHAUHAN CYCLE WORKS'},{en:'DUBEY BARBER'},
      {en:'KAPOOR FOOTWEAR'},{en:'NIGAM MEDICALS',sub:'निगम मेडिकल्स'}];
    const nameGeo=new THREE.BoxGeometry(1,1,0.03);
    const nameMat=(n,ink)=>new THREE.MeshStandardMaterial({
      map:makeSignNameTexture(n,ink), transparent:true, alphaTest:0.42, roughness:0.85,
      color:0xffffff, side:THREE.FrontSide});
    // two inks per name: cream on a dark board, near-black on a pale one. One ink for the street
    // put cream text on the cream boards and those fascias read as blank white bars.
    const nameB=SIGN_NAMES.map(n=>({light:new Batch(nameGeo,nameMat(n.dv||n.en,'#f4ecda',n.dv?null:n.sub)),
                                    dark:new Batch(nameGeo,nameMat(n.dv||n.en,'#221a12',n.dv?null:n.sub))}));
    this.signNames=nameB;
    // white base so the per-shop instance tint decides the value: a single dark colour for every
  // shopfront is what made the ground floor a continuous black line down the block
  // glass has to sit darker than the pavement and still pick something up: metalness carries
  // the sky reflection, so it is the lever for value. 0.55 turned the panes pale grey.
  // Glass has to sit darker than the pavement it stands on. With metalness 0.30 and a 0.48 env
  // factor it mirrored the bright desaturated environment and every unlit bay came back as a pale
  // grey slab, which is the flat panel the parade was reading as. Almost no metalness, a rougher
  // surface and a low env factor keep the panes dark with just a hint of the sky in them.
  const shopMat=new THREE.MeshStandardMaterial({color:0xffffff, map:makeShopGlassTexture(), roughness:0.50, metalness:0.04, envMapIntensity:0.06, emissive:0xffcf90, emissiveIntensity:0.02});
    const shopB=new Batch(shopGeo,shopMat);
    // A lit interior behind one window in three. The dark panels on the right-hand parade were
    // featureless because every bay was the same dark glass; a shop at dusk is a warm rectangle with
    // shelving in front of it, and that is what makes a parade of shops read as shops.
    const intTex=makeShopInteriorTexture();
    const intMat=new THREE.MeshStandardMaterial({color:0x3a2a1c, map:intTex, emissive:0xffd9a8, emissiveMap:intTex, emissiveIntensity:1.05, roughness:0.88, metalness:0.0});
    const intB=new Batch(shopGeo,intMat);
    this.intMat=intMat;
    const intTints=[0xffd8a8,0xffe6c4,0xffc78e,0xf3d9b4,0xffdca6];
    const podGeo=new THREE.BoxGeometry(1,1,1);
    const podTones=[0x1c1a17,0x24211c,0x26292e];
    const trimB=new Batch(podGeo,new THREE.MeshStandardMaterial({color:0x24242a, roughness:0.85, metalness:0.05}));
    const podBs=podTones.map(c=>new Batch(podGeo,new THREE.MeshStandardMaterial({color:c, roughness:0.8, metalness:0.06})));
    this.shopMat=shopMat;

    const colA=new THREE.Color(), q=new THREE.Quaternion(), v=new THREE.Vector3(), sc=new THREE.Vector3(1,1,1), m=new THREE.Matrix4();
    const add=(batch,x,y,z,rot,sx,sy,sz,col)=>{
      q.setFromEuler(new THREE.Euler(0,rot,0)); v.set(x,y,z); sc.set(sx,sy,sz); m.compose(v,q,sc); batch.add(m,col);
    };

    for(const b of this.buildingList){
      const bcx=Math.floor((b.cx+HALF)/PITCH)*PITCH-HALF+PITCH/2;
      const bcz=Math.floor((b.cz+HALF)/PITCH)*PITCH-HALF+PITCH/2;
      const lotHalf=LOT/2;
      const sides=[
        {axis:'z',val:b.z0,dir:-1,edge:bcz-lotHalf},
        {axis:'z',val:b.z1,dir: 1,edge:bcz+lotHalf},
        {axis:'x',val:b.x0,dir:-1,edge:bcx-lotHalf},
        {axis:'x',val:b.x1,dir: 1,edge:bcx+lotHalf},
      ];
      for(const sd of sides){
        const gap=Math.abs(sd.val-sd.edge);
        if(gap>3.5) continue;
        if(b.h<4) continue;
        const len = sd.axis==='z' ? (b.x1-b.x0) : (b.z1-b.z0);
        if(len<3) continue;
        const rot = sd.axis==='z' ? (sd.dir>0?0:Math.PI) : (sd.dir>0?Math.PI/2:-Math.PI/2);
        const start = sd.axis==='z' ? b.x0 : b.z0;
        // stone podium band so the tower's window grid never reaches the pavement
        {
          // The fascia at the top of the ground floor used to sit at 5.24 m on every building in
          // the city, so the bands lined up into one black rule down the block. Height, depth and
          // value all vary per building now, which also breaks the line where two buildings meet.
          const fKey=Math.abs(Math.round(b.cx*11+b.cz*5));
          const podH = 4.3 + (fKey%4)*0.55;
          const pw = sd.axis==='z'? len+0.1 : 0.5;
          const pd = sd.axis==='z'? 0.5 : len+0.1;
          // The podium used to stand 0.22 m proud of the wall line, which put its front face at
          // 0.47 m and buried every shopfront bay and its lit interior inside solid stone: the
          // only thing left of a shop was a 5 cm sliver of glass, so the parades read as flat
          // panels. It now sits almost flush with the wall so the bays have real depth.
          const px = sd.axis==='z'? (b.x0+b.x1)/2 : sd.val - sd.dir*0.02;
          const pz = sd.axis==='z'? sd.val - sd.dir*0.02 : (b.z0+b.z1)/2;
          const ti=Math.abs(Math.round(b.cx*7+b.cz*13))%podBs.length;
          add(podBs[ti], px, podH/2, pz, 0, pw, podH, pd, null);
          // cornice at the top of the podium and a dark base course at the pavement
          const tw = sd.axis==='z'? len+0.16 : 0.62;
          const td = sd.axis==='z'? 0.62 : len+0.16;
          const fh = 0.24 + (fKey%3)*0.10;
          const fcol = new THREE.Color(0x1e2226).offsetHSL(0, 0, ((fKey*7)%5)*0.030);
          add(trimB, px, podH-fh/2, pz, 0, tw+((fKey%2)?0.10:0), fh, td+((fKey%2)?0:0.10), fcol);
          const bx = sd.axis==='z'? (b.x0+b.x1)/2 : sd.val + sd.dir*0.28;
          const bz = sd.axis==='z'? sd.val + sd.dir*0.28 : (b.z0+b.z1)/2;
          const bw2 = sd.axis==='z'? len+0.12 : 0.56;
          const bd2 = sd.axis==='z'? 0.56 : len+0.12;
          add(trimB, bx, 0.28, bz, 0, bw2, 0.56, bd2, new THREE.Color(0x24282c));
        }
        // The 1 m deep awning slabs that used to run along here sat exactly where the sign
        // band now goes and hid it from every street-level camera, so they are gone; the band
        // and the blade signs carry the colour now.
        // per-building shopfront height and glass tint: the black strip was one height and one
        // colour for the whole city, so it read as a line drawn along the block
        // A shopfront is a doorway you could walk into, glass darker than the pavement that
        // picks something up, mullions, and a sign band that is not its neighbour's colour.
        // The beige panels that were here had none of that, which is why the street had no shops.
        const bKey=Math.abs(Math.round(b.cx*11+b.cz*5));
        const shopH=2.55+(bKey%3)*0.34;
        // the street light here is roughly three stops above daylight, so a mid-dark navy still
        // came back as a pale grey slab; these sit near black and let the glass texture grade them
        const darkTints=[0x0b1015,0x0e1419,0x090d11,0x111a22,0x0c1210];
        const nS=Math.max(1,Math.floor(len/4.6));
        const doorBay=bKey%nS;
        for(let k=0;k<nS;k++){
          const t=start+(k+0.5)*(len/nS);
          const bay=len/nS;
          const sx = sd.axis==='z'? t : sd.val + sd.dir*0.44;
          const sz = sd.axis==='z'? sd.val + sd.dir*0.44 : t;
          const w = sd.axis==='z'? Math.max(1.6,bay-1.7) : 0.16;
          const d = sd.axis==='z'? 0.16 : Math.max(1.6,bay-1.7);
          const gTint=new THREE.Color(darkTints[(bKey+k)%darkTints.length]);
          const litBay=((bKey+k)%3)===0;
          if(litBay){
            // warm interior, set a hand's width behind the glass line, with three dark shelves
            const off = 0.05;
            const iw = sd.axis==='z'? w*0.82 : 0.10;
            const id = sd.axis==='z'? 0.10 : w*0.82;
            const ix = sd.axis==='z'? t : sx - sd.dir*off;
            const iz = sd.axis==='z'? sz - sd.dir*off : t;
            const it=new THREE.Color(intTints[(bKey*5+k)%intTints.length]);
            add(intB, ix, 0.16+shopH*0.47, iz, 0, iw, shopH*0.78, id, it);
            // a counter across the lower third: a silhouette in front of a bright panel is what
            // tells you there is a room behind the glass and not a lit board
            add(doorB, ix + (sd.axis==='z'?0:sd.dir*0.11), 0.16+shopH*0.22, iz + (sd.axis==='z'?sd.dir*0.11:0),
                0, iw*0.86, shopH*0.30, 0.07, null);
            for(let sh=0; sh<3; sh++){
              const sy=0.16+shopH*(0.22+sh*0.20);
              add(doorB, ix + (sd.axis==='z'?0:sd.dir*0.09), sy, iz + (sd.axis==='z'?sd.dir*0.09:0),
                  0, iw*0.94, 0.10, 0.06, null);
            }
          } else {
            add(shopB, sx, 0.16+shopH/2, sz, 0, w, shopH, d, gTint);
          }
          // mullions: two dark verticals framing the glazing
          const mw = sd.axis==='z'? 0.13 : d+0.03;
          const md = sd.axis==='z'? d+0.03 : 0.13;
          for(const e of [-1,1]){
            const mx = sd.axis==='z'? t+e*(w/2-0.07) : sx;
            const mz = sd.axis==='z'? sz : t+e*(w/2-0.07);
            add(doorB, mx, 0.16+shopH/2, mz, 0, mw, shopH, md, null);
          }
          // Fascia: one board spanning the whole unit rather than a coloured card floating over
          // the glazing. The board is what separates one shop from the next along a parade, and it
          // is where the sign lives.
          const sc=new THREE.Color(signCols[(bKey*3+k*2)%signCols.length]);
          const fasH = 0.62;
          const fasLong = Math.max(1.9, bay-0.26);
          const fasW = sd.axis==='z'? fasLong : 0.22;
          const fasD = sd.axis==='z'? 0.22 : fasLong;
          const fasY = 0.16+shopH+fasH/2;
          const fx = sd.axis==='z'? t : sd.val + sd.dir*0.50;
          const fz = sd.axis==='z'? sd.val + sd.dir*0.50 : t;
          add(doorB, fx, fasY, fz, 0, fasW, fasH, fasD, null);
          // the coloured panel sits proud of its board, otherwise the dark board swallows it
          const poff = 0.11+0.035;
          const pw2 = sd.axis==='z'? fasLong-0.34 : 0.06;
          const pd2 = sd.axis==='z'? 0.06 : fasLong-0.34;
          add(bandB, fx+(sd.axis==='z'?0:sd.dir*poff), fasY, fz+(sd.axis==='z'?sd.dir*poff:0),
              0, pw2, fasH-0.16, pd2, sc);
          // the painted name, on the panel's front face
          const nIdx=(bKey*7+k*5)%SIGN_NAMES.length;
          const noff = poff+0.045;
          const nmW = sd.axis==='z'? pw2*0.93 : 0.035;
          const nmD = sd.axis==='z'? 0.035 : pw2*0.93;
          const lum = 0.2126*sc.r + 0.7152*sc.g + 0.0722*sc.b;
          const nBatch = lum > 0.34 ? nameB[nIdx].dark : nameB[nIdx].light;
          add(nBatch, fx+(sd.axis==='z'?0:sd.dir*noff), fasY, fz+(sd.axis==='z'?sd.dir*noff:0),
              rot, nmW, (fasH-0.16)*0.84, nmD, null);
          // one bay in three is a doorway: recessed jambs and a lit interior behind them
          if(k===doorBay){
            const dw = sd.axis==='z'? Math.min(1.5, w*0.45) : 0.30;
            const dd = sd.axis==='z'? 0.30 : Math.min(1.5, w*0.45);
            const dx = sd.axis==='z'? t : sd.val + sd.dir*0.28;
            const dz = sd.axis==='z'? sd.val + sd.dir*0.28 : t;
            add(doorB, dx, 1.25, dz, 0, dw, 2.5, dd, null);
            const ix = sd.axis==='z'? t : sd.val + sd.dir*0.36;
            const iz = sd.axis==='z'? sd.val + sd.dir*0.36 : t;
            add(bandB, ix, 1.35, iz, 0, sd.axis==='z'? dw*0.72 : 0.06, 2.0, sd.axis==='z'? 0.06 : dw*0.72, new THREE.Color(0x8a7355));
          }
        }
        // doorway
        const dt=start+len*rng.range(0.2,0.8);
        const dx = sd.axis==='z'? dt : sd.val + sd.dir*0.47;
        const dz = sd.axis==='z'? sd.val + sd.dir*0.47 : dt;
        add(doorB, dx, 1.15, dz, rot, sd.axis==='z'?1.4:0.12, 2.3, sd.axis==='z'?0.12:1.4, null);
        // a hanging blade sign
        if(rng.chance(0.55)){
          const st=start+len*rng.range(0.1,0.9);
          const sx = sd.axis==='z'? st : sd.val + sd.dir*0.52;
          const sz = sd.axis==='z'? sd.val + sd.dir*0.52 : st;
          // muted: a saturated plate at full value read as a glowing rectangle floating
          // beside the pavement rather than a painted board
          const c=new THREE.Color(signCols[rng.int(0,signCols.length-1)]).multiplyScalar(0.72);
          add(bladeB, sx, 4.4, sz, rot, 0.86,0.86,0.86, c);
          // bracket back to the wall at the blade's own top edge, so it is mounted rather
          // than floating: the arm has to reach the sign, not hover above it
          const ax2 = sd.axis==='z'? st : sd.val + sd.dir*0.28;
          const az2 = sd.axis==='z'? sd.val + sd.dir*0.28 : st;
          add(doorB, ax2, 4.78, az2, rot, sd.axis==='z'?0.09:0.56, 0.07, sd.axis==='z'?0.56:0.09, null);
        }
      }
      // pavement clutter near the kerb
      const kerb=bcz+PITCH/2-ROAD/2-0.9;
      if(rng.chance(0.5)){
        const x=b.x0+rng.range(0,b.x1-b.x0);
        add(binB, x, WALK_Y+0.5, bcz+PITCH/2-ROAD/2-1.2, 0,1,1,1,null);
      }
      if(rng.chance(0.3)){
        const x=b.x0+rng.range(0,b.x1-b.x0);
        add(hydB, x, WALK_Y+0.36, bcz-PITCH/2+ROAD/2+1.2, 0,1,1,1,null);
      }
      if(rng.chance(0.35)){
        const x=b.x0+rng.range(0,b.x1-b.x0);
        add(planterB, x, WALK_Y+0.3, bcz+PITCH/2-ROAD/2-1.6, 0,1,1,1,null);
      }
    }

    // bollards + bins around every block kerb, deterministic
    for(const b of this.blocks){
      const bw=PITCH-ROAD;
      for(let k=0;k<6;k++){
        const t=rng.range(-0.45,0.45);
        const side=rng.int(0,3);
        let x,z;
        if(side===0){ x=b.cx+t*bw; z=b.cz-bw/2+0.8; }
        else if(side===1){ x=b.cx+t*bw; z=b.cz+bw/2-0.8; }
        else if(side===2){ x=b.cx-bw/2+0.8; z=b.cz+t*bw; }
        else { x=b.cx+bw/2-0.8; z=b.cz+t*bw; }
        if(rng.chance(0.4)) add(bolB,x,WALK_Y+0.46,z,0,1,1,1,null);
        else if(rng.chance(0.5)) add(binB,x,WALK_Y+0.5,z,0,1,1,1,null);
      }
    }

    this.awnings=awnB.commit(this.group);
    this.bins=binB.commit(this.group);
    this.hydrants=hydB.commit(this.group);
    this.bollards=bolB.commit(this.group);
    this.doors=doorB.commit(this.group,false);
    this.planters=planterB.commit(this.group);
    this.blades=bladeB.commit(this.group);
    this.bands=bandB.commit(this.group);
    this.shops=shopB.commit(this.group,false);
    this.shopInteriors=intB.commit(this.group,false);
    this.podiums=podBs.map(b=>b.commit(this.group)).filter(Boolean);
    this.trim=trimB.commit(this.group);
    this.signNameMeshes=[];
    for(const pair of nameB){ for(const b of [pair.light,pair.dark]){ const m=b.commit(this.group,false); if(m) this.signNameMeshes.push(m); } }

  }
  setNight(n){
    if(this.mat) this.mat.emissiveIntensity = n*1.7;
    if(this.shopMat) this.shopMat.emissiveIntensity = 0.03 + n*0.6;
    if(this.intMat) this.intMat.emissiveIntensity = 1.05 + n*1.4;
    if(this.poolMat) this.poolMat.opacity=n*0.4;
    if(this.heads) this.heads.material.emissiveIntensity=0.15+n*1.5;
  }
  // kerb-side parking spots along a street segment
  parkingSpots(n=40){
    if(this.parking.length) return this.parking;
    const rng=new RNG(4242);
    for(let k=0;k<n;k++){
      const i=rng.int(0,GRID-1), j=rng.int(0,GRID-1);
      const cx=(i+0.5)*PITCH-HALF, cz=(j+0.5)*PITCH-HALF;
      const alongX=rng.chance(0.5);
      const t=rng.range(-0.32,0.32);
      const lane=ROAD/2+2.2;
      const x=alongX? cx+t*PITCH : cx+(rng.chance(0.5)?1:-1)*(PITCH/2-ROAD/2+2.2);
      const z=alongX? cz+(rng.chance(0.5)?1:-1)*(PITCH/2-ROAD/2+2.2) : cz+t*PITCH;
      const rot=alongX? 0 : Math.PI/2;
      this.parking.push({x,z,rot:rot+(rng.chance(0.5)?0:Math.PI)});
    }
    return this.parking;
  }
}
