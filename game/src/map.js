// Cartographic Topographic Atlas & Live Minimap rendered directly from the 3D terrain & road network.

import { clamp } from './math.js';
import { WATER_LEVEL, WORLD_HALF } from './terrain.js';

const BASE_SIZE = 512;

export class WorldAtlasRenderer {
  constructor(terrain, roadNetwork) {
    this.terrain = terrain;
    this.roads = roadNetwork;
    this.baseCanvas = document.createElement('canvas');
    this.baseCanvas.width = BASE_SIZE;
    this.baseCanvas.height = BASE_SIZE;
    this.#bakeTopographicBase();
  }

  worldToBase(x, z) {
    return [((x + WORLD_HALF) / (WORLD_HALF * 2)) * BASE_SIZE, ((z + WORLD_HALF) / (WORLD_HALF * 2)) * BASE_SIZE];
  }

  #bakeTopographicBase() {
    const ctx = this.baseCanvas.getContext('2d');
    const img = ctx.createImageData(BASE_SIZE, BASE_SIZE);
    const data = img.data;
    const sunX = 0.56, sunY = 0.64, sunZ = -0.52;

    for (let py = 0; py < BASE_SIZE; py += 1) {
      const z = -WORLD_HALF + (py / (BASE_SIZE - 1)) * (WORLD_HALF * 2);
      for (let px = 0; px < BASE_SIZE; px += 1) {
        const x = -WORLD_HALF + (px / (BASE_SIZE - 1)) * (WORLD_HALF * 2);
        const h = this.terrain.getGroundHeight(x, z);
        const [nx, ny, nz] = this.terrain.getNormal(x, z, false);
        const roadF = this.terrain.getRoadFactor(x, z);
        const idx = (py * BASE_SIZE + px) * 4;
        if (h <= WATER_LEVEL) {
          const depth = clamp(-h / 9.5, 0, 1), shore = h > -0.75;
          data[idx] = Math.round(shore ? 164 : 32 + (1 - depth) * 46);
          data[idx + 1] = Math.round(shore ? 215 : 88 + (1 - depth) * 84);
          data[idx + 2] = Math.round(shore ? 218 : 138 + (1 - depth) * 58);
        } else {
          const [r, g, b] = this.terrain.getBiomeColor(x, z, h, ny, roadF);
          const shade = clamp(0.62 + (nx * sunX + ny * sunY + nz * sunZ) * 0.45, 0.45, 1.16);
          const contour = Math.abs(((h % 14) + 14) % 14 - 7) < 0.36 ? 0.86 : 1.0;
          data[idx] = Math.min(255, Math.round(r * 255 * shade * contour));
          data[idx + 1] = Math.min(255, Math.round(g * 255 * shade * contour));
          data[idx + 2] = Math.min(255, Math.round(b * 255 * shade * contour));
        }
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const edge of this.roads.edges) {
      ctx.beginPath();
      edge.points.forEach((pt, i) => {
        const [bx, by] = this.worldToBase(pt.x, pt.z);
        if (i === 0) ctx.moveTo(bx, by); else ctx.lineTo(bx, by);
      });
      if (edge.kind === 'sea') {
        ctx.save(); ctx.setLineDash([5, 5]); ctx.strokeStyle = 'rgba(130,238,245,0.72)'; ctx.lineWidth = 1.6; ctx.stroke(); ctx.restore();
      } else {
        ctx.strokeStyle = edge.kind === 'bridge' ? '#3a2b20' : 'rgba(42,31,22,0.55)';
        ctx.lineWidth = edge.kind === 'bridge' ? 5.4 : edge.kind === 'highway' ? 4.4 : 3.2;
        ctx.stroke();
        ctx.strokeStyle = edge.kind === 'bridge' ? '#f2dfb8' : edge.kind === 'highway' ? '#ebdab6' : '#d5b98e';
        ctx.lineWidth = edge.kind === 'bridge' ? 3.2 : edge.kind === 'highway' ? 2.5 : 1.8;
        ctx.stroke();
      }
    }

    ctx.strokeStyle = 'rgba(255,244,214,0.11)'; ctx.lineWidth = 1;
    for (let i = 1; i < 8; i += 1) {
      const p = (i / 8) * BASE_SIZE;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, BASE_SIZE); ctx.moveTo(0, p); ctx.lineTo(BASE_SIZE, p); ctx.stroke();
    }
  }

  renderMinimap(canvas, world) {
    const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
    const focus = world.getPlayerPosition(), viewSpan = 620, scale = w / viewSpan;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0e2538'; ctx.fillRect(0, 0, w, h);

    const srcSpan = (viewSpan / (WORLD_HALF * 2)) * BASE_SIZE;
    const [bx, by] = this.worldToBase(focus.x, focus.z);
    ctx.drawImage(this.baseCanvas, bx - srcSpan * 0.5, by - srcSpan * 0.5, srcSpan, srcSpan, 0, 0, w, h);

    const toMini = (wx, wz) => [w * 0.5 + (wx - focus.x) * scale, h * 0.5 + (wz - focus.z) * scale];
    this.#drawRouteOverlay(ctx, world.quests.activeRoute, toMini, world.elapsed, 3.0);

    for (const lm of world.sites.landmarks) {
      const [mx, my] = toMini(lm.x, lm.z);
      if (mx < -16 || mx > w + 16 || my < -16 || my > h + 16) continue;
      const isDone = lm.relay?.activated, isTgt = world.quests.trackedLandmarkId === lm.id && !world.quests.customPin;
      ctx.beginPath(); ctx.arc(mx, my, isTgt ? 6.0 : 4.4, 0, Math.PI * 2);
      ctx.fillStyle = isDone ? '#49d2c4' : lm.hasRelay ? '#ffd566' : '#f4ead2'; ctx.fill();
      ctx.lineWidth = 1.6; ctx.strokeStyle = '#151922'; ctx.stroke();
      ctx.font = 'bold 9px sans-serif';
      const tw = ctx.measureText(lm.shortName).width;
      const tx = mx + 7 + tw > w - 26 ? Math.max(4, mx - tw - 7) : mx + 7;
      const ty = clamp(my + 3, 14, h - 6);
      ctx.strokeStyle = 'rgba(12,16,22,0.85)'; ctx.lineWidth = 2.6; ctx.strokeText(lm.shortName, tx, ty);
      ctx.fillStyle = '#fff9ea'; ctx.fillText(lm.shortName, tx, ty);
    }

    const [rx, ry] = toMini(world.rover.x, world.rover.z);
    this.#drawVehicleDot(ctx, rx, ry, '#f28c38', 'R');
    for (const sk of world.skiffs) { const [sx, sy] = toMini(sk.x, sk.z); this.#drawVehicleDot(ctx, sx, sy, '#58d2ff', 'S'); }
    if (world.quests.customPin) {
      const [px, py] = toMini(world.quests.customPin.x, world.quests.customPin.z);
      ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fillStyle = '#ff7b47'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    }

    ctx.save(); ctx.translate(w * 0.5, h * 0.5);
    const camAngle = -world.camera.yaw - Math.PI * 0.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 34, camAngle - 0.42, camAngle + 0.42); ctx.closePath();
    ctx.fillStyle = 'rgba(255,224,130,0.22)'; ctx.fill();
    this.#drawPlayerArrow(ctx, -world.getPlayerYaw(), 8);
    ctx.restore();

    ctx.fillStyle = 'rgba(14,18,25,0.82)'; ctx.fillRect(w - 22, 6, 16, 16);
    ctx.fillStyle = '#ffd97d'; ctx.font = 'bold 11px sans-serif'; ctx.fillText('N', w - 18, 18);
  }

  renderFullAtlas(canvas, world) {
    const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#0e1d2c'; ctx.fillRect(0, 0, w, h);
    const mapSize = Math.min(w - 24, h - 24), ox = (w - mapSize) * 0.5, oy = (h - mapSize) * 0.5;
    this.lastAtlasRect = { ox, oy, size: mapSize };

    ctx.drawImage(this.baseCanvas, ox, oy, mapSize, mapSize);
    ctx.strokeStyle = 'rgba(245,185,71,0.55)'; ctx.lineWidth = 2; ctx.strokeRect(ox, oy, mapSize, mapSize);

    const toAtlas = (wx, wz) => [ox + ((wx + WORLD_HALF) / (WORLD_HALF * 2)) * mapSize, oy + ((wz + WORLD_HALF) / (WORLD_HALF * 2)) * mapSize];

    ctx.save(); ctx.font = 'italic 600 12px Georgia,serif'; ctx.fillStyle = 'rgba(255,246,224,0.58)'; ctx.textAlign = 'center';
    for (const [text, lx, lz] of [['AZURE BAY',15,455],['SALT FLATS',-220,215],['TERRACOTTA CANYON',-265,-180],['SOLIS VALLEY',88,28],['HIGHLAND RIDGE',258,-120],['SOLCREST CALDERA',12,-525]]) {
      const [ax, ay] = toAtlas(lx, lz); ctx.fillText(text, ax, ay);
    }
    ctx.restore();

    this.#drawRouteOverlay(ctx, world.quests.activeRoute, toAtlas, world.elapsed, 4.0);

    for (const r of world.sites.relics) {
      const [rx, ry] = toAtlas(r.x, r.z);
      ctx.beginPath(); ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = r.collected ? 'rgba(73,210,196,0.4)' : '#ffe57f'; ctx.fill();
    }
    for (const c of world.sites.cairns) {
      const [cx, cy] = toAtlas(c.x, c.z);
      ctx.fillStyle = c.discovered ? '#49d2c4' : 'rgba(255,164,110,0.85)'; ctx.fillRect(cx - 2.5, cy - 2.5, 5, 5);
    }

    const labelOffsets = {
      crossroads: [10,4,'left'], lighthouse: [0,-13,'center'], windmills: [10,4,'left'],
      viaduct: [10,4,'left'], shipyard: [0,-13,'center'], observatory: [0,-13,'center'], spire: [10,4,'left'],
    };
    ctx.font = 'bold 11px "Segoe UI",sans-serif';
    for (const lm of world.sites.landmarks) {
      const [lx, ly] = toAtlas(lm.x, lm.z), isDone = lm.relay?.activated;
      const isTgt = world.quests.trackedLandmarkId === lm.id && !world.quests.customPin;
      if (isTgt) {
        ctx.beginPath(); ctx.arc(lx, ly, 11 + Math.sin(world.elapsed * 4) * 2.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,217,110,0.85)'; ctx.lineWidth = 2.2; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(lx, ly, 6.2, 0, Math.PI * 2);
      ctx.fillStyle = isDone ? '#49d2c4' : lm.hasRelay ? '#f7b93c' : '#f4ead2'; ctx.fill();
      ctx.strokeStyle = '#141922'; ctx.lineWidth = 2; ctx.stroke();

      const tag = lm.relay ? `${lm.name}${isDone ? ' ✓' : ''}` : lm.name;
      const [dx, dy, align] = labelOffsets[lm.id] || [10, 4, 'left'];
      ctx.textAlign = align; ctx.lineWidth = 3.4; ctx.strokeStyle = 'rgba(13,18,25,0.92)';
      ctx.strokeText(tag, lx + dx, ly + dy);
      ctx.fillStyle = isTgt ? '#ffe082' : '#f6efe2'; ctx.fillText(tag, lx + dx, ly + dy);
    }
    ctx.textAlign = 'start';

    const [rvx, rvy] = toAtlas(world.rover.x, world.rover.z);
    this.#drawVehicleDot(ctx, rvx, rvy, '#f28c38', 'R', 7.5);
    for (const sk of world.skiffs) { const [skx, sky] = toAtlas(sk.x, sk.z); this.#drawVehicleDot(ctx, skx, sky, '#58d2ff', 'S', 7.0); }
    if (world.quests.customPin) {
      const [px, py] = toAtlas(world.quests.customPin.x, world.quests.customPin.z);
      ctx.beginPath(); ctx.arc(px, py, 7.5, 0, Math.PI * 2); ctx.fillStyle = '#ff6d3f'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.2; ctx.stroke();
    }

    const p = world.getPlayerPosition(), [px, py] = toAtlas(p.x, p.z);
    ctx.save(); ctx.translate(px, py); this.#drawPlayerArrow(ctx, -world.getPlayerYaw(), 10); ctx.restore();

    ctx.fillStyle = 'rgba(15,20,28,0.82)'; ctx.fillRect(ox + 12, oy + mapSize - 34, 118, 22);
    ctx.strokeStyle = '#ffd97d'; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(ox + 22, oy + mapSize - 19); ctx.lineTo(ox + 22 + (200 / (WORLD_HALF * 2)) * mapSize, oy + mapSize - 19); ctx.stroke();
    ctx.fillStyle = '#f6efe2'; ctx.font = 'bold 10px sans-serif'; ctx.fillText('200 m', ox + 22, oy + mapSize - 23);
  }

  atlasPixelToWorld(canvas, clientX, clientY) {
    if (!this.lastAtlasRect) return null;
    const rect = canvas.getBoundingClientRect();
    const { ox, oy, size } = this.lastAtlasRect;
    const u = (((clientX - rect.left) / rect.width) * canvas.width - ox) / size;
    const v = (((clientY - rect.top) / rect.height) * canvas.height - oy) / size;
    return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { x: -WORLD_HALF + u * WORLD_HALF * 2, z: -WORLD_HALF + v * WORLD_HALF * 2 } : null;
  }

  #drawPlayerArrow(ctx, angle, size) {
    ctx.rotate(angle);
    ctx.beginPath(); ctx.moveTo(0, -size); ctx.lineTo(size * 0.7, size * 0.7); ctx.lineTo(0, size * 0.32); ctx.lineTo(-size * 0.7, size * 0.7); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.8; ctx.strokeStyle = '#141922'; ctx.stroke();
  }

  #drawRouteOverlay(ctx, route, projectFn, elapsed, lineWidth) {
    if (!route || route.points.length < 2) return;
    ctx.save(); ctx.beginPath();
    route.points.forEach((pt, i) => { const [x, y] = projectFn(pt.x, pt.z); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.strokeStyle = 'rgba(16,20,28,0.72)'; ctx.lineWidth = lineWidth + 2.6; ctx.stroke();
    ctx.setLineDash([8, 6]); ctx.lineDashOffset = -elapsed * 22;
    ctx.strokeStyle = route.seaRoute ? '#5ff0ff' : '#ffd55a'; ctx.lineWidth = lineWidth; ctx.stroke();
    ctx.restore();
  }

  #drawVehicleDot(ctx, x, y, fill, letter, radius = 6.2) {
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = '#141922'; ctx.stroke();
    ctx.fillStyle = '#141922'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(letter, x, y + 0.5); ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  }
}
