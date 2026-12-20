import type { Metadata } from "next";
import { PUBLIC_FONT_CLASS } from "@/components/landing/fonts";
import { Meditate } from "@/components/meditate/meditate";
import { MEDITATE_COPY } from "@/content/meditate";
import { MIRROR_COPY } from "@/content/mirror";
import { parseSettings } from "@/domain/breathing";
import { MIRROR_RETURN } from "@/domain/navigation";
import { getPublicLocale } from "@/i18n/public-locale";
import "@/components/landing/scrollcraft.css";
import "@/components/landing/landing.css";
import "@/components/meditate/meditate.css";
import "@/components/meditate/mirror/mirror.css";

/**
 * The breathing mirror (D-177): the breathing guide with the camera's image
 * behind the light, the light on the heart, and the image dissolving into a
 * field of light as the breaths go by. Unlisted while it is tried out: no
 * page links here (and, like the whole site, it is not indexed). The image
 * never leaves the browser; next.config.ts lets this page connect only to
 * this site.
 */
export async function generateMetadata(): Promise<Metadata> {
  const { meta } = MIRROR_COPY[await getPublicLocale()];
  return { title: { absolute: meta.title }, description: meta.description };
}

export default async function MirrorPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const locale = await getPublicLocale();
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") query.set(key, value);
  }
  const mirror = MIRROR_COPY[locale];
  const copy = { ...MEDITATE_COPY[locale], title: mirror.title, intro: mirror.intro };

  return (
    <div className={`cl ${PUBLIC_FONT_CLASS}`} lang={locale}>
      <Meditate copy={copy} locale={locale} initial={parseSettings(query)} mirror={mirror.camera} body={mirror.body} from={MIRROR_RETURN} />
    </div>
  );
}
