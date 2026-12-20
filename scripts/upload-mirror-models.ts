/**
 * Uploads the breathing mirror's engine and models (D-195) to the public
 * `mirror-models` bucket (migration 0043), under mediapipe-<version>/, from
 * the same files the site serves itself: public/models and MediaPipe's own
 * wasm folder in node_modules. Each file goes up with its content type and a
 * one-year cache; a file already there with the same size is skipped.
 *
 * Run after `npm run db:migrate`, and again whenever the MediaPipe version
 * or a model changes (with a new MIRROR_MODELS_FOLDER in camera.ts):
 *
 *   npx tsx scripts/upload-mirror-models.ts
 */
import { config as loadEnv } from "dotenv";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { MIRROR_FILES, MIRROR_MODELS_BUCKET, MIRROR_MODELS_FOLDER } from "../src/domain/mirror-assets";

loadEnv({ path: ".env.local" });
loadEnv();

const TYPES: Record<string, string> = {
  ".js": "text/javascript",
  ".wasm": "application/wasm",
  ".task": "application/octet-stream",
  ".tflite": "application/octet-stream",
};

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed.");
  const bucket = createClient(url, key, { auth: { persistSession: false } }).storage.from(MIRROR_MODELS_BUCKET);
  const { data: present, error: listError } = await bucket.list(MIRROR_MODELS_FOLDER, { limit: 100 });
  if (listError) throw new Error(`${MIRROR_MODELS_BUCKET}: ${listError.message} (has migration 0043 run?)`);
  const sizes = new Map(present.map((o) => [o.name, (o.metadata as { size?: number } | null)?.size]));

  for (const file of MIRROR_FILES) {
    const local = path.resolve(file.local);
    const size = statSync(local).size;
    if (size !== file.bytes) throw new Error(`${file.name}: ${size} bytes on disk, ${file.bytes} expected.`);
    if (sizes.get(file.name) === size) {
      console.log(`skip    ${file.name}`);
      continue;
    }
    const { error } = await bucket.upload(`${MIRROR_MODELS_FOLDER}/${file.name}`, readFileSync(local), {
      contentType: TYPES[path.extname(file.name)] ?? "application/octet-stream",
      cacheControl: "31536000",
      upsert: true,
    });
    if (error) throw new Error(`${file.name}: ${error.message}`);
    console.log(`upload  ${file.name} (${Math.round(size / 1024)} KB)`);
  }
  console.log(bucket.getPublicUrl(MIRROR_MODELS_FOLDER).data.publicUrl);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
