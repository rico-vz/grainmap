import { STREAKS } from './field';
import { CALM, RAMP_SIZE } from './mapping';

export const VERTEX: string = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const SOURCE = /* glsl */ `
uniform sampler2D uSrc;
uniform vec2 uFit;
vec4 source(vec2 p) {
  vec2 uv = (p - 0.5) * uFit + 0.5;
  vec4 c = texture(uSrc, vec2(uv.x, 1.0 - uv.y));
  vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  c.a *= inside.x * inside.y;
  return c;
}`;

const LUMA_WEIGHTS = 'vec3(0.2126, 0.7152, 0.0722)';

export const LUMA: string = /* glsl */ `
precision highp float;
uniform vec2 uInvSize;
${SOURCE}
out vec4 o;
void main() {
  vec4 c = source(gl_FragCoord.xy * uInvSize);
  o = vec4(dot(c.rgb, ${LUMA_WEIGHTS}) * c.a, c.a, 0.0, 1.0);
}`;

export const FIELD: string = /* glsl */ `
precision highp float;
uniform vec4 uView;  // Target center (px) and scale (field units/px)
uniform float uHeat;
out vec4 o;

#ifdef WARP
uniform vec4 uWarp;
uint mix32(uint x) {
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  x *= 0x846ca68bu;
  x ^= x >> 16;
  return x;
}
float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p)));
  return float(mix32(q.x ^ mix32(q.y + 0x9e3779b9u)) >> 8) / 16777216.0;
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s / 0.875;
}
vec2 warp(vec2 p) {
  vec2 q = p * 1.6 + uWarp.y + uWarp.zw;
  return uWarp.x * (vec2(fbm(q), fbm(q + vec2(5.2, 1.3))) - 0.5);
}
#endif

#ifdef CONTOUR
uniform vec4 uFrame[2];
uniform vec4 uEdge;
uniform float uGain;
uniform vec4 uRing;
uniform vec4 uEnvelope;
uniform float uFloor;
uniform vec3 uGlow;
uniform float uRepeat;
uniform vec3 uDash[${4 * STREAKS}];  // Two vec3s per dash (primary then mirror)
uniform float uMirror;

float contour(vec2 v, vec4 frame, vec2 at, int firstDash) {
  float u = dot(v, frame.xy), e = at.x + dot(v, frame.zw);
#ifdef WARP
  vec2 w = warp(vec2(u, e));
  u += w.x;
  e += w.y;
#endif
  float depth = max(e, 0.0);
#ifdef STREAK
  float h = 0.0;
  for (int i = firstDash; i < firstDash + ${2 * STREAKS}; i += 2) {
    vec3 a = uDash[i], b = uDash[i + 1];
    float du = u - a.x;
    du -= uRepeat * floor(du / uRepeat + 0.5);
    float de = e - a.y - a.z * du;
    h += b.z * exp(-du * du * b.x - de * de * b.y);
  }
  float body = 1.0 - exp(-2.4 * h);
#else
  float d = depth - uEnvelope.w;
  float reach = (d * d + u * u * uEnvelope.z * uEnvelope.z) / (uEnvelope.x * uEnvelope.x);
  float r = length(vec2(u * uRing.y, e - uRing.x)) / abs(uRing.x);
  float wave = 0.5 + 0.5 * cos(6.2831853 * (uRing.z * pow(r, uRing.w) - at.y));
  float body = exp(-pow(reach, uEnvelope.y)) * mix(uFloor, 1.0, wave);
#endif
#ifdef GLOW
  float glow = uGlow.x * exp(-pow((depth * depth + u * u * uGlow.z * uGlow.z) / (uGlow.y * uGlow.y), uEnvelope.y));
  return glow + (1.0 - glow) * uGain * body;
#else
  return uGain * body;
#endif
}
#else
uniform vec4 uRot;  // Scaled rotation matrix rows
#ifdef BLOBS
uniform vec4 uBlob[2 * BLOBS];
#else
uniform vec4 uArch[2];
#endif
#endif

void main() {
  vec2 v = (gl_FragCoord.xy - uView.xy) * uView.zw;
  float h = 0.0;
#ifdef CONTOUR
  h = contour(v, uFrame[0], uEdge.xy, 0);
#ifdef MIRROR
  h = max(h, uMirror * contour(v, uFrame[1], uEdge.zw, ${2 * STREAKS}));
#endif
#else
  vec2 p = vec2(dot(uRot.xy, v), dot(uRot.zw, v));
#ifdef WARP
  p += warp(p);
#endif
#ifdef BLOBS
  for (int i = 0; i < 2 * BLOBS; i += 2) {
    vec2 d = p - uBlob[i].xy;
    vec4 m = uBlob[i + 1];
    d = vec2(dot(m.xy, d), dot(m.zw, d));
    float b = uBlob[i].z * exp(-dot(d, d));
#ifdef SUM
    h += b;
#else
    h = max(h, b);
#endif
  }
#ifdef SUM
  h = 1.0 - exp(-1.3 * h);
#endif
#else
  vec4 a = uArch[0], b = uArch[1];
  float xt = p.x - a.z, xb = p.x + a.z;
  float top = max(0.5 - p.y + a.x * xt * xt, 0.0) * a.w;
  float bot = max(p.y + 0.5 + a.y * xb * xb, 0.0) * b.x;
  h = max(exp(-top * top), b.y * exp(-bot * bot)) * exp(-p.x * p.x * b.z);
#endif
#endif
  o = vec4(clamp(h * uHeat, 0.0, 1.0), 1.0, 0.0, 1.0);
}`;

export const BLUR: string = /* glsl */ `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uInvSize;
uniform vec2 uDir;
uniform float uW[7];
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uInvSize;
  o = texture(uTex, uv) * uW[0];
  for (int i = 1; i < 7; i++) {
    vec2 d = uDir * float(i);
    o += (texture(uTex, uv + d) + texture(uTex, uv - d)) * uW[i];
  }
}`;

export const CROSSFADE: string = /* glsl */ `
precision highp float;
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uT;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  o = mix(texelFetch(uA, p, 0), texelFetch(uB, p, 0), uT);
}`;

export const MAP: string = /* glsl */ `
precision highp float;
uniform sampler2D uLum;
uniform vec4 uLumSize;
uniform float uLumPad;
uniform sampler2D uLut;    // Palette LUT with grain weight in alpha
uniform sampler2D uNoise;  // 256x256 tileable noise texture
uniform vec2 uInvSize;
uniform vec4 uRamp;        // Black point, inverse range, bands, phase
uniform float uFadeEnd;
uniform float uAmount;
uniform vec3 uNoiseAt;
uniform vec2 uGrain;
uniform vec2 uCalm;
out vec4 o;
#if SRC > 0
${SOURCE}
#endif

#ifdef CUBIC
// Use 4-tap C2 bicubic filtering because bilinear kinks show up clearly when banded.
vec4 cubic(float v) {
  vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v;
  vec4 s = n * n * n;
  float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x;
  return vec4(x, y, z, 6.0 - x - y - z) / 6.0;
}
vec4 heat(vec2 uv) {
  uv = uv * uLumSize.xy + uLumPad - 0.5;
  vec2 f = fract(uv);
  uv -= f;
  vec4 xc = cubic(f.x), yc = cubic(f.y);
  vec4 c = uv.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 off = (c + vec4(xc.yw, yc.yw) / s) * uLumSize.zzww;
  vec4 s0 = texture(uLum, off.xz), s1 = texture(uLum, off.yz), s2 = texture(uLum, off.xw), s3 = texture(uLum, off.yw);
  float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
}
#else
#define heat(uv) texture(uLum, uv)
#endif

void main() {
  vec2 uv = gl_FragCoord.xy * uInvSize;
#if SRC == 0
  float l = heat(uv).r, a = 1.0;
#else
#if SRC == 1
  vec2 la = heat(uv).rg;
  float a = clamp(la.y, 0.0, 1.0);
#else
  vec4 src = source(uv);
  float a = src.a;
#endif
  if (a < 1e-4) { o = vec4(0.0); return; }
#if SRC == 1
  float l = la.x / a;
#else
  float l = dot(src.rgb, ${LUMA_WEIGHTS});
#endif
#endif
#ifdef CALM
  l *= 1.0 - uCalm.x * (1.0 - smoothstep(${CALM.inner}, ${CALM.outer}, length(vec2((uv.x - 0.5) * ${CALM.xScale}, uv.y - 0.5)) * uCalm.y));
#endif
  float n = clamp((l - uRamp.x) * uRamp.y, 0.0, 1.0);
  float x = 1.0 - abs(mod(n * uRamp.z + uRamp.w, 2.0) - 1.0);
#ifdef FADE
  x *= smoothstep(0.0, uFadeEnd, n);
#endif
  vec4 c = texture(uLut, vec2(x * ${(RAMP_SIZE - 1) / RAMP_SIZE} + ${0.5 / RAMP_SIZE}, 0.5));
#ifdef MIX
#if SRC == 1
  vec4 src = source(uv);
#endif
  c.rgb = mix(src.rgb, c.rgb, uAmount);
  float L = dot(c.rgb, ${LUMA_WEIGHTS});
  c.a = pow(4.0 * L * (1.0 - L), 0.8);
#endif
#ifdef GRAIN
  c.rgb += (texture(uNoise, gl_FragCoord.xy * uNoiseAt.z + uNoiseAt.xy).r - 0.5) * (uGrain.x + uGrain.y * c.a);
#endif
  o = vec4(clamp(c.rgb, 0.0, 1.0) * a, a);
}`;
