"use client";

import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { bindNoise } from "@/components/landing/orb-noise";
import { coverFit, dissolveFor, framingOf, headPose, headTurn, heartFrom, OneEuro, ORB_SPAN, toView, viewToSource, BLEND_MODES, BODY_GRADIENTS, FOG_TEXTURES, VEIN_TEXTURES, type BodySettings, type Heart, type Journey } from "@/domain/mirror";
import { MirrorCamera } from "./camera";
import { FLOW_FRAG, PICTURE_FRAG, SMOKE_FRAG, VERT } from "./shaders";
import { textureStores, type TextureSlot } from "./textures";

/**
 * The breathing mirror's picture (D-177): the camera's image, mirrored, behind
 * the guide's light, and the light moved onto the heart of the person in it.
 *
 * As the breaths go by (dissolveFor) the room fades into the starfield behind
 * it, and the person becomes a body of light: a faint trace of their image
 * (`body.keep`) under a line of light on their outline, a glow and an aura
 * round it, and a smoke that lives on the body: it is carried by their
 * movements and leaves a wake, curls of its own accord, is drawn in towards
 * the heart on each in-breath and let out on each out-breath, and fades
 * once it strays further than the reach allows. It is drawn as a fuzzy fog
 * and luminous veins, shaded by a guess at the body's depth and the face's
 * relief, in the body's colours (`body.colors`, a gradient when there are
 * more). The facilitator tunes all of it
 * in the panel's "Cuerpo" tab. The passes are described in shaders.ts.
 *
 * The outline is the selfie segmenter's mask (camera.ts). It is blurred three
 * times on the CPU and sent as one texture: red is the body, green the near
 * blur (the outline sits where it crosses one half), blue the far blur (the
 * aura), alpha the widest (as far as the smoke may ever reach). The noise is
 * the light's (orb-noise.ts).
 *
 * Everything here runs in the browser. Frames are read, drawn and dropped.
 */

/** Height of the textures the movement and the smoke are kept in: both are soft, and the wisps are drawn at full size over them. */
const SIM_HEIGHT = 240;
/** The kept passes never step further than this (s), so a slow frame cannot throw the smoke. */
const SIM_STEP = 1 / 20;
/** How long (ms) the head's pose still counts after the face was last seen. */
const FACE_LOST_AFTER = 500;

/** The body's colours as the shader's stops: four rgb triples (the last repeated to fill), and how many there are. */
function bodyStops(colors: readonly string[]): { stops: Float32Array; count: number } {
  const stops = new Float32Array(12);
  const count = Math.max(1, Math.min(4, colors.length));
  for (let i = 0; i < 4; i++) {
    const n = Number.parseInt((colors[Math.min(i, count - 1)] ?? "#8251ff").slice(1), 16);
    stops.set([((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255], i * 3);
  }
  return { stops, count };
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

/** The head as the shader takes it: how much it counts, its centre (view, 0..1), its half-width and half-height (view heights), its turn. */
interface Head {
  on: number;
  x: number;
  y: number;
  rx: number;
  ry: number;
  turn: number[];
}
/** The head's half-width and half-height, in eye-corner distances: the face and some hair round it. */
const HEAD_HALF = { x: 1.05, y: 1.4 };
const NO_TURN = [1, 0, 0, 0, 1, 0, 0, 0, 1];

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
    // WebGL2 where it exists, for float textures to keep the smoke in; WebGL1 draws it without them.
    const options = { alpha: true, premultipliedAlpha: true, antialias: false };
    const gl2 = canvas.getContext("webgl2", options) as WebGL2RenderingContext | null;
    const gl = (gl2 ?? canvas.getContext("webgl", options)) as WebGLRenderingContext | null;
    let disposeGl = () => {};
    let draw: ((u: Uniforms) => void) | null = null;
    let uploadVideo: ((video: HTMLVideoElement) => void) | null = null;
    let uploadMask: ((data: Uint8Array, w: number, h: number) => void) | null = null;
    type Uniforms = {
      map: readonly number[];
      aspect: number;
      time: number;
      smokeTime: number;
      level: number;
      dissolve: number;
      videoOn: number;
      maskOn: number;
      body: BodySettings;
      /** Seconds to move the smoke on by; 0 holds it. */
      step: number;
      /** A new mask this frame, and the seconds since the last one; whether that one was seen too. */
      maskNew: boolean;
      maskDt: number;
      inject: boolean;
      /** Where the light sits, in the view (0..1, top left). */
      heart: readonly [number, number];
      /** The breath's pull: positive while it fills, negative while it empties. */
      breath: number;
      /** How far the colours have flowed along the gradient. */
      colorShift: number;
      /** The head: how much it counts (1 while seen), its centre in the view, its half-width and half-height in view heights, its turn. */
      head: Head;
    };

    if (gl && gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision) {
      const compile = (type: number, source: string) => {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        // A shader that does not compile leaves the plain camera image: say why, so it is never silent.
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
          console.error(`Mirror shader did not compile: ${gl.getShaderInfoLog(shader) ?? ""}`);
        }
        return shader;
      };
      const link = (frag: string) => {
        const program = gl.createProgram()!;
        gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, frag));
        gl.bindAttribLocation(program, 0, "aPos");
        gl.linkProgram(program);
        return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
      };
      const picture = link(PICTURE_FRAG);
      if (picture) {
        const flowProgram = link(FLOW_FRAG);
        const smokeProgram = link(SMOKE_FRAG);
        const quad = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        // Texture units: 0 the noise, 1 the camera's image, 2 the outline, 3 the movement, 4 the smoke; 5 for making textures;
        // 6 and 7 the facilitator's own fog and vein textures (D-198).
        gl.useProgram(picture);
        bindNoise(gl, picture);
        const samplers = (program: WebGLProgram | null, units: Record<string, number>) => {
          if (!program) return;
          gl.useProgram(program);
          for (const [name, unit] of Object.entries(units)) gl.uniform1i(gl.getUniformLocation(program, name), unit);
        };
        samplers(picture, { uNoise: 0, uVideo: 1, uMask: 2, uSmoke: 4, uFogPicture: 6, uVeinPicture: 7 });
        samplers(flowProgram, { uMask: 2, uFlow: 3 });
        samplers(smokeProgram, { uNoise: 0, uMask: 2, uFlow: 3, uSmoke: 4 });
        const locations = <K extends string>(program: WebGLProgram | null, names: Record<K, string>) => {
          const out = {} as Record<K, WebGLUniformLocation | null>;
          for (const key of Object.keys(names) as K[]) out[key] = program ? gl.getUniformLocation(program, names[key]) : null;
          return out;
        };

        const texture = (unit: number) => {
          const tex = gl.createTexture();
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]));
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          return tex;
        };
        const videoTex = texture(1);
        const maskTex = texture(2);
        // The facilitator's own textures (D-198), from this browser's storage: tiled, with mipmaps.
        const pictures = { fog: { unit: 6, tex: texture(6), on: 0 }, vein: { unit: 7, tex: texture(7), on: 0 } };
        const loadPicture = (slot: TextureSlot) => {
          const url = textureStores[slot].get();
          const target = pictures[slot];
          if (!url) {
            target.on = 0;
            return;
          }
          const image = new Image();
          image.onload = () => {
            if (gl.isContextLost() || textureStores[slot].get() !== url) return;
            gl.activeTexture(gl.TEXTURE0 + target.unit);
            gl.bindTexture(gl.TEXTURE_2D, target.tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
            target.on = 1;
          };
          image.src = url;
        };
        const stopWatching = (["fog", "vein"] as const).map((slot) => {
          loadPicture(slot);
          return textureStores[slot].subscribe(() => loadPicture(slot));
        });
        // WebGL2 keeps the camera's image with its smaller copies (mipmaps): the relief reads the form from
        // them, the light and shade of brow, cheekbones and eyes without any detail, and nothing leaves the GPU.
        const reliefOn = gl2 ? 1 : 0;
        if (gl2) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, videoTex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        }
        uploadVideo = (video) => {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, videoTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
          if (gl2) gl.generateMipmap(gl.TEXTURE_2D);
        };
        uploadMask = (data, w, h) => {
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, maskTex);
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
        };


        /* The kept textures: half floats, drawn into and read back with smoothing. */
        const half = (() => {
          if (!flowProgram || !smokeProgram) return null;
          if (gl2) {
            if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null;
            return { internal: gl2.RGBA16F as number, type: gl2.HALF_FLOAT as number };
          }
          const ext = gl.getExtension("OES_texture_half_float");
          if (!ext || !gl.getExtension("OES_texture_half_float_linear")) return null;
          gl.getExtension("EXT_color_buffer_half_float");
          return { internal: gl.RGBA as number, type: ext.HALF_FLOAT_OES };
        })();
        type Target = { tex: WebGLTexture; fb: WebGLFramebuffer };
        const target = (w: number, h: number): Target | null => {
          if (!half) return null;
          const tex = gl.createTexture()!;
          gl.activeTexture(gl.TEXTURE5);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, half.internal, w, h, 0, gl.RGBA, half.type, null);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          const fb = gl.createFramebuffer()!;
          gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
          const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
          if (ok) {
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          if (ok) return { tex, fb };
          gl.deleteFramebuffer(fb);
          gl.deleteTexture(tex);
          return null;
        };
        let kept: { w: number; h: number; flow: Target[]; smoke: Target[] } | null = null;
        let keepable = half !== null;
        const release = () => {
          for (const t of [...(kept?.flow ?? []), ...(kept?.smoke ?? [])]) {
            gl.deleteFramebuffer(t.fb);
            gl.deleteTexture(t.tex);
          }
          kept = null;
        };
        const keptFor = (aspect: number) => {
          if (!keepable) return null;
          const h = SIM_HEIGHT;
          const w = Math.max(16, Math.round(h * aspect));
          if (kept && kept.w === w && kept.h === h) return kept;
          release();
          const made = [target(w, h), target(w, h), target(w, h), target(w, h)];
          if (made.some((t) => !t)) {
            for (const t of made) {
              if (!t) continue;
              gl.deleteFramebuffer(t.fb);
              gl.deleteTexture(t.tex);
            }
            keepable = false;
            return null;
          }
          const [a, b, c, d] = made as Target[];
          kept = { w, h, flow: [a, b], smoke: [c, d] };
          return kept;
        };

        const at = {
          picture: locations(picture, {
            map: "uMap",
            aspect: "uAspect",
            time: "uTime",
            level: "uLevel",
            dissolve: "uDissolve",
            videoOn: "uVideoOn",
            maskOn: "uMaskOn",
            simOn: "uSimOn",
            headOn: "uHeadOn",
            headCenter: "uHeadCenter",
            headRadius: "uHeadRadius",
            headTurn: "uHeadTurn",
            reliefOn: "uReliefOn",
            smokeTime: "uSmokeTime",
            keep: "uKeep",
            reach: "uReach",
            density: "uDensity",
            detail: "uDetail",
            aura: "uAura",
            outline: "uOutline",
            fog: "uFog",
            veins: "uVeins",
            depth: "uDepth",
            heart: "uHeart",
            stops: "uStops",
            stopCount: "uStopCount",
            auraStops: "uAuraStops",
            auraCount: "uAuraCount",
            lineStops: "uLineStops",
            lineCount: "uLineCount",
            fogTexture: "uFogTexture",
            veinTexture: "uVeinTexture",
            veinBlend: "uVeinBlend",
            fogPictureOn: "uFogPictureOn",
            veinPictureOn: "uVeinPictureOn",
            auraBlend: "uAuraBlend",
            lineBlend: "uLineBlend",
            gradient: "uGradient",
            colorShift: "uColorShift",
          }),
          flow: locations(flowProgram, {
            map: "uMap",
            aspect: "uAspect",
            texel: "uTexel",
            dt: "uDt",
            maskNew: "uMaskNew",
            maskDt: "uMaskDt",
            inject: "uInject",
            motion: "uMotion",
            trail: "uTrail",
          }),
          smoke: locations(smokeProgram, {
            map: "uMap",
            aspect: "uAspect",
            dt: "uDt",
            time: "uTime",
            maskOn: "uMaskOn",
            level: "uLevel",
            reach: "uReach",
            trail: "uTrail",
            swirl: "uSwirl",
            breath: "uBreath",
            heart: "uHeart",
          }),
        };
        let stopsOf = "";

        /** Moves the movement and the smoke on by `v.step` seconds. */
        const advance = (v: Uniforms, aspect: number) => {
          const k = keptFor(aspect);
          if (!k || !flowProgram || !smokeProgram) return;
          const b = v.body;
          gl.viewport(0, 0, k.w, k.h);

          gl.useProgram(flowProgram);
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, k.flow[0].tex);
          gl.bindFramebuffer(gl.FRAMEBUFFER, k.flow[1].fb);
          gl.uniform4fv(at.flow.map, v.map as number[]);
          gl.uniform1f(at.flow.aspect, aspect);
          gl.uniform2f(at.flow.texel, 1 / k.w, 1 / k.h);
          gl.uniform1f(at.flow.dt, v.step);
          gl.uniform1f(at.flow.maskNew, v.maskNew ? 1 : 0);
          gl.uniform1f(at.flow.maskDt, v.maskDt);
          gl.uniform1f(at.flow.inject, v.inject ? 1 : 0);
          gl.uniform1f(at.flow.motion, b.motion);
          gl.uniform1f(at.flow.trail, b.trail);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          k.flow.reverse();

          gl.useProgram(smokeProgram);
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, k.flow[0].tex);
          gl.activeTexture(gl.TEXTURE4);
          gl.bindTexture(gl.TEXTURE_2D, k.smoke[0].tex);
          gl.bindFramebuffer(gl.FRAMEBUFFER, k.smoke[1].fb);
          gl.uniform4fv(at.smoke.map, v.map as number[]);
          gl.uniform1f(at.smoke.aspect, aspect);
          gl.uniform1f(at.smoke.dt, v.step);
          gl.uniform1f(at.smoke.time, v.smokeTime);
          gl.uniform1f(at.smoke.maskOn, v.maskOn);
          gl.uniform1f(at.smoke.level, v.level);
          gl.uniform1f(at.smoke.reach, b.reach);
          gl.uniform1f(at.smoke.trail, b.trail);
          gl.uniform1f(at.smoke.swirl, b.swirl);
          gl.uniform1f(at.smoke.breath, v.breath);
          gl.uniform2f(at.smoke.heart, v.heart[0], v.heart[1]);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          k.smoke.reverse();
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        };

        draw = (v) => {
          // One canvas pixel per CSS pixel at most: the field is soft, and a full-screen pass is the costly part.
          const scale = Math.min(window.devicePixelRatio || 1, 1);
          const w = Math.max(1, Math.round(view.width * scale));
          const h = Math.max(1, Math.round(view.height * scale));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          const aspect = view.width / view.height;
          if (v.step > 0) advance(v, aspect);

          gl.useProgram(picture);
          gl.viewport(0, 0, w, h);
          gl.activeTexture(gl.TEXTURE4);
          gl.bindTexture(gl.TEXTURE_2D, kept ? kept.smoke[0].tex : null);
          const at1 = at.picture;
          gl.uniform4fv(at1.map, v.map as number[]);
          gl.uniform1f(at1.aspect, aspect);
          gl.uniform1f(at1.time, v.time);
          gl.uniform1f(at1.level, v.level);
          gl.uniform1f(at1.dissolve, v.dissolve);
          gl.uniform1f(at1.videoOn, v.videoOn);
          gl.uniform1f(at1.maskOn, v.maskOn);
          gl.uniform1f(at1.simOn, kept ? 1 : 0);
          gl.uniform1f(at1.headOn, v.head.on);
          gl.uniform2f(at1.headCenter, v.head.x, v.head.y);
          gl.uniform2f(at1.headRadius, v.head.rx, v.head.ry);
          gl.uniformMatrix3fv(at1.headTurn, false, v.head.turn);
          gl.uniform1f(at1.reliefOn, reliefOn);
          gl.uniform1f(at1.smokeTime, v.smokeTime);
          const b = v.body;
          gl.uniform1f(at1.keep, b.keep);
          gl.uniform1f(at1.reach, b.reach);
          gl.uniform1f(at1.density, b.density);
          gl.uniform1f(at1.detail, b.detail);
          gl.uniform1f(at1.aura, b.aura);
          gl.uniform1f(at1.outline, b.outline);
          gl.uniform1f(at1.fog, b.fog);
          gl.uniform1f(at1.veins, b.veins);
          gl.uniform1f(at1.depth, b.depth);
          gl.uniform2f(at1.heart, v.heart[0], v.heart[1]);
          gl.uniform1f(at1.gradient, BODY_GRADIENTS.indexOf(b.gradient));
          gl.uniform1f(at1.colorShift, v.colorShift);
          gl.uniform1f(at1.fogTexture, FOG_TEXTURES.indexOf(b.fogTexture));
          gl.uniform1f(at1.veinTexture, VEIN_TEXTURES.indexOf(b.veinTexture));
          gl.uniform1f(at1.veinBlend, BLEND_MODES.indexOf(b.veinBlend));
          gl.uniform1f(at1.fogPictureOn, pictures.fog.on);
          gl.uniform1f(at1.veinPictureOn, pictures.vein.on);
          gl.uniform1f(at1.auraBlend, BLEND_MODES.indexOf(b.auraBlend));
          gl.uniform1f(at1.lineBlend, BLEND_MODES.indexOf(b.outlineBlend));
          const colors = `${b.colors.join()}|${b.auraColors.join()}|${b.outlineColors.join()}`;
          if (stopsOf !== colors) {
            stopsOf = colors;
            const smoke = bodyStops(b.colors);
            gl.uniform3fv(at1.stops, smoke.stops);
            gl.uniform1f(at1.stopCount, smoke.count);
            // No colours of their own: a count of 0, and the shader follows the smoke's.
            const aura = bodyStops(b.auraColors.length ? b.auraColors : b.colors);
            gl.uniform3fv(at1.auraStops, aura.stops);
            gl.uniform1f(at1.auraCount, b.auraColors.length ? aura.count : 0);
            const line = bodyStops(b.outlineColors.length ? b.outlineColors : b.colors);
            gl.uniform3fv(at1.lineStops, line.stops);
            gl.uniform1f(at1.lineCount, b.outlineColors.length ? line.count : 0);
          }
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        };
        disposeGl = () => {
          release();
          for (const stop of stopWatching) stop();
        };
        root.setAttribute("data-mirror-gl", keepable ? "kept" : "");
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
    /** Where the head was last seen and how it was turned; the frame loop eases towards it. */
    let headSeen: Head | null = null;
    let faceSeenAt = -Infinity;
    let faceTurn = false;
    let maskFresh = false;
    /** For the movement pass: when the last mask came, and whether the pass saw it. */
    let maskAt = -Infinity;
    let maskSeen = false;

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
      // The head every other time: the frame loop eases towards it anyway, and the time is better left to the frame.
      const { face } = camera;
      faceTurn = !faceTurn;
      if (face && faceTurn) {
        try {
          const found = face.detectForVideo(small, now).faceLandmarks[0];
          const pose = found ? headPose(found, w / h) : null;
          if (pose) {
            // From the camera's image to the view: mirrored, and scaled to cover it.
            const map = viewToSource(vw, vh, view.width, view.height, true);
            const unit = (pose.unit * vh * coverFit(vw, vh, view.width, view.height).scale) / view.height;
            headSeen = {
              on: 1,
              x: (pose.x - map[1]) / map[0],
              y: (pose.y - map[3]) / map[2],
              rx: unit * HEAD_HALF.x,
              ry: unit * HEAD_HALF.y,
              turn: headTurn(pose, map[0] < 0),
            };
            faceSeenAt = now;
          }
        } catch {
          // As below.
        }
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
    /** The head as drawn: eased towards where it was last seen, so it glides between detections. */
    const head: Head = { on: 0, x: 0.5, y: 0.3, rx: 0.1, ry: 0.13, turn: [...NO_TURN] };
    let videoOn = 0;
    let maskOn = 0;
    let dissolve = 0;
    let clock = 0;
    let smokeClock = 0;
    let colorClock = 0;
    let lastLevel = level.current;
    let breathRate = 0;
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
        // At full flow the colours go through the gradient and back about every twenty seconds.
        colorClock += dt * body.flow * 0.1;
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
      let maskNew = false;
      let maskDt = 0;
      if (maskFresh && uploadMask && outline.width) {
        uploadMask(outline.bytes, outline.width, outline.height);
        maskFresh = false;
        maskNew = true;
        maskDt = Math.min(0.25, Math.max(0.02, (now - maskAt) / 1000));
        maskAt = now;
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
      head.on = ease(head.on, ready && headSeen && now - faceSeenAt < FACE_LOST_AFTER ? 1 : 0, dt, 0.4);
      if (headSeen) {
        // A new head jumps there; one already shown glides.
        const glide = head.on < 0.02 ? 0 : 0.12;
        const to = (from: number, target: number) => (glide ? ease(from, target, dt, glide) : target);
        head.x = to(head.x, headSeen.x);
        head.y = to(head.y, headSeen.y);
        head.rx = to(head.rx, headSeen.rx);
        head.ry = to(head.ry, headSeen.ry);
        for (let i = 0; i < 9; i++) head.turn[i] = to(head.turn[i], headSeen.turn[i]);
      }

      const restX = view.width / 2;
      const restY = view.height * REST_Y;
      const x = restX + (placed.x - restX) * presence;
      const y = restY + (placed.y - restY) * presence;
      if (orb) {
        const fitted = (ORB_SPAN * placed.span * size) / view.orb;
        const k = 1 + (Math.min(2.5, Math.max(0.3, fitted || 1)) - 1) * presence;
        orb.style.transform = `translate3d(${(view.left + x).toFixed(1)}px, ${(view.top + y).toFixed(1)}px, 0) translate(-50%, -50%) scale(${k.toFixed(4)})`;
      }

      // The breath's pull: how fast the breath is filling (+) or emptying (-), smoothed.
      const breathNow = level.current;
      if (dt > 0) breathRate = ease(breathRate, (breathNow - lastLevel) / dt, dt, 0.2);
      lastLevel = breathNow;
      const step = still ? 0 : Math.min(dt, SIM_STEP);
      // A movement is only read between two masks the pass has both seen.
      const inject = maskNew && maskSeen;
      if (step > 0) maskSeen = maskNew || maskSeen;
      else maskSeen = false;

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
        step,
        maskNew: maskNew && step > 0,
        maskDt,
        inject,
        heart: [x / view.width, y / view.height],
        breath: Math.max(-1.2, Math.min(1.2, breathRate * 3)) * body.breath,
        colorShift: colorClock,
        head,
      });
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      disposeGl();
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
