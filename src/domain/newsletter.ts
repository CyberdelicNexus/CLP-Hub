/**
 * The Numadelic newsletter (D-167): pure rules, copy for its one email, and the
 * staff export. Double opt-in: signing up stores a PENDING address and emails a
 * confirmation link; only a confirmed address is on the list. Leaving deletes
 * the row. Only the name and surname (D-169), the address and the language are kept.
 */

export const NEWSLETTER_LOCALES = ["es", "en", "gl"] as const;
export type NewsletterLocale = (typeof NEWSLETTER_LOCALES)[number];

export const NEWSLETTER_STATUSES = ["PENDING", "CONFIRMED"] as const;
export type NewsletterStatus = (typeof NEWSLETTER_STATUSES)[number];

export const NEWSLETTER_EMAIL_MAX_LENGTH = 200;
export const NEWSLETTER_NAME_MAX_LENGTH = 120;
/** An unconfirmed address is deleted after this many days. */
export const NEWSLETTER_PENDING_DAYS = 7;
/** Sign-ups accepted per hour across the site: the form sends an email, and the app has no other rate limit. */
export const NEWSLETTER_HOURLY_CAP = 30;
/** A second request for the same pending address within this window sends no second email. */
export const NEWSLETTER_RESEND_MINUTES = 10;

/**
 * The wording of the consent tick, by version. A subscriber row records which
 * one the person agreed to; change the copy, add a version.
 */
export const NEWSLETTER_CONSENT_VERSION = "2026-12-11-nombre";

/** The public page, under the domain's root (Numadelic, not Clear Light). */
export const NEWSLETTER_PATH = "/newsletter";

/**
 * Where a visitor came from, from the link's `?origen=`. Unknown values fall
 * back to WEB, so the column never holds free text from a URL.
 */
const SOURCES: Record<string, string> = {
  rechazo: "EVALUATION_DECLINE",
  inicio: "HOME",
};

export function newsletterSource(origin: string | null | undefined): string {
  return (origin && SOURCES[origin.trim().toLowerCase()]) || "WEB";
}

const EMAIL_PATTERN = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;

export type NewsletterEmailError = "required" | "tooLong" | "invalidEmail";
export type NewsletterNameError = "required" | "tooLong" | "invalidName";
export type NewsletterField = "firstName" | "lastName" | "email";
export type NewsletterFieldError = NewsletterEmailError | NewsletterNameError;

export function normalizeNewsletterEmail(raw: string): string {
  return raw.trim();
}

export function newsletterEmailKey(email: string): string {
  return email.trim().toLowerCase();
}

export function validateNewsletterEmail(email: string): NewsletterEmailError | null {
  if (!email) return "required";
  if (email.length > NEWSLETTER_EMAIL_MAX_LENGTH) return "tooLong";
  if (!EMAIL_PATTERN.test(email)) return "invalidEmail";
  return null;
}

/** A name or surname: trimmed, inner whitespace collapsed. */
export function normalizeNewsletterName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function validateNewsletterName(name: string): NewsletterNameError | null {
  if (!name) return "required";
  if (name.length > NEWSLETTER_NAME_MAX_LENGTH) return "tooLong";
  if (!/\p{L}/u.test(name)) return "invalidName";
  return null;
}

/** Every field's error, or an empty object when the sign-up can go ahead. */
export function validateNewsletterSignup(input: {
  firstName: string;
  lastName: string;
  email: string;
}): Partial<Record<NewsletterField, NewsletterFieldError>> {
  const errors: Partial<Record<NewsletterField, NewsletterFieldError>> = {};
  const first = validateNewsletterName(input.firstName);
  const last = validateNewsletterName(input.lastName);
  const email = validateNewsletterEmail(input.email);
  if (first) errors.firstName = first;
  if (last) errors.lastName = last;
  if (email) errors.email = email;
  return errors;
}

export function isNewsletterLocale(value: unknown): value is NewsletterLocale {
  return typeof value === "string" && (NEWSLETTER_LOCALES as readonly string[]).includes(value);
}

/** Tokens are 32 random bytes, base64url: 43 characters of [A-Za-z0-9_-]. */
export function isNewsletterToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function confirmUrl(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/$/, "")}${NEWSLETTER_PATH}/confirmar?t=${token}`;
}

export function unsubscribeUrl(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/$/, "")}${NEWSLETTER_PATH}/baja?t=${token}`;
}

// ---------------------------------------------------------------------------
// The confirmation email
// ---------------------------------------------------------------------------

const CONFIRM_COPY: Record<
  NewsletterLocale,
  {
    subject: string;
    title: string;
    eyebrow: string;
    greeting: (firstName: string) => string;
    intro: string;
    button: string;
    ignore: string;
    signoff: string;
  }
> = {
  es: {
    subject: "Confirma tu suscripción al boletín de Numadelic",
    greeting: (n) => `Hola, ${n}:`,
    title: "Confirma tu suscripción",
    eyebrow: "Boletín",
    intro: "Hemos recibido una solicitud para suscribir esta dirección al boletín de Numadelic. Para confirmarla, pulsa el botón o abre este enlace:",
    button: "Confirmar suscripción",
    ignore: "Si no has sido tú, ignora este correo: sin tu confirmación no te enviaremos nada y tu dirección se borrará en unos días.",
    signoff: "El equipo de Numadelic",
  },
  en: {
    subject: "Confirm your subscription to the Numadelic newsletter",
    greeting: (n) => `Hello ${n},`,
    title: "Confirm your subscription",
    eyebrow: "Newsletter",
    intro: "We received a request to subscribe this address to the Numadelic newsletter. To confirm it, press the button or open this link:",
    button: "Confirm subscription",
    ignore: "If it was not you, ignore this email: without your confirmation we will send you nothing, and your address will be deleted in a few days.",
    signoff: "The Numadelic team",
  },
  gl: {
    subject: "Confirma a túa subscrición ao boletín de Numadelic",
    greeting: (n) => `Ola, ${n}:`,
    title: "Confirma a túa subscrición",
    eyebrow: "Boletín",
    intro: "Recibimos unha solicitude para subscribir este enderezo ao boletín de Numadelic. Para confirmala, preme o botón ou abre esta ligazón:",
    button: "Confirmar subscrición",
    ignore: "Se non fuches ti, ignora este correo: sen a túa confirmación non che enviaremos nada e o teu enderezo borrarase nuns días.",
    signoff: "O equipo de Numadelic",
  },
};

export function newsletterConfirmCopy(locale: NewsletterLocale) {
  return CONFIRM_COPY[locale];
}

/** The plain-text part, always sent beside the HTML. */
export function newsletterConfirmEmail(params: {
  locale: NewsletterLocale;
  firstName: string;
  url: string;
}): { subject: string; text: string } {
  const c = CONFIRM_COPY[params.locale];
  return {
    subject: c.subject,
    text: [c.greeting(params.firstName), "", c.intro, params.url, "", c.ignore, "", c.signoff].join("\n"),
  };
}

// ---------------------------------------------------------------------------
// The staff export
// ---------------------------------------------------------------------------

function csvCell(value: string): string {
  // Quote everything, double inner quotes, and defuse spreadsheet formulas.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * The confirmed list as CSV, with each person's unsubscribe link so whatever
 * tool sends the newsletter can put it in every email.
 */
export function newsletterCsv(
  rows: readonly {
    firstName: string | null;
    lastName: string | null;
    email: string;
    locale: string;
    confirmedAt: Date | null;
    token: string;
  }[],
  appUrl: string,
): string {
  const header = ["nombre", "apellidos", "email", "idioma", "confirmado", "enlace_baja"];
  const lines = rows.map((r) =>
    [
      r.firstName ?? "",
      r.lastName ?? "",
      r.email,
      r.locale,
      r.confirmedAt ? r.confirmedAt.toISOString() : "",
      unsubscribeUrl(appUrl, r.token),
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.map(csvCell).join(","), ...lines].join("\r\n") + "\r\n";
}
