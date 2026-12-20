"use client";

import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { bindNoise, NOISE_GLSL } from "@/components/landing/orb-noise";
import { coverFit, dissolveFor, framingOf, heartFrom, OneEuro, ORB_SPAN, toView, viewToSource, type BodySettings, type Heart, type Journey } from "@/domain/mirror";
import { MirrorCamera } from "./camera";

/**
 * The breathing mirror's picture (D-177): the camera's image, mirrored, behind
 * the guide's light, and the light moved onto the heart of the person in it.
 *
 * One WebGL pass draws the whole screen. Early on it is the camera's image.
 * As the breaths go by (dissolveFor) the room fades into the starfield behind
 * it, and the person becomes a body of light: a faint trace of their image
 * (`body.keep`) under a line of light on their outline, a glow and an aura
 * round it, and an energy smoke that fills the body and billows a little way
 * off it, all in the body's colour (`body.color`), swelling with each
 * in-breath. The smoke's texture is the light's own organic cloud (the
 * home page's light, breath-orb.tsx): a slow warp, a cloud and finer wisps,
 * here rising. The facilitator tunes all of it in the panel's "Cuerpo" tab.
 *
 * The outline is the selfie segmenter's mask (camera.ts). It is blurred three
 * times on the CPU and sent as one texture: red is the body, green the near
 * blur (the outline sits where it crosses one half), blue the far blur (the
 * aura), alpha the widest (as far as the smoke may ever reach). The noise is
 * the light's (orb-noise.ts).
 *
 * Everything here runs in the browser. Frames are read, drawn and dropped.
 */
const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uVideo;
uniform sampler2D uMask;
uniform vec4 uMap;
uniform float uAspect;
uniform float uTime;
uniform float uSmokeTime;
uniform float uLevel;
uniform float uDissolve;
uniform float uVideoOn;
uniform float uMaskOn;
uniform float uKeep;
uniform float uReach;
uniform float uDensity;
uniform float uDetail;
uniform float uAura;
uniform float uOutline;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uLight;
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

// From the view (0..1, top left) to the camera's image, mirrored and cropped to cover.
vec2 src(vec2 s) { return vec2(s.x * uMap.x + uMap.y, s.y * uMap.z + uMap.w); }
// Red: the body. Green: the near blur. Blue: the far blur. Alpha: the widest.
vec4 field(vec2 s) { return texture2D(uMask, src(s)) * uMaskOn; }

void main() {
  vec2 s = vec2(vUv.x * 0.5 + 0.5, 0.5 - vUv.y * 0.5);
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

    // The smoke's texture: the light's organic cloud, warped slowly and rising.
    float ts = uSmokeTime;
    vec2 p = q * mix(1.6, 4.2, uDetail);
    vec2 warp = vec2(fbm(p * 0.45 + vec2(ts * 0.09, -ts * 0.06)), fbm(p * 0.45 + vec2(-ts * 0.07, ts * 0.08) + 31.7)) - 0.47;
    vec2 pq = p + warp * 1.1;
    float cloud = fbm(pq + vec2(-ts * 0.05, ts * 0.2));
    float wisp = fbm(pq * 2.1 + vec2(ts * 0.08, ts * 0.34) + 7.7);
    float grain = smoothstep(0.28, 0.8, cloud) * (0.5 + 0.5 * smoothstep(0.3, 0.75, wisp));

    // Where the smoke may be: the widest blur, bent by the same warp and read a
    // little below so it lifts off the body. Reach sets how far it goes; it
    // never passes the widest blur, so it keeps its distance from the body.
    vec2 bend = vec2(warp.x / uAspect, warp.y) * mix(0.03, 0.12, uReach);
    vec4 fs = field(s + bend + vec2(0.0, mix(0.01, 0.05, uReach) + 0.02 * uReach * uLevel));
    float from = mix(0.34, 0.02, uReach);
    float mass = smoothstep(from, from + mix(0.4, 0.28, uLevel), fs.a);
    float smoke = mass * (0.15 + 0.85 * grain);

    float lift = mix(0.75, 1.2, uLevel);
    vec3 glow = uLight * aura * 0.32 * uAura + uMid * rim * 0.45 * uAura + mix(vec3(1.0), uLight, 0.3) * edge * 0.55 * uOutline;
    glow = 1.0 - exp(-glow * lift * 1.6);
    // The smoke saturates to its own colour, never to white: deep where thin, the colour itself, paler where thickest.
    float sm = 1.0 - exp(-smoke * uDensity * lift * 2.2);
    vec3 haze = mix(uDeep, uMid, smoothstep(0.25, 0.8, sm));
    haze = mix(haze, uLight, smoothstep(0.75, 1.0, sm) * 0.35) * sm;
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

/** The body's colour as the shader's three tones: deep, itself, and pale. */
function bodyTones(hex: string): { deep: number[]; mid: number[]; light: number[] } {
  const n = Number.parseInt(hex.slice(1), 16);
  const mid = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  return { deep: mid.map((c) => c * 0.6), mid, light: mid.map((c) => c + (1 - c) * 0.5) };
}

/** The pose model's input: small, since the body's outline and shoulders need no more. */
const DETECT_WIDTH = 320;
/** At most this often (ms): the camera rarely gives more than 30 frames a second. */
const DETECT_EVERY = 30;
/** After this long (ms) without seeing the shoulders, the light goes back to the centre. */
const LOST_AFTER = 700;
/** And after this long, the page asks the person to come into view. */
const FRAMING_AFTER = 1500;
/** Where the light rests with no one to sit on: the guide's own place. */
const REST_Y = 0.44;

const ease = (from: number, to: number, dt: number, seconds: number) => from + (to - from) * (1 - Math.exp(-dt / seconds));

/**
 * The body's outline, kept between frames: the segmenter's mask, half new and
 * half old so the edge stops flickering and still follows a movement, then
 * blurred near, far and wide, packed as RGBA bytes for the shader.
 */
class Outline {
  width = 0;
  height = 0;
  bytes = new Uint8Array(0);
  private body = new Float32Array(0);
  private near = new Float32Array(0);
  private far = new Float32Array(0);
  private wide = new Float32Array(0);
  private scratch = new Float32Array(0);

  add(values: Float32Array, width: number, height: number) {
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      const n = width * height;
      this.body = new Float32Array(n);
      this.near = new Float32Array(n);
      this.far = new Float32Array(n);
      this.wide = new Float32Array(n);
      this.scratch = new Float32Array(n);
      this.bytes = new Uint8Array(n * 4);
    }
    const body = this.body;
    for (let i = 0; i < body.length; i++) body[i] = body[i] * 0.45 + values[i] * 0.55;
    this.pack();
  }

  /** No mask this frame: the outline fades rather than vanishing. */
  fade() {
    for (let i = 0; i < this.body.length; i++) this.body[i] *= 0.8;
    if (this.width) this.pack();
  }

  private pack() {
    const { width: w, height: h } = this;
    // Radii as a share of the frame's height: the outline's glow, the aura, and where the smoke reaches.
    blur(this.body, this.near, this.scratch, w, h, Math.max(1, Math.round(h * 0.02)));
    blur(this.body, this.far, this.scratch, w, h, Math.max(2, Math.round(h * 0.06)));
    blur(this.body, this.wide, this.scratch, w, h, Math.max(3, Math.round(h * 0.11)));
    const out = this.bytes;
    for (let i = 0, o = 0; i < this.body.length; i++, o += 4) {
      out[o] = this.body[i] * 255;
      out[o + 1] = this.near[i] * 255;
      out[o + 2] = this.far[i] * 255;
      out[o + 3] = this.wide[i] * 255;
    }
  }
}

/** Two box blurs, across then down each time: close to a Gaussian, at a cost that does not grow with the radius. */
function blur(input: Float32Array, output: Float32Array, scratch: Float32Array, w: number, h: number, r: number) {
  boxPass(input, scratch, w, h, r, 1, w);
  boxPass(scratch, output, h, w, r, w, 1);
  boxPass(output, scratch, w, h, r, 1, w);
  boxPass(scratch, output, h, w, r, w, 1);
}

/** One box blur along lines of `length` pixels `step` apart, the lines `stride` apart. */
function boxPass(input: Float32Array, output: Float32Array, length: number, lines: number, r: number, step: number, stride: number) {
  const span = 2 * r + 1;
  for (let line = 0; line < lines; line++) {
    const base = line * stride;
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += input[base + Math.min(length - 1, Math.max(0, i)) * step];
    for (let i = 0; i < length; i++) {
      output[base + i * step] = sum / span;
      sum += input[base + Math.min(length - 1, i + r + 1) * step] - input[base + Math.max(0, i - r) * step];
    }
  }
}

export interface MirrorLayerProps {
  camera: MirrorCamera;
  /** Read every frame: how full the breath is (meditate.tsx). */
  level: { current: number };
  /** Read every frame: where the session is (meditate.tsx). */
  journey: { current: Journey };
  /** The guide's light, moved onto the heart. */
  breathRef: RefObject<HTMLDivElement | null>;
  rootRef: RefObject<HTMLDivElement | null>;
  /** The body of light, as the facilitator tuned it. */
  body: BodySettings;
  /** The facilitator's light size (settings.size). */
  size: number;
  /** Holds the field's drift (paused, or reduced motion). */
  still: boolean;
}

export function MirrorLayer(props: MirrorLayerProps) {
  const { camera, level, journey, breathRef, rootRef } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });
  const snapshot = useSyncExternalStore(camera.subscribe, camera.getSnapshot, () => MirrorCamera.serverSnapshot);

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    const orb = breathRef.current;
    if (!canvas || !root) return;

    /* ---------------------------------------------------------- sizes */
    const view = { left: 0, top: 0, width: 1, height: 1, orb: 1 };
    const measure = () => {
      const r = root.getBoundingClientRect();
      view.left = r.left;
      view.top = r.top;
      view.width = Math.max(1, r.width);
      view.height = Math.max(1, r.height);
      view.orb = Math.max(1, orb?.offsetWidth ?? 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    if (orb) observer.observe(orb);

    /* ------------------------------------------------------------- GL */
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
    let draw: ((u: Uniforms) => void) | null = null;
    let uploadVideo: ((video: HTMLVideoElement) => void) | null = null;
    let uploadMask: ((data: Uint8Array, w: number, h: number) => void) | null = null;
    type Uniforms = { map: readonly number[]; aspect: number; time: number; smokeTime: number; level: number; dissolve: number; videoOn: number; maskOn: number; body: BodySettings };

    if (gl && gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision) {
      const compile = (type: number, source: string) => {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        return shader;
      };
      const program = gl.createProgram()!;
      gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(program);
      if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.useProgram(program);
        bindNoise(gl, program);
        const quad = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(program, "aPos");
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
        const u = (name: string) => gl.getUniformLocation(program, name);

        // The camera's image on unit 1 and the body's outline on unit 2 (the noise has unit 0).
        const texture = (unit: number, sampler: string) => {
          const tex = gl.createTexture();
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]));
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.uniform1i(u(sampler), unit);
          return tex;
        };
        const videoTex = texture(1, "uVideo");
        const maskTex = texture(2, "uMask");
        uploadVideo = (video) => {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, videoTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
        };
        uploadMask = (data, w, h) => {
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, maskTex);
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
        };

        const loc = {
          map: u("uMap"),
          aspect: u("uAspect"),
          time: u("uTime"),
          level: u("uLevel"),
          dissolve: u("uDissolve"),
          videoOn: u("uVideoOn"),
          maskOn: u("uMaskOn"),
          smokeTime: u("uSmokeTime"),
          keep: u("uKeep"),
          reach: u("uReach"),
          density: u("uDensity"),
          detail: u("uDetail"),
          aura: u("uAura"),
          outline: u("uOutline"),
          deep: u("uDeep"),
          mid: u("uMid"),
          light: u("uLight"),
        };
        let tonesOf = "";

        draw = (v) => {
          // One canvas pixel per CSS pixel at most: the field is soft, and a full-screen pass is the costly part.
          const scale = Math.min(window.devicePixelRatio || 1, 1);
          const w = Math.max(1, Math.round(view.width * scale));
          const h = Math.max(1, Math.round(view.height * scale));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          gl.viewport(0, 0, w, h);
          gl.uniform4fv(loc.map, v.map as number[]);
          gl.uniform1f(loc.aspect, view.width / view.height);
          gl.uniform1f(loc.time, v.time);
          gl.uniform1f(loc.level, v.level);
          gl.uniform1f(loc.dissolve, v.dissolve);
          gl.uniform1f(loc.videoOn, v.videoOn);
          gl.uniform1f(loc.maskOn, v.maskOn);
          gl.uniform1f(loc.smokeTime, v.smokeTime);
          const b = v.body;
          gl.uniform1f(loc.keep, b.keep);
          gl.uniform1f(loc.reach, b.reach);
          gl.uniform1f(loc.density, b.density);
          gl.uniform1f(loc.detail, b.detail);
          gl.uniform1f(loc.aura, b.aura);
          gl.uniform1f(loc.outline, b.outline);
          if (tonesOf !== b.color) {
            tonesOf = b.color;
            const tones = bodyTones(b.color);
            gl.uniform3fv(loc.deep, tones.deep);
            gl.uniform3fv(loc.mid, tones.mid);
            gl.uniform3fv(loc.light, tones.light);
          }
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        };
        root.setAttribute("data-mirror-gl", "");
      }
    }

    /* ----------------------------------------------------- the models */
    const small = document.createElement("canvas");
    const pen = small.getContext("2d", { willReadFrequently: false });
    let heart: Heart | null = null;
    let seenAt = -Infinity;
    let detectedAt = -Infinity;
    let lastFrame = -1;
    let lastUpload = -1;
    const outline = new Outline();
    let maskFresh = false;

    const detect = (video: HTMLVideoElement, now: number) => {
      const { pose, segmenter } = camera;
      if (!pose || !pen) return;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const w = DETECT_WIDTH;
      const h = Math.max(1, Math.round((DETECT_WIDTH * vh) / vw));
      if (small.width !== w || small.height !== h) {
        small.width = w;
        small.height = h;
      }
      pen.drawImage(video, 0, 0, w, h);
      try {
        pose.detectForVideo(small, now, (result) => {
          const points = result.landmarks[0];
          const found = points ? heartFrom(points, vw, vh) : null;
          if (found) {
            heart = found;
            seenAt = now;
          }
        });
      } catch {
        // A frame the model could not read: the next one will do.
      }
      if (!segmenter) return;
      try {
        segmenter.segmentForVideo(small, now, (result) => {
          // The selfie segmenter's one mask: how sure it is that each pixel is the person.
          const mask = result.confidenceMasks?.[0];
          if (mask) outline.add(mask.getAsFloat32Array(), mask.width, mask.height);
          else outline.fade();
          maskFresh = true;
        });
      } catch {
        // As above.
      }
    };

    /* ------------------------------------------------------- the loop */
    const filters = { x: new OneEuro(), y: new OneEuro(), span: new OneEuro(0.4, 2) };
    const placed = { x: 0, y: 0, span: 0 };
    let presence = 0;
    let videoOn = 0;
    let maskOn = 0;
    let dissolve = 0;
    let clock = 0;
    let smokeClock = 0;
    let last = 0;
    let raf = 0;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      if (document.hidden) return;
      const { size, still, body } = live.current;
      if (!still) {
        clock += dt;
        smokeClock += dt * body.speed;
      }

      const video = camera.source;
      const ready = Boolean(video && video.readyState >= 2 && video.videoWidth > 0);
      const vw = video?.videoWidth ?? 1;
      const vh = video?.videoHeight ?? 1;

      if (ready && video) {
        if (now - detectedAt >= DETECT_EVERY && video.currentTime !== lastFrame) {
          detectedAt = now;
          lastFrame = video.currentTime;
          detect(video, now);
        }
        const away = now - seenAt;
        camera.setFraming(away > FRAMING_AFTER ? "none" : framingOf(heart, vw));
        if (uploadVideo && video.currentTime !== lastUpload) {
          lastUpload = video.currentTime;
          uploadVideo(video);
        }
      }
      if (maskFresh && uploadMask && outline.width) {
        uploadMask(outline.bytes, outline.width, outline.height);
        maskFresh = false;
      }

      // The light on the heart: filtered while seen; while lost, it eases back to its resting place.
      const tracked = ready && heart !== null && now - seenAt < LOST_AFTER;
      const t = now / 1000;
      if (tracked && heart) {
        const fit = coverFit(vw, vh, view.width, view.height);
        const p = toView(heart, fit, view.width, true);
        // Filtered in screen heights, so the filter's tuning holds on any screen.
        const unit = view.height;
        placed.x = filters.x.filter(p.x / unit, t) * unit;
        placed.y = filters.y.filter(p.y / unit, t) * unit;
        placed.span = filters.span.filter((heart.span * fit.scale) / unit, t) * unit;
      } else if (presence < 0.01) {
        filters.x.reset();
        filters.y.reset();
        filters.span.reset();
      }
      presence = ease(presence, tracked ? 1 : 0, dt, tracked ? 0.35 : 0.8);
      videoOn = ease(videoOn, ready ? 1 : 0, dt, 0.5);
      maskOn = ease(maskOn, ready && outline.width > 0 && now - seenAt < FRAMING_AFTER ? 1 : 0, dt, 0.6);
      dissolve = ease(dissolve, dissolveFor(journey.current), dt, 1.2);

      if (orb) {
        const restX = view.width / 2;
        const restY = view.height * REST_Y;
        const x = restX + (placed.x - restX) * presence;
        const y = restY + (placed.y - restY) * presence;
        const fitted = (ORB_SPAN * placed.span * size) / view.orb;
        const k = 1 + (Math.min(2.5, Math.max(0.3, fitted || 1)) - 1) * presence;
        orb.style.transform = `translate3d(${(view.left + x).toFixed(1)}px, ${(view.top + y).toFixed(1)}px, 0) translate(-50%, -50%) scale(${k.toFixed(4)})`;
      }

      draw?.({
        map: ready ? viewToSource(vw, vh, view.width, view.height, true) : [0, 0, 0, 0],
        aspect: view.width / view.height,
        time: clock + 40,
        level: level.current,
        dissolve,
        videoOn,
        maskOn,
        smokeTime: smokeClock + 40,
        body,
      });
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      root.removeAttribute("data-mirror-gl");
      if (orb) orb.style.transform = "";
    };
  }, [breathRef, camera, journey, level, rootRef]);

  return (
    <div className="m-mirror" aria-hidden data-camera={snapshot.camera}>
      <video ref={(el) => camera.attach(el)} className="m-mirror__video" muted playsInline disablePictureInPicture />
      <canvas ref={canvasRef} className="m-mirror__canvas" />
    </div>
  );
}
