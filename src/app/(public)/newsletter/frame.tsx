import Link from "next/link";
import { PUBLIC_FONT_CLASS } from "@/components/landing/fonts";
import { StarField } from "@/components/landing/star-field";
import type { NewsletterCopy } from "@/content/newsletter";
import type { NewsletterLocale } from "@/domain/newsletter";
import "@/components/landing/scrollcraft.css";
import "@/components/landing/landing.css";

const ROOT_ID = "numadelic-newsletter";

/**
 * The newsletter pages' frame (D-167): the public site's theme and starfield
 * under Numadelic's name, like the home page, with the /participar form styles.
 */
export function NewsletterFrame({
  copy,
  locale,
  title,
  children,
}: {
  copy: NewsletterCopy;
  locale: NewsletterLocale;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div id={ROOT_ID} className={`cl legal apply ${PUBLIC_FONT_CLASS}`} lang={locale}>
      <StarField rootId={ROOT_ID} />
      <header className="legal__bar">
        <Link href="/" className="bar__brand">
          Numadelic
        </Link>
        <div className="legal__bar-end">
          <Link href="/" className="cl-link">
            {copy.back}
          </Link>
        </div>
      </header>
      <main id="main" className="apply__main newsletter">
        <div className="apply__head">
          <p className="cl-eyebrow">{copy.eyebrow}</p>
          <h1 className="cl-title apply__title">{title}</h1>
        </div>
        {children}
      </main>
    </div>
  );
}
