// AI drivers: pure pursuit along the circuit with a per-car pace, a line
// offset, and simple traffic awareness.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';
import { Car, CAR_COLORS } from './car.js';

export class AIDriver {
  constructor(track, index, opts = {}) {
    this.track = track;
    this.car = new Car(track, opts.colorIndex ?? index);
    this.pace = opts.pace ?? 0.92;
    this.line = opts.line ?? 0;
    this.skill = opts.skill ?? 0.9;
    this.name = opts.name || `CAR ${index + 1}`;
    this.lap = 1;
    this.totalDist = 0;
    this.lastIdx = 0;
    this.lapStart = 0;
    this.bestLap = null;
    this.lastLap = null;
    this.finished = false;
    this.finishTime = null;
    this.avoid = 0;
    this.blend = 0;
    this.pos = new THREE.Vector3();
  }

  placeOnGrid(slot) {
    const t = this.track;
    // Two cars per row, 13 nodes (26 m) between rows, +/-0.32 of the half width. The grid used to be one
    // car per row 9 nodes (18 m) apart at 0.22 of the half width, and the chase camera - which sits about
    // 10 m behind the player - landed inside the car in the row behind, filling the right third of a
    // 390-wide frame with a dark car body. Row spacing has to clear the camera, not just the bodywork.
    const row = Math.floor(slot / 2);
    // REVERTED 28 Dec. 20 m rows with a 3 m stagger read better in the grid frame, but it cost the driving
    // gate: keyboard driver off-road 0% -> 5.5% and best lap 52.3 -> 70.07 s, and after matching the player's
    // slot to the new grid it was still 3.2% and 57.72 s. The field is denser, the player catches traffic more
    // often, and the autopilot's avoidance spins the car. A prettier grid is not worth a lap time. Back to
    // 26 m rows, no stagger.
    const idx = (t.startIndex - 14 - row * 13 + t.count) % t.count;
    const lateral = (slot % 2 === 0 ? -1 : 1) * 0.32;
    this.car.reset(idx, lateral);
    this.lastIdx = idx;
    this.totalDist = 0;
    // Grid offset in metres behind the front row. Positions are sorted on startOffset + totalDist, so
    // the grid order shows on the HUD from the first frame instead of a tie at zero that put the player
    // first. Lap counting still uses totalDist, which starts at 0 for everyone.
    this.startOffset = -(((t.startIndex - idx) % t.count + t.count) % t.count) * t.spacing;
    this.lap = 1;
    this.bestLap = null;
    this.lastLap = null;
    this.finished = false;
    this.finishTime = null;
  }

  // returns the input the physics step should use
  control(dt, others) {
    const p = this.car.physics, t = this.track;
    const surf = t.surface(p.pos.x, p.pos.z);
    const speed = Math.hypot(p.vLong, p.vLat);

    // ---- where to aim: a point on the line ahead, shifted by this car's offset
    const kAhead = Math.abs(t.curvLine[(surf.index + Math.round(9 / t.spacing)) % t.count]);
    const Rcorner = kAhead > 1e-5 ? 1 / kAhead : 1e4;
    // LOOKAHEAD FLOOR. The pursuit angle is alpha = atan(localX / localZ), so a short aim distance makes the
    // loop stiff: at 15 m/s the old floor gave an 18 m aim point and the angle swung with every metre of
    // lateral error. Measured (tools/yawstep.mjs, single car, pulse input): the CAR is not the problem - its yaw
    // rate decays monotonically from 0.24 to 0 with no sign change at 8, 12, 15, 18 and 22 m/s - so an
    // oscillation has to come from the controller. Floor 9 -> 12 m and the speed term 0.6 -> 0.9 (25.5 m at
    // 15 m/s against 18), which softens the loop without touching the aim point or the line.
    const look = clamp(12 + speed * 0.9, 12, Math.min(44, Rcorner * 1.15));
    const aheadIdx = (surf.index + Math.round(look / t.spacing)) % t.count;
    // aim on the racing line, with a small personal bias so the field is not
    // all driving the identical path
    const wantLatNow = t.racingLine[surf.index] + this.line * 1.3;
    let offset = t.racingLine[aheadIdx] + this.line * 1.3 - 0.75 * (surf.lateral - wantLatNow);
    // traffic: steer around a car that is close ahead, and track the nearest car ahead at any distance
    let blocked = false;
    let lead = null, leadDist = Infinity;
    for (const o of others) {
      if (o === this) continue;
      const dx = o.car.physics.pos.x - p.pos.x, dz = o.car.physics.pos.z - p.pos.z;
      const fwdDot = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
      const rightDot = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
      if (fwdDot > 0) {
        const d = Math.hypot(dx, dz);
        if (d < leadDist) { leadDist = d; lead = o; }
      }
      if (fwdDot > 0 && fwdDot < 13 && Math.abs(rightDot) < 2.6) {
        offset -= Math.sign(rightDot || 1) * 2.4;
        blocked = true;
      }
    }
    // (b3) A PASS IS DECIDED ON THE CORNER BEFORE THE STRAIGHT. Two earlier shapes failed for opposite reasons
    // (24 Dec): a side chosen from the leader's position is a side chosen mid-corner, where there is no room
    // (off-road 3.6 -> 7.2%, rescues 1 -> 4), and a side chosen only ON a straight fires four times in 300 s on
    // a circuit that is mostly bends, so the pass cannot finish before the next corner. So the car now
    // PREPARES: when a straight is coming and a car is within reach, it takes its side through the corner that
    // leads onto that straight and arrives on the straight already alongside, and it abandons if the gap opens
    // before the overlap. Nothing is ever committed mid-corner without a straight to complete it on.
    let passSide = 0;
    if (lead) {
      const gapSNow = leadDist / Math.max(speed, 1);
      const idxAt = (m) => (surf.index + Math.round(m / t.spacing)) % t.count;
      // is there a straight ahead, and how far? sample the curvature from 90 m to 200 m out
      let straightAt = -1;
      for (let m = 90; m <= 200; m += 20) {
        const i0 = idxAt(m), i1 = idxAt(m + 60);
        if (Math.abs(t.curvSmooth[i0]) < 1 / 240 && Math.abs(t.curvSmooth[i1]) < 1 / 200) { straightAt = m; break; }
      }
      this.passT = Math.max(0, (this.passT || 0) - dt);
      this.passCool = Math.max(0, (this.passCool || 0) - dt);
      if (this.passSide) {
        const alongside = gapSNow < 0.45;
        // abandon: the gap opened, or the straight we prepared for has gone by without an overlap
        if (gapSNow > 2.5 || (this.passT <= 0 && !alongside)) {
          this.passSide = 0; this.passT = 0; this.passCool = 4.0;
        }
      }
      if (!this.passSide && this.passCool <= 0 && straightAt > 0 && gapSNow < 2.0) {
        const leadSurf = t.surface(lead.car.physics.pos.x, lead.car.physics.pos.z);
        this.passSide = leadSurf.lateral > 0 ? -1 : 1;
        this.passT = (straightAt + 90) / Math.max(speed, 12);   // enough time to reach and use the straight
      }
      if (this.passSide) { passSide = this.passSide; offset += passSide * 2.6; }
    }
    offset = clamp(offset, -(t.width[aheadIdx] * 0.5 - 1.8), t.width[aheadIdx] * 0.5 - 1.8);
    const tx = t.px[aheadIdx] + t.rx[aheadIdx] * offset;
    const tz = t.pz[aheadIdx] + t.rz[aheadIdx] * offset;

    const dx = tx - p.pos.x, dz = tz - p.pos.z;
    const cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    const alpha = Math.atan2(localX, Math.max(2, localZ));
    const Ld = Math.max(7, Math.hypot(localX, localZ));
    // Understeer feedforward, ungated: the kinematic pursuit angle is for a car with no slip, and this car
    // needs its measured 0.0043 rad per m/s2 on top. With the lateral feedback removed below, this is the
    // experiment: are the two terms doing the same job?
    const kSigned = -t.curvSmooth[aheadIdx];
    const understeer = (1.10 + 0.020 * speed) * (1.42 / (p.muBase ?? 1.42));
    // YAW DAMPING RISES AS SPEED FALLS. Measured (tools/kiterace.mjs, 24 Dec): KITE oscillates at 12-18 m/s -
    // lateral swinging +1.84 to -7.32 m in 1.5 s with the steering lock flipping +0.13 to -0.44 rad - while
    // MIRA on the same frames holds 1.18 m mean at 55.9 m/s. The pursuit loop has almost no lateral force to
    // work with at that speed, so a fixed 0.06 damping lets it flip the wheel twice a second. Damping is now
    // 0.35 below 5 m/s, falling to the old 0.06 by 35 m/s, so racing speed is untouched.
    // MEASURED AND REVERTED (24 Dec, session 22z): a low-speed yaw damper here fixes KITE and breaks the
    // rest. Band 5-35 m/s: KITE 65.45 -> 51.65 s and 18 -> 5 episodes, but MIRA 4.0 -> 7.8%, SEN 6.9 ->
    // 13.8%, RHEA 1.5 -> 6.3%, field 5.6 -> 7.9%. Band narrowed to 4-18 m/s: VOSS 8.0 -> 14.5% with a
    // 63.88 s best and 19 episodes, field 6.8%. It is the wrong tool in the AI: the damping fights the
    // pursuit loop differently in each car. The car-level damper main asked for belongs in car.js and
    // needs its own measured magnitude.
    const delta = understeer * Math.atan2(2 * p.L * Math.sin(alpha), Ld) - p.yawRate * 0.06;
    const maxSteer = lerp(0.52, 0.095, smoothstep(0, 50, speed));
    // Lateral feedback. Pure pursuit computes an angle to a point on the line and steers to that angle;
    // when the car is displaced but already pointed at the aim point the angle is near zero, so it
    // converges to a line PARALLEL to the one it wants and holds the offset until a wall stops it. The
    // wall log shows exactly that: 42 of 42 arrivals already wide with a median command of 0.16 of lock.
    // This term steers toward the offset it wants in proportion to the error, scaled by speed so it is
    // a nudge at 160 km/h and a real input at 60. The sign was measured, not assumed: applied the other
    // way the car drifted from 2.4 m to 9.4 m off the line in nine seconds.
    const wantLat = t.racingLine[surf.index] + this.line * 1.3;
    const latErr = wantLat - surf.lateral;
    const latSteer = clamp(-latErr * 0.9 / Math.max(12, speed), -0.22, 0.22);
    // EXPERIMENT: the lateral feedback is OFF, and the understeer term above is doing the aiming. If the
    // field stays off the grass without it, the two were redundant and the term was the better tool.
    const steer = clamp(delta / maxSteer, -1, 1);

    // ---- speed: brake for the tightest corner in the window ahead
    // Braking budget from the friction circle, not a flat number. The pass used to allow 8.0 m/s2 of
    // braking at every node and then ask the same tyres for the corner: measured, the car arrived at the
    // last corner at 177 km/h where 123 is the limit, because it spent the grip on the brake and had none
    // left to turn with. The tyres have A_MAX of total grip; a corner that takes aLat of it leaves
    // sqrt(A_MAX^2 - aLat^2) for the brake, so the entry speed is set by the budget rather than by a
    // constant. The floor of 3.0 keeps a corner that is already at the limit from forbidding braking
    // entirely, which would pin the whole horizon to the corner speed.
    const A_MAX = 11.4;
    let target = 84;
    // How far ahead the braking pass looks. At 51 m/s the old (22 + 1.7*v) gave 109 m, and the last
    // corner is 164 m from where the cars are still at 51 m/s (the lap is 2340.8 m), so they could not see
    // it: measured, brake command 0.21 with 0.1 m/s2 of deceleration through 0.84-0.86 while the friction
    // circle had 11.39 of 11.4 free, and then 10.08 m/s2 through 0.86-0.88 to make up for it. 2.6*v is
    // 3 s of look-ahead, 155 m at that speed, so the braking zone is planned instead of discovered.
    const horizon = Math.round((22 + speed * 2.6) / t.spacing);
    for (let i = 2; i < horizon; i++) {
      let k = 0;
      for (let o = -4; o <= 4; o++) k = Math.max(k, Math.abs(t.curvSmooth[(surf.index + i + o + t.count) % t.count]));
      const gripScale = (this.car.physics.muBase ?? 1.42) / 1.42;
      const mu = lerp(1.34, 1.08, smoothstep(1 / 130, 1 / 45, k)) * this.skill * gripScale;
      const vc = k > 1e-6 ? Math.sqrt(mu * 9.81 / k) : 84;
      const d = i * t.spacing;
      const aLatHere = Math.min(A_MAX, vc * vc * k);
      const aBrake = Math.max(3.0, Math.sqrt(Math.max(0, A_MAX * A_MAX - aLatHere * aLatHere))) * this.skill;
      target = Math.min(target, Math.sqrt(vc * vc + 2 * aBrake * d));
    }
    // RUBBER BAND. The AI's pace target tracks the player within a capped band: a car ahead of the player
    // runs slightly below its ability, a car behind slightly above. This is standard practice in racing
    // games and it is why the field stays in sight of a player whose pace cannot be known in advance -
    // measured before this, the player's gap to the car ahead went 6 m, then 134, 240, 560 m, and a
    // four-minute race was a time trial after the first minute. It acts on the pace TARGET only, so the
    // cars still drive honestly and only their commitment varies. The band is capped at +/-6%: wide enough
    // to keep the field in sight, narrow enough that a good player still breaks away and a bad one is
    // still caught.
    // ...and the SLOW-DOWN side is capped by how much faster the car actually is. A flat -6% holds a car
    // 4.5 s a lap quicker than the player behind him, which is the one thing that makes a racing game feel
    // cheap: measured on the shipped build, the autopilot player won the last third with a best lap 1.1 s
    // SLOWER than the field median, and the mid crude driver ran second for 150 s ahead of three cars
    // 0.7-4.5 s a lap quicker. The cap is how much of its own pace a car may give up, and it is exactly one
    // second of the player's lap: a car within a second of him may be held, a car quicker than that is not
    // held behind him at all. A car slower than the player is not slowed - it will be caught on its own.
    const pBest = this.playerBestLap;
    let slowCap = 0.06;
    if (pBest && this.bestLap) slowCap = clamp((this.bestLap - pBest) / this.bestLap, 0, 1000 / pBest);
    const bandRaw = this.playerGap === undefined ? 1 : clamp(1 - this.playerGap / 300, 1 - slowCap, 1.06);
    // ...but only where the car is not already at the limit. Slowing a car mid-corner is what puts it on
    // the grass: ungated, the band took off-road from 4.4% to 14.7% and rescues from 3 to 13. On a straight
    // lifting costs time and nothing else, which is exactly what the band is for.
    const bandGate = 1 - clamp((speed * speed * kAhead) / 11.4, 0, 1);
    const band = 1 + (bandRaw - 1) * bandGate;
    target *= this.pace * band;
    if (lead) {
      const leadSpeed = Math.hypot(lead.car.physics.vLong, lead.car.physics.vLat);
      const gapS = leadDist / Math.max(speed, 1);
      if (passSide) {
        target = Math.max(target, leadSpeed + 2.0);            // preparing: carry speed to the straight
      } else if (gapS < 1.5) {
        const capped = leadSpeed + (gapS - 0.6) * 14;
        target = Math.max(Math.min(target, capped), target * 0.75);   // follow, with a floor
      }
    }
    if (blocked) target *= 0.86;

    const throttle = speed < target ? clamp((target - speed) / 4 + 0.3, 0, 1) : 0;
    const brake = speed > target * 1.02 ? clamp((speed - target) / 4, 0, 1) : 0;
    // Diagnostic, read by tools/aiprobe.mjs: what the speed law asked for and what the car did.
    this.debug = { target: +target.toFixed(1), speed: +speed.toFixed(1), blocked, lateral: +surf.lateral.toFixed(2),
                   half: +surf.half.toFixed(1), throttle: +throttle.toFixed(2), brake: +brake.toFixed(2),
                   idx: surf.index, prog: +(surf.index / t.count).toFixed(3), steer: +steer.toFixed(2),
                   rev: (this.reverseT || 0) > 0 ? 1 : 0, rec: this.recoveries || 0,
                   aim: aheadIdx, aimOff: +offset.toFixed(2), curvAhead: +kAhead.toFixed(5),
                   wantLat: +(t.racingLine[surf.index] + this.line * 1.3).toFixed(2) };

    // ---- badly off the road: drive back, do not stop
    // This rule used to be throttle 0.25 with brake 0.4. Off the road at low speed the brake beat the
    // throttle, the car stopped dead on the verge, and it never recovered: the recovery log shows the
    // stuck cars at 0.0 m/s with lateral 1.5-2.0 m past the road edge. Drive back instead, and only
    // brake if it is still carrying real speed.
    if (Math.abs(surf.lateral) > surf.half + 1.5) {
      const back = -Math.sign(surf.lateral) * 0.85;
      // Full throttle to get back, not 0.55. Off the road the rolling resistance and the reduced
      // grip mean 0.55 throttle only makes about 0.6 m/s^2: 1.5 m/s after two and a half seconds,
      // which is under the 4 m the progress watchdog expects, so the car was teleported while it
      // was actually crawling out. A driver floors it.
      if (speed < 6) return { throttle: 1.0, brake: 0, steer: back, handbrake: 0 };
      // 0.15 throttle with a brake, applied the moment the car is 1.5 m over the edge, killed its
      // momentum at exactly the moment it needed momentum to get back: the off-road log shows cars
      // arriving at 50 m/s and reaching 0.1 m/s, then taking 20 s to rejoin or waiting for the
      // teleport. A car 1.9 m past the edge should lose a second, not stop. Keep it rolling and aim
      // it back; only brake when it is properly in the grass, where carrying speed is worse.
      const offBy = Math.abs(surf.lateral) - surf.half;
      if (offBy > 4) return { throttle: 0.25, brake: clamp((speed - 12) / 14, 0, 0.5), steer: back, handbrake: 0 };
      return { throttle: 0.6, brake: 0, steer: back, handbrake: 0 };
    }
    return { throttle, brake, steer, handbrake: 0 };
  }

  step(dt, others) {
    let inp = this.control(dt, others);
    // Backing out. A car pinned nose-first against the barrier has all of its throttle turned into
    // velocity into the wall, the wall cancels that velocity every frame, and at zero speed the
    // steering generates no lateral force, so it cannot turn out. It sat there until the 2.5 s
    // progress watchdog teleported it. A driver reverses. Do that before the watchdog fires.
    const pStep = this.car.physics;
    const spNow = Math.hypot(pStep.vLong, pStep.vLat);
    const sNow = this.track.surface(pStep.pos.x, pStep.pos.z);
    // ---- un-stick, as behaviour rather than as a timer
    // The old rule fired only below 1 m/s, flipped the steering sign while reversing - which swings the
    // nose INTO the wall the car is trying to leave - and reversed for a fixed 1.1 s before driving
    // straight back into the same wall. What a driver does, and what a player expects to see, is:
    // reverse about a second with the wheel turned away from the wall, then drive out and rejoin.
    // The wall itself is the reference now, not the previous steering command.
    const wgNow = this.track.wallGapPos ? (sNow.lateral > 0 ? this.track.wallGapPos[sNow.index] : this.track.wallGapNeg[sNow.index]) : 1.95;
    const wallSide = Math.abs(sNow.lateral) > sNow.half + wgNow - 0.1 ? Math.sign(sNow.lateral) : 0;
    this.reverseCool = Math.max(0, (this.reverseCool || 0) - dt);
    if (this.unstickT > 0) {
      this.unstickT -= dt;
      if (this.unstickT <= 0) this.driveOutT = 0.7;
      inp = { throttle: -0.70, brake: 0, steer: clamp(wallSide * 0.85, -1, 1), handbrake: 0 };
    } else if (this.driveOutT > 0) {
      this.driveOutT -= dt;
      inp = { throttle: 0.80, brake: 0, steer: clamp(-wallSide * 0.85, -1, 1), handbrake: 0 };
    } else if (wallSide !== 0 && spNow < 3.0 && this.reverseCool <= 0) {
      this.unstickT = 1.0;
      this.reverseCool = 2.5;
      inp = { throttle: -0.70, brake: 0, steer: clamp(wallSide * 0.85, -1, 1), handbrake: 0 };
    }
    // unstick: judge by progress, not by throttle
    // ---- rescue criterion
    // It used to be track progress alone: under 4 m of index movement in 2.5 s. That is a proxy that fails
    // in both directions. Measured from the car's side, three of six rescues fired on a car ON the road at
    // 6.7-8.8 m/s, full throttle, accelerating, with its lateral coming back toward the centre - moving
    // perfectly well, but sideways, so its index barely advanced. It is a false positive that throws away
    // a recovery in progress. Distance from the road and speed are the quantities that actually say
    // "stuck", so they are the criterion now, and the window stays at 2.5 s because a longer one costs a
    // genuinely stuck car real time. A car that is simply not moving is caught by its own timer, so a
    // criterion that never fires is not possible.
    // STUCK = DISPLACEMENT, not speed and not index progress. Two tests used to live here and both missed
    // the cars that actually get stuck (measured 24 Dec, session 22v): the instantaneous-speed test reset on
    // every slip, so a car climbing and slipping at 0.7 / 5.0 / 0.7 m/s never accumulated 2.5 s under 2 m/s,
    // and the index-progress test needed the instantaneous speed under 4 m/s at the moment it sampled AND
    // the car not to have moved closer to the road, so a car pinned at the wall that twitched inward was
    // excused. Result: 0 recoveries across five cars in 45 s while VOSS covered 0.14 of a lap.
    // The player's own respawn has neither problem because it measures straight-line displacement over a
    // real three seconds. Same rule here: where was the car three seconds ago, and has it moved 4 m.
    const offNow = Math.max(0, Math.abs(sNow.lateral) - sNow.half);
    this.stuckT = (this.stuckT || 0) + dt;
    if (!this.stuckAnchor) this.stuckAnchor = [pStep.pos.x, pStep.pos.z];
    if (this.stuckT >= 3) {
      const h = this.stuckAnchor;
      const moved = Math.hypot(pStep.pos.x - h[0], pStep.pos.z - h[1]);
      // ...but not a car that is already climbing back. The measured failure of the bare rule: it fired
      // on KITE at 0.23 m past the edge, a car the run-wide test says recovers by itself in 5-7 s, and
      // teleporting it cost more than the crawl (KITE 5.01 -> 3.93 laps). A car is stuck when it has not
      // moved AND it is deep on the verge (the barrier sits at half + 1.95) or stopped on the road itself.
      const deep = Math.abs(sNow.lateral) > sNow.half + 1.0 || sNow.onRoad;
      if (moved < 4 && deep) this.recoverNow = true;
      this.stuckT = 0;
      this.stuckAnchor = null;
    }
    if (this.recoverNow) {
      this.recoverNow = false;
      const k = this.lastIdx;
      const p2 = this.car.physics;
      // where and how it got stuck, so the cause can be found instead of the symptom retried
      this.recoverLog = this.recoverLog || [];
      const sp0 = Math.hypot(p2.vLong, p2.vLat);
      const sf0 = this.track.surface(p2.pos.x, p2.pos.z);
      // nearest other car, so a cluster of events at one lap fraction can be told apart from five
      // separate incidents: if the field arrives in a bunch there, the neighbours will be close.
      let near = 999;
      for (const o of others) {
        if (o === this) continue;
        const d = Math.hypot(o.car.physics.pos.x - p2.pos.x, o.car.physics.pos.z - p2.pos.z);
        if (d < near) near = d;
      }
      this.recoverLog.push({
        f: +(k / this.track.count).toFixed(3), idx: k, lat: +sf0.lateral.toFixed(2),
        half: +sf0.half.toFixed(2), v: +sp0.toFixed(1), vLong: +p2.vLong.toFixed(1),
        vLat: +p2.vLat.toFixed(1), yawRate: +(p2.yawRate || 0).toFixed(2), near: +near.toFixed(1),
        air: !!p2.airborne, gear: p2.gear, rpm: Math.round(p2.rpm || 0), onRoad: !!sf0.onRoad,
        thr: +inp.throttle.toFixed(2), brk: +inp.brake.toFixed(2), steer: +inp.steer.toFixed(2),
      });
      p2.pos.set(this.track.px[k], 0, this.track.pz[k]);
      p2.pos.y = this.track.py[k] + 0.34;
      p2.y = this.track.py[k] + 0.34;
      p2.yaw = Math.atan2(this.track.tx[k], this.track.tz[k]);
      p2.vLong = 10; p2.vLat = 0; p2.yawRate = 0;
      p2.gear = 2;
      this.recoveries = (this.recoveries || 0) + 1;
    }
    this.car.physics.wetness = 0;
    // what was actually applied after every override, for the off-road instrument
    this.applied = { throttle: +inp.throttle.toFixed(2), brake: +inp.brake.toFixed(2), steer: +inp.steer.toFixed(2) };
    this.car.physics.step(dt, inp);
    this.car.sync(dt);

    // progress along the lap
    const surf = this.track.surface(this.car.physics.pos.x, this.car.physics.pos.z);
    let d = surf.index - this.lastIdx;
    if (d > this.track.count / 2) d -= this.track.count;
    if (d < -this.track.count / 2) d += this.track.count;
    this.totalDist += d * this.track.spacing;
    this.lastIdx = surf.index;
    // last resort: put it back on the road
    // This branch could never fire. The wall clamp in car.js holds |lateral| at exactly half + 1.95, so
    // `> half + 6` is unreachable while the clamp works (measured: no car ever got more than 5 cm past
    // it in 90 s of racing), and `this.pinned > 2.5` could not be true because pinned is only
    // incremented inside this branch. A car pinned against the barrier therefore sat there until the
    // 2.5 s progress watchdog moved it. The test is now the state that actually happens: at the wall,
    // and not moving.
    const wgHere = this.track.wallGapPos ? (surf.lateral > 0 ? this.track.wallGapPos[surf.index] : this.track.wallGapNeg[surf.index]) : 1.95;
    const atWall = Math.abs(surf.lateral) > surf.half + wgHere - 0.05;
    const wallSpeed = Math.hypot(this.car.physics.vLong, this.car.physics.vLat);
    if (atWall && wallSpeed < 3.0) {
      this.pinned = (this.pinned || 0) + dt;
      if (this.pinned > 2.0) {
        const k = surf.index;
        // INSTRUMENT: the pinned branch used to teleport with no record, so the rescue count from
        // recoverLog was only half the story. Same fields as the progress-watchdog log.
        this.pinLog = this.pinLog || [];
        this.pinLog.push({ f: +(surf.index / this.track.count).toFixed(3), idx: surf.index,
          lat: +surf.lateral.toFixed(2), half: +surf.half.toFixed(2), v: +wallSpeed.toFixed(2),
          vLong: +this.car.physics.vLong.toFixed(2), vLat: +this.car.physics.vLat.toFixed(2),
          yawRate: +(this.car.physics.yawRate || 0).toFixed(2), air: !!this.car.physics.airborne,
          gear: this.car.physics.gear, rpm: Math.round(this.car.physics.rpm || 0),
          onRoad: !!surf.onRoad, thr: +(this.applied?.throttle ?? 0), brk: +(this.applied?.brake ?? 0),
          steer: +(this.applied?.steer ?? 0) });
        this.car.physics.pos.set(this.track.px[k], 0, this.track.pz[k]);
        this.car.physics.pos.y = this.track.py[k] + 0.34;
        this.car.physics.y = this.track.py[k] + 0.34;
        this.car.physics.yaw = Math.atan2(this.track.tx[k], this.track.tz[k]);
        this.car.physics.vLong = 8; this.car.physics.vLat = 0; this.car.physics.yawRate = 0;
        this.pinned = 0;
      }
    } else this.pinned = 0;
    return inp;
  }
}

export const AI_ROSTER = [
  { name: 'MIRA', colorIndex: 0, pace: 0.965, line: -0.55, skill: 0.99 },
  { name: 'VOSS', colorIndex: 3, pace: 0.975, line: 0.5, skill: 0.96 },
  { name: 'SEN', colorIndex: 5, pace: 0.955, line: -0.2, skill: 0.94 },
  { name: 'KITE', colorIndex: 2, pace: 0.935, line: 0.35, skill: 0.92 },
  { name: 'RHEA', colorIndex: 4, pace: 0.915, line: -0.4, skill: 0.9 },
];
