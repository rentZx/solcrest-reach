// Interconnected spline road network, maritime sea lanes, spatial grid index, and Dijkstra route planner.

import { dist2D, distPointToSegment2D, sampleCatmullRom } from './math.js';

export const ROAD_NODES = {
  crossroads:   { id: 'crossroads',   x: -22,  z: 152, label: 'Crossroads Outpost',  sea: false },
  bridgeWest:   { id: 'bridgeWest',   x: 16,   z: 102, label: 'Solis Bridge West',   sea: false },
  bridgeEast:   { id: 'bridgeEast',   x: 88,   z: 92,  label: 'Solis Bridge East',   sea: false },
  eastFork:     { id: 'eastFork',     x: 165,  z: 118, label: 'Olive Fork',          sea: false },
  harborPier:   { id: 'harborPier',   x: 228,  z: 278, label: 'Aurelia Pier',        sea: false },
  lighthouse:   { id: 'lighthouse',   x: 332,  z: 298, label: 'Cape Aurelia',        sea: false },
  meadowBend:   { id: 'meadowBend',   x: 205,  z: -35, label: 'Cypress Terrace',     sea: false },
  pinePass:     { id: 'pinePass',     x: 278,  z: -140,label: 'Pine Switchback',     sea: false },
  observatory:  { id: 'observatory',  x: 308,  z: -232,label: 'Highland Observatory',sea: false },
  westFork:     { id: 'westFork',     x: -148, z: 112, label: 'Ochre Junction',      sea: false },
  duneBend:     { id: 'duneBend',     x: -242, z: 218, label: 'Salt-Flat Bend',      sea: false },
  shipyard:     { id: 'shipyard',     x: -306, z: 300, label: 'Sunken Shipyard',     sea: false },
  windmills:    { id: 'windmills',    x: -322, z: -12, label: 'Windmill Ridge',      sea: false },
  canyonMouth:  { id: 'canyonMouth',  x: -292, z: -162,label: 'Terracotta Gate',     sea: false },
  viaduct:      { id: 'viaduct',      x: -224, z: -278,label: 'Redarch Viaduct',     sea: false },
  northPass:    { id: 'northPass',    x: -64,  z: -332,label: 'Caldera Pass',        sea: false },
  summitGate:   { id: 'summitGate',   x: 62,   z: -342,label: 'Summit Approach',     sea: false },
  spire:        { id: 'spire',        x: 10,   z: -442,label: 'Solcrest Spire',      sea: false },
  seaEastPier:  { id: 'seaEastPier',  x: 204,  z: 308, label: 'East Harbor Mooring', sea: true },
  seaBayCenter: { id: 'seaBayCenter', x: 8,    z: 385, label: 'Azure Bay Channel',   sea: true },
  seaEstuary:   { id: 'seaEstuary',   x: 42,   z: 215, label: 'Solis River Mouth',   sea: true },
  seaRiverMid:  { id: 'seaRiverMid',  x: 52,   z: 60,  label: 'Under Solis Bridge',  sea: true },
  seaWestCove:  { id: 'seaWestCove',  x: -276, z: 330, label: 'Shipyard Jetty',      sea: true },
};

const RAW_ROADS = [
  ['r-cross-bridge', 'crossroads', 'bridgeWest', 6.4, 'highway', [[-22,152],[-4,128],[16,102]]],
  ['r-bridge-span',  'bridgeWest', 'bridgeEast', 6.0, 'bridge',  [[16,102],[52,97],[88,92]]],
  ['r-bridge-east',  'bridgeEast', 'eastFork',   6.4, 'highway', [[88,92],[128,98],[165,118]]],
  ['r-east-harbor',  'eastFork',   'harborPier', 6.0, 'highway', [[165,118],[198,194],[228,278]]],
  ['r-harbor-light', 'harborPier', 'lighthouse', 5.6, 'highway', [[228,278],[282,286],[332,298]]],
  ['r-east-meadow',  'eastFork',   'meadowBend', 6.2, 'highway', [[165,118],[186,42],[205,-35]]],
  ['r-meadow-pine',  'meadowBend', 'pinePass',   5.8, 'highway', [[205,-35],[242,-92],[278,-140]]],
  ['r-pine-obs',     'pinePass',   'observatory',5.6, 'highway', [[278,-140],[312,-184],[308,-232]]],
  ['r-cross-west',   'crossroads', 'westFork',   6.4, 'highway', [[-22,152],[-86,134],[-148,112]]],
  ['r-west-dune',    'westFork',   'duneBend',   5.8, 'trail',   [[-148,112],[-196,168],[-242,218]]],
  ['r-dune-ship',    'duneBend',   'shipyard',   5.6, 'trail',   [[-242,218],[-278,260],[-306,300]]],
  ['r-west-wind',    'westFork',   'windmills',  6.0, 'highway', [[-148,112],[-238,62],[-322,-12]]],
  ['r-wind-canyon',  'windmills',  'canyonMouth',5.8, 'trail',   [[-322,-12],[-318,-88],[-292,-162]]],
  ['r-canyon-via',   'canyonMouth','viaduct',    5.8, 'trail',   [[-292,-162],[-264,-225],[-224,-278]]],
  ['r-via-north',    'viaduct',    'northPass',  6.0, 'highway', [[-224,-278],[-148,-315],[-64,-332]]],
  ['r-north-summit', 'northPass',  'summitGate', 6.0, 'highway', [[-64,-332],[0,-338],[62,-342]]],
  ['r-summit-obs',   'summitGate', 'observatory',5.8, 'highway', [[62,-342],[192,-305],[308,-232]]],
  ['r-summit-spire', 'summitGate', 'spire',      5.6, 'highway', [[62,-342],[28,-382],[-16,-408],[10,-442]]],
  ['s-east-bay',     'seaEastPier','seaBayCenter',14, 'sea',     [[204,308],[116,368],[8,385]]],
  ['s-bay-west',     'seaBayCenter','seaWestCove',14, 'sea',     [[8,385],[-140,382],[-276,330]]],
  ['s-bay-estuary',  'seaBayCenter','seaEstuary', 12, 'sea',     [[8,385],[32,295],[42,215]]],
  ['s-est-river',    'seaEstuary',  'seaRiverMid',10, 'sea',     [[42,215],[50,140],[52,60]]],
];

const GRID_MIN = -800, GRID_CELLS = 64, CELL_W = 1600 / GRID_CELLS;

export class RoadNetwork {
  constructor() {
    this.edges = [];
    this.adjacency = new Map(Object.keys(ROAD_NODES).map((id) => [id, []]));
    this.grid = Array.from({ length: GRID_CELLS * GRID_CELLS }, () => []);

    for (const [id, from, to, width, kind, pts] of RAW_ROADS) {
      const points = sampleCatmullRom(pts, kind === 'bridge' ? 8 : 12).map(([x, z]) => ({ x, y: 0, z }));
      let length = 0;
      for (let i = 1; i < points.length; i += 1) length += dist2D(points[i - 1].x, points[i - 1].z, points[i].x, points[i].z);
      const edge = { id, from, to, width, kind, length, points };
      this.edges.push(edge);
      this.adjacency.get(from).push({ to, edge, reverse: false });
      this.adjacency.get(to).push({ to: from, edge, reverse: true });
      if (kind !== 'sea') {
        for (let i = 0; i < points.length - 1; i += 1) {
          this.#indexSegment({ a: points[i], b: points[i + 1], width, kind, edge });
        }
      }
    }
  }

  #indexSegment(seg) {
    const pad = seg.width + 16;
    const c0 = Math.max(0, Math.floor((Math.min(seg.a.x, seg.b.x) - pad - GRID_MIN) / CELL_W));
    const c1 = Math.min(GRID_CELLS - 1, Math.floor((Math.max(seg.a.x, seg.b.x) + pad - GRID_MIN) / CELL_W));
    const r0 = Math.max(0, Math.floor((Math.min(seg.a.z, seg.b.z) - pad - GRID_MIN) / CELL_W));
    const r1 = Math.min(GRID_CELLS - 1, Math.floor((Math.max(seg.a.z, seg.b.z) + pad - GRID_MIN) / CELL_W));
    for (let r = r0; r <= r1; r += 1) for (let c = c0; c <= c1; c += 1) this.grid[r * GRID_CELLS + c].push(seg);
  }

  bakeElevations(rawHeightFn, bridgeDeckHeight = 5.4) {
    for (const edge of this.edges) {
      if (edge.kind === 'sea') { for (const p of edge.points) p.y = 0.2; continue; }
      for (let i = 0; i < edge.points.length; i += 1) {
        const p = edge.points[i];
        p.y = edge.kind === 'bridge'
          ? bridgeDeckHeight + Math.sin((i / (edge.points.length - 1)) * Math.PI) * 1.1
          : Math.max(1.5, rawHeightFn(p.x, p.z));
      }
      if (edge.kind !== 'bridge') {
        for (let pass = 0; pass < 4; pass += 1) {
          for (let i = 1; i < edge.points.length - 1; i += 1) {
            edge.points[i].y = edge.points[i - 1].y * 0.25 + edge.points[i].y * 0.5 + edge.points[i + 1].y * 0.25;
          }
        }
      }
    }
    for (const [nodeId, links] of this.adjacency.entries()) {
      if (ROAD_NODES[nodeId].sea) continue;
      let sum = 0, count = 0, bridgeH = null;
      for (const link of links) {
        const pt = link.reverse ? link.edge.points[link.edge.points.length - 1] : link.edge.points[0];
        if (link.edge.kind === 'bridge') bridgeH = pt.y;
        sum += pt.y; count += 1;
      }
      const targetY = bridgeH !== null ? bridgeH : sum / Math.max(1, count);
      for (const link of links) {
        const pt = link.reverse ? link.edge.points[link.edge.points.length - 1] : link.edge.points[0];
        pt.y = targetY;
      }
    }
  }

  queryRoadAt(x, z) {
    const col = Math.floor((x - GRID_MIN) / CELL_W), row = Math.floor((z - GRID_MIN) / CELL_W);
    if (col < 0 || col >= GRID_CELLS || row < 0 || row >= GRID_CELLS) return null;
    const bucket = this.grid[row * GRID_CELLS + col];
    let bestDist = Infinity, bestSeg = null, bestT = 0;
    for (let i = 0; i < bucket.length; i += 1) {
      const seg = bucket[i];
      const hit = distPointToSegment2D(x, z, seg.a.x, seg.a.z, seg.b.x, seg.b.z);
      if (hit.dist < bestDist) { bestDist = hit.dist; bestSeg = seg; bestT = hit.t; }
    }
    if (!bestSeg || bestDist > bestSeg.width + 13) return null;
    return { dist: bestDist, width: bestSeg.width, kind: bestSeg.kind, roadY: bestSeg.a.y + (bestSeg.b.y - bestSeg.a.y) * bestT };
  }

  findNearestNode(x, z, seaOnly = false) {
    let bestId = null, bestD = Infinity;
    for (const node of Object.values(ROAD_NODES)) {
      if (node.sea !== seaOnly) continue;
      const d = dist2D(x, z, node.x, node.z);
      if (d < bestD) { bestD = d; bestId = node.id; }
    }
    return { id: bestId, dist: bestD };
  }

  computeRoute(fromX, fromZ, toX, toZ, mode = 'land') {
    const seaMode = mode === 'skiff';
    const directDist = dist2D(fromX, fromZ, toX, toZ);
    const fallback = { points: [{ x: fromX, z: fromZ }, { x: toX, z: toZ }], distance: directDist, viaNodes: [], seaRoute: seaMode };
    if (directDist < 55) return fallback;

    const startPick = this.findNearestNode(fromX, fromZ, seaMode);
    const endPick = this.findNearestNode(toX, toZ, seaMode);
    if (!startPick.id || !endPick.id || startPick.id === endPick.id) return fallback;

    const dist = new Map(), prev = new Map(), unvisited = new Set();
    for (const id of Object.keys(ROAD_NODES)) {
      if (ROAD_NODES[id].sea === seaMode) { dist.set(id, Infinity); unvisited.add(id); }
    }
    dist.set(startPick.id, 0);

    while (unvisited.size > 0) {
      let cur = null, curDist = Infinity;
      for (const id of unvisited) { const d = dist.get(id); if (d < curDist) { curDist = d; cur = id; } }
      if (cur === null || cur === endPick.id) break;
      unvisited.delete(cur);
      for (const link of this.adjacency.get(cur) || []) {
        if (!unvisited.has(link.to)) continue;
        const alt = curDist + link.edge.length * (link.edge.kind === 'trail' ? 1.06 : 1.0);
        if (alt < dist.get(link.to)) { dist.set(link.to, alt); prev.set(link.to, { from: cur, link }); }
      }
    }
    if (!prev.has(endPick.id)) return fallback;

    const chain = [];
    for (let walk = endPick.id; walk !== startPick.id && prev.has(walk); ) {
      const step = prev.get(walk);
      chain.push(step.link);
      walk = step.from;
    }
    chain.reverse();

    const polyline = [{ x: fromX, z: fromZ }];
    const viaNodes = [];
    for (const link of chain) {
      const pts = link.edge.points;
      if (link.reverse) for (let i = pts.length - 1; i >= 0; i -= 1) polyline.push({ x: pts[i].x, z: pts[i].z });
      else for (let i = 0; i < pts.length; i += 1) polyline.push({ x: pts[i].x, z: pts[i].z });
      viaNodes.push(ROAD_NODES[link.to].label);
    }
    polyline.push({ x: toX, z: toZ });

    let totalLen = 0;
    for (let i = 1; i < polyline.length; i += 1) totalLen += dist2D(polyline[i - 1].x, polyline[i - 1].z, polyline[i].x, polyline[i].z);
    return totalLen > directDist * 2.4 && directDist < 180 ? fallback : { points: polyline, distance: totalLen, viaNodes, seaRoute: seaMode };
  }
}
