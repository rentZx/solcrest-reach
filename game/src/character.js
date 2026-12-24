// Third-person Courier character controller: weighted locomotion, sprinting, jumping, and scarf trail.

import { clamp, lerp, lerpAngle } from './math.js';
import { WATER_LEVEL, WORLD_HALF } from './terrain.js';

export class CourierCharacter {
  constructor(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = Math.PI; // Facing north (-z)
    this.grounded = true;
    this.stamina = 100;
    this.maxStamina = 100;
    this.walkPhase = 0;
    this.stepTimer = 0;
    this.scarfWave = 0;
    this.lean = 0;
    this.speed = 0;
  }

  update(dt, input, cameraYaw, terrain, audio, spawnParticle) {
    const moveZ = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const moveX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const hasInput = moveX !== 0 || moveZ !== 0;

    // World-space movement vector relative to camera heading
    const fwdX = -Math.sin(cameraYaw);
    const fwdZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);

    let wishX = fwdX * moveZ + rightX * moveX;
    let wishZ = fwdZ * moveZ + rightZ * moveX;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.001) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const sprinting = hasInput && input.boost && this.stamina > 6;
    const surface = terrain.getSurfaceInfo(this.x, this.z);
    const roadBonus = surface.kind === 'road' ? 1.15 : 1.0;
    const wadePenalty = this.y < WATER_LEVEL + 0.25 ? 0.62 : 1.0;
    const targetSpeed = (sprinting ? 14.8 : 8.6) * roadBonus * wadePenalty;

    if (sprinting) {
      this.stamina = Math.max(0, this.stamina - 22 * dt);
    } else {
      this.stamina = Math.min(this.maxStamina, this.stamina + (hasInput ? 12 : 24) * dt);
    }

    const accel = this.grounded ? (hasInput ? 11.5 : 13.0) : 3.2;
    const targetVx = wishX * targetSpeed;
    const targetVz = wishZ * targetSpeed;
    this.vx = lerp(this.vx, targetVx, clamp(accel * dt, 0, 1));
    this.vz = lerp(this.vz, targetVz, clamp(accel * dt, 0, 1));

    // Jump with weighted gravity
    if (input.jumpPressed && this.grounded) {
      this.vy = 11.2;
      this.grounded = false;
      audio?.playJump();
      spawnParticle(this.x, this.y + 0.2, this.z, 0, 1.4, 0, 0.85, [0.88, 0.8, 0.65], 0.45);
    }

    this.vy -= 27.0 * dt;

    const nextX = clamp(this.x + this.vx * dt, -WORLD_HALF + 28, WORLD_HALF - 28);
    const nextZ = clamp(this.z + this.vz * dt, -WORLD_HALF + 28, WORLD_HALF - 28);
    const nextGround = terrain.getWalkableHeight(nextX, nextZ);

    // Prevent wading into deep ocean without a skiff
    if (nextGround < WATER_LEVEL - 1.35 && !terrain.isOnBridge(nextX, nextZ)) {
      this.vx *= -0.25;
      this.vz *= -0.25;
    } else {
      this.x = nextX;
      this.z = nextZ;
    }

    const floorY = Math.max(WATER_LEVEL - 0.8, terrain.getWalkableHeight(this.x, this.z));
    this.y += this.vy * dt;
    if (this.y <= floorY) {
      this.y = floorY;
      this.vy = 0;
      this.grounded = true;
    } else if (this.y - floorY < 0.35 && this.vy <= 0) {
      this.y = floorY;
      this.vy = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    this.speed = Math.hypot(this.vx, this.vz);
    if (this.speed > 0.45) {
      const targetYaw = Math.atan2(-this.vx, -this.vz);
      this.yaw = lerpAngle(this.yaw, targetYaw, clamp(10 * dt, 0, 1));
    }

    this.lean = lerp(this.lean, clamp(this.speed / 16, 0, 1) * (sprinting ? 0.2 : 0.09), clamp(8 * dt, 0, 1));
    this.walkPhase += this.speed * dt * 1.15;
    this.scarfWave += (2.4 + this.speed * 0.42) * dt;

    if (this.grounded && this.speed > 2.2) {
      this.stepTimer -= dt * (sprinting ? 1.55 : 1.0);
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.34;
        audio?.playFootstep(surface.kind);
        const puffCol = surface.kind === 'water' ? [0.75, 0.92, 0.96] : [0.86, 0.77, 0.62];
        spawnParticle(
          this.x + (Math.random() - 0.5) * 0.4,
          this.y + 0.15,
          this.z + (Math.random() - 0.5) * 0.4,
          -this.vx * 0.15,
          0.9 + Math.random() * 0.5,
          -this.vz * 0.15,
          0.55,
          puffCol,
          0.42
        );
      }
    }
  }
}
