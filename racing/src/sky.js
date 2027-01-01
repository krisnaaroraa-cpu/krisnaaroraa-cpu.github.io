// Sky, sun, fog and weather.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';

const skyVert = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w; // push to far plane
}
`;

const skyFrag = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunColor;
uniform float uNight;
uniform float uCloud;
uniform float uTime;
uniform float uHaze;

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  float a = hash(i), b = hash(i+vec2(1,0)), c = hash(i+vec2(0,1)), d = hash(i+vec2(1,1));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i=0;i<5;i++){ s += a*noise(p); p *= 2.03; a *= 0.5; }
  return s;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  // TWO STAGES, not one power curve. pow(h, 0.55) holds the horizon colour far too long: in a chase camera the
  // whole visible sky sits below h = 0.25, so the frame only ever showed the pale horizon value and the sky read
  // as one flat wash with no blue in it (main, 30 Dec: "aasman ek flat pale gradient hai - koi sun, koi horizon
  // haze nahi"). The horizon keeps its own narrow band, the mid sky lifts most of the way to the zenith by
  // h = 0.30, and the top of the frame reaches the zenith colour.
  vec3 mid = mix(uHorizon, uZenith, 0.62);
  vec3 col = mix(uHorizon, mid, smoothstep(-0.02, 0.16, h));
  col = mix(col, uZenith, smoothstep(0.13, 0.62, h));
  col = mix(uGround, col, smoothstep(-0.12, 0.02, h));

  // sun
  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunColor * pow(sd, 900.0) * 14.0;
  col += uSunColor * pow(sd, 12.0) * 0.35 * (1.0 - uNight*0.7);
  col += uSunColor * pow(sd, 3.0) * 0.10;

  // clouds
  if (uCloud > 0.001 && h > 0.0) {
    vec2 p = d.xz / max(h, 0.08) * 0.55 + vec2(uTime * 0.004, uTime * 0.0015);
    float f = fbm(p * 1.6);
    float f2 = fbm(p * 3.1 + 11.0);
    float mask = smoothstep(0.52 - uCloud * 0.28, 0.92, f * 0.75 + f2 * 0.35);
    float shade = smoothstep(0.0, 0.6, f2);
    vec3 cloudCol = mix(vec3(0.42, 0.45, 0.50), vec3(1.0, 0.98, 0.95), shade);
    cloudCol = mix(cloudCol, uSunColor * 1.1, pow(sd, 4.0) * 0.5);
    cloudCol *= mix(1.0, 0.30, uNight);
    float horizonFade = smoothstep(0.0, 0.22, h);
    col = mix(col, cloudCol, mask * uCloud * horizonFade * 0.95);
  }

  // stars
  if (uNight > 0.01 && h > 0.02) {
    vec2 sp = d.xz / h * 8.0;
    float st = hash(floor(sp * 24.0));
    float twinkle = 0.6 + 0.4 * sin(uTime * 2.0 + st * 40.0);
    float star = smoothstep(0.9975, 1.0, st) * twinkle;
    col += vec3(0.9, 0.95, 1.0) * star * uNight * 2.2 * smoothstep(0.02, 0.3, h);
  }
  // A warm band along the horizon on the sun's side, and haze that thickens as the eye drops toward the
  // horizon instead of a narrow ring at h=0. A flat gradient reads as a painted backdrop; a band that varies
  // with azimuth and a haze that deepens with distance read as air, and they are what stops a distant ridge
  // from sitting on the sky like a cut-out.
  float hz = 1.0 - smoothstep(0.0, 0.34, abs(h));
  vec3 sunFlat = normalize(vec3(uSunDir.x, 0.0, uSunDir.z));
  vec3 dirFlat = normalize(vec3(d.x, 0.0, d.z) + vec3(1e-4));
  float az = max(dot(dirFlat, sunFlat), 0.0);
  vec3 warm = mix(uHorizon, uSunColor, 0.55);
  col = mix(col, warm, hz * hz * (0.20 + 0.55 * pow(az, 2.0)) * (1.0 - uNight * 0.8));
  col = mix(col, uHorizon * 1.04, uHaze * (1.0 - smoothstep(0.0, 0.45, abs(h))));
  gl_FragColor = vec4(col, 1.0);
}
`;

const PRESETS = {
  dawn: { name: 'Dawn', elev: 14, azim: 96, zenith: 0x2a3a5c, horizon: 0xf0a878, hemiSky: 0xb9c9d8, hemiGround: 0x8a8478, sun: 0xffb27a, cloud: 0.42, fog: 0x8a93a8, fogDensity: 0.00110, night: 0.35, sunI: 3.0, ambI: 1.50, terrainGlow: 0x1c2732 },
  morning: { name: 'Morning', elev: 34, azim: 105, zenith: 0x2f6fc4, horizon: 0xc6dbea, hemiSky: 0xb4cde4, sun: 0xfff4e0, cloud: 0.30, fog: 0xa8bccb, fogDensity: 0.00105, night: 0.0, sunI: 3.0, ambI: 0.95 },
  noon: { name: 'Midday', elev: 68, azim: 150, zenith: 0x2a6ecb, horizon: 0xd2e3f0, hemiSky: 0xc2d6ea, sun: 0xfffaf0, cloud: 0.22, fog: 0xb5c6d2, fogDensity: 0.00040, night: 0.0, sunI: 3.2, ambI: 1.35 },
  // ambI raised and sunI trimmed for the shadow floor: shadowed tarmac was landing
  // near black (12% of a 1280 frame under luma 6). hemiGround kept neutral so the
  // extra ambient does not tint the road green.
  golden: { name: "Golden hour", elev: 29, azim: 255, zenith: 0x2b4a86, horizon: 0xffab6a, hemiSky: 0xc3c5c2, hemiGround: 0x8e8e74, sun: 0xfff8f0, cloud: 0.55, fog: 0x9c9a90, fogDensity: 0.00022, night: 0.06, sunI: 6.0, ambI: 2.20 },
  dusk: { name: 'Dusk', elev: -1.5, azim: 268, zenith: 0x1d2b4a, horizon: 0xd06a52, hemiSky: 0x55627c, sun: 0xff8a55, cloud: 0.4, fog: 0x6a6a7a, fogDensity: 0.0006, night: 0.6, sunI: 0.5, ambI: 0.3 },
  night: { name: 'Night', elev: -18, azim: 280, zenith: 0x060a16, horizon: 0x10182b, hemiSky: 0x1b2436, sun: 0x9fb4d8, cloud: 0.3, fog: 0x0d1420, fogDensity: 0.0009, night: 1.0, sunI: 0.12, ambI: 0.12 },
};

export const TIME_PRESETS = Object.keys(PRESETS);

export class Sky {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.time = 0;
    this.preset = 'golden';
    this.weather = 'clear';

    this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0, 0.3, 1) },
      uZenith: { value: new THREE.Color(0x2a6ecb) },
      uHorizon: { value: new THREE.Color(0xc9dced) },
      uGround: { value: new THREE.Color(0x6a6a60) },
      uSunColor: { value: new THREE.Color(0xfff2d8) },
      uNight: { value: 0 },
      uCloud: { value: 0.3 },
      uTime: { value: 0 },
      uHaze: { value: 0.25 },
    };
    const geo = new THREE.SphereGeometry(1, 32, 20);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: skyVert, fragmentShader: skyFrag,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.scale.setScalar(9000);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    scene.add(this.mesh);

    this.sun = new THREE.DirectionalLight(0xfff2d8, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 400;
    const S = 90;
    this.sun.shadow.camera.left = -S;
    this.sun.shadow.camera.right = S;
    this.sun.shadow.camera.top = S;
    this.sun.shadow.camera.bottom = -S;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    // Setting the frustum fields does not rebuild the projection matrix: the camera keeps the
    // OrthographicCamera default of +/-5 m, so the map covered a 10 m square at the light's own
    // position and nothing on the ground could ever cast into it.
    this.sun.shadow.camera.updateProjectionMatrix();
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xbcd4e6, 0x5a5440, 0.8);
    scene.add(this.hemi);

    // Shadow floor. A shadow map is binary: inside the grandstand/gantry shadow the
    // sun contributes nothing, which crushed the start straight to near black.
    // Split the sun into a shadow-casting key and a same-direction fill that is not
    // occluded, so lit surfaces keep exactly the same total light and shadowed ones
    // land at SHADOW_FILL of it instead of ~0.
    this.fill = new THREE.DirectionalLight(0xfff2d8, 0);
    this.fill.castShadow = false;
    scene.add(this.fill);
    scene.add(this.fill.target);

    scene.fog = new THREE.FogExp2(0xb5c6d2, 0.00028);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.envRT = null;
    this.setPreset('golden');
  }

  setPreset(name) {
    if (!PRESETS[name]) name = 'golden';
    this.preset = name;
    const p = PRESETS[name];
    this.p = p;
    const el = THREE.MathUtils.degToRad(p.elev), az = THREE.MathUtils.degToRad(p.azim);
    const dir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
    this.sunDir = dir;
    this.uniforms.uSunDir.value.copy(dir);
    this.uniforms.uZenith.value.setHex(p.zenith);
    this.uniforms.uHorizon.value.setHex(p.horizon);
    this.uniforms.uSunColor.value.setHex(p.sun);
    this.uniforms.uNight.value = p.night;
    this.uniforms.uCloud.value = p.cloud;
    this.sun.color.setHex(p.sun);
    this.sun.intensity = p.sunI;
    this.hemi.intensity = p.ambI;
    // ambient comes from the sky dome, not from the sunset glow at the horizon:
    // tinting ambient orange is what turned the tarmac into a dirt track
    this.hemi.color.setHex(p.hemiSky ?? 0x9fb4c8);
    this.hemi.groundColor.setHex(p.hemiGround ?? 0x5a5440);
    this.scene.fog.color.setHex(p.fog);
    this.scene.fog.density = p.fogDensity;
    this.scene.background = null;
    this._applyWeather();
    this._updateEnv();
  }

  setWeather(w) {
    this.weather = w;
    this._applyWeather();
    this._updateEnv();
  }

  _applyWeather() {
    const p = this.p;
    let cloud = p.cloud, fogMul = 1, sunMul = 1, ambMul = 1;
    if (this.weather === 'overcast') { cloud = 0.85; fogMul = 2.4; sunMul = 0.30; ambMul = 1.35; }
    if (this.weather === 'rain') { cloud = 1.0; fogMul = 4.5; sunMul = 0.16; ambMul = 1.15; }
    if (this.weather === 'storm') { cloud = 1.0; fogMul = 6.0; sunMul = 0.10; ambMul = 1.0; }
    this.uniforms.uCloud.value = cloud;
    this.uniforms.uHaze.value = clamp(0.22 + (fogMul - 1) * 0.10, 0, 0.6);
    this.scene.fog.density = p.fogDensity * fogMul;
    // A shadow floor. At 0.0 anything not in direct sun was lit only by the hemisphere, which under
    // a low orange sun leaves a green albedo almost nothing: trees and shadowed ground read black.
    // 0.35 keeps a shadowed surface showing its albedo and its form while lit surfaces stay brighter.
    // A shadow is shade, not an absence. 0.35 left shadowed tarmac at a fifth of the lit value
    // after tone mapping; 0.45 puts it near the forty per cent a real shadow reads at. The fill is
    // deliberately NOT the sun's colour: sky light is blue, so a shadow end that goes cool reads as
    // shade, while one that goes grey reads as a hole.
    const SHADOW_FILL = 0.72;
    this.sun.intensity = p.sunI * sunMul * (1 - SHADOW_FILL);
    this.fill.intensity = p.sunI * sunMul * SHADOW_FILL;
    this.fill.color.setHex(0xdcdcd6);
    this.fill.position.copy(this.sunDir).multiplyScalar(300);
    this.hemi.intensity = p.ambI * ambMul;
    if (this.weather === 'rain' || this.weather === 'storm') {
      this.scene.fog.color.setHex(0x9aa4ae);
      this.hemi.color.setHex(0xb9c4ce);
    } else if (this.weather === 'overcast') {
      this.scene.fog.color.setHex(0xb4bcc4);
    } else {
      this.scene.fog.color.setHex(p.fog);
      // ambient comes from the sky dome, not from the sunset glow at the horizon:
    // tinting ambient orange is what turned the tarmac into a dirt track
    this.hemi.color.setHex(p.hemiSky ?? 0x9fb4c8);
    this.hemi.groundColor.setHex(p.hemiGround ?? 0x5a5440);
    }
    // TERRAIN GLOW. The terrain's albedo is very low in linear terms, so with the sun near the horizon a slope
    // that is not in direct sun renders at 1-3 luma - the dawn foreground measured 59.8% of its pixels under luma
    // 8 while the road itself stayed at 31. Raising the hemisphere lifted the verge only 3.3 -> 7.8, because
    // ambient times a tiny albedo is still tiny. A dim preset-controlled emissive is the direct instrument: it
    // adds the little that a shadowed surface should still show, and it is zero at noon so noon cannot regress.
    {
      const glowHex = p.terrainGlow ?? 0x000000;
      const terr = this.scene.getObjectByName('terrain');
      if (terr && terr.material) {
        if (!terr.material.emissive) terr.material.emissive = new THREE.Color(0x000000);
        terr.material.emissive.setHex(glowHex);
        terr.material.needsUpdate = true;
      }
      // The scenery has the same problem as the terrain and needs the same answer: at dawn the trees measured
      // 3.3 luma against the terrain's 1.4, and a scene where the ground is lit and the trees are black is worse
      // than both being dark. Same preset value, a step lower, applied to every prop material.
      const props = this.scene.getObjectByName('props');
      if (props) {
        // Only materials that already carry an emissive uniform. Adding emissive to a material type that has
        // none (MeshBasic, the sky) leaves three.js refreshing a uniform that does not exist, and the renderer
        // throws on the first frame - which is exactly what the first version of this did.
        const paint = (m) => {
          if (!m || !m.isMaterial) return;
          if (!m.emissive || !m.emissive.isColor) return;
          // A preset WITHOUT a terrainGlow must RESTORE a material's own emissive, not paint it black. The first
          // version painted 0x000000 at noon and called that "cannot regress", and it silently deleted every
          // prop's emissive floor: the roadside broadleaf crowns carried 0x131d0d, so at noon they lost it and
          // their shaded side went to 0.0-2.5 luma - the black blobs on the left hillside (measured 1 Jan, six
          // 40x40 blocks, and traced to this line by reading the material's emissive live: 000000 at noon on a
          // material authored as 0x131d0d).
          if (m.userData.baseEmissive === undefined) {
            m.userData.baseEmissive = m.emissive.getHex();
            m.userData.baseEmissiveIntensity = m.emissiveIntensity;
          }
          if (p.terrainGlow === undefined) {
            m.emissive.setHex(m.userData.baseEmissive);
            m.emissiveIntensity = m.userData.baseEmissiveIntensity;
          } else {
            m.emissive.setHex(glowHex);
            m.emissiveIntensity = 0.55;
          }
        };
        props.traverse((o) => {
          if (!o.material) return;
          if (Array.isArray(o.material)) o.material.forEach(paint);
          else paint(o.material);
        });
      }
    }
  }

  _updateEnv() {
    // render the sky alone into a PMREM so paint and glass reflect it
    const tmp = new THREE.Scene();
    const skyClone = new THREE.Mesh(this.mesh.geometry, this.mesh.material);
    skyClone.scale.setScalar(100);
    tmp.add(skyClone);
    const ground = new THREE.Mesh(
      new THREE.SphereGeometry(100, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: this.p.fog, side: THREE.BackSide })
    );
    tmp.add(ground);
    const rt = this.pmrem.fromScene(tmp, 0.04, 1, 200);
    if (this.envRT) this.envRT.dispose();
    this.envRT = rt;
    // NOT scene.environment: with a scene environment set, the ground and the road stop receiving
    // shadows entirely (measured: a 30 m box directly in the sun casts nothing). The env is applied
    // to the car's paint and glass only, which is all it was buying us.
    this.envTexture = rt.texture;
    this.scene.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach((m) => { if (m.userData && m.userData.wantsEnv) { m.envMap = rt.texture; m.needsUpdate = true; } });
    });
    tmp.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  }

  update(dt, cameraPos) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    this.mesh.position.copy(cameraPos);
    // keep the shadow frustum around the car
    this.sun.position.copy(cameraPos).add(this.sunDir.clone().multiplyScalar(160));
    this.sun.target.position.copy(cameraPos);
    this.sun.target.updateMatrixWorld();
  }
}
