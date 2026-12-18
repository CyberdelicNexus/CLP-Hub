/**
 * Fill the two equipment pages (D-178) on the live study:
 *   /clearlight/estudio/preparacion-vr      "Prepara tus gafas"
 *   /clearlight/estudio/preparacion-equipo  "Devuelve el equipo"
 *
 * Text and clip placement: ./equipment-pages/pages.ts.
 *
 * 1. Uploads the clips and images the pages use to the public `content-images`
 *    bucket, under {studyId}/equipo/<--set>/ (default "4x3"). --clips is a
 *    folder of the clips already cut to their illustration by
 *    ./equipment-pages/crop-clips.py (D-179), named as in the zip
 *    ("02-carga-las-gafas.mp4"), and of the Wi-Fi screenshots on their 16:9
 *    frame (D-183, "wifi1-elegir-red-wifi.webp"; .mp4, .webp, .png or .jpg). Re-uploading overwrites the
 *    same paths, so a changed set of clips needs a new --set name: the files
 *    are cached for a year.
 * 2. For each page, makes a new Spanish draft from the live version and saves
 *    the new title and body into it (cover image kept), through the same
 *    services as the Hub, with audit rows attributed to --actor.
 * 3. Publishes only with --publish. Without it the drafts wait in the Hub
 *    (Contenido) for someone to read and publish.
 *
 * Stops before writing anything if a page already has an open draft or review
 * version, so a second run does not pile up drafts. With --update-draft it
 * saves into that open version instead (use it only when the open version is
 * this script's own, e.g. to apply a layout change before publishing).
 *
 * Run:
 *
 *   npx tsx --conditions=react-server scripts/seed-equipment-pages.ts \
 *     --actor=<staff email> --clips=<cropped clips folder> [--set=<storage folder>] [--pickup-url=<url>] [--update-draft] [--publish] [--dry-run]
 */
import { config as loadEnv } from "dotenv";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

loadEnv({ path: ".env.local" });
loadEnv();

/** The files the pages can use, by extension, with the type they are served as. */
const MEDIA_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

function mediaType(file: string): string | undefined {
  const ext = file.toLowerCase().slice(file.lastIndexOf("."));
  return Object.hasOwn(MEDIA_TYPES, ext) ? MEDIA_TYPES[ext] : undefined;
}

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const publish = process.argv.includes("--publish");
  const updateDraft = process.argv.includes("--update-draft");
  const actorEmail = arg("actor");
  const clipsDir = arg("clips");
  const clipSet = arg("set") ?? "4x3";
  if (!/^[a-z0-9-]+$/.test(clipSet)) throw new Error("--set is a folder name: lowercase letters, digits and dashes.");
  const pickupUrl = arg("pickup-url");
  if (!actorEmail) throw new Error("Pass --actor=<email of the staff member this is recorded as>.");
  if (!clipsDir) throw new Error("Pass --clips=<folder of clips cut by scripts/equipment-pages/crop-clips.py>.");

  const { and, desc, eq, inArray } = await import("drizzle-orm");
  const { createClient } = await import("@supabase/supabase-js");
  const { getDb } = await import("@/db/client");
  const s = await import("@/db/schema");
  const { bodySchema } = await import("@/domain/content");
  const content = await import("@/services/content");
  const { CLIPS_USED, equipmentPages } = await import("./equipment-pages/pages");

  const db = getDb();
  const [study] = await db.select({ id: s.studies.id }).from(s.studies).where(eq(s.studies.code, "CLP")).limit(1);
  if (!study) throw new Error("CLP study not found.");
  const [actor] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.email, actorEmail)).limit(1);
  if (!actor) throw new Error(`No staff user with email ${actorEmail}.`);
  const base = { studyId: study.id, actorId: actor.id };

  // 1 · Find each clip or image by its prefix ("02" in "02-carga-...mp4", "07a", "wifi1").
  const ids = [...new Set<string>(Object.values(CLIPS_USED).flat())];
  const files = new Map<string, { name: string; file: string }>();
  if (!existsSync(clipsDir)) throw new Error(`No folder ${clipsDir}.`);
  const names = readdirSync(clipsDir).filter((f) => mediaType(f));
  for (const n of ids) {
    const name = names.find((f) => f.startsWith(`${n}-`));
    if (!name) throw new Error(`Clip ${n}: not in ${clipsDir}.`);
    files.set(n, { name, file: path.join(clipsDir, name) });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed.");
  const bucket = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } }).storage.from("content-images");
  const objectPath = (name: string) => `${study.id}/equipo/${clipSet}/${name}`;
  const publicUrl = (p: string) => bucket.getPublicUrl(p).data.publicUrl;

  const clip = (n: string) => {
    const f = files.get(n);
    if (!f) throw new Error(`Clip ${n} is used by a page but not listed in CLIPS_USED.`);
    return { url: publicUrl(objectPath(f.name)) };
  };

  // 2 · Build and check both pages, and find their live versions.
  const pages = equipmentPages(clip, pickupUrl);
  const plans: {
    key: string;
    versionId: string;
    /** true: `versionId` is an open draft to save into; false: the live version to copy. */
    draft: boolean;
    title: string;
    body: unknown;
    cover: string | null;
    pos: number;
  }[] = [];
  for (const page of pages) {
    const body = bodySchema.parse(page.body);
    const versions = await db
      .select({
        id: s.contentVersions.id,
        status: s.contentVersions.status,
        cover: s.contentVersions.coverImageUrl,
        pos: s.contentVersions.coverImagePosition,
      })
      .from(s.contentVersions)
      .innerJoin(s.contents, eq(s.contents.id, s.contentVersions.contentId))
      .where(
        and(
          eq(s.contents.studyId, study.id),
          eq(s.contents.key, page.key),
          eq(s.contentVersions.locale, "es"),
          inArray(s.contentVersions.status, ["PUBLISHED", "DRAFT", "REVIEW"]),
        ),
      )
      .orderBy(desc(s.contentVersions.versionNumber));
    const open = versions.find((v) => v.status !== "PUBLISHED");
    if (open && !updateDraft) {
      throw new Error(
        `${page.key}: there is already an open ${open.status} version. Publish or discard it in the Hub first, or pass --update-draft to save into it.`,
      );
    }
    const live = versions.find((v) => v.status === "PUBLISHED");
    const from = open ?? live;
    if (!from) throw new Error(`${page.key}: no published Spanish version to start from.`);
    plans.push({ key: page.key, versionId: from.id, draft: Boolean(open), title: page.title, body, cover: from.cover, pos: from.pos });
    console.log(`${page.key}: "${page.title}", ${body.length} blocks`);
  }

  if (dryRun) {
    console.log(`\nDry run: ${files.size} clips and images and ${plans.length} drafts would be written; nothing written.`);
    return;
  }

  // 3 · Upload the clips and images.
  for (const f of files.values()) {
    const { error } = await bucket.upload(objectPath(f.name), readFileSync(f.file), {
      contentType: mediaType(f.name),
      cacheControl: "31536000",
      upsert: true,
    });
    if (error) throw new Error(`Upload ${f.name}: ${error.message}`);
    console.log(`upload ${f.name}`);
  }

  // 4 · New draft from the live version, save, and publish only if asked.
  for (const p of plans) {
    const draftId = p.draft ? p.versionId : await content.createDraftFrom({ ...base, versionId: p.versionId });
    await content.saveVersion({
      ...base,
      versionId: draftId,
      title: p.title,
      body: p.body,
      coverImageUrl: p.cover,
      coverImagePosition: p.pos,
    });
    if (publish) {
      await content.publishVersion({ ...base, versionId: draftId });
      console.log(`publish ${p.key}`);
    } else {
      console.log(`draft ${p.key} (open it in the Hub to publish)`);
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
