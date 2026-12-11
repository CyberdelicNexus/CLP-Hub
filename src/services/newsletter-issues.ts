import "server-only";
import { and, count, desc, eq, inArray, lt, or } from "drizzle-orm";
import { recordAuditEvent } from "@/audit/record";
import { getEnv } from "@/config/env";
import { getDb } from "@/db/client";
import { newsletterDeliveries, newsletterIssues, newsletterSubscribers } from "@/db/schema";
import { unsubscribeUrl } from "@/domain/newsletter";
import {
  NEWSLETTER_CLAIM_STALE_MS,
  NEWSLETTER_SEND_BATCH,
  NEWSLETTER_SEND_BUDGET_MS,
  NEWSLETTER_SEND_INTERVAL_MS,
  issueProblems,
  newsletterIssueText,
  personalizeDoc,
  type NewsletterDeliveryStatus,
  type NewsletterIssueInput,
  type NewsletterIssueStatus,
  type NewsletterSendProgress,
} from "@/domain/newsletter-issue";

export type { NewsletterSendProgress };
import { emptyRichTextDoc, type RichTextDoc } from "@/domain/rich-text";
import { newsletterIssueHtml } from "@/emails/html";
import { logoAttachment } from "@/emails/render";
import { logger } from "@/lib/logger";
import { isMailConfigured, sendMail } from "./mailer";

/**
 * Newsletter issues (D-174): written in the Hub, sent to the confirmed list.
 *
 * Sending snapshots the confirmed list into `newsletter_deliveries` and works
 * through it in small claimed batches, one email per person (each carries its
 * own unsubscribe link, so there is no shared recipient list). A request works
 * for at most NEWSLETTER_SEND_BUDGET_MS and answers with its progress; the
 * Hub page asks again until nothing is left. Two pages sending at once share
 * the work (`skip locked`), and each delivery's id is the mail provider's
 * idempotency key, so nobody is mailed twice.
 *
 * Audited: created, deleted, a test sent, the send started (with the count)
 * and finished (with the outcome). Never an address in a log or audit row.
 */

export type NewsletterIssueErrorCode =
  | "notFound"
  | "notDraft"
  | "incomplete"
  | "noRecipients"
  | "noAppUrl"
  | "mailNotConfigured"
  | "mailFailed";

export class NewsletterIssueError extends Error {
  constructor(readonly code: NewsletterIssueErrorCode) {
    super(`Newsletter issue: ${code}`);
    this.name = "NewsletterIssueError";
  }
}

export interface NewsletterIssueSummary {
  id: string;
  subject: string;
  status: NewsletterIssueStatus;
  recipientCount: number;
  createdAt: Date;
  updatedAt: Date;
  sentAt: Date | null;
}

export interface NewsletterIssueDetail extends NewsletterIssueSummary {
  preview: string;
  body: RichTextDoc;
}

function appUrl(): string {
  const { APP_URL } = getEnv();
  if (!APP_URL) throw new NewsletterIssueError("noAppUrl");
  return APP_URL.replace(/\/$/, "");
}

export async function listNewsletterIssues(): Promise<NewsletterIssueSummary[]> {
  const rows = await getDb()
    .select({
      id: newsletterIssues.id,
      subject: newsletterIssues.subject,
      status: newsletterIssues.status,
      recipientCount: newsletterIssues.recipientCount,
      createdAt: newsletterIssues.createdAt,
      updatedAt: newsletterIssues.updatedAt,
      sentAt: newsletterIssues.sentAt,
    })
    .from(newsletterIssues)
    .orderBy(desc(newsletterIssues.createdAt))
    .limit(100);
  return rows as NewsletterIssueSummary[];
}

export async function getNewsletterIssue(id: string): Promise<NewsletterIssueDetail | null> {
  const [row] = await getDb().select().from(newsletterIssues).where(eq(newsletterIssues.id, id)).limit(1);
  if (!row) return null;
  return {
    id: row.id,
    subject: row.subject,
    preview: row.preview,
    body: row.body,
    status: row.status as NewsletterIssueStatus,
    recipientCount: row.recipientCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    sentAt: row.sentAt,
  };
}

export async function createNewsletterIssue(params: { actorId: string }): Promise<string> {
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(newsletterIssues)
      .values({ body: emptyRichTextDoc(), createdBy: params.actorId })
      .returning({ id: newsletterIssues.id });
    await recordAuditEvent(tx, {
      actor: { type: "STAFF", id: params.actorId },
      action: "newsletter_issue.created",
      entityType: "newsletter_issue",
      entityId: row.id,
    });
    return row.id;
  });
}

/** Saves a draft's subject, preview line and body. Only a draft can change. */
export async function saveNewsletterIssue(params: { id: string; input: NewsletterIssueInput }): Promise<void> {
  const rows = await getDb()
    .update(newsletterIssues)
    .set({ ...params.input, updatedAt: new Date() })
    .where(and(eq(newsletterIssues.id, params.id), eq(newsletterIssues.status, "DRAFT")))
    .returning({ id: newsletterIssues.id });
  if (rows.length === 0) await assertDraft(params.id);
}

async function assertDraft(id: string): Promise<void> {
  const [row] = await getDb()
    .select({ status: newsletterIssues.status })
    .from(newsletterIssues)
    .where(eq(newsletterIssues.id, id))
    .limit(1);
  if (!row) throw new NewsletterIssueError("notFound");
  if (row.status !== "DRAFT") throw new NewsletterIssueError("notDraft");
}

export async function deleteNewsletterIssue(params: { id: string; actorId: string }): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .delete(newsletterIssues)
      .where(and(eq(newsletterIssues.id, params.id), eq(newsletterIssues.status, "DRAFT")))
      .returning({ id: newsletterIssues.id });
    if (!row) {
      await assertDraft(params.id);
      throw new NewsletterIssueError("notFound");
    }
    await recordAuditEvent(tx, {
      actor: { type: "STAFF", id: params.actorId },
      action: "newsletter_issue.deleted",
      entityType: "newsletter_issue",
      entityId: row.id,
    });
  });
}

function renderFor(params: {
  issue: { subject: string; preview: string; body: RichTextDoc };
  firstName: string | null;
  locale: string;
  unsubscribe: string;
  base: string;
}) {
  const doc = personalizeDoc(params.issue.body, params.firstName);
  return {
    subject: params.issue.subject,
    text: newsletterIssueText({ doc, locale: params.locale, unsubscribeUrl: params.unsubscribe, baseUrl: params.base }),
    html: newsletterIssueHtml({
      subject: params.issue.subject,
      preview: params.issue.preview,
      doc,
      locale: params.locale,
      unsubscribeUrl: params.unsubscribe,
      baseUrl: params.base,
    }),
  };
}

/**
 * The saved draft, to one staff member's own address, as a subscriber would
 * get it (`{nombre}` filled with the staff member's first name; the
 * unsubscribe link goes to the page without a token, which does nothing).
 */
export async function sendNewsletterTest(params: {
  id: string;
  to: string;
  firstName: string | null;
  actorId: string;
}): Promise<void> {
  if (!isMailConfigured()) throw new NewsletterIssueError("mailNotConfigured");
  const base = appUrl();
  const issue = await getNewsletterIssue(params.id);
  if (!issue) throw new NewsletterIssueError("notFound");
  if (issueProblems(issue).length > 0) throw new NewsletterIssueError("incomplete");
  const mail = renderFor({ issue, firstName: params.firstName, locale: "es", unsubscribe: `${base}/newsletter/baja`, base });
  const sent = await sendMail({
    to: [params.to],
    subject: `[Prueba] ${mail.subject}`,
    text: mail.text,
    html: mail.html,
    attachments: [logoAttachment()],
  });
  if (!sent.ok) {
    logger.warn({ event: "newsletter.test_failed", reason: sent.reason }, "newsletter: test email not sent");
    throw new NewsletterIssueError("mailFailed");
  }
  await getDb().transaction(async (tx) => {
    await recordAuditEvent(tx, {
      actor: { type: "STAFF", id: params.actorId },
      action: "newsletter_issue.test_sent",
      entityType: "newsletter_issue",
      entityId: params.id,
    });
  });
}

/**
 * Starts sending: freezes the draft, snapshots everyone confirmed right now
 * as its recipients, audited with the count. The emails go out through
 * `continueNewsletterSend`.
 */
export async function startNewsletterSend(params: { id: string; actorId: string }): Promise<number> {
  if (!isMailConfigured()) throw new NewsletterIssueError("mailNotConfigured");
  appUrl();
  return getDb().transaction(async (tx) => {
    const [issue] = await tx
      .select()
      .from(newsletterIssues)
      .where(eq(newsletterIssues.id, params.id))
      .for("update")
      .limit(1);
    if (!issue) throw new NewsletterIssueError("notFound");
    if (issue.status !== "DRAFT") throw new NewsletterIssueError("notDraft");
    if (issueProblems(issue).length > 0) throw new NewsletterIssueError("incomplete");

    const recipients = await tx
      .select({ id: newsletterSubscribers.id })
      .from(newsletterSubscribers)
      .where(eq(newsletterSubscribers.status, "CONFIRMED"));
    if (recipients.length === 0) throw new NewsletterIssueError("noRecipients");

    for (let i = 0; i < recipients.length; i += 500) {
      await tx
        .insert(newsletterDeliveries)
        .values(recipients.slice(i, i + 500).map((r) => ({ issueId: issue.id, subscriberId: r.id })))
        .onConflictDoNothing();
    }
    const now = new Date();
    await tx
      .update(newsletterIssues)
      .set({ status: "SENDING", sentBy: params.actorId, recipientCount: recipients.length, sendStartedAt: now, updatedAt: now })
      .where(eq(newsletterIssues.id, issue.id));
    await recordAuditEvent(tx, {
      actor: { type: "STAFF", id: params.actorId },
      action: "newsletter_issue.send_started",
      entityType: "newsletter_issue",
      entityId: issue.id,
      before: { status: "DRAFT" },
      after: { status: "SENDING" },
      metadata: { recipients: recipients.length },
    });
    return recipients.length;
  });
}

export async function newsletterSendProgress(id: string): Promise<NewsletterSendProgress> {
  const db = getDb();
  const [issue] = await db
    .select({ status: newsletterIssues.status })
    .from(newsletterIssues)
    .where(eq(newsletterIssues.id, id))
    .limit(1);
  if (!issue) throw new NewsletterIssueError("notFound");
  const rows = await db
    .select({ status: newsletterDeliveries.status, n: count() })
    .from(newsletterDeliveries)
    .where(eq(newsletterDeliveries.issueId, id))
    .groupBy(newsletterDeliveries.status);
  const by = Object.fromEntries(rows.map((r) => [r.status, r.n])) as Partial<Record<NewsletterDeliveryStatus, number>>;
  const sent = by.SENT ?? 0;
  const failed = by.FAILED ?? 0;
  const skipped = by.SKIPPED ?? 0;
  const remaining = (by.PENDING ?? 0) + (by.SENDING ?? 0);
  return { status: issue.status as NewsletterIssueStatus, total: sent + failed + skipped + remaining, sent, failed, skipped, remaining };
}

/** Claims the next few recipients: pending ones, or claims left behind by a request that died. */
async function claimBatch(issueId: string) {
  const stale = new Date(Date.now() - NEWSLETTER_CLAIM_STALE_MS);
  return getDb().transaction(async (tx) => {
    const picked = await tx
      .select({ id: newsletterDeliveries.id })
      .from(newsletterDeliveries)
      .where(
        and(
          eq(newsletterDeliveries.issueId, issueId),
          or(
            eq(newsletterDeliveries.status, "PENDING"),
            and(eq(newsletterDeliveries.status, "SENDING"), lt(newsletterDeliveries.claimedAt, stale)),
          ),
        ),
      )
      .orderBy(newsletterDeliveries.id)
      .limit(NEWSLETTER_SEND_BATCH)
      .for("update", { skipLocked: true });
    if (picked.length === 0) return [];
    const ids = picked.map((p) => p.id);
    await tx
      .update(newsletterDeliveries)
      .set({ status: "SENDING", claimedAt: new Date() })
      .where(inArray(newsletterDeliveries.id, ids));
    return tx
      .select({
        id: newsletterDeliveries.id,
        subscriberId: newsletterDeliveries.subscriberId,
        firstName: newsletterSubscribers.firstName,
        email: newsletterSubscribers.email,
        locale: newsletterSubscribers.locale,
        status: newsletterSubscribers.status,
        token: newsletterSubscribers.token,
      })
      .from(newsletterDeliveries)
      .leftJoin(newsletterSubscribers, eq(newsletterSubscribers.id, newsletterDeliveries.subscriberId))
      .where(inArray(newsletterDeliveries.id, ids));
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends to the next recipients for up to `budgetMs`, then answers with the
 * progress. Marks the issue SENT, audited, once no one is left.
 */
export async function continueNewsletterSend(params: { id: string; budgetMs?: number }): Promise<NewsletterSendProgress> {
  const budget = params.budgetMs ?? NEWSLETTER_SEND_BUDGET_MS;
  const deadline = Date.now() + budget;
  const base = appUrl();
  const db = getDb();
  const issue = await getNewsletterIssue(params.id);
  if (!issue) throw new NewsletterIssueError("notFound");
  if (issue.status === "DRAFT") throw new NewsletterIssueError("notDraft");

  let last = 0;
  while (issue.status === "SENDING" && Date.now() < deadline) {
    const batch = await claimBatch(issue.id);
    if (batch.length === 0) break;
    for (const d of batch) {
      if (!d.email || !d.token || d.status !== "CONFIRMED") {
        // The person left (or was removed) before their turn.
        await db
          .update(newsletterDeliveries)
          .set({ status: "SKIPPED" })
          .where(eq(newsletterDeliveries.id, d.id));
        continue;
      }
      const wait = last + NEWSLETTER_SEND_INTERVAL_MS - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      const unsubscribe = unsubscribeUrl(base, d.token);
      const mail = renderFor({ issue, firstName: d.firstName, locale: d.locale ?? "es", unsubscribe, base });
      const result = await sendMail({
        to: [d.email],
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        attachments: [logoAttachment()],
        idempotencyKey: `newsletter-${d.id}`,
        headers: { "List-Unsubscribe": `<${unsubscribe}>` },
      });
      await db
        .update(newsletterDeliveries)
        .set(result.ok ? { status: "SENT", sentAt: new Date(), failure: null } : { status: "FAILED", failure: result.reason })
        .where(eq(newsletterDeliveries.id, d.id));
      if (!result.ok) {
        logger.warn({ event: "newsletter.delivery_failed", reason: result.reason }, "newsletter: one email not sent");
      }
    }
  }

  const progress = await newsletterSendProgress(issue.id);
  if (progress.status === "SENDING" && progress.remaining === 0) {
    await db.transaction(async (tx) => {
      const done = await tx
        .update(newsletterIssues)
        .set({ status: "SENT", sentAt: new Date(), updatedAt: new Date() })
        .where(and(eq(newsletterIssues.id, issue.id), eq(newsletterIssues.status, "SENDING")))
        .returning({ id: newsletterIssues.id });
      // Two pages finishing together: only one writes the audit row.
      if (done.length === 0) return;
      await recordAuditEvent(tx, {
        actor: { type: "SYSTEM" },
        action: "newsletter_issue.sent",
        entityType: "newsletter_issue",
        entityId: issue.id,
        before: { status: "SENDING" },
        after: { status: "SENT" },
        metadata: { sent: progress.sent, failed: progress.failed, skipped: progress.skipped },
      });
    });
    return { ...progress, status: "SENT" };
  }
  return progress;
}
