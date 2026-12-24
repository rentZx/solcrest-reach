// Drivable 4x4 Trail Rover and coastal Harbor Skiff vehicles with suspension, boost, drift, and wakes.

import { clamp, lerp } from './math.js';
import { WATER_LEVEL, WORLD_HALF } from './terrain.js';

export class TrailRover {
  constructor(x, y, z, yaw = 0.4) {
    this.id = 'rover'; this.name = 'Trail Rover';
    this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.pitch = 0; this.roll = 0;
    this.vx = 0; this.vz = 0; this.speed = 0; this.steerAngle = 0; this.wheelSpin = 0;
    this.boostFuel = 100; this.maxBoostFuel = 100; this.boosting = false; this.drifting = false; this.dustTimer = 0;
  }

  update(dt, input, occupied, terrain, spawnParticle) {
    const surface = terrain.getSurfaceInfo(this.x, this.z);
    const roadMult = surface.kind === 'road' ? 1.24 : surface.kind === 'sand' ? 1.12 : 1.0;

    if (occupied) {
      const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
      const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      this.drifting = input.jump && Math.abs(this.speed) > 9;
      this.boosting = input.boost && throttle > 0 && this.boostFuel > 4;
      this.boostFuel = this.boosting ? Math.max(0, this.boostFuel - 28 * dt) : Math.min(this.maxBoostFuel, this.boostFuel + 14 * dt);

      const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw), rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
      const fwdVel = this.vx * fwdX + this.vz * fwdZ, latVel = this.vx * rightX + this.vz * rightZ;
      const maxFwd = (this.boosting ? 33 : 24) * roadMult, accel = (this.boosting ? 38 : 25) * surface.grip;

      let nextFwd = throttle > 0 ? Math.min(maxFwd, fwdVel + accel * dt)
        : throttle < 0 ? Math.max(-14, fwdVel - (fwdVel > 1 ? 46 : 20) * dt) : fwdVel * Math.pow(0.24, dt);
      const [nx, , nz] = terrain.getNormal(this.x, this.z, true);
      nextFwd += (nx * fwdX + nz * fwdZ) * 18 * dt;

      this.yaw += steer * (this.drifting ? 2.45 : 1.85) * clamp(Math.abs(nextFwd) / 7.5, 0, 1) * (nextFwd >= -0.2 ? 1 : -1) * dt;
      this.steerAngle = lerp(this.steerAngle, steer * 0.48, clamp(12 * dt, 0, 1));
      const nextLat = latVel * Math.exp(-(this.drifting ? 1.8 : 7.5 * surface.grip) * dt);

      const nfX = -Math.sin(this.yaw), nfZ = -Math.cos(this.yaw), nrX = Math.cos(this.yaw), nrZ = -Math.sin(this.yaw);
      this.vx = nfX * nextFwd + nrX * nextLat; this.vz = nfZ * nextFwd + nrZ * nextLat;
      this.roll = lerp(this.roll, -steer * clamp(Math.abs(nextFwd) / 28, 0, 1) * (this.drifting ? 0.16 : 0.09), clamp(8 * dt, 0, 1));
    } else {
      this.boosting = false; this.drifting = false; this.vx *= Math.pow(0.03, dt); this.vz *= Math.pow(0.03, dt);
      this.steerAngle = lerp(this.steerAngle, 0, clamp(6 * dt, 0, 1));
      this.boostFuel = Math.min(this.maxBoostFuel, this.boostFuel + 18 * dt);
    }

    const nextX = clamp(this.x + this.vx * dt, -WORLD_HALF + 32, WORLD_HALF - 32);
    const nextZ = clamp(this.z + this.vz * dt, -WORLD_HALF + 32, WORLD_HALF - 32);
    if (terrain.getWalkableHeight(nextX, nextZ) < WATER_LEVEL - 0.55 && !terrain.isOnBridge(nextX, nextZ)) {
      this.vx *= -0.35; this.vz *= -0.35;
    } else { this.x = nextX; this.z = nextZ; }

    this.y = lerp(this.y, Math.max(WATER_LEVEL - 0.25, terrain.getWalkableHeight(this.x, this.z)), clamp(18 * dt, 0, 1));
    this.speed = Math.hypot(this.vx, this.vz);

    const [nx, ny, nz] = terrain.getNormal(this.x, this.z, true);
    const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw), rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
    this.pitch = lerp(this.pitch, clamp(Math.atan2(-(nx * fwdX + nz * fwdZ), ny), -0.42, 0.42), clamp(10 * dt, 0, 1));
    const tRoll = clamp(Math.atan2(-(nx * rightX + nz * rightZ), ny), -0.35, 0.35);
    this.roll = lerp(this.roll, occupied ? tRoll + this.roll * 0.45 : tRoll, clamp(8 * dt, 0, 1));
    this.wheelSpin += this.speed * ((this.vx * fwdX + this.vz * fwdZ) >= 0 ? 1 : -1) * dt * 1.45;

    if (occupied && this.speed > 5.5) {
      this.dustTimer -= dt * (this.boosting ? 2.4 : this.drifting ? 2.0 : 1.0);
      if (this.dustTimer <= 0) {
        this.dustTimer = 0.055;
        const bx = this.x - fwdX * 2.1, bz = this.z - fwdZ * 2.1;
        const col = surface.kind === 'canyon' ? [0.84, 0.54, 0.38] : [0.9, 0.82, 0.65];
        for (const s of [-1.05, 1.05]) {
          spawnParticle(bx + rightX*s, this.y + 0.32, bz + rightZ*s, -this.vx*0.14 + (Math.random()-0.5)*1.5, 1.4 + Math.random()*1.2, -this.vz*0.14 + (Math.random()-0.5)*1.5, this.drifting || this.boosting ? 1.35 : 0.95, col, 0.72);
        }
        if (this.boosting) spawnParticle(bx, this.y + 0.72, bz, -this.vx*0.25, 0.6, -this.vz*0.25, 0.9, [1, 0.78, 0.32], 0.28);
      }
    }
  }
}

export class HarborSkiff {
  constructor(id, x, z, yaw = Math.PI * 0.5) {
    this.id = id; this.name = 'Harbor Skiff';
    this.x = x; this.y = WATER_LEVEL + 0.15; this.z = z; this.yaw = yaw; this.pitch = 0; this.roll = 0;
    this.vx = 0; this.vz = 0; this.speed = 0; this.boostFuel = 100; this.maxBoostFuel = 100;
    this.boosting = false; this.wakeTimer = 0; this.bobPhase = Math.random() * Math.PI * 2;
  }

  update(dt, input, occupied, terrain, spawnParticle) {
    this.bobPhase += dt * 2.2;
    const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw), rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
    if (occupied) {
      const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0), steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      this.boosting = input.boost && throttle > 0 && this.boostFuel > 4;
      this.boostFuel = this.boosting ? Math.max(0, this.boostFuel - 24 * dt) : Math.min(this.maxBoostFuel, this.boostFuel + 16 * dt);
      const maxSpd = this.boosting ? 25 : 18, fwdVel = this.vx * fwdX + this.vz * fwdZ, latVel = this.vx * rightX + this.vz * rightZ;
      const nextFwd = throttle > 0 ? Math.min(maxSpd, fwdVel + (this.boosting ? 28 : 18) * dt)
        : throttle < 0 ? Math.max(-8, fwdVel - 16 * dt) : fwdVel * Math.pow(0.32, dt);
      this.yaw += steer * (1.55 + clamp(Math.abs(nextFwd) / 24, 0, 0.5)) * dt;
      const nextLat = latVel * Math.exp(-3.4 * dt);
      const nfX = -Math.sin(this.yaw), nfZ = -Math.cos(this.yaw), nrX = Math.cos(this.yaw), nrZ = -Math.sin(this.yaw);
      this.vx = nfX * nextFwd + nrX * nextLat; this.vz = nfZ * nextFwd + nrZ * nextLat;
      this.roll = lerp(this.roll, -steer * clamp(Math.abs(nextFwd) / 20, 0, 1) * 0.24, clamp(6 * dt, 0, 1));
      this.pitch = lerp(this.pitch, clamp(nextFwd / 36, -0.05, 0.14) + Math.sin(this.bobPhase) * 0.025, clamp(5 * dt, 0, 1));
    } else {
      this.boosting = false; this.vx *= Math.pow(0.12, dt); this.vz *= Math.pow(0.12, dt);
      this.roll = lerp(this.roll, Math.sin(this.bobPhase * 0.8) * 0.04, clamp(4 * dt, 0, 1));
      this.pitch = lerp(this.pitch, Math.cos(this.bobPhase * 0.9) * 0.03, clamp(4 * dt, 0, 1));
      this.boostFuel = Math.min(this.maxBoostFuel, this.boostFuel + 18 * dt);
    }

    const nextX = clamp(this.x + this.vx * dt, -WORLD_HALF + 35, WORLD_HALF - 35);
    const nextZ = clamp(this.z + this.vz * dt, -WORLD_HALF + 35, WORLD_HALF - 35);
    if (terrain.getGroundHeight(nextX, nextZ) < WATER_LEVEL - 0.35) { this.x = nextX; this.z = nextZ; }
    else { this.vx *= -0.3; this.vz *= -0.3; }

    this.y = WATER_LEVEL + 0.14 + Math.sin(this.bobPhase) * 0.12;
    this.speed = Math.hypot(this.vx, this.vz);
    if (occupied && this.speed > 3.5) {
      this.wakeTimer -= dt * (this.boosting ? 2 : 1);
      if (this.wakeTimer <= 0) {
        this.wakeTimer = 0.05;
        const sx = this.x - fwdX * 2.8, sz = this.z - fwdZ * 2.8;
        for (const s of [-0.9, 0.9]) spawnParticle(sx + rightX*s, WATER_LEVEL + 0.18, sz + rightZ*s, rightX*s*1.4, 0.45, rightZ*s*1.4, 1.15, [0.86, 0.97, 1], 0.85);
      }
    }
  }
}
