import type { Metadata } from "next";
import { NEWSLETTER_COPY, NUMADELIC_INSTAGRAM } from "@/content/newsletter";
import { getPublicLocale } from "@/i18n/public-locale";
import { NewsletterFrame } from "./frame";
import { SubscribeForm } from "./newsletter-forms";

export async function generateMetadata(): Promise<Metadata> {
  const { meta } = NEWSLETTER_COPY[await getPublicLocale()];
  return { title: { absolute: meta.title }, description: meta.description };
}

/**
 * numadelic.org/newsletter (D-167): sign up for Numadelic's newsletter. Double
 * opt-in: the form stores the address as pending and emails a confirmation
 * link. Linked from the "No continúa" evaluation email with `?origen=rechazo`,
 * which only sets the row's `source`.
 */
export default async function NewsletterPage({ searchParams }: { searchParams: Promise<{ origen?: string }> }) {
  const locale = await getPublicLocale();
  const copy = NEWSLETTER_COPY[locale];
  const { origen } = await searchParams;

  return (
    <NewsletterFrame copy={copy} locale={locale} title={copy.title}>
      <div className="nl-band newsletter__band">
        <p className="nl-band__intro">{copy.intro}</p>
        <SubscribeForm copy={copy} origin={typeof origen === "string" ? origen.slice(0, 40) : null} />
        <p className="nl-band__aside">
          {copy.instagram}{" "}
          <a href={NUMADELIC_INSTAGRAM.url} className="cl-link" target="_blank" rel="external noopener noreferrer">
            {NUMADELIC_INSTAGRAM.handle}
          </a>
        </p>
      </div>
    </NewsletterFrame>
  );
}
