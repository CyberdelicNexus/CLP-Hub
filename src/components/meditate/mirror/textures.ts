import { localStore } from "../local-store";

/**
 * The facilitator's own textures for the fog and the veins (D-198): a picture
 * from their device, made into a 512 × 512 square (a power of two, so it can
 * tile in WebGL1 too) and kept in this browser's storage only. Nothing is
 * uploaded anywhere; a link with "custom" opened elsewhere draws the default.
 */
export type TextureSlot = "fog" | "vein";
export const TEXTURE_SIZE = 512;

const isPicture = (v: unknown): v is string => typeof v === "string" && (v === "" || v.startsWith("data:image/"));
export const textureStores = {
  fog: localStore<string>("numadelic.mirror.texture.fog", "", isPicture),
  vein: localStore<string>("numadelic.mirror.texture.vein", "", isPicture),
} as const;

/** The picture's middle square at 512 × 512, as a JPEG data URL (about 100–250 KB). */
export async function textureFromFile(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = TEXTURE_SIZE;
    canvas.height = TEXTURE_SIZE;
    const pen = canvas.getContext("2d");
    if (!pen) throw new Error("No 2D canvas.");
    pen.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    return canvas.toDataURL("image/jpeg", 0.9);
  } finally {
    bitmap.close();
  }
}
