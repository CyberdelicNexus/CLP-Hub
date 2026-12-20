/**
 * Copies MediaPipe's WebAssembly runtime from node_modules into public/mediapipe,
 * so the breathing mirror (D-177) loads it from this site and never from a CDN.
 * Runs before `next dev` and `next build` (package.json); the copies are not
 * committed (.gitignore). Only the files FilesetResolver.forVisionTasks loads:
 * the SIMD build and the fallback for browsers without SIMD.
 */
import { copyFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";

const from = path.resolve("node_modules/@mediapipe/tasks-vision/wasm");
const to = path.resolve("public/mediapipe");
const FILES = [
  "vision_wasm_internal.js",
  "vision_wasm_internal.wasm",
  "vision_wasm_nosimd_internal.js",
  "vision_wasm_nosimd_internal.wasm",
];

await mkdir(to, { recursive: true });
for (const file of FILES) {
  const source = path.join(from, file);
  const target = path.join(to, file);
  const [a, b] = await Promise.all([stat(source), stat(target).catch(() => null)]);
  if (b && b.size === a.size && b.mtimeMs >= a.mtimeMs) continue;
  await copyFile(source, target);
}
