// Deterministic screenshot staging (?shot=cover|rover|atlas|vista) running real simulation steps.

import { FIXED_STEP } from './world.js';

const IDLE_INPUT = {
  forward: false, backward: false, left: false, right: false,
  boost: false, jump: false, jumpPressed: false,
  cameraDeltaYaw: 0, cameraDeltaPitch: 0, zoomDelta: 0,
};

export function stageScreenshotScene(shotName, world) {
  world.reset(world.seed);
  const res = { openAtlas: false, hideTitle: true };

  if (shotName === 'cover') {
    // Hero vista from open Crossroads Overlook road: full Courier + 4x4 Trail Rover clearly above bottom dock,
    // sunlit 3D stone highway & Solis Bridge sweeping forward toward Redarch Viaduct, Observatory & Solcrest Spire!
    world.timeOfDay = 0.245;
    world.quests.setTrackedLandmark('spire');
    world.mode = 'foot';
    world.courier.x = -14.5;
    world.courier.z = 146;
    world.courier.y = world.terrain.getWalkableHeight(-14.5, 146);
    world.courier.yaw = -0.35;

    world.rover.x = -5.5;
    world.rover.z = 140.5;
    world.rover.y = world.terrain.getWalkableHeight(-5.5, 140.5);
    world.rover.yaw = -0.62;

    for (let i = 0; i < 40; i += 1) world.step(FIXED_STEP, IDLE_INPUT);

    world.camera.manualOverride = true;
    world.camera.yaw = -0.15;
    world.camera.eye = [-19.5, world.courier.y + 6.8, 162.5];
    world.camera.target = [1.5, world.courier.y + 1.8, 45];
    return res;
  }

  if (shotName === 'rover') {
    // Driving Trail Rover ON the Terracotta Canyon road straight toward towering 5-pillar Redarch Viaduct!
    world.timeOfDay = 0.34;
    world.quests.activateRelay(world.sites.landmarks.find((l) => l.id === 'lighthouse'), () => {});
    world.quests.activateRelay(world.sites.landmarks.find((l) => l.id === 'windmills'), () => {});
    world.quests.setTrackedLandmark('viaduct');
    world.mode = 'rover';

    // Start right on the Windmill Ridge -> Terracotta Gate -> Redarch Viaduct road spline
    world.rover.x = -296;
    world.rover.z = -154;
    world.rover.y = world.terrain.getWalkableHeight(-296, -154);
    // Point NNE along canyon road directly toward Redarch Viaduct (-232, -288): dx=+64, dz=-134 -> yaw = -0.44
    world.rover.yaw = -0.44;
    world.rover.vx = -Math.sin(world.rover.yaw) * 23;
    world.rover.vz = -Math.cos(world.rover.yaw) * 23;

    const driveInput = { ...IDLE_INPUT, forward: true, boost: true };
    for (let i = 0; i < 58; i += 1) world.step(FIXED_STEP, driveInput);
    world.toast = null;

    world.camera.manualOverride = false;
    world.camera.yaw = world.rover.yaw - 0.08;
    world.camera.pitch = 0.17;
    world.camera.distance = 14.5;
    world.snapCamera();
    return res;
  }

  if (shotName === 'atlas') {
    world.timeOfDay = 0.34;
    world.quests.activateRelay(world.sites.landmarks.find((l) => l.id === 'lighthouse'), () => {});
    world.quests.activateRelay(world.sites.landmarks.find((l) => l.id === 'windmills'), () => {});
    world.sites.relics[0].collected = true;
    world.sites.relics[1].collected = true;
    world.sites.cairns[0].discovered = true;
    world.quests.setTrackedLandmark('observatory');
    world.mode = 'rover';
    world.rover.x = 64;
    world.rover.z = 95;
    world.rover.y = world.terrain.getWalkableHeight(64, 95);
    world.rover.yaw = -1.42;
    for (let i = 0; i < 35; i += 1) world.step(FIXED_STEP, IDLE_INPUT);
    world.toast = null;
    world.snapCamera();
    res.openAtlas = true;
    return res;
  }

  if (shotName === 'vista') {
    // Sailing Harbor Skiff across shimmering Azure Bay toward towering Cape Aurelia Lighthouse at golden dusk
    world.timeOfDay = 0.72;
    world.quests.activateRelay(world.sites.landmarks.find((l) => l.id === 'windmills'), () => {});
    world.quests.activateRelay(world.sites.landmarks.find((l) => l.id === 'viaduct'), () => {});
    world.quests.activateRelay(world.sites.landmarks.find((l) => l.id === 'observatory'), () => {});
    world.sites.relics[0].collected = true;
    world.sites.relics[2].collected = true;
    world.sites.relics[4].collected = true;
    world.sites.cairns[1].discovered = true;
    world.sites.cairns[3].discovered = true;
    world.quests.setTrackedLandmark('lighthouse');

    world.mode = 'skiff';
    world.activeSkiff = world.skiffs[0];
    world.activeSkiff.x = 88;
    world.activeSkiff.z = 385;
    world.activeSkiff.yaw = -1.28;
    world.activeSkiff.vx = -Math.sin(world.activeSkiff.yaw) * 19;
    world.activeSkiff.vz = -Math.cos(world.activeSkiff.yaw) * 19;

    const sailInput = { ...IDLE_INPUT, forward: true, boost: true };
    for (let i = 0; i < 55; i += 1) world.step(FIXED_STEP, sailInput);
    world.toast = null;

    world.camera.manualOverride = false;
    world.camera.yaw = world.activeSkiff.yaw + 0.14;
    world.camera.pitch = 0.15;
    world.camera.distance = 16.5;
    world.snapCamera();
    return res;
  }

  return res;
}
