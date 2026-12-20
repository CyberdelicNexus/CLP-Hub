import type { FaceLandmarker, ImageSegmenter, PoseLandmarker } from "@mediapipe/tasks-vision";
import { cameraOptions, type CameraOption, type Framing } from "@/domain/mirror";

/**
 * The camera and the models behind the breathing mirror (D-177): the pose
 * model finds the shoulders (and so the heart), the selfie segmenter finds the
 * body's outline, and the face landmarker gives the head's place and turn,
 * so the smoke round the head can curve with it (D-190).
 *
 * Everything stays in the browser. The camera's frames go to a <video> on the
 * page and to the models running in this tab; nothing is recorded, kept or
 * sent. The models and their runtime are served from this site (public/models,
 * public/mediapipe), never from a CDN, and the page's Content-Security-Policy
 * (next.config.ts) lets it connect to this site only. The library is pinned
 * to 0.10.34, the last release without a usage logger that reports to Google.
 */
export const MEDIAPIPE_WASM = "/mediapipe";
export const POSE_MODEL = "/models/pose_landmarker_lite.task";
export const SEGMENTER_MODEL = "/models/selfie_segmenter.tflite";
export const FACE_MODEL = "/models/face_landmarker.task";

export type CameraStatus = "off" | "starting" | "on" | "denied" | "unavailable";
/** The models: loading with the camera, ready, or failed (the light then breathes in the centre). */
export type TrackingStatus = "idle" | "loading" | "ready" | "failed";

export interface MirrorSnapshot {
  camera: CameraStatus;
  tracking: TrackingStatus;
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

interface Models {
  pose: PoseLandmarker;
  segmenter: ImageSegmenter | null;
  face: FaceLandmarker | null;
}

async function loadModels(): Promise<Models> {
  const { FaceLandmarker, FilesetResolver, ImageSegmenter, PoseLandmarker } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
  const pose = (delegate: "GPU" | "CPU") =>
    PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: POSE_MODEL, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
    });
  // The outline comes from the CPU on purpose. A GPU mask has to be read back
  // to draw it in our own WebGL, and in this release that read gives zeros.
  // The selfie segmenter is small (256 × 256), so the CPU costs a few
  // milliseconds; the pose model alone would cost 20-35 ms there.
  const segmenter = ImageSegmenter.createFromOptions(files, {
    baseOptions: { modelAssetPath: SEGMENTER_MODEL, delegate: "CPU" },
    runningMode: "VIDEO",
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  }).catch(() => null);
  // The head's pose is a nicety: without it the smoke on the head is the body's.
  const faceModel = (delegate: "GPU" | "CPU") =>
    FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: FACE_MODEL, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    });
  const face = faceModel("GPU")
    .catch(() => faceModel("CPU"))
    .catch(() => null);
  // The GPU is far quicker for the pose; some devices refuse it, and the CPU still keeps up at the small size we give it.
  return { pose: await pose("GPU").catch(() => pose("CPU")), segmenter: await segmenter, face: await face };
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
  static readonly serverSnapshot: MirrorSnapshot = { camera: "off", tracking: "idle", framing: "none", devices: NONE, device: "" };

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
      this.set({ tracking: "loading" });
      quietly(loadModels).then(
        ({ pose, segmenter, face }) => {
          this.pose = pose;
          this.segmenter = segmenter;
          this.face = face;
          this.set({ tracking: "ready" });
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
