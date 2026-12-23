import * as THREE from 'three';

const SKIN=[0x8d5a3b,0xa9714a,0x6b4229,0xc08a5e,0x7d4a2e];
// Values lifted one step: the player stands in the shade of the canyon for the whole opening
// frame, lit only by hemisphere and bounce, and the old palette (0x2c3e50 and friends) came back as
// a dark trapezoid against the dark road. Mid values separate; dark ones do not.
const SHIRT=[0x3f5568,0x8c3a34,0x3f5c46,0x565660,0x8a7550,0xb9bdc1,0x2f4260,0x664261];
const PANTS=[0x22262e,0x2c3038,0x3a3630,0x1d2128,0x35404a];

export class Player{
  constructor(scene, city, rng){
    this.city=city; this.scene=scene;
    this.pos=new THREE.Vector3(0,0.16,0);
    this.vel=new THREE.Vector3();
    this.yaw=0; this.phase=0; this.speed=0;
    this.onGround=true; this.inCar=null;
    this.height=1.78; this.radius=0.34;
    this.build(rng);
    scene.add(this.root);
  }
  build(rng){
    // fixed, not random: the player is the one object in every frame, so the hero shot has to be
    // the same shot tomorrow. The city's pedestrians keep their random palette.
    const pick=(a)=>new THREE.Color(a[Math.floor(Math.random()*a.length)]);
    const skin=new THREE.MeshStandardMaterial({color:new THREE.Color(0xa9714a), roughness:0.75});
    const shirt=new THREE.MeshStandardMaterial({color:new THREE.Color(0x3f5568), roughness:0.85});
    const pants=new THREE.MeshStandardMaterial({color:new THREE.Color(0x22262e), roughness:0.9});
    const shoe=new THREE.MeshStandardMaterial({color:0x14161a, roughness:0.7});
    const hair=new THREE.MeshStandardMaterial({color:0x191413, roughness:0.9});
    this.root=new THREE.Group();
    this.root.traverse?.(o=>{});

    const box=(w,h,d,mat)=>{ const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat); m.castShadow=true; m.receiveShadow=true; return m; };
    const cap=(r1,r2,h,mat,seg=8)=>{ const m=new THREE.Mesh(new THREE.CapsuleGeometry(r1,h,4,seg),mat); m.castShadow=true; return m; };

    // hips
    this.hips=new THREE.Group(); this.hips.position.y=0.92; this.root.add(this.hips);
    const pelvis=box(0.34,0.24,0.22,pants); pelvis.position.y=0.0; this.hips.add(pelvis);

    // torso
    this.chest=new THREE.Group(); this.chest.position.y=0.14; this.hips.add(this.chest);
    // jacket: one tapered cylinder, flattened front-to-back, reads as a torso instead of
    // a stack of boxes; rounded shoulder caps sit on top of it
    const jacket=new THREE.Mesh(new THREE.CylinderGeometry(0.225,0.175,0.5,12,1),shirt);
    jacket.scale.z=0.66; jacket.position.y=0.28; jacket.castShadow=true; jacket.receiveShadow=true;
    this.chest.add(jacket);
    for(const sx of [1,-1]){
      const scap=new THREE.Mesh(new THREE.SphereGeometry(0.088,12,9),shirt);
      scap.position.set(sx*0.2,0.472,0); scap.scale.set(1,0.92,0.86); scap.castShadow=true;
      this.chest.add(scap);
    }
    // The back is the primary surface of this model: the camera lives behind it for the whole
    // session. Spine seam, shoulder yoke, two shoulder blades pushing through the cloth, a belt
    // line splitting the torso, and a collar standing off the neck so the head has something to
    // sit on. Built and checked from behind first; the front is what almost nobody sees.
    const shade=new THREE.Color(shirt.color||0x33405a).clone().multiplyScalar(0.70);
    const seamMat=new THREE.MeshStandardMaterial({color:shade, roughness:0.92});
    const seam=new THREE.Mesh(new THREE.BoxGeometry(0.015,0.40,0.010),seamMat);
    seam.position.set(0,0.30,-0.147); this.chest.add(seam);
    // The yoke and the collar are LIGHTER than the jacket, not darker. A crease is dark, but at ten
    // metres in shade a dark crease on a dark jacket is no crease at all, and the shoulder line is
    // the cue that says a person is standing there.
    const yokeMat=new THREE.MeshStandardMaterial({color:new THREE.Color(0x3f5568).multiplyScalar(1.55), roughness:0.85});
    const yoke=new THREE.Mesh(new THREE.BoxGeometry(0.325,0.055,0.014),yokeMat);
    yoke.position.set(0,0.437,-0.141); this.chest.add(yoke);
    // shoulder blades: cloth pulled over two flat planes, which is what tells you a body is in there
    for(const sx of [1,-1]){
      const blade=new THREE.Mesh(new THREE.SphereGeometry(0.10,10,8),seamMat);
      blade.scale.set(1.05,1.25,0.30); blade.position.set(sx*0.093,0.345,-0.126);
      this.chest.add(blade);
    }
    const collar=new THREE.Mesh(new THREE.CylinderGeometry(0.086,0.074,0.075,14,1,true),yokeMat);
    collar.scale.z=0.82; collar.position.y=0.512; collar.castShadow=true; this.chest.add(collar);
    // sky light catches the top of the shoulders and the top of the head; these two thin strips
    // are the cue that reads at six metres from behind, where seams and blades do not
    const litC=new THREE.Color(shirt.color).clone().multiplyScalar(2.4);
    const litMat=new THREE.MeshStandardMaterial({color:litC, emissive:litC.clone().multiplyScalar(0.30),
      emissiveIntensity:1.0, roughness:0.7});
    for(const sx of [1,-1]){
      const strip=new THREE.Mesh(new THREE.BoxGeometry(0.135,0.014,0.075),litMat);
      strip.position.set(sx*0.145,0.487,-0.02); strip.rotation.z=sx*0.22; this.chest.add(strip);
    }
    const collarLip=new THREE.Mesh(new THREE.TorusGeometry(0.082,0.011,8,16),yokeMat);
    collarLip.rotation.x=Math.PI/2; collarLip.scale.z=0.82; collarLip.position.y=0.548; this.chest.add(collarLip);
    // The belt sat at the jacket's own hem radius, so the jacket swallowed it and the torso was one
    // unbroken block from shoulder to thigh. Now it rings the hem 8 mm proud of it, dark against the
    // jacket, with a buckle at the front: the line that splits the figure in half at ten metres.
    const beltMat=new THREE.MeshStandardMaterial({color:0x15120f, roughness:0.55, metalness:0.1});
    // the jacket hem ends at y=0.03, so the belt has to sit BELOW it to be seen at all: at the hem
    // radius it was inside the jacket and the torso ran shoulder to thigh in one block
    const hem=new THREE.Mesh(new THREE.CylinderGeometry(0.180,0.174,0.030,14,1),seamMat);
    hem.scale.z=0.665; hem.position.y=0.040; this.chest.add(hem);
    const belt=new THREE.Mesh(new THREE.CylinderGeometry(0.178,0.176,0.062,14,1),beltMat);
    belt.scale.z=0.675; belt.position.y=-0.012; belt.castShadow=true; this.chest.add(belt);
    const buckle=new THREE.Mesh(new THREE.BoxGeometry(0.058,0.040,0.014),
      new THREE.MeshStandardMaterial({color:0xb0a487, roughness:0.35, metalness:0.8}));
    buckle.position.set(0,-0.012,0.124); this.chest.add(buckle);
    // neck + head
    const neck=new THREE.Mesh(new THREE.CylinderGeometry(0.052,0.058,0.1,10),skin);
    neck.position.y=0.55; neck.castShadow=true; this.chest.add(neck);
    this.head=new THREE.Group(); this.head.position.y=0.66; this.chest.add(this.head);
    const skull=new THREE.Mesh(new THREE.SphereGeometry(0.115,16,14), skin); skull.scale.set(0.84,1.05,0.94); skull.castShadow=true; this.head.add(skull);
    // hair: a cap over the crown plus a back mass, which is what stops the head reading as a ball
    const hairTop=new THREE.Mesh(new THREE.SphereGeometry(0.116,16,12,0,Math.PI*2,0,Math.PI*0.55), hair);
    hairTop.scale.set(0.88,1.02,0.99); hairTop.position.y=0.008; this.head.add(hairTop);
    const hairBack=new THREE.Mesh(new THREE.SphereGeometry(0.106,14,12,0,Math.PI,0,Math.PI), hair);
    hairBack.rotation.y=Math.PI; hairBack.scale.set(0.86,1.0,0.72); hairBack.position.set(0,-0.005,-0.03);
    hairBack.castShadow=true; this.head.add(hairBack);
    // three masses instead of one: crown, nape and a lighter rim along the edge, so from behind the
    // head has a lit top and a shaped bottom rather than being a dark ball on a dark collar
    const hairEdgeMat=new THREE.MeshStandardMaterial({
      color:new THREE.Color(0x241a14).clone().multiplyScalar(4.0), roughness:0.7,
      emissive:new THREE.Color(0x6a5540), emissiveIntensity:0.35});
    const nape=new THREE.Mesh(new THREE.SphereGeometry(0.072,12,10),hair);
    nape.scale.set(1.0,0.62,0.72); nape.position.set(0,-0.062,-0.048); nape.castShadow=true;
    this.head.add(nape);
    const rim=new THREE.Mesh(new THREE.TorusGeometry(0.098,0.0095,7,18,Math.PI*1.1),hairEdgeMat);
    rim.rotation.set(Math.PI/2,0,Math.PI*0.95); rim.position.set(0,-0.012,-0.012);
    rim.scale.set(0.9,0.95,1); this.head.add(rim);
    const earL=new THREE.Mesh(new THREE.SphereGeometry(0.028,6,6),skin); earL.position.set(0.105,0,0); this.head.add(earL);
    const earR=earL.clone(); earR.position.x=-0.105; this.head.add(earR);
    // simple face shading: brow + nose
    const nose=new THREE.Mesh(new THREE.BoxGeometry(0.03,0.045,0.03),skin); nose.position.set(0,-0.005,0.108); this.head.add(nose);

    // arms
    const mkArm=(side)=>{
      const g=new THREE.Group(); g.position.set(side*0.27,0.45,0); this.chest.add(g);
      const upper=cap(0.072,0.062,0.24,shirt); upper.position.y=-0.15; g.add(upper);
      const fore=new THREE.Group(); fore.position.y=-0.3; g.add(fore);
      const foreM=cap(0.06,0.05,0.22,skin); foreM.position.y=-0.13; fore.add(foreM);
      const hand=new THREE.Mesh(new THREE.BoxGeometry(0.082,0.115,0.062),skin); hand.position.y=-0.28; fore.add(hand);
      return {g,fore};
    };
    this.armL=mkArm(1); this.armR=mkArm(-1);

    // legs
    const mkLeg=(side)=>{
      const g=new THREE.Group(); g.position.set(side*0.1,-0.06,0); this.hips.add(g);
      const thigh=cap(0.085,0.075,0.3,pants); thigh.position.y=-0.2; g.add(thigh);
      const shin=new THREE.Group(); shin.position.y=-0.42; g.add(shin);
      const shinM=cap(0.072,0.06,0.3,pants); shinM.position.y=-0.19; shin.add(shinM);
      const foot=box(0.11,0.075,0.26,shoe); foot.position.set(0,-0.36,0.045); shin.add(foot);
      return {g,shin};
    };
    this.legL=mkLeg(1); this.legR=mkLeg(-1);
  }
  get position(){ return this.pos; }
  update(dt, input, camYaw, camPitch){
    // desired move direction in camera space
    let mx=input.axis('KeyA','KeyD');
    let mz=input.axis('KeyW','KeyS');
    const moving = (mx||mz);
    let targetSpeed=0;
    if(moving){
      targetSpeed = input.down('ShiftLeft')||input.down('ShiftRight') ? 7.6 : (input.down('AltLeft')?1.6:4.4);
    }
    // direction
    const dir=new THREE.Vector3();
    if(moving){
      const f=new THREE.Vector3(Math.sin(camYaw),0,Math.cos(camYaw));
      const r=new THREE.Vector3(Math.cos(camYaw),0,-Math.sin(camYaw));
      dir.copy(f).multiplyScalar(mz).addScaledVector(r,mx).normalize();
      this.yaw = Math.atan2(dir.x, dir.z);
    }
    const accel = moving?18:14;
    const desired=dir.multiplyScalar(targetSpeed);
    this.vel.x += (desired.x-this.vel.x)*Math.min(1,accel*dt/ Math.max(1,targetSpeed));
    this.vel.z += (desired.z-this.vel.z)*Math.min(1,accel*dt/ Math.max(1,targetSpeed));
    this.vel.multiplyScalar(1-Math.min(0.5, dt*(moving?1.6:6)));
    // gravity
    this.vel.y -= 22*dt;
    const gy=this.city.groundY(this.pos.x,this.pos.z);
    if(this.pos.y<=gy+0.001){ this.pos.y=gy; this.vel.y=0; this.onGround=true; } else this.onGround=false;
    if(input.hit('Space') && this.onGround){ this.vel.y=6.2; this.onGround=false; }

    this.pos.x += this.vel.x*dt; this.pos.z += this.vel.z*dt; this.pos.y += this.vel.y*dt;
    const res=this.city.resolveCircle(this.pos.x,this.pos.z,this.radius);
    if(res.hit){ this.pos.x=res.x; this.pos.z=res.z; }
    // keep inside city
    const lim=520;
    this.pos.x=THREE.MathUtils.clamp(this.pos.x,-lim,lim);
    this.pos.z=THREE.MathUtils.clamp(this.pos.z,-lim,lim);

    const sp=Math.hypot(this.vel.x,this.vel.z);
    this.speed=sp;
    this.animate(dt, sp);
    this.root.position.copy(this.pos);
    this.root.rotation.y=this.yaw;
  }
  animate(dt,sp){
    const run=THREE.MathUtils.clamp(sp/5.5,0,1.6);
    this.phase += dt*(4.2+sp*1.35);
    const s=Math.sin(this.phase), c=Math.cos(this.phase);
    const amp=0.42+0.55*Math.min(1,run);
    if(sp>0.25){
      this.legL.g.rotation.x= s*amp;
      this.legR.g.rotation.x=-s*amp;
      this.legL.shin.rotation.x=Math.max(0,-s)*0.9*run+0.05;
      this.legR.shin.rotation.x=Math.max(0, s)*0.9*run+0.05;
      this.armL.g.rotation.x=-s*amp*0.85;
      this.armR.g.rotation.x= s*amp*0.85;
      this.armL.g.rotation.z= 0.08;
      this.armR.g.rotation.z=-0.08;
      this.armL.fore.rotation.x=-0.5-Math.max(0,-s)*0.5;
      this.armR.fore.rotation.x=-0.5-Math.max(0, s)*0.5;
      this.hips.position.y=0.92+Math.abs(c)*0.03*run;
      this.chest.rotation.x=0.06+0.16*run;
      this.chest.rotation.z=s*0.05*run;
    } else {
      const t=performance.now()*0.001;
      const br=Math.sin(t*1.6)*0.02;
      this.legL.g.rotation.x*=0.9; this.legR.g.rotation.x*=0.9;
      this.legL.shin.rotation.x=0.04; this.legR.shin.rotation.x=0.04;
      this.armL.g.rotation.x*=0.9; this.armR.g.rotation.x*=0.9;
      this.armL.fore.rotation.x=-0.25; this.armR.fore.rotation.x=-0.25;
      this.hips.position.y=0.92+br;
      this.chest.rotation.x=0.02+br*0.5;
      this.chest.rotation.z=0;
    }
    if(!this.onGround){
      this.legL.g.rotation.x=-0.5; this.legR.g.rotation.x=0.35;
      this.legL.shin.rotation.x=0.7; this.legR.shin.rotation.x=0.3;
    }
  }
}
