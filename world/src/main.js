import * as THREE from 'three';
window.THREE=THREE;   // dev hook: the headed test scripts build probe objects with it
import { City, HALF } from './world/city.js';
import { mergeStatic } from './world/merge.js';
import { Sky } from './world/sky.js';
import { Player } from './actors/player.js';
import { Car } from './actors/car.js';
import { Input } from './core/input.js';
import { Touch } from './core/touch.js';
import { loadSave, writeSave } from './core/save.js';
import { VEHICLES, nextUpgrade, mulFor } from './data/vehicles.js';
import { HUD } from './ui/hud.js';
import { Teach } from './ui/teach.js';
import { Viewer } from './ui/viewer.js';
import { IndexOverlay } from './ui/index-overlay.js';
import { PIECES } from './data/pieces.js';
import { loadContent } from './data/content.js';
import { Traffic } from './world/traffic.js';
import { Crowd } from './world/crowd.js';
import { Billboards } from './world/billboards.js';
import { ContactShadows } from './world/contact.js';
import { Police } from './world/police.js';
import { CarCollisions } from './world/collide.js';
import { Missions } from './world/missions.js';
import { Audio } from './core/audio.js';
import { SITE_URL } from './data/pieces.js';
import { EffectComposer } from '../vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/jsm/postprocessing/OutputPass.js';

const canvas=document.querySelector('#gl');
const boot=document.querySelector('#boot');
const bootBar=boot.querySelector('.boot-bar i');
const bootStatus=boot.querySelector('.boot-status');
const setBoot=(p,t)=>{ bootBar.style.width=(p*100)+'%'; if(t) bootStatus.textContent=t; };

const renderer=new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=0.88;
renderer.outputColorSpace=THREE.SRGBColorSpace;

const scene=new THREE.Scene();
// Vertical fov follows the aspect. A landscape window is the 62 the shots were lit for; a phone
// held upright is narrow, and at 62 the player fills the frame and the car runs off the side.
let fovBase = innerWidth/innerHeight < 1 ? 76 : 62;
const camera=new THREE.PerspectiveCamera(fovBase, innerWidth/innerHeight, 0.1, 9000);
const input=new Input(canvas);
let composer=null, bloom=null;
function setupPost(){
  try{
    composer=new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene,camera));
    bloom=new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight), 0.3, 0.6, 0.88);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    composer.setSize(innerWidth,innerHeight);
  }catch(e){ composer=null; console.warn('post off', e.message); }
}
const hud=new HUD(document.querySelector('#ui'));
// On-screen controls when the device has a thumb instead of a keyboard. It writes into the same
// Input the keyboard does, so nothing downstream changes.
const touch=new Touch(input);
const audio=new Audio();

setBoot(0.1,'laying streets');
const sky=new Sky(scene,renderer);
setBoot(0.3,'raising buildings');
const city=new City(scene,{seed:20261218});
const cityMerge=mergeStatic(city.group);   // static city -> a few merged meshes
setBoot(0.75,'parking cars');
const player=new Player(scene, city);
// opening position: the pavement beside the park at (-266,38), looking west down the
// avenue into the low sun. Chosen from a survey of the near parks (tools/parkpick.mjs):
// it is the one frame near the centre where the sky is open and the light reads.
// Spawn stands mid-block in the narrow avenue, facing down it into the low sun, rather than at the
// wide junction: a sun raking down a canyon lights the road end to end, and the same sun at a junction
// throws the shadow of the buildings ahead across the opening. The canyon is the shot.
const SPAWN={x:-342,z:76,yaw:-1.5708};
player.pos.set(SPAWN.x, city.groundY(SPAWN.x,SPAWN.z), SPAWN.z);
// Face him down the avenue. The model's yaw starts at 0 (facing +z, i.e. across the street), so on
// the start screen and in the opening frame the figure stood in profile while the camera looked
// down the block. Walking fixes it on the first key press; the frame everybody sees first does not.
player.yaw=SPAWN.yaw+Math.PI; player.root.rotation.y=player.yaw;
player.root.visible=false;   // no figure standing behind the title on the start screen

const cars=[];
const spots=city.parkingSpots(120);
for(const sp of spots){
  // Nothing parked within 26 m of the opening camera: a car sliced by the frame edge reads as a
  // bug even when it is only bad luck, and the junction is cleaner without one at the crosswalk.
  if(Math.hypot(sp.x-SPAWN.x, sp.z-SPAWN.z) < 26) continue;
  const type = Math.random()<0.12?'van' : Math.random()<0.2?'hatch' : Math.random()<0.1?'sports':'sedan';
  const c=new Car(scene, city, type);
  c.setPose(sp.x, sp.z, sp.rot);
  c.parked=true;
  cars.push(c);
}
const traffic=new Traffic(scene, city, {count:80, clear:{x:SPAWN.x, z:SPAWN.z, r:16, seconds:8}});
const crowd=new Crowd(scene, city, {count:620, focus:SPAWN});
const billboards=new Billboards(scene, city, {});
const contact=new ContactShadows(scene, cars.length+40);
const police=new Police(scene, city);
const collisions=new CarCollisions(city);
const missions=new Missions(scene, city);
// The avenue runs along x, so the hero car has to point along it. yaw=PI pointed it across the
// street into the block six metres away: the first thing anyone did after pressing F was drive
// into a wall. Same heading as the player, which is down the avenue into the low sun.
const HERO={x:SPAWN.x+3, z:SPAWN.z-1, yaw:SPAWN.yaw+Math.PI};
// Money and the opening survive a reload. A game that forgets every dollar is not a game yet.
const saved=loadSave();
let money=(saved && typeof saved.money==='number')? saved.money : 500;

const heroCar=new Car(scene, city, 'sedan', 0x9b1c22);
heroCar.setPose(HERO.x, HERO.z, HERO.yaw);
cars.push(heroCar);

// ---- the garage -------------------------------------------------------------------------------
// Three cars parked in a bay down the street. Buying one is what changes the pay multiplier and the
// way the car drives, so the money in the chip has somewhere to go and a reason to be earned.
let owned=(saved && Array.isArray(saved.owned))? saved.owned.slice() : [];
const BAY={x:SPAWN.x+26, z:SPAWN.z-1.0};
const GARAGE_COLOURS=[0x2f6f8f, 0xd8d2c4, 0x2b2f36];
const garageCars=VEHICLES.map((v,i)=>{
  const c=new Car(scene, city, v.type, GARAGE_COLOURS[i%GARAGE_COLOURS.length]);
  c.setPose(BAY.x, BAY.z+i*3.6, SPAWN.yaw+Math.PI);
  c.garageId=v.id;
  cars.push(c);
  return c;
});
// The bay has to read as a place rather than three cars pulled over: painted outline, a sign you can
// read from the lane, and the same chevron language the opening uses until the first purchase.
{
  const paint=new THREE.Mesh(new THREE.PlaneGeometry(4.4,11.6),
    new THREE.MeshBasicMaterial({color:0xffd24a, transparent:true, opacity:0.16, depthWrite:false}));
  paint.rotation.x=-Math.PI/2; paint.position.set(BAY.x,0.018,BAY.z+3.4); paint.renderOrder=1;
  scene.add(paint);
  const cv=document.createElement('canvas'); cv.width=256; cv.height=64;
  const c2=cv.getContext('2d');
  c2.fillStyle='#0e1116'; c2.fillRect(0,0,256,64);
  c2.strokeStyle='rgba(255,210,74,0.55)'; c2.lineWidth=3; c2.strokeRect(2,2,252,60);
  c2.fillStyle='#ffd24a'; c2.font='bold 30px ui-monospace,monospace'; c2.textAlign='center'; c2.textBaseline='middle';
  c2.fillText('GARAGE',128,34);
  const signTex=new THREE.CanvasTexture(cv);
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(3.0,0.75), new THREE.MeshBasicMaterial({map:signTex}));
  sign.position.set(BAY.x-3.3,2.75,BAY.z+8.6); sign.rotation.y=SPAWN.yaw+Math.PI;
  scene.add(sign);
  const post=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.06,2.8,6),
    new THREE.MeshStandardMaterial({color:0x2b2f36, roughness:0.7}));
  post.position.set(BAY.x-3.3,1.4,BAY.z+8.6); scene.add(post);
  const cg=new THREE.ConeGeometry(0.55,1.15,4); cg.rotateX(Math.PI);
  const bayMark=new THREE.Mesh(cg, new THREE.MeshBasicMaterial({color:0x59d68b, transparent:true,
    opacity:0.9, depthWrite:false, blending:THREE.AdditiveBlending}));
  bayMark.renderOrder=3; scene.add(bayMark);
  window.__bayMark=bayMark;
}

let lastCarType='sedan';
let garageSig='', garageOpen=false, nextTick=0;
function payMul(){ return mulFor(player.inCar? player.inCar.type : lastCarType); }
function refreshNext(){
  const n=nextUpgrade(owned);
  if(!n){ hud.setNext('GARAGE COMPLETE'); return; }
  const d=Math.round(Math.hypot(player.pos.x-BAY.x, player.pos.z-BAY.z));
  hud.setNext('NEXT: '+n.name+' — $'+n.price.toLocaleString()+' · '+d+' m');
}
function buyVehicle(id){
  const v=VEHICLES.find(x=>x.id===id);
  if(!v || owned.includes(id)) return;
  if(money<v.price){ hud.banner('NEED $'+(v.price-money).toLocaleString(),'#ff8f6a'); return; }
  money-=v.price; owned.push(id);
  hud.setMoney(money); refreshNext(); writeSave({money, owned, openingDone:true});
  hud.banner('BOUGHT · '+v.name,'#d8d2c4'); audio.blip(760,0.16,'square',0.07);
  refreshNext();
}
// The opening: one thing at a time, on foot first. The car is the reward, not the opening.
const teach=new Teach({player, car:heroCar, missions, scene, isTouch:touch.enabled,
  openingDone:!!(saved && saved.openingDone),
  pay:(n)=>{ money+=n; hud.setMoney(money); refreshNext(); writeSave({money, owned, openingDone:true}); audio.blip(920,0.12,'square',0.06); },
  banner:(t,c)=>hud.banner(t,c)});
setBoot(1.0,'ready');

// A material's program is built with the shadow code only if shadow-casting lights exist at the
// moment it compiles. Anything compiled before the sun could cast keeps a program that never
// samples the map, however correct the light is afterwards - which is why the city rendered with
// no cast shadow at all while every shadow flag read true. One rebuild, with the world and the
// sun already in the scene, puts the shadow path into every program.
// (A rebuild of every material after the world is built was tried here and REMOVED: with it
// disabled the park pillar still casts its shadow, so it does nothing. Shadows were never a
// compile-order problem - the probes were standing in building shade.)

let mode='foot';

let camYaw=-1.5708, camPitch=0.30, camDist=6.8;
// crash camera state: a short decaying kick, set when the car takes damage
let crashT=0, crashMag=0;
let clock={h:15.8, speed:1/60};
let envTimer=0;
let t=0;
const camTarget=new THREE.Vector3();
const camPos=new THREE.Vector3();

function nearestCar(){
  let best=null, bd=3.4;
  for(const c of cars){
    if(c.occupied) continue;
    const d=Math.hypot(c.pos.x-player.pos.x, c.pos.z-player.pos.z);
    if(d<bd){ bd=d; best=c; }
  }
  return best;
}

let freeCam=false;
// shortest-path angle lerp
function angLerp(a,b,t){
  let d=((b-a+Math.PI)%(Math.PI*2)+Math.PI*2)%(Math.PI*2)-Math.PI;
  return a+d*t;
}
// nearest car the camera ray enters, in metres along dir (or null)
function carRayHit(target, dir, maxT){
  let best=null;
  const cars=traffic.cars;
  for(let i=0;i<cars.length;i++){
    const c=cars[i];
    if(c===player.inCar) continue;
    const ox=c.pos.x-target.x, oz=c.pos.z-target.z;
    if(ox*ox+oz*oz > 900) continue;
    const cs=Math.cos(c.yaw), sn=Math.sin(c.yaw);
    const lx=cs*ox - sn*oz, lz=sn*ox + cs*oz;      // car-local origin
    const ldx=cs*dir.x - sn*dir.z, ldz=sn*dir.x + cs*dir.z;
    const hx=c.spec.len*0.5+0.25, hz=c.spec.width*0.5+0.25;
    let t0=0, t1=maxT;
    for(const [o,d,h] of [[lx,ldx,hx],[lz,ldz,hz]]){
      if(Math.abs(d)<1e-5){ if(Math.abs(o)>h){ t0=1; t1=0; } continue; }
      let a=(-h-o)/d, b=(h-o)/d; if(a>b){ const s=a; a=b; b=s; }
      if(a>t0) t0=a; if(b<t1) t1=b;
    }
    if(t0<=t1 && t1>0 && t0<maxT && (best===null || t0<best)) best=t0;
  }
  return best;
}
function updateCamera(dt){
  if(freeCam) return;
  const target=new THREE.Vector3();
  if(mode==='foot'){
    target.copy(player.pos).add(new THREE.Vector3(0,1.45,0));
    camDist += (5.7-camDist)*Math.min(1,dt*3);   // back and up just enough to get the car's tail in the opening still
  } else {
    const c=player.inCar;
    const sp=c.speed();
    target.copy(c.pos).add(new THREE.Vector3(0, 1.86+Math.min(0.34, sp*0.008), 0));
    camDist += ((8.2+Math.min(2.8, sp*0.055))-camDist)*Math.min(1,dt*2.2);
  }
  // The chase boom. The city is allowed to shorten it, but the camera must never end up
  // inside a building or jammed into the boot: a crash is exactly when the player needs to
  // see what he hit. So the position itself is tested, not just a ray, and if every angle
  // is blocked the camera hovers over the car instead of sitting in the bodywork.
  const dirFor=(pitch)=>new THREE.Vector3(
    Math.sin(camYaw)*Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(camYaw)*Math.cos(pitch)
  );
  // The boom used to test only buildings and the ground, so it could park the camera inside a
  // traffic car that had pulled up behind the player: the dark wedge at the bottom of the driving
  // frame was the inside of a van. Nearby vehicles are obstacles for the camera too.
  const nearBodies=[];
  {
    const rr=46*46;
    for(const c of cars){
      if(c.occupied) continue;
      if((c.pos.x-target.x)**2+(c.pos.z-target.z)**2 > rr) continue;
      nearBodies.push({x:c.pos.x, z:c.pos.z, r:c.spec.len*0.62, h:c.spec.height+0.2});
    }
    for(const c of traffic.cars){
      if((c.x-target.x)**2+(c.z-target.z)**2 > rr) continue;
      nearBodies.push({x:c.x, z:c.z, r:2.9, h:2.4});
    }
  }
  const blockedAt=(x,y,z)=>{
    if(y < city.groundY(x,z)+0.35) return true;
    for(const b of nearBodies){
      if(y > b.h) continue;
      if((x-b.x)**2+(z-b.z)**2 < b.r*b.r) return true;
    }
    for(const b of city.buildingList){
      if(y > b.h+0.3) continue;
      if(Math.abs(x-b.cx) > b.w*0.5+40) continue;
      if(x>b.x0-0.45 && x<b.x1+0.45 && z>b.z0-0.45 && z<b.z1+0.45) return true;
    }
    return false;
  };
  let pitch=camPitch, dist=camDist, dir=dirFor(pitch), spot=null;
  const minBoom = mode==='drive' ? 3.6 : 1.9;
  for(let pass=0; pass<3 && !spot; pass++){
    for(let k=0;k<8;k++){
      const d=Math.max(minBoom, dist*(1-k/8));
      const cand=target.clone().addScaledVector(dir, d);
      if(!blockedAt(cand.x, cand.y, cand.z)){ dist=d; spot=cand; break; }
    }
    if(!spot) { pitch=Math.min(0.95, pitch+0.2); dir=dirFor(pitch); }
  }
  if(!spot){
    // cornered: look straight down over the roof rather than through the bodywork
    pitch=0.95; dir=dirFor(pitch);
    dist=4.6;
    spot=target.clone().addScaledVector(dir, dist);
    spot.y=Math.max(spot.y, target.y+4.4);
  }
  const desired=spot;
  if(mode==='drive'){
    // keep the roof and the road ahead in frame even when the boom is short
    desired.y=Math.max(desired.y, player.inCar.pos.y+2.35);
  }
  // The spot can be clear while the view from it is not: a raised camera may sit above a
  // low roof yet still have a wall between it and the car. Check the line of sight, and if
  // it is cut, shorten the boom; if that fails, sit directly above the car.
  const losClear=(from,to)=>{
    for(let i=1;i<=5;i++){
      const k=i/6;
      if(blockedAt(from.x+(to.x-from.x)*k, from.y+(to.y-from.y)*k, from.z+(to.z-from.z)*k)) return false;
    }
    return true;
  };
  for(let k=0;k<5 && !losClear(desired,target);k++){
    dist*=0.76;
    desired.copy(target).addScaledVector(dir,dist);
    if(mode==='drive') desired.y=Math.max(desired.y, player.inCar.pos.y+2.35);
  }
  if(!losClear(desired,target)){
    desired.set(target.x, target.y+5.2, target.z+0.001);
  }
  desired.y=Math.max(desired.y, city.groundY(desired.x,desired.z)+0.55);
  camTarget.lerp(target, Math.min(1,dt*12));
  camPos.lerp(desired, Math.min(1,dt*9));
  if(camPos.distanceTo(desired)>14) camPos.copy(desired);
  camera.position.copy(camPos);
  let crashM=0;
  if(crashT>0){
    crashT=Math.max(0,crashT-dt);
    const k=crashT/0.42;
    crashM=crashMag*k*k;
    const tt=t*1.0;
    camera.position.x += Math.sin(tt*97.0)*0.17*crashM;
    camera.position.y += Math.sin(tt*131.0)*0.13*crashM;
    camera.position.z += Math.cos(tt*83.0)*0.17*crashM;
  }
  // On foot the camera aims above the character's head, not at it. That is what puts him in the
  // lower third with the street running away above him, instead of centred with dead road below.
  const lookAt=camTarget.clone();
  if(mode==='foot') lookAt.y += 1.45;
  camera.lookAt(lookAt);
  if(crashM>0) camera.rotateZ(Math.sin(t*111.0)*0.035*crashM);
  if(mode==='drive'){
    const c=player.inCar;
    camera.fov += ((fovBase+6+Math.min(18,c.speed()*0.45))-camera.fov)*Math.min(1,dt*2);
  } else {
    camera.fov += (fovBase-camera.fov)*Math.min(1,dt*3);
  }
  camera.updateProjectionMatrix();
}

function toggleCar(){
  if(mode==='foot'){
    const c=nearestCar();
    if(!c) return;
    if(c.garageId && !owned.includes(c.garageId)){
      const v=VEHICLES.find(x=>x.id===c.garageId);
      hud.banner('NOT YOURS — $'+v.price.toLocaleString(),'#ffd27a');
      return;
    }
    c.occupied=true; player.inCar=c; mode='drive'; lastCarType=c.type;
    player.root.visible=false;
    camYaw=c.yaw+Math.PI;               // start behind the car, not on its bonnet
  } else {
    const c=player.inCar;
    const r=c.right();
    player.pos.set(c.pos.x - r.x*1.9, city.groundY(c.pos.x,c.pos.z), c.pos.z - r.z*1.9);
    c.occupied=false; player.inCar=null; mode='foot';
    player.root.visible=true;
    player.vel.set(0,0,0);
    camYaw=c.yaw+Math.PI;               // stay behind the car we just stepped out of
  }
}

let last=performance.now();
function simulate(dt){
  t+=dt;
  clock.h=(clock.h+dt*clock.speed)%24;
  sky.setHour(clock.h);
  const k=sky.update(dt,t,camera.position,camera);
  city.setNight(sky.night);
  if(bloom) bloom.strength = 0.16 + sky.night*0.3;
  envTimer-=dt;
  if(envTimer<=0 || sky.envDirty){ envTimer=6; sky.envDirty=false; try{ scene.environment=sky.buildEnv(renderer); scene.environmentIntensity=1.55; }catch(e){} }

  if(paused){ renderer.render(scene,camera); last=performance.now(); requestAnimationFrame(frame); return; }
  if(mode==='foot'){
    player.update(dt, input, camYaw, camPitch);
    camYaw += input.mouse.dx*0.0026;
    camPitch = THREE.MathUtils.clamp(camPitch + input.mouse.dy*0.0022, -0.35, 1.05);
    if(input.hit('KeyF')) toggleCar();
  } else {
    const c=player.inCar;
    const ctrl={
      throttle: (input.down('KeyW')?1:0),
      brake: (input.down('KeyS')?1:0),
      steer: input.steer!==0 ? input.steer : input.axis('KeyD','KeyA'),
      handbrake: input.down('Space'),
    };
    c.update(dt, ctrl);
    player.pos.copy(c.pos);
    player.yaw=c.yaw;
    camYaw += input.mouse.dx*0.0024;
    camPitch = THREE.MathUtils.clamp(camPitch + input.mouse.dy*0.0018, -0.25, 0.9);
    // let the camera swing back behind the car when the mouse is still, so a turn does
    // not leave the player driving at the edge of the screen
    if(Math.abs(input.mouse.dx)<0.6){
      // the boom sits along +camYaw from the car, so behind the car means camYaw = yaw + PI.
      // It used to lerp to c.yaw, which parked the camera in front of the bonnet: every driving
      // frame was shot through the windscreen at the car's own face.
      const want=c.yaw + Math.PI + c.wheelAngle*0.35;
      const rate=Math.min(1, dt*(0.7+Math.min(2.4, c.speed()*0.16)));
      camYaw=angLerp(camYaw, want, rate);
    }
    if(input.hit('KeyF')) toggleCar();
  }
  // crimes: clipping a pedestrian at speed
  if(mode==='drive'){
    const pc=player.inCar, psp=pc.speed();
    if(psp>4){
      for(const pd of crowd.peds){
        if(pd.dead) continue;
        if(Math.hypot(pd.x-pc.pos.x, pd.z-pc.pos.z)<2.4){
          pd.dead=true; pd.speed=0; pd.scale=0.001;
          police.crime(1.7,'ped'); audio.impact(2.4);
        }
      }
    }
  }
  if(input.hit('KeyJ')) missions.start('delivery');
  if(input.hit('KeyK')) missions.start('circuit');
  const mi=missions.update(dt, player.pos, mode==='drive');
  hud.setMission(mi && mi.objective ? mi : null);
  const pstate=police.update(dt,{pos:player.pos, mode, vel: mode==='drive'? player.inCar.vel : player.vel, speed: mode==='drive'? player.inCar.speed(): player.speed, night: sky.night});
  hud.setWanted(pstate.stars, police.heat>0 && police.escapeTimer>0);
  audio.siren(pstate.siren);
  traffic.update(dt, t, player.pos);
  traffic.setNight(sky.night);
  // one car against another. Runs after both the player's car and the traffic have moved, so it
  // resolves what actually happened this frame rather than last frame's positions.
  collisions.update({player, mode, cars, traffic, police}, dt);
  crowd.update(dt, t, player.pos);
  const nearBB=billboards.update(dt, player.pos);
  hud.setPiece(nearBB? nearBB.piece : null);
  audio.setDuck(nearBB? 0.32 : 1.0);
  audio.ambientTick();
  if(mode==='foot'){
    const p=player.phase;
    if(Math.floor(p/Math.PI)!==Math.floor((player._lastPhase??p)/Math.PI) && player.speed>0.6) audio.footstep(Math.min(1,player.speed/6));
    player._lastPhase=p;
  }
  if(mode==='drive'){
    const c=player.inCar;
    const kmh=c.speed()*3.6;
    const gear=Math.min(5,Math.floor(kmh/26));
    const rpm=Math.min(1, 0.22+((kmh-gear*26)/26)*0.62 + (input.down('KeyW')?0.12:0));
    audio.engine(rpm, input.down('KeyW')?1:0, c.speed(), true);
    audio.motion(c.speed(), (c.slip||0)*0.6 + (input.down('Space')?c.speed()*0.15:0));
    const dmg=(c.damage||0)-(c._lastDamage||0);
    if(dmg>1.5){
      audio.impact(Math.min(4,dmg/6));
      // a crash is the one moment the camera has to say something: a short decaying kick plus a
      // roll, scaled by how hard the hit was. Without it a wall arrives as a number going down.
      crashT=0.42; crashMag=Math.min(1, dmg/14);
    }
    c._lastDamage=c.damage||0;
  } else {
    audio.engine(0,0,0,false);
    audio.motion(0,0);
  }
  if(input.hit('KeyH')) audio.horn();
  updateCamera(dt);

  hud.setClock(clock.h, (clock.h%1)*60);
  if(mode==='drive') hud.setSpeed(player.inCar.speed()*3.6);
  else hud.setSpeed(player.speed*3.6);
  const near=nearestCar();
  const jobHint = missions.idle ? (touch.enabled ? 'DELIVERY  ·  CIRCUIT' : 'J  ·  delivery   K  ·  circuit') : '';
  teach.update(dt);
  // the NEXT line carries the distance to the garage; a few times a second is enough
  nextTick+=dt; if(nextTick>0.4){ nextTick=0; refreshNext(); }

  // the bay chevron: the same sign language as the opening, until the first purchase
  if(window.__bayMark){
    const m=window.__bayMark;
    m.visible = owned.length===0;
    if(m.visible){ m.position.set(BAY.x, 3.4+Math.sin(performance.now()*0.0022)*0.10, BAY.z+3.4);
      m.rotation.y=performance.now()*0.0015; }
  }

  // ---- the garage, as a place you drive to -------------------------------------------------
  const nearBay = Math.hypot(player.pos.x-BAY.x, player.pos.z-BAY.z) < 8.0;
  if(nearBay && mode==='foot'){
    const sig=owned.join(',')+'|'+money;
    if(sig!==garageSig){
      garageSig=sig; garageOpen=true;
      hud.garageShow(VEHICLES.map((v,i)=>({key:String(i+1), id:v.id, name:v.name, price:v.price,
        owned:owned.includes(v.id), afford:money>=v.price, onBuy:buyVehicle})));
    }
    for(let i=0;i<VEHICLES.length;i++) if(input.hit('Digit'+(i+1))) buyVehicle(VEHICLES[i].id);
  } else if(garageOpen){ garageOpen=false; hud.garageHide(); }
  const teachLine=garageOpen? null : teach.hintText();
  // While the garage panel is open it is the only thing talking: no teach line, no key legend.
  if(garageOpen) hud.hint(null);
  else if(teachLine) hud.hint(teachLine);
  else if(mode==='foot') hud.hint(near? ((touch.enabled?'CAR  ·  get in   ':'F  ·  get in   ')+jobHint) : jobHint);
  else hud.hint(jobHint);
  contact.begin();
  for(const c of cars){
    if(!c.mesh.visible) continue;
    const gy=city.groundY(c.pos.x,c.pos.z);
    contact.add(c.pos.x, gy, c.pos.z, c.yaw, c.spec.len*1.02, c.spec.width*1.05, 1);
  }
  if(player.root.visible) contact.add(player.pos.x, city.groundY(player.pos.x,player.pos.z), player.pos.z, 0, 0.75, 0.75, 0.8);
  for(const p of police.cops||[]) contact.add(p.pos.x, city.groundY(p.pos.x,p.pos.z), p.pos.z, p.yaw, 4.6, 2.0, 1);
  contact.end();
  hud.drawMinimap(city, player.pos,  mode==='foot'? camYaw : player.inCar.yaw, billboards.items, mi&&mi.target, BAY);
}

function frame(now){
  const dt=Math.min(0.05,(now-last)/1000); last=now;
  if(!paused) simulate(dt);
  if(composer) composer.render(); else renderer.render(scene,camera);
  input.endFrame();
  requestAnimationFrame(frame);
}

addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight;
  fovBase = camera.aspect < 1 ? 76 : 62;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
  if(composer) composer.setSize(innerWidth,innerHeight);
});
canvas.addEventListener('click',()=>input.requestLock());
const unlock=()=>{ billboards.setAudioUnlocked(true); audio.unlock(); removeEventListener('pointerdown',unlock); removeEventListener('keydown',unlock); };
addEventListener('pointerdown',unlock); addEventListener('keydown',unlock);
hud.setSite(SITE_URL);
const startEl=document.querySelector('#start');
const startBtn=document.querySelector('#start-btn');
const startSite=document.querySelector('#start-site');
if(startSite) startSite.href=SITE_URL;
let started=false;
function begin(){
  player.root.visible=true;
  if(started) return;
  started=true;
  clock.h=17.0;                    // the raking hour: the opening frame is the one a studio sees first,
                                 // so it gets the light the azimuth work was built for, not the convenient hour
  if(startEl){ startEl.classList.add('hide'); setTimeout(()=>startEl.remove(),800); }
  billboards.setAudioUnlocked(true); audio.unlock();
  input.requestLock();
  hud.show();
}
if(startBtn) startBtn.addEventListener('click',begin);
let paused=false;
addEventListener('keydown',(e)=>{
  if(e.code==='Escape'){
    paused=!paused; hud.menu(paused);
    if(paused){ document.exitPointerLock?.(); } else { input.requestLock(); }
  }
});
hud.onResume=()=>{ paused=false; input.requestLock(); };

// one viewer for everything, and an index that reaches all of it from one key
const viewer=new Viewer(document.body);
const index=new IndexOverlay(document.body,{onPick:(e)=>{
  if(!e) return;
  index.toggle(false);
  viewer.show(e);
}});
index.setEntries(PIECES);

// The site is the source of truth. Boot renders the bundled snapshot immediately, then the
// live manifest replaces it in place: index cards and kiosk posters swap, nothing reloads.
loadContent().then((c)=>{
  if(!c || !c.pieces || !c.pieces.length) return;
  index.setEntries(c.pieces);
  billboards.setContent(c.pieces);
  window.__content=c;
  console.log('[content]',c.source,c.count,'pieces');
}).catch(e=>console.warn('[content] fallback',e && e.message));
index.onToggle=(on)=>{
  if(on){ paused=true; document.exitPointerLock?.(); }
  else if(!viewer.open){ paused=false; input.requestLock(); }
};
viewer.onOpen=()=>{ paused=true; };
viewer.onClose=()=>{ paused=false; input.requestLock(); };
hud.onBrowse=()=>{ index.toggle(true); };
addEventListener('keydown',(e)=>{
  if(e.code==='KeyI' && !viewer.open){ e.preventDefault(); index.toggle(); }
}, true);

hud.setMoney(money); refreshNext();
police.onBust=()=>{
  money=Math.max(0,money-250); hud.setMoney(money);
  if(mode==='drive' && player.inCar){
    const c=player.inCar; c.occupied=false; c.setPose(HERO.x,HERO.z,HERO.yaw);
    player.inCar=null; mode='foot'; player.root.visible=true;
  }
  player.pos.set(SPAWN.x, city.groundY(SPAWN.x,SPAWN.z), SPAWN.z);
// Face him down the avenue. The model's yaw starts at 0 (facing +z, i.e. across the street), so on
// the start screen and in the opening frame the figure stood in profile while the camera looked
// down the block. Walking fixes it on the first key press; the frame everybody sees first does not.
player.yaw=SPAWN.yaw+Math.PI; player.root.rotation.y=player.yaw; player.vel.set(0,0,0);
  camYaw=SPAWN.yaw;
  hud.banner('BUSTED','#ff4d4d');
  audio.blip(180,0.35,'sawtooth',0.07);
};
police.onLost=()=>hud.banner('LOST THEM','#59d68b');
missions.onPay=(pay,title)=>{ const total=Math.round(pay*payMul()); money+=total; hud.setMoney(money); writeSave({money, owned, openingDone:true}); refreshNext(); hud.banner('+$'+total.toLocaleString(),'#59d68b'); audio.blip(920,0.12,'square',0.06); };
missions.onFail=(title)=>hud.banner('FAILED','#ff4d4d');

try{ scene.environment=sky.buildEnv(renderer); scene.environmentIntensity=1.55; }catch(e){ console.warn('env',e.message); }
setupPost();
boot.classList.add('hide');
setTimeout(()=>boot.remove(),900);
requestAnimationFrame(frame);

window.__game={ touch, teach, player, city, cityMerge, sky, cars, traffic, crowd, billboards, police, missions, hud, audio, input, simulate, collisions, Car,
  crashDebug:(m)=>{ crashT=0.42; crashMag=m; },
  renderer, scene, camera, contact, get composer(){ return composer; },
  freeCam:(pos,target,fov)=>{ freeCam=true; camera.position.set(pos[0],pos[1],pos[2]); camera.lookAt(target[0],target[1],target[2]); camera.fov=fov||55; camera.updateProjectionMatrix(); },
  endFreeCam:()=>{ freeCam=false; },
  crime:(n=1)=>police.crime(n,'debug'), get money(){return money;}, get wanted(){return police.stars;}, get mode(){return mode;}, toggleCar, camera, scene, renderer,
  setHour:(h)=>{clock.h=h;}, setCam:(y,p)=>{camYaw=y;camPitch=p;} };
window.__ready=true;
