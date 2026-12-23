import * as THREE from 'three';

const BODY_COLORS=[0x8e1f22,0x1c2a44,0x2b2d30,0xb8bcc0,0x2f4b3a,0x7a6a52,0x1a1c20,0x93552a,0x445566,0xd0d3d6];

// A car body is a loft, not an extrusion. An extrusion has one width for its whole length and a
// flat bottom, which is what makes it read as a hull: the wheels bulge out of flat sides and the
// nose and tail are the same slab. Here each type is a list of stations along the length - top
// line, width, and how far the underside lifts over each axle - so the body tapers into the nose
// and tail and the wheels sit in real arches.
const SEG=3; // points per rounded corner of a cross-section

function ring(s){
  const {yb,yt,wb,wt}=s;
  const h=Math.max(0.02,yt-yb);
  const rb=Math.min(0.09,h*0.32,wb*0.45);
  const rt=Math.min(0.15,h*0.45,wt*0.45);
  const pts=[];
  const arc=(cz,cy,r,a0,a1)=>{ for(let i=0;i<=SEG;i++){ const a=a0+(a1-a0)*i/SEG; pts.push([cz+Math.cos(a)*r, cy+Math.sin(a)*r]); } };
  arc( wb-rb, yb+rb, rb, -Math.PI/2, 0);
  arc( wt-rt, yt-rt, rt, 0, Math.PI/2);
  arc(-wt+rt, yt-rt, rt, Math.PI/2, Math.PI);
  arc(-wb+rb, yb+rb, rb, Math.PI, Math.PI*1.5);
  return pts;
}

function loft(sections, color){
  const sec=sections.slice().sort((a,b)=>a.x-b.x);
  const rings=sec.map(ring);
  const n=rings[0].length, col=new THREE.Color(color);
  const pos=[], cols=[];
  const put=(x,y,z)=>{ pos.push(x,y,z); cols.push(col.r,col.g,col.b); };
  for(let i=0;i<sec.length-1;i++){
    const A=rings[i], B=rings[i+1], xa=sec[i].x, xb=sec[i+1].x;
    for(let j=0;j<n;j++){
      const k=(j+1)%n;
      const a0=A[j][0], a1=A[j][1], b0=B[j][0], b1=B[j][1], c0=B[k][0], c1=B[k][1], d0=A[k][0], d1=A[k][1];
      put(xa,a1,a0); put(xb,b1,b0); put(xb,c1,c0);
      put(xa,a1,a0); put(xb,c1,c0); put(xa,d1,d0);
    }
  }
  const cap=(i,x,front)=>{
    const R=rings[i], cy=(sec[i].yb+sec[i].yt)/2;
    for(let j=0;j<n;j++){
      const k=(j+1)%n;
      if(front){ put(x,cy,0); put(x,R[j][1],R[j][0]); put(x,R[k][1],R[k][0]); }
      else { put(x,cy,0); put(x,R[k][1],R[k][0]); put(x,R[j][1],R[j][0]); }
    }
  };
  cap(0,sec[0].x,false); cap(sec.length-1,sec[sec.length-1].x,true);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
  g.computeVertexNormals();
  return g;
}

function topAt(sp,x){
  const T=sp.top;
  if(x<=T[0][0]) return T[0];
  for(let i=0;i<T.length-1;i++){
    const a=T[i], b=T[i+1];
    if(x>=a[0]&&x<=b[0]){
      const t=(b[0]-a[0])>1e-6?(x-a[0])/(b[0]-a[0]):0;
      return [x, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
    }
  }
  return T[T.length-1];
}

// stations: the top-line breakpoints, plus a cluster of stations around each axle where the
// underside lifts to open the wheel arch
function bodySections(sp){
  const hw=sp.width/2, floor=sp.groundClear+0.04, ax=sp.len*0.3;
  const archTop=sp.wheelR*2+0.05;
  const xs=new Set(sp.top.map(t=>+t[0].toFixed(3)));
  const bump=x=>{
    let b=0;
    for(const a of [-ax,ax]){
      const d=Math.abs(x-a);
      if(d<0.16) b=1;
      else if(d<0.50) b=Math.max(b, 1-(d-0.16)/0.34);
    }
    return b;
  };
  for(const a of [-ax,ax]) for(const d of [-0.50,-0.36,-0.16,0,0.16,0.36,0.50]) xs.add(+(a+d).toFixed(3));
  return [...xs].sort((a,b)=>a-b).map(x=>{
    const t=topAt(sp,x), b=bump(x);
    const yb=floor+(archTop-floor)*b;
    const w=hw*t[2];
    return {x, yb, yt:t[1], wb:w, wt:w};
  });
}

// greenhouse: a raked, tapering glass volume that sits on the belt line. The rake is what makes
// a windscreen a windscreen; a vertical band of glass reads as a bus.
function cabinSections(sp){
  const c=sp.cabin, hw=sp.width/2*1.006, H=c.roof-c.yb;
  const add=(x,yt,wf)=>S.push({x, yb:c.yb-0.02, yt, wb:hw, wt:hw*wf});
  const S=[];
  add(c.x1, c.yb+0.015, 0.985);
  add(c.x1-c.rakeF*0.40, c.yb+H*0.60, 0.965);
  add(c.x1-c.rakeF, c.yb+H, 0.90);
  add(c.x0+c.rakeR, c.yb+H, 0.90);
  add(c.x0+c.rakeR*0.42, c.yb+H*0.58, 0.965);
  add(c.x0, c.yb+0.015, 0.985);
  return S;
}

// One paint material with vertex colours and one wheel material are shared by every car
// in the city; the only per-car materials left are the lamps, which have per-car state.
let SHARED=null;
function shared(){
  if(!SHARED) SHARED={
    // Physical rather than Standard: specularIntensity scales the highlight lobe without
    // dulling the base colour, which is the only lever that keeps the paint reading blue.
    paint:new THREE.MeshPhysicalMaterial({vertexColors:true, roughness:0.34, metalness:0.26, specularIntensity:0.42}),
    trafficPaint:new THREE.MeshPhysicalMaterial({vertexColors:true, roughness:0.38, metalness:0.24, specularIntensity:0.38}),
    wheel:new THREE.MeshStandardMaterial({vertexColors:true, roughness:0.8, metalness:0.35}),
    // The blown white in every car frame was this material, not the paint: metalness 1.0 made
    // the windscreen a mirror of the sky, so the front pane blew out while the side glass,
    // seen at a different angle, stayed dark. Physical with a low specularIntensity keeps the
    // pane dark, keeps one highlight across all three windows, and stops the smear.
    glass:new THREE.MeshPhysicalMaterial({color:0x2f3a44, roughness:0.10, metalness:0.55, envMapIntensity:0.42, specularIntensity:0.26}),
    trim:new THREE.MeshStandardMaterial({vertexColors:true, roughness:0.62, metalness:0.12}),
  };
  return SHARED;
}
const GEO=new Map();
function cached(key, make){ let g=GEO.get(key); if(!g){ g=make(); GEO.set(key,g); } return g; }

// merge [{geo,color}] into one geometry carrying vertex colours
function mergeColored(parts){
  const gs=parts.map(p=>({g:p.geo.index?p.geo.toNonIndexed():p.geo.clone(), c:new THREE.Color(p.color)}));
  let total=0; for(const {g} of gs) total+=g.attributes.position.count;
  const pos=new Float32Array(total*3), nor=new Float32Array(total*3), col=new Float32Array(total*3);
  let o=0;
  for(const {g,c} of gs){
    const n=g.attributes.position.count;
    pos.set(g.attributes.position.array,o*3);
    if(g.attributes.normal) nor.set(g.attributes.normal.array,o*3);
    for(let i=0;i<n;i++){ col[(o+i)*3]=c.r; col[(o+i)*3+1]=c.g; col[(o+i)*3+2]=c.b; }
    o+=n; g.dispose();
  }
  const out=new THREE.BufferGeometry();
  out.setAttribute('position',new THREE.BufferAttribute(pos,3));
  out.setAttribute('normal',new THREE.BufferAttribute(nor,3));
  out.setAttribute('color',new THREE.BufferAttribute(col,3));
  out.computeBoundingSphere();
  return out;
}

function boxAt(w,h,d,x,y,z){ const b=new THREE.BoxGeometry(w,h,d); b.translate(x,y,z); return b; }

export function buildCarMesh(spec, type='sedan'){
  const S=shared();
  const g=new THREE.Group();
  const hw=spec.width/2, L=spec.len/2, ax=spec.len*0.3;
  const paint=spec.color;

  const lampY=spec.groundClear+0.34;
  const bodyGeo=cached(`body|${type}|${paint}`,()=>{
    const bg=loft(bodySections(spec),paint);
    const parts=[{geo:bg,color:paint}];
    // bumpers and grille are dark plastic and get their own mesh, below
    if(spec.cabin.mode!=='side'){
      // roof cap, seated on the top edge of the glass, plus four posts at its corners
      // the glass cross-section rounds its top corners by rt, so the flat roof is only
      // wt-rt wide. A cap wider than that hangs over the shoulder with sky under it.
      const c=spec.cabin, rt=Math.min(0.15,(c.roof-c.yb)*0.45, hw*0.90*0.45);
      const flat=hw*0.90-rt;
      parts.push({geo:boxAt((c.x1-c.rakeF)-(c.x0+c.rakeR)-0.04, 0.06, flat*2, ((c.x1-c.rakeF)+(c.x0+c.rakeR))/2, c.roof+0.012, 0), color:paint});
    }
    // door shut line and handle: one dark line is what stops a painted side reading as a slab
    {
      const seamX=-0.42, top=topAt(spec,seamX)[1]-0.06;
      for(const sz of [-1,1]){
        parts.push({geo:boxAt(0.016, top-(spec.groundClear+0.06), 0.012, seamX, (top+spec.groundClear+0.06)/2, sz*hw*0.999), color:0x2a1414});
        parts.push({geo:boxAt(0.14, 0.035, 0.03, seamX-0.22, top-0.13, sz*hw*0.999), color:0x1a1c1f});
      }
    }
    return mergeColored(parts);
  });
  const body=new THREE.Mesh(bodyGeo,S.paint); body.castShadow=true; body.receiveShadow=true; g.add(body);
  const trimGeo=cached(`trim|${type}`,()=>{
    const by=spec.groundClear+0.135, parts=[];
    // corner blocks with a gap, and a low centre lip: a bar that runs the full width reads as a mouth
    for(const sz of [-1,1]){
      parts.push({geo:boxAt(0.13,0.17,hw*0.34, L-0.05, by+0.02, sz*hw*0.62), color:0x1a1c1f});
      parts.push({geo:boxAt(0.13,0.17,hw*0.34,-L+0.05, by+0.02, sz*hw*0.62), color:0x1a1c1f});
    }
    parts.push({geo:boxAt(0.12,0.11,hw*0.86, L-0.05, by-0.02, 0), color:0x1a1c1f});
    parts.push({geo:boxAt(0.12,0.11,hw*0.86,-L+0.05, by-0.02, 0), color:0x1a1c1f});
    // grille: a recess with slats, so it is a grille and not a hole
    parts.push({geo:boxAt(0.09,0.15,hw*0.70, L-0.02, lampY, 0), color:0x0e1013});
    for(let i=-1;i<=1;i++) parts.push({geo:boxAt(0.10,0.016,hw*0.62, L-0.03, lampY+i*0.045, 0), color:0x5a6169});
    // ---- the back of the car. Seen from behind it was a painted panel with two small lamps on
    // it, which is what the owner picked out as "a red volume" and, on the van, as an orange
    // placeholder. A number plate, its characters, a shut line and (on the van) the two door
    // leaves are the cheap cues that say "car" at five metres.
    const plateY=lampY-0.085;
    for(const sx of [-1,1]){
      const px=sx*(L+0.016);   // proud of the rear cap: a part flush with it z-fights and vanishes
      parts.push({geo:boxAt(0.012,0.115,hw*0.44, px, plateY, 0), color:0xe6e2d2});
      for(let i=-1;i<=1;i++) parts.push({geo:boxAt(0.02,0.05,0.028, px+sx*0.008, plateY, i*hw*0.11), color:0x24262a});
      // shut line, kept under the deck line so it cannot float above the tail
      const deck=topAt(spec,-L)[1];
      parts.push({geo:boxAt(0.018,0.016,hw*1.52, px, Math.min(deck-0.05, lampY+0.20), 0), color:0x2a1414});
    }
    if(spec.cabin.mode==='side'){
      // A van's tail is two doors, and its back panel is RAKED: the top line runs from 0.92 at the
      // rear cap up to 2.06 a quarter of a metre forward, so anything placed at a constant x is
      // either buried in the panel or floating behind it. These parts sit on that slope.
      // the back panel leans back by only 9 cm over its whole height: the rake comes from the
      // first two stations of the top line, not from a guess at a 30 cm chord
      const T=spec.top, yb=T[0][1], xb=T[0][0], rake=(T[1][1]-yb)/(T[1][0]-xb);
      const surf=(y)=>xb+(y-yb)/rake;
      const on=(w,h,d,y,z,color)=>{ const gg=new THREE.BoxGeometry(w,h,d);
        gg.rotateZ(-Math.atan(1/rake)); gg.translate(surf(y)-0.022, y, z); return {geo:gg, color}; };
      parts.push(on(0.02,1.02,0.026,1.44,0,0x140f0f));                    // centre seam
      for(const sz of [-1,1]) parts.push(on(0.018,0.32,0.60,1.66,sz*hw*0.42,0x11161c));  // door glass
      parts.push(on(0.018,0.02,1.58,1.16,0,0x2a1414));                    // lower panel line
      for(const sz of [-1,1]) parts.push(on(0.02,0.05,0.16,1.28,sz*hw*0.22,0x1a1c1f));   // handles
    }
    return mergeColored(parts);
  });
  const trim=new THREE.Mesh(trimGeo,S.trim); trim.castShadow=true; g.add(trim);

  // glass: a raked volume on the belt line for cars, or proud side glass and a windscreen for a van
  if(spec.cabin.mode==='side'){
    const c=spec.cabin;
    const wgeo=cached(`sideglass|${type}`,()=>{
      const parts=[];
      const sw=new THREE.BoxGeometry(c.x1-c.x0, c.roof-c.yb, 0.03);
      for(const sz of [-1,1]){ const b=sw.clone(); b.translate((c.x0+c.x1)/2,(c.yb+c.roof)/2, sz*(hw+0.012)); parts.push({geo:b,color:0xffffff}); }
      // windscreen: a plate leaning back from the bonnet to the roof line
      const ws=new THREE.BoxGeometry(0.05, Math.hypot(c.rakeF, c.roof-c.yb)*0.98, hw*1.72);
      ws.rotateZ(Math.atan2(c.rakeF, c.roof-c.yb));
      ws.translate(c.x1-c.rakeF/2, (c.yb+c.roof)/2, 0);
      parts.push({geo:ws,color:0xffffff});
      return mergeColored(parts);
    });
    const glass=new THREE.Mesh(wgeo,S.glass); glass.renderOrder=2; g.add(glass);
  } else {
    const cabinGeo=cached(`cabin|${type}`,()=>loft(cabinSections(spec),0xffffff));
    const cabin=new THREE.Mesh(cabinGeo,S.glass); cabin.renderOrder=2; g.add(cabin);
  }

  // wheel wells: a dark box in each arch so daylight does not shine through the car
  const wellGeo=cached(`well|${type}`,()=>{
    const parts=[];
    const wh=spec.wheelR*1.6, wy=spec.groundClear+0.04+wh/2;
    for(const s of [-1,1]) parts.push({geo:boxAt(0.92, wh, hw*1.16, s*ax, wy, 0), color:0x0b0c0e});
    return mergeColored(parts);
  });
  g.add(new THREE.Mesh(wellGeo,S.trim));

  // lamps: two meshes per car instead of four, per-car materials so setLights stays per-car
  const lampF=new THREE.MeshStandardMaterial({color:0xfff4dc, emissive:0xfff0c8, emissiveIntensity:1.2, roughness:0.2});
  const lampR=new THREE.MeshStandardMaterial({color:0x8a1518, emissive:0x8a1012, emissiveIntensity:0.6, roughness:0.3});
  const fGeo=cached(`lampF|${type}`,()=>{
    const parts=[];
    for(const s of [-1,1]) parts.push({geo:boxAt(0.05,0.085,hw*0.15, L-0.045, lampY+0.01, s*hw*0.53), color:0xffffff});
    return mergeColored(parts);
  });
  const rGeo=cached(`lampR|${type}`,()=>{
    const parts=[];
    for(const s of [-1,1]) parts.push({geo:boxAt(0.05,0.09,hw*0.17, -L+0.045, lampY+0.05, s*hw*0.50), color:0xffffff});
    return mergeColored(parts);
  });
  const fl=new THREE.Mesh(fGeo,lampF); g.add(fl);
  const rl=new THREE.Mesh(rGeo,lampR); g.add(rl);

  // wheels: tyre and rim merged into one geometry per type, one mesh per wheel
  const wheelGeo=cached(`wheel|${type}`,()=>{
    const tyre=new THREE.CylinderGeometry(spec.wheelR,spec.wheelR,0.245,18); tyre.rotateX(Math.PI/2);
    const rim=new THREE.CylinderGeometry(spec.wheelR*0.56,spec.wheelR*0.56,0.262,14); rim.rotateX(Math.PI/2);
    const hub=new THREE.CylinderGeometry(spec.wheelR*0.15,spec.wheelR*0.15,0.268,8); hub.rotateX(Math.PI/2);
    return mergeColored([{geo:tyre,color:0x0e0f11},{geo:rim,color:0x757c83},{geo:hub,color:0x2b2f33}]);
  });
  const wheels=[];
  const wx=ax, wz=hw-0.125;
  for(const sx of [-1,1]) for(const sz of [-1,1]){
    const holder=new THREE.Group();
    holder.position.set(sx*wx, spec.wheelR, sz*wz);
    const w=new THREE.Mesh(wheelGeo,S.wheel); w.castShadow=true; holder.add(w);
    g.add(holder); wheels.push(holder);
  }
  // The body is lofted along local X, but sync() rotates the mesh by the car's yaw, whose
  // forward is (sin yaw, cos yaw) - i.e. local +Z. So every car in the city has been drawn
  // broadside to the direction it drives: a flank where the back should be, which is why a van
  // read as a blank panel and the hero car as a red volume. One quarter turn on an inner group
  // lines the body up with the heading, and the outer group keeps taking the physics rotation.
  const inner=new THREE.Group();
  inner.rotation.y=-Math.PI/2;
  for(const child of [...g.children]) inner.add(child);
  g.add(inner);
  return {group:g, wheels, paint:S.paint, lampF, lampR, glass:S.glass};
}

export const CAR_SPECS={
  // top: [x, top-line height, width factor] from tail to nose
  sedan:{len:4.60,width:1.82,height:1.42,groundClear:0.26,wheelR:0.33,
    top:[[-2.30,0.80,0.72],[-2.19,0.90,0.90],[-2.02,0.93,0.98],[-0.60,0.96,1.0],[0.90,0.96,1.0],[1.62,0.90,1.0],[1.99,0.88,0.99],[2.20,0.82,0.90],[2.30,0.70,0.72]],
    cabin:{mode:'top',x0:-1.75,x1:0.55,yb:0.95,roof:1.42,rakeF:0.80,rakeR:0.60}},
  hatch:{len:3.95,width:1.74,height:1.50,groundClear:0.24,wheelR:0.31,
    top:[[-1.98,0.92,0.74],[-1.90,1.00,0.92],[-1.72,1.02,0.99],[-0.40,1.02,1.0],[0.72,1.02,1.0],[1.40,0.96,1.0],[1.76,0.92,0.98],[1.90,0.84,0.88],[1.98,0.72,0.72]],
    cabin:{mode:'top',x0:-1.78,x1:0.38,yb:1.00,roof:1.50,rakeF:0.70,rakeR:0.26}},
  taxi:{len:4.70,width:1.84,height:1.50,groundClear:0.26,wheelR:0.33,
    top:[[-2.35,0.82,0.72],[-2.24,0.92,0.90],[-2.06,0.95,0.98],[-0.60,0.98,1.0],[0.94,0.98,1.0],[1.66,0.92,1.0],[2.04,0.90,0.99],[2.26,0.84,0.90],[2.35,0.72,0.72]],
    cabin:{mode:'top',x0:-1.80,x1:0.58,yb:0.97,roof:1.50,rakeF:0.78,rakeR:0.58}},
  van:{len:5.50,width:1.98,height:2.06,groundClear:0.28,wheelR:0.36,
    top:[[-2.75,0.92,0.76],[-2.66,2.00,0.94],[-2.48,2.06,1.0],[1.16,2.06,1.0],[1.62,1.90,1.0],[2.10,1.42,0.99],[2.50,1.16,0.94],[2.75,1.00,0.78]],
    cabin:{mode:'side',x0:0.62,x1:1.24,yb:1.24,roof:1.94,rakeF:0.46}},
  sports:{len:4.45,width:1.94,height:1.16,groundClear:0.20,wheelR:0.34,
    top:[[-2.22,0.62,0.70],[-2.10,0.74,0.90],[-1.92,0.78,0.98],[-0.70,0.82,1.0],[0.70,0.82,1.0],[1.50,0.76,1.0],[1.94,0.72,0.99],[2.14,0.64,0.90],[2.22,0.50,0.70]],
    cabin:{mode:'top',x0:-1.55,x1:0.34,yb:0.81,roof:1.16,rakeF:0.98,rakeR:0.72}},
};

export class Car{
  constructor(scene, city, type='sedan', color){
    this.city=city; this.type=type;
    const spec={...CAR_SPECS[type]||CAR_SPECS.sedan};
    spec.color = color ?? BODY_COLORS[Math.floor(Math.random()*BODY_COLORS.length)];
    this.spec=spec;
    const built=buildCarMesh(spec, type);
    this.mesh=built.group; this.wheels=built.wheels; this.paint=built.paint;
    this.lampF=built.lampF; this.lampR=built.lampR;
    scene.add(this.mesh);
    this.pos=new THREE.Vector3(); this.vel=new THREE.Vector3();
    this.yaw=0; this.wheelAngle=0; this.steer=0;
    this.radius=1.1;
    this.spec.maxSpeed = type==='sports'? 46 : type==='van'? 26 : type==='hatch'? 30 : 34;
    // numbers a car has, not numbers a trolley has: 0-100 in about four seconds, brakes that
    // stop in about forty metres from a hundred, and a lateral limit that makes the car push
    // wide at speed instead of pivoting on the spot
    this.spec.accel = type==='sports'? 16 : type==='van'? 7.4 : type==='hatch'? 13.5 : 11.2;
    this.spec.brake = type==='sports'? 14 : 11.5;
    this.spec.grip = 7.4;
    this.spec.aLat = type==='sports'? 23 : type==='van'? 16 : type==='hatch'? 22 : 20;
    this.spec.wheelbase = spec.len*0.6;
    this.spec.steerMax = 0.58;
    this.occupied=false;
    this.pitch=0; this.roll=0;
    this.sync();
  }
  setPose(x,z,yaw){ this.pos.set(x,0,z); this.yaw=yaw; this.vel.set(0,0,0); this.sync(); }
  sync(){
    this.mesh.position.set(this.pos.x, 0, this.pos.z);
    this.mesh.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
  }
  forward(){ return new THREE.Vector3(Math.sin(this.yaw),0,Math.cos(this.yaw)); }
  right(){ return new THREE.Vector3(Math.cos(this.yaw),0,-Math.sin(this.yaw)); }
  speed(){ return this.vel.length(); }
  update(dt, ctrl){
    const fwd=this.forward(), right=this.right();
    let vLong=this.vel.dot(fwd), vLat=this.vel.dot(right);
    const throttle=ctrl?ctrl.throttle:0, brake=ctrl?ctrl.brake:0, steer=ctrl?ctrl.steer:0;
    const hand=ctrl?ctrl.handbrake:false;
    const sp=this.spec;
    if(throttle>0){
      const t = 1-Math.min(1, Math.abs(vLong)/sp.maxSpeed);
      vLong += sp.accel*throttle*dt*(0.35+0.65*t);
    }
    if(brake>0){
      if(vLong>0.4) vLong -= sp.brake*dt;
      else vLong = Math.max(vLong - sp.accel*0.45*dt, -sp.maxSpeed*0.32);
    }
    // resistance
    const onWalk = this.city && this.city.groundY(this.pos.x,this.pos.z)>0.05;
    vLong -= (vLong*(onWalk?1.5:0.12) + Math.sign(vLong)*(onWalk?3.5:0.6))*dt;
    // steering
    const speedFactor=1/(1+Math.abs(vLong)*0.045);
    const target=steer*sp.steerMax*speedFactor;
    this.wheelAngle += (target-this.wheelAngle)*Math.min(1,dt*9);
    // A bicycle model alone lets a fast car pivot like a shopping trolley. Cap the yaw rate
    // by what the tyres could actually hold (lateral acceleration), so grip runs out at speed.
    let yawRate=(vLong/sp.wheelbase)*Math.tan(this.wheelAngle);
    const aLatMax = hand ? sp.aLat*1.35 : sp.aLat;
    const yawCap = aLatMax/Math.max(2.2, Math.abs(vLong));
    yawRate = THREE.MathUtils.clamp(yawRate, -yawCap, yawCap);
    this.yaw += yawRate*dt;
    // lateral grip (handbrake breaks it loose)
    const grip = hand? 1.1 : sp.grip*(1-Math.min(0.5,Math.abs(vLong)/sp.maxSpeed*0.35));
    // Turning the wheel rotates the car, not its momentum: the difference shows up as
    // sideways velocity, which is what a slide is. Grip then pulls it back in line - less of
    // it with the handbrake down, which is why the rear steps out on corner entry.
    vLat += vLong*yawRate*dt*(hand?0.92:0.34);
    vLat *= Math.exp(-grip*dt);
    if(hand) vLong -= Math.sign(vLong)*Math.min(Math.abs(vLong), 1.6*dt);
    // rebuild velocity in the new frame
    const f2=this.forward(), r2=this.right();
    this.vel.copy(f2).multiplyScalar(vLong).addScaledVector(r2,vLat);
    // integrate
    this.pos.addScaledVector(this.vel, dt);
    // collision (two probes: front and rear axle)
    let hit=false;
    for(const off of [1, -1]){
      const px=this.pos.x+f2.x*off*sp.len*0.32, pz=this.pos.z+f2.z*off*sp.len*0.32;
      const res=this.city.resolveCircle(px,pz,sp.width*0.52);
      if(res.hit){
        this.pos.x += res.x-px; this.pos.z += res.z-pz; hit=true;
      }
    }
    if(hit){
      const sp0=this.vel.length();
      this.vel.multiplyScalar(0.28);
      this.damage=(this.damage||0)+sp0*0.5;
    }
    const lim=515;
    if(Math.abs(this.pos.x)>lim||Math.abs(this.pos.z)>lim){ this.pos.x=THREE.MathUtils.clamp(this.pos.x,-lim,lim); this.pos.z=THREE.MathUtils.clamp(this.pos.z,-lim,lim); this.vel.multiplyScalar(0.2); }
    // visuals: suspension lean
    const targetPitch = THREE.MathUtils.clamp((throttle? -0.03:0) + (brake? 0.05:0) - yawRate*0.02, -0.08, 0.08);
    const targetRoll = THREE.MathUtils.clamp(vLat*0.012, -0.09, 0.09);
    this.pitch += (targetPitch-this.pitch)*Math.min(1,dt*6);
    this.roll += (targetRoll-this.roll)*Math.min(1,dt*6);
    this.sync();
    // wheels
    const spin=vLong*dt/sp.wheelR;
    for(const w of this.wheels) w.children.forEach(c=>{ c.rotation.z += spin; });
    for(const w of this.wheels){
      const front = w.position.x>0;
      w.rotation.y = front? this.wheelAngle : 0;
    }
    this.slip = Math.abs(vLat);
    this.braking = brake>0 && vLong>0.5;
    this.reverse = vLong<-0.5;
  }
  setLights(on){ this.lampF.emissiveIntensity = on? 2.4:0.7; this.lampR.emissiveIntensity = on? 1.4:0.4; }
}
