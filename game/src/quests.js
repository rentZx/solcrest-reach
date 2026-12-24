// Expedition objectives, Signal Relay network progression, custom waypoints, and dynamic route updates.

import { dist2D } from './math.js';

const RELAY_ORDER = ['lighthouse', 'windmills', 'viaduct', 'observatory', 'spire'];

export class ExpeditionQuests {
  constructor(sites, roadNetwork) {
    this.sites = sites;
    this.roads = roadNetwork;
    this.customPin = null;
    this.trackedLandmarkId = 'lighthouse';
    this.activeRoute = { points: [], distance: 0, viaNodes: [], seaRoute: false };
    this.routeRefreshTimer = 0;
    this.completedAll = false;
    this.victoryShown = false;
  }

  getRelaysActivatedCount() {
    let n = 0;
    for (const lm of this.sites.landmarks) {
      if (lm.relay?.activated) n += 1;
    }
    return n;
  }

  getRelicsCollectedCount() {
    let n = 0;
    for (const r of this.sites.relics) if (r.collected) n += 1;
    return n;
  }

  getCairnsDiscoveredCount() {
    let n = 0;
    for (const c of this.sites.cairns) if (c.discovered) n += 1;
    return n;
  }

  getNextPendingLandmark() {
    for (const id of RELAY_ORDER) {
      const lm = this.sites.landmarks.find((item) => item.id === id);
      if (lm?.relay && !lm.relay.activated) return lm;
    }
    return this.sites.landmarks.find((item) => item.id === 'spire');
  }

  getActiveTarget() {
    if (this.customPin) {
      return {
        label: 'Custom Atlas Waypoint',
        detail: 'Follow the plotted golden route to your pinned coordinates.',
        x: this.customPin.x,
        z: this.customPin.z,
        isCustom: true,
        landmarkId: null,
      };
    }

    const chosen = this.sites.landmarks.find((l) => l.id === this.trackedLandmarkId) || this.getNextPendingLandmark();
    if (chosen.relay && !chosen.relay.activated) {
      const idx = this.getRelaysActivatedCount();
      const suffix = chosen.id === 'spire' && idx < 4
        ? 'Tip: Activate the four outer relays or climb directly to Solcrest Spire.'
        : 'Travel by road, off-road dunes, or Azure Bay Skiff and press E at the relay spire.';
      return {
        label: `Activate ${chosen.name} Relay`,
        detail: `${chosen.description} ${suffix}`,
        x: chosen.relay.x,
        z: chosen.relay.z,
        isCustom: false,
        landmarkId: chosen.id,
      };
    }

    return {
      label: this.completedAll ? 'Solcrest Reach Restored — Free Roam' : `Explore ${chosen.name}`,
      detail: this.completedAll
        ? 'All 5 Signal Relays resonate across the valley. Hunt remaining relics & vistas or chart new routes.'
        : chosen.description,
      x: chosen.x,
      z: chosen.z,
      isCustom: false,
      landmarkId: chosen.id,
    };
  }

  setTrackedLandmark(landmarkId) {
    this.customPin = null;
    this.trackedLandmarkId = landmarkId;
    this.routeRefreshTimer = 0;
  }

  setCustomPin(x, z) {
    this.customPin = { x, z };
    this.routeRefreshTimer = 0;
  }

  clearCustomPin() {
    this.customPin = null;
    const next = this.getNextPendingLandmark();
    if (next) this.trackedLandmarkId = next.id;
    this.routeRefreshTimer = 0;
  }

  cycleTrackedLandmark() {
    this.customPin = null;
    const pending = RELAY_ORDER.filter((id) => {
      const lm = this.sites.landmarks.find((item) => item.id === id);
      return lm?.relay && !lm.relay.activated;
    });
    const pool = pending.length > 0 ? pending : this.sites.landmarks.map((l) => l.id);
    const curIdx = pool.indexOf(this.trackedLandmarkId);
    this.trackedLandmarkId = pool[(curIdx + 1) % pool.length];
    this.routeRefreshTimer = 0;
  }

  update(dt, playerX, playerZ, mode, onEvent) {
    // Auto-discover landmarks on approach
    for (const lm of this.sites.landmarks) {
      if (!lm.discovered && dist2D(playerX, playerZ, lm.x, lm.z) < 62) {
        lm.discovered = true;
        onEvent({
          kind: 'landmark',
          eyebrow: 'LANDMARK DISCOVERED',
          title: lm.name,
          sub: lm.description,
        });
      }
      if (lm.relay?.activated && lm.relay.animProgress < 1) {
        lm.relay.animProgress = Math.min(1, lm.relay.animProgress + dt * 0.85);
      }
    }

    // Collect Supply Relics on proximity
    for (const relic of this.sites.relics) {
      if (!relic.collected && dist2D(playerX, playerZ, relic.x, relic.z) < 5.5) {
        relic.collected = true;
        onEvent({
          kind: 'relic',
          bonus: relic.bonus,
          eyebrow: 'SUPPLY RELIC RECOVERED',
          title: relic.name,
          sub: relic.bonus === 'boost'
            ? 'Rover & Skiff Turbo Tank capacity permanently increased (+18%).'
            : 'Courier Sprint Stamina permanently increased (+18%).',
        });
      }
    }

    // Discover Scenic Overlook Cairns
    for (const cairn of this.sites.cairns) {
      if (!cairn.discovered && dist2D(playerX, playerZ, cairn.x, cairn.z) < 9.5) {
        cairn.discovered = true;
        onEvent({
          kind: 'cairn',
          eyebrow: 'OVERLOOK VISTA LOGGED',
          title: cairn.name,
          sub: cairn.note,
        });
      }
    }

    // Clear custom pin once arrived
    if (this.customPin && dist2D(playerX, playerZ, this.customPin.x, this.customPin.z) < 16) {
      this.clearCustomPin();
      onEvent({
        kind: 'pin',
        eyebrow: 'WAYPOINT REACHED',
        title: 'Arrived at Custom Pin',
        sub: 'Route compass returned to your active Expedition Relay.',
      });
    }

    // Periodically recompute active road/sea route
    this.routeRefreshTimer -= dt;
    if (this.routeRefreshTimer <= 0) {
      this.routeRefreshTimer = 0.45;
      const target = this.getActiveTarget();
      this.activeRoute = this.roads.computeRoute(
        playerX,
        playerZ,
        target.x,
        target.z,
        mode === 'skiff' ? 'skiff' : 'land'
      );
    }
  }

  activateRelay(landmark, onEvent) {
    if (!landmark?.relay || landmark.relay.activated) return false;
    landmark.relay.activated = true;
    landmark.discovered = true;
    const count = this.getRelaysActivatedCount();
    const next = this.getNextPendingLandmark();
    if (next && !next.relay.activated) {
      this.trackedLandmarkId = next.id;
      this.customPin = null;
      this.routeRefreshTimer = 0;
    }
    if (count >= 5) {
      this.completedAll = true;
    }
    onEvent({
      kind: 'relay',
      count,
      eyebrow: `SIGNAL RELAY ${count} / 5 AWAKENED`,
      title: landmark.name,
      sub: count >= 5
        ? 'All five spires now resonate across Solcrest Reach!'
        : `Golden beam linked. Next recommended route: ${next?.name ?? 'Solcrest Spire'}.`,
    });
    return true;
  }
}
