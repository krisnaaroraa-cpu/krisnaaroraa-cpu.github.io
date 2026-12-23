// The first thirty seconds.
//
// A stranger opening this has no reason to touch anything: the street is there, the controls are
// there, and nothing asks them for a thing. This asks for one thing at a time, in the words a player
// already uses, and points at it.
//
// The opening has to be doable on foot, because the car is the reward, not the opening:
//   1. WALK TO THE MARKER   a point on the pavement 18 m away. Reaching it pays, out loud, in the
//                           money chip. It cannot be done standing still and needs no car.
//   2. GET IN THE RED CAR   the marker moves to the hero car.
//   3. DELIVERY             the job starts itself once the player has felt the throttle, and then
//                           this module goes quiet because the mission HUD is already talking.
//
// One prompt on screen at a time, no modal, nothing that covers the street.

import * as THREE from 'three';

export class Teach{
  constructor({player, car, missions, scene, isTouch=false, pay=null, banner=null, openingDone=false}){
    this.player=player; this.car=car; this.missions=missions; this.scene=scene;
    this.isTouch=isTouch; this.pay=pay; this.banner=banner;
    // A returning player is not re-taught the opening: they keep their money and the marker goes
    // straight to the car.
    this.state=openingDone? 'car' : 'walk'; this.t=0; this.autoStart=0; this.idleT=0; this.paid=false;

    // The first target: straight down the pavement from the spawn, far enough that walking is the
    // answer and near enough that it takes five seconds.
    // Straight ahead of wherever he is facing at spawn, far enough that walking is the answer and
    // near enough that it takes about five seconds.
    const yaw=player.yaw||0, d=16;
    this.walkTarget=new THREE.Vector3(player.pos.x+Math.sin(yaw)*d, 0, player.pos.z+Math.cos(yaw)*d);

    // One chevron, additive, no shadow: it is a sign, not an object in the world.
    const geo=new THREE.ConeGeometry(0.62,1.30,4);
    geo.rotateX(Math.PI);
    const mat=new THREE.MeshBasicMaterial({color:0xffd27a, transparent:true, opacity:0.95,
      depthWrite:false, blending:THREE.AdditiveBlending});
    this.marker=new THREE.Mesh(geo,mat);
    this.marker.renderOrder=3;
    scene.add(this.marker);
  }

  _aim(x,z,y,dt){
    this.marker.visible=true;
    this.marker.position.set(x, y+2.6+Math.sin(this.t*2.2)*0.12, z);
    this.marker.rotation.y=this.t*1.5;
    // The chevron is a sign, and a sign does not grow when you walk up to it: scale it with distance
    // so it reads the same over a target 16 m away and over the car at 3 m.
    const d=Math.hypot(this.player.pos.x-x, this.player.pos.z-z);
    const s=(0.42+0.58*Math.min(1,d/14))*(1+Math.sin(this.t*2.2)*0.06);
    this.marker.scale.set(s,s,s);
  }

  // The one line the HUD should show, or null to let the game speak for itself.
  hintText(){
    if(this.state==='walk') return 'WALK TO THE MARKER';
    if(this.state==='car')  return this.isTouch ? 'TAP CAR TO GET IN' : 'GET IN THE RED CAR';
    if(this.state==='drive') return 'DELIVERY: DRIVE TO THE MARKER';
    return null;
  }

  update(dt){
    this.t+=dt;
    const inCar=!!this.player.inCar;
    const p=this.player.pos;

    if(this.state==='walk'){
      const d=Math.hypot(p.x-this.walkTarget.x, p.z-this.walkTarget.z);
      if(inCar){ this.state='drive'; this.autoStart=0; }
      else{
        this._aim(this.walkTarget.x, this.walkTarget.z, 0, dt);
        if(d<2.6 && !this.paid){
          this.paid=true;
          if(this.pay) this.pay(50);
          if(this.banner) this.banner('+$50  FIRST STEPS','#59d68b');
          this.state='car';
        }
      }
    }

    if(this.state==='car'){
      const cp=this.car&&this.car.pos;
      if(inCar){ this.state='drive'; this.autoStart=0; this.marker.visible=false; }
      else if(cp){ this._aim(cp.x, cp.z, cp.y||0, dt); }
    }

    if(this.state==='drive'){
      if(!inCar){ this.state='car'; return; }
      this.marker.visible=false;
      if(!this.missions.active){
        this.autoStart+=dt;
        if(this.autoStart>1.6){ this.missions.start('delivery'); if(this.banner) this.banner('DELIVERY','#ffd27a'); this.state='running'; }
      } else this.state='running';
    }

    if(this.state==='running'){
      this.marker.visible=false;
      if(!this.missions.active){ this.state='idle'; this.idleT=0; }
    }

    if(this.state==='idle'){
      this.marker.visible=false;
      this.idleT+=dt;
      if(this.missions.active){ this.state='running'; }
      else if(this.idleT>4){ this.state='drive'; this.autoStart=1.4; }
    }
  }

  dispose(){ if(this.marker){ this.scene.remove(this.marker); this.marker.geometry.dispose(); this.marker.material.dispose(); } }
}
