// The light model for Same Light's sphere.
//
// Real structure: every entry is a point source seen through a lens at night. A point source images as
// an Airy core plus a faint, wide scattering halo (lens flare and atmosphere), and a camera exposed for
// the dark sky clips the brightest cores to white.
//
// Model: the core is a Gaussian (the standard approximation of the Airy disk's central lobe); the halo
// is a Moffat profile (the standard fit for seeing and lens scatter, beta about 1.6 here). Each point is
// drawn on a camera-facing quad and added to the frame (additive blending), so overlapping light sums
// like light does. The bloom pass then spreads only what is brighter than the dark-adapted threshold.
//
// Depth is commonness: radius = R_CORE + (R_SHELL - R_CORE) * s^1.4, where s is the PRD's uniqueness
// score divided by 100. It is computed here from n and ln N, so one uniform moves every light when N grows.
//
// Mesopic colour: dim lights lose colour to a dark-adapted eye, so colour follows how much light a point
// carries. Members and the leads of small clusters keep about a third of their tier's colour; a lead shows
// all of it only once its cluster is big, and a highlighted cluster always does.
//
// Tier behaviours, each from its namesake (all frozen when motion is off):
//   candlelight  slow wander and a soft flicker (a flame in still air)
//   firefly      a 0.3 s flash every 5.5 s (the male Photinus pyralis courtship interval), dim between
//   aurora       slow curtain shimmer; members at the cluster's edge take the 630 nm red oxygen line
//   supernova    a hotter, tighter core and a slow breath (still faint: a singleton is one faint point)
//
// Approximations: no wavelength-dependent Airy rings, no chromatic aberration, and the halo is cut off at
// four and a half core widths, where it has fallen below the discard level, so the quad stays small (fill rate is the real cost of particles).

export const LIGHT_VERT = /* glsl */ `
attribute vec3 aDir;
attribute vec3 aOffset;
attribute vec4 aData;

uniform float uLogN;
uniform float uTime;
uniform float uMotion;
uniform float uPixelRatio;
uniform float uSizeScale;
uniform vec2 uViewport;
uniform float uLod;
uniform float uCap;
uniform float uHighlight;
uniform float uHighlightAmt;
uniform float uPulse;
uniform float uDim;
uniform float uExposure;
uniform vec3 uTier[6];
uniform vec3 uAuroraRed;

varying vec3 vColor;
varying vec2 vUv;
varying float vSharp;

const float R_CORE = 0.14;
const float R_SHELL = 1.0;
const float HALF = 4.5;
const float MEMBER_CHROMA = 0.35;
// A lead's colour comes in between these cluster sizes (ln of about 150 and 1,000 people).
const float CHROMA_LN_FROM = 5.0;
const float CHROMA_LN_TO = 6.9;

void main() {
  float n = aData.x;
  float idx = aData.y;
  float seed = aData.z;
  float member = aData.w;

  float s = n <= 1.0 || uLogN <= 0.0 ? 1.0 : clamp(1.0 - log(n) / uLogN, 0.0, 1.0);
  float r = R_CORE + (R_SHELL - R_CORE) * pow(s, 1.4);
  float score = floor(s * 100.0 + 0.5);
  int tier = score < 20.0 ? 0 : score < 40.0 ? 1 : score < 60.0 ? 2 : score < 80.0 ? 3 : score < 95.0 ? 4 : 5;

  vec3 d = aDir;
  vec3 helper = abs(d.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 u = normalize(cross(helper, d));
  vec3 v = cross(d, u);
  float spread = 0.008 + 0.0105 * log(max(n, 1.0));
  float t = uTime * uMotion;

  vec3 off = aOffset;
  float bright = 1.0;
  vec3 color = uTier[tier];
  float sharp = 1.0;

  if (tier == 2) {
    off.xy += vec2(sin(t * 0.7 + seed * 6.28), cos(t * 0.53 + seed * 9.0)) * 0.12 * uMotion;
    bright *= 1.0 + 0.14 * sin(t * 9.0 + seed * 40.0) * sin(t * 3.1 + seed * 17.0) * uMotion;
  } else if (tier == 3) {
    float ph = fract(t / 5.5 + seed);
    float flash = smoothstep(0.0, 0.02, ph) * (1.0 - smoothstep(0.035, 0.055, ph));
    bright *= mix(1.0, 0.5 + 1.6 * flash, uMotion);
  } else if (tier == 4) {
    float edge = smoothstep(0.45, 1.1, length(aOffset.xy));
    color = mix(color, uAuroraRed, edge * 0.85);
    bright *= 1.0 + 0.16 * sin(t * 0.8 + dot(aOffset.xy, vec2(3.0, 1.3)) + seed) * uMotion;
  } else if (tier == 5) {
    sharp = 1.7;
    bright *= 1.0 + 0.08 * sin(t * 0.4 + seed * 6.28) * uMotion;
  }

  vec3 center = d * r;
  vec3 world = center + (u * off.x + v * off.y) * spread + d * off.z * spread;

  // Far-side clusters collapse into their lead sprite once the sphere holds more than the LOD threshold.
  vec4 vc = modelViewMatrix * vec4(center, 1.0);
  vec4 v0 = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float facing = (vc.z - v0.z) / max(r, 0.001);
  float far = uLod * (1.0 - smoothstep(-0.45, -0.05, facing));
  float m = min(n, uCap);
  float lead = member < 0.5 ? 1.0 : 0.0;
  float collapse = mix(1.0, lead, far);
  bright *= mix(1.0, lead * sqrt(m), far);
  // Brightness = cluster size (PRD): a cluster bigger than the cap glows brighter and wider at its lead,
  // so mass still reads; a singleton stays one faint point.
  float mass = lead * log(max(1.0, n / max(m, 1.0)));
  bright *= 1.0 + 0.5 * mass;

  float hi = idx == uHighlight ? 1.0 : 0.0;
  // Auto-exposure: every light dims with the crowd so the sum never clips; the highlighted cluster
  // (your landing, a deep link) is drawn at full strength.
  bright *= mix(uExposure, 1.0, hi * uHighlightAmt);
  bright *= 1.0 + hi * (uHighlightAmt * 1.2 + uPulse * 2.5);
  bright *= mix(1.0, 0.55, uDim * (1.0 - hi));

  vec4 mv = modelViewMatrix * vec4(world, 1.0);
  float depth = max(0.2, -mv.z);
  float sigma = 0.85 * uPixelRatio * uSizeScale * pow(3.6 / depth, 0.6) * (1.0 + lead * 0.25 + 0.15 * mass) * mix(1.0, 1.0 + 0.2 * log(m + 1.0), far);
  sigma *= collapse;
  vec4 clip = projectionMatrix * mv;
  vec2 px = position.xy * sigma * HALF;
  clip.xy += px / (uViewport * 0.5) * clip.w;
  gl_Position = clip;

  // Mesopic vision: dim lights lose colour to the dark-adapted eye (the Purkinje shift). Members, and the
  // leads of small clusters, keep MEMBER_CHROMA of their tier's chroma. A lead gains the rest as its
  // cluster grows, by real size rather than by points drawn, so a phone (which may draw one point per
  // cluster, every one a lead) shows the same sky as a laptop. A highlight keeps all of it. A far-side
  // cluster collapsed to its lead is seen through the sphere, so it is mesopic too.
  float big = smoothstep(CHROMA_LN_FROM, CHROMA_LN_TO, log(max(n, 1.0)));
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(luma), color, max(max(lead * big * (1.0 - far), hi), MEMBER_CHROMA));

  vUv = position.xy * HALF;
  vColor = color * bright;
  vSharp = sharp;
}
`

export const LIGHT_FRAG = /* glsl */ `
varying vec3 vColor;
varying vec2 vUv;
varying float vSharp;

void main() {
  float d2 = dot(vUv, vUv);
  float core = exp(-0.5 * d2 * vSharp);
  float halo = 0.055 * pow(1.0 + d2 / 2.5, -1.6);
  float edge = 1.0 - smoothstep(14.0, 20.0, d2);
  float I = (core * 1.4 + halo) * edge;
  if (I < 0.002) discard;
  gl_FragColor = vec4(vColor * I, 1.0);
}
`

// Atmosphere, never points: the twilight limb on the sphere's rim and the haze of the warm core. Both are
// continuous gradients, so nothing decorative can be mistaken for an entry.
export const ATMOS_VERT = /* glsl */ `
varying vec2 vP;
uniform float uExtent;
void main() {
  vP = position.xy * uExtent;
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mv.xy += position.xy * uExtent;
  gl_Position = projectionMatrix * mv;
}
`

export const ATMOS_FRAG = /* glsl */ `
varying vec2 vP;
uniform vec3 uLimb;
uniform vec3 uCore;
uniform float uLimbAmt;
uniform float uCoreAmt;
uniform float uLimbR;
void main() {
  float rho = length(vP);
  // Limb: a thin band where the line of sight grazes the shell, brightest just inside the rim.
  float band = exp(-pow((rho - uLimbR) / 0.035, 2.0)) + 0.35 * exp(-pow((rho - uLimbR) / 0.12, 2.0));
  float inner = (1.0 - smoothstep(uLimbR - 0.5, uLimbR + 0.02, rho)) * 0.025;
  float limb = (band + inner) * uLimbAmt;
  // Core haze: everyone's common moments, scattered into one warm glow.
  float haze = (exp(-rho * rho / (2.0 * 0.16 * 0.16)) + 0.25 * exp(-rho * rho / (2.0 * 0.4 * 0.4))) * uCoreAmt;
  vec3 c = uLimb * limb + uCore * haze;
  if (max(c.r, max(c.g, c.b)) < 0.0005) discard;
  gl_FragColor = vec4(c, 1.0);
}
`

// The night behind the sphere, matching the page's CSS sky (gradient interpolated in sRGB, like CSS),
// with half a code value of dither so the dark ramp never bands.
export const SKY_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`

export const SKY_FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uLow;
vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  float y = 1.0 - vUv.y;
  vec3 c = y < 0.55 ? mix(uTop, uMid, y / 0.55) : mix(uMid, uLow, (y - 0.55) / 0.85);
  c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(toLinear(c), 1.0);
}
`
