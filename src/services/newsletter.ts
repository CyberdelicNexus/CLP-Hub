import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, gt, lt } from "drizzle-orm";
import { recordAuditEvent } from "@/audit/record";
import { getEnv } from "@/config/env";
import { getDb } from "@/db/client";
import { newsletterSubscribers } from "@/db/schema";
import {
  NEWSLETTER_CONSENT_VERSION,
  NEWSLETTER_HOURLY_CAP,
  NEWSLETTER_PENDING_DAYS,
  NEWSLETTER_RESEND_MINUTES,
  confirmUrl,
  newsletterConfirmEmail,
  newsletterCsv,
  newsletterEmailKey,
  type NewsletterLocale,
  type NewsletterStatus,
} from "@/domain/newsletter";
import { logoAttachment, newsletterConfirm } from "@/emails/render";
import { logger } from "@/lib/logger";
import { sendMail } from "./mailer";

/**
 * The Numadelic newsletter list (D-167). Double opt-in, and nothing kept about
 * anyone who has not confirmed or who has left:
 *
 *   - signing up stores the address as PENDING and emails a confirmation link;
 *   - the link makes it CONFIRMED (audited: that is the proof of consent);
 *   - unsubscribing, or a staff member removing it, deletes the row;
 *   - a PENDING row older than NEWSLETTER_PENDING_DAYS is deleted.
 *
 * Not tied to a study: audit rows carry no study id. Audit rows carry the row id
 * only, never the name or the address.
 */

const MINUTE_MS = 60 * 1000;

export type SubscribeResult = "ok" | "unavailable" | "failed";

function newToken(): string {
  return randomBytes(32).toString("base64url");
}

async function purgeExpiredPending(): Promise<void> {
  const cutoff = new Date(Date.now() - NEWSLETTER_PENDING_DAYS * 24 * 60 * MINUTE_MS);
  await getDb()
    .delete(newsletterSubscribers)
    .where(and(eq(newsletterSubscribers.status, "PENDING"), lt(newsletterSubscribers.createdAt, cutoff)));
}

/**
 * A visitor asks to subscribe. The answer never says whether the address was
 * already on the list: "ok" means "check your inbox" either way. A confirmed
 * address gets no email; a pending one is re-sent its link, at most once per
 * NEWSLETTER_RESEND_MINUTES.
 */
export async function subscribeToNewsletter(params: {
  firstName: string;
  lastName: string;
  email: string;
  locale: NewsletterLocale;
  source: string;
}): Promise<SubscribeResult> {
  const { APP_URL } = getEnv();
  if (!APP_URL) {
    logger.error({ event: "newsletter.no_app_url" }, "newsletter: APP_URL is not set, so no confirmation link can be built");
    return "failed";
  }
  await purgeExpiredPending();

  const db = getDb();
  const key = newsletterEmailKey(params.email);
  const since = new Date(Date.now() - 60 * MINUTE_MS);

  const prepared = await db.transaction(async (tx) => {
    const [{ n }] = await tx
      .select({ n: count() })
      .from(newsletterSubscribers)
      .where(gt(newsletterSubscribers.createdAt, since));
    if (n >= NEWSLETTER_HOURLY_CAP) return "unavailable" as const;

    const [existing] = await tx
      .select()
      .from(newsletterSubscribers)
      .where(eq(newsletterSubscribers.emailNormalized, key))
      .limit(1);
    if (existing?.status === "CONFIRMED") return "quiet" as const;
    if (existing && existing.createdAt.getTime() > Date.now() - NEWSLETTER_RESEND_MINUTES * MINUTE_MS) {
      return "quiet" as const;
    }
    if (existing) {
      // Asked again after a while: same row, fresh clock and link.
      const [row] = await tx
        .update(newsletterSubscribers)
        .set({
          firstName: params.firstName,
          lastName: params.lastName,
          email: params.email,
          locale: params.locale,
          token: newToken(),
          createdAt: new Date(),
          consentVersion: NEWSLETTER_CONSENT_VERSION,
        })
        .where(eq(newsletterSubscribers.id, existing.id))
        .returning({ id: newsletterSubscribers.id, token: newsletterSubscribers.token });
      return { ...row, created: false };
    }
    const [row] = await tx
      .insert(newsletterSubscribers)
      .values({
        firstName: params.firstName,
        lastName: params.lastName,
        email: params.email,
        emailNormalized: key,
        locale: params.locale,
        source: params.source,
        token: newToken(),
        consentVersion: NEWSLETTER_CONSENT_VERSION,
      })
      .returning({ id: newsletterSubscribers.id, token: newsletterSubscribers.token });
    return { ...row, created: true };
  });

  if (prepared === "unavailable") return "unavailable";
  if (prepared === "quiet") return "ok";

  const url = confirmUrl(APP_URL, prepared.token);
  const mail = newsletterConfirmEmail({ locale: params.locale, firstName: params.firstName, url });
  const sent = await sendMail({
    to: [params.email],
    ...mail,
    html: newsletterConfirm({ locale: params.locale, firstName: params.firstName, url }),
    attachments: [logoAttachment()],
  });
  if (!sent.ok) {
    logger.error({ event: "newsletter.confirm_mail_failed", reason: sent.reason }, "newsletter: confirmation email not sent");
    // A row nobody can confirm is no use: take a new one back out.
    if (prepared.created) await db.delete(newsletterSubscribers).where(eq(newsletterSubscribers.id, prepared.id));
    return "failed";
  }
  return "ok";
}

export type ConfirmResult = "confirmed" | "already" | "invalid";

/** The confirmation link's button. Audited: the row's proof of consent. */
export async function confirmNewsletter(token: string): Promise<ConfirmResult> {
  return getDb().transaction(async (tx) => {
    const [row] = await tx.select().from(newsletterSubscribers).where(eq(newsletterSubscribers.token, token)).limit(1);
    if (!row) return "invalid";
    if (row.status === "CONFIRMED") return "already";
    await tx
      .update(newsletterSubscribers)
      .set({ status: "CONFIRMED", confirmedAt: new Date() })
      .where(eq(newsletterSubscribers.id, row.id));
    await recordAuditEvent(tx, {
      actor: { type: "SYSTEM" },
      action: "newsletter_subscriber.confirmed",
      entityType: "newsletter_subscriber",
      entityId: row.id,
      after: { status: "CONFIRMED", locale: row.locale, source: row.source, consentVersion: row.consentVersion },
    });
    return "confirmed";
  });
}

/** Leaving: the row is deleted. Answers the same whether or not it existed. */
export async function unsubscribeNewsletter(token: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .delete(newsletterSubscribers)
      .where(eq(newsletterSubscribers.token, token))
      .returning({ id: newsletterSubscribers.id, status: newsletterSubscribers.status });
    if (!row) return;
    await recordAuditEvent(tx, {
      actor: { type: "SYSTEM" },
      action: "newsletter_subscriber.unsubscribed",
      entityType: "newsletter_subscriber",
      entityId: row.id,
      before: { status: row.status },
    });
  });
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

export interface NewsletterRow {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  locale: string;
  status: NewsletterStatus;
  source: string;
  createdAt: Date;
  confirmedAt: Date | null;
}

export async function listNewsletterSubscribers(status: NewsletterStatus): Promise<NewsletterRow[]> {
  await purgeExpiredPending();
  const rows = await getDb()
    .select({
      id: newsletterSubscribers.id,
      firstName: newsletterSubscribers.firstName,
      lastName: newsletterSubscribers.lastName,
      email: newsletterSubscribers.email,
      locale: newsletterSubscribers.locale,
      status: newsletterSubscribers.status,
      source: newsletterSubscribers.source,
      createdAt: newsletterSubscribers.createdAt,
      confirmedAt: newsletterSubscribers.confirmedAt,
    })
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.status, status))
    .orderBy(desc(status === "CONFIRMED" ? newsletterSubscribers.confirmedAt : newsletterSubscribers.createdAt));
  return rows as NewsletterRow[];
}

export async function countNewsletterSubscribers(): Promise<Record<NewsletterStatus, number>> {
  const rows = await getDb()
    .select({ status: newsletterSubscribers.status, n: count() })
    .from(newsletterSubscribers)
    .groupBy(newsletterSubscribers.status);
  const out: Record<NewsletterStatus, number> = { PENDING: 0, CONFIRMED: 0 };
  for (const r of rows) if (r.status === "PENDING" || r.status === "CONFIRMED") out[r.status] = r.n;
  return out;
}

export class NewsletterNotFoundError extends Error {
  constructor() {
    super("Newsletter subscriber not found");
    this.name = "NewsletterNotFoundError";
  }
}

/** A staff member takes an address off the list (a request by email, a typo). Deletes it, audited. */
export async function removeNewsletterSubscriber(params: { id: string; actorId: string }): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .delete(newsletterSubscribers)
      .where(eq(newsletterSubscribers.id, params.id))
      .returning({ id: newsletterSubscribers.id, status: newsletterSubscribers.status });
    if (!row) throw new NewsletterNotFoundError();
    await recordAuditEvent(tx, {
      actor: { type: "STAFF", id: params.actorId },
      action: "newsletter_subscriber.removed",
      entityType: "newsletter_subscriber",
      entityId: row.id,
      before: { status: row.status },
    });
  });
}

/**
 * The confirmed list as CSV, for whatever tool sends the newsletter. Audited,
 * with the number of addresses exported: a list of emails leaving the Hub is
 * worth a record.
 */
export async function exportNewsletter(params: { actorId: string }): Promise<string> {
  const { APP_URL } = getEnv();
  if (!APP_URL) throw new Error("APP_URL is not set");
  return getDb().transaction(async (tx) => {
    const rows = await tx
      .select({
        firstName: newsletterSubscribers.firstName,
        lastName: newsletterSubscribers.lastName,
        email: newsletterSubscribers.email,
        locale: newsletterSubscribers.locale,
        confirmedAt: newsletterSubscribers.confirmedAt,
        token: newsletterSubscribers.token,
      })
      .from(newsletterSubscribers)
      .where(eq(newsletterSubscribers.status, "CONFIRMED"))
      .orderBy(asc(newsletterSubscribers.confirmedAt));
    await recordAuditEvent(tx, {
      actor: { type: "STAFF", id: params.actorId },
      action: "newsletter.exported",
      entityType: "newsletter",
      entityId: "newsletter_subscribers",
      metadata: { count: rows.length },
    });
    return newsletterCsv(rows, APP_URL);
  });
}
