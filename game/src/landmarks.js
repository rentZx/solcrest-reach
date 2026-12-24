// Landmark catalog, 5 Signal Relays, 8 Supply Relics, 6 Overlook Cairns, and procedural world props.

import { createRng, dist2D } from './math.js';
import { WATER_LEVEL, WORLD_HALF } from './terrain.js';

export const LANDMARK_DEFS = [
  {
    id: 'crossroads',
    name: 'Crossroads Outpost',
    shortName: 'Outpost',
    x: -22,
    z: 152,
    kind: 'outpost',
    hasRelay: false,
    description: 'Central courier pavilion overlooking Solis Valley and the Trail Rover bay.',
  },
  {
    id: 'lighthouse',
    name: 'Cape Aurelia Lighthouse',
    shortName: 'Lighthouse',
    x: 342,
    z: 308,
    kind: 'lighthouse',
    hasRelay: true,
    relayIndex: 0,
    relayPos: [324, 296],
    description: 'Crimson-banded coastal beacon guarding Azure Bay and Aurelia Pier.',
  },
  {
    id: 'windmills',
    name: 'Windmill Ridge',
    shortName: 'Windmills',
    x: -332,
    z: -15,
    kind: 'windmills',
    hasRelay: true,
    relayIndex: 1,
    relayPos: [-314, -10],
    description: 'Four sail-bladed wind turbines harnessing western dune updrafts.',
  },
  {
    id: 'viaduct',
    name: 'Redarch Viaduct',
    shortName: 'Viaduct',
    x: -232,
    z: -288,
    kind: 'viaduct',
    hasRelay: true,
    relayIndex: 2,
    relayPos: [-214, -274],
    description: 'Ancient triple-arched terracotta aqueduct spanning the canyon gorge.',
  },
  {
    id: 'shipyard',
    name: 'Sunken Shipyard',
    shortName: 'Shipyard',
    x: -312,
    z: 308,
    kind: 'shipyard',
    hasRelay: false,
    description: 'Weathered timber drydock and gantry crane linking the Salt Flats to Azure Bay.',
  },
  {
    id: 'observatory',
    name: 'Highland Observatory',
    shortName: 'Observatory',
    x: 318,
    z: -242,
    kind: 'observatory',
    hasRelay: true,
    relayIndex: 3,
    relayPos: [302, -228],
    description: 'Brass-domed alpine astrolabe perched high above the pine switchbacks.',
  },
  {
    id: 'spire',
    name: 'Solcrest Spire',
    shortName: 'Solcrest Spire',
    x: 10,
    z: -458,
    kind: 'spire',
    hasRelay: true,
    relayIndex: 4,
    relayPos: [10, -438],
    description: 'Monumental fluted solar monolith crowning the caldera summit.',
  },
];

const RELIC_COORDS = [
  { id: 'relic-1', name: 'Bridge Arch Casket',      x: 56,   z: 62,   bonus: 'stamina' },
  { id: 'relic-2', name: 'Aurelia Tide Vault',      x: 278,  z: 332,  bonus: 'boost' },
  { id: 'relic-3', name: 'Salt-Pan Compass Core',   x: -215, z: 245,  bonus: 'boost' },
  { id: 'relic-4', name: 'Shipyard Crane Cache',    x: -338, z: 282,  bonus: 'stamina' },
  { id: 'relic-5', name: 'Millwright Capacitor',    x: -358, z: 32,   bonus: 'boost' },
  { id: 'relic-6', name: 'Sandstone Span Relic',    x: -262, z: -245, bonus: 'stamina' },
  { id: 'relic-7', name: 'Granite Pine Cell',       x: 256,  z: -182, bonus: 'boost' },
  { id: 'relic-8', name: 'Caldera Crown Shard',     x: -48,  z: -412, bonus: 'stamina' },
];

const CAIRN_COORDS = [
  { id: 'cairn-1', name: 'Valley Overlook',   x: 26,   z: 142,  note: 'Unbroken sightline from Solis Bridge to the northern Spire.' },
  { id: 'cairn-2', name: 'Bay Cliff Cairn',   x: 312,  z: 344,  note: 'Harbor Skiffs cut straight across Azure Bay in under half the road distance.' },
  { id: 'cairn-3', name: 'Dune Mirage Post',  x: -248, z: 162,  note: 'Hard-packed salt crust lets the Trail Rover reach full turbo velocity.' },
  { id: 'cairn-4', name: 'Canyon Rim Marker', x: -275, z: -195, note: 'Redarch arches once carried snowmelt from the caldera to the mills.' },
  { id: 'cairn-5', name: 'Timberline Vista',  x: 284,  z: -215, note: 'From the alpine ridge all seven landmarks align across the basin.' },
  { id: 'cairn-6', name: 'Summit Threshold',  x: 38,   z: -395, note: 'When all five Signal Relays awaken, Solcrest Spire rings across the coast.' },
];

export const SIGNPOST_COORDS = [
  { x: -12,  z: 140, yaw: 0.45 },
  { x: 158,  z: 112, yaw: 1.15 },
  { x: -142, z: 106, yaw: -0.75 },
  { x: 56,   z: -334,yaw: 0.2 },
  { x: 222,  z: 270, yaw: 1.5 },
];

export function createWorldSites(terrain, seed = 7) {
  const landmarks = LANDMARK_DEFS.map((def) => {
    const y = terrain.getWalkableHeight(def.x, def.z);
    const relay = def.hasRelay
      ? {
          id: `relay-${def.id}`,
          landmarkId: def.id,
          name: `${def.name} Relay`,
          index: def.relayIndex,
          x: def.relayPos[0],
          z: def.relayPos[1],
          y: terrain.getWalkableHeight(def.relayPos[0], def.relayPos[1]),
          activated: false,
          animProgress: 0,
        }
      : null;
    return {
      ...def,
      y,
      discovered: def.id === 'crossroads',
      relay,
    };
  });

  const relics = RELIC_COORDS.map((r) => ({
    ...r,
    y: terrain.getWalkableHeight(r.x, r.z),
    collected: false,
  }));

  const cairns = CAIRN_COORDS.map((c) => ({
    ...c,
    y: terrain.getWalkableHeight(c.x, c.z),
    discovered: false,
  }));

  // Procedurally scatter stylized cypress trees, alpine pines, desert boulders, and shoreline piers
  const rng = createRng(seed * 131 + 17);
  const trees = [];
  const rocks = [];

  for (let i = 0; i < 620; i += 1) {
    const x = (rng() * 2 - 1) * (WORLD_HALF - 90);
    const z = (rng() * 2 - 1) * (WORLD_HALF - 90);
    const h = terrain.getGroundHeight(x, z);
    if (h < WATER_LEVEL + 2.2 || h > 72) continue;
    if (terrain.getRoadFactor(x, z) > 0.08) continue;
    const [, ny] = terrain.getNormal(x, z);
    if (ny < 0.84) continue;

    let nearLandmark = false;
    for (const lm of landmarks) {
      if (dist2D(x, z, lm.x, lm.z) < 42) {
        nearLandmark = true;
        break;
      }
    }
    if (nearLandmark) continue;

    // Keep southwest salt flats mostly open and airy
    const inSaltFlat = x < -140 && z > 125;
    if (inSaltFlat && rng() > 0.14) continue;

    const inHighland = x > 110 && z < -40;
    const inCanyon = x < -120 && z < -90;
    const style = inHighland ? 'pine' : inCanyon ? 'scrub' : 'cypress';
    const scale = 0.8 + rng() * 0.95;
    trees.push({ x, y: h, z, style, scale, yaw: rng() * Math.PI * 2 });
  }

  for (let i = 0; i < 340; i += 1) {
    const x = (rng() * 2 - 1) * (WORLD_HALF - 70);
    const z = (rng() * 2 - 1) * (WORLD_HALF - 70);
    const h = terrain.getGroundHeight(x, z);
    if (h < WATER_LEVEL - 0.5) continue;
    if (terrain.getRoadFactor(x, z) > 0.04) continue;
    let nearLandmark = false;
    for (const lm of landmarks) {
      if (dist2D(x, z, lm.x, lm.z) < 34) {
        nearLandmark = true;
        break;
      }
    }
    if (nearLandmark) continue;
    const inCanyon = x < -110 && z < -80;
    rocks.push({
      x,
      y: h,
      z,
      sx: (1.5 + rng() * 3.4) * (inCanyon ? 1.4 : 1.0),
      sy: (1.0 + rng() * 2.6) * (inCanyon ? 1.7 : 1.0),
      sz: (1.4 + rng() * 3.2) * (inCanyon ? 1.3 : 1.0),
      yaw: rng() * Math.PI * 2,
      red: inCanyon,
    });
  }

  const signposts = SIGNPOST_COORDS.map((s) => ({
    ...s,
    y: terrain.getWalkableHeight(s.x, s.z),
  }));

  return { landmarks, relics, cairns, trees, rocks, signposts };
}
