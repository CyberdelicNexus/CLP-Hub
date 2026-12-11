"use server";

import { getPublicLocale } from "@/i18n/public-locale";
import { logger } from "@/lib/logger";
import {
  NEWSLETTER_EMAIL_MAX_LENGTH,
  NEWSLETTER_NAME_MAX_LENGTH,
  isNewsletterToken,
  newsletterSource,
  normalizeNewsletterEmail,
  normalizeNewsletterName,
  validateNewsletterSignup,
  type NewsletterField,
  type NewsletterFieldError,
} from "@/domain/newsletter";
import { confirmNewsletter, subscribeToNewsletter, unsubscribeNewsletter } from "@/services/newsletter";

/** What the visitor typed, sent back so a refused form keeps it (React resets a form after its action). */
export type SubscribeValues = Record<NewsletterField, string>;

export type SubscribeState =
  | { status: "idle" }
  | {
      status: "invalid";
      errors: Partial<Record<NewsletterField, NewsletterFieldError>>;
      consent: boolean;
      values: SubscribeValues;
    }
  | { status: "unavailable"; values: SubscribeValues }
  | { status: "failed"; values: SubscribeValues }
  | { status: "ok" };

const text = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

/**
 * The newsletter sign-up (D-167, D-169). Reads a name, a surname, an email, the consent tick, where the
 * visitor came from (a fixed list, `newsletterSource`) and a honeypot; nothing
 * else. "ok" never says whether the address was already on the list.
 */
export async function subscribeAction(_prev: SubscribeState, form: FormData): Promise<SubscribeState> {
  if (text(form, "website")) return { status: "ok" };

  const input = {
    firstName: normalizeNewsletterName(text(form, "firstName")),
    lastName: normalizeNewsletterName(text(form, "lastName")),
    email: normalizeNewsletterEmail(text(form, "email")),
  };
  const errors = validateNewsletterSignup(input);
  const consent = form.get("consent") === "on";
  const values: SubscribeValues = {
    firstName: text(form, "firstName").slice(0, NEWSLETTER_NAME_MAX_LENGTH),
    lastName: text(form, "lastName").slice(0, NEWSLETTER_NAME_MAX_LENGTH),
    email: text(form, "email").slice(0, NEWSLETTER_EMAIL_MAX_LENGTH),
  };
  if (Object.keys(errors).length > 0 || !consent) return { status: "invalid", errors, consent: !consent, values };

  try {
    const result = await subscribeToNewsletter({
      ...input,
      locale: await getPublicLocale(),
      source: newsletterSource(text(form, "origen")),
    });
    return result === "ok" ? { status: "ok" } : { status: result, values };
  } catch (err) {
    // No name or address in the log line.
    logger.error({ err: err instanceof Error ? err.message : String(err) }, "newsletter: sign-up failed");
    return { status: "failed", values };
  }
}

export type TokenState = { status: "idle" | "confirmed" | "already" | "invalid" | "left" | "failed" };

/** The confirmation link's button: a POST, so a mail scanner opening the link confirms nothing. */
export async function confirmAction(_prev: TokenState, form: FormData): Promise<TokenState> {
  const token = form.get("t");
  if (!isNewsletterToken(token)) return { status: "invalid" };
  try {
    return { status: await confirmNewsletter(token) };
  } catch (err) {
    logger.error({ err: err instanceof Error ? err.message : String(err) }, "newsletter: confirmation failed");
    return { status: "failed" };
  }
}

/** The unsubscribe link's button. Deletes the address; answers "left" whether or not it was there. */
export async function unsubscribeAction(_prev: TokenState, form: FormData): Promise<TokenState> {
  const token = form.get("t");
  if (!isNewsletterToken(token)) return { status: "invalid" };
  try {
    await unsubscribeNewsletter(token);
    return { status: "left" };
  } catch (err) {
    logger.error({ err: err instanceof Error ? err.message : String(err) }, "newsletter: unsubscribe failed");
    return { status: "failed" };
  }
}
