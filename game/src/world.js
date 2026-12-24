// Open-world simulation coordinator: terrain, roads, vehicles, character, quests, camera, and particles.

import { CourierCharacter } from './character.js';
import { createWorldSites } from './landmarks.js';
import { clamp, dist2D, lerp, lerpAngle } from './math.js';
import { ExpeditionQuests } from './quests.js';
import { RoadNetwork } from './roads.js';
import { Terrain, WATER_LEVEL } from './terrain.js';
import { HarborSkiff, TrailRover } from './vehicles.js';

export const FIXED_STEP = 1 / 60;

export class OpenWorld {
  constructor(seed = 7) {
    this.seed = seed;
    this.roads = new RoadNetwork();
    this.terrain = new Terrain(this.roads);
    this.reset(seed);
  }

  reset(seed = this.seed) {
    this.seed = seed;
    this.sites = createWorldSites(this.terrain, seed);
    this.quests = new ExpeditionQuests(this.sites, this.roads);
    const sx = -19, sz = 152, sy = this.terrain.getWalkableHeight(sx, sz);
    this.courier = new CourierCharacter(sx, sy, sz);
    this.courier.yaw = -0.22;
    this.rover = new TrailRover(-8, this.terrain.getWalkableHeight(-8, 143), 143, -0.58);
    this.skiffs = [new HarborSkiff('skiff-east', 202, 308, 1.35), new HarborSkiff('skiff-west', -276, 330, -1.25)];
    this.mode = 'foot'; this.activeSkiff = null; this.elapsed = 0; this.timeOfDay = 0.255;
    this.distanceTraveled = 0; this.particles = []; this.toast = null; this.toastTimer = 0; this.cameraPreset = 0;
    this.camera = { yaw: -0.15, pitch: 0.22, distance: 15, fovRad: (56 * Math.PI) / 180, eye: [sx, sy + 7, sz + 14], target: [sx, sy + 2.6, sz - 12], manualOverride: false };
    this.quests.update(0.016, sx, sz, this.mode, () => {});
    this.snapCamera();
  }

  spawnParticle(x, y, z, vx, vy, vz, size, rgb, life) {
    if (this.particles.length >= 320) this.particles.shift();
    this.particles.push({ x, y, z, vx, vy, vz, size, r: rgb[0], g: rgb[1], b: rgb[2], life, maxLife: life });
  }

  getPlayerPosition() {
    if (this.mode === 'rover') return { x: this.rover.x, y: this.rover.y, z: this.rover.z };
    if (this.mode === 'skiff' && this.activeSkiff) return { x: this.activeSkiff.x, y: this.activeSkiff.y, z: this.activeSkiff.z };
    return { x: this.courier.x, y: this.courier.y, z: this.courier.z };
  }

  getPlayerYaw() {
    return this.mode === 'rover' ? this.rover.yaw : this.mode === 'skiff' && this.activeSkiff ? this.activeSkiff.yaw : this.courier.yaw;
  }

  getPlayerSpeed() {
    return this.mode === 'rover' ? this.rover.speed : this.mode === 'skiff' && this.activeSkiff ? this.activeSkiff.speed : this.courier.speed;
  }

  getEnergyRatio() {
    if (this.mode === 'rover') return this.rover.boostFuel / this.rover.maxBoostFuel;
    if (this.mode === 'skiff' && this.activeSkiff) return this.activeSkiff.boostFuel / this.activeSkiff.maxBoostFuel;
    return this.courier.stamina / this.courier.maxStamina;
  }

  getNearbyInteraction() {
    const pos = this.getPlayerPosition();
    for (const lm of this.sites.landmarks) {
      if (lm.relay && !lm.relay.activated && dist2D(pos.x, pos.z, lm.relay.x, lm.relay.z) < 18) {
        return { kind: 'relay', landmark: lm, label: `Activate ${lm.name} Signal Relay` };
      }
    }
    if (this.mode === 'rover') return { kind: 'exit-rover', label: 'Exit Trail Rover' };
    if (this.mode === 'skiff') {
      const nearShore = this.terrain.getWalkableHeight(pos.x, pos.z) > WATER_LEVEL - 3.6;
      return { kind: 'exit-skiff', nearShore, label: nearShore ? 'Step Ashore from Harbor Skiff' : 'Sail nearer shore or pier to disembark' };
    }
    if (dist2D(pos.x, pos.z, this.rover.x, this.rover.z) < 8.5) return { kind: 'board-rover', label: 'Drive Trail Rover (4x4 Off-Road)' };
    for (const sk of this.skiffs) if (dist2D(pos.x, pos.z, sk.x, sk.z) < 22) return { kind: 'board-skiff', skiff: sk, label: 'Sail Harbor Skiff across Azure Bay' };
    return null;
  }

  performInteract(audio) {
    const action = this.getNearbyInteraction();
    if (!action) return false;
    if (action.kind === 'relay') { this.quests.activateRelay(action.landmark, (e) => this.#handleWorldEvent(e, audio)); return true; }
    if (action.kind === 'board-rover') {
      this.mode = 'rover'; this.activeSkiff = null; audio?.playVehicleToggle();
      this.showToast('VEHICLE ENGAGED', 'Trail Rover 4x4', 'Roads boost top speed; hold Shift for Turbo and Space to drift.');
      return true;
    }
    if (action.kind === 'exit-rover') {
      this.courier.x = this.rover.x - Math.cos(this.rover.yaw) * 3.1;
      this.courier.z = this.rover.z + Math.sin(this.rover.yaw) * 3.1;
      this.courier.y = this.terrain.getWalkableHeight(this.courier.x, this.courier.z);
      this.courier.vx = 0; this.courier.vz = 0; this.courier.yaw = this.rover.yaw; this.mode = 'foot';
      audio?.playVehicleToggle(); return true;
    }
    if (action.kind === 'board-skiff') {
      this.mode = 'skiff'; this.activeSkiff = action.skiff; audio?.playVehicleToggle();
      this.showToast('VESSEL LAUNCHED', 'Harbor Skiff', 'Sail directly across Azure Bay or under Solis River Bridge.');
      return true;
    }
    if (action.kind === 'exit-skiff') {
      const sk = this.activeSkiff;
      let landX = sk.x, landZ = sk.z, bestH = -99;
      for (let r = 4; r <= 28 && bestH <= WATER_LEVEL + 0.4; r += 4) {
        for (let a = 0; a < 16; a += 1) {
          const tx = sk.x + Math.cos((a/16)*Math.PI*2) * r, tz = sk.z + Math.sin((a/16)*Math.PI*2) * r;
          const h = this.terrain.getWalkableHeight(tx, tz);
          if (h > WATER_LEVEL + 0.4 && h > bestH) { bestH = h; landX = tx; landZ = tz; break; }
        }
      }
      if (bestH <= WATER_LEVEL + 0.4) { this.showToast('DEEP WATER', 'Steer Closer to Shore', 'Approach a beach, pier, or riverbank first.'); return false; }
      this.courier.x = landX; this.courier.z = landZ; this.courier.y = bestH;
      this.courier.vx = 0; this.courier.vz = 0; this.mode = 'foot'; this.activeSkiff = null;
      audio?.playVehicleToggle(); return true;
    }
    return false;
  }

  advanceTimeOfDay() { this.timeOfDay = (this.timeOfDay + 0.14) % 1; }
  cycleCameraPreset() { this.cameraPreset = (this.cameraPreset + 1) % 2; }
  showToast(eyebrow, title, sub, duration = 4.2) { this.toast = { eyebrow, title, sub }; this.toastTimer = duration; }

  #handleWorldEvent(evt, audio) {
    if (evt.kind === 'relic') {
      audio?.playRelicPickup();
      if (evt.bonus === 'boost') {
        this.rover.maxBoostFuel += 18; this.rover.boostFuel = this.rover.maxBoostFuel;
        for (const sk of this.skiffs) { sk.maxBoostFuel += 18; sk.boostFuel = sk.maxBoostFuel; }
      } else { this.courier.maxStamina += 18; this.courier.stamina = this.courier.maxStamina; }
    } else if (evt.kind === 'relay') audio?.playRelayActivated();
    this.showToast(evt.eyebrow, evt.title, evt.sub, evt.kind === 'relay' ? 5.2 : 3.8);
  }

  step(dt, input, audio = null) {
    this.elapsed += dt;
    this.timeOfDay = (this.timeOfDay + dt * 0.0022) % 1;
    const prev = this.getPlayerPosition();
    const emit = (x,y,z,vx,vy,vz,s,col,life) => this.spawnParticle(x,y,z,vx,vy,vz,s,col,life);

    if (input.cameraDeltaYaw || input.cameraDeltaPitch) {
      this.camera.yaw += input.cameraDeltaYaw;
      this.camera.pitch = clamp(this.camera.pitch + input.cameraDeltaPitch, -0.06, 0.72);
    }
    if (input.zoomDelta) this.camera.distance = clamp(this.camera.distance + input.zoomDelta, 8, 28);

    if (this.mode === 'foot') {
      this.courier.update(dt, input, this.camera.yaw, this.terrain, audio, emit);
      this.rover.update(dt, input, false, this.terrain, emit);
      for (const sk of this.skiffs) sk.update(dt, input, false, this.terrain, emit);
    } else if (this.mode === 'rover') {
      this.rover.update(dt, input, true, this.terrain, emit);
      this.courier.x = this.rover.x; this.courier.y = this.rover.y + 1.2; this.courier.z = this.rover.z; this.courier.yaw = this.rover.yaw;
      for (const sk of this.skiffs) sk.update(dt, input, false, this.terrain, emit);
    } else {
      this.rover.update(dt, input, false, this.terrain, emit);
      for (const sk of this.skiffs) sk.update(dt, input, sk === this.activeSkiff, this.terrain, emit);
      if (this.activeSkiff) { this.courier.x = this.activeSkiff.x; this.courier.y = this.activeSkiff.y + 1; this.courier.z = this.activeSkiff.z; this.courier.yaw = this.activeSkiff.yaw; }
    }

    const pos = this.getPlayerPosition();
    this.distanceTraveled += dist2D(prev.x, prev.z, pos.x, pos.z);
    this.quests.update(dt, pos.x, pos.z, this.mode, (e) => this.#handleWorldEvent(e, audio));

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
      else { p.x += p.vx*dt; p.y += p.vy*dt; p.z += p.vz*dt; p.vx *= Math.pow(0.25, dt); p.vz *= Math.pow(0.25, dt); }
    }
    if (this.toastTimer > 0 && (this.toastTimer -= dt) <= 0) this.toast = null;

    this.#updateCamera(dt, input);
    const boosting = this.mode === 'rover' ? this.rover.boosting : this.mode === 'skiff' ? !!this.activeSkiff?.boosting : false;
    audio?.updateContinuous(this.mode, this.getPlayerSpeed(), pos.y, boosting);
  }

  #updateCamera(dt, input) {
    if (this.camera.manualOverride) return;
    const pos = this.getPlayerPosition(), speed = this.getPlayerSpeed();
    if (this.mode !== 'foot' && speed > 4.5 && !input.cameraDeltaYaw) {
      this.camera.yaw = lerpAngle(this.camera.yaw, this.getPlayerYaw(), clamp(2.1 * dt, 0, 1));
    }
    const desiredDist = (this.mode === 'foot' ? 11.5 : this.mode === 'rover' ? 16.5 : 18.5) + (this.cameraPreset === 1 ? 6.5 : 0) + clamp(speed * 0.14, 0, 4.5);
    this.camera.distance = lerp(this.camera.distance, desiredDist, clamp(3.2 * dt, 0, 1));
    const p = this.camera.pitch, bx = Math.sin(this.camera.yaw) * Math.cos(p), bz = Math.cos(this.camera.yaw) * Math.cos(p);
    const ex = pos.x + bx * this.camera.distance, ez = pos.z + bz * this.camera.distance;
    const ey = Math.max(Math.max(WATER_LEVEL + 1.2, this.terrain.getWalkableHeight(ex, ez) + 1.8), pos.y + 3 + Math.sin(p) * this.camera.distance);
    const sm = clamp(7.5 * dt, 0, 1), ahead = this.mode === 'foot' ? 10 : 18;
    this.camera.eye[0] = lerp(this.camera.eye[0], ex, sm); this.camera.eye[1] = lerp(this.camera.eye[1], ey, sm); this.camera.eye[2] = lerp(this.camera.eye[2], ez, sm);
    this.camera.target[0] = lerp(this.camera.target[0], pos.x - Math.sin(this.camera.yaw) * ahead, sm);
    this.camera.target[1] = lerp(this.camera.target[1], pos.y + (this.mode === 'foot' ? 3.2 : 3.8), sm);
    this.camera.target[2] = lerp(this.camera.target[2], pos.z - Math.cos(this.camera.yaw) * ahead, sm);
  }

  snapCamera() {
    const pos = this.getPlayerPosition(), p = this.camera.pitch;
    const ex = pos.x + Math.sin(this.camera.yaw) * Math.cos(p) * this.camera.distance;
    const ez = pos.z + Math.cos(this.camera.yaw) * Math.cos(p) * this.camera.distance;
    const ey = Math.max(this.terrain.getWalkableHeight(ex, ez) + 2.2, pos.y + 3.2 + Math.sin(p) * this.camera.distance);
    this.camera.eye = [ex, ey, ez];
    this.camera.target = [pos.x - Math.sin(this.camera.yaw) * 14, pos.y + 3.4, pos.z - Math.cos(this.camera.yaw) * 14];
  }
}
