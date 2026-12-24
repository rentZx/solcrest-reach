// Solcrest Reach entry point: initializes WebGL2 renderer, Atlas map, HUD, input, audio, and game loop.

import { Soundscape } from './audio.js';
import { WorldRenderer } from './gl/renderer.js';
import { HudController } from './hud.js';
import { InputController } from './input.js';
import { WorldAtlasRenderer } from './map.js';
import { stageScreenshotScene } from './shots.js';
import { FIXED_STEP, OpenWorld } from './world.js';

function bootstrap() {
  const worldCanvas = document.getElementById('world-canvas');
  const minimapCanvas = document.getElementById('minimap-canvas');
  const atlasCanvas = document.getElementById('atlas-canvas');
  const atlasModal = document.getElementById('atlas-modal');
  const titleOverlay = document.getElementById('title-overlay');
  const victoryOverlay = document.getElementById('victory-overlay');
  const victorySummary = document.getElementById('victory-summary');
  const startBtn = document.getElementById('start-btn');
  const muteBtn = document.getElementById('mute-btn');
  const continueBtn = document.getElementById('continue-btn');
  const restartBtn = document.getElementById('restart-btn');
  const atlasCloseBtn = document.getElementById('atlas-close-btn');
  const atlasClearBtn = document.getElementById('atlas-clear-btn');
  const minimapShell = document.getElementById('minimap-shell');
  const errorFallback = document.getElementById('error-fallback');

  const params = new URLSearchParams(window.location.search);
  const seed = Number(params.get('seed')) || 7;
  const shotName = params.get('shot');

  let world;
  let renderer;
  try {
    world = new OpenWorld(seed);
    renderer = new WorldRenderer(worldCanvas, world.terrain, world.roads);
  } catch (err) {
    errorFallback.textContent = `Unable to start Solcrest Reach: ${err.message}`;
    errorFallback.classList.remove('hidden');
    return;
  }

  const atlas = new WorldAtlasRenderer(world.terrain, world.roads);
  const hud = new HudController();
  const audio = new Soundscape();

  let atlasOpen = false;
  let started = false;
  let paused = false;

  const setAtlasOpen = (open) => {
    atlasOpen = open;
    atlasModal.classList.toggle('hidden', !open);
    if (open) {
      atlas.renderFullAtlas(atlasCanvas, world);
      hud.renderAtlasSidebar(world, (lmId) => {
        world.quests.setTrackedLandmark(lmId);
        world.quests.update(0.016, world.getPlayerPosition().x, world.getPlayerPosition().z, world.mode, () => {});
        atlas.renderFullAtlas(atlasCanvas, world);
        hud.renderAtlasSidebar(world, (id) => world.quests.setTrackedLandmark(id));
      });
    }
  };

  const startGame = () => {
    started = true;
    titleOverlay.classList.add('hidden');
    audio.unlock();
  };

  startBtn.addEventListener('click', startGame);
  muteBtn.addEventListener('click', () => {
    audio.unlock();
    const muted = audio.toggleMute();
    muteBtn.textContent = muted ? 'Audio: Off' : 'Audio: On';
  });
  continueBtn.addEventListener('click', () => {
    victoryOverlay.classList.add('hidden');
    paused = false;
  });
  restartBtn.addEventListener('click', () => {
    victoryOverlay.classList.add('hidden');
    world.reset(seed);
    paused = false;
  });
  atlasCloseBtn.addEventListener('click', () => setAtlasOpen(false));
  atlasClearBtn.addEventListener('click', () => {
    world.quests.clearCustomPin();
    const pos = world.getPlayerPosition();
    world.quests.update(0.016, pos.x, pos.z, world.mode, () => {});
    atlas.renderFullAtlas(atlasCanvas, world);
    hud.renderAtlasSidebar(world, (lmId) => world.quests.setTrackedLandmark(lmId));
  });
  minimapShell.addEventListener('click', () => {
    if (!started) startGame();
    setAtlasOpen(!atlasOpen);
  });

  atlasCanvas.addEventListener('click', (e) => {
    const pt = atlas.atlasPixelToWorld(atlasCanvas, e.clientX, e.clientY);
    if (!pt) return;
    world.quests.setCustomPin(pt.x, pt.z);
    const pos = world.getPlayerPosition();
    world.quests.update(0.016, pos.x, pos.z, world.mode, () => {});
    atlas.renderFullAtlas(atlasCanvas, world);
    hud.renderAtlasSidebar(world, (lmId) => world.quests.setTrackedLandmark(lmId));
  });

  const input = new InputController(worldCanvas, {
    onUserGesture: () => {
      if (started) audio.unlock();
    },
    onInteract: () => {
      if (!started || atlasOpen || paused) return;
      world.performInteract(audio);
    },
    onToggleAtlas: () => {
      if (!started) startGame();
      setAtlasOpen(!atlasOpen);
    },
    onEscape: () => {
      if (atlasOpen) setAtlasOpen(false);
    },
    onCycleTask: () => {
      if (!started) return;
      world.quests.cycleTrackedLandmark();
      const pos = world.getPlayerPosition();
      world.quests.update(0.016, pos.x, pos.z, world.mode, () => {});
    },
    onAdvanceTime: () => {
      if (!started) return;
      world.advanceTimeOfDay();
    },
    onCycleCamera: () => {
      if (!started) return;
      world.cycleCameraPreset();
    },
  });

  const handleResize = () => renderer.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', handleResize);
  handleResize();

  // Deterministic screenshot staging mode (?shot=cover|rover|atlas|vista)
  if (shotName) {
    const staged = stageScreenshotScene(shotName, world);
    started = staged.hideTitle;
    titleOverlay.classList.toggle('hidden', staged.hideTitle);
    renderer.render(world);
    hud.update(world);
    atlas.renderMinimap(minimapCanvas, world);
    if (staged.openAtlas) setAtlasOpen(true);
    window.__SOLCREST_READY = true;
    return;
  }

  // Main real-time 60 Hz fixed-timestep simulation + render loop
  let lastTime = performance.now();
  let accumulator = 0;

  const frame = (now) => {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (!started) {
      // Gentle scenic horizon pan over Crossroads Ridge while title screen is displayed
      world.camera.yaw = -0.18 + Math.sin(now * 0.00022) * 0.28;
      world.elapsed += dt;
      world.snapCamera();
    } else if (!atlasOpen && !paused) {
      accumulator += dt;
      while (accumulator >= FIXED_STEP) {
        const frameIn = input.sampleFrameInput();
        world.step(FIXED_STEP, frameIn, audio);
        accumulator -= FIXED_STEP;
      }
      if (world.quests.completedAll && !world.quests.victoryShown) {
        world.quests.victoryShown = true;
        paused = true;
        const km = (world.distanceTraveled / 1000).toFixed(2);
        victorySummary.textContent =
          `You traveled ${km} km across Solcrest Reach, awakened all 5 Signal Relays, recovered ` +
          `${world.quests.getRelicsCollectedCount()}/${world.sites.relics.length} Supply Relics, and logged ` +
          `${world.quests.getCairnsDiscoveredCount()}/${world.sites.cairns.length} Overlook Vistas.`;
        victoryOverlay.classList.remove('hidden');
      }
    } else {
      input.sampleFrameInput();
      if (atlasOpen) atlas.renderFullAtlas(atlasCanvas, world);
    }

    renderer.render(world);
    hud.update(world);
    atlas.renderMinimap(minimapCanvas, world);
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

bootstrap();
