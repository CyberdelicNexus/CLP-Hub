/**
 * The control group's follow-up (D-158, team request 2026-12).
 *
 * The control group only receives the questionnaires at three moments. Whether
 * each person answered is something the team sees in Qualtrics and records
 * here as a status, so the group's progress and the WhatsApp reminders have a
 * place to live. Nothing reads Qualtrics, nothing infers an answer, and the
 * questionnaire's content never enters this application (Category C).
 *
 * The follow-up protocol is a person's call: the Hub counts the reminders
 * sent and shows who is still pending; it never marks anyone as not
 * responding on its own.
 */

export const PLAN_RESPONSE_STATUSES = ["PENDING", "RESPONDED", "NO_RESPONSE"] as const;
export type PlanResponseStatus = (typeof PLAN_RESPONSE_STATUSES)[number];

export function isPlanResponseStatus(v: unknown): v is PlanResponseStatus {
  return typeof v === "string" && (PLAN_RESPONSE_STATUSES as readonly string[]).includes(v);
}

/** A ceiling on the reminder counter, mirrored by the SQL check. */
export const MAX_REMINDERS = 50;

export interface FollowUpCell {
  status: PlanResponseStatus;
  remindersSent: number;
}

/** Counts for one planned message across the cohort's members. */
export function summarizeFollowUp(cells: readonly FollowUpCell[]): Record<PlanResponseStatus, number> {
  const out: Record<PlanResponseStatus, number> = { PENDING: 0, RESPONDED: 0, NO_RESPONSE: 0 };
  for (const c of cells) out[c.status] += 1;
  return out;
}
