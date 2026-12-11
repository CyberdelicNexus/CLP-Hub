import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { recordAuditEvent } from "@/audit/record";
import { getDb } from "@/db/client";
import { applications, communications, communicationTemplates, studies } from "@/db/schema";
import { automaticTemplateProblem } from "@/domain/automation";
import { evaluationTemplateFor } from "@/domain/recruitment";
import { deliverAutomaticEmail, type RecipientFailure } from "./email-delivery";

/**
 * The evaluation emails (D-156, Joana 2026-12): "Continúa" gets the welcome
 * email, "No continúa" gets the reply with support numbers, and "Incompleta"
 * gets the reminder to answer the Qualtrics questionnaire (D-168).
 *
 * SENT ONLY WHEN A PERSON PRESSES THE BUTTON. Recording the outcome sends
 * nothing (the founder: "do not send anything yet, make a button for the
 * human to send"). The button sends one email, to that applicant's own
 * address, through `deliverAutomaticEmail`, the Hub's single path to an
 * inbox, with the same limits (only `{{nombre}}` and the other always-known
 * variables), and the `communications` row and audit name the person.
 *
 * Which template each outcome uses is study configuration
 * (`studies.evaluation_*_template_id`, chosen in Configuración), never a key in
 * code (rule 6). A second press is refused once the first one went out.
 */

/** D-163: limits on wording edited in the preview before sending. */
export const EDITED_SUBJECT_MAX = 200;
export const EDITED_BODY_MAX = 10_000;

export type EvaluationEmailError =
  | "notDecided"
  | "editInvalid"
  | "notConfigured"
  | "templateRefused"
  | "alreadySent"
  | "mailNotConfigured"
  | RecipientFailure;

export class EvaluationEmailRefused extends Error {
  readonly reason: EvaluationEmailError;
  constructor(reason: EvaluationEmailError) {
    super(reason);
    this.name = "EvaluationEmailRefused";
    this.reason = reason;
  }
}

export interface EvaluationTemplates {
  continueTemplate: { id: string; subject: string; body: string } | null;
  declineTemplate: { id: string; subject: string; body: string } | null;
  reminderTemplate: { id: string; subject: string; body: string } | null;
}


/** The configured templates, for the card's preview. */
export async function getEvaluationTemplates(studyId: string): Promise<EvaluationTemplates> {
  const db = getDb();
  const [study] = await db
    .select({
      continueId: studies.evaluationContinueTemplateId,
      declineId: studies.evaluationDeclineTemplateId,
      reminderId: studies.evaluationReminderTemplateId,
    })
    .from(studies)
    .where(eq(studies.id, studyId))
    .limit(1);
  const ids = [study?.continueId, study?.declineId, study?.reminderId].filter((v): v is string => Boolean(v));
  if (ids.length === 0) return { continueTemplate: null, declineTemplate: null, reminderTemplate: null };

  const rows = await db
    .select({ id: communicationTemplates.id, nameEs: communicationTemplates.nameEs, bodyEs: communicationTemplates.bodyEs })
    .from(communicationTemplates)
    .where(and(eq(communicationTemplates.studyId, studyId), inArray(communicationTemplates.id, ids)));
  const pick = (id: string | null | undefined) => {
    const r = rows.find((x) => x.id === id);
    return r ? { id: r.id, subject: r.nameEs, body: r.bodyEs } : null;
  };
  return {
    continueTemplate: pick(study?.continueId),
    declineTemplate: pick(study?.declineId),
    reminderTemplate: pick(study?.reminderId),
  };
}

export async function sendEvaluationEmail(params: {
  studyId: string;
  applicationId: string;
  actorId: string;
  /** D-163: the wording as edited in the preview, when it was changed. */
  edited?: { subject: string; body: string };
}): Promise<void> {
  const { studyId, applicationId, actorId } = params;
  let edited: { subject: string; body: string } | undefined;
  if (params.edited) {
    const subject = params.edited.subject.replace(/[\r\n]+/g, " ").trim();
    const body = params.edited.body.replace(/\r\n/g, "\n").trim();
    if (!subject || !body || subject.length > EDITED_SUBJECT_MAX || body.length > EDITED_BODY_MAX) {
      throw new EvaluationEmailRefused("editInvalid");
    }
    edited = { subject, body };
  }
  const db = getDb();

  const [app] = await db
    .select({
      status: applications.status,
      participantId: applications.participantId,
      continueId: studies.evaluationContinueTemplateId,
      declineId: studies.evaluationDeclineTemplateId,
      reminderId: studies.evaluationReminderTemplateId,
    })
    .from(applications)
    .innerJoin(studies, eq(studies.id, applications.studyId))
    .where(and(eq(applications.id, applicationId), eq(applications.studyId, studyId)))
    .limit(1);
  if (!app) throw new EvaluationEmailRefused("notFound");

  const templateId = evaluationTemplateFor(app.status, app);
  if (templateId === undefined) throw new EvaluationEmailRefused("notDecided");
  if (!templateId) throw new EvaluationEmailRefused("notConfigured");

  const [template] = await db
    .select()
    .from(communicationTemplates)
    .where(and(eq(communicationTemplates.id, templateId), eq(communicationTemplates.studyId, studyId)))
    .limit(1);
  if (!template || !template.active) throw new EvaluationEmailRefused("notConfigured");
  if (automaticTemplateProblem(template)) throw new EvaluationEmailRefused("templateRefused");

  const [already] = await db
    .select({ id: communications.id })
    .from(communications)
    .where(
      and(
        eq(communications.studyId, studyId),
        eq(communications.participantId, app.participantId),
        eq(communications.templateId, templateId),
        eq(communications.status, "SENT"),
      ),
    )
    .limit(1);
  if (already) throw new EvaluationEmailRefused("alreadySent");

  const result = await deliverAutomaticEmail({
    studyId,
    // Stable per application and template, so the provider's idempotency key
    // also stops a double press that slipped past the check above.
    actionId: `evaluation-${applicationId}-${templateId}`,
    ruleKey: "evaluation",
    template,
    participantIds: [app.participantId],
    sentBy: actorId,
    override: edited,
  });

  if (result.kind === "notConfigured") throw new EvaluationEmailRefused("mailNotConfigured");
  if (result.kind === "templateRefused") throw new EvaluationEmailRefused("templateRefused");
  if (result.failures.length > 0) throw new EvaluationEmailRefused(result.failures[0].reason);
}

/**
 * Choose the evaluation templates (Configuración). Only an EMAIL template
 * addressed to one participant that the automatic path accepts.
 */
export async function setEvaluationTemplates(params: {
  studyId: string;
  actorId: string;
  continueTemplateId: string | null;
  declineTemplateId: string | null;
  /** D-168. Left out, the current choice is kept. */
  reminderTemplateId?: string | null;
}): Promise<void> {
  const { studyId, actorId, continueTemplateId, declineTemplateId } = params;

  await getDb().transaction(async (tx) => {
    const ids = [continueTemplateId, declineTemplateId, params.reminderTemplateId].filter((v): v is string =>
      Boolean(v),
    );
    const rows = ids.length
      ? await tx
          .select()
          .from(communicationTemplates)
          .where(and(eq(communicationTemplates.studyId, studyId), inArray(communicationTemplates.id, ids)))
      : [];
    for (const id of ids) {
      const t = rows.find((r) => r.id === id);
      if (!t || automaticTemplateProblem(t)) throw new EvaluationEmailRefused("templateRefused");
    }

    const [before] = await tx
      .select({
        continueId: studies.evaluationContinueTemplateId,
        declineId: studies.evaluationDeclineTemplateId,
        reminderId: studies.evaluationReminderTemplateId,
      })
      .from(studies)
      .where(eq(studies.id, studyId))
      .limit(1);
    const reminderTemplateId =
      params.reminderTemplateId === undefined ? (before?.reminderId ?? null) : params.reminderTemplateId;
    if (
      before?.continueId === continueTemplateId &&
      before?.declineId === declineTemplateId &&
      before?.reminderId === reminderTemplateId
    ) {
      return;
    }

    await tx
      .update(studies)
      .set({
        evaluationContinueTemplateId: continueTemplateId,
        evaluationDeclineTemplateId: declineTemplateId,
        evaluationReminderTemplateId: reminderTemplateId,
        updatedAt: new Date(),
      })
      .where(eq(studies.id, studyId));

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "study.evaluation_templates_changed",
      entityType: "study",
      entityId: studyId,
      before: {
        continueTemplateId: before?.continueId ?? null,
        declineTemplateId: before?.declineId ?? null,
        reminderTemplateId: before?.reminderId ?? null,
      },
      after: { continueTemplateId, declineTemplateId, reminderTemplateId },
    });
  });
}
