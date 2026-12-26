// Chase camera with lag, swing, shake and FOV kick.
import * as THREE from 'three';
import { clamp, lerp, damp, smoothstep } from './util.js';

function springStep(cur, vel, target, stiffness, damping, dt) {
  const force = (target - cur) * stiffness - vel * damping;
  vel += force * dt;
  cur += vel * dt;
  return [cur, vel];
}

export class ChaseCam {
  constructor(camera, track) {
    this.camera = camera;
    this.track = track;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.lookVel = new THREE.Vector3();
    this.fov = 62;
    this.shake = 0;
    this.mode = 'chase';
    this.orbitAngle = 0;
    this.initialised = false;
    this.roll = 0;
    this.time = 0;
    this.aspectBoost = 0;
    // camera offset in the car's frame, sprung (see _update)
    this.off = new THREE.Vector3(0, 2.0, -6.0);
    this.offVel = new THREE.Vector3();
    this.lookOff = new THREE.Vector3(0, 1.15, 9);
    this.lookOffVel = new THREE.Vector3();
  }

  snap(car) {
    const p = car.physics;
    const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    this.pos.copy(p.pos).addScaledVector(fwd, -7.2).add(new THREE.Vector3(0, 2.2, 0));
    this.look.copy(p.pos).add(new THREE.Vector3(0, 1.1, 0));
    this.vel.set(0, 0, 0);
    this.lookVel.set(0, 0, 0);
    this.off.set(0, 2.2, -7.2);
    this.offVel.set(0, 0, 0);
    this.lookOff.set(0, 1.1, 9);
    this.lookOffVel.set(0, 0, 0);
    this.initialised = true;
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    // set the fov on the snap too, so the first countdown frame is already the
    // framing the race uses instead of easing into it
    this.fov = 58 * (1 + (this.aspectBoost || 0) * 0.10);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
  }

  update(dt, car, opts = {}) {
    // keep the springs stable at low frame rates
    if (dt > 1 / 50) {
      const n = Math.ceil(dt / (1 / 60));
      for (let i = 0; i < n; i++) this._update(dt / n, car, opts);
      return;
    }
    this._update(dt, car, opts);
  }

  _update(dt, car, opts = {}) {
    this.time += dt;
    if (this.mode !== 'chase') this.sinceChase = 0;
    const p = car.physics;
    const speed = Math.hypot(p.vLong, p.vLat);
    const speedN = clamp(speed / 60, 0, 1);
    const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    const velDir = speed > 1.2 ? new THREE.Vector3(p.vel.x, 0, p.vel.z).normalize() : fwd.clone();
    // the camera trails the direction of travel, so drifts swing it wide
    const swing = clamp(Math.abs(p.slipAngle) * 1.4, 0, 1);
    const trailDir = fwd.clone().lerp(velDir, 0.45 + swing * 0.35).normalize();

    if (this.mode === 'hood') {
      const up = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
      const target = p.pos.clone().addScaledVector(fwd, 0.35).add(new THREE.Vector3(0, 1.28, 0));
      this.camera.position.lerp(target, 1 - Math.exp(-24 * dt));
      const lookAt = target.clone().addScaledVector(fwd, 26);
      this.camera.lookAt(lookAt);
      this.camera.fov = lerp(this.camera.fov, 70 + speedN * 16, 1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
      this._applyShake(dt, p, speedN, 0.4);
      return;
    }

    if (this.mode === 'cinematic') {
      this.orbitAngle += dt * 0.18;
      const r = 11 + Math.sin(this.time * 0.3) * 2;
      const target = p.pos.clone().add(new THREE.Vector3(
        Math.cos(this.orbitAngle) * r, 2.6 + Math.sin(this.time * 0.4) * 0.8, Math.sin(this.orbitAngle) * r));
      this.camera.position.lerp(target, 1 - Math.exp(-3 * dt));
      this.camera.lookAt(p.pos.clone().add(new THREE.Vector3(0, 0.9, 0)));
      this.camera.fov = lerp(this.camera.fov, 42, 1 - Math.exp(-2 * dt));
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.mode === 'flyby') {
      // slow drift past the car for menus
      // A fixed hero camera behind and above the car, looking down the road. The old slow orbit was
      // wrong for the start line specifically: the grid sits inside the festival, so every orbit angle
      // put a tent roof or a building across the first frame the player ever sees. Behind the car the
      // frame is the road, the car and the hills, which is what the start screen should show.
      const side = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
      const back = 17.5, up = 7.2, lateral = -3.6;
      this.camera.position.set(
        p.pos.x - fwd.x * back + side.x * lateral,
        p.pos.y + up,
        p.pos.z - fwd.z * back + side.z * lateral);
      this.camera.lookAt(p.pos.x + fwd.x * 13, p.pos.y + 1.6, p.pos.z + fwd.z * 13);
      this.camera.fov = 45;
      this.camera.updateProjectionMatrix();
      return;
    }

    // ---- chase
    const ab = this.aspectBoost || 0;
    // The grid is packed and the chase camera sits three metres up, so in the first second after the
    // countdown an AI car is drawn over the player's car - the first frame the player ever races in.
    // Pull back and up for 1.4 s and hand over: only the opening second is framed differently.
    this.sinceChase = (this.sinceChase || 0) + dt;
    const startK = Math.max(0, 1 - this.sinceChase / 1.4);
    // The opening shot. For the first two seconds the camera sits low and to the side of the car, looking
    // down the road, so the first thing anyone sees after the countdown is the car with the circuit running
    // away from it rather than a chase view already in motion. It blends into the normal chase by 2.4 s.
    const heroK = Math.max(0, 1 - this.sinceChase / 2.4);
    const hero = heroK * heroK * (3 - 2 * heroK);          // smoothstep, so it leaves without a snap
    // Higher and further, not lower and closer: the first frame the parent looked at had the car filling the
    // bottom third with its rear window as a black slab. The road ahead should be the subject and the car a
    // shape in the lower third, so the opening shot pulls back and rises instead of dropping to the tarmac.
    // COMPOSITION, not a nudge. At 8.7 m with a 58-76 degree fov the hero car was about a tenth of the frame
    // width, so the eye went to the hillside behind it and the car read as a detail. In: 5.6 m and 2.35 m up,
    // and the fov comes down to 50-60 so the car is roughly a third of the frame. The road still leads away
    // because the look target is 12-20 m ahead of the car rather than on it.
    const dist = (5.2 + speedN * 0.85) * (1 + ab * 0.20) + startK * 5.5 + hero * 2.2;
    const height = (2.45 + speedN * 0.26) * (1 + ab * 0.20) + startK * 3.2 + hero * 1.6;
    // Spring the offset in the car's own frame, not the world position. A
    // world-space spring tracking a target moving at v settles v*2z/w behind it:
    // at 45 m/s that was 19 m, which dropped the camera inside the cars behind.
    const stiffness = 42, damping = 12.5;
    [this.off.x, this.offVel.x] = springStep(this.off.x, this.offVel.x, -trailDir.x * dist, stiffness, damping, dt);
    [this.off.y, this.offVel.y] = springStep(this.off.y, this.offVel.y, height, stiffness * 0.9, damping, dt);
    [this.off.z, this.offVel.z] = springStep(this.off.z, this.offVel.z, -trailDir.z * dist, stiffness, damping, dt);
    this.pos.set(p.pos.x + this.off.x, p.pos.y + this.off.y, p.pos.z + this.off.z);
    // side offset for the opening shot: swing the camera off the car's centreline so the car reads in
    // three-quarter view with the road beside it
    if (hero > 0.001) {
      const sideX = Math.cos(p.yaw), sideZ = -Math.sin(p.yaw);
      // 3.4 m put the camera over the verge, where a tree could sit between it and the car
      this.pos.x += sideX * hero * 2.2;
      this.pos.z += sideZ * hero * 2.2;
    }
    // keep the camera above the ground
    // the terrain mesh is sampled coarsely, so the analytic height can sit below
    // the rendered surface between vertices; keep a generous margin or the camera
    // ends up inside a hillside when the car runs wide
    const groundHere = this.track.groundHeight(this.pos.x, this.pos.z);
    if (this.pos.y < groundHere + 1.8) this.pos.y = groundHere + 1.8;

    // look target: ahead of the car, sprung in the car frame so it swings into
    // corners without falling behind at speed
    const ls = 26, ld = 11;
    [this.lookOff.x, this.lookOffVel.x] = springStep(this.lookOff.x, this.lookOffVel.x, fwd.x * (12 + speedN * 8), ls, ld, dt);
    [this.lookOff.y, this.lookOffVel.y] = springStep(this.lookOff.y, this.lookOffVel.y, 0.70, ls, ld, dt);
    [this.lookOff.z, this.lookOffVel.z] = springStep(this.lookOff.z, this.lookOffVel.z, fwd.z * (12 + speedN * 8), ls, ld, dt);
    this.look.set(p.pos.x + this.lookOff.x, p.pos.y + this.lookOff.y, p.pos.z + this.lookOff.z);

    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    // bank the horizon slightly with lateral load
    this.roll = damp(this.roll, -p.lateralG * 0.030 - p.yawRate * 0.05, 5, dt);
    this.camera.rotateZ(this.roll);

    // FOV: speed + a kick on throttle
    const targetFov = (48 + speedN * 10 + (p.throttle > 0.5 ? 2.5 : 0)) * (1 + ab * 0.10);
    this.fov = damp(this.fov, targetFov, 3.5, dt);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();

    this._applyShake(dt, p, speedN, 1);
  }

  _applyShake(dt, p, speedN, mul) {
    const kerb = p.onKerb ? 0.55 : 0;
    const bump = p.airborne ? 0 : 0;
    const collide = p.collisionImpulse || 0;
    const target = (speedN * speedN * 0.35 + kerb + bump + collide * 1.6) * mul;
    this.shake = damp(this.shake, target, 12, dt);
    p.collisionImpulse *= Math.exp(-8 * dt);
    const s = this.shake;
    if (s > 0.001) {
      const t = this.time * 42;
      this.camera.position.x += Math.sin(t * 1.7) * 0.045 * s;
      this.camera.position.y += Math.sin(t * 2.3 + 1.3) * 0.045 * s;
      this.camera.position.z += Math.sin(t * 1.1 + 2.7) * 0.03 * s;
      this.camera.rotateZ(Math.sin(t * 1.9) * 0.006 * s);
    }
  }
}
