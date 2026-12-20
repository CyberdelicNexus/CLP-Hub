import { NOISE_GLSL } from "@/components/landing/orb-noise";

/**
 * The breathing mirror's shaders (D-177). Three passes, all full-screen:
 *
 * 1. FLOW (small, kept between frames): how the body is moving. Each new mask
 *    is compared with the last one; where the outline has moved, the speed
 *    and direction of that movement is written in, and it then drifts and
 *    fades. Red and green are the movement (view widths and heights per
 *    second), blue the last mask, so the next one has something to compare.
 * 2. SMOKE (small, kept between frames): the smoke itself. Each frame starts
 *    from the last one, carried along by the movement, a slow curl of its
 *    own, a rise, and the breath (in towards the heart on the in-breath, out
 *    on the out-breath); it fades fast once it is further from the body than
 *    the reach allows, so it keeps its distance. Red is how much smoke there
 *    is, green and blue how far it has been pushed (its texture goes with
 *    it, then settles back), alpha its heat (fresh from a movement: brighter).
 * 3. PICTURE: the camera's image, the outline, the aura, and the smoke in two
 *    layers: a fuzzy fog (the kept smoke) and luminous veins (a short march
 *    through a turbulent volume, mostly on the body). Both are shaded by a
 *    guess at the body's depth (its outline, inflated) and the face's relief
 *    (what stands out in the camera's image), so the body keeps its volume
 *    when the room has gone. Coloured from a gradient of one to four colours.
 *
 * Round the head (D-190), the picture draws the veins and the fog's grain as
 * if on a rounded head that turns with the person: the face landmarker gives
 * only where the head is, its size and its turn, and the effect fades out
 * smoothly with distance from it. No mesh is drawn, so there is no edge.
 *
 * Two small textures kept between frames is what lets the smoke answer a
 * movement and leave a wake, instead of being a pattern seen through the body.
 * Without float textures to keep them in, the picture draws the smoke where
 * the body is, as before, and the wisps still move.
 */
export const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const COMMON = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uMask;
uniform vec4 uMap;
uniform float uAspect;

// This pixel in the view (0..1, top left).
vec2 view() { return vec2(vUv.x * 0.5 + 0.5, 0.5 - vUv.y * 0.5); }
// From the view to the camera's image, mirrored and cropped to cover.
vec2 src(vec2 s) { return vec2(s.x * uMap.x + uMap.y, s.y * uMap.z + uMap.w); }
// From the view to the kept textures, whose rows run bottom up.
vec2 tc(vec2 s) { return vec2(s.x, 1.0 - s.y); }
// The outline. Red: the body. Green: the near blur. Blue: the far blur. Alpha: the widest.
vec4 rawField(vec2 s) { return texture2D(uMask, src(s)); }
`;

export const FLOW_FRAG = `${COMMON}
uniform sampler2D uFlow;
uniform vec2 uTexel;
uniform float uDt;
uniform float uMaskNew;
uniform float uMaskDt;
uniform float uInject;
uniform float uMotion;
uniform float uTrail;

void main() {
  vec2 s = view();
  vec4 here = texture2D(uFlow, tc(s));
  // The movement carries itself along, spreads a little, and fades.
  vec2 v = texture2D(uFlow, tc(s - here.xy * uDt)).xy;
  vec2 around = (texture2D(uFlow, tc(s + vec2(uTexel.x, 0.0))).xy + texture2D(uFlow, tc(s - vec2(uTexel.x, 0.0))).xy
    + texture2D(uFlow, tc(s + vec2(0.0, uTexel.y))).xy + texture2D(uFlow, tc(s - vec2(0.0, uTexel.y))).xy) * 0.25;
  v = mix(v, around, 0.3);
  v *= exp(-uDt / mix(0.25, 1.1, uTrail));

  float last = here.z;
  if (uMaskNew > 0.5) {
    float now = rawField(s).g;
    if (uInject > 0.5) {
      // Where the outline moved: how fast, across it (the change over the slope).
      vec2 e = uTexel * 1.5;
      vec2 slope = vec2(rawField(s + vec2(e.x, 0.0)).g - rawField(s - vec2(e.x, 0.0)).g,
                        rawField(s + vec2(0.0, e.y)).g - rawField(s - vec2(0.0, e.y)).g) / (2.0 * e);
      float change = now - last;
      vec2 moved = -(change / uMaskDt) * slope / (dot(slope, slope) + 4.0);
      float speed = length(moved);
      if (speed > 1.6) moved *= 1.6 / speed;
      v = mix(v, moved * uMotion, clamp(abs(change) * 6.0, 0.0, 1.0));
    }
    last = now;
  }
  gl_FragColor = vec4(v, last, 1.0);
}`;

export const SMOKE_FRAG = `${COMMON}
uniform sampler2D uSmoke;
uniform sampler2D uFlow;
uniform float uDt;
uniform float uTime;
uniform float uMaskOn;
uniform float uLevel;
uniform float uReach;
uniform float uTrail;
uniform float uSwirl;
uniform float uBreath;
uniform vec2 uHeart;
${NOISE_GLSL}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v / 0.875;
}

void main() {
  vec2 s = view();
  vec2 q = vec2(s.x * uAspect, s.y);
  vec2 body = texture2D(uFlow, tc(s)).xy;
  vec2 bodyQ = vec2(body.x * uAspect, body.y);

  // Its own slow curl: the turn of a drifting noise, so it neither gathers nor thins.
  vec2 c = q * 2.2 + vec2(0.0, uTime * 0.12);
  float e = 0.03;
  vec2 curl = vec2(fbm3(c + vec2(0.0, e)) - fbm3(c - vec2(0.0, e)), fbm3(c - vec2(e, 0.0)) - fbm3(c + vec2(e, 0.0))) / (2.0 * e);
  vec2 swirl = curl * 0.035 * uSwirl;

  // The breath: towards the heart while it fills, away while it empties, strongest near it.
  vec2 rel = q - vec2(uHeart.x * uAspect, uHeart.y);
  float r = length(rel);
  vec2 breath = -(rel / max(r, 0.001)) * uBreath * 0.14 * smoothstep(0.75, 0.1, r) * smoothstep(0.0, 0.06, r);

  vec2 rise = vec2(0.0, -0.035);
  vec2 drift = swirl + breath + rise + bodyQ;
  vec4 last = texture2D(uSmoke, tc(s - vec2(drift.x / uAspect, drift.y) * uDt));

  // Where it may be: inside the reach it lingers, beyond it it goes quickly.
  vec4 f = rawField(s) * uMaskOn;
  float from = mix(0.34, 0.02, uReach);
  float allowed = smoothstep(from - 0.1, from + 0.12, f.a);
  float life = mix(mix(0.1, 0.7, uTrail), mix(0.6, 3.2, uTrail), allowed);
  float heat = max(last.w * exp(-uDt / 0.7), clamp(length(bodyQ) * 1.4, 0.0, 1.0) * allowed);
  // Born uneven, so it is a fog with a grain of its own that the flow then carries; thicker where a movement stirs it.
  float grain = smoothstep(0.2, 0.8, fbm3(q * 3.0 + vec2(uTime * 0.04, uTime * 0.2)));
  float fill = smoothstep(from, from + mix(0.4, 0.28, uLevel), f.a) * (0.4 + 0.6 * grain) * (1.0 + heat);

  float amount = last.x * exp(-uDt / life);
  amount += max(0.0, fill - amount) * (1.0 - exp(-uDt * 3.0));
  // How far the veins have been pushed: fully by the breath, only a little by a movement (the wake carries that), then they settle back.
  vec2 pushed = (last.yz + (bodyQ * 0.3 + breath) * uDt) * exp(-uDt / mix(0.6, 1.6, uTrail));
  gl_FragColor = vec4(min(amount, 2.0), pushed, heat);
}`;

export const PICTURE_FRAG = `${COMMON}
uniform sampler2D uVideo;
uniform sampler2D uSmoke;
uniform float uReliefOn;
uniform float uHeadOn;
uniform vec2 uHeadCenter;
uniform vec2 uHeadRadius;
uniform mat3 uHeadTurn;
uniform float uTime;
uniform float uSmokeTime;
uniform float uLevel;
uniform float uDissolve;
uniform float uVideoOn;
uniform float uMaskOn;
uniform float uSimOn;
uniform float uKeep;
uniform float uReach;
uniform float uDensity;
uniform float uDetail;
uniform float uAura;
uniform float uOutline;
uniform float uFog;
uniform float uVeins;
uniform float uDepth;
uniform vec2 uHeart;
uniform vec3 uStops[4];
uniform float uStopCount;
uniform float uGradient;
uniform float uColorShift;
${NOISE_GLSL}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v / 0.875;
}

vec4 field(vec2 s) { return rawField(s) * uMaskOn; }

// Turbulence: a point pushed by its own waves, octave by octave, then the folds
// of layered sine waves summed. Only sines of smooth values, so every GPU agrees (D-126).
float turbulence(vec3 p, float t) {
  float sum = 0.0;
  float a = 1.0;
  for (int i = 0; i < 5; i++) {
    p += cos(0.7 * t + p.yzx * 1.1) * 0.22;
    sum += abs(dot(sin(0.1 * t + p * a), vec3(0.577))) / a;
    a *= 2.0;
  }
  return sum;
}

// The smoke's light: a short march through the turbulent volume behind a
// point, glowing where it passes close to the folds. Detail sets the grain:
// broad soft volumes at 0, fine bright wisps at 1. The march starts on the
// screen (shifted round the head, see aroundHead) and goes straight in.
float march(vec3 start, vec3 into, float t) {
  float sharp = mix(1.6, 5.0, uDetail);
  float glow = 0.0;
  for (int i = 0; i < 10; i++) {
    vec3 p = start + into * (float(i) * 0.4) + vec3(0.0, t * 0.12, t * 0.15);
    float a = 0.05 * t + p.z / 6.0;
    p.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xy;
    glow += 1.0 / (abs(0.9 - turbulence(p, t)) * sharp + 0.06);
  }
  return glow * 0.017;
}

float grainScale() { return mix(2.6, 5.0, uDetail); }

// Round the head: where the smoke is drawn from, as if on a rounded head that turns with
// the person. The shift (in view heights) from the flat place, faded out with distance from the head.
vec3 aroundHead(vec2 q) {
  vec2 d = (q - vec2(uHeadCenter.x * uAspect, uHeadCenter.y)) / uHeadRadius;
  float r = length(d);
  float w = smoothstep(1.35, 0.5, r) * uHeadOn;
  if (w < 0.001) return vec3(0.0);
  // The point of a rounded head seen here (y down, z away from the camera), and that point on the head itself.
  float front = sqrt(max(0.0, 1.0 - min(r * r, 1.0)));
  vec3 seen = vec3(d, -front);
  vec3 onHead = uHeadTurn * seen;
  // Towards the rim the surface turns away, so the smoke there comes from further round: it curves.
  vec3 shift = (onHead - seen) + vec3(d * (1.0 - front) * 0.35, 0.0);
  return shift * vec3(uHeadRadius, uHeadRadius.y) * w;
}

// The body's colours: one to four stops, eased from one to the next along x (0..1).
vec3 ramp(float x) {
  float y = clamp(x, 0.0, 1.0) * (uStopCount - 1.0);
  vec3 c = uStops[0];
  for (int i = 1; i < 4; i++) {
    float at = float(i);
    if (at < uStopCount) c = mix(c, uStops[i], smoothstep(at - 1.0, at, y));
  }
  return c;
}

// The body's depth, guessed from its outline: deepest in the middle, as if inflated.
float depthAt(vec2 s) {
  vec4 f = field(s);
  return f.b * 0.6 + f.a * 0.4;
}

void main() {
  vec2 s = view();
  vec2 q = vec2(s.x * uAspect, s.y);
  float t = uTime;
  float d = uDissolve;

  vec3 video = texture2D(uVideo, src(s)).rgb;
  vec4 f = field(s);
  float m = smoothstep(0.3, 0.7, f.r);

  vec3 energy = vec3(0.0);
  if (d > 0.002 && uMaskOn > 0.002) {
    float outside = 1.0 - m;

    // The outline and the aura, read where they are.
    vec2 flow = vec2(fbm3(q * 2.2 + vec2(0.0, t * 0.22)), fbm3(q * 2.2 + vec2(4.7, t * 0.22) + 2.3)) - 0.5;
    vec4 fb = field(s + vec2(flow.x / uAspect, flow.y) * 0.05 + vec2(0.0, 0.035 + 0.025 * uLevel));
    float edge = clamp(f.g * (1.0 - f.g) * 4.0, 0.0, 1.0);
    edge = edge * edge;
    float rim = smoothstep(0.06, 0.5, f.g) * outside;
    float aura = smoothstep(0.0, mix(0.5, 0.26, uLevel), fb.b) * outside;

    // The smoke: kept between frames (SMOKE_FRAG), or, without that, where the body is.
    vec4 kept = texture2D(uSmoke, tc(s));
    float from = mix(0.34, 0.02, uReach);
    float here = smoothstep(from, from + mix(0.4, 0.28, uLevel), f.a);
    float carried = mix(here * 0.7, kept.x, uSimOn);
    vec2 pushed = kept.yz * uSimOn;
    float heat = kept.w * uSimOn;
    vec2 hq = vec2(uHeart.x * uAspect, uHeart.y);
    float fromHeart = length(q - hq);

    // Volume: the guessed depth's slope, lit from above and in front, with a light at the edges;
    // and the face's own relief, from the camera's image: what stands out of its surroundings catches the light.
    vec2 e = vec2(0.008 / uAspect, 0.008);
    vec3 normal = normalize(vec3(
      (depthAt(s - vec2(e.x, 0.0)) - depthAt(s + vec2(e.x, 0.0))) / 0.016,
      (depthAt(s + vec2(0.0, e.y)) - depthAt(s - vec2(0.0, e.y))) / 0.016,
      3.0));
    vec3 keyLight = normalize(vec3(-0.35, 0.55, 0.75));
    float lit = max(dot(normal, keyLight), 0.0);
    float edgeLight = 1.0 - normal.z;
    // The form's light and shade: the camera's image from its small copies (mipmaps), a soft one against a
    // wide one, so only the volume is left: brow, cheekbones, the hollows of the eyes, never a picture.
    vec3 luma = vec3(0.299, 0.587, 0.114);
    float soft = dot(texture2D(uVideo, src(s), 4.5).rgb, luma);
    float wide = dot(texture2D(uVideo, src(s), 7.0).rgb, luma);
    float relief = clamp((soft - wide) * 3.0, -1.0, 1.0) * m * uVideoOn * uReliefOn;
    float volume = mix(1.0, 0.45 + 0.9 * lit + 0.35 * edgeLight, clamp(uDepth, 0.0, 1.0) * m) * (1.0 + 0.5 * uDepth * exp(-fromHeart * 4.0));
    volume *= 1.0 + relief * 0.6 * uDepth;

    float smoke = 0.0;
    if (carried > 0.004 || here > 0.004) {
      vec3 wrap = aroundHead(q);
      vec2 at = q - pushed + wrap.xy;
      // Fog: the kept smoke, fuzzy, its fine grain rising (and curving round the head).
      float fuzz = 0.55 + 0.9 * fbm((q + wrap.xy) * 4.5 + vec2(t * 0.03, t * 0.25));
      float fog = carried * fuzz * 0.32 * uFog;
      // Veins: the luminous folds, mostly on the body itself.
      float w = march(vec3(at, wrap.z) * grainScale(), vec3(0.0, 0.0, 1.0), uSmokeTime);
      float veins = max(here, carried * 0.5) * 1.3 * w * w * (1.0 + 0.8 * heat) * uVeins;
      smoke = (fog + veins) * volume;
    }

    float lift = mix(0.75, 1.2, uLevel);
    float sm = 1.0 - exp(-smoke * uDensity * lift * 1.6);
    // Where in the colours this point sits: by how thick the smoke is, by height, or by distance from the heart; flowing if asked.
    float x = uGradient < 0.5 ? clamp(sm * 1.1 + aura * 0.15, 0.0, 1.0) : uGradient < 1.5 ? 1.0 - s.y : clamp(fromHeart / 0.6, 0.0, 1.0);
    x = 1.0 - abs(fract((x + uColorShift) * 0.5) * 2.0 - 1.0);
    vec3 mid = ramp(x);
    vec3 deep = mid * 0.6;
    vec3 light = mid + (1.0 - mid) * 0.5;

    vec3 glow = light * aura * 0.32 * uAura + mid * rim * 0.45 * uAura + mix(vec3(1.0), light, 0.3) * edge * 0.55 * uOutline;
    glow += light * max(relief, 0.0) * 0.12 * uDepth * here;
    glow = 1.0 - exp(-glow * lift * 1.6);
    // The smoke saturates to its own colour, never to white: deep where thin, the colour itself, paler where thickest or hot.
    vec3 haze = mix(deep, mid, smoothstep(0.2, 0.75, sm));
    haze = mix(haze, light, clamp(smoothstep(0.7, 1.0, sm) * 0.4 + heat * 0.3, 0.0, 1.0)) * sm;
    energy = (1.0 - (1.0 - glow) * (1.0 - haze)) * d;
  }

  // The room cools and goes; a trace of the body stays.
  float lum = dot(video, vec3(0.299, 0.587, 0.114));
  vec3 cool = mix(video, lum * vec3(0.74, 0.82, 1.0) * 1.08, 0.35);
  vec3 graded = mix(video, cool, smoothstep(0.0, 0.7, d));
  float keep = mix(1.0, m * uKeep, d) * uVideoOn;

  float alpha = clamp(keep + max(energy.r, max(energy.g, energy.b)), 0.0, 1.0);
  vec3 col = min(graded * keep + energy, vec3(alpha));
  gl_FragColor = vec4(col, alpha);
}`;
