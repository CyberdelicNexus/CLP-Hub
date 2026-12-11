"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { assertPermission, AuthorizationError } from "@/auth/authorize";
import { getStudyContext } from "@/auth/study-context";
import { TEAM_BASE_PATH } from "@/domain/navigation";
import { newsletterIssueInputSchema, type NewsletterIssueInput } from "@/domain/newsletter-issue";
import { logger } from "@/lib/logger";
import {
  NewsletterIssueError,
  continueNewsletterSend,
  createNewsletterIssue,
  deleteNewsletterIssue,
  saveNewsletterIssue,
  sendNewsletterTest,
  startNewsletterSend,
  type NewsletterIssueErrorCode,
  type NewsletterSendProgress,
} from "@/services/newsletter-issues";

/** Writing and sending newsletter issues (D-174). Every action needs `newsletter.manage`. */

export type IssueActionError = NewsletterIssueErrorCode | "forbidden" | "invalid" | "failed";
export type IssueActionResult<T = undefined> = { ok: true; value: T } | { ok: false; error: IssueActionError };

const BASE = `${TEAM_BASE_PATH}/boletin`;
const idSchema = z.string().uuid();

function fail(err: unknown, event: string): { ok: false; error: IssueActionError } {
  if (err instanceof AuthorizationError) {
    logger.warn({ event: `${event}.forbidden` }, "action refused");
    return { ok: false, error: "forbidden" };
  }
  if (err instanceof NewsletterIssueError) return { ok: false, error: err.code };
  logger.error({ event: `${event}.failed`, err: err instanceof Error ? err.message : String(err) }, "action failed");
  return { ok: false, error: "failed" };
}

async function authorized() {
  const ctx = await getStudyContext();
  if (!ctx) throw new AuthorizationError("newsletter.manage", "none");
  assertPermission(ctx, "newsletter.manage");
  return ctx;
}

function parse(id: string, input?: NewsletterIssueInput) {
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return null;
  if (input === undefined) return { id: parsedId.data, input: undefined };
  const parsed = newsletterIssueInputSchema.safeParse(input);
  if (!parsed.success) return null;
  return { id: parsedId.data, input: parsed.data };
}

export async function createIssueAction(): Promise<IssueActionResult> {
  let id: string;
  try {
    const ctx = await authorized();
    id = await createNewsletterIssue({ actorId: ctx.session.userId });
  } catch (err) {
    return fail(err, "newsletter_issue.create");
  }
  revalidatePath(BASE);
  redirect(`${BASE}/envios/${id}`);
}

export async function saveIssueAction(id: string, input: NewsletterIssueInput): Promise<IssueActionResult> {
  const p = parse(id, input);
  if (!p?.input) return { ok: false, error: "invalid" };
  try {
    await authorized();
    await saveNewsletterIssue({ id: p.id, input: p.input });
  } catch (err) {
    return fail(err, "newsletter_issue.save");
  }
  revalidatePath(BASE);
  return { ok: true, value: undefined };
}

/** Saves what is on screen, then mails it to the staff member's own address. */
export async function sendTestAction(id: string, input: NewsletterIssueInput): Promise<IssueActionResult<string>> {
  const p = parse(id, input);
  if (!p?.input) return { ok: false, error: "invalid" };
  try {
    const ctx = await authorized();
    await saveNewsletterIssue({ id: p.id, input: p.input });
    const firstName = ctx.session.displayName.trim().split(/\s+/)[0] || null;
    await sendNewsletterTest({ id: p.id, to: ctx.session.email, firstName, actorId: ctx.session.userId });
    return { ok: true, value: ctx.session.email };
  } catch (err) {
    return fail(err, "newsletter_issue.test");
  }
}

/** Saves what is on screen and starts sending it to everyone confirmed. */
export async function startSendAction(id: string, input: NewsletterIssueInput): Promise<IssueActionResult<number>> {
  const p = parse(id, input);
  if (!p?.input) return { ok: false, error: "invalid" };
  try {
    const ctx = await authorized();
    await saveNewsletterIssue({ id: p.id, input: p.input });
    const count = await startNewsletterSend({ id: p.id, actorId: ctx.session.userId });
    revalidatePath(BASE);
    return { ok: true, value: count };
  } catch (err) {
    return fail(err, "newsletter_issue.start");
  }
}

/** One round of sending; the page calls it again until nothing is left. */
export async function continueSendAction(id: string): Promise<IssueActionResult<NewsletterSendProgress>> {
  const p = parse(id);
  if (!p) return { ok: false, error: "invalid" };
  try {
    await authorized();
    const progress = await continueNewsletterSend({ id: p.id });
    if (progress.status === "SENT") revalidatePath(BASE);
    return { ok: true, value: progress };
  } catch (err) {
    return fail(err, "newsletter_issue.continue");
  }
}

export async function deleteIssueAction(id: string): Promise<IssueActionResult> {
  const p = parse(id);
  if (!p) return { ok: false, error: "invalid" };
  try {
    const ctx = await authorized();
    await deleteNewsletterIssue({ id: p.id, actorId: ctx.session.userId });
  } catch (err) {
    return fail(err, "newsletter_issue.delete");
  }
  revalidatePath(BASE);
  redirect(BASE);
}
