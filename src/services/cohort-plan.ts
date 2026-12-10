import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { recordAuditEvent } from "@/audit/record";
import { getDb } from "@/db/client";
import {
  cohortPlannedMessages,
  cohortPlanResponses,
  cohorts,
  communicationTemplates,
  participantCohortAssignments,
  participantContacts,
  participants,
  users,
  type CohortPlannedMessage,
} from "@/db/schema";
import { isPlanResponseStatus, MAX_REMINDERS, type PlanResponseStatus } from "@/domain/control-followup";
import { automaticTemplateProblem } from "@/domain/automation";
import type { CommunicationAudience, CommunicationChannel } from "@/domain/communication";
import { raiseAlert } from "./automation";
import { deliverAutomaticEmail, isMailConfigured } from "./email-delivery";
import { recordSend } from "./communications";
import { NotFoundError } from "./sessions";

/**
 * A cohort's message plan (2026-10-28, D-136) — the control group's
 * template. That cohort has no sessions, so its messages are dated on the
 * cohort itself while it is being set up.
 *
 * Two kinds of entry, decided by the template and never by the cohort's arm:
 *
 * - AUTOMATIC: an EMAIL template D-116 allows to send unattended
 *   (`automaticTemplateProblem` is null). The processor sends it at `sendAt`,
 *   one email per current member, through `deliverAutomaticEmail` — the same
 *   single path to an inbox, the same SYSTEM-actor audit rows, the same
 *   "never retried; a failure raises EMAIL_NOT_SENT" rule.
 * - MANUAL: anything else (a WhatsApp reminder, an email that still has a
 *   `{{enlace}}` to fill in). A dated reminder with the text to copy; nothing
 *   sends it, and the processor never touches it.
 */

export interface PlanEntry {
  id: string;
  sendAt: Date;
  status: CohortPlannedMessage["status"];
  processedAt: Date | null;
  template: {
    id: string;
    nameEs: string;
    bodyEs: string;
    channel: CommunicationChannel;
    audience: CommunicationAudience;
  };
  /** Null when it will send on its own; otherwise why it is copy-only. */
  manualReason: ReturnType<typeof automaticTemplateProblem>;
  /** D-158: the team follows up who answered it. */
  expectsResponse: boolean;
  reminderTemplateId: string | null;
}

export class PlanLockedError extends Error {
  constructor() {
    super("planned message already processed");
    this.name = "PlanLockedError";
  }
}

export async function listCohortPlan(studyId: string, cohortId: string): Promise<PlanEntry[]> {
  const rows = await getDb()
    .select({ plan: cohortPlannedMessages, template: communicationTemplates })
    .from(cohortPlannedMessages)
    .innerJoin(communicationTemplates, eq(communicationTemplates.id, cohortPlannedMessages.templateId))
    .where(and(eq(cohortPlannedMessages.studyId, studyId), eq(cohortPlannedMessages.cohortId, cohortId)))
    .orderBy(asc(cohortPlannedMessages.sendAt));

  return rows.map(({ plan, template }) => ({
    id: plan.id,
    sendAt: plan.sendAt,
    status: plan.status,
    processedAt: plan.processedAt,
    template: {
      id: template.id,
      nameEs: template.nameEs,
      bodyEs: template.bodyEs,
      channel: template.channel,
      audience: template.audience,
    },
    manualReason: automaticTemplateProblem(template),
    expectsResponse: plan.expectsResponse,
    reminderTemplateId: plan.reminderTemplateId,
  }));
}

/**
 * Add a template to the plan, move its date, or (`sendAt: null`) take it off.
 * Only while it is still PLANNED: once the processor has sent it, the record
 * of what went out stays as it is.
 */
export async function setPlannedMessage(params: {
  studyId: string;
  cohortId: string;
  templateId: string;
  actorId: string;
  sendAt: Date | null;
}): Promise<void> {
  const { studyId, cohortId, templateId, actorId, sendAt } = params;

  await getDb().transaction(async (tx) => {
    const [cohort] = await tx
      .select({ code: cohorts.code })
      .from(cohorts)
      .where(and(eq(cohorts.id, cohortId), eq(cohorts.studyId, studyId)))
      .limit(1);
    if (!cohort) throw new NotFoundError("cohort", cohortId);

    const [template] = await tx
      .select({ key: communicationTemplates.key })
      .from(communicationTemplates)
      .where(and(eq(communicationTemplates.id, templateId), eq(communicationTemplates.studyId, studyId)))
      .limit(1);
    if (!template) throw new NotFoundError("communication template", templateId);

    const [current] = await tx
      .select()
      .from(cohortPlannedMessages)
      .where(and(eq(cohortPlannedMessages.cohortId, cohortId), eq(cohortPlannedMessages.templateId, templateId)))
      .limit(1);
    if (current && current.status !== "PLANNED") throw new PlanLockedError();

    const audit = { cohortCode: cohort.code, templateKey: template.key };

    if (!sendAt) {
      if (!current) return;
      await tx.delete(cohortPlannedMessages).where(eq(cohortPlannedMessages.id, current.id));
      await recordAuditEvent(tx, {
        studyId,
        actor: { type: "STAFF", id: actorId },
        action: "cohort_plan.removed",
        entityType: "cohort_planned_message",
        entityId: current.id,
        before: { sendAt: current.sendAt.toISOString() },
        after: audit,
      });
      return;
    }

    if (current) {
      if (current.sendAt.getTime() === sendAt.getTime()) return;
      await tx
        .update(cohortPlannedMessages)
        .set({ sendAt, updatedAt: new Date() })
        .where(eq(cohortPlannedMessages.id, current.id));
      await recordAuditEvent(tx, {
        studyId,
        actor: { type: "STAFF", id: actorId },
        action: "cohort_plan.rescheduled",
        entityType: "cohort_planned_message",
        entityId: current.id,
        before: { sendAt: current.sendAt.toISOString() },
        after: { sendAt: sendAt.toISOString(), ...audit },
      });
      return;
    }

    const [created] = await tx
      .insert(cohortPlannedMessages)
      .values({ studyId, cohortId, templateId, sendAt, createdBy: actorId })
      .returning({ id: cohortPlannedMessages.id });
    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "cohort_plan.added",
      entityType: "cohort_planned_message",
      entityId: created.id,
      after: { sendAt: sendAt.toISOString(), ...audit },
    });
  });
}

/**
 * Send every AUTOMATIC plan entry that has come due. Called by the scheduled
 * processor, once per active study. MANUAL entries are left alone.
 *
 * With no sender configured nothing is claimed, so the entry goes out
 * (visibly late) once mail works — the processor's existing rule.
 */
export async function processDuePlannedMessages(params: {
  studyId: string;
  now: Date;
  limit: number;
}): Promise<{ sent: number; failed: number }> {
  const { studyId, now, limit } = params;
  if (!isMailConfigured()) return { sent: 0, failed: 0 };

  const db = getDb();
  const due = await db
    .select({ plan: cohortPlannedMessages, template: communicationTemplates })
    .from(cohortPlannedMessages)
    .innerJoin(communicationTemplates, eq(communicationTemplates.id, cohortPlannedMessages.templateId))
    // D-158: nothing goes out until someone activated this cohort's emails.
    .innerJoin(cohorts, and(eq(cohorts.id, cohortPlannedMessages.cohortId), isNotNull(cohorts.planActivatedAt)))
    .where(
      and(
        eq(cohortPlannedMessages.studyId, studyId),
        eq(cohortPlannedMessages.status, "PLANNED"),
        isNull(cohortPlannedMessages.processedAt),
        lte(cohortPlannedMessages.sendAt, now),
      ),
    )
    .orderBy(asc(cohortPlannedMessages.sendAt))
    .limit(limit);

  let sent = 0;
  let failed = 0;

  for (const { plan, template } of due) {
    // Re-checked as the template is NOW: edited to WhatsApp, or given a
    // `{{enlace}}`, since it was planned → it is simply a reminder again.
    if (automaticTemplateProblem(template) || !template.active) continue;

    // Claim it first, so an overlapping run cannot send it twice.
    const [claimed] = await db
      .update(cohortPlannedMessages)
      .set({ processedAt: now, updatedAt: now })
      .where(and(eq(cohortPlannedMessages.id, plan.id), isNull(cohortPlannedMessages.processedAt)))
      .returning({ id: cohortPlannedMessages.id });
    if (!claimed) continue;

    const members = await db
      .select({ participantId: participantCohortAssignments.participantId })
      .from(participantCohortAssignments)
      .where(
        and(eq(participantCohortAssignments.cohortId, plan.cohortId), isNull(participantCohortAssignments.removedAt)),
      );

    const result = await deliverAutomaticEmail({
      studyId,
      actionId: plan.id,
      ruleKey: "cohort-plan",
      template,
      participantIds: members.map((m) => m.participantId),
    });

    const failures = result.kind === "attempted" ? result.failures : [];
    const delivered = result.kind === "attempted" ? result.communicationIds.length : 0;
    const status = failures.length === 0 && result.kind === "attempted"
      ? "SENT"
      : delivered > 0
        ? "PARTIAL"
        : "FAILED";

    await db
      .update(cohortPlannedMessages)
      .set({ status, updatedAt: new Date() })
      .where(eq(cohortPlannedMessages.id, plan.id));

    sent += delivered;
    failed += failures.length;

    if (status !== "SENT") {
      await raiseAlert({
        studyId,
        kind: "EMAIL_NOT_SENT",
        subject: { kind: "COHORT", id: plan.cohortId },
        // Codes and a reason vocabulary only, never an address.
        detail: `cohort-plan ${template.key}: ${
          failures.length > 0
            ? failures.map((f) => `${f.participantCode} (${f.reason})`).join(", ")
            : result.kind
        }`,
        refreshDetail: true,
        now,
      });
    }
  }

  return { sent, failed };
}

// ---------------------------------------------------------------------------
// D-158: activation, follow-up and reminders (the control group)
// ---------------------------------------------------------------------------

/**
 * "Activar correos automáticos": until someone presses it, the processor
 * sends none of this cohort's planned emails, whatever their dates. Turning it
 * off stops the ones not yet sent; what went out stays recorded.
 */
export async function setCohortPlanActive(params: {
  studyId: string;
  cohortId: string;
  actorId: string;
  active: boolean;
}): Promise<void> {
  const { studyId, cohortId, actorId, active } = params;
  await getDb().transaction(async (tx) => {
    const [cohort] = await tx
      .select({ code: cohorts.code, activatedAt: cohorts.planActivatedAt })
      .from(cohorts)
      .where(and(eq(cohorts.id, cohortId), eq(cohorts.studyId, studyId)))
      .limit(1);
    if (!cohort) throw new NotFoundError("cohort", cohortId);
    if (Boolean(cohort.activatedAt) === active) return;

    const now = new Date();
    await tx
      .update(cohorts)
      .set({ planActivatedAt: active ? now : null, planActivatedBy: active ? actorId : null, updatedAt: now })
      .where(eq(cohorts.id, cohortId));
    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: active ? "cohort_plan.activated" : "cohort_plan.deactivated",
      entityType: "cohort",
      entityId: cohortId,
      before: { planActivatedAt: cohort.activatedAt?.toISOString() ?? null },
      after: { planActivatedAt: active ? now.toISOString() : null, cohortCode: cohort.code },
    });
  });
}

/** When the cohort's automatic emails were switched on, and by whom (D-158). */
export async function getCohortPlanActivation(
  studyId: string,
  cohortId: string,
): Promise<{ at: Date | null; by: string | null } | null> {
  const [row] = await getDb()
    .select({ at: cohorts.planActivatedAt, by: users.displayName })
    .from(cohorts)
    .leftJoin(users, eq(users.id, cohorts.planActivatedBy))
    .where(and(eq(cohorts.id, cohortId), eq(cohorts.studyId, studyId)))
    .limit(1);
  return row ?? null;
}

/** Whether a planned message is followed up, and its WhatsApp reminder template. */
export async function setPlanFollowUp(params: {
  studyId: string;
  planId: string;
  actorId: string;
  expectsResponse: boolean;
  reminderTemplateId: string | null;
}): Promise<void> {
  const { studyId, planId, actorId, expectsResponse, reminderTemplateId } = params;
  await getDb().transaction(async (tx) => {
    const [plan] = await tx
      .select()
      .from(cohortPlannedMessages)
      .where(and(eq(cohortPlannedMessages.id, planId), eq(cohortPlannedMessages.studyId, studyId)))
      .limit(1);
    if (!plan) throw new NotFoundError("cohort planned message", planId);

    if (reminderTemplateId) {
      const [tpl] = await tx
        .select({ channel: communicationTemplates.channel, audience: communicationTemplates.audience })
        .from(communicationTemplates)
        .where(and(eq(communicationTemplates.id, reminderTemplateId), eq(communicationTemplates.studyId, studyId)))
        .limit(1);
      // A reminder is a personal WhatsApp: a group channel would name one
      // person to the whole cohort (D-041).
      if (!tpl || tpl.audience !== "PARTICIPANT") throw new NotFoundError("communication template", reminderTemplateId);
    }
    if (plan.expectsResponse === expectsResponse && plan.reminderTemplateId === reminderTemplateId) return;

    await tx
      .update(cohortPlannedMessages)
      .set({ expectsResponse, reminderTemplateId, updatedAt: new Date() })
      .where(eq(cohortPlannedMessages.id, planId));
    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "cohort_plan.follow_up_changed",
      entityType: "cohort_planned_message",
      entityId: planId,
      before: { expectsResponse: plan.expectsResponse, reminderTemplateId: plan.reminderTemplateId },
      after: { expectsResponse, reminderTemplateId },
    });
  });
}

export interface FollowUpMember {
  participantId: string;
  code: string;
  /** Only with participants.contact.read. */
  fullName: string | null;
}

export interface FollowUpView {
  members: FollowUpMember[];
  /** Keyed `${planId}:${participantId}`. Absent means PENDING, no reminders. */
  cells: Record<string, { status: PlanResponseStatus; remindersSent: number; lastReminderAt: Date | null }>;
}

/** The cohort's current members and the recorded follow-up for its plan. */
export async function listFollowUp(
  studyId: string,
  cohortId: string,
  options: { includeContact: boolean },
): Promise<FollowUpView> {
  const db = getDb();
  const memberRows = await db
    .select({
      participantId: participants.id,
      code: participants.code,
      fullName: participantContacts.fullName,
    })
    .from(participantCohortAssignments)
    .innerJoin(participants, eq(participants.id, participantCohortAssignments.participantId))
    .leftJoin(participantContacts, eq(participantContacts.participantId, participants.id))
    .where(
      and(
        eq(participantCohortAssignments.studyId, studyId),
        eq(participantCohortAssignments.cohortId, cohortId),
        isNull(participantCohortAssignments.removedAt),
      ),
    )
    .orderBy(asc(participants.code));

  const planIds = (
    await db
      .select({ id: cohortPlannedMessages.id })
      .from(cohortPlannedMessages)
      .where(and(eq(cohortPlannedMessages.studyId, studyId), eq(cohortPlannedMessages.cohortId, cohortId)))
  ).map((r) => r.id);

  const cells: FollowUpView["cells"] = {};
  if (planIds.length) {
    const rows = await db
      .select()
      .from(cohortPlanResponses)
      .where(and(eq(cohortPlanResponses.studyId, studyId), inArray(cohortPlanResponses.plannedMessageId, planIds)));
    for (const r of rows) {
      cells[`${r.plannedMessageId}:${r.participantId}`] = {
        status: r.status,
        remindersSent: r.remindersSent,
        lastReminderAt: r.lastReminderAt,
      };
    }
  }

  return {
    members: memberRows.map((m) => ({
      participantId: m.participantId,
      code: m.code,
      fullName: options.includeContact ? m.fullName : null,
    })),
    cells,
  };
}

async function loadFollowUpTarget(studyId: string, planId: string, participantId: string) {
  const db = getDb();
  const [plan] = await db
    .select({
      id: cohortPlannedMessages.id,
      cohortId: cohortPlannedMessages.cohortId,
      reminderTemplateId: cohortPlannedMessages.reminderTemplateId,
      expectsResponse: cohortPlannedMessages.expectsResponse,
    })
    .from(cohortPlannedMessages)
    .where(and(eq(cohortPlannedMessages.id, planId), eq(cohortPlannedMessages.studyId, studyId)))
    .limit(1);
  if (!plan) throw new NotFoundError("cohort planned message", planId);
  const [member] = await db
    .select({ code: participants.code })
    .from(participantCohortAssignments)
    .innerJoin(participants, eq(participants.id, participantCohortAssignments.participantId))
    .where(
      and(
        eq(participantCohortAssignments.cohortId, plan.cohortId),
        eq(participantCohortAssignments.participantId, participantId),
        isNull(participantCohortAssignments.removedAt),
      ),
    )
    .limit(1);
  if (!member) throw new NotFoundError("cohort member", participantId);
  return { plan, code: member.code };
}

/** Responded / not responded, as a person saw it in Qualtrics. */
export async function setPlanResponse(params: {
  studyId: string;
  planId: string;
  participantId: string;
  actorId: string;
  status: PlanResponseStatus;
}): Promise<void> {
  const { studyId, planId, participantId, actorId, status } = params;
  if (!isPlanResponseStatus(status)) throw new NotFoundError("status", String(status));
  const { code } = await loadFollowUpTarget(studyId, planId, participantId);

  await getDb().transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(cohortPlanResponses)
      .where(and(eq(cohortPlanResponses.plannedMessageId, planId), eq(cohortPlanResponses.participantId, participantId)))
      .limit(1);
    const before = current?.status ?? "PENDING";
    if (before === status) return;

    const now = new Date();
    if (current) {
      await tx
        .update(cohortPlanResponses)
        .set({ status, updatedBy: actorId, updatedAt: now })
        .where(eq(cohortPlanResponses.id, current.id));
    } else {
      await tx
        .insert(cohortPlanResponses)
        .values({ studyId, plannedMessageId: planId, participantId, status, updatedBy: actorId });
    }
    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "cohort_plan.response_recorded",
      entityType: "cohort_planned_message",
      entityId: planId,
      before: { status: before },
      after: { status, participantCode: code },
    });
  });
}

/**
 * A WhatsApp reminder was copied and sent by a person: recorded in the
 * communications log (the same `recordSend` every copy-and-send uses) and
 * counted on the follow-up. Nothing is sent by the Hub (D-004).
 */
export async function recordPlanReminder(params: {
  studyId: string;
  planId: string;
  participantId: string;
  actorId: string;
}): Promise<void> {
  const { studyId, planId, participantId, actorId } = params;
  const { plan, code } = await loadFollowUpTarget(studyId, planId, participantId);
  if (!plan.reminderTemplateId) throw new NotFoundError("reminder template", planId);

  await recordSend({
    studyId,
    target: { kind: "PARTICIPANT", participantId },
    templateId: plan.reminderTemplateId,
    actorId,
  });

  await getDb().transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(cohortPlanResponses)
      .where(and(eq(cohortPlanResponses.plannedMessageId, planId), eq(cohortPlanResponses.participantId, participantId)))
      .limit(1);
    const count = Math.min((current?.remindersSent ?? 0) + 1, MAX_REMINDERS);
    const now = new Date();
    if (current) {
      await tx
        .update(cohortPlanResponses)
        .set({ remindersSent: count, lastReminderAt: now, updatedBy: actorId, updatedAt: now })
        .where(eq(cohortPlanResponses.id, current.id));
    } else {
      await tx.insert(cohortPlanResponses).values({
        studyId,
        plannedMessageId: planId,
        participantId,
        remindersSent: count,
        lastReminderAt: now,
        updatedBy: actorId,
      });
    }
    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "cohort_plan.reminder_recorded",
      entityType: "cohort_planned_message",
      entityId: planId,
      after: { remindersSent: count, participantCode: code },
    });
  });
}
