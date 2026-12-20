/**
 * Where the breathing mirror's engine and models come from (D-195). Pure: no
 * imports, so next.config, the browser and the upload script can all use it.
 *
 * First choice: the public `mirror-models` bucket in this project's Supabase
 * Storage, which serves these large files in a second or two where Vercel
 * took a minute and more. Fallback: the same files from this site
 * (public/models, and public/mediapipe copied from node_modules).
 */

/** The pinned MediaPipe release (package.json); the bucket's folder follows it. */
export const MEDIAPIPE_VERSION = "0.10.34";
export const MIRROR_MODELS_BUCKET = "mirror-models";
/** A new release or model goes in a new folder: browsers keep these files for a year. */
export const MIRROR_MODELS_FOLDER = `mediapipe-${MEDIAPIPE_VERSION}`;

export const POSE_FILE = "pose_landmarker_lite.task";
export const SEGMENTER_FILE = "selfie_segmenter.tflite";
export const FACE_FILE = "face_landmarker.task";

const WASM_DIR = "node_modules/@mediapipe/tasks-vision/wasm";

/**
 * Every file, with its size as it arrives in the browser: the page counts the
 * bytes against these to show how far a first visit's download has come
 * (D-194). The test and the upload script check them against the files.
 */
export const MIRROR_FILES: readonly { name: string; local: string; bytes: number }[] = [
  { name: "vision_wasm_internal.js", local: `${WASM_DIR}/vision_wasm_internal.js`, bytes: 323581 },
  { name: "vision_wasm_internal.wasm", local: `${WASM_DIR}/vision_wasm_internal.wasm`, bytes: 11510753 },
  { name: "vision_wasm_nosimd_internal.js", local: `${WASM_DIR}/vision_wasm_nosimd_internal.js`, bytes: 323384 },
  { name: "vision_wasm_nosimd_internal.wasm", local: `${WASM_DIR}/vision_wasm_nosimd_internal.wasm`, bytes: 10706889 },
  { name: POSE_FILE, local: `public/models/${POSE_FILE}`, bytes: 5777746 },
  { name: SEGMENTER_FILE, local: `public/models/${SEGMENTER_FILE}`, bytes: 249537 },
  { name: FACE_FILE, local: `public/models/${FACE_FILE}`, bytes: 3758596 },
];

/** A file's size from its address (its last segment), or 0 for one not listed. */
export function bytesOf(url: string): number {
  const name = url.slice(url.lastIndexOf("/") + 1);
  return MIRROR_FILES.find((f) => f.name === name)?.bytes ?? 0;
}

/** Where the files are: the engine's folder and the models' folder. */
export interface MirrorSource {
  wasm: string;
  models: string;
}

/** This site's own copies. */
export const LOCAL_SOURCE: MirrorSource = { wasm: "/mediapipe", models: "/models" };

function originOf(supabaseUrl: string): string | null {
  try {
    const url = new URL(supabaseUrl);
    return url.protocol === "https:" || url.hostname === "localhost" || url.hostname === "127.0.0.1" ? url.origin : null;
  } catch {
    return null;
  }
}

/** The bucket first, when the project's Supabase address is known; this site after it. */
export function mirrorSources(supabaseUrl: string): MirrorSource[] {
  const origin = originOf(supabaseUrl);
  if (!origin) return [LOCAL_SOURCE];
  const remote = `${origin}/storage/v1/object/public/${MIRROR_MODELS_BUCKET}/${MIRROR_MODELS_FOLDER}`;
  return [{ wasm: remote, models: remote }, LOCAL_SOURCE];
}

/**
 * The mirror page may connect to this site and, for the models only, to the
 * project's own Supabase: nothing else (D-177, D-195).
 */
export function mirrorConnectSrc(supabaseUrl: string): string {
  const origin = originOf(supabaseUrl);
  return origin ? `connect-src 'self' ${origin}` : "connect-src 'self'";
}
