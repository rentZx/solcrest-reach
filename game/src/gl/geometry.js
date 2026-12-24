// Procedural 3D mesh builders: terrain, draped road ribbons, water, 7 landmarks, bridge, vehicles, and courier.

import { WATER_LEVEL, WORLD_HALF } from '../terrain.js';

export class MeshBuilder {
  constructor() { this.pos = []; this.norm = []; this.col = []; }

  addTri(a, b, c, color) {
    const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
    const vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
    let nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.norm.push(nx, ny, nz);
      this.col.push(color[0], color[1], color[2]);
    }
  }

  addQuad(a, b, c, d, color) { this.addTri(a, b, c, color); this.addTri(a, c, d, color); }

  addBox(cx, cy, cz, sx, sy, sz, color, rotY = 0) {
    const hx = sx*0.5, hy = sy*0.5, hz = sz*0.5, co = Math.cos(rotY), si = Math.sin(rotY);
    const p = (x, y, z) => [cx + x*co + z*si, cy + y, cz - x*si + z*co];
    const v = [
      p(-hx,-hy, hz), p( hx,-hy, hz), p( hx, hy, hz), p(-hx, hy, hz),
      p(-hx,-hy,-hz), p( hx,-hy,-hz), p( hx, hy,-hz), p(-hx, hy,-hz),
    ];
    this.addQuad(v[0],v[1],v[2],v[3],color); this.addQuad(v[5],v[4],v[7],v[6],color);
    this.addQuad(v[4],v[0],v[3],v[7],color); this.addQuad(v[1],v[5],v[6],v[2],color);
    this.addQuad(v[3],v[2],v[6],v[7],color); this.addQuad(v[4],v[5],v[1],v[0],color);
  }

  addCylinder(cx, y0, cz, rB, rT, h, segs, color) {
    const y1 = y0 + h;
    for (let i = 0; i < segs; i += 1) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const b0 = [cx+c0*rB, y0, cz+s0*rB], b1 = [cx+c1*rB, y0, cz+s1*rB];
      const t1 = [cx+c1*rT, y1, cz+s1*rT], t0 = [cx+c0*rT, y1, cz+s0*rT];
      this.addQuad(b0, t0, t1, b1, color);
      if (rT > 0.01) this.addTri([cx, y1, cz], t1, t0, color);
      if (rB > 0.01) this.addTri([cx, y0, cz], b0, b1, color);
    }
  }

  addCone(cx, y0, cz, r, h, segs, color) { this.addCylinder(cx, y0, cz, r, 0.005, h, segs, color); }

  addDome(cx, y0, cz, r, stacks, slices, color) {
    for (let st = 0; st < stacks; st += 1) {
      const p0 = (st / stacks) * Math.PI * 0.5, p1 = ((st + 1) / stacks) * Math.PI * 0.5;
      const r0 = Math.cos(p0)*r, r1 = Math.cos(p1)*r, h0 = y0+Math.sin(p0)*r, h1 = y0+Math.sin(p1)*r;
      for (let sl = 0; sl < slices; sl += 1) {
        const a0 = (sl / slices) * Math.PI * 2, a1 = ((sl + 1) / slices) * Math.PI * 2;
        this.addQuad(
          [cx+Math.cos(a0)*r0, h0, cz+Math.sin(a0)*r0], [cx+Math.cos(a0)*r1, h1, cz+Math.sin(a0)*r1],
          [cx+Math.cos(a1)*r1, h1, cz+Math.sin(a1)*r1], [cx+Math.cos(a1)*r0, h0, cz+Math.sin(a1)*r0], color
        );
      }
    }
  }

  toData() {
    return {
      positions: new Float32Array(this.pos), normals: new Float32Array(this.norm),
      colors: new Float32Array(this.col), vertexCount: this.pos.length / 3,
    };
  }
}

export function buildTerrainMeshData(terrain, segments = 200) {
  const row = segments + 1, n = row * row, step = (WORLD_HALF * 2) / segments;
  const positions = new Float32Array(n*3), normals = new Float32Array(n*3), colors = new Float32Array(n*3), roads = new Float32Array(n);
  for (let r = 0; r <= segments; r += 1) {
    const z = -WORLD_HALF + r * step;
    for (let c = 0; c <= segments; c += 1) {
      const x = -WORLD_HALF + c * step, i = r * row + c;
      const h = terrain.getGroundHeight(x, z), [nx, ny, nz] = terrain.getNormal(x, z, false);
      const rf = terrain.getRoadFactor(x, z), [cr, cg, cb] = terrain.getBiomeColor(x, z, h, ny, rf);
      positions[i*3] = x; positions[i*3+1] = h; positions[i*3+2] = z;
      normals[i*3] = nx; normals[i*3+1] = ny; normals[i*3+2] = nz;
      colors[i*3] = cr; colors[i*3+1] = cg; colors[i*3+2] = cb; roads[i] = rf;
    }
  }
  const indices = new Uint32Array(segments * segments * 6);
  let k = 0;
  for (let r = 0; r < segments; r += 1) for (let c = 0; c < segments; c += 1) {
    const a = r*row+c, b = a+1, d = (r+1)*row+c, e = d+1;
    indices[k++] = a; indices[k++] = d; indices[k++] = b; indices[k++] = b; indices[k++] = d; indices[k++] = e;
  }
  return { positions, normals, colors, roads, indices };
}

export function buildRoadRibbonsMesh(terrain, roadNetwork) {
  const m = new MeshBuilder();
  const hwyCol = [0.88,0.81,0.66], trailCol = [0.81,0.68,0.51], curbCol = [0.64,0.52,0.39], stripeCol = [0.97,0.92,0.78];
  for (const edge of roadNetwork.edges) {
    if (edge.kind === 'sea' || edge.kind === 'bridge') continue;
    const pts = edge.points, hw = edge.width * 0.78, curb = hw + 1.1;
    const col = edge.kind === 'highway' ? hwyCol : trailCol;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
      const rx = -dz / len, rz = dx / len;
      const lift = (px, pz, dy) => [px, Math.max(WATER_LEVEL + 0.25, terrain.getGroundHeight(px, pz)) + dy, pz];
      const aL = lift(a.x-rx*hw, a.z-rz*hw, 0.24), aR = lift(a.x+rx*hw, a.z+rz*hw, 0.24);
      const bR = lift(b.x+rx*hw, b.z+rz*hw, 0.24), bL = lift(b.x-rx*hw, b.z-rz*hw, 0.24);
      m.addQuad(aL, aR, bR, bL, col);
      m.addQuad(lift(a.x-rx*curb, a.z-rz*curb, 0.08), aL, bL, lift(b.x-rx*curb, b.z-rz*curb, 0.08), curbCol);
      m.addQuad(aR, lift(a.x+rx*curb, a.z+rz*curb, 0.08), lift(b.x+rx*curb, b.z+rz*curb, 0.08), bR, curbCol);
      if (edge.kind === 'highway' && i % 2 === 0) {
        m.addQuad(lift(a.x-rx*0.35, a.z-rz*0.35, 0.29), lift(a.x+rx*0.35, a.z+rz*0.35, 0.29),
          lift(b.x+rx*0.35, b.z+rz*0.35, 0.29), lift(b.x-rx*0.35, b.z-rz*0.35, 0.29), stripeCol);
      }
      if (i > 0 && i % 5 === 0) {
        const side = i % 10 === 0 ? 1 : -1, bx = a.x + rx*(curb+0.9)*side, bz = a.z + rz*(curb+0.9)*side;
        const by = terrain.getGroundHeight(bx, bz);
        if (by > WATER_LEVEL + 0.4) { m.addBox(bx, by+0.85, bz, 0.4, 1.7, 0.4, [0.46,0.31,0.2]); m.addBox(bx, by+1.8, bz, 0.52, 0.35, 0.52, [0.96,0.78,0.34]); }
      }
    }
  }
  return m.toData();
}

export function buildWaterMeshData(terrain, segments = 140) {
  const row = segments + 1, n = row * row, step = (WORLD_HALF * 2) / segments;
  const positions = new Float32Array(n*3), depths = new Float32Array(n);
  for (let r = 0; r <= segments; r += 1) {
    const z = -WORLD_HALF + r * step;
    for (let c = 0; c <= segments; c += 1) {
      const x = -WORLD_HALF + c * step, i = r * row + c;
      positions[i*3] = x; positions[i*3+1] = WATER_LEVEL; positions[i*3+2] = z;
      depths[i] = WATER_LEVEL - terrain.getGroundHeight(x, z);
    }
  }
  const indices = [];
  for (let r = 0; r < segments; r += 1) for (let c = 0; c < segments; c += 1) {
    const a = r*row+c, b = a+1, d = (r+1)*row+c, e = d+1;
    if (depths[a] > -1.5 || depths[b] > -1.5 || depths[d] > -1.5 || depths[e] > -1.5) indices.push(a, d, b, b, d, e);
  }
  return { positions, depths, indices: new Uint32Array(indices) };
}

export function buildBeamMeshData() {
  const pos = [], uv = [], segs = 12;
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i/segs)*Math.PI*2, a1 = ((i+1)/segs)*Math.PI*2;
    const x0b = Math.cos(a0)*1.8, z0b = Math.sin(a0)*1.8, x1b = Math.cos(a1)*1.8, z1b = Math.sin(a1)*1.8;
    const x0t = Math.cos(a0)*4.2, z0t = Math.sin(a0)*4.2, x1t = Math.cos(a1)*4.2, z1t = Math.sin(a1)*4.2;
    pos.push(x0b,0,z0b, x0t,230,z0t, x1t,230,z1t, x0b,0,z0b, x1t,230,z1t, x1b,0,z1b);
    uv.push(0,0, 0,1, 1,1, 0,0, 1,1, 1,0);
  }
  return { positions: new Float32Array(pos), uvs: new Float32Array(uv), vertexCount: pos.length / 3 };
}

export function buildOutpostMesh() {
  const m = new MeshBuilder(), stone = [0.89,0.83,0.72], terra = [0.82,0.41,0.27], wood = [0.48,0.32,0.2];
  m.addCylinder(-16,-2,2,13,12,2.2,12,stone);
  for (const [px,pz] of [[-21,-2],[-11,-2],[-21,6],[-11,6]]) m.addBox(px,2.8,pz,1.1,5.6,1.1,stone);
  m.addBox(-16,5.9,2,12.2,0.7,9.8,wood); m.addCone(-16,6.2,2,8.4,3.8,4,terra); m.addCylinder(-16,9.8,2,0.3,0.1,3.8,6,[0.94,0.76,0.34]);
  m.addBox(9.5,5.2,-16,2,10.4,2.2,stone); m.addBox(23.5,5.2,-16,2,10.4,2.2,stone);
  m.addBox(16.5,10.6,-16,16.5,1.9,2.5,terra); m.addBox(16.5,12.1,-16,14,0.8,1.8,stone);
  m.addBox(-8.5,1.1,7.5,2.2,2.2,2.2,wood); m.addBox(-8.2,2.8,7.2,1.4,1.4,1.4,terra);
  return m.toData();
}

export function buildLighthouseMesh() {
  const m = new MeshBuilder(), cream = [0.97,0.94,0.87], crim = [0.86,0.25,0.21], brass = [0.95,0.76,0.34];
  m.addCylinder(0,-10,0,16,14,12.5,12,[0.76,0.72,0.64]);
  m.addCylinder(0,2.5,0,8.4,7.2,11,14,cream); m.addCylinder(0,13.5,0,7.2,6.1,10,14,crim);
  m.addCylinder(0,23.5,0,6.1,5.1,10.5,14,cream); m.addCylinder(0,34,0,5.1,4.3,10,14,crim);
  m.addCylinder(0,44,0,4.3,3.8,6.5,14,cream); m.addCylinder(0,50.5,0,5.8,6.1,1.6,14,[0.22,0.26,0.33]);
  m.addCylinder(0,52.1,0,3.6,3.6,5.8,10,[1,0.94,0.62]); m.addDome(0,57.9,0,4,5,12,brass); m.addCone(0,61.5,0,0.55,5.5,6,brass);
  m.addBox(-13,4.5,5,9.2,5.8,7.2,cream); m.addBox(-13,8,5,10,1.6,8,crim);
  return m.toData();
}

export function buildWindmillTowerMesh() {
  const m = new MeshBuilder(), band = [0.85,0.45,0.29];
  m.addCylinder(0,-4.5,0,6.4,3.6,25,10,[0.96,0.92,0.83]); m.addCylinder(0,10,0,5,4.6,2.8,10,band);
  m.addCone(0,20.5,0,4.4,5.8,10,band); m.addBox(0,19.6,3.2,1.6,1.6,3.6,[0.5,0.34,0.21]);
  return m.toData();
}

export function buildWindmillBladesMesh() {
  const m = new MeshBuilder(), wood = [0.56,0.36,0.22], sail = [0.98,0.94,0.82], trim = [0.88,0.44,0.26];
  m.addBox(0,0,0.3,2.2,2.2,1.6,wood);
  for (let i = 0; i < 4; i += 1) {
    const a = i*Math.PI*0.5, ca = Math.cos(a), sa = Math.sin(a), rot = (x,y,z) => [x*ca-y*sa, x*sa+y*ca, z];
    m.addQuad(rot(-0.4,0.4,0.25), rot(0.4,0.4,0.25), rot(0.3,15.8,0.25), rot(-0.3,15.8,0.25), wood);
    m.addQuad(rot(-0.3,15.8,-0.1), rot(0.3,15.8,-0.1), rot(0.4,0.4,-0.1), rot(-0.4,0.4,-0.1), wood);
    m.addQuad(rot(0.35,2.8,0.28), rot(3.9,3.1,0.45), rot(3.5,15.2,0.45), rot(0.3,15.2,0.28), sail);
    m.addQuad(rot(0.3,15.2,0.05), rot(3.5,15.2,0.2), rot(3.9,3.1,0.2), rot(0.35,2.8,0.05), sail);
    m.addQuad(rot(0.3,13.8,0.32), rot(3.6,13.9,0.48), rot(3.5,15.2,0.48), rot(0.3,15.2,0.32), trim);
  }
  return m.toData();
}

export function buildViaductMesh() {
  const m = new MeshBuilder(), terra = [0.84,0.44,0.28], sand = [0.91,0.67,0.46], trim = [0.96,0.88,0.74];
  const pillars = [-60,-30,0,30,60];
  for (const px of pillars) { m.addBox(px,18,0,8.2,52,9.6,terra); m.addBox(px,-4,0,10.6,12,11.4,sand); }
  m.addBox(0,44.5,0,136,4.8,10.4,sand); m.addBox(0,47.6,-4.4,136,2.2,1.6,trim); m.addBox(0,47.6,4.4,136,2.2,1.6,trim);
  for (let i = 0; i < pillars.length - 1; i += 1) {
    const mid = (pillars[i] + pillars[i+1]) * 0.5;
    for (let s = -2; s <= 2; s += 1) m.addBox(mid+s*4.8, 39.2-Math.cos((s/2.6)*Math.PI*0.5)*8.2, 0, 5.2, 7.2, 8.8, terra);
  }
  return m.toData();
}

export function buildShipyardMesh() {
  const m = new MeshBuilder(), rust = [0.8,0.38,0.23], steel = [0.36,0.43,0.5], timber = [0.58,0.41,0.26];
  m.addBox(14,0.8,14,42,1.4,9.5,timber,0.35);
  for (let i = 0; i < 6; i += 1) m.addCylinder(-2+i*7,-5,4+i*2.8,0.75,0.75,7,6,timber);
  m.addBox(-9,16,-2,3.8,34,3.8,steel); m.addBox(5,16,-2,3.8,34,3.8,steel); m.addBox(-2,32,-2,19,3.4,4.6,rust);
  for (let i = 0; i < 8; i += 1) m.addBox(-2+i*4.8, 32.5+i*2.2, -2+i*1.8, 5.8, 2.6, 2.8, i%2===0 ? rust : steel);
  m.addBox(27,29,9,0.45,24,0.45,steel); m.addBox(27,16,9,5.6,3.8,4.4,[0.95,0.89,0.76]);
  m.addBox(-19,4.2,-11,14,8.4,9.5,timber); m.addCone(-19,8.4,-11,9.8,4.2,4,rust);
  return m.toData();
}

export function buildObservatoryMesh() {
  const m = new MeshBuilder(), ivory = [0.96,0.94,0.89], brass = [0.95,0.76,0.34];
  m.addCylinder(0,-8,0,22,19.5,11.5,14,[0.55,0.59,0.64]); m.addCylinder(0,3.5,0,15,14.5,14.5,16,ivory);
  m.addCylinder(0,17.8,0,15.8,15.8,1.8,16,brass); m.addDome(0,19.5,0,14.4,7,16,ivory);
  m.addBox(0,28.5,8.8,3.2,14.5,3.2,[0.24,0.31,0.4]); m.addCylinder(0,28.5,11.8,2,1.5,14.5,10,brass);
  m.addCylinder(17.5,0,-6,5.8,5,22,10,ivory); m.addDome(17.5,22,-6,5.4,5,10,brass);
  return m.toData();
}

export function buildSpireMesh() {
  const m = new MeshBuilder(), lime = [0.94,0.89,0.78], gold = [0.99,0.82,0.36];
  m.addCylinder(0,-10,0,30,26,12,14,[0.28,0.32,0.39]); m.addCylinder(0,2,0,22,20,3,14,lime);
  for (let i = 0; i < 4; i += 1) {
    const a = i*Math.PI*0.5 + Math.PI*0.25;
    m.addBox(Math.cos(a)*14.5,22,Math.sin(a)*14.5,5,44,5,lime,-a);
    m.addBox(Math.cos(a)*14.5,46,Math.sin(a)*14.5,2.8,9,2.8,gold,-a);
  }
  m.addCylinder(0,3,0,10.2,5.2,54,8,lime); m.addCylinder(0,57,0,6.2,2.2,34,8,[0.87,0.45,0.28]); m.addCone(0,91,0,2.8,18,8,gold);
  for (let r = 0; r < 16; r += 1) {
    const a = (r/16)*Math.PI*2;
    m.addBox(Math.cos(a)*14.5,62,Math.sin(a)*14.5,6.2,2.4,2.4,gold,-a+Math.PI*0.5);
  }
  return m.toData();
}

export function buildSolisBridgeMesh(roadNetwork) {
  const m = new MeshBuilder(), edge = roadNetwork.edges.find((e) => e.kind === 'bridge');
  if (!edge) return m.toData();
  const pts = edge.points;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i], b = pts[i+1], mx = (a.x+b.x)*0.5, my = (a.y+b.y)*0.5, mz = (a.z+b.z)*0.5;
    const len = Math.hypot(b.x-a.x, b.z-a.z) + 0.8, yaw = Math.atan2(b.x-a.x, b.z-a.z);
    m.addBox(mx, my-0.55, mz, 11.4, 1.2, len, [0.89,0.82,0.7], yaw);
    const rx = Math.cos(yaw)*5.2, rz = -Math.sin(yaw)*5.2;
    m.addBox(mx+rx, my+0.75, mz+rz, 0.85, 1.45, len, [0.96,0.91,0.81], yaw);
    m.addBox(mx-rx, my+0.75, mz-rz, 0.85, 1.45, len, [0.96,0.91,0.81], yaw);
    if (i===0||i===3||i===5||i===pts.length-2) m.addBox(mx, my-6.2, mz, 10.4, 11.6, 3, [0.79,0.46,0.32], yaw);
  }
  return m.toData();
}

export function buildRelayStationMesh() {
  const m = new MeshBuilder(), base = [0.34,0.4,0.47];
  m.addCylinder(0,-1,0,5.2,4.6,1.5,10,base); m.addCylinder(0,0.5,0,1.8,1.2,12.5,8,[0.94,0.9,0.81]);
  for (let i = 0; i < 3; i += 1) { const a = (i/3)*Math.PI*2; m.addBox(Math.cos(a)*2.8,2.6,Math.sin(a)*2.8,0.8,4.8,1.6,base,-a); }
  m.addCylinder(0,12.6,0,2.7,1.1,1.6,8,[0.97,0.78,0.32]);
  return m.toData();
}

export function buildRelayOrbMesh() {
  const m = new MeshBuilder();
  m.addCone(0,0,0,1.65,2.4,6,[1,1,1]); m.addCylinder(0,-2.3,0,0.01,1.65,2.3,6,[1,1,1]);
  return m.toData();
}

export function buildRoverBodyMesh() {
  const m = new MeshBuilder(), trim = [0.22,0.26,0.32], cream = [0.96,0.92,0.83], gold = [1,0.88,0.46];
  m.addBox(0,1.18,0,2.45,0.78,4.55,[0.94,0.47,0.19]); m.addBox(0,0.76,0,2.2,0.34,4.2,trim);
  m.addBox(0,1.15,-2.35,2.15,0.42,0.28,trim); m.addBox(0,1.6,-1.28,2.12,0.46,1.58,cream);
  m.addBox(0,2.18,0.24,2.02,0.98,1.92,cream); m.addBox(0,2.2,-0.62,1.84,0.72,0.36,[0.42,0.74,0.88]);
  m.addBox(0,2.78,0.36,1.84,0.16,1.78,trim); m.addBox(0,2.9,0.36,1.5,0.09,1.4,[0.16,0.34,0.6]);
  m.addCylinder(0.82,2.6,1.85,0.05,0.03,1.9,5,trim); m.addCylinder(0,1.45,2.32,0.6,0.6,0.42,10,trim);
  m.addBox(-0.82,1.36,-2.32,0.44,0.28,0.14,gold); m.addBox(0.82,1.36,-2.32,0.44,0.28,0.14,gold);
  m.addBox(0,1.4,2.3,1.98,0.2,0.14,[0.96,0.24,0.2]);
  return m.toData();
}

export function buildWheelMesh() {
  const m = new MeshBuilder(), tire = [0.16,0.18,0.22], hub = [0.88,0.81,0.68], r = 0.68, hw = 0.26;
  for (let i = 0; i < 12; i += 1) {
    const a0 = (i/12)*Math.PI*2, a1 = ((i+1)/12)*Math.PI*2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    m.addQuad([-hw,c0*r,s0*r], [-hw,c1*r,s1*r], [hw,c1*r,s1*r], [hw,c0*r,s0*r], tire);
    m.addTri([hw,0,0], [hw,c0*r,s0*r], [hw,c1*r,s1*r], i%2===0 ? hub : tire);
    m.addTri([-hw,0,0], [-hw,c1*r,s1*r], [-hw,c0*r,s0*r], i%2===0 ? hub : tire);
  }
  return m.toData();
}

export function buildSkiffMesh() {
  const m = new MeshBuilder(), hull = [0.96,0.92,0.84], stripe = [0.14,0.58,0.7], wood = [0.6,0.4,0.24];
  m.addBox(0,0.44,0.4,2.7,0.76,4.4,hull); m.addBox(0,0.58,-2.35,1.65,0.66,1.6,hull);
  m.addBox(0,0.64,-3.4,0.85,0.5,0.95,stripe); m.addBox(0,0.78,0.3,2.8,0.22,4.45,stripe);
  m.addBox(0,0.92,0.6,2.1,0.16,3.3,wood); m.addBox(0,1.4,1.45,1.25,0.92,0.8,wood);
  m.addCylinder(0,0.9,-0.6,0.15,0.1,5.8,6,wood);
  m.addQuad([0.1,1.9,-0.5],[0.1,6.4,-0.5],[1.45,3.4,2.3],[1.25,1.9,2],[0.96,0.5,0.26]);
  m.addQuad([1.25,1.9,2],[1.45,3.4,2.3],[0.1,6.4,-0.5],[0.1,1.9,-0.5],[0.98,0.94,0.84]);
  return m.toData();
}

export function buildCourierMesh() {
  const m = new MeshBuilder(), scarf = [0.92,0.31,0.21], hat = [0.95,0.87,0.68], boot = [0.24,0.2,0.18];
  m.addBox(-0.24,0.48,0,0.28,0.96,0.3,boot); m.addBox(0.24,0.48,0,0.28,0.96,0.3,boot);
  m.addBox(0,1.38,0,0.82,1,0.52,[0.2,0.36,0.5]); m.addBox(0,1.84,0,0.88,0.26,0.6,scarf);
  m.addBox(0,1.58,0.48,0.4,0.78,0.16,scarf); m.addBox(0,1.42,0.38,0.58,0.72,0.32,[0.68,0.45,0.24]);
  m.addBox(0,1.8,0.4,0.8,0.18,0.18,[0.94,0.76,0.34]); m.addBox(0,2.16,0,0.46,0.46,0.46,[0.93,0.79,0.66]);
  m.addCylinder(0,2.36,0,0.72,0.68,0.11,10,hat); m.addCylinder(0,2.47,0,0.34,0.28,0.25,10,hat);
  return m.toData();
}

export function buildTreeMesh(style) {
  const m = new MeshBuilder(), trunk = [0.44,0.3,0.2];
  if (style === 'pine') {
    m.addCylinder(0,-0.5,0,0.55,0.35,3.6,6,trunk); m.addCone(0,2.4,0,3.5,5.6,7,[0.19,0.42,0.28]);
    m.addCone(0,5.8,0,2.7,5,7,[0.26,0.51,0.34]); m.addCone(0,8.8,0,1.7,4,7,[0.26,0.51,0.34]);
  } else if (style === 'scrub') {
    m.addCylinder(0,-0.3,0,0.38,0.24,2.4,5,trunk); m.addDome(0,2,0,2.6,3,7,[0.48,0.57,0.31]);
    m.addDome(1.4,1.8,0.7,1.7,3,6,[0.58,0.65,0.35]); m.addDome(-1.2,1.7,-0.6,1.6,3,6,[0.48,0.57,0.31]);
  } else {
    m.addCylinder(0,-0.4,0,0.42,0.28,2.8,6,trunk); m.addCylinder(0,2.2,0,1.75,1.3,6.2,7,[0.22,0.47,0.29]);
    m.addCone(0,8.2,0,1.4,5,7,[0.31,0.58,0.34]);
  }
  return m.toData();
}

export function buildRockMesh(red = false) {
  const m = new MeshBuilder();
  m.addCylinder(0,-0.9,0,1.6,1.1,2.1,6,red?[0.77,0.39,0.25]:[0.66,0.62,0.55]);
  m.addCone(0,1.2,0,1.15,1,6,red?[0.87,0.52,0.34]:[0.76,0.72,0.64]);
  return m.toData();
}

export function buildRelicMesh() {
  const m = new MeshBuilder();
  m.addCone(0,1.2,0,0.9,1.6,6,[1,0.85,0.36]); m.addCylinder(0,-0.2,0,0.01,0.9,1.5,6,[0.35,0.92,0.88]);
  return m.toData();
}

export function buildCairnMesh() {
  const m = new MeshBuilder(), stone = [0.82,0.77,0.67];
  m.addCylinder(0,-0.3,0,1.6,1.15,1,7,stone); m.addCylinder(0,0.7,0,1.05,0.68,0.9,7,stone);
  m.addCylinder(0,1.6,0,0.58,0.28,0.7,6,stone); m.addCylinder(0.4,0.5,0,0.1,0.08,3.8,5,[0.48,0.32,0.2]);
  m.addBox(1.25,3.8,0,1.7,0.75,0.12,[0.95,0.44,0.24]);
  return m.toData();
}

export function buildSignpostMesh() {
  const m = new MeshBuilder(), b = [0.94,0.85,0.67];
  m.addCylinder(0,-0.4,0,0.24,0.2,4.6,6,[0.46,0.32,0.2]);
  m.addBox(1,3.75,0,2.4,0.62,0.2,b,0.12); m.addBox(-0.9,3,0,2.2,0.58,0.2,b,-0.22);
  return m.toData();
}

export function buildRouteChevronMesh() {
  const m = new MeshBuilder();
  m.addBox(-0.72,0,0.38,0.42,0.28,1.85,[1,1,1],-0.58);
  m.addBox(0.72,0,0.38,0.42,0.28,1.85,[1,1,1],0.58);
  return m.toData();
}
