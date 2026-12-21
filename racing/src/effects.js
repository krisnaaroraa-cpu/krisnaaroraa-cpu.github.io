// Tyre smoke, skid marks, sparks, dust and rain.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, mulberry32 } from './util.js';

const MAX_SKID = 5000;

class SkidMarks {
  constructor(scene) {
    this.n = MAX_SKID;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.n * 4 * 3);
    this.birth = new Float32Array(this.n * 4);
    this.strength = new Float32Array(this.n * 4);
    const uv = new Float32Array(this.n * 4 * 2);
    const idx = new Uint32Array(this.n * 6);
    for (let i = 0; i < this.n; i++) {
      const v = i * 4;
      idx[i * 6] = v; idx[i * 6 + 1] = v + 2; idx[i * 6 + 2] = v + 1;
      idx[i * 6 + 3] = v + 1; idx[i * 6 + 4] = v + 2; idx[i * 6 + 5] = v + 3;
      uv[v * 2] = 0; uv[v * 2 + 1] = 0; uv[(v + 1) * 2] = 1; uv[(v + 1) * 2 + 1] = 0;
      uv[(v + 2) * 2] = 0; uv[(v + 2) * 2 + 1] = 1; uv[(v + 3) * 2] = 1; uv[(v + 3) * 2 + 1] = 1;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aBirth', new THREE.BufferAttribute(this.birth, 1));
    geo.setAttribute('aStrength', new THREE.BufferAttribute(this.strength, 1));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */`
        attribute float aBirth; attribute float aStrength;
        varying float vAge; varying float vStrength; varying vec2 vUv;
        uniform float uTime;
        void main(){
          vAge = uTime - aBirth; vStrength = aStrength; vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying float vAge; varying float vStrength; varying vec2 vUv;
        void main(){
          float fade = 1.0 - smoothstep(45.0, 95.0, vAge);
          float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          float a = vStrength * fade * edge * 0.55;
          if (a < 0.004) discard;
          gl_FragColor = vec4(0.035, 0.033, 0.032, a);
        }`,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.head = 0;
    this.count = 0;
    this.trails = new Map();
    this.time = 0;
  }

  add(key, point, dir, strength) {
    const trail = this.trails.get(key);
    if (!trail) {
      this.trails.set(key, { last: point.clone(), dir: dir.clone(), acc: 0 });
      return;
    }
    const seg = point.clone().sub(trail.last);
    const len = seg.length();
    if (len < 0.12) return;
    if (len > 6) { trail.last.copy(point); return; }
    const perp = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(0.15 + strength * 0.06);
    const i = this.head % this.n;
    const v = i * 4;
    const a = trail.last.clone().addScaledVector(perp, -1);
    const b = trail.last.clone().addScaledVector(perp, 1);
    const c = point.clone().addScaledVector(perp, -1);
    const d = point.clone().addScaledVector(perp, 1);
    const put = (o, p) => { this.pos[o * 3] = p.x; this.pos[o * 3 + 1] = p.y; this.pos[o * 3 + 2] = p.z; };
    put(v, a); put(v + 1, b); put(v + 2, c); put(v + 3, d);
    for (let k = 0; k < 4; k++) { this.birth[v + k] = this.time; this.strength[v + k] = strength; }
    this.head++;
    this.count = Math.min(this.count + 1, this.n);
    this.geo.setDrawRange(0, this.count * 6);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aBirth.needsUpdate = true;
    this.geo.attributes.aStrength.needsUpdate = true;
    trail.last.copy(point);
    trail.dir.copy(dir);
  }

  update(dt) {
    this.time += dt;
    this.mat.uniforms.uTime.value = this.time;
  }
}

class Particles {
  constructor(scene, max, opts) {
    this.max = max;
    this.opts = opts;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max);
    this.seed = new Float32Array(max);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aLife', new THREE.BufferAttribute(this.life, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(this.seed, 1));
    this.geo = geo;
    const additive = !!opts.additive;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(opts.color ?? 0xffffff) },
        uOpacity: { value: opts.opacity ?? 0.5 },
        uPixelRatio: { value: 1 },
      },
      vertexShader: /* glsl */`
        attribute float aLife; attribute float aSize; attribute float aSeed;
        varying float vLife; varying float vSeed;
        uniform float uPixelRatio;
        void main(){
          vLife = aLife; vSeed = aSeed;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float grow = mix(0.35, 1.0, 1.0 - aLife);
          gl_PointSize = aSize * grow * uPixelRatio * 320.0 / max(0.001, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying float vLife; varying float vSeed;
        uniform vec3 uColor; uniform float uOpacity;
        void main(){
          vec2 p = gl_PointCoord - 0.5;
          // two offset lobes break the hard circle so puffs read as smoke
          float s1 = sin(vSeed * 41.3), s2 = cos(vSeed * 27.7);
          float d1 = length(p - vec2(s1 * 0.10, s2 * 0.09));
          float d2 = length(p - vec2(-s2 * 0.13, s1 * 0.12));
          float a = smoothstep(0.46, 0.10, d1) * 0.62 + smoothstep(0.40, 0.08, d2) * 0.5;
          a = min(a, 1.0);
          a *= smoothstep(0.0, 0.18, vLife) * pow(vLife, 0.65);
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor, a * uOpacity);
        }`,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.head = 0;
  }

  spawn(p, v, size, life) {
    const i = this.head % this.max;
    this.head++;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
    this.life[i] = 1;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.seed[i] = Math.random();
  }

  update(dt, gravity, drag, rise) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt / this.maxLife[i];
      if (this.life[i] <= 0) { this.life[i] = 0; this.pos[i * 3 + 1] = -9999; continue; }
      this.vel[i * 3] *= (1 - drag * dt);
      this.vel[i * 3 + 2] *= (1 - drag * dt);
      this.vel[i * 3 + 1] += (rise - gravity) * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aLife.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene, track) {
    this.scene = scene;
    this.track = track;
    this.skids = new SkidMarks(scene);
    this.smoke = new Particles(scene, 520, { color: 0xb8bcc0, opacity: 0.19, additive: false });
    this.dust = new Particles(scene, 320, { color: 0xa08a68, opacity: 0.22, additive: false });
    this.sparks = new Particles(scene, 160, { color: 0xffb45a, opacity: 0.95, additive: true });
    this.rain = this._makeRain(scene);
    this.rain.visible = false;
    this.smokeTimer = 0;
    this.dustTimer = 0;
    this.tmp = new THREE.Vector3();
  }

  _makeRain(scene) {
    const N = 4500;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3);
    const speed = new Float32Array(N);
    const rnd = mulberry32(31);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (rnd() - 0.5) * 90;
      pos[i * 3 + 1] = rnd() * 40;
      pos[i * 3 + 2] = (rnd() - 0.5) * 90;
      speed[i] = 0.8 + rnd() * 0.6;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.5 } },
      vertexShader: /* glsl */`
        attribute float aSpeed; uniform float uTime; varying float vA;
        void main(){
          vec3 p = position;
          p.y = mod(p.y - uTime * 42.0 * aSpeed, 40.0);
          p.x = mod(p.x - uTime * 6.0 * aSpeed + 45.0, 90.0) - 45.0;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = 2.4 * (300.0 / max(1.0, -mv.z));
          vA = smoothstep(0.0, 6.0, p.y) * 0.8;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying float vA; uniform float uOpacity;
        void main(){ vec2 d = gl_PointCoord - 0.5; if (length(d) > 0.5) discard;
          gl_FragColor = vec4(0.72, 0.78, 0.86, vA * uOpacity); }`,
      transparent: true, depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    return pts;
  }

  setRain(on, opacity = 0.5) {
    this.rain.visible = on;
    this.rain.material.uniforms.uOpacity.value = opacity;
  }

  addSkid(key, point, dir, strength) {
    this.skids.add(key, point, dir, strength);
  }

  puff(pos, vel, size, life = 1.6, kind = 'smoke') {
    const sys = kind === 'dust' ? this.dust : this.smoke;
    sys.spawn(pos, vel, size, life);
  }

  sparkBurst(pos, n = 12, speed = 6) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 0.7, (Math.random() - 0.5) * speed);
      this.sparks.spawn(pos, v, 0.09 + Math.random() * 0.08, 0.5 + Math.random() * 0.4);
    }
  }

  update(dt, camera, car, wet) {
    this.skids.update(dt);
    this.smoke.update(dt, -1.1, 1.4, 0.0);
    this.dust.update(dt, 1.2, 1.8, 0.0);
    this.sparks.update(dt, 16, 1.2, 0);
    if (this.rain.visible) {
      this.rain.material.uniforms.uTime.value += dt;
      this.rain.position.set(camera.position.x, camera.position.y - 20, camera.position.z);
    }

    const p = car.physics;
    // p.surface is only filled in by the first physics step. A frame can be drawn before that - the loop
    // starts as the build finishes - and the unguarded p.surface.onRoad below threw "Cannot read
    // properties of null", which surfaced as the red fatal box over the results screen.
    if (!p.surface) return;
    const speed = Math.hypot(p.vLong, p.vLat);
    const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    const right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    const slip = Math.abs(p.slipAngle);

    // rear wheel contact points
    const wheelOffsets = [[-0.82, -1.34], [0.82, -1.34]];
    const groundY = p.y - 0.34;
    const spinning = p.throttle > 0.55 && speed < 14 && p.gear <= 2;
    const drifting = (slip > 0.12 && speed > 6) || (p.brake > 0.75 && speed > 12) || spinning;
    for (let i = 0; i < 2; i++) {
      const [ox, oz] = wheelOffsets[i];
      const wp = new THREE.Vector3(
        p.pos.x + right.x * ox + fwd.x * oz,
        groundY + 0.02,
        p.pos.z + right.z * ox + fwd.z * oz);
      const strength = clamp(slip * 2.2 + (spinning ? 0.7 : 0) + p.handbrake * 0.8, 0, 1);
      if (drifting && !p.airborne) this.addSkid(i, wp, fwd, strength);
    }

    // smoke from the rear wheels while drifting
    this.smokeTimer -= dt;
    // Tyre smoke is off. In the chase view the puffs sit between the camera and the car as a trail of
    // soft white dots, which reads as dirt on the lens rather than as smoke. Off until it can be made
    // to read as smoke from behind the car.
    if (false && drifting && !p.airborne && this.smokeTimer <= 0 && speed > 4) {
      this.smokeTimer = 0.02;
      for (let i = 0; i < 2; i++) {
        const [ox, oz] = wheelOffsets[i];
        const wp = new THREE.Vector3(
          p.pos.x + right.x * ox + fwd.x * oz,
          groundY + 0.15,
          p.pos.z + right.z * ox + fwd.z * oz);
        const v = new THREE.Vector3(
          -fwd.x * speed * 0.10 + (Math.random() - 0.5) * 1.4,
          0.6 + Math.random() * 1.1,
          -fwd.z * speed * 0.10 + (Math.random() - 0.5) * 1.4);
        this.puff(wp, v, 0.55 + Math.random() * 0.5, 1.3 + Math.random() * 0.7, 'smoke');
      }
    }
    // dust off-road
    this.dustTimer -= dt;
    if (!p.surface.onRoad && !p.surface.onKerb && speed > 5 && this.dustTimer <= 0) {
      this.dustTimer = 0.035;
      for (let i = 0; i < 2; i++) {
        const [ox, oz] = wheelOffsets[i];
        const wp = new THREE.Vector3(p.pos.x + right.x * ox + fwd.x * oz, groundY + 0.2, p.pos.z + right.z * ox + fwd.z * oz);
        this.puff(wp, new THREE.Vector3(-fwd.x * 3 + (Math.random() - 0.5) * 2, 1.2, -fwd.z * 3 + (Math.random() - 0.5) * 2), 0.7, 1.2, 'dust');
      }
    }
    // wet spray
    if (wet > 0.3 && speed > 8 && this.dustTimer <= 0) {
      this.dustTimer = 0.03;
      const wp = new THREE.Vector3(p.pos.x - fwd.x * 1.6, groundY + 0.25, p.pos.z - fwd.z * 1.6);
      this.puff(wp, new THREE.Vector3(-fwd.x * 4 + (Math.random() - 0.5) * 2, 1.4, -fwd.z * 4 + (Math.random() - 0.5) * 2), 0.5, 0.8, 'smoke');
    }
  }
}
