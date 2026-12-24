// Multi-biome heightfield, Solis River estuary, Azure Bay, carved drivable roads, and biome classification.

import { clamp, dist2D, distPointToSegment2D, fbm2D, lerp, ridgeNoise2D, smoothstep } from './math.js';

export const WORLD_HALF = 760;
export const WATER_LEVEL = 0.0;
export const BRIDGE_DECK_Y = 5.4;

const RIVER_POINTS = [[54,-270],[50,-145],[44,-20],[52,96],[44,195],[26,290]];
const TERRACES = [
  [-22,152,30,52,17], [342,308,28,65,24], [224,282,16,30,1.4], [-332,-15,34,72,31],
  [-232,-288,32,64,42], [-312,308,26,46,2], [318,-242,30,70,62], [10,-458,34,85,84],
];

function riverDistance(x, z) {
  let minD = Infinity, alongT = 0;
  for (let i = 0; i < RIVER_POINTS.length - 1; i += 1) {
    const a = RIVER_POINTS[i], b = RIVER_POINTS[i + 1];
    const hit = distPointToSegment2D(x, z, a[0], a[1], b[0], b[1]);
    if (hit.dist < minD) { minD = hit.dist; alongT = (i + hit.t) / (RIVER_POINTS.length - 1); }
  }
  return { dist: minD, t: alongT };
}

export function computeRawBaseHeight(x, z) {
  const northSlope = smoothstep(320, -490, z) * 52;
  const macroHills = (fbm2D(x*0.0022 + 11.4, z*0.0022 + 5.7, 4) - 0.42) * 44;
  const detail = (fbm2D(x*0.009 + 3.1, z*0.009 - 7.3, 3) - 0.5) * 9.5;
  const summit = Math.exp(-((x-10)**2/46000 + (z+465)**2/34000)) * 68;
  const highland = Math.exp(-((x-325)**2/48000 + (z+245)**2/48000)) * 52;
  const canyon = Math.exp(-((x+255)**2/58000 + (z+270)**2/46000)) * (26 + ridgeNoise2D(x*0.0085, z*0.0085, 3) * 28);
  const windmill = Math.exp(-((x+345)**2/42000 + (z+15)**2/50000)) * 28;
  const cape = Math.exp(-((x-365)**2/32000 + (z-315)**2/28000)) * 34;
  const saltMask = Math.exp(-((x+225)**2/26000 + (z-220)**2/22000));
  const rim = (smoothstep(490, 720, x) * 62 + smoothstep(-490, -720, x) * 62) * smoothstep(380, 120, z) + smoothstep(-510, -730, z) * 78;

  let h = 8 + northSlope + macroHills + detail + summit + highland + canyon + windmill + cape + rim;
  h = lerp(h, 4.2 + (fbm2D(x*0.02, z*0.02, 2) - 0.5) * 1.4, saltMask * 0.72);

  const coastalCut = Math.max(smoothstep(325, 165, Math.hypot((x - 5) * 0.78, z - 445)), smoothstep(375, 540, z));
  const capeKeep = Math.max(Math.exp(-((x-348)**2/22000 + (z-312)**2/19000)), Math.exp(-((x+328)**2/16000 + (z-314)**2/15000)));
  h = lerp(h, -9.5, clamp(coastalCut - capeKeep * 0.92, 0, 1));

  const rv = riverDistance(x, z), rw = lerp(13, 28, rv.t);
  const riverCut = smoothstep(rw + 16, rw * 0.52, rv.dist);
  if (riverCut > 0.001) h = lerp(h, Math.min(h, lerp(5.0, -4.4, smoothstep(0, 0.35, rv.t))), riverCut);

  for (const [tx, tz, tr, tb, ty] of TERRACES) {
    const d = dist2D(x, z, tx, tz);
    if (d < tr + tb) h = lerp(h, ty, smoothstep(tr + tb, tr, d) * 0.92);
  }
  return h;
}

export class Terrain {
  constructor(roadNetwork) {
    this.roads = roadNetwork;
    this.roads.bakeElevations((x, z) => computeRawBaseHeight(x, z), BRIDGE_DECK_Y);
  }

  getGroundHeight(x, z) {
    let h = computeRawBaseHeight(x, z);
    const road = this.roads.queryRoadAt(x, z);
    if (road && road.kind !== 'bridge') h = lerp(h, road.roadY, smoothstep(road.width + 11, road.width * 0.72, road.dist));
    return h;
  }

  getWalkableHeight(x, z) {
    const g = this.getGroundHeight(x, z), road = this.roads.queryRoadAt(x, z);
    return road && road.kind === 'bridge' && road.dist <= road.width * 0.92 ? Math.max(g, road.roadY) : g;
  }

  isOnBridge(x, z) {
    const road = this.roads.queryRoadAt(x, z);
    return !!(road && road.kind === 'bridge' && road.dist <= road.width * 0.92);
  }

  getNormal(x, z, useWalkable = false) {
    const e = 1.4, fn = useWalkable ? (a, b) => this.getWalkableHeight(a, b) : (a, b) => this.getGroundHeight(a, b);
    const nx = fn(x - e, z) - fn(x + e, z), ny = 2 * e, nz = fn(x, z - e) - fn(x, z + e);
    const len = Math.hypot(nx, ny, nz) || 1;
    return [nx / len, ny / len, nz / len];
  }

  getRoadFactor(x, z) {
    const road = this.roads.queryRoadAt(x, z);
    return !road || road.kind === 'bridge' ? 0 : smoothstep(road.width * 0.98, road.width * 0.56, road.dist);
  }

  getSurfaceInfo(x, z) {
    const h = this.getWalkableHeight(x, z), onBridge = this.isOnBridge(x, z);
    const roadFactor = onBridge ? 1 : this.getRoadFactor(x, z), [, ny] = this.getNormal(x, z, true);
    const region = this.getRegionName(x, z, h);
    if (h <= WATER_LEVEL + 0.12 && !onBridge) return { kind: 'water', roadFactor: 0, grip: 0.4, region };
    if (roadFactor > 0.55) return { kind: 'road', roadFactor, grip: 1.24, region };
    if (ny < 0.78) return { kind: 'rock', roadFactor: 0, grip: 0.72, region };
    if (x < -120 && z > 110) return { kind: 'sand', roadFactor: 0, grip: 1.02, region: 'Sunlit Salt Flats' };
    if (x < -130 && z < -120) return { kind: 'canyon', roadFactor: 0, grip: 0.92, region: 'Terracotta Canyon' };
    return { kind: h > 54 ? 'highland' : 'grass', roadFactor: 0, grip: h > 54 ? 0.88 : 0.96, region };
  }

  getRegionName(x, z, h = this.getWalkableHeight(x, z)) {
    if (this.getGroundHeight(x, z) < WATER_LEVEL - 0.1 && !this.isOnBridge(x, z)) {
      return z > 235 ? 'Azure Bay' : 'Solis River Estuary';
    }
    if (dist2D(x, z, 10, -458) < 135 || h > 72) return 'Solcrest Summit';
    if (dist2D(x, z, 342, 308) < 120) return 'Cape Aurelia Headland';
    if (dist2D(x, z, 318, -242) < 155 || (x > 175 && z < -90)) return 'Highland Pine Ridge';
    if (dist2D(x, z, -232, -288) < 165 || (x < -140 && z < -135)) return 'Terracotta Canyon';
    if (dist2D(x, z, -332, -15) < 135) return 'Windmill Ridge';
    if (x < -130 && z > 135) return 'Sunlit Dunes & Salt Flats';
    return dist2D(x, z, -22, 152) < 95 ? 'Crossroads Ridge' : 'Verdant Solis Valley';
  }

  getBiomeColor(x, z, h, ny, roadFactor) {
    if (h < -0.3) {
      const d = smoothstep(-0.3, -9.0, h);
      return [lerp(0.22, 0.08, d), lerp(0.56, 0.24, d), lerp(0.62, 0.38, d)];
    }
    const n = fbm2D(x*0.015 + 4.2, z*0.015 - 2.9, 2);
    let r = lerp(0.43, 0.56, n), g = lerp(0.61, 0.64, n), b = lerp(0.35, 0.37, n);
    const mixTo = (c, w) => { r = lerp(r, c[0], w); g = lerp(g, c[1], w); b = lerp(b, c[2], w); };

    mixTo([0.87, 0.77, 0.56], smoothstep(4.2, 0.6, h));
    const sw = smoothstep(-70, -210, x) * smoothstep(70, 210, z);
    const salt = Math.exp(-((x+225)**2/24000 + (z-220)**2/22000));
    mixTo([lerp(0.87,0.91,salt), lerp(0.77,0.86,salt), lerp(0.56,0.76,salt)], sw * 0.92);
    mixTo([0.76, 0.42, 0.28], smoothstep(-80, -220, x) * smoothstep(-40, -180, z) * 0.9);
    mixTo([0.27, 0.45, 0.32], smoothstep(115, 250, x) * smoothstep(-20, -165, z) * 0.85);
    mixTo([0.58, 0.53, 0.47], smoothstep(56, 82, h) * 0.88);
    mixTo(x < -90 && z < -60 ? [0.72, 0.34, 0.22] : [0.64, 0.43, 0.33], smoothstep(0.86, 0.64, ny) * 0.86);
    if (roadFactor > 0.01) mixTo([0.82, 0.74, 0.59], roadFactor * 0.92);
    return [r, g, b];
  }
}
