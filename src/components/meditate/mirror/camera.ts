import type { FaceLandmarker, ImageSegmenter, PoseLandmarker } from "@mediapipe/tasks-vision";
import { publicEnv } from "@/config/public-env";
import { cameraOptions, type CameraOption, type Framing } from "@/domain/mirror";
import {
  bytesOf,
  FACE_FILE,
  LOCAL_SOURCE,
  mirrorSources,
  POSE_FILE,
  SEGMENTER_FILE,
  type MirrorSource,
} from "@/domain/mirror-assets";

/**
 * The camera and the models behind the breathing mirror (D-177): the pose
 * model finds the shoulders (and so the heart), the selfie segmenter finds the
 * body's outline, and the face landmarker gives the head's place and turn,
 * so the smoke round the head can curve with it (D-190).
 *
 * Everything stays in the browser. The camera's frames go to a <video> on the
 * page and to the models running in this tab; nothing is recorded, kept or
 * sent. The models and their runtime come from this project's own Supabase
 * Storage (D-195), with this site's copies (public/models, public/mediapipe)
 * as the fallback, never from a third party's CDN; the page's
 * Content-Security-Policy (next.config.ts) lets it connect to those two only.
 * The library is pinned to 0.10.34, the last release without a usage logger
 * that reports to Google.
 */
export const MEDIAPIPE_WASM = LOCAL_SOURCE.wasm;
export const POSE_MODEL = `${LOCAL_SOURCE.models}/${POSE_FILE}`;
export const SEGMENTER_MODEL = `${LOCAL_SOURCE.models}/${SEGMENTER_FILE}`;
export const FACE_MODEL = `${LOCAL_SOURCE.models}/${FACE_FILE}`;

export type CameraStatus = "off" | "starting" | "on" | "denied" | "unavailable";
/** The models: loading with the camera, ready, or failed (the light then breathes in the centre). */
export type TrackingStatus = "idle" | "loading" | "ready" | "failed";

export interface MirrorSnapshot {
  camera: CameraStatus;
  tracking: TrackingStatus;
  /** How much of what the body's tracking needs has arrived while it loads, in whole percent. */
  loaded: number;
  framing: Framing;
  /** The cameras the person can choose, known once the camera is allowed. */
  devices: readonly CameraOption[];
  /** The camera in use ("" until one is). */
  device: string;
}

const NONE: readonly CameraOption[] = [];
const SIZE = { width: { ideal: 1280 }, height: { ideal: 720 } };

/**
 * MediaPipe's engine prints its own status notes on stderr, which in the
 * browser is console.error: "INFO: Created TensorFlow Lite XNNPACK delegate
 * for CPU." and glog warnings such as "W0000 … NORM_RECT without
 * IMAGE_DIMENSIONS". They are not errors, but a dev overlay and error
 * monitoring count them as errors. The engine takes hold of console.error
 * when each model is created, so for that moment a filter stands in that
 * drops those notes only; real errors (E…, F…, anything else) still pass, and
 * console.error is itself again afterwards.
 */
export const ENGINE_NOTE = /^(INFO: |[IW]\d{4} )/;
async function quietly<T>(make: () => Promise<T>): Promise<T> {
  const original = console.error;
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && ENGINE_NOTE.test(args[0])) return;
    original.apply(console, args);
  };
  try {
    return await make();
  } finally {
    console.error = original;
  }
}

/** Fetches each file whole, telling the bytes as they come. */
async function download(urls: readonly string[], progress: (fraction: number) => void): Promise<Uint8Array[]> {
  const total = urls.reduce((sum, url) => sum + bytesOf(url), 0);
  let done = 0;
  return Promise.all(
    urls.map(async (url) => {
      const response = await fetch(url);
      if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
      const reader = response.body.getReader();
      const parts: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end) break;
        parts.push(value);
        size += value.length;
        done += value.length;
        if (total) progress(Math.min(done / total, 1));
      }
      const whole = new Uint8Array(size);
      let at = 0;
      for (const part of parts) {
        whole.set(part, at);
        at += part.length;
      }
      return whole;
    }),
  );
}

type Vision = typeof import("@mediapipe/tasks-vision");
type Fileset = Awaited<ReturnType<Vision["FilesetResolver"]["forVisionTasks"]>>;

/**
 * The body first: the engine, the pose and the outline, counted as they come.
 * The engine is fetched here only so that the browser keeps it; MediaPipe then
 * reads it from there. The models go to MediaPipe as they are.
 */
async function loadBody(source: MirrorSource, progress: (fraction: number) => void) {
  const vision = await import("@mediapipe/tasks-vision");
  const { FilesetResolver, ImageSegmenter, PoseLandmarker } = vision;
  const files = await FilesetResolver.forVisionTasks(source.wasm);
  const [, poseModel, segmenterModel] = await download(
    [files.wasmBinaryPath, `${source.models}/${POSE_FILE}`, `${source.models}/${SEGMENTER_FILE}`],
    progress,
  );
  const pose = (delegate: "GPU" | "CPU") =>
    PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: poseModel, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
    });
  // The outline comes from the CPU on purpose. A GPU mask has to be read back
  // to draw it in our own WebGL, and in this release that read gives zeros.
  // The selfie segmenter is small (256 × 256), so the CPU costs a few
  // milliseconds; the pose model alone would cost 20-35 ms there.
  const segmenter = ImageSegmenter.createFromOptions(files, {
    baseOptions: { modelAssetBuffer: segmenterModel, delegate: "CPU" },
    runningMode: "VIDEO",
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  }).catch(() => null);
  // The GPU is far quicker for the pose; some devices refuse it, and the CPU still keeps up at the small size we give it.
  return { pose: await pose("GPU").catch(() => pose("CPU")), segmenter: await segmenter, vision, files, source };
}

/** From the project's Storage first; if that fails, from this site (D-195). */
async function loadBodyFromAnywhere(progress: (fraction: number) => void) {
  const sources = mirrorSources(publicEnv.supabaseUrl);
  for (let i = 0; ; i++) {
    try {
      return await loadBody(sources[i], progress);
    } catch (error) {
      if (i === sources.length - 1) throw error;
      progress(0);
    }
  }
}

/**
 * The head's pose is a nicety: without it the smoke on the head is the body's.
 * It loads once the body is tracked, so it never holds the mirror back.
 */
async function loadFace({ FaceLandmarker }: Vision, files: Fileset, source: MirrorSource): Promise<FaceLandmarker | null> {
  const make = (delegate: "GPU" | "CPU") =>
    FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${source.models}/${FACE_FILE}`, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    });
  return make("GPU")
    .catch(() => make("CPU"))
    .catch(() => null);
}

/**
 * The camera's state for the page, readable with useSyncExternalStore. The
 * <video> belongs to the mirror layer, which hands it over with `attach`.
 */
export class MirrorCamera {
  private snapshot: MirrorSnapshot = MirrorCamera.serverSnapshot;
  private listeners = new Set<() => void>();
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  /** Each start gets a number, so a start overtaken by a stop cannot switch the camera back on. */
  private attempt = 0;
  /**
   * The camera the person chose, for this visit only: nothing goes to
   * storage (D-120). Empty means the browser's own choice of front camera.
   */
  private wanted = "";
  private watching = false;
  pose: PoseLandmarker | null = null;
  /** The body's outline; without it the light still sits on the heart, with no field round the body. */
  segmenter: ImageSegmenter | null = null;
  /** The head's place and turn; without it the smoke on the head is the body's. */
  face: FaceLandmarker | null = null;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;
  static readonly serverSnapshot: MirrorSnapshot = { camera: "off", tracking: "idle", loaded: 0, framing: "none", devices: NONE, device: "" };

  private set(next: Partial<MirrorSnapshot>) {
    const current = this.snapshot as unknown as Record<string, unknown>;
    if (Object.entries(next).every(([key, value]) => Object.is(current[key], value))) return;
    this.snapshot = { ...this.snapshot, ...next };
    for (const listener of this.listeners) listener();
  }

  setFraming(framing: Framing) {
    this.set({ framing });
  }

  attach(video: HTMLVideoElement | null) {
    this.video = video;
  }

  get source(): HTMLVideoElement | null {
    return this.snapshot.camera === "on" ? this.video : null;
  }

  async start() {
    if (this.snapshot.camera === "on" || this.snapshot.camera === "starting") return;
    if (!navigator.mediaDevices?.getUserMedia || !this.video) return this.set({ camera: "unavailable" });
    // The model loads while the person answers the browser's question.
    if (!this.pose && this.snapshot.tracking !== "loading") {
      this.set({ tracking: "loading", loaded: 0 });
      quietly(() => loadBodyFromAnywhere((fraction) => this.set({ loaded: Math.floor(fraction * 100) }))).then(
        ({ pose, segmenter, vision, files, source }) => {
          this.pose = pose;
          this.segmenter = segmenter;
          this.set({ tracking: "ready", loaded: 100 });
          void quietly(() => loadFace(vision, files, source)).then((face) => {
            // Closed in the meantime: this head model has no mirror to serve.
            if (this.pose === pose) this.face = face;
            else face?.close();
          });
        },
        () => this.set({ tracking: "failed" }),
      );
    }
    if (!this.watching) {
      this.watching = true;
      navigator.mediaDevices.addEventListener?.("devicechange", this.listDevices);
    }
    await this.open();
  }

  /** Switch to another camera; while the camera is off, it is the one the next start uses. */
  async choose(deviceId: string) {
    this.wanted = deviceId;
    if (deviceId === this.snapshot.device || (this.snapshot.camera !== "on" && this.snapshot.camera !== "starting")) return;
    this.set({ device: deviceId });
    await this.open();
  }

  private async open() {
    const attempt = ++this.attempt;
    this.release();
    this.set({ camera: "starting", framing: "none" });
    try {
      const stream = await this.request();
      if (attempt !== this.attempt) return stream.getTracks().forEach((t) => t.stop());
      const video = this.video;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        return this.stop();
      }
      this.stream = stream;
      const track = stream.getVideoTracks()[0];
      // A camera unplugged mid-session: go back to the browser's choice.
      track?.addEventListener("ended", () => {
        if (this.stream !== stream) return;
        this.wanted = "";
        void this.open();
      });
      video.srcObject = stream;
      await video.play().catch(() => {});
      if (attempt !== this.attempt) return;
      this.set({ camera: "on", device: track?.getSettings().deviceId ?? "" });
      await this.listDevices();
    } catch (error) {
      if (attempt !== this.attempt) return;
      const name = error instanceof DOMException ? error.name : "";
      this.set({ camera: name === "NotAllowedError" || name === "SecurityError" ? "denied" : "unavailable" });
    }
  }

  /** The chosen camera, or the browser's front camera when there is no choice or the chosen one has gone. */
  private request(): Promise<MediaStream> {
    const ask = (video: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ audio: false, video });
    const fallback = () => ask({ ...SIZE, facingMode: "user" });
    if (!this.wanted) return fallback();
    return ask({ ...SIZE, deviceId: { exact: this.wanted } }).catch((error: unknown) => {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") throw error;
      this.wanted = "";
      return fallback();
    });
  }

  private listDevices = async () => {
    const found = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const devices = cameraOptions(found);
    const same = devices.length === this.snapshot.devices.length && devices.every((d, i) => d.id === this.snapshot.devices[i].id && d.label === this.snapshot.devices[i].label);
    if (!same) this.set({ devices });
  };

  /** Let go of the camera's stream, leaving the state to the caller. */
  private release() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
  }

  stop() {
    this.attempt++;
    this.release();
    this.set({ camera: "off", framing: "none", device: "" });
  }

  dispose() {
    this.stop();
    if (this.watching) navigator.mediaDevices.removeEventListener?.("devicechange", this.listDevices);
    this.watching = false;
    this.pose?.close();
    this.pose = null;
    this.segmenter?.close();
    this.segmenter = null;
    this.face?.close();
    this.face = null;
  }
}
