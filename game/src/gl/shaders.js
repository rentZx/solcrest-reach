// Custom WebGL2 GLSL 300 es shaders: painterly sky, smooth organic terrain, stylized meshes, water, and FX.

export const SKY_VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vNdc;
void main() {
  vNdc = POS[gl_VertexID];
  gl_Position = vec4(vNdc, 0.9999, 1.0);
}`;

export const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vNdc;
out vec4 fragColor;

uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uSunColor;
uniform float uTime;

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
    mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float cloudFbm(vec2 p) {
  float v = 0.0;
  float a = 0.54;
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = p * 2.04 + vec2(11.3, 4.7);
    a *= 0.48;
  }
  return v;
}

void main() {
  vec4 farP = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(farP.xyz / farP.w - uCamPos);
  vec3 L = normalize(uSunDir);

  float h = clamp(dir.y, 0.0, 1.0);
  vec3 midSky = mix(uHorizonColor, uZenithColor, 0.42);
  vec3 sky = mix(uHorizonColor, midSky, smoothstep(0.0, 0.24, h));
  sky = mix(sky, uZenithColor, smoothstep(0.16, 0.85, h));

  // Warm atmospheric scattering around solar azimuth
  float sunDot = max(dot(dir, L), 0.0);
  sky += uSunColor * pow(sunDot, 4.0) * 0.34 * (1.0 - h * 0.5);
  sky += uSunColor * pow(sunDot, 32.0) * 0.42;

  // Glowing solar disc
  float disc = smoothstep(0.9975, 0.999, sunDot);
  sky = mix(sky, vec3(1.0, 0.98, 0.9), disc);

  // Soft sunlit painterly clouds
  if (dir.y > 0.02) {
    vec2 uv = dir.xz / (dir.y + 0.18) * 1.05 + vec2(uTime * 0.005, -uTime * 0.002);
    float c = cloudFbm(uv);
    float mask = smoothstep(0.52, 0.77, c) * smoothstep(0.02, 0.2, dir.y) * smoothstep(0.9, 0.36, dir.y);
    vec3 cloudWarm = mix(uHorizonColor * 1.05 + vec3(0.12), vec3(1.0, 0.96, 0.9), 0.52 + 0.48 * pow(sunDot, 2.0));
    sky = mix(sky, cloudWarm, mask * 0.74);
  } else {
    // Seamless horizon-to-sea atmospheric mist transition
    vec3 seaMist = mix(uHorizonColor, uZenithColor * 0.62 + uHorizonColor * 0.38, smoothstep(0.0, -0.18, dir.y));
    sky = mix(uHorizonColor, seaMist, smoothstep(0.0, -0.08, dir.y));
  }

  fragColor = vec4(sky, 1.0);
}`;

export const TERRAIN_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aRoad;

uniform mat4 uViewProj;

out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vColor;
out float vRoad;

void main() {
  vWorldPos = aPos;
  vNormal = aNormal;
  vColor = aColor;
  vRoad = aRoad;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

export const TERRAIN_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vColor;
in float vRoad;

out vec4 fragColor;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uGroundAmbient;
uniform vec3 uHorizonColor;
uniform vec3 uShadowPosA;
uniform float uShadowRadA;
uniform vec3 uShadowPosB;
uniform float uShadowRadB;

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float snoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
    mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - vWorldPos);
  float dist = length(uCamPos - vWorldPos);

  // Smooth organic multi-scale painterly surface detail (zero pixelation)
  float macroPatch = snoise(vWorldPos.xz * 0.045) - 0.5;
  float microBrush = (snoise(vWorldPos.xz * 0.24) - 0.5) * smoothstep(220.0, 18.0, dist);
  float windSweep = sin(vWorldPos.x * 0.16 + vWorldPos.z * 0.09 + macroPatch * 3.0) * 0.022 * smoothstep(140.0, 15.0, dist);

  vec3 base = vColor;
  base *= 1.0 + macroPatch * 0.14 + microBrush * 0.09 + windSweep;

  // Layered canyon rock strata on steep cliffs
  float strata = sin(vWorldPos.y * 0.85 + macroPatch * 3.2) * 0.075;
  float steep = smoothstep(0.84, 0.56, N.y);
  base += vec3(strata, strata * 0.68, strata * 0.42) * steep;

  // Subtle sunlit road verge blend under the 3D road ribbon
  if (vRoad > 0.18) {
    base = mix(base, vec3(0.79, 0.71, 0.56) * (0.97 + microBrush * 0.08), smoothstep(0.18, 0.72, vRoad) * 0.65);
  }

  // Painterly warm key light + cool sky hemisphere bounce
  float ndl = dot(N, L);
  float diffuse = smoothstep(-0.15, 0.85, ndl) * 0.82 + max(ndl, 0.0) * 0.24;
  vec3 ambient = mix(uGroundAmbient, uSkyAmbient, N.y * 0.5 + 0.5);
  vec3 lit = base * (ambient + uSunColor * diffuse);

  // Sunlit ridge crest glow
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0) * max(ndl, 0.0);
  lit += uSunColor * fresnel * 0.13;

  // Grounded soft contact shadows under courier & rover
  float dA = length(vWorldPos.xz - uShadowPosA.xz);
  float sA = smoothstep(uShadowRadA * 0.35, uShadowRadA * 1.2, dA);
  float hA = smoothstep(5.5, 0.0, abs(vWorldPos.y - uShadowPosA.y));
  lit *= mix(1.0, 0.48 + 0.52 * sA, hA);

  float dB = length(vWorldPos.xz - uShadowPosB.xz);
  float sB = smoothstep(uShadowRadB * 0.42, uShadowRadB * 1.22, dB);
  float hB = smoothstep(5.5, 0.0, abs(vWorldPos.y - uShadowPosB.y));
  lit *= mix(1.0, 0.5 + 0.5 * sB, hB);

  // Exponential height-aware atmospheric perspective
  float fogAmount = 1.0 - exp(-pow(dist * 0.00095, 1.45));
  fogAmount = clamp(fogAmount * smoothstep(160.0, -8.0, vWorldPos.y * 0.4), 0.0, 0.84);
  float sunScatter = pow(max(dot(-V, L), 0.0), 4.0);
  vec3 fogCol = mix(uHorizonColor, uSunColor * 1.04, sunScatter * 0.34);

  fragColor = vec4(mix(lit, fogCol, fogAmount), 1.0);
}`;

export const MESH_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;

uniform mat4 uModel;
uniform mat4 uViewProj;

out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vColor;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = mat3(uModel) * aNormal;
  vColor = aColor;
  gl_Position = uViewProj * wp;
}`;

export const MESH_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vColor;

out vec4 fragColor;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uGroundAmbient;
uniform vec3 uHorizonColor;
uniform vec3 uTint;
uniform float uEmissive;

void main() {
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - vWorldPos);
  float dist = length(uCamPos - vWorldPos);

  vec3 base = vColor * uTint;
  float ndl = dot(N, L);
  float cel = mix(max(ndl, 0.0), smoothstep(-0.12, 0.58, ndl), 0.42);
  vec3 ambient = mix(uGroundAmbient, uSkyAmbient, N.y * 0.5 + 0.5);
  vec3 lit = base * (ambient * 1.12 + uSunColor * cel * 0.95);

  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * (0.28 + 0.72 * max(ndl, 0.0));
  lit += uSunColor * rim * 0.24;
  lit = mix(lit, base * 1.28, clamp(uEmissive, 0.0, 1.0));

  float fogAmount = clamp((1.0 - exp(-pow(dist * 0.00086, 1.45))) * (1.0 - uEmissive * 0.68), 0.0, 0.8);
  float sunScatter = pow(max(dot(-V, L), 0.0), 4.0);
  vec3 fogCol = mix(uHorizonColor, uSunColor * 1.04, sunScatter * 0.32);

  fragColor = vec4(mix(lit, fogCol, fogAmount), 1.0);
}`;

export const WATER_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aDepth;

uniform mat4 uViewProj;
uniform float uTime;

out vec3 vWorldPos;
out float vDepth;

void main() {
  vec3 p = aPos;
  float wave = sin(p.x * 0.09 + uTime * 1.5) * 0.1 + cos(p.z * 0.11 - uTime * 1.2) * 0.08;
  p.y += wave * smoothstep(0.0, 2.5, aDepth);
  vWorldPos = p;
  vDepth = aDepth;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

export const WATER_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in float vDepth;

out vec4 fragColor;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform float uTime;

void main() {
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  float dist = length(uCamPos - vWorldPos);

  float w1 = sin(vWorldPos.x * 0.24 + vWorldPos.z * 0.16 + uTime * 2.1);
  float w2 = cos(vWorldPos.x * 0.17 - vWorldPos.z * 0.27 - uTime * 1.7);
  vec3 N = normalize(vec3((w1 - w2) * 0.07, 1.0, (w1 + w2) * 0.07));

  float depthT = smoothstep(0.15, 7.5, vDepth);
  vec3 shallowCol = vec3(0.14, 0.7, 0.74);
  vec3 deepCol = vec3(0.06, 0.27, 0.48);
  vec3 waterCol = mix(shallowCol, deepCol, depthT);

  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 skyReflect = mix(uHorizonColor, uZenithColor, 0.42);
  waterCol = mix(waterCol, skyReflect, clamp(fresnel * 0.8 + 0.1, 0.0, 0.88));

  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 72.0);
  waterCol += uSunColor * spec * 1.45;

  float foamWave = sin(vDepth * 5.0 - uTime * 2.8 + w1 * 1.4);
  float shoreFoam = smoothstep(1.5, 0.08, vDepth) * smoothstep(0.05, 0.72, foamWave * 0.5 + 0.62);
  waterCol = mix(waterCol, vec3(0.97, 0.98, 0.95), shoreFoam * 0.82);

  float fogAmount = clamp(1.0 - exp(-pow(dist * 0.0012, 1.45)), 0.0, 0.94);
  float sunScatter = pow(max(dot(-V, L), 0.0), 3.5);
  vec3 fogCol = mix(uHorizonColor, uSunColor * 1.04, sunScatter * 0.34);

  float alpha = smoothstep(-0.08, 0.4, vDepth);
  fragColor = vec4(mix(waterCol, fogCol, fogAmount), clamp(alpha * 0.94, 0.0, 0.96));
}`;

export const BEAM_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;

uniform mat4 uModel;
uniform mat4 uViewProj;

out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = uViewProj * (uModel * vec4(aPos, 1.0));
}`;

export const BEAM_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;

void main() {
  float fadeY = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.1, vUv.y);
  float pulse = 0.82 + 0.18 * sin(vUv.y * 16.0 - uTime * 4.0);
  fragColor = vec4(uColor * (1.12 + 0.28 * (1.0 - vUv.y)), fadeY * pulse * uOpacity);
}`;

export const PARTICLE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aSize;
layout(location = 2) in vec4 aColor;

uniform mat4 uViewProj;
uniform float uViewportHeight;

out vec4 vColor;

void main() {
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  float dist = max(1.0, clip.w);
  gl_PointSize = clamp((aSize * uViewportHeight) / (dist * 1.35), 2.5, 74.0);
  vColor = aColor;
}`;

export const PARTICLE_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 fragColor;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float soft = pow(1.0 - r2, 1.55);
  fragColor = vec4(vColor.rgb, vColor.a * soft);
}`;
