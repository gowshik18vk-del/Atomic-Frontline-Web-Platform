import * as THREE from 'three';
import { clamp } from '../core/MathUtil.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _invQ = new THREE.Quaternion();
const _worldUp = new THREE.Vector3(0, 1, 0);

export const AIRCRAFT_PROFILES = {
  c130: {
    name: 'C-130J HERCULES',
    mass: 36000,            // kg (scaled gameplay-responsive heavy transport)
    inertia: [2.8e5, 4.6e5, 3.4e5], // Ix (pitch), Iy (yaw), Iz (roll)
    wingArea: 162,          // m^2
    aspectRatio: 10.1,
    oswaldE: 0.80,
    maxThrust: 210000,      // N total across 4 turboprops
    cruiseSpeed: 58,        // m/s (~112 kt gameplay scale for 1.2 km island)
    stallAlpha: 17 * (Math.PI / 180),
    cl0: 0.28,
    clAlpha: 4.9,
    cd0: 0.030,
    cmAlpha: -0.65,
    clBeta: -0.22,
    cnBeta: 0.35,
    pitchAuthority: 1.9e5,
    rollAuthority: 2.6e5,
    yawAuthority: 1.5e5,
    damping: [3.4, 2.8, 3.8], // pitch, yaw, roll aerodynamic damping
    gearPoints: [
      { name: 'nose', local: [0, -2.55, -8.8], restLen: 0.55, spring: 4.8e5, damp: 4.5e4, steerable: true },
      { name: 'left', local: [-2.45, -2.55, 1.3], restLen: 0.55, spring: 6.8e5, damp: 6.2e4, steerable: false },
      { name: 'right', local: [2.45, -2.55, 1.3], restLen: 0.55, spring: 6.8e5, damp: 6.2e4, steerable: false },
    ],
    bellyHeight: 2.05,
  },
  recon: {
    name: 'AF-29 PEREGRINE',
    mass: 4200,
    inertia: [1.4e4, 2.2e4, 1.0e4],
    wingArea: 46,
    aspectRatio: 8.6,
    oswaldE: 0.84,
    maxThrust: 86000,
    cruiseSpeed: 68,
    stallAlpha: 18 * (Math.PI / 180),
    cl0: 0.38,
    clAlpha: 5.4,
    cd0: 0.024,
    cmAlpha: -0.75,
    clBeta: -0.26,
    cnBeta: 0.42,
    pitchAuthority: 5.4e4,
    rollAuthority: 4.8e4,
    yawAuthority: 2.2e4,
    damping: [3.8, 3.0, 4.4],
    gearPoints: [
      { name: 'nose', local: [0, -1.42, -3.6], restLen: 0.38, spring: 9.5e4, damp: 9.5e3, steerable: true },
      { name: 'left', local: [-1.75, -1.42, 0.55], restLen: 0.38, spring: 1.3e5, damp: 1.3e4, steerable: false },
      { name: 'right', local: [1.75, -1.42, 0.55], restLen: 0.38, spring: 1.3e5, damp: 1.3e4, steerable: false },
    ],
    bellyHeight: 0.95,
  },
};

/**
 * Fixed-timestep 6-DOF quaternion rigid-body flight physics engine.
 * Models lift, induced & parasitic drag, thrust, gravity, air density vs altitude,
 * wind shear & gusts, angular momentum, aerodynamic stability, stall buffet & nose-drop,
 * and 3-point oleo-strut landing gear ground contact + runway braking/steering.
 */
export class FlightPhysics {
  static FIXED_DT = 1 / 60;

  constructor(profileKey = 'c130', settings = null) {
    this.profile = AIRCRAFT_PROFILES[profileKey] || AIRCRAFT_PROFILES.c130;
    // Ultra: 120–144 Hz flight integration with faster, smoother control-surface actuators.
    const hz = Math.min(240, Math.max(60, Number(settings?.physicsHz) || 60));
    this.fixedDt = 1 / hz;
    this.maxSteps = Math.max(8, Math.ceil(hz / 7.5));
    this.highQuality = hz >= 120;
    this.controlRate = this.highQuality ? 14 : 10;
    this.rollControlRate = this.highQuality ? 16 : 12;
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.orientation = new THREE.Quaternion();
    this.angularVelocity = new THREE.Vector3(); // body-frame (pitch=x, yaw=y, roll=z)

    this.throttle = 0.72;
    this.flaps = 0;        // 0..1 target
    this.flapsActual = 0;
    this.gearTarget = 1;   // 1 = down, 0 = retracted
    this.gearDeploy = 1;
    this.brakes = 0;

    // Telemetry
    this.airspeed = 0;
    this.groundSpeed = 0;
    this.verticalSpeed = 0;
    this.alpha = 0;
    this.beta = 0;
    this.gLoad = 1;
    this.stalling = false;
    this.grounded = false;
    this.onRunway = false;
    this.crashed = false;
    this.propAngle = 0;
    this.propRpm = 900;
    this.wheelAngle = 0;
    this.gearCompression = [0, 0, 0];
    this.surfaces = { aileron: 0, elevator: 0, rudder: 0 };

    this._accum = 0;
    this._time = 0;
    this._speedIntegral = 0;
    this._forces = new THREE.Vector3();
    this._torques = new THREE.Vector3();
    this._forward = new THREE.Vector3(0, 0, -1);
    this._up = new THREE.Vector3(0, 1, 0);
    this._right = new THREE.Vector3(1, 0, 0);
  }

  reset(pos, yaw = 0, speed = 0, gearDown = true) {
    this.position.copy(pos);
    this.orientation.setFromAxisAngle(_worldUp, yaw);
    this._forward.set(0, 0, -1).applyQuaternion(this.orientation);
    this.velocity.copy(this._forward).multiplyScalar(speed);
    this.angularVelocity.set(0, 0, 0);
    this.throttle = speed > 10 ? 0.72 : 0;
    this.flaps = 0;
    this.flapsActual = 0;
    this.gearTarget = gearDown ? 1 : 0;
    this.gearDeploy = this.gearTarget;
    this.brakes = 0;
    this.stalling = false;
    this.grounded = speed < 1;
    this.crashed = false;
    this.gearCompression = [0, 0, 0];
    this._accum = 0;
    this._speedIntegral = 0;
  }

  /**
   * Advance physics using a fixed 1/60s timestep accumulator independent of frame rate.
   * @param {number} dt Frame delta seconds.
   * @param {object} ctrl { pitch, roll, yaw, throttleDelta, brake, toggleGear, toggleFlaps }
   * @param {THREE.Vector3} wind World-space wind vector (m/s).
   * @param {(x: number, z: number) => { height: number, normal?: THREE.Vector3, surface?: string, onRunway?: boolean }} groundSampler
   */
  step(dt, ctrl, wind, groundSampler) {
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    this._accum += clampedDt;
    const h = this.fixedDt;
    let steps = 0;
    while (this._accum >= h && steps < this.maxSteps) {
      this._substep(h, ctrl, wind, groundSampler);
      this._accum -= h;
      steps++;
    }
    return steps;
  }

  _substep(dt, ctrl = {}, wind = null, groundSampler = null) {
    const P = this.profile;
    this._time += dt;

    // Control inputs & actuators
    if (ctrl.throttleDelta) this.throttle = clamp(this.throttle + ctrl.throttleDelta * dt, 0, 1);
    if (ctrl.throttleSet !== undefined) this.throttle = clamp(ctrl.throttleSet, 0, 1);
    this.gearDeploy += (this.gearTarget - this.gearDeploy) * Math.min(1, dt * 1.4);
    this.flapsActual += (this.flaps - this.flapsActual) * Math.min(1, dt * 1.8);
    this.brakes = ctrl.brake ? 1 : 0;

    const pitchIn = clamp(ctrl.pitch || 0, -1, 1);
    const rollIn = clamp(ctrl.roll || 0, -1, 1);
    const yawIn = clamp(ctrl.yaw || 0, -1, 1);
    this.surfaces.elevator += (pitchIn - this.surfaces.elevator) * Math.min(1, dt * this.controlRate);
    this.surfaces.aileron += (rollIn - this.surfaces.aileron) * Math.min(1, dt * this.rollControlRate);
    this.surfaces.rudder += (yawIn - this.surfaces.rudder) * Math.min(1, dt * this.controlRate);

    // Body basis vectors
    this._forward.set(0, 0, -1).applyQuaternion(this.orientation).normalize();
    this._up.set(0, 1, 0).applyQuaternion(this.orientation).normalize();
    this._right.set(1, 0, 0).applyQuaternion(this.orientation).normalize();
    _invQ.copy(this.orientation).conjugate();

    // Relative wind with subtle atmospheric gusting
    const wVec = _v1.set(0, 0, 0);
    if (wind) wVec.copy(wind);
    const alt = Math.max(0, this.position.y);
    const turb = alt > 20 ? (Math.sin(this._time * 1.7) * 0.6 + Math.cos(this._time * 3.1) * 0.35) : 0;
    wVec.y += turb * 0.4;

    const vRelWorld = _v2.copy(this.velocity).sub(wVec);
    const vRelBody = _v3.copy(vRelWorld).applyQuaternion(_invQ);

    const speed = vRelBody.length();
    const fwdSpeed = -vRelBody.z; // forward is -Z
    const rho = 1.225 * Math.exp(-alt / 8500);
    const dynP = 0.5 * rho * speed * speed;

    this.airspeed = speed;
    this.groundSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.verticalSpeed = this.velocity.y;

    // Angle of attack & sideslip
    const alpha = speed > 2 ? Math.atan2(-vRelBody.y, Math.max(1.0, fwdSpeed)) : 0;
    const beta = speed > 2 ? Math.atan2(vRelBody.x, Math.max(1.0, fwdSpeed)) : 0;
    this.alpha = alpha;
    this.beta = beta;

    // --- Lift & Stall Curve ---
    const absAlpha = Math.abs(alpha);
    const stallStart = P.stallAlpha;
    const inStall = speed > 8 && absAlpha > stallStart && !this.grounded;
    this.stalling = inStall;

    let cl = P.cl0 + P.clAlpha * alpha + this.flapsActual * 0.42;
    let stallDrag = 0;
    let stallPitchMoment = 0;
    let stallRollBuffet = 0;
    if (absAlpha > stallStart) {
      const over = clamp((absAlpha - stallStart) / (16 * Math.PI / 180), 0, 1);
      cl *= (1 - over * 0.72);
      stallDrag = over * over * 0.65;
      if (speed > 8 && !this.grounded) {
        stallPitchMoment = -Math.sign(alpha) * over * 0.45 * dynP * P.wingArea;
        stallRollBuffet = Math.sin(this._time * 19.0) * over * 0.18 * dynP * P.wingArea;
      }
    }
    cl = clamp(cl, -1.3, 1.75);

    // Induced + parasitic drag. Ultra adds ground effect within one wingspan of the surface:
    // slightly more lift and less induced drag, which makes low passes and runway flight feel heavier.
    let groundEffect = 0;
    if (this.highQuality && groundSampler) {
      const sample = groundSampler(this.position.x, this.position.z);
      const agl = Math.max(0, this.position.y - (sample?.height ?? 0));
      if (agl < 12) groundEffect = clamp(1 - agl / 12, 0, 1) * 0.12;
    }
    const cdInduced = ((cl * cl) / (Math.PI * P.aspectRatio * P.oswaldE)) * (1 - groundEffect * 0.5);
    const cd = P.cd0 + cdInduced + this.gearDeploy * 0.028 + this.flapsActual * 0.055 + this.brakes * 0.04 + stallDrag;

    // Force accumulation in world space
    const F = this._forces.set(0, 0, 0);
    const T = this._torques.set(0, 0, 0); // body-space torque

    // 1. Gravity
    F.y -= P.mass * 9.81;

    // 2. Thrust (4 turboprops / twin props with airspeed lapse)
    const propEff = clamp(1.05 - (fwdSpeed / 120) * 0.25, 0.55, 1.1);
    const thrustMag = P.maxThrust * this.throttle * (rho / 1.225) * propEff;
    F.addScaledVector(this._forward, thrustMag);

    // 3. Lift (perpendicular to relative airflow in aircraft symmetry plane) & Drag (opposite vRelWorld)
    if (speed > 0.5) {
      const vDir = _v4.copy(vRelWorld).divideScalar(speed);
      const dragMag = dynP * P.wingArea * cd;
      F.addScaledVector(vDir, -dragMag);

      // Lift direction: cross(right, vDir) points perpendicular to airflow and wing span
      const liftDir = new THREE.Vector3().crossVectors(vDir, this._right).normalize();
      if (liftDir.dot(this._up) < 0) liftDir.negate();
      const liftMag = dynP * P.wingArea * cl * (1 + groundEffect);
      F.addScaledVector(liftDir, liftMag);
      this.gLoad = clamp((liftMag + (this.grounded ? P.mass * 9.81 : 0)) / (P.mass * 9.81), -3, 6);

      // Lateral fuselage side force (resists sideslip)
      const sideForce = -dynP * P.wingArea * 0.48 * Math.sin(beta);
      F.addScaledVector(this._right, sideForce);
    } else {
      this.gLoad = 1;
    }

    // 4. Aerodynamic Torques (body space: X=pitch, Y=yaw, Z=roll)
    const qEff = Math.min(dynP, 0.5 * 1.225 * 95 * 95);
    const ctrlScale = clamp(speed / 28, 0.12, 1.35);

    // Pitch: elevator + static stability + pitch damping + stall nose drop
    T.x += this.surfaces.elevator * P.pitchAuthority * ctrlScale;
    T.x += P.cmAlpha * alpha * qEff * P.wingArea * 0.55;
    T.x -= this.angularVelocity.x * P.damping[0] * P.inertia[0] * (0.25 + 0.75 * ctrlScale);
    T.x += stallPitchMoment;

    // Yaw: rudder + weathercock stability + coordinated bank-to-yaw coupling + yaw damping
    T.y += this.surfaces.rudder * P.yawAuthority * ctrlScale;
    T.y -= P.cnBeta * beta * qEff * P.wingArea * 0.45;
    // Slight roll-yaw coupling for natural coordinated turns
    const bankAngle = Math.asin(clamp(this._right.y, -1, 1));
    T.y -= Math.sin(bankAngle) * P.yawAuthority * 0.22 * ctrlScale;
    T.y -= this.angularVelocity.y * P.damping[1] * P.inertia[1] * (0.25 + 0.75 * ctrlScale);

    // Roll: aileron (note: rollRight = negative Z rotation in right-handed -Z forward frame) + dihedral + damping
    T.z += -this.surfaces.aileron * P.rollAuthority * ctrlScale;
    T.z += P.clBeta * beta * qEff * P.wingArea * 0.35;
    T.z -= this.angularVelocity.z * P.damping[2] * P.inertia[2] * (0.25 + 0.75 * ctrlScale);
    T.z += stallRollBuffet;

    // 5. Ground Contact & Landing Gear Suspension
    let anyGrounded = false;
    let onRunway = false;
    if (groundSampler) {
      const gearScale = this.gearDeploy;
      for (let i = 0; i < P.gearPoints.length; i++) {
        const gp = P.gearPoints[i];
        const localY = gearScale > 0.2 ? gp.local[1] * gearScale : -P.bellyHeight;
        const localPt = _v1.set(gp.local[0], localY, gp.local[2]);
        const worldPt = localPt.clone().applyQuaternion(this.orientation).add(this.position);
        const sample = groundSampler(worldPt.x, worldPt.z);
        const gY = sample ? sample.height : 0;
        if (sample?.onRunway) onRunway = true;

        const pen = gY - worldPt.y;
        if (pen > 0) {
          anyGrounded = true;
          this.gearCompression[i] = clamp(pen / gp.restLen, 0, 1);

          // Velocity of contact point = v + omega_world × r_world
          const rWorld = worldPt.clone().sub(this.position);
          const omegaWorld = this.angularVelocity.clone().applyQuaternion(this.orientation);
          const ptVel = omegaWorld.cross(rWorld).add(this.velocity);

          const springK = gearScale > 0.2 ? gp.spring : gp.spring * 1.8;
          const dampK = gearScale > 0.2 ? gp.damp : gp.damp * 1.4;
          const fn = Math.max(0, pen * springK - ptVel.y * dampK);

          // Normal reaction force + torque
          const nForce = _v2.set(0, fn, 0);
          F.add(nForce);

          // Friction (rolling along forward, high lateral tire grip, or belly scrape if gear up)
          const rollMu = gearScale > 0.2 ? (this.brakes ? 0.58 : (sample?.onRunway ? 0.022 : 0.09)) : 0.45;
          const latMu = gearScale > 0.2 ? 0.85 : 0.45;

          const steerAngle = gp.steerable && gearScale > 0.2 ? this.surfaces.rudder * 0.35 : 0;
          const wheelFwd = this._forward.clone().applyAxisAngle(this._up, steerAngle);
          const wheelRight = this._right.clone().applyAxisAngle(this._up, steerAngle);

          const vFwd = ptVel.dot(wheelFwd);
          const vLat = ptVel.dot(wheelRight);
          const fLong = clamp(-vFwd * P.mass * 2.2, -fn * rollMu, fn * rollMu);
          const fLat = clamp(-vLat * P.mass * 4.5, -fn * latMu, fn * latMu);

          const fContact = new THREE.Vector3()
            .copy(nForce)
            .addScaledVector(wheelFwd, fLong)
            .addScaledVector(wheelRight, fLat);

          // Torque = rWorld × fContact, converted into body frame
          const torqueWorld = new THREE.Vector3().crossVectors(rWorld, fContact);
          T.add(torqueWorld.applyQuaternion(_invQ));
          F.addScaledVector(wheelFwd, fLong).addScaledVector(wheelRight, fLat);

          // Prevent sinking below hard terrain floor
          if (pen > gp.restLen * 1.1) {
            this.position.y += (pen - gp.restLen * 1.1) * 0.5;
            if (this.velocity.y < 0) this.velocity.y *= 0.25;
          }
        } else {
          this.gearCompression[i] = Math.max(0, this.gearCompression[i] - dt * 4);
        }
      }
    }
    this.grounded = anyGrounded;
    this.onRunway = onRunway;

    // 6. Symplectic Euler Integration (Linear & Angular)
    this.velocity.addScaledVector(F, dt / P.mass);
    this.position.addScaledVector(this.velocity, dt);

    this.angularVelocity.x += (T.x / P.inertia[0]) * dt;
    this.angularVelocity.y += (T.y / P.inertia[1]) * dt;
    this.angularVelocity.z += (T.z / P.inertia[2]) * dt;
    // Clamp angular speeds for numerical safety
    this.angularVelocity.clampLength(0, 3.2);

    const angSpeed = this.angularVelocity.length();
    if (angSpeed > 1e-6) {
      const axis = _v1.copy(this.angularVelocity).divideScalar(angSpeed);
      _q1.setFromAxisAngle(axis, angSpeed * dt);
      this.orientation.multiply(_q1).normalize();
    }

    // Propeller & wheel animations
    const targetRpm = 240 + this.throttle * 1050 + clamp(speed * 3, 0, 220);
    this.propRpm += (targetRpm - this.propRpm) * Math.min(1, dt * 4);
    this.propAngle += (this.propRpm / 60) * Math.PI * 2 * dt;
    if (this.grounded) {
      this.wheelAngle += (this.groundSpeed / 0.55) * dt;
    }
  }

  /**
   * Computes realistic control inputs { pitch, roll, yaw, throttleDelta } to fly toward `targetPos`
   * at `targetSpeed` using actual aerodynamic control surfaces (bank-to-turn + altitude hold).
   */
  computeAutopilot(targetPos, targetSpeed = 56, dt = 1 / 60) {
    this._forward.set(0, 0, -1).applyQuaternion(this.orientation).normalize();
    this._up.set(0, 1, 0).applyQuaternion(this.orientation).normalize();
    this._right.set(1, 0, 0).applyQuaternion(this.orientation).normalize();

    const toTarget = _v1.subVectors(targetPos, this.position);
    const flatDist = Math.hypot(toTarget.x, toTarget.z);
    const targetDir = toTarget.clone().setY(0).normalize();
    const fwdFlat = this._forward.clone().setY(0).normalize();

    // Signed heading error (-PI..PI)
    const crossY = fwdFlat.x * targetDir.z - fwdFlat.z * targetDir.x;
    const dotH = clamp(fwdFlat.dot(targetDir), -1, 1);
    const headingErr = Math.atan2(crossY, dotH); // positive = target is to the right

    // Desired bank angle to turn toward target (max 28 deg for heavy C-130)
    const desiredBank = clamp(headingErr * 1.4, -0.48, 0.48);
    const currentBank = Math.asin(clamp(-this._right.y, -1, 1));
    const rollCmd = clamp((desiredBank - currentBank) * 2.4 - this.angularVelocity.z * 0.45, -1, 1);

    // Pitch / altitude hold
    const altErr = clamp(targetPos.y - this.position.y, -40, 40);
    const desiredPitch = clamp(altErr * 0.015 + (flatDist > 20 ? 0.015 : 0) + Math.abs(currentBank) * 0.12, -0.25, 0.28);
    const currentPitch = Math.asin(clamp(this._forward.y, -1, 1));
    const pitchCmd = clamp((desiredPitch - currentPitch) * 3.2 - this.angularVelocity.x * 0.5, -1, 1);

    const yawCmd = clamp(-headingErr * 0.5, -0.5, 0.5);
    // Speed hold.
    //
    // The old controller was `0.65 + speedErr * 0.025`, which never reached the requested speed:
    // at 0.65 throttle the C-130 settles at ~136 m/s, so the insertion flew at 86 m/s instead of
    // the corridor's 56 m/s. At that speed a heavy aircraft needs a ~1.4 km turn radius, so it
    // could never line up with a drop zone.
    //
    // The plant is slow (about 5.5 m/s^2 per unit of throttle) and drag is low, so this is a PI
    // controller with a small proportional term and an integrator for the steady-state error:
    // throttle 0.12 is the trim for the 56 m/s corridor speed.
    const speedErr = targetSpeed - this.airspeed;
    this._speedIntegral = clamp((this._speedIntegral || 0) + speedErr * dt * 0.012, -0.12, 0.5);
    const throttleSet = clamp(0.12 + speedErr * 0.01 + this._speedIntegral, 0, 1);

    return { pitch: pitchCmd, roll: rollCmd, yaw: yawCmd, throttleSet };
  }
}
