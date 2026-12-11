import "server-only";
import { getEnv } from "@/config/env";
import { logger } from "@/lib/logger";

/**
 * Outbound email through Resend (D-088). The only HTTP client in the
 * application that talks to a person's inbox, and deliberately tiny: one
 * function, no queue, no retries, no delivery tracking. Two callers: the
 * inquiry inbox (a person presses "send", or a visitor submits a question) and
 * `email-delivery.ts`, which sends the AUTOMATIC emails D-116 allows. It also
 * reads an email received at the study's address (D-118), for the inbox.
 *
 * It never logs an address or a body.
 */
export type MailResult =
  | { ok: true }
  /** not_allowed: blocked by MAIL_ALLOWED_RECIPIENTS (test environments), never sent to the provider. */
  | { ok: false; reason: "not_configured" | "not_allowed" | "rejected" | "network" };

export interface MailInput {
  to: readonly string[];
  subject: string;
  text: string;
  replyTo?: string;
  /**
   * Resend drops a second request with the same key for 24 hours, so a
   * processor run that overlaps or retries cannot send the same email twice.
   */
  idempotencyKey?: string;
  /** The branded HTML part (D-119). `text` is always sent too. */
  html?: string;
  /** Inline images referenced from `html` as `cid:<content_id>`, e.g. the logo. */
  attachments?: readonly { filename: string; content: string; content_id: string }[];
  /** Extra message headers, e.g. the newsletter's List-Unsubscribe (D-174). */
  headers?: Readonly<Record<string, string>>;
}

const RESEND_URL = "https://api.resend.com/emails";

/** An email received at the study's address, as Resend returns it (D-118). */
export interface ReceivedEmailResponse {
  id: string;
  from: string;
  to: string[] | null;
  subject: string | null;
  text: string | null;
  html: string | null;
  headers: Record<string, string | string[] | undefined> | null;
}

/**
 * Fetch a received email's content. The webhook carries only its id, by
 * Resend's design; the body is read here, held in memory, and never logged.
 */
export async function fetchReceivedEmail(
  id: string,
): Promise<{ ok: true; email: ReceivedEmailResponse } | { ok: false; reason: "not_configured" | "rejected" | "network" }> {
  const { RESEND_API_KEY } = getEnv();
  if (!RESEND_API_KEY) return { ok: false, reason: "not_configured" };
  try {
    const res = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${RESEND_API_KEY}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      logger.warn({ event: "mail.receive_rejected", status: res.status }, "provider refused a received email");
      return { ok: false, reason: "rejected" };
    }
    return { ok: true, email: (await res.json()) as ReceivedEmailResponse };
  } catch (err) {
    logger.warn({ event: "mail.receive_network", err: err instanceof Error ? err.name : "unknown" }, "fetch failed");
    return { ok: false, reason: "network" };
  }
}

/** The bare address in MAIL_FROM (`Name <a@b>` → `a@b`), to recognise our own mail. */
export function ownSenderAddress(): string | null {
  const { MAIL_FROM } = getEnv();
  if (!MAIL_FROM) return null;
  const m = MAIL_FROM.match(/<([^<>]+)>/);
  return (m ? m[1] : MAIL_FROM).trim().toLowerCase();
}

/** Whether a sender is configured at all. Checked before claiming work to send. */
export function isMailConfigured(): boolean {
  const { RESEND_API_KEY, MAIL_FROM } = getEnv();
  return Boolean(RESEND_API_KEY && MAIL_FROM);
}

export async function sendMail(input: MailInput): Promise<MailResult> {
  const { RESEND_API_KEY, MAIL_FROM, MAIL_ALLOWED_RECIPIENTS } = getEnv();
  if (!RESEND_API_KEY || !MAIL_FROM) return { ok: false, reason: "not_configured" };
  if (input.to.length === 0) return { ok: true };
  let to = input.to;
  if (MAIL_ALLOWED_RECIPIENTS) {
    const allowed = new Set(MAIL_ALLOWED_RECIPIENTS.split(",").map((a) => a.trim().toLowerCase()));
    to = input.to.filter((a) => allowed.has(a.trim().toLowerCase()));
    if (to.length === 0) {
      logger.info({ event: "mail.not_allowed" }, "no recipient on the allowlist; message not sent");
      return { ok: false, reason: "not_allowed" };
    }
  }
  const subject = input.subject;

  try {
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
        ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: MAIL_FROM,
        to,
        subject,
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
        ...(input.attachments?.length ? { attachments: input.attachments } : {}),
        ...(input.replyTo ? { reply_to: input.replyTo } : {}),
        ...(input.headers ? { headers: input.headers } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      logger.warn({ event: "mail.rejected", status: res.status }, "mail provider rejected a message");
      return { ok: false, reason: "rejected" };
    }
    return { ok: true };
  } catch (err) {
    logger.warn({ event: "mail.network", err: err instanceof Error ? err.name : "unknown" }, "mail send failed");
    return { ok: false, reason: "network" };
  }
}
