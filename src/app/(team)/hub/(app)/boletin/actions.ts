"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertPermission, AuthorizationError } from "@/auth/authorize";
import { getStudyContext } from "@/auth/study-context";
import { TEAM_BASE_PATH } from "@/domain/navigation";
import { logger } from "@/lib/logger";
import { exportNewsletter, NewsletterNotFoundError, removeNewsletterSubscriber } from "@/services/newsletter";

/** The newsletter list's two staff actions (D-167). Both need `newsletter.manage`. */

export type NewsletterActionResult =
  | { ok: true; csv?: string; filename?: string }
  | { ok: false; error: "forbidden" | "notFound" | "failed" };

function fail(err: unknown, event: string): NewsletterActionResult {
  if (err instanceof AuthorizationError) {
    logger.warn({ event: `${event}.forbidden` }, "action refused");
    return { ok: false, error: "forbidden" };
  }
  if (err instanceof NewsletterNotFoundError) return { ok: false, error: "notFound" };
  logger.error({ event: `${event}.failed`, err: err instanceof Error ? err.message : String(err) }, "action failed");
  return { ok: false, error: "failed" };
}

export async function removeSubscriberAction(id: string): Promise<NewsletterActionResult> {
  const ctx = await getStudyContext();
  if (!ctx) return { ok: false, error: "forbidden" };
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "notFound" };
  try {
    assertPermission(ctx, "newsletter.manage");
    await removeNewsletterSubscriber({ id: parsed.data, actorId: ctx.session.userId });
  } catch (err) {
    return fail(err, "newsletter.remove");
  }
  revalidatePath(`${TEAM_BASE_PATH}/boletin`);
  return { ok: true };
}

export async function exportNewsletterAction(): Promise<NewsletterActionResult> {
  const ctx = await getStudyContext();
  if (!ctx) return { ok: false, error: "forbidden" };
  try {
    assertPermission(ctx, "newsletter.manage");
    const csv = await exportNewsletter({ actorId: ctx.session.userId });
    const day = new Date().toISOString().slice(0, 10);
    return { ok: true, csv, filename: `boletin-numadelic-${day}.csv` };
  } catch (err) {
    return fail(err, "newsletter.export");
  }
}
