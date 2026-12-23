import * as THREE from 'three';
import { PITCH } from './textures.js';
import { GRID, HALF } from './city.js';
import { PIECES, REEL, mediaUrl } from '../data/pieces.js';
import { RNG } from '../core/rng.js';

const ACT_RADIUS=26;

// Screens around the city that play his work. Drive up to one and it starts.
export class Billboards{
  constructor(scene, city, opts={}){
    this.scene=scene; this.city=city; this.rng=new RNG(opts.seed||31337);
    this.items=[]; this.active=null; this.audioUnlocked=false;
    this.group=new THREE.Group(); scene.add(this.group);
    this.loader=new THREE.TextureLoader();
    this.build();
  }
  setAudioUnlocked(v){ this.audioUnlocked=v; }

  // Point the kiosks at a new list of pieces (the site's manifest). The poster is only
  // swapped once the new image has actually decoded, so a broken entry leaves the old
  // card on the screen instead of a black rectangle.
  // Placement is a rule, not a list: each piece's home comes from a hash of its id, so
  // adding work to the site reshuffles the screens by itself and never needs an edit here.
  static hashId(s){
    let h=2166136261>>>0;
    for(let i=0;i<String(s).length;i++){ h^=String(s).charCodeAt(i); h=Math.imul(h,16777619)>>>0; }
    return h;
  }

  setContent(pieces){
    if(!Array.isArray(pieces)||!pieces.length) return 0;
    // every piece gets a home: the video ones play, the rest hold their poster on the screen
    const use=pieces.slice().sort((a,b)=>{
      const d=Billboards.hashId(a.id)-Billboards.hashId(b.id);
      return d||String(a.id).localeCompare(String(b.id));
    });
    let i=0, changed=0;
    for(const it of this.items){
      if(it.type!=='kiosk') continue;
      const p=use[i++%use.length];
      if(!p || (it.piece && it.piece.id===p.id)) continue;
      it.piece=p; changed++;
      if(it.video){ try{ it.video.pause(); }catch(e){} it.video=null; it.videoTex=null; }
      it.active=false; it.videoReady=false;
      const old=it.screen.tex;
      const tex=this.loader.load(mediaUrl(p.poster||p.src),()=>{
        if(it.piece!==p) return;
        it.screen.tex=tex; it.screen.mat.map=tex; it.screen.mat.needsUpdate=true;
        if(old && old!==tex) old.dispose();
      }, undefined, ()=>{ /* keep the previous poster */ });
      tex.colorSpace=THREE.SRGBColorSpace;
    }
    return changed;
  }

  makeScreen(w,h,piece){
    const tex=this.loader.load(mediaUrl(piece.poster||piece.src), ()=>{}, undefined, ()=>{});
    tex.colorSpace=THREE.SRGBColorSpace;
    const mat=new THREE.MeshBasicMaterial({map:tex, toneMapped:false});
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h), mat);
    return {mesh, mat, tex};
  }

  build(){
    const metal=new THREE.MeshStandardMaterial({color:0x1c1f22, roughness:0.55, metalness:0.6});
    const panel=new THREE.MeshStandardMaterial({color:0x24282c, roughness:0.7, metalness:0.3});
    const pieces=PIECES.slice();   // every kiosk gets a piece; only video pieces play
    let pi=0;

    const spots=[];
    for(let gx=1;gx<GRID;gx+=2) for(let gz=1;gz<GRID;gz+=2){
      const x=gx*PITCH-HALF, z=gz*PITCH-HALF;
      if(Math.hypot(x,z)>300) continue;
      spots.push({x,z,gx,gz});
    }
    spots.sort(()=>this.rng.f()-0.5);
    const chosen=spots.slice(0,14);

    for(const s of chosen){
      const piece=pieces[pi++%pieces.length];
      const side=this.rng.chance(0.5)?1:-1;
      const along=this.rng.chance(0.5);
      const x=s.x+(along?side*9.5:0), z=s.z+(along?0:side*9.5);
      const yaw=Math.atan2(s.x-x, s.z-z);
      const W=2.5, H=4.4, Y=2.9;
      const g=new THREE.Group();
      g.position.set(x,0,z); g.rotation.y=yaw;
      const back=new THREE.Mesh(new THREE.BoxGeometry(W+0.35,H+0.35,0.28), panel);
      back.position.set(0,Y,0.02); back.castShadow=true; back.receiveShadow=true; g.add(back);
      const bezel=new THREE.Mesh(new THREE.BoxGeometry(W+0.18,H+0.18,0.34), metal);
      bezel.position.set(0,Y,-0.02); g.add(bezel);
      const scr=this.makeScreen(W-0.12,H-0.12,piece);
      scr.mesh.position.set(0,Y,0.18); g.add(scr.mesh);
      for(const sx of [-1,1]){
        const leg=new THREE.Mesh(new THREE.BoxGeometry(0.14,Y*1.2,0.14), metal);
        leg.position.set(sx*(W/2-0.3),Y*0.4,-0.1); leg.castShadow=true; g.add(leg);
      }
      const cap=new THREE.Mesh(new THREE.BoxGeometry(W+0.5,0.1,0.5), metal);
      cap.position.set(0,Y+H/2+0.2,0.05); g.add(cap);
      this.group.add(g);
      this.items.push({group:g, screen:scr, piece, pos:new THREE.Vector3(x,Y,z), radius:ACT_RADIUS,
        video:null, active:false, w:W-0.12, h:H-0.12, type:'kiosk'});
      this.city.addCollider(x-0.9,z-0.9,x+0.9,z+0.9,5);
    }

    const walls=this.city.buildingList
      .filter(b=>b.h>26 && Math.hypot(b.cx,b.cz)<340)
      .sort(()=>this.rng.f()-0.5).slice(0,2);
    for(const b of walls){
      const W=11, H=W*9/16, Y=Math.min(b.h*0.55, 22);
      const piece={...REEL, id:'reel', title:'Reel 2026', category:'reel', kind:'video', ratio:'16:9',
        blurb:'Twenty-one seconds cut from everything else in this city.', meta:REEL.meta};
      const g=new THREE.Group();
      const face=this.rng.chance(0.5)?'z':'x';
      const dir=this.rng.chance(0.5)?1:-1;
      if(face==='z'){
        const z=dir>0? b.z1+0.4 : b.z0-0.4;
        g.position.set(b.cx,0,z); g.rotation.y=dir>0?0:Math.PI;
      } else {
        const x=dir>0? b.x1+0.4 : b.x0-0.4;
        g.position.set(x,0,b.cz); g.rotation.y=dir>0?Math.PI/2:-Math.PI/2;
      }
      const frame=new THREE.Mesh(new THREE.BoxGeometry(W+0.6,H+0.6,0.4), new THREE.MeshStandardMaterial({color:0x15181b, roughness:0.6, metalness:0.5}));
      frame.position.set(0,Y,0); frame.castShadow=true; g.add(frame);
      const scr=this.makeScreen(W,H,piece);
      scr.mesh.position.set(0,Y,0.24); g.add(scr.mesh);
      this.group.add(g);
      this.items.push({group:g, screen:scr, piece, pos:new THREE.Vector3(g.position.x,Y,g.position.z),
        radius:34, video:null, active:false, w:W, h:H, type:'wall'});
    }
  }

  ensureVideo(item){
    if(item.video) return item.video;
    const v=document.createElement('video');
    v.src=mediaUrl(item.piece.src);
    v.loop=true; v.playsInline=true; v.muted=true; v.preload='auto';
    v.volume=0;
    const tex=new THREE.VideoTexture(v);
    tex.colorSpace=THREE.SRGBColorSpace;
    item.video=v; item.videoTex=tex;
    return v;
  }
  activate(item){
    if(item.active) return;
    item.active=true;
    // only a video piece has anything to play; a still or a demo site holds its poster
    if(item.piece.kind!=='video'){ item.fade=0; return; }
    const v=this.ensureVideo(item);
    // Only swap to the video once it has frames. A slow connection, a codec the
    // browser will not decode, or a stalled request would otherwise leave the
    // screen black; the poster stays up instead.
    if(v.readyState>=2){
      item.screen.mat.map=item.videoTex;
      item.screen.mat.needsUpdate=true;
      item.videoReady=true;
    } else {
      const swap=()=>{
        if(!item.active) return;
        item.screen.mat.map=item.videoTex;
        item.screen.mat.needsUpdate=true;
        item.videoReady=true;
      };
      v.addEventListener('loadeddata',swap,{once:true});
      v.addEventListener('canplay',swap,{once:true});
    }
    v.muted=!this.audioUnlocked;
    v.volume=0;
    const p=v.play(); if(p&&p.catch) p.catch(()=>{});
    item.fade=0;
  }
  deactivate(item){
    if(!item.active) return;
    item.active=false;
    item.videoReady=false;
    const v=item.video;
    if(v){ v.pause(); v.volume=0; }
    item.screen.mat.map=item.screen.tex;
    item.screen.mat.needsUpdate=true;
  }
  update(dt, playerPos){
    let best=null, bestD=1e9;
    for(const it of this.items){
      const d=Math.hypot(it.pos.x-playerPos.x, it.pos.z-playerPos.z);
      it.dist=d;
      if(d<it.radius && d<bestD){ bestD=d; best=it; }
    }
    if(best!==this.active){
      if(this.active) this.deactivate(this.active);
      this.active=best;
      if(best) this.activate(best);
    }
    for(const it of this.items){
      if(!it.video) continue;
      // the one-shot loadeddata/canplay listeners can be missed (the element may already
      // have frames by the time they are attached), so keep asserting it while active
      if(it===this.active && it.video.readyState>=2 && it.screen.mat.map!==it.videoTex){
        it.screen.mat.map=it.videoTex; it.screen.mat.needsUpdate=true; it.videoReady=true;
      }
      const target = (it===this.active && this.audioUnlocked)? 1:0;
      it.fade = (it.fade||0) + (target-(it.fade||0))*Math.min(1,dt*3);
      it.video.volume = Math.max(0, Math.min(1, it.fade))*0.9;
      it.video.muted = it.video.volume<0.01;
    }
    return this.active;
  }
}
