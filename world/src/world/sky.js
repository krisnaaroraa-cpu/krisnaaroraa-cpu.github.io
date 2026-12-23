import * as THREE from 'three';

// Sun / sky / fog rig that drives the whole look of the city across a day.
const K = [
  // hour, sunColor, sunIntensity, skyTop, skyBottom, fog, ambient, hemiGround
  [ 0.0, 0x2a3550, 0.06, 0x05070f, 0x0b1020, 0x0a0d16, 0.16, 0x0d1018],
  [ 4.6, 0x2a3550, 0.06, 0x06080f, 0x101526, 0x0b0f1a, 0.12, 0x080a10],
  [ 6.0, 0xff8a4a, 0.55, 0x2a3355, 0xd98a63, 0x8a7a70, 0.35, 0x2a2620],
  [ 7.5, 0xffc48a, 2.00, 0x3f6fa8, 0xcfd6d0, 0xb8c0bd, 0.55, 0x4a463c],
  [12.0, 0xfff3e0, 2.30, 0x2e6fb8, 0xbcd4e6, 0xc8d6de, 0.72, 0x555048],
  [16.5, 0xffdca8, 2.80, 0x3a6fa8, 0xdcc9b4, 0xd2c2b0, 0.50, 0x554a3c],
  [18.6, 0xffab63, 3.10, 0x3a5c8c, 0xf2a878, 0xd9a486, 0.30, 0x4a3428],
  [20.0, 0xff6a3a, 0.50, 0x18223a, 0x6a3c46, 0x4a3440, 0.24, 0x1a1518],
  [21.4, 0x2a3550, 0.05, 0x060912, 0x101728, 0x0b0f18, 0.16, 0x0d1018],
  [24.0, 0x2a3550, 0.06, 0x05070f, 0x0b1020, 0x0a0d16, 0.10, 0x07090f],
];

function lerpK(h){
  let a=K[0], b=K[K.length-1];
  for(let i=0;i<K.length-1;i++){ if(h>=K[i][0] && h<=K[i+1][0]){ a=K[i]; b=K[i+1]; break; } }
  const t=(h-a[0])/Math.max(1e-6,(b[0]-a[0]));
  const c=(x,y)=>new THREE.Color(x).lerp(new THREE.Color(y), t);
  return {
    sun: c(a[1],b[1]), sunI: a[2]+(b[2]-a[2])*t,
    top: c(a[3],b[3]), bot: c(a[4],b[4]),
    fog: c(a[5],b[5]), amb: a[6]+(b[6]-a[6])*t,
    ground: c(a[7],b[7]),
  };
}

export class Sky{
  constructor(scene, renderer){
    this.scene=scene; this.renderer=renderer; this.hour=17.2;
    this.uniforms={
      uTop:{value:new THREE.Color(0x2e6fb8)}, uBot:{value:new THREE.Color(0xbcd4e6)},
      uSunDir:{value:new THREE.Vector3(0.3,0.5,0.2)}, uSunCol:{value:new THREE.Color(0xfff3e0)},
      uNight:{value:0}, uTime:{value:0}, uHaze:{value:1.0},
    };
    const geo=new THREE.SphereGeometry(3000, 44, 26);
    const mat=new THREE.ShaderMaterial({
      side:THREE.BackSide, depthWrite:false, fog:false,
      uniforms:this.uniforms,
      vertexShader:`varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader:`
        precision highp float;
        varying vec3 vDir;
        uniform vec3 uTop,uBot,uSunCol,uSunDir; uniform float uNight,uTime,uHaze;
        float hash(vec2 p){ p=fract(p*vec2(443.897,441.423)); p+=dot(p,p+19.19); return fract(p.x*p.y); }
        float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
          float a=hash(i),b=hash(i+vec2(1.,0.)),c=hash(i+vec2(0.,1.)),d=hash(i+vec2(1.,1.));
          return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
        float fbm(vec2 p){ float v=0.,a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
        vec3 aces(vec3 x){ const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.0,1.0); }
        void main(){
          vec3 d=normalize(vDir);
          float h=clamp(d.y,0.0,1.0);
          // A sky reads as a sky when the colour climbs fast off the horizon: with a slow exponent
          // the whole lower 20 degrees is one pale band, which is what an eye-level street shot
          // sees of the sky, so the gradient was invisible exactly where it was needed.
          vec3 col=mix(uBot,uTop,pow(h,0.38));
          // horizon haze band, warmer than the sky above it and pushed toward the sun's side
          float sunSide=pow(max(dot(normalize(vec3(d.x,0.0,d.z)),normalize(vec3(uSunDir.x,0.0,uSunDir.z))),0.0),2.0);
          col=mix(col, uBot*1.05, pow(1.0-h,6.0)*0.55*uHaze);
          col=mix(col, uSunCol*0.92, pow(1.0-h,4.0)*0.30*sunSide*uHaze);
          float sd=max(dot(d,normalize(uSunDir)),0.0);
          // Disc, then halo, then the wide glow. 220 was a soft blob half a sky wide: at that
          // exponent the "disc" has no edge at all and reads as a smudge of light. 2600 gives a
          // core about a degree across, which is what an eye reads as a sun, and the halo carries
          // the rest of the brightness out.
          col+=uSunCol*pow(sd,2600.0)*5.0;             // disc
          col+=uSunCol*pow(sd,90.0)*0.55;              // halo
          col+=uSunCol*pow(sd,9.0)*0.30;               // wide glow
          col+=uSunCol*pow(sd,2.0)*0.06;
          // stars
          if(d.y>0.02){
            vec2 sp=d.xz/(d.y+0.35)*9.0;
            float s=hash(floor(sp*13.0));
            float tw=step(0.9992,s)*(0.35+0.35*sin(uTime*2.3+s*40.0));
            col+=vec3(0.85,0.9,1.0)*tw*uNight*0.55;
          }
          // clouds
          vec2 cp=d.xz/(d.y+0.22);
          float cl=fbm(cp*0.55+vec2(uTime*0.006,uTime*0.003));
          cl=smoothstep(0.48,0.86,cl);
          vec3 clc=mix(uBot*1.06, uSunCol*1.12, 0.5);
          col=mix(col, clc, cl*(0.42+0.30*uHaze)*smoothstep(0.0,0.32,d.y));
          // Linear out, and no tone curve of our own: the composer's OutputPass applies the
          // renderer's tone mapping and the sRGB conversion. Doing either here as well gamma- and
          // tone-corrected the sky twice, which is why a medium blue zenith arrived as near-white.
          gl_FragColor=vec4(col*1.15,1.0);
        }`
    });
    this.dome=new THREE.Mesh(geo,mat); this.dome.frustumCulled=false; scene.add(this.dome);

    this.sun=new THREE.DirectionalLight(0xffffff,2.2);
    this.sun.castShadow=true;
    const sc=this.sun.shadow;
    // Left at 2048. 4096 was tried and REVERTED: at 2048 the box gives 7.8 cm of ground per texel,
    // which looked like the explanation for a smooth blob on the road, but a controlled A/B in one
    // page (same camera, only the map changed) measured 2748 dark pixels at 2048 against 2746 at
    // 4096 - no change. The blob was a pedestrian's shadow all along (hiding the crowd removes it;
    // hiding trees, lamp heads or trunks changes nothing). Do not spend the memory on 4096 without
    // a measurement that asks for it; cascades are the answer if shadow resolution ever is.
    sc.mapSize.set(2048,2048); sc.camera.near=1; sc.camera.far=520;
    // 80 m, not 110: 2048 texels over a 160 m box is 7.8 cm each, so a building edge casts a
    // clean line instead of a soft smear, and the whole box still covers the visible street.
    const S=80; sc.camera.left=-S; sc.camera.right=S; sc.camera.top=S; sc.camera.bottom=-S;
    sc.bias=-0.0004; sc.normalBias=0.06;
    sc.camera.updateProjectionMatrix();   // three does not do this for you: without it the
                                          // shadow frustum stays at the default 10 m box
    scene.add(this.sun); scene.add(this.sun.target);
    // ambient was 0.7 + 0.25: it filled every shadow back to mid-grey, which is why a street
    // with long building shadows read as evenly lit. Shadowed road is where the colour lives.
    // Shade is not the absence of light, it is bounce. With ambient this low the shaded road is lit
    // almost entirely by these two terms, so they have to carry colour: cool sky from above and
    // warm bounce off the pavement from below, not a neutral grey fill.
    this.amb=new THREE.HemisphereLight(0x9fb8d8,0x7a5c44,0.40); scene.add(this.amb);
    this.fill=new THREE.AmbientLight(0xffffff,0.12); scene.add(this.fill);
    // bounce: a weak warm light from the side opposite the sun, standing in for the light that
    // comes back off the sunlit facades into the shaded street. No shadow, so it costs nothing.
    this.bounce=new THREE.DirectionalLight(0xffb277,0.0); this.bounce.castShadow=false;
    scene.add(this.bounce); scene.add(this.bounce.target);
    // 0.00135 left the far avenue as dark as the near one: FogExp2 is 1-exp(-(d*density)^2), so at
  // 500 m that is only 37 percent fogged and the street still met the haze as a hard horizontal
  // line across the middle of the frame. 0.0024 is 70 percent at 500 m, 35 at 300 and 5 at 100,
  // which is the gradient the avenue needed without touching the near city.
  scene.fog=new THREE.FogExp2(0xc8d6de,0.0024);
    this.night=0; this._dir=new THREE.Vector3();
  }
  buildEnv(renderer){
    if(!this._pmrem) this._pmrem=new THREE.PMREMGenerator(renderer);
    if(!this._envScene){
      this._envScene=new THREE.Scene();
      // The lighting environment is a DESATURATED copy of the sky. Feeding the real dome in made
      // every rough surface in the city pick up the sky's blue as diffuse irradiance, and the road
      // went navy at 17:00. The sky is allowed to be colourful; the light it casts is not.
      const src=this.dome.material;
      const m=src.clone();
      m.uniforms=THREE.UniformsUtils.clone(src.uniforms);
      const grey=(c)=>{ const l=c.r*0.2126+c.g*0.7152+c.b*0.0722; return new THREE.Color(l,l,l); };
      // 1.45x: the old gamma-doubled sky fed a much brighter environment into the city, so removing
      // the double conversion also took away light the streets were relying on. Scale it back in.
      for(const key of ['uTop','uBot','uSunCol']){
        if(m.uniforms[key]) m.uniforms[key].value.copy(m.uniforms[key].value).lerp(grey(m.uniforms[key].value),0.62).multiplyScalar(1.45);
      }
      this._envMat=m;
      const d=new THREE.Mesh(new THREE.SphereGeometry(100,24,16), m);
      this._envScene.add(d);
    }
    const rt=this._pmrem.fromScene(this._envScene, 0.12, 0.1, 500);
    if(this._envRT) this._envRT.dispose();
    this._envRT=rt;
    return rt.texture;
  }
  setHour(h){ const n=((h%24)+24)%24; if(Math.abs(n-this.hour)>0.25) this.envDirty=true; this.hour=n; }
  update(dt, t, camPos, cam){
    const k=lerpK(this.hour);
    // sunrise 05:48, sunset 19:36 - a long summer day so golden hour lands on the
    // 18:30 opening frame with the sun still 13 degrees up and shadows stretched.
    const dayT=(this.hour-5.9)/14.1;
    const elev=Math.sin(dayT*Math.PI);
    // Azimuth, not just elevation. With the sun square across the avenue the whole shadow length
    // lands on the road width, so a 30 m building shades a 24 m street from kerb to kerb at any
    // hour below 51 degrees. Rotated so that in the late afternoon the sun rakes ALONG the avenue:
    // the cross-street shadow is h/tan(e) * cos(phi) and phi goes to 90, so the road lights end to
    // end while 34 m shadows still rake across it from every post, car and pedestrian.
    const AZ=THREE.MathUtils.degToRad(108.3);
    const th=dayT*Math.PI+AZ;
    const dir=new THREE.Vector3(Math.cos(th), Math.max(elev,-0.6), Math.sin(th)).normalize();
    this._dir.copy(dir);
    this.sun.position.copy(camPos).addScaledVector(dir,240);
    this.sun.target.position.copy(camPos);
    this.sun.color.copy(k.sun); this.sun.intensity=k.sunI;
    // only push the hemisphere colour toward white while the sun is up, otherwise the
    // whole city keeps a pale grey fill at midnight and the lit windows stop reading
    const dayF=THREE.MathUtils.clamp(k.sunI/1.8,0,1);
    this.amb.color.copy(k.top).lerp(new THREE.Color(0xffffff),0.45*dayF);
    this.amb.groundColor.copy(k.ground); this.amb.intensity=k.amb;
    this.fill.color.copy(new THREE.Color(0xffffff)).lerp(k.sun, 0.35*(1.0-dayF));
    this.fill.intensity=k.amb*0.35*(0.2+0.8*dayF);
    // Fog matched to the horizon, not to a separate keyframe. The old fog colour was its own number
    // per hour, so the far end of an avenue dissolved to a value the sky above it never reached and
    // the two met in a visible seam. This is the sky shader's own horizon expression, evaluated in
    // the direction the camera is looking, so a distant building converges on exactly the colour of
    // the sky behind it. Both go through the same tone map afterwards, so they land on the same
    // pixel value at the horizon line.
    if(cam){
      const vd=new THREE.Vector3(); cam.getWorldDirection(vd);
      const hs=Math.hypot(vd.x,vd.z)||1e-6;
      const hx=vd.x/hs, hz=vd.z/hs;
      const sl=Math.hypot(dir.x,dir.z)||1e-6;
      const sunSide=Math.pow(Math.max(hx*(dir.x/sl)+hz*(dir.z/sl),0),2.0);
      const sd=Math.max(vd.dot(dir),0);
      const hcol=k.bot.clone();
      hcol.lerp(k.bot.clone().multiplyScalar(1.05),0.55);
      hcol.lerp(k.sun.clone().multiplyScalar(0.92),0.30*sunSide);
      hcol.add(k.sun.clone().multiplyScalar(Math.pow(sd,9.0)*0.35 + Math.pow(sd,2.0)*0.06));
      hcol.multiplyScalar(1.15);
      this.scene.fog.color.copy(hcol);
    } else {
      this.scene.fog.color.copy(k.fog);
    }
    this.uniforms.uTop.value.copy(k.top); this.uniforms.uBot.value.copy(k.bot);
    this.uniforms.uSunDir.value.copy(dir); this.uniforms.uSunCol.value.copy(k.sun);
    this.uniforms.uTime.value=t;
    this.night = THREE.MathUtils.smoothstep(1.0-THREE.MathUtils.clamp(k.sunI/1.6,0,1), 0.0, 1.0);
    this.uniforms.uNight.value=this.night;
    this.bounce.position.copy(camPos).addScaledVector(dir,-140).setY(camPos.y+26);
    this.bounce.target.position.copy(camPos);
    this.bounce.intensity=0.34*dayF;
    this.dome.position.copy(camPos);
    if(this._envMat){
      const grey=(c)=>{ const l=c.r*0.2126+c.g*0.7152+c.b*0.0722; return new THREE.Color(l,l,l); };
      for(const key of ['uTop','uBot','uSunCol']){
        const v=this.uniforms[key].value;
        this._envMat.uniforms[key].value.copy(v).lerp(grey(v),0.62).multiplyScalar(1.45);
      }
      this._envMat.uniforms.uSunDir.value.copy(dir);
      this._envMat.uniforms.uNight.value=this.uniforms.uNight.value;
      this._envMat.uniforms.uHaze.value=this.uniforms.uHaze.value;
    }
    return k;
  }
}
