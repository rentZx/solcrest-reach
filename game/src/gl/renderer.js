// WebGL2 Open-World Renderer: sky dome, dynamic sun cycle, terrain, 3D roads, landmarks, vehicles, beams, and particles.

import { clamp, lerp, mat4FromTransform, mat4LookAt, mat4Multiply, mat4Perspective } from '../math.js';
import {
  buildBeamMeshData, buildCairnMesh, buildCourierMesh, buildLighthouseMesh, buildObservatoryMesh,
  buildOutpostMesh, buildRelayOrbMesh, buildRelayStationMesh, buildRelicMesh, buildRoadRibbonsMesh,
  buildRockMesh, buildRouteChevronMesh, buildRoverBodyMesh, buildShipyardMesh, buildSignpostMesh,
  buildSkiffMesh, buildSolisBridgeMesh, buildSpireMesh, buildTerrainMeshData, buildTreeMesh,
  buildViaductMesh, buildWaterMeshData, buildWheelMesh, buildWindmillBladesMesh, buildWindmillTowerMesh,
} from './geometry.js';
import {
  BEAM_FRAG, BEAM_VERT, MESH_FRAG, MESH_VERT, PARTICLE_FRAG, PARTICLE_VERT,
  SKY_FRAG, SKY_VERT, TERRAIN_FRAG, TERRAIN_VERT, WATER_FRAG, WATER_VERT,
} from './shaders.js';

function compileProgram(gl, vsSrc, fsSrc) {
  const make = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, make(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, make(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  return prog;
}

function invertMat4(m) {
  const o = new Float32Array(16);
  const [a00,a01,a02,a03,a10,a11,a12,a13,a20,a21,a22,a23,a30,a31,a32,a33] = m;
  const b00 = a00*a11 - a01*a10, b01 = a00*a12 - a02*a10, b02 = a00*a13 - a03*a10;
  const b03 = a01*a12 - a02*a11, b04 = a01*a13 - a03*a11, b05 = a02*a13 - a03*a12;
  const b06 = a20*a31 - a21*a30, b07 = a20*a32 - a22*a30, b08 = a20*a33 - a23*a30;
  const b09 = a21*a32 - a22*a31, b10 = a21*a33 - a23*a31, b11 = a22*a33 - a23*a32;
  let det = b00*b11 - b01*b10 + b02*b09 + b03*b08 - b04*b07 + b05*b06;
  if (!det) return o;
  det = 1 / det;
  o[0]=(a11*b11-a12*b10+a13*b09)*det; o[1]=(a02*b10-a01*b11-a03*b09)*det; o[2]=(a31*b05-a32*b04+a33*b03)*det; o[3]=(a22*b04-a21*b05-a23*b03)*det;
  o[4]=(a12*b08-a10*b11-a13*b07)*det; o[5]=(a00*b11-a02*b08+a03*b07)*det; o[6]=(a32*b02-a30*b05-a33*b01)*det; o[7]=(a20*b05-a22*b02+a23*b01)*det;
  o[8]=(a10*b10-a11*b08+a13*b06)*det; o[9]=(a01*b08-a00*b10-a03*b06)*det; o[10]=(a30*b04-a31*b02+a33*b00)*det; o[11]=(a21*b02-a20*b04-a23*b00)*det;
  o[12]=(a11*b07-a10*b09-a12*b06)*det; o[13]=(a00*b09-a01*b07+a02*b06)*det; o[14]=(a31*b01-a30*b03-a32*b00)*det; o[15]=(a20*b03-a21*b01+a22*b00)*det;
  return o;
}

export function getAtmospherePalette(timeOfDay) {
  const angle = (timeOfDay - 0.22) * Math.PI * 2;
  const sunY = clamp(Math.sin(angle) * 0.62 + 0.34, 0.11, 0.88);
  const sunX = Math.cos(angle) * 0.82;
  const sunZ = -0.45 + Math.sin(angle * 0.5) * 0.2;
  const len = Math.hypot(sunX, sunY, sunZ) || 1;
  const g = 1 - clamp((sunY - 0.14) / 0.42, 0, 1);
  return {
    sunDir: [sunX / len, sunY / len, sunZ / len],
    zenithColor: [lerp(0.16, 0.15, g), lerp(0.45, 0.27, g), lerp(0.76, 0.52, g)],
    horizonColor: [lerp(0.72, 0.96, g), lerp(0.84, 0.67, g), lerp(0.91, 0.48, g)],
    sunColor: [1.0, lerp(0.95, 0.76, g), lerp(0.84, 0.48, g)],
    skyAmbient: [lerp(0.36, 0.34, g), lerp(0.45, 0.35, g), lerp(0.58, 0.44, g)],
    groundAmbient: [lerp(0.32, 0.36, g), lerp(0.27, 0.24, g), lerp(0.21, 0.19, g)],
  };
}

export class WorldRenderer {
  constructor(canvas, terrain, roadNetwork) {
    const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is required to render Solcrest Reach.');
    this.gl = gl;
    this.canvas = canvas;

    this.skyProg = compileProgram(gl, SKY_VERT, SKY_FRAG);
    this.terrainProg = compileProgram(gl, TERRAIN_VERT, TERRAIN_FRAG);
    this.meshProg = compileProgram(gl, MESH_VERT, MESH_FRAG);
    this.waterProg = compileProgram(gl, WATER_VERT, WATER_FRAG);
    this.beamProg = compileProgram(gl, BEAM_VERT, BEAM_FRAG);
    this.particleProg = compileProgram(gl, PARTICLE_VERT, PARTICLE_FRAG);

    this.emptyVao = gl.createVertexArray();
    this.terrainGpu = this.#uploadIndexed(buildTerrainMeshData(terrain, 200), [
      [0, 3, 'positions'], [1, 3, 'normals'], [2, 3, 'colors'], [3, 1, 'roads'],
    ]);
    this.waterGpu = this.#uploadIndexed(buildWaterMeshData(terrain, 140), [
      [0, 3, 'positions'], [1, 1, 'depths'],
    ]);
    this.beamGpu = this.#uploadArrays(buildBeamMeshData(), [[0, 3, 'positions'], [1, 2, 'uvs']]);

    this.meshes = {
      outpost: this.#uploadMesh(buildOutpostMesh()),
      lighthouse: this.#uploadMesh(buildLighthouseMesh()),
      windmillTower: this.#uploadMesh(buildWindmillTowerMesh()),
      windmillBlades: this.#uploadMesh(buildWindmillBladesMesh()),
      viaduct: this.#uploadMesh(buildViaductMesh()),
      shipyard: this.#uploadMesh(buildShipyardMesh()),
      observatory: this.#uploadMesh(buildObservatoryMesh()),
      spire: this.#uploadMesh(buildSpireMesh()),
      bridge: this.#uploadMesh(buildSolisBridgeMesh(roadNetwork)),
      roads: this.#uploadMesh(buildRoadRibbonsMesh(terrain, roadNetwork)),
      relayStation: this.#uploadMesh(buildRelayStationMesh()),
      relayOrb: this.#uploadMesh(buildRelayOrbMesh()),
      rover: this.#uploadMesh(buildRoverBodyMesh()),
      wheel: this.#uploadMesh(buildWheelMesh()),
      skiff: this.#uploadMesh(buildSkiffMesh()),
      courier: this.#uploadMesh(buildCourierMesh()),
      treeCypress: this.#uploadMesh(buildTreeMesh('cypress')),
      treePine: this.#uploadMesh(buildTreeMesh('pine')),
      treeScrub: this.#uploadMesh(buildTreeMesh('scrub')),
      rockGrey: this.#uploadMesh(buildRockMesh(false)),
      rockRed: this.#uploadMesh(buildRockMesh(true)),
      relic: this.#uploadMesh(buildRelicMesh()),
      cairn: this.#uploadMesh(buildCairnMesh()),
      signpost: this.#uploadMesh(buildSignpostMesh()),
      chevron: this.#uploadMesh(buildRouteChevronMesh()),
    };

    this.maxParticles = 320;
    this.pPos = new Float32Array(this.maxParticles * 3);
    this.pSize = new Float32Array(this.maxParticles);
    this.pCol = new Float32Array(this.maxParticles * 4);
    this.pVao = gl.createVertexArray();
    gl.bindVertexArray(this.pVao);
    this.pPosBuf = this.#makeAttr(0, 3, this.pPos, gl.DYNAMIC_DRAW);
    this.pSizeBuf = this.#makeAttr(1, 1, this.pSize, gl.DYNAMIC_DRAW);
    this.pColBuf = this.#makeAttr(2, 4, this.pCol, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);

    this.proj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.viewProj = new Float32Array(16);
    this.model = new Float32Array(16);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
  }

  #makeAttr(loc, size, arr, usage) {
    const gl = this.gl;
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, arr, usage);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    return b;
  }

  #uploadIndexed(data, attrs) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    for (const [loc, size, key] of attrs) this.#makeAttr(loc, size, data[key], gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, indexCount: data.indices.length };
  }

  #uploadArrays(data, attrs) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    for (const [loc, size, key] of attrs) this.#makeAttr(loc, size, data[key], gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, vertexCount: data.vertexCount };
  }

  #uploadMesh(data) {
    return this.#uploadArrays(data, [[0, 3, 'positions'], [1, 3, 'normals'], [2, 3, 'colors']]);
  }

  resize(width, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(width * dpr)), h = Math.max(1, Math.floor(height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.gl.viewport(0, 0, w, h);
  }

  #bindSceneUniforms(prog, cam, atmo) {
    const gl = this.gl;
    gl.uniform3fv(gl.getUniformLocation(prog, 'uCamPos'), cam.eye);
    gl.uniform3fv(gl.getUniformLocation(prog, 'uSunDir'), atmo.sunDir);
    gl.uniform3fv(gl.getUniformLocation(prog, 'uSunColor'), atmo.sunColor);
    gl.uniform3fv(gl.getUniformLocation(prog, 'uHorizonColor'), atmo.horizonColor);
  }

  #drawMesh(mesh, tx, ty, tz, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1, tint = [1, 1, 1], emissive = 0) {
    const gl = this.gl;
    mat4FromTransform(tx, ty, tz, yaw, pitch, roll, sx, sy, sz, this.model);
    gl.uniformMatrix4fv(this.meshLoc.uModel, false, this.model);
    gl.uniform3fv(this.meshLoc.uTint, tint);
    gl.uniform1f(this.meshLoc.uEmissive, emissive);
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
  }

  render(world) {
    const gl = this.gl;
    const cam = world.camera;
    const atmo = getAtmospherePalette(world.timeOfDay);
    mat4Perspective(cam.fovRad, this.canvas.width / Math.max(1, this.canvas.height), 0.5, 2200, this.proj);
    mat4LookAt(cam.eye, cam.target, [0, 1, 0], this.view);
    mat4Multiply(this.proj, this.view, this.viewProj);

    gl.clear(gl.DEPTH_BUFFER_BIT);

    // 1. Sky Dome
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.useProgram(this.skyProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.skyProg, 'uInvViewProj'), false, invertMat4(this.viewProj));
    this.#bindSceneUniforms(this.skyProg, cam, atmo);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uZenithColor'), atmo.zenithColor);
    gl.uniform1f(gl.getUniformLocation(this.skyProg, 'uTime'), world.elapsed);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST);

    // 2. Terrain with contact shadows
    gl.useProgram(this.terrainProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.terrainProg, 'uViewProj'), false, this.viewProj);
    this.#bindSceneUniforms(this.terrainProg, cam, atmo);
    gl.uniform3fv(gl.getUniformLocation(this.terrainProg, 'uSkyAmbient'), atmo.skyAmbient);
    gl.uniform3fv(gl.getUniformLocation(this.terrainProg, 'uGroundAmbient'), atmo.groundAmbient);
    gl.uniform3f(gl.getUniformLocation(this.terrainProg, 'uShadowPosA'), world.courier.x, world.courier.y, world.courier.z);
    gl.uniform1f(gl.getUniformLocation(this.terrainProg, 'uShadowRadA'), world.mode === 'foot' ? 1.5 : 0.01);
    gl.uniform3f(gl.getUniformLocation(this.terrainProg, 'uShadowPosB'), world.rover.x, world.rover.y, world.rover.z);
    gl.uniform1f(gl.getUniformLocation(this.terrainProg, 'uShadowRadB'), 3.4);
    gl.bindVertexArray(this.terrainGpu.vao);
    gl.drawElements(gl.TRIANGLES, this.terrainGpu.indexCount, gl.UNSIGNED_INT, 0);

    // 3. Architecture, 3D Roads, Vehicles, Character & Route Chevrons
    gl.useProgram(this.meshProg);
    this.meshLoc = {
      uModel: gl.getUniformLocation(this.meshProg, 'uModel'),
      uTint: gl.getUniformLocation(this.meshProg, 'uTint'),
      uEmissive: gl.getUniformLocation(this.meshProg, 'uEmissive'),
    };
    gl.uniformMatrix4fv(gl.getUniformLocation(this.meshProg, 'uViewProj'), false, this.viewProj);
    this.#bindSceneUniforms(this.meshProg, cam, atmo);
    gl.uniform3fv(gl.getUniformLocation(this.meshProg, 'uSkyAmbient'), atmo.skyAmbient);
    gl.uniform3fv(gl.getUniformLocation(this.meshProg, 'uGroundAmbient'), atmo.groundAmbient);

    this.#drawMesh(this.meshes.bridge, 0, 0, 0);
    this.#drawMesh(this.meshes.roads, 0, 0, 0);

    for (const lm of world.sites.landmarks) {
      if (lm.kind === 'windmills') {
        const offsets = [[0,0],[-22,18],[16,-24],[-18,-28]];
        for (let i = 0; i < offsets.length; i += 1) {
          const wx = lm.x + offsets[i][0], wz = lm.z + offsets[i][1], wy = world.terrain.getGroundHeight(wx, wz), wyaw = 0.55 + i * 0.1;
          this.#drawMesh(this.meshes.windmillTower, wx, wy, wz, wyaw);
          this.#drawMesh(this.meshes.windmillBlades, wx + Math.sin(wyaw) * 4.4, wy + 19.6, wz + Math.cos(wyaw) * 4.4, wyaw, 0, world.elapsed * (0.9 + i * 0.14) + i);
        }
      } else {
        const yawMap = { outpost: 0.12, lighthouse: -0.5, viaduct: 0.58, shipyard: -0.35, observatory: -0.8, spire: 0 };
        const yOff = lm.kind === 'viaduct' ? -3.5 : 0;
        this.#drawMesh(this.meshes[lm.kind], lm.x, lm.y + yOff, lm.z, yawMap[lm.kind] || 0);
      }
      if (lm.relay) {
        const r = lm.relay;
        this.#drawMesh(this.meshes.relayStation, r.x, r.y, r.z);
        const orbY = r.y + 15.6 + Math.sin(world.elapsed * 2.4 + r.index) * 0.55 + r.animProgress * 2.2;
        this.#drawMesh(this.meshes.relayOrb, r.x, orbY, r.z, world.elapsed * 1.4, 0, 0, 1.1, 1.1, 1.1, r.activated ? [1,0.84,0.34] : [0.32,0.92,0.95], 0.92);
      }
    }

    for (const sp of world.sites.signposts) this.#drawMesh(this.meshes.signpost, sp.x, sp.y, sp.z, sp.yaw);
    for (const r of world.sites.relics) {
      if (!r.collected) this.#drawMesh(this.meshes.relic, r.x, r.y + 1.6 + Math.sin(world.elapsed * 3.1 + r.x) * 0.45, r.z, world.elapsed * 1.8, 0, 0, 1.1, 1.1, 1.1, [1,1,1], 0.8);
    }
    for (const c of world.sites.cairns) this.#drawMesh(this.meshes.cairn, c.x, c.y, c.z, 0.4, 0, 0, 1, 1, 1, c.discovered ? [0.75,1,0.92] : [1,1,1], 0);

    const cx = cam.eye[0], cz = cam.eye[2];
    for (const t of world.sites.trees) {
      if ((t.x - cx) ** 2 + (t.z - cz) ** 2 > 680 * 680) continue;
      const m = t.style === 'pine' ? this.meshes.treePine : t.style === 'scrub' ? this.meshes.treeScrub : this.meshes.treeCypress;
      this.#drawMesh(m, t.x, t.y, t.z, t.yaw, 0, 0, t.scale, t.scale, t.scale);
    }
    for (const r of world.sites.rocks) {
      if ((r.x - cx) ** 2 + (r.z - cz) ** 2 > 640 * 640) continue;
      this.#drawMesh(r.red ? this.meshes.rockRed : this.meshes.rockGrey, r.x, r.y, r.z, r.yaw, 0, 0, r.sx, r.sy, r.sz);
    }

    // Trail Rover + 4 articulated wheels
    const rv = world.rover, cy = Math.cos(rv.yaw), sy = Math.sin(rv.yaw);
    this.#drawMesh(this.meshes.rover, rv.x, rv.y, rv.z, rv.yaw, rv.pitch, rv.roll);
    for (const [lx, lz, front] of [[-1.26,-1.35,true],[1.26,-1.35,true],[-1.26,1.32,false],[1.26,1.32,false]]) {
      this.#drawMesh(this.meshes.wheel, rv.x + lx * cy + lz * sy, rv.y + 0.68, rv.z - lx * sy + lz * cy, rv.yaw + (front ? rv.steerAngle : 0), -rv.wheelSpin, 0);
    }
    for (const sk of world.skiffs) this.#drawMesh(this.meshes.skiff, sk.x, sk.y, sk.z, sk.yaw, sk.pitch, sk.roll);

    if (world.mode === 'foot') {
      const p = world.courier;
      const bob = p.grounded ? Math.abs(Math.sin(p.walkPhase)) * clamp(p.speed / 12, 0, 1) * 0.16 : 0;
      this.#drawMesh(this.meshes.courier, p.x, p.y + bob, p.z, p.yaw, -p.lean, 0);
    } else if (world.mode === 'skiff' && world.activeSkiff) {
      const sk = world.activeSkiff;
      this.#drawMesh(this.meshes.courier, sk.x, sk.y + 0.72, sk.z, sk.yaw, sk.pitch, sk.roll, 0.92, 0.92, 0.92);
    }

    // Active Golden/Aqua 3D Navigation Chevrons
    const routePts = world.quests.activeRoute.points;
    if (routePts.length >= 2) {
      let accum = 0, nextMark = 14 - ((world.elapsed * 9) % 22);
      if (nextMark < 6) nextMark += 22;
      const col = world.quests.activeRoute.seaRoute ? [0.42, 0.94, 1.0] : [1.0, 0.84, 0.3];
      for (let i = 0; i < routePts.length - 1; i += 1) {
        const a = routePts[i], b = routePts[i + 1], segLen = Math.hypot(b.x - a.x, b.z - a.z);
        if (segLen < 0.01) continue;
        const yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
        while (nextMark <= accum + segLen) {
          const t = (nextMark - accum) / segLen, mx = lerp(a.x, b.x, t), mz = lerp(a.z, b.z, t);
          if (Math.hypot(mx - cx, mz - cz) < 340) {
            const my = Math.max(0.4, world.terrain.getWalkableHeight(mx, mz)) + 1.25 + Math.sin(world.elapsed * 3.2 - nextMark * 0.1) * 0.25;
            this.#drawMesh(this.meshes.chevron, mx, my, mz, yaw, 0, 0, 1.15, 1.15, 1.15, col, 0.96);
          }
          nextMark += 22;
        }
        accum += segLen;
      }
    }

    // 4. Reflective Water
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE);
    gl.useProgram(this.waterProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.waterProg, 'uViewProj'), false, this.viewProj);
    this.#bindSceneUniforms(this.waterProg, cam, atmo);
    gl.uniform3fv(gl.getUniformLocation(this.waterProg, 'uZenithColor'), atmo.zenithColor);
    gl.uniform1f(gl.getUniformLocation(this.waterProg, 'uTime'), world.elapsed);
    gl.bindVertexArray(this.waterGpu.vao);
    gl.drawElements(gl.TRIANGLES, this.waterGpu.indexCount, gl.UNSIGNED_INT, 0);

    // 5. Additive Volumetric Signal Sky-Beams
    gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(this.beamProg);
    const bModel = gl.getUniformLocation(this.beamProg, 'uModel');
    const bCol = gl.getUniformLocation(this.beamProg, 'uColor');
    const bOp = gl.getUniformLocation(this.beamProg, 'uOpacity');
    gl.uniformMatrix4fv(gl.getUniformLocation(this.beamProg, 'uViewProj'), false, this.viewProj);
    gl.uniform1f(gl.getUniformLocation(this.beamProg, 'uTime'), world.elapsed);
    gl.bindVertexArray(this.beamGpu.vao);

    for (const lm of world.sites.landmarks) {
      if (!lm.relay) continue;
      const r = lm.relay, isTgt = world.quests.trackedLandmarkId === lm.id && !world.quests.customPin;
      const rad = r.activated ? 1.45 : isTgt ? 1.15 : 0.85;
      mat4FromTransform(r.x, r.y + 12, r.z, 0, 0, 0, rad, 1, rad, this.model);
      gl.uniformMatrix4fv(bModel, false, this.model);
      gl.uniform3fv(bCol, r.activated ? [1, 0.78, 0.28] : isTgt ? [1, 0.88, 0.42] : [0.25, 0.86, 0.94]);
      gl.uniform1f(bOp, r.activated ? 0.34 : isTgt ? 0.28 : 0.16);
      gl.drawArrays(gl.TRIANGLES, 0, this.beamGpu.vertexCount);
    }
    if (world.quests.customPin) {
      const pin = world.quests.customPin;
      mat4FromTransform(pin.x, Math.max(0.5, world.terrain.getWalkableHeight(pin.x, pin.z)), pin.z, 0, 0, 0, 0.9, 0.75, 0.9, this.model);
      gl.uniformMatrix4fv(bModel, false, this.model);
      gl.uniform3fv(bCol, [1, 0.56, 0.28]); gl.uniform1f(bOp, 0.32);
      gl.drawArrays(gl.TRIANGLES, 0, this.beamGpu.vertexCount);
    }

    // 6. Dust & Wake Particles
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const count = Math.min(this.maxParticles, world.particles.length);
    if (count > 0) {
      for (let i = 0; i < count; i += 1) {
        const pt = world.particles[i];
        this.pPos[i*3] = pt.x; this.pPos[i*3+1] = pt.y; this.pPos[i*3+2] = pt.z;
        this.pSize[i] = pt.size * (1 + (1 - pt.life / pt.maxLife) * 0.9);
        this.pCol[i*4] = pt.r; this.pCol[i*4+1] = pt.g; this.pCol[i*4+2] = pt.b;
        this.pCol[i*4+3] = clamp((pt.life / pt.maxLife) * 0.65, 0, 0.7);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pPosBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pPos.subarray(0, count * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pSizeBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pSize.subarray(0, count));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pColBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pCol.subarray(0, count * 4));
      gl.useProgram(this.particleProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.particleProg, 'uViewProj'), false, this.viewProj);
      gl.uniform1f(gl.getUniformLocation(this.particleProg, 'uViewportHeight'), this.canvas.height);
      gl.bindVertexArray(this.pVao);
      gl.drawArrays(gl.POINTS, 0, count);
    }

    gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
  }
}
