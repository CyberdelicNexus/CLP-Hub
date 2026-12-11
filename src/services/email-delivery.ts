import "server-only";
import { and, eq } from "drizzle-orm";
import { recordAuditEvent } from "@/audit/record";
import { getDb } from "@/db/client";
import { communications, participantContacts, participants, studies } from "@/db/schema";
import { automaticTemplateProblem } from "@/domain/automation";
import { buttonsToPlainText } from "@/domain/email-buttons";
import {
  renderTemplate,
  type CommunicationAudience,
  type CommunicationChannel,
  type CommunicationStage,
} from "@/domain/communication";
import { suggestValues } from "./communications";
import { logoAttachment, participantMessage } from "@/emails/render";
import { isMailConfigured, sendMail } from "./mailer";

/**
 * The AUTOMATIC email path (D-116). The one place a rule-driven action reaches
 * a person's inbox without someone pressing "send".
 *
 * What it will do, and nothing more:
 *
 * - Send an EMAIL template addressed to ONE participant, to that participant's
 *   own address, one email per person. Never WhatsApp, never a group email.
 * - Render only the variables that are always known (`AUTOMATIC_VARIABLES`).
 *   A template that needs a date or a link carries it in its own wording; a
 *   value that turns out to be missing stops that recipient, it is never sent
 *   as `⟨fecha⟩`.
 * - Record each email that went out as a `communications` row (template body
 *   with placeholders intact, never the rendered text, D-039), with an audit
 *   row whose actor is SYSTEM. There is no `sentBy`: nobody sent it.
 *
 * It never retries. A recipient that failed is reported back so the processor
 * can raise an alert and a person can decide; sending the batch again would
 * email everyone who already received it.
 */

export interface AutomaticTemplate {
  id: string;
  key: string;
  nameEs: string;
  bodyEs: string;
  version: number;
  stage: CommunicationStage;
  channel: CommunicationChannel;
  audience: CommunicationAudience;
}

export type RecipientFailure = "noEmail" | "missingValues" | "notAllowed" | "rejected" | "network" | "notFound";

export type DeliveryResult =
  /** No sender configured. Nothing was attempted and nothing was claimed. */
  | { kind: "notConfigured" }
  /** The template cannot be sent automatically. Nothing was attempted. */
  | { kind: "templateRefused"; problem: string }
  | {
      kind: "attempted";
      communicationIds: string[];
      failures: { participantCode: string; reason: RecipientFailure }[];
    };

export { isMailConfigured };

export async function deliverAutomaticEmail(params: {
  studyId: string;
  actionId: string;
  ruleKey: string;
  template: AutomaticTemplate;
  participantIds: readonly string[];
  /**
   * A person pressed "send" (D-156): the same single path to an inbox, but
   * the row and the audit name them instead of SYSTEM. Same variable limits.
   */
  sentBy?: string;
  /**
   * D-163: the person who pressed "send" changed the wording in the preview.
   * Sent instead of the template's subject and body, through the same
   * variable checks and rendering. Only with `sentBy`. The record still holds
   * the template's body (D-039: a rendered message is never stored; edited
   * text would carry the name), and the audit row says it was edited.
   */
  override?: { subject: string; body: string };
}): Promise<DeliveryResult> {
  const { studyId, actionId, ruleKey, template, sentBy } = params;
  const override = sentBy ? params.override : undefined;
  const subject = override?.subject ?? template.nameEs;
  const body = override?.body ?? template.bodyEs;

  // An edited body is checked like a template: only the always-known variables.
  const problem =
    automaticTemplateProblem(template) ?? (override ? automaticTemplateProblem({ ...template, bodyEs: body }) : null);
  if (problem) return { kind: "templateRefused", problem };
  if (!isMailConfigured()) return { kind: "notConfigured" };

  const db = getDb();
  const [study] = await db
    .select({ timezone: studies.timezone, contactEmail: studies.contactEmail })
    .from(studies)
    .where(eq(studies.id, studyId))
    .limit(1);

  const communicationIds: string[] = [];
  const failures: { participantCode: string; reason: RecipientFailure }[] = [];

  for (const participantId of params.participantIds) {
    const [person] = await db
      .select({ code: participants.code, email: participantContacts.email })
      .from(participants)
      .leftJoin(participantContacts, eq(participantContacts.participantId, participants.id))
      .where(and(eq(participants.id, participantId), eq(participants.studyId, studyId)))
      .limit(1);
    if (!person) {
      failures.push({ participantCode: "?", reason: "notFound" });
      continue;
    }
    if (!person.email) {
      failures.push({ participantCode: person.code, reason: "noEmail" });
      continue;
    }

    // The values are gathered and rendered in memory and never written down.
    const values = await suggestValues(studyId, participantId, {
      includeContact: true,
      timezone: study?.timezone ?? "Europe/Madrid",
    });
    const rendered = renderTemplate(body, values, { canReadContact: true });
    if (rendered.missing.length > 0) {
      failures.push({ participantCode: person.code, reason: "missingValues" });
      continue;
    }

    const sent = await sendMail({
      to: [person.email],
      subject,
      // `[Label](https://…)` lines: buttons in the HTML, "Label: url" in the text (D-171).
      text: buttonsToPlainText(rendered.text),
      html: participantMessage({ subject, body: rendered.text }),
      attachments: [logoAttachment()],
      replyTo: study?.contactEmail ?? undefined,
      idempotencyKey: `action-${actionId}-${participantId}`,
    });
    if (!sent.ok) {
      failures.push({
        participantCode: person.code,
        reason:
          sent.reason === "not_configured" ? "rejected" : sent.reason === "not_allowed" ? "notAllowed" : sent.reason,
      });
      continue;
    }

    const id = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(communications)
        .values({
          studyId,
          participantId,
          cohortId: null,
          audience: "PARTICIPANT",
          templateId: template.id,
          templateVersion: template.version,
          templateBody: template.bodyEs,
          stage: template.stage,
          channel: template.channel,
          status: "SENT",
          sentBy: sentBy ?? null,
        })
        .returning({ id: communications.id });

      await recordAuditEvent(tx, {
        studyId,
        actor: sentBy ? { type: "STAFF", id: sentBy } : { type: "SYSTEM" },
        action: sentBy ? "communication.sent_by_staff" : "communication.sent_automatically",
        entityType: "communication",
        entityId: created.id,
        after: {
          subject: person.code,
          templateKey: template.key,
          templateVersion: template.version,
          channel: template.channel,
          ruleKey,
          ...(override ? { editedBeforeSend: true } : {}),
          ...(sentBy ? {} : { scheduledActionId: actionId }),
        },
      });
      return created.id;
    });
    communicationIds.push(id);
  }

  return { kind: "attempted", communicationIds, failures };
}
