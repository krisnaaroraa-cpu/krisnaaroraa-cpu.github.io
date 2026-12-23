import * as THREE from 'three';

// Two jobs: a delivery run and a timed circuit. Targets are road intersections,
// marked with a ground ring and a light column visible from a distance.
const JOBS = {
  delivery: {
    title: 'DELIVERY RUN',
    pay: 400,
    // 874 m of grid between the three points. At a realistic 10 m/s through 76 m blocks that is 87 s
    // of driving, so 95 s left no room for a wrong turn, a red light or the walk to a car. 130 s is
    // that 87 plus about forty seconds of slack: tight if you drive badly, comfortable if you do not.
    time: 130,
    steps: [
      { x: -8, z: -76, label: 'collect the crate' },
      { x: 228, z: 76, label: 'drop it at the depot' },
    ],
  },
  circuit: {
    title: 'STREET CIRCUIT',
    pay: 650,
    // 1482 m of grid around the four checkpoints, which is 148 s at 10 m/s. 110 s demanded a 13.5 m/s
    // average through junctions every 76 m - faster than the city lets anyone drive - so the circuit
    // was not winnable. 200 s is the 148 plus fifty.
    time: 200,
    steps: [
      { x: 76, z: -152, label: 'checkpoint 1' },
      { x: 228, z: -76, label: 'checkpoint 2' },
      { x: 152, z: 152, label: 'checkpoint 3' },
      { x: -76, z: 76, label: 'checkpoint 4' },
    ],
  },
};

function makeMarker(scene, color) {
  const g = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1.0, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.18, 8, 36), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.12;
  g.add(ring);
  const colMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const col = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.0, 34, 20, 1, true), colMat);
  col.position.y = 17;
  g.add(col);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(2.3, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, depthWrite: false }));
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.1;
  g.add(inner);
  g.visible = false;
  scene.add(g);
  return { group: g, ring, col, inner };
}

export class Missions {
  constructor(scene, city) {
    this.scene = scene;
    this.city = city;
    this.active = null;
    this.marker = makeMarker(scene, 0x3fe0ff);
    this.t = 0;
    this.onPay = null;
    this.onFail = null;
  }

  get idle() { return !this.active; }

  target() {
    if (!this.active) return null;
    return this.active.job.steps[this.active.step];
  }

  start(kind) {
    const job = JOBS[kind];
    if (!job) return;
    this.active = { kind, job, step: 0, time: job.time, done: false };
    this.marker.group.visible = true;
    this.marker.col.material.color.setHex(kind === 'delivery' ? 0x3fe0ff : 0xffc23a);
    this.marker.ring.material.color.setHex(kind === 'delivery' ? 0x3fe0ff : 0xffc23a);
    this.marker.inner.material.color.setHex(kind === 'delivery' ? 0x3fe0ff : 0xffc23a);
  }

  cancel() {
    this.active = null;
    this.marker.group.visible = false;
  }

  update(dt, pos, inCar) {
    this.t += dt;
    if (!this.active) { this.marker.group.visible = false; return null; }
    const a = this.active;
    const st = a.job.steps[a.step];
    // The clock only runs once you are actually driving. It used to start the moment the job was
    // accepted, which meant the walk to a car and the first three hundred metres were on the meter -
    // and on the circuit that alone was more than half the old budget.
    if (inCar) a.time -= dt;
    const d = Math.hypot(pos.x - st.x, pos.z - st.z);
    // marker animation
    const g = this.marker.group;
    g.position.set(st.x, 0, st.z);
    this.marker.ring.scale.setScalar(1 + Math.sin(this.t * 3) * 0.06);
    this.marker.ring.rotation.z += dt * 0.6;
    this.marker.inner.material.opacity = 0.1 + Math.abs(Math.sin(this.t * 2)) * 0.08;
    this.marker.col.material.opacity = 0.24 + Math.abs(Math.sin(this.t * 1.6)) * 0.16;

    if (d < 9) {
      a.step++;
      if (a.step >= a.job.steps.length) {
        const pay = a.job.pay;
        this.cancel();
        this.onPay && this.onPay(pay, a.job.title);
        return { finished: true };
      }
    }
    if (a.time <= 0) {
      const title = a.job.title;
      this.cancel();
      this.onFail && this.onFail(title);
      return { failed: true };
    }
    return {
      title: a.job.title,
      objective: inCar ? st.label : 'get in a car',
      dist: d,
      time: a.time,
      step: a.step + 1,
      steps: a.job.steps.length,
      target: st,
    };
  }
}
