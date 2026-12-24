// Editorial HUD controller: compass ribbon, objective card, contextual prompt, mode dock, and Atlas sidebar.

import { dist2D, wrapAngle } from './math.js';

const CARDINALS = [
  [0,'N',true],[45,'NE',false],[90,'E',true],[135,'SE',false],
  [180,'S',true],[225,'SW',false],[270,'W',true],[315,'NW',false],
];
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function formatClock(t) {
  const m = Math.floor(((t + 0.08) % 1) * 1440);
  const phase = t < 0.34 ? 'Golden Morning' : t < 0.64 ? 'High Sun' : t < 0.84 ? 'Amber Dusk' : 'Twilight';
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')} · ${phase}`;
}

export class HudController {
  constructor() {
    const byId = (id) => document.getElementById(id);
    this.el = {
      compass: byId('compass-track'), region: byId('region-name'), clock: byId('clock-readout'),
      relays: byId('relay-count'), title: byId('objective-title'), detail: byId('objective-detail'),
      dist: byId('objective-dist'), relics: byId('relic-count'), cairns: byId('cairn-count'),
      dots: byId('relay-dots'), coords: byId('minimap-coords'), prompt: byId('interact-prompt'),
      promptText: byId('interact-text'), toast: byId('toast-banner'), toastEye: byId('toast-eyebrow'),
      toastTitle: byId('toast-title'), toastSub: byId('toast-sub'), mode: byId('mode-badge'),
      speed: byId('speed-value'), eLabel: byId('energy-label'), eFill: byId('energy-fill'),
      atlasList: byId('atlas-landmark-list'), atlasRoute: byId('atlas-route-info'),
    };
    this.el.dots.innerHTML = Array.from({ length: 5 }, () => '<span class="relay-pip"></span>').join('');
    this.pips = Array.from(this.el.dots.querySelectorAll('.relay-pip'));
  }

  update(world) {
    const pos = world.getPlayerPosition(), target = world.quests.getActiveTarget();
    const relaysDone = world.quests.getRelaysActivatedCount(), e = this.el;
    e.region.textContent = world.terrain.getRegionName(pos.x, pos.z, pos.y);
    e.clock.textContent = formatClock(world.timeOfDay);
    e.relays.textContent = `${relaysDone} / 5 RELAYS`;
    e.title.textContent = target.label;
    e.detail.textContent = target.detail;
    const deg = ((Math.atan2(target.x - pos.x, -(target.z - pos.z)) * 180) / Math.PI + 360) % 360;
    e.dist.textContent = `${Math.round(dist2D(pos.x, pos.z, target.x, target.z))} m ${DIRS[Math.round(deg / 45) % 8]}`;
    e.relics.textContent = `${world.quests.getRelicsCollectedCount()} / ${world.sites.relics.length} Relics`;
    e.cairns.textContent = `${world.quests.getCairnsDiscoveredCount()} / ${world.sites.cairns.length} Vistas`;
    this.pips.forEach((pip, i) => pip.classList.toggle('active', i < relaysDone));
    e.coords.textContent = `${pos.x >= 0 ? 'E' : 'W'} ${Math.round(Math.abs(pos.x))} · ${pos.z <= 0 ? 'N' : 'S'} ${Math.round(Math.abs(pos.z))}`;

    e.speed.textContent = String(Math.round(world.getPlayerSpeed() * 3.6));
    e.mode.className = world.mode === 'rover' ? 'dock-label rover' : world.mode === 'skiff' ? 'dock-label skiff' : 'dock-label';
    e.mode.textContent = world.mode === 'rover' ? 'TRAIL ROVER 4X4' : world.mode === 'skiff' ? 'HARBOR SKIFF' : 'ON FOOT';
    e.eLabel.textContent = world.mode === 'rover' ? 'TURBO' : world.mode === 'skiff' ? 'HYDRO' : 'STAMINA';
    e.eFill.style.width = `${Math.round(world.getEnergyRatio() * 100)}%`;

    const interact = world.getNearbyInteraction();
    const hideExit = interact && (interact.kind === 'exit-rover' || interact.kind === 'exit-skiff') && world.getPlayerSpeed() > 1.5;
    if (interact && !hideExit) { e.promptText.textContent = interact.label; e.prompt.classList.remove('hidden'); }
    else e.prompt.classList.add('hidden');

    if (world.toast) {
      e.toastEye.textContent = world.toast.eyebrow; e.toastTitle.textContent = world.toast.title; e.toastSub.textContent = world.toast.sub;
      e.toast.classList.remove('hidden');
    } else e.toast.classList.add('hidden');

    this.#updateCompass(world, pos, target);
  }

  #updateCompass(world, pos, target) {
    const camHeading = -world.camera.yaw, span = 1.65;
    let html = '';
    for (const [deg, label, major] of CARDINALS) {
      const diff = wrapAngle((deg * Math.PI) / 180 - camHeading);
      if (Math.abs(diff) <= span) html += `<div class="compass-tick${major ? ' cardinal' : ''}" style="left:${(50 + (diff / span) * 50).toFixed(1)}%">${label}</div>`;
    }
    const items = [];
    if (target.isCustom) {
      const diff = wrapAngle(Math.atan2(target.x - pos.x, -(target.z - pos.z)) - camHeading);
      if (Math.abs(diff) <= span * 0.92) items.push({ pct: 50 + (diff / span) * 50, cls: 'compass-marker target', text: `PIN ${Math.round(dist2D(pos.x, pos.z, target.x, target.z))}m`, prio: 0 });
    }
    for (const lm of world.sites.landmarks) {
      if (lm.id === 'crossroads') continue;
      const diff = wrapAngle(Math.atan2(lm.x - pos.x, -(lm.z - pos.z)) - camHeading);
      if (Math.abs(diff) > span * 0.9) continue;
      const isTgt = !target.isCustom && target.landmarkId === lm.id, dist = Math.round(dist2D(pos.x, pos.z, lm.x, lm.z));
      items.push({ pct: 50 + (diff / span) * 50, cls: isTgt ? 'compass-marker target' : lm.relay?.activated ? 'compass-marker done' : 'compass-marker', text: `${lm.shortName} ${dist}m`, prio: isTgt ? 1 : 2 + dist * 0.001 });
    }
    items.sort((a, b) => a.prio - b.prio);
    const placed = [];
    for (const it of items) {
      if (placed.some((p) => Math.abs(p - it.pct) < 20)) continue;
      placed.push(it.pct);
      html += `<div class="${it.cls}" style="left:${it.pct.toFixed(1)}%">${it.text}</div>`;
    }
    this.el.compass.innerHTML = html;
  }

  renderAtlasSidebar(world, onSelectLandmark) {
    const pos = world.getPlayerPosition(), list = this.el.atlasList;
    list.innerHTML = '';
    for (const lm of world.sites.landmarks) {
      const li = document.createElement('li');
      const isTgt = world.quests.trackedLandmarkId === lm.id && !world.quests.customPin;
      li.className = `landmark-row${isTgt ? ' tracked' : ''}`;
      const badge = lm.relay ? (lm.relay.activated ? 'ACTIVE' : 'RELAY') : 'HUB';
      li.innerHTML = `<span><strong>${lm.name}</strong> · ${Math.round(dist2D(pos.x, pos.z, lm.x, lm.z))} m</span><span class="landmark-badge${lm.relay && !lm.relay.activated ? ' pending' : ''}">${badge}</span>`;
      li.addEventListener('click', () => onSelectLandmark(lm.id));
      list.appendChild(li);
    }
    const target = world.quests.getActiveTarget(), route = world.quests.activeRoute;
    const via = route.viaNodes.length > 0 ? route.viaNodes.slice(0, 3).join(' → ') : 'Direct open-terrain bearing';
    this.el.atlasRoute.innerHTML = `<strong>Destination:</strong> ${target.label}<br><strong>Route Distance:</strong> ${Math.round(route.distance)} m (${route.seaRoute ? 'Maritime Lane' : 'Road Network'})<br><strong>Waypoints:</strong> ${via}<br><strong>Progress:</strong> ${world.quests.getRelaysActivatedCount()}/5 Relays · ${world.quests.getRelicsCollectedCount()}/8 Relics`;
  }
}
