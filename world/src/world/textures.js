import * as THREE from 'three';
import { RNG } from '../core/rng.js';

export const PITCH = 76;   // one city cell: road + 2 walks + lot

function cv(size){ const c=document.createElement('canvas'); c.width=c.height=size; return c; }

// One repeating city cell of asphalt: lane lines, crossings, patches, manholes.
export function makeRoadTexture(){
  const S=2048, c=cv(S), g=c.getContext('2d');
  const rng=new RNG(7717);
  const px=(m)=>m/PITCH*S;
  // #33363a is 3.3 percent linear reflectance; real asphalt sits around 10-15. The road read
  // near-black in every frame and the fill was already reasonable, so the albedo was the term
  // doing the damage, not the light.
  g.fillStyle='#4b4f54'; g.fillRect(0,0,S,S);
  // Road strips at the cell edges (the road is centred on the grid line). These are painted
  // FIRST: they used to be filled after the grain, so every asphalt surface in the city was a
  // flat fill and the grain only ever landed on the blocks that the pavements cover.
  const rw=px(7);
  g.fillStyle='#4f5358';
  g.fillRect(0,0,rw,S); g.fillRect(S-rw,0,rw,S);
  g.fillRect(0,0,S,rw); g.fillRect(0,S-rw,S,rw);
  // large scale tonal blotches
  // Large-scale tonal variation. At the old near-black albedo these could not be seen; at 10
  // percent reflectance a flat fill reads as painted concrete, so they carry real weight now.
  for(let i=0;i<150;i++){
    const x=rng.f()*S,y=rng.f()*S,r=rng.range(40,260);
    const gr=g.createRadialGradient(x,y,0,x,y,r);
    const v=rng.f()<0.5?255:0;
    gr.addColorStop(0,`rgba(${v},${v},${v},${0.045+rng.f()*0.05})`); gr.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=gr; g.beginPath(); g.arc(x,y,r,0,7); g.fill();
  }
  // wheel tracks: every lane carries two darker polished bands where the tyres run
  {
    const lane=px(3.5);
    for(const cx of [lane, S-lane]){
      for(const off of [-px(0.85), px(0.85)]){
        const gr=g.createLinearGradient(cx+off-px(0.55),0,cx+off+px(0.55),0);
        gr.addColorStop(0,'rgba(24,26,30,0)');
        gr.addColorStop(0.5,'rgba(24,26,30,0.13)');
        gr.addColorStop(1,'rgba(24,26,30,0)');
        g.fillStyle=gr;
        g.fillRect(cx+off-px(0.55),0,px(1.1),S);
        g.fillRect(0,cx+off-px(0.55),S,px(1.1));
      }
    }
  }
  // asphalt grain
  // Grain has to survive the tone map. At 0.02-0.07 alpha over a #33363a base it was invisible;
  // these are two stops wider and include stones darker than the surface as well as lighter.
  // Most of the grain is darker than the surface: asphalt reads as a dark rough field with a few
  // lighter stones in it. The first pass had the balance the other way round and the road looked
  // like a starfield.
  for(let i=0;i<140000;i++){
    const x=rng.f()*S,y=rng.f()*S;
    const light=rng.f()<0.20;
    const a=(light?0.04:0.07)+rng.f()*(light?0.05:0.09);
    const v=light? (140+rng.f()*40|0) : (50+rng.f()*38|0);
    g.fillStyle=`rgba(${v},${v},${v+3},${a})`;
    const w=1+rng.f()*2.2;
    g.fillRect(x,y,w,w*(0.7+rng.f()*0.6));
  }
  // a scatter of larger aggregate, so the surface has something at 2-6 cm as well
  for(let i=0;i<5000;i++){
    const v=58+rng.f()*70|0;
    g.fillStyle=`rgba(${v},${v},${v+2},${0.07+rng.f()*0.09})`;
    g.fillRect(rng.f()*S,rng.f()*S,2+rng.f()*3,2+rng.f()*2.5);
  }
  // lane dashes: 3.5m from centre
  const dash=(x,y,w,h,rot)=>{ g.save(); g.translate(x,y); g.rotate(rot); g.fillStyle='rgba(226,224,214,0.72)'; g.fillRect(0,0,w,h); g.restore(); };
  const lane=px(3.5), dashLen=px(3), gap=px(5);
  for(let d=0; d<S; d+=dashLen+gap){
    if(d < px(11) || d > S-px(11)) continue; // keep intersections clean
    dash(lane,d,px(0.16),dashLen,0);
    dash(S-lane,d,px(0.16),dashLen,0);
    dash(d,lane,dashLen,px(0.16),0);
    dash(d,S-lane,dashLen,px(0.16),0);
  }
  // double yellow centre line
  g.fillStyle='rgba(214,176,72,0.85)';
  g.fillRect(px(0.35),px(11),px(0.14),S-px(22));
  g.fillRect(px(0.95),px(11),px(0.14),S-px(22));
  g.fillRect(S-px(1.09),px(11),px(0.14),S-px(22));
  g.fillRect(S-px(0.49),px(11),px(0.14),S-px(22));
  g.fillRect(px(11),px(0.35),S-px(22),px(0.14));
  g.fillRect(px(11),px(0.95),S-px(22),px(0.14));
  g.fillRect(px(11),S-px(1.09),S-px(22),px(0.14));
  g.fillRect(px(11),S-px(0.49),S-px(22),px(0.14));
  // stop bars + zebra crossings near each corner of the cell
  const zebra=(x0,y0,x1,y1,alongX)=>{
    g.save(); g.beginPath(); g.rect(x0,y0,x1-x0,y1-y0); g.clip();
    g.fillStyle='rgba(232,230,220,0.62)';
    const n=7;
    if(alongX){ const w=(x1-x0)/n; for(let i=0;i<n;i+=2) g.fillRect(x0+i*w,y0,w*0.86,y1-y0); }
    else { const h=(y1-y0)/n; for(let i=0;i<n;i+=2) g.fillRect(x0,y0+i*h,x1-x0,h*0.86); }
    g.restore();
  };
  // corner (0,0)
  zebra(px(0.6),px(7.6),px(13.4),px(11.2),false);
  zebra(px(7.6),px(0.6),px(11.2),px(13.4),true);
  // corner (S,S)
  zebra(px(0.6),S-px(11.2),px(13.4),S-px(7.6),false);
  zebra(S-px(11.2),px(0.6),S-px(7.6),px(13.4),true);
  // manholes, patches, cracks
  for(let i=0;i<10;i++){
    const x=rng.f()*S,y=rng.f()*S,r=px(0.35+rng.f()*0.2);
    g.fillStyle='rgba(20,20,22,0.75)'; g.beginPath(); g.arc(x,y,r,0,7); g.fill();
    g.strokeStyle='rgba(120,120,120,0.25)'; g.lineWidth=2; g.beginPath(); g.arc(x,y,r,0,7); g.stroke();
  }
  for(let i=0;i<14;i++){
    g.fillStyle=`rgba(40,42,46,${0.25+rng.f()*0.3})`;
    const x=rng.f()*S,y=rng.f()*S; g.fillRect(x,y,px(2+rng.f()*4),px(1.5+rng.f()*3));
  }
  // Seams, not scribbles. The old pass drew thirty random black polylines 1-2.5 px wide;
  // on a 2048 px atlas that is a 4-9 cm black line, and the atlas tiles once per block, so
  // the same jagged mark repeated 196 times across the city. Real seams are straight, faint
  // and follow the paving, so these are.
  g.strokeStyle='rgba(22,22,24,0.16)';
  for(let i=0;i<6;i++){
    g.lineWidth=1; g.beginPath();
    if(rng.f()<0.5){ const y=px(4+rng.f()*20); g.moveTo(0,y); g.lineTo(S,y+rng.range(-px(0.4),px(0.4))); }
    else { const x=px(4+rng.f()*20); g.moveTo(x,0); g.lineTo(x+rng.range(-px(0.4),px(0.4)),S); }
    g.stroke();
  }
  const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8; t.colorSpace=THREE.SRGBColorSpace;
  return t;
}

export function makeWalkTexture(){
  const S=1024, c=cv(S), g=c.getContext('2d');
  const rng=new RNG(3312);
  g.fillStyle='#7c7a73'; g.fillRect(0,0,S,S);
  for(let i=0;i<40000;i++){
    const v=90+rng.f()*90|0;
    g.fillStyle=`rgba(${v},${v-2},${v-6},${0.05+rng.f()*0.08})`;
    g.fillRect(rng.f()*S,rng.f()*S,2,2);
  }
  // slab joints: 1.2m grid over a 4.8m tile
  const n=4, s=S/n;
  g.strokeStyle='rgba(60,58,54,0.55)'; g.lineWidth=3;
  for(let i=0;i<=n;i++){ g.beginPath(); g.moveTo(i*s,0); g.lineTo(i*s,S); g.stroke(); g.beginPath(); g.moveTo(0,i*s); g.lineTo(S,i*s); g.stroke(); }
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const v=rng.range(-10,10);
    g.fillStyle=`rgba(${150+v|0},${148+v|0},${140+v|0},0.10)`;
    g.fillRect(i*s+2,j*s+2,s-4,s-4);
  }
  const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8; t.colorSpace=THREE.SRGBColorSpace;
  return t;
}

export function makeGrassTexture(){
  const S=512, c=cv(S), g=c.getContext('2d');
  const rng=new RNG(991);
  g.fillStyle='#4e5540'; g.fillRect(0,0,S,S);
  for(let i=0;i<60000;i++){
    const x=rng.f()*S,y=rng.f()*S;
    const g1=60+rng.f()*70|0;
    g.fillStyle=`rgba(${g1*0.72|0},${g1*0.94|0},${g1*0.62|0},${0.12+rng.f()*0.3})`;
    g.fillRect(x,y,1.4,2.4);
  }
  const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=4; t.colorSpace=THREE.SRGBColorSpace;
  return t;
}

export function makeGlowTexture(){
  const S=256, c=cv(S), g=c.getContext('2d');
  const gr=g.createRadialGradient(S/2,S/2,0,S/2,S/2,S/2);
  gr.addColorStop(0,'rgba(255,238,205,0.85)');
  gr.addColorStop(0.35,'rgba(255,220,160,0.35)');
  gr.addColorStop(1,'rgba(255,200,120,0)');
  g.fillStyle=gr; g.fillRect(0,0,S,S);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t;
}

// A painted shop name. Transparent ground: the board is geometry, this is only the paint on it, so
// one texture per name can sit on any colour of fascia. Sizes itself to the board so a long name is
// not clipped and a short one is not lost. `sub` draws a second, smaller line under the first - the
// Devanagari under the English that a real high street carries on some boards and not others.
export function makeSignNameTexture(name, ink='#f4ecda', sub=null){
  const W=1024, H=160, c=document.createElement('canvas'); c.width=W; c.height=H;
  const g=c.getContext('2d');
  const lat=(s)=>`600 ${s}px "DejaVu Sans", "Liberation Sans", Arial, sans-serif`;
  const dev=(s)=>`600 ${s}px "Noto Sans Devanagari", "DejaVu Sans", sans-serif`;
  g.textAlign='center'; g.textBaseline='middle';
  const fit=(text,fontFn,size,maxW)=>{ let z=size; g.font=fontFn(z); while(g.measureText(text).width>maxW && z>26){ z-=2; g.font=fontFn(z); } return z; };
  const paint=(text,x,y)=>{ g.fillStyle='rgba(18,12,6,0.45)'; g.fillText(text,x+2,y+3);
                            g.fillStyle=ink; g.fillText(text,x,y); };
  if(!sub){
    fit(name,lat,96,W*0.84); paint(name,W/2,H/2);
  } else {
    const z1=fit(name,lat,74,W*0.86);
    g.font=lat(z1); paint(name,W/2,H*0.40);
    const z2=fit(sub,dev,Math.round(z1*0.74),W*0.80);
    g.font=dev(z2); paint(sub,W/2,H*0.79);
  }
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace;
  t.minFilter=THREE.LinearMipmapLinearFilter; t.magFilter=THREE.LinearFilter;
  t.generateMipmaps=true; t.anisotropy=4;
  return t;
}

// Shop glass: the pane picks up the sky along its top edge and goes almost black at the bottom,
// so an unlit window is a graded dark surface instead of one flat slab of colour.
export function makeShopGlassTexture(){
  const S=128, c=cv(S), g=c.getContext('2d');
  const gr=g.createLinearGradient(0,0,0,S);
  gr.addColorStop(0.00,'#ffffff');
  gr.addColorStop(0.18,'#8e979f');
  gr.addColorStop(0.42,'#4a5157');
  gr.addColorStop(0.70,'#23282c');
  gr.addColorStop(1.00,'#101315');
  g.fillStyle=gr; g.fillRect(0,0,S,S);
  // a soft diagonal reflection band across the upper pane
  const dg=g.createLinearGradient(0,S*0.02,S*0.55,S*0.55);
  dg.addColorStop(0,'rgba(255,255,255,0)');
  dg.addColorStop(0.45,'rgba(255,255,255,0.16)');
  dg.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=dg; g.fillRect(0,0,S,S*0.6);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
  t.minFilter=THREE.LinearMipmapLinearFilter; t.generateMipmaps=true;
  return t;
}

// One shop interior seen through a window at dusk: a warm ceiling wash that falls off towards
// the floor, a bright strip where the strip lights are, and the side walls falling into shade so
// the panel has depth instead of reading as a flat painted board.
export function makeShopInteriorTexture(){
  const S=256, c=cv(S), g=c.getContext('2d');
  const base=g.createLinearGradient(0,0,0,S);
  base.addColorStop(0.00,'#5a4028');
  base.addColorStop(0.10,'#c99a63');
  base.addColorStop(0.34,'#b3854f');
  base.addColorStop(0.72,'#7d5a34');
  base.addColorStop(0.92,'#3a2a1a');
  base.addColorStop(1.00,'#1d150e');
  g.fillStyle=base; g.fillRect(0,0,S,S);
  // the strip lights themselves
  for(let i=0;i<3;i++){
    const y=S*(0.055+i*0.075), h=S*0.022;
    const lg=g.createLinearGradient(0,y-h,0,y+h);
    lg.addColorStop(0,'rgba(255,235,196,0)');
    lg.addColorStop(0.5,'rgba(255,242,214,0.95)');
    lg.addColorStop(1,'rgba(255,235,196,0)');
    g.fillStyle=lg; g.fillRect(S*0.08,y-h,S*0.84,h*2);
  }
  // side walls and a corner of shade
  const sideL=g.createLinearGradient(0,0,S*0.22,0);
  sideL.addColorStop(0,'rgba(28,18,10,0.80)'); sideL.addColorStop(1,'rgba(28,18,10,0)');
  g.fillStyle=sideL; g.fillRect(0,0,S*0.22,S);
  const sideR=g.createLinearGradient(S,0,S*0.78,0);
  sideR.addColorStop(0,'rgba(28,18,10,0.80)'); sideR.addColorStop(1,'rgba(28,18,10,0)');
  g.fillStyle=sideR; g.fillRect(S*0.78,0,S*0.22,S);
  // back wall mottling so it is not a clean gradient
  const rng=new RNG(3301);
  for(let i=0;i<260;i++){
    const x=rng.f()*S, y=rng.f()*S, r=rng.range(4,26);
    g.fillStyle=`rgba(${rng.f()<0.5?255:60},${rng.f()<0.5?226:42},${180},${0.02+rng.f()*0.04})`;
    g.beginPath(); g.arc(x,y,r,0,7); g.fill();
  }
  // floor band
  g.fillStyle='rgba(20,13,8,0.55)'; g.fillRect(0,S*0.93,S,S*0.07);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
  t.minFilter=THREE.LinearMipmapLinearFilter; t.magFilter=THREE.LinearFilter;
  t.generateMipmaps=true; t.needsUpdate=true;
  return t;
}

// Window cell atlas: albedo (wall white, glass dark) + emissive (lit windows).
// Mipmapped, so facades stop aliasing when the cells get smaller than a pixel.
export function makeFacadeTextures(){
  const N=6, CELL=256, S=N*CELL;
  const a=document.createElement('canvas'); a.width=a.height=S;
  const e=document.createElement('canvas'); e.width=e.height=S;
  const ga=a.getContext('2d'), ge=e.getContext('2d');
  const rng=new RNG(881);
  ga.fillStyle='#ffffff'; ga.fillRect(0,0,S,S);
  ge.fillStyle='#000000'; ge.fillRect(0,0,S,S);
  const lit=[0xffd9a0,0xfff0d8,0xcfe0ff,0xffe3b0];
  for(let j=0;j<N;j++) for(let i=0;i<N;i++){
    const x=i*CELL, y=j*CELL;
    for(let k=0;k<900;k++){
      const v=232+rng.f()*23|0;
      ga.fillStyle=`rgba(${v},${v},${v},0.5)`;
      ga.fillRect(x+rng.f()*CELL, y+rng.f()*CELL, 2, 2);
    }
    const mx=CELL*0.19, my=CELL*0.22;
    const wx=x+mx, wy=y+my, ww=CELL-mx*2, wh=CELL-my*2;
    // A window is mostly what it reflects. One dark value for every window in the city is what
    // kept the facades flat even after the pitch was fixed, so each cell draws its glass from a
    // small palette: dark, mid, a sky value, and a few with a blind or a reflection band.
    const glass=['#2b3038','#39434f','#4e5d6c','#66788a','#232931'];
    ga.fillStyle=glass[Math.floor(rng.f()*glass.length)];
    ga.fillRect(wx,wy,ww,wh);
    if(rng.f()<0.34){
      const grd=ga.createLinearGradient(0,wy,0,wy+wh*0.55);
      grd.addColorStop(0,'rgba(168,188,206,0.5)'); grd.addColorStop(1,'rgba(168,188,206,0)');
      ga.fillStyle=grd; ga.fillRect(wx,wy,ww,wh*0.55);
    }
    if(rng.f()<0.26){
      const bh=wh*(0.30+rng.f()*0.35);
      ga.fillStyle='rgba(206,201,188,0.82)'; ga.fillRect(wx,wy,ww,bh);
      ga.fillStyle='rgba(0,0,0,0.13)';
      for(let b=0;b<Math.floor(bh/6);b++) ga.fillRect(wx,wy+b*6,ww,2);
    }
    // Reveal. A window is a hole in a wall, so its head and one jamb are in shadow and its sill
    // catches light. Without this the glass sits flush with the wall and a facade at 80 m averages
    // into one flat sheet - which is most of why the skyline read as boxes.
    const rv=Math.max(6, Math.round(ww*0.085));
    ga.fillStyle='rgba(0,0,0,0.46)'; ga.fillRect(wx,wy,ww,rv);            // head
    ga.fillStyle='rgba(0,0,0,0.34)'; ga.fillRect(wx,wy,rv,wh);            // jamb
    ga.fillStyle='rgba(255,255,255,0.20)'; ga.fillRect(wx,wy+wh-rv*0.5,ww,rv*0.5);  // lit sill lip
    ga.strokeStyle=`rgba(255,255,255,${(0.30+rng.f()*0.42).toFixed(2)})`; ga.lineWidth=3; ga.strokeRect(wx,wy,ww,wh);
    ga.fillStyle='rgba(0,0,0,0.42)'; ga.fillRect(wx,wy+wh-8,ww,8);
    ga.fillStyle='rgba(255,255,255,0.25)'; ga.fillRect(wx+ww/2-1.5,wy,3,wh);
    const isLit=rng.f()<0.55;
    if(isLit){
      const c=lit[Math.floor(rng.f()*lit.length)];
      ge.fillStyle=c; ge.fillRect(wx,wy,ww,wh);
      ge.fillStyle='rgba(0,0,0,0.45)'; ge.fillRect(wx+ww/2-1.5,wy,3,wh);
      ge.fillStyle='rgba(0,0,0,0.3)'; ge.fillRect(wx,wy+wh*0.62,ww,wh*0.38);
      ga.fillStyle='rgba(255,255,255,0.12)'; ga.fillRect(wx,wy,ww,wh);
    }
    ga.fillStyle='rgba(0,0,0,0.18)'; ga.fillRect(x+mx-6,y+CELL-my,CELL-mx*2+12,8);
  }
  const mk=(c)=>{
    const t=new THREE.CanvasTexture(c);
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.colorSpace=THREE.SRGBColorSpace;
    t.anisotropy=8;
    t.generateMipmaps=true;
    t.minFilter=THREE.LinearMipmapLinearFilter;
    return t;
  };
  return {map:mk(a), emissiveMap:mk(e), cells:N};
}
