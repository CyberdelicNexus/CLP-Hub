"use server";

import { getPublicLocale } from "@/i18n/public-locale";
import { logger } from "@/lib/logger";
import {
  isNewsletterToken,
  newsletterSource,
  normalizeNewsletterEmail,
  validateNewsletterEmail,
  type NewsletterEmailError,
} from "@/domain/newsletter";
import { confirmNewsletter, subscribeToNewsletter, unsubscribeNewsletter } from "@/services/newsletter";

export type SubscribeState =
  | { status: "idle" }
  | { status: "invalid"; email: NewsletterEmailError | null; consent: boolean }
  | { status: "unavailable" }
  | { status: "failed" }
  | { status: "ok" };

const text = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

/**
 * The newsletter sign-up (D-167). Reads an email, the consent tick, where the
 * visitor came from (a fixed list, `newsletterSource`) and a honeypot; nothing
 * else. "ok" never says whether the address was already on the list.
 */
export async function subscribeAction(_prev: SubscribeState, form: FormData): Promise<SubscribeState> {
  if (text(form, "website")) return { status: "ok" };

  const email = normalizeNewsletterEmail(text(form, "email"));
  const emailError = validateNewsletterEmail(email);
  const consent = form.get("consent") === "on";
  if (emailError || !consent) return { status: "invalid", email: emailError, consent: !consent };

  try {
    const result = await subscribeToNewsletter({
      email,
      locale: await getPublicLocale(),
      source: newsletterSource(text(form, "origen")),
    });
    return { status: result };
  } catch (err) {
    // No address in the log line.
    logger.error({ err: err instanceof Error ? err.message : String(err) }, "newsletter: sign-up failed");
    return { status: "failed" };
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
