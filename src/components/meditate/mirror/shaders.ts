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
// The aura's and the outline's own colours (D-196): a count of 0 follows the smoke's.
uniform vec3 uAuraStops[4];
uniform float uAuraCount;
uniform vec3 uLineStops[4];
uniform float uLineCount;
// The textures (D-196). Fog: 0 soft, 1 clouds, 2 fine grain, 3 wisps. Veins: 0 caustics, 1 threads, 2 rings, 3 plasma.
// 4 is the facilitator's own picture (D-198), tiling; without one loaded (its flag 0) the first texture instead.
uniform float uFogTexture;
uniform float uVeinTexture;
uniform sampler2D uFogPicture;
uniform sampler2D uVeinPicture;
uniform float uFogPictureOn;
uniform float uVeinPictureOn;
// Blending modes (D-197): 0 screen, 1 add, 2 lighten, 3 overlay, 4 difference, 5 exclusion.
uniform float uVeinBlend;
uniform float uAuraBlend;
uniform float uLineBlend;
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
    float turb = turbulence(p, t);
    // Each texture scaled so that on average it is about as bright as the caustics.
    if (uVeinTexture < 0.5 || uVeinTexture > 3.5) {
      // Caustics: bright where the volume passes close to one fold.
      glow += 1.0 / (abs(0.9 - turb) * sharp + 0.06);
    } else if (uVeinTexture < 1.5) {
      // Threads: the same folds, drawn finer and crisper.
      glow += 1.5 / (abs(0.9 - turb) * sharp * 3.0 + 0.025);
    } else {
      // Rings: many folds at once, like contour lines.
      glow += 2.2 / (abs(sin(turb * 6.0)) * sharp * 1.4 + 0.07);
    }
  }
  return glow * 0.017;
}

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

// The facilitator's picture as veins (D-198): the picture itself, drifting slowly, so its
// pattern reads as it is; a second, larger copy drifting the other way brightens and dims
// it in passing, like light through water. Detail sets how small it tiles.
float pictureVeins(vec2 at, float t) {
  float scale = mix(0.35, 0.9, uDetail);
  float a = luma(texture2D(uVeinPicture, at * scale + vec2(0.0, t * 0.02)).rgb);
  vec2 turned = mat2(0.8, -0.6, 0.6, 0.8) * at;
  float b = luma(texture2D(uVeinPicture, turned * scale * 0.45 + vec2(t * 0.012, -t * 0.009)).rgb);
  return 0.75 * a * (0.55 + 0.9 * b);
}

// Plasma (D-198): bold lobes where the volume is most turbulent, dark between them, no lines.
// One sample, not a march: summed through the depth, the lobes blurred into an even glow.
float plasma(vec3 start, float t) {
  vec3 p = start + vec3(0.0, t * 0.12, t * 0.15 + 1.5);
  float a = 0.05 * t;
  p.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xy;
  float lobe = smoothstep(0.9, 1.9, turbulence(p, t));
  return 0.8 * lobe * lobe;
}

// The fog's grain: around 1 on average, so each texture is about as bright.
float fogGrain(vec2 p, float t) {
  if (uFogTexture > 3.5 && uFogPictureOn > 0.5) return 0.25 + 1.5 * luma(texture2D(uFogPicture, p * 0.8 + vec2(t * 0.01, t * 0.06)).rgb);
  if (uFogTexture < 0.5 || uFogTexture > 3.5) return 0.55 + 0.9 * fbm(p * 4.5 + vec2(t * 0.03, t * 0.25));
  if (uFogTexture < 1.5) {
    // Clouds: broad billows with clear gaps between them.
    float n = fbm(p * 2.0 + vec2(t * 0.02, t * 0.12));
    return 0.2 + 1.7 * smoothstep(0.35, 0.72, n);
  }
  if (uFogTexture < 2.5) return 0.45 + 1.1 * fbm(p * 12.0 + vec2(t * 0.08, t * 0.5));
  // Wisps: drawn out upwards, like smoke rising from incense.
  float w = fbm(vec2(p.x * 9.0, p.y * 1.3) + vec2(t * 0.05, t * 0.35));
  return 0.25 + 2.6 * w * w;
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

// One to four colours, eased from one to the next along x (0..1).
vec3 rampOf(vec3 c0, vec3 c1, vec3 c2, vec3 c3, float count, float x) {
  float y = clamp(x, 0.0, 1.0) * (count - 1.0);
  vec3 c = c0;
  if (count > 1.5) c = mix(c, c1, smoothstep(0.0, 1.0, y));
  if (count > 2.5) c = mix(c, c2, smoothstep(1.0, 2.0, y));
  if (count > 3.5) c = mix(c, c3, smoothstep(2.0, 3.0, y));
  return c;
}
vec3 ramp(float x) { return rampOf(uStops[0], uStops[1], uStops[2], uStops[3], uStopCount, x); }
vec3 auraRamp(float x) { return rampOf(uAuraStops[0], uAuraStops[1], uAuraStops[2], uAuraStops[3], uAuraCount, x); }
vec3 lineRamp(float x) { return rampOf(uLineStops[0], uLineStops[1], uLineStops[2], uLineStops[3], uLineCount, x); }
// One layer of light over what is under it, as an image editor blends layers.
vec3 blendOver(vec3 under, vec3 layer, float mode) {
  if (mode < 0.5) return 1.0 - (1.0 - under) * (1.0 - layer);
  if (mode < 1.5) return min(under + layer, vec3(1.0));
  if (mode < 2.5) return max(under, layer);
  if (mode < 3.5) {
    vec3 dark = 2.0 * under * layer;
    vec3 bright = 1.0 - 2.0 * (1.0 - under) * (1.0 - layer);
    return mix(dark, bright, step(0.5, under));
  }
  if (mode < 4.5) return abs(under - layer);
  return under + layer - 2.0 * under * layer;
}

// Through a gradient and back, moved along by the colours' flow.
float flowing(float x) { return 1.0 - abs(fract((x + uColorShift) * 0.5) * 2.0 - 1.0); }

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
    float fogPart = 0.0;
    float veinPart = 0.0;
    if (carried > 0.004 || here > 0.004) {
      vec3 wrap = aroundHead(q);
      vec2 at = q - pushed + wrap.xy;
      // Fog: the kept smoke, fuzzy, its fine grain rising (and curving round the head).
      float fuzz = fogGrain(q + wrap.xy, t);
      float fog = carried * fuzz * 0.32 * uFog;
      // Veins: the luminous folds, mostly on the body itself.
      float w = uVeinTexture > 3.5 && uVeinPictureOn > 0.5
        ? pictureVeins(at, uSmokeTime)
        : uVeinTexture > 2.5 && uVeinTexture < 3.5
          ? plasma(vec3(at, wrap.z) * grainScale(), uSmokeTime)
          : march(vec3(at, wrap.z) * grainScale(), vec3(0.0, 0.0, 1.0), uSmokeTime);
      float veins = max(here, carried * 0.5) * 1.3 * w * w * (1.0 + 0.8 * heat) * uVeins;
      smoke = (fog + veins) * volume;
      fogPart = fog * volume;
      veinPart = veins * volume;
    }

    float lift = mix(0.75, 1.2, uLevel);
    float sm = 1.0 - exp(-smoke * uDensity * lift * 1.6);
    // Where in the colours this point sits: by how thick the smoke is, by height, or by distance from the heart; flowing if asked.
    float x = uGradient < 0.5 ? clamp(sm * 1.1 + aura * 0.15, 0.0, 1.0) : uGradient < 1.5 ? 1.0 - s.y : clamp(fromHeart / 0.6, 0.0, 1.0);
    vec3 mid = ramp(flowing(x));
    vec3 deep = mid * 0.6;
    vec3 light = mid + (1.0 - mid) * 0.5;

    // The aura: the smoke's colours, or its own, from the body outwards.
    vec3 auraMid = mid;
    vec3 auraLight = light;
    if (uAuraCount > 0.5) {
      auraMid = auraRamp(flowing(1.0 - smoothstep(0.0, 0.6, fb.b)));
      auraLight = auraMid + (1.0 - auraMid) * 0.35;
    }
    // The outline: nearly white with the smoke's tint, or its own colours, from head to feet.
    vec3 line = mix(vec3(1.0), light, 0.3);
    if (uLineCount > 0.5) {
      vec3 c = lineRamp(flowing(s.y));
      line = c + (1.0 - c) * 0.25;
    }
    // Each layer's light, toned so that bright never clips: the aura, the outline, the face's relief.
    float k = lift * 1.6;
    vec3 auraGlow = 1.0 - exp(-(auraLight * aura * 0.32 + auraMid * rim * 0.45) * uAura * k);
    vec3 lineGlow = 1.0 - exp(-line * edge * 0.55 * uOutline * k);
    vec3 reliefGlow = 1.0 - exp(-light * max(relief, 0.0) * 0.12 * uDepth * here * k);
    // The smoke saturates to its own colour, never to white: deep where thin, the colour itself, paler where thickest or hot.
    float hot = heat * 0.3;
    vec3 haze = mix(deep, mid, smoothstep(0.2, 0.75, sm));
    haze = mix(haze, light, clamp(smoothstep(0.7, 1.0, sm) * 0.4 + hot, 0.0, 1.0)) * sm;
    // Bottom to top: fog, veins, the relief, the aura, the outline. All on screen, this is the
    // picture as it was before blending modes (screening toned layers equals toning their sum).
    vec3 layers = haze;
    if (uVeinBlend > 0.5) {
      // The veins on their own layer, over the fog alone.
      float smF = 1.0 - exp(-fogPart * uDensity * k);
      float smV = 1.0 - exp(-veinPart * uDensity * k);
      vec3 fogHaze = mix(deep, mid, smoothstep(0.2, 0.75, smF)) * smF;
      vec3 veinHaze = mix(mix(deep, mid, smoothstep(0.2, 0.75, smV)), light, clamp(smoothstep(0.7, 1.0, smV) * 0.4 + hot, 0.0, 1.0)) * smV;
      layers = blendOver(fogHaze, veinHaze, uVeinBlend);
    }
    layers = blendOver(layers, reliefGlow, 0.0);
    layers = blendOver(layers, auraGlow, uAuraBlend);
    layers = blendOver(layers, lineGlow, uLineBlend);
    energy = layers * d;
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
