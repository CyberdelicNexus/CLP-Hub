"use client";

import { useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { prepareContentImageUploadAction } from "./actions";

/** Longest side an uploaded photo keeps: sharp as a full-width cover, light to load. */
const MAX_SIDE = 2400;
/** Below this, a file within MAX_SIDE is sent as it is. */
const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;

/**
 * Makes a large photo light before it is sent: scaled to MAX_SIDE on its long
 * side and re-encoded as WebP (JPEG where the browser cannot encode WebP).
 * GIFs are left alone (they may be animated), and so is any file this does
 * not make smaller; if the browser cannot decode the file, it is sent as is.
 */
async function shrink(file: File): Promise<Blob> {
  if (file.type === "image/gif") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= SHRINK_ABOVE_BYTES) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encode = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.86));
  let blob = await encode("image/webp");
  // Safari before 17 cannot encode WebP and hands back a PNG instead.
  if (!blob || blob.type !== "image/webp") blob = await encode("image/jpeg");
  return blob && blob.size < file.size ? blob : file;
}

/**
 * A small file-picker button that uploads to the `content-images` bucket and
 * hands the caller back a public URL — used by both `CoverBanner` and
 * `MediaBlock`'s IMAGE form, alongside (not instead of) the existing "paste a
 * URL" input; either path ends at the same `url` field on the block, so
 * nothing about the block schema changes.
 *
 * The file goes from the browser straight to Storage, through a single-use
 * signed URL from `prepareContentImageUploadAction`, never through a Server
 * Action: those refuse requests over 1 MB, which used to leave this button
 * spinning on any ordinary photo. Large photos are shrunk first (`shrink`).
 */
export function ImageUploadButton({
  onUploaded,
  label,
  errorLabels,
  className,
}: {
  onUploaded: (url: string) => void;
  label: string;
  errorLabels: Record<string, string>;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // lets the same file be picked again after an error
    if (!file) return;
    setPending(true);
    setError(null);
    try {
      const blob = await shrink(file);
      const prepared = await prepareContentImageUploadAction({ type: blob.type, size: blob.size });
      if (prepared.error !== undefined) {
        setError(prepared.error);
        return;
      }
      const body = new FormData();
      body.append("cacheControl", "31536000");
      body.append("", blob);
      const res = await fetch(prepared.uploadUrl, { method: "PUT", body, headers: { "x-upsert": "false" } });
      if (!res.ok) {
        setError("failed");
        return;
      }
      onUploaded(prepared.url);
    } catch {
      setError("failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={className}>
      <button
        type="button"
        disabled={pending}
        onClick={() => inputRef.current?.click()}
        className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
      >
        {pending ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
        ) : (
          <Upload className="size-3.5" aria-hidden />
        )}
        {label}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={handleChange}
      />
      {error ? <p className="mt-1 text-xs text-destructive">{errorLabels[error] ?? error}</p> : null}
    </div>
  );
}
