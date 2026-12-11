import type { Metadata } from "next";
import { NEWSLETTER_COPY } from "@/content/newsletter";
import { isNewsletterToken } from "@/domain/newsletter";
import { getPublicLocale } from "@/i18n/public-locale";
import { NewsletterFrame } from "../frame";
import { TokenForm } from "../newsletter-forms";

export async function generateMetadata(): Promise<Metadata> {
  const copy = NEWSLETTER_COPY[await getPublicLocale()];
  return { title: { absolute: `${copy.confirm.title} · Numadelic` }, robots: { index: false } };
}

/** The confirmation email's link (D-167). Opening it changes nothing; the button confirms. */
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const locale = await getPublicLocale();
  const copy = NEWSLETTER_COPY[locale];
  const { t } = await searchParams;

  return (
    <NewsletterFrame copy={copy} locale={locale} title={copy.confirm.title}>
      {isNewsletterToken(t) ? (
        <TokenForm token={t} kind="confirm" copy={copy} />
      ) : (
        <p className="apply__done-text">{copy.confirm.invalid}</p>
      )}
    </NewsletterFrame>
  );
}
