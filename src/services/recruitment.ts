import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNull, like, sql } from "drizzle-orm";
import { recordAuditEvent } from "@/audit/record";
import { recordStudyEvent } from "./automation";
import { ensureDigitalConsent, recordEligibilityMoveIn, residenceCondition } from "./participant-ops";
import { getDb, type DbExecutor } from "@/db/client";
import {
  applicationAnswers,
  applicationQuestions,
  applications,
  communications,
  eligibilityReasons,
  participantContacts,
  participants,
  screenings,
  studies,
  type Application,
  type ApplicationQuestion,
  type QuestionOption,
} from "@/db/schema";
import { extractContact, type AnswerValue, type FormQuestion } from "@/domain/application-form";
import { isValidExternalRef } from "@/domain/intake";
import type { Locale } from "@/domain/locale";
import type { EligibilityStatus } from "@/domain/participant-state";
import type { ScreeningStatus } from "@/domain/screening";
import type { ResidenceFilter } from "@/domain/residence";
import {
  canTransitionApplication,
  evaluationTemplateFor,
  formatInterestCode,
  formatParticipantCode,
  normalizeEmail,
  recruitmentStatusForApplication,
  withCollisionSuffix,
  type ApplicationStatus,
  type EvaluationDecisionStatus,
} from "@/domain/recruitment";

/**
 * Recruitment operations (Phase 1).
 *
 * Every write runs in one transaction together with its audit row. Nothing here
 * evaluates eligibility or transitions a participant automatically beyond the
 * funnel status implied by an explicit staff action.
 */

/** Repeat submissions inside this window return the existing application. */
const DUPLICATE_SUBMISSION_WINDOW_MS = 2 * 60 * 1000;

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/**
 * The study currently accepting public applications.
 *
 * Recruitment is open only when the study is ACTIVE, `recruitment_open` is set,
 * and today falls inside the configured window. Returns null when no study
 * qualifies, or when more than one does — an ambiguous public form is a
 * configuration error, not something to guess at.
 */
export async function getOpenRecruitmentStudy(): Promise<{
  id: string;
  code: string;
  title: string;
  defaultLocale: Locale;
  /** Where the public page sends people to screen and consent (D-031). */
  screeningUrl: string | null;
} | null> {
  const rows = await getDb()
    .select({
      id: studies.id,
      code: studies.code,
      title: studies.title,
      defaultLocale: studies.defaultLocale,
      screeningUrl: studies.screeningUrl,
    })
    .from(studies)
    .where(
      and(
        eq(studies.status, "ACTIVE"),
        eq(studies.recruitmentOpen, true),
        sql`(${studies.recruitmentStart} is null or ${studies.recruitmentStart} <= current_date)`,
        sql`(${studies.recruitmentEnd} is null or ${studies.recruitmentEnd} >= current_date)`,
      ),
    )
    .limit(2);

  return rows.length === 1 ? rows[0] : null;
}

export async function getActiveQuestions(studyId: string): Promise<ApplicationQuestion[]> {
  return getDb()
    .select()
    .from(applicationQuestions)
    .where(and(eq(applicationQuestions.studyId, studyId), eq(applicationQuestions.active, true)))
    .orderBy(asc(applicationQuestions.position), asc(applicationQuestions.key));
}

export interface ApplicationListRow {
  id: string;
  status: ApplicationStatus;
  source: string;
  submittedAt: Date;
  participantId: string;
  participantCode: string;
  /** Only populated when the caller holds participants.contact.read. */
  fullName: string | null;
  email: string | null;
}

/**
 * Applications for a study, newest first.
 *
 * `includeContact` must reflect the caller's `participants.contact.read`
 * permission: when false the contact columns are never selected, so Category A
 * data does not travel to a screen that is not allowed to show it.
 */
export async function listApplications(
  studyId: string,
  options: { includeContact: boolean; status?: ApplicationStatus; limit?: number },
): Promise<ApplicationListRow[]> {
  const { includeContact, status, limit = 100 } = options;

  const rows = await getDb()
    .select({
      id: applications.id,
      status: applications.status,
      source: applications.source,
      submittedAt: applications.submittedAt,
      participantId: participants.id,
      participantCode: participants.code,
      fullName: includeContact ? participantContacts.fullName : sql<null>`null`,
      email: includeContact ? participantContacts.email : sql<null>`null`,
    })
    .from(applications)
    .innerJoin(participants, eq(participants.id, applications.participantId))
    .leftJoin(participantContacts, eq(participantContacts.participantId, participants.id))
    .where(
      and(
        eq(applications.studyId, studyId),
        status ? eq(applications.status, status) : undefined,
        // An archived person's applications leave Solicitudes too (D-162).
        isNull(participants.archivedAt),
      ),
    )
    .orderBy(desc(applications.submittedAt))
    .limit(limit);

  return rows as ApplicationListRow[];
}

/** One application card on Solicitudes (2026-10-28): the row plus its screening. */
export interface ApplicationCardRow extends ApplicationListRow {
  /** Only populated when the caller holds participants.contact.read. */
  phone: string | null;
  /** ISO 3166-1 alpha-2 (D-153); same gate as phone. */
  residenceCountry: string | null;
  eligibilityStatus: EligibilityStatus;
  /** The participant's most recent screening, if any was ever booked. */
  screening: {
    id: string;
    status: ScreeningStatus;
    scheduledAt: Date | null;
    result: EligibilityStatus | null;
    /** The recorded reason's label, for a "No continúa" (D-155). */
    reasonLabel: string | null;
    reasonNote: string | null;
  } | null;
  /** Whether an email address is on file; same gate as the other contact fields. */
  hasEmail: boolean;
  /**
   * When the evaluation email configured for this card's outcome was sent
   * (D-156), or null. Read from `communications`, the log of what went out.
   */
  evaluationEmailSentAt: Date | null;
}

/**
 * Applications with what the card needs to carry the screening step too
 * (2026-10-28: applications and screening managed in one place). Same contact
 * discipline as `listApplications`: the contact columns are not selected at
 * all without `includeContact`. The screening is the participant's latest by
 * creation; nothing about its content beyond status, date and the recorded
 * result is read.
 */
export async function listApplicationCards(
  studyId: string,
  options: {
    includeContact: boolean;
    status?: ApplicationStatus;
    /** Spain / elsewhere / not given (D-153); ignored without includeContact. */
    residence?: ResidenceFilter;
    /** One participant's applications, for their own page (D-170). */
    participantId?: string;
    limit?: number;
  },
): Promise<ApplicationCardRow[]> {
  const { includeContact, status, residence, participantId, limit = 200 } = options;
  const db = getDb();

  const rows = await db
    .select({
      id: applications.id,
      status: applications.status,
      source: applications.source,
      submittedAt: applications.submittedAt,
      participantId: participants.id,
      participantCode: participants.code,
      eligibilityStatus: participants.eligibilityStatus,
      fullName: includeContact ? participantContacts.fullName : sql<null>`null`,
      email: includeContact ? participantContacts.email : sql<null>`null`,
      phone: includeContact ? participantContacts.phone : sql<null>`null`,
      residenceCountry: includeContact ? participantContacts.residenceCountry : sql<null>`null`,
    })
    .from(applications)
    .innerJoin(participants, eq(participants.id, applications.participantId))
    .leftJoin(participantContacts, eq(participantContacts.participantId, participants.id))
    .where(
      and(
        eq(applications.studyId, studyId),
        status ? eq(applications.status, status) : undefined,
        residence && includeContact ? residenceCondition(residence) : undefined,
        participantId ? eq(participants.id, participantId) : undefined,
        isNull(participants.archivedAt),
      ),
    )
    .orderBy(desc(applications.submittedAt))
    .limit(limit);

  const ids = [...new Set(rows.map((r) => r.participantId))];
  const screeningRows = ids.length
    ? await db
        .select({
          id: screenings.id,
          participantId: screenings.participantId,
          status: screenings.status,
          scheduledAt: screenings.scheduledAt,
          result: screenings.result,
          reasonLabel: eligibilityReasons.labelEs,
          reasonNote: screenings.reasonNote,
        })
        .from(screenings)
        .leftJoin(eligibilityReasons, eq(eligibilityReasons.id, screenings.reasonId))
        .where(and(eq(screenings.studyId, studyId), inArray(screenings.participantId, ids)))
        .orderBy(desc(screenings.createdAt))
    : [];
  // Newest first, so the first one seen per participant is the latest.
  const latest = new Map<string, ApplicationCardRow["screening"]>();
  for (const s of screeningRows) {
    if (!latest.has(s.participantId)) {
      latest.set(s.participantId, {
        id: s.id,
        status: s.status,
        scheduledAt: s.scheduledAt,
        result: s.result,
        reasonLabel: s.reasonLabel ?? null,
        reasonNote: s.reasonNote ?? null,
      });
    }
  }

  // Evaluation emails already sent (D-156): one lookup for the whole page.
  const [study] = await db
    .select({
      continueId: studies.evaluationContinueTemplateId,
      declineId: studies.evaluationDeclineTemplateId,
      reminderId: studies.evaluationReminderTemplateId,
    })
    .from(studies)
    .where(eq(studies.id, studyId))
    .limit(1);
  const templateIds = [study?.continueId, study?.declineId, study?.reminderId].filter((v): v is string =>
    Boolean(v),
  );
  const sent = new Map<string, Date>();
  if (ids.length && templateIds.length) {
    const sentRows = await db
      .select({ participantId: communications.participantId, templateId: communications.templateId, at: communications.sentAt })
      .from(communications)
      .where(
        and(
          eq(communications.studyId, studyId),
          eq(communications.status, "SENT"),
          inArray(communications.participantId, ids),
          inArray(communications.templateId, templateIds),
        ),
      );
    for (const r of sentRows) {
      if (r.participantId && r.templateId) sent.set(`${r.participantId}:${r.templateId}`, r.at);
    }
  }

  return rows.map((r) => {
    const templateId = study ? evaluationTemplateFor(r.status, study) : null;
    return {
      ...r,
      screening: latest.get(r.participantId) ?? null,
      hasEmail: Boolean(r.email),
      evaluationEmailSentAt: templateId ? (sent.get(`${r.participantId}:${templateId}`) ?? null) : null,
    };
  }) as ApplicationCardRow[];
}

export async function countApplicationsByStatus(
  studyId: string,
): Promise<Record<string, number>> {
  const rows = await getDb()
    .select({ status: applications.status, total: count() })
    .from(applications)
    .where(eq(applications.studyId, studyId))
    .groupBy(applications.status);

  return Object.fromEntries(rows.map((r) => [r.status, Number(r.total)]));
}

export interface ApplicationDetail {
  application: Application;
  participant: { id: string; code: string; recruitmentStatus: string };
  contact: { fullName: string | null; email: string | null; phone: string | null } | null;
  answers: {
    questionId: string;
    key: string;
    labelEs: string;
    labelEn: string | null;
    /** Option list, so a stored choice value can be shown with its label. */
    options: QuestionOption[] | null;
    value: AnswerValue;
  }[];
}

export async function getApplicationDetail(
  studyId: string,
  applicationId: string,
  options: { includeContact: boolean },
): Promise<ApplicationDetail | null> {
  const db = getDb();

  const [row] = await db
    .select({
      application: applications,
      participantId: participants.id,
      participantCode: participants.code,
      recruitmentStatus: participants.recruitmentStatus,
    })
    .from(applications)
    .innerJoin(participants, eq(participants.id, applications.participantId))
    .where(and(eq(applications.id, applicationId), eq(applications.studyId, studyId)))
    .limit(1);

  if (!row) return null;

  const answers = await db
    .select({
      questionId: applicationAnswers.questionId,
      key: applicationQuestions.key,
      labelEs: applicationQuestions.labelEs,
      labelEn: applicationQuestions.labelEn,
      options: applicationQuestions.options,
      value: applicationAnswers.value,
    })
    .from(applicationAnswers)
    .innerJoin(applicationQuestions, eq(applicationQuestions.id, applicationAnswers.questionId))
    .where(eq(applicationAnswers.applicationId, applicationId))
    .orderBy(asc(applicationQuestions.position));

  let contact: ApplicationDetail["contact"] = null;
  if (options.includeContact) {
    const [c] = await db
      .select({
        fullName: participantContacts.fullName,
        email: participantContacts.email,
        phone: participantContacts.phone,
      })
      .from(participantContacts)
      .where(eq(participantContacts.participantId, row.participantId))
      .limit(1);
    contact = c ?? null;
  }

  return {
    application: row.application,
    participant: {
      id: row.participantId,
      code: row.participantCode,
      recruitmentStatus: row.recruitmentStatus,
    },
    contact,
    answers,
  };
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export interface SubmitApplicationInput {
  studyId: string;
  locale: Locale;
  questions: readonly FormQuestion[];
  values: ReadonlyMap<string, AnswerValue>;
}

export interface SubmitApplicationResult {
  applicationId: string;
  participantCode: string;
  /** True when an identical submission inside the dedupe window was returned. */
  deduplicated: boolean;
}

/**
 * Record an application that carries answers and contact details.
 *
 * RETIRED AS A PUBLIC ROUTE (D-031). The public form that called this is gone:
 * initial screening, and the digital consent that must precede any data
 * collection, now happen in Qualtrics. This function survives for the IMPORT
 * route — a bulk load of records that genuinely do carry answers. Nothing
 * reachable without authentication calls it; the public route is
 * `submitInterest` below (D-086), which takes contact details only.
 *
 * The actor is the participant, not a staff member, so the audit row carries
 * actor_type PARTICIPANT. Duplicate handling follows D-013: within one study a
 * repeat email attaches a new application to the existing participant rather
 * than creating a second person.
 */
export async function submitApplication(
  input: SubmitApplicationInput,
): Promise<SubmitApplicationResult> {
  const { studyId, locale, questions, values } = input;
  const contact = extractContact(questions, values);
  const emailNormalized = contact.email ? normalizeEmail(contact.email) : null;

  return getDb().transaction(async (tx) => {
    const existing = emailNormalized
      ? await findParticipantByEmail(tx, studyId, emailNormalized)
      : null;

    let participantId: string;
    let participantCode: string;

    if (existing) {
      participantId = existing.id;
      participantCode = existing.code;

      // Collapse double submits (impatient clicking, a retried request) instead
      // of creating a second application for the same person.
      const [recent] = await tx
        .select({ id: applications.id })
        .from(applications)
        .where(
          and(
            eq(applications.participantId, participantId),
            gt(
              applications.submittedAt,
              new Date(Date.now() - DUPLICATE_SUBMISSION_WINDOW_MS),
            ),
          ),
        )
        .limit(1);

      if (recent) {
        return { applicationId: recent.id, participantCode, deduplicated: true };
      }

      // Refresh contact details from the newer submission.
      await tx
        .update(participantContacts)
        .set({
          fullName: contact.fullName ?? null,
          email: contact.email ?? null,
          emailNormalized,
          phone: contact.phone ?? null,
        })
        .where(eq(participantContacts.participantId, participantId));
    } else {
      const [{ nextval }] = await tx.execute<{ nextval: string }>(
        sql`select nextval('participant_code_seq') as nextval`,
      );
      participantCode = formatParticipantCode(Number(nextval));

      const [created] = await tx
        .insert(participants)
        .values({ studyId, code: participantCode, locale, recruitmentStatus: "INTERESTED" })
        .returning({ id: participants.id });
      participantId = created.id;

      await tx.insert(participantContacts).values({
        participantId,
        studyId,
        fullName: contact.fullName ?? null,
        email: contact.email ?? null,
        emailNormalized,
        phone: contact.phone ?? null,
      });

      await recordAuditEvent(tx, {
        studyId,
        actor: { type: "PARTICIPANT", id: participantId },
        action: "participant.created",
        entityType: "participant",
        entityId: participantId,
        // Identify by code, not by contact details: audit snapshots are read
        // under audit.read and should not widen PII exposure unnecessarily.
        after: { code: participantCode, recruitmentStatus: "INTERESTED", source: "PUBLIC_FORM" },
      });
    }

    const [application] = await tx
      .insert(applications)
      .values({ studyId, participantId, locale, status: "SUBMITTED", source: "PUBLIC_FORM" })
      .returning({ id: applications.id });

    if (values.size > 0) {
      await tx.insert(applicationAnswers).values(
        [...values].map(([questionId, value]) => ({
          applicationId: application.id,
          questionId,
          value,
        })),
      );
    }

    const nextStatus = recruitmentStatusForApplication("SUBMITTED");
    if (nextStatus) {
      await tx
        .update(participants)
        .set({ recruitmentStatus: nextStatus })
        .where(eq(participants.id, participantId));
    }

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "PARTICIPANT", id: participantId },
      action: "application.submitted",
      entityType: "application",
      entityId: application.id,
      // Answer content is deliberately not snapshotted here: it would duplicate
      // free-text into the audit log, which is read under a different permission.
      after: {
        status: "SUBMITTED",
        source: "PUBLIC_FORM",
        participantCode,
        answerCount: values.size,
      },
    });

    await recordStudyEvent(tx, {
      studyId,
      eventType: "APPLICATION_SUBMITTED",
      subject: { kind: "PARTICIPANT", id: participantId },
      metadata: { participantCode, source: "PUBLIC_FORM" },
    });

    return { applicationId: application.id, participantCode, deduplicated: false };
  });
}

export interface InterestResult {
  participantCode: string;
  /** True when this email already had an application inside the dedupe window. */
  deduplicated: boolean;
  /**
   * The APPLICATION_SUBMITTED event, so the caller can send its automatic
   * emails once the transaction has committed (D-151). Absent for a repeat.
   */
  eventId?: string;
}

/**
 * The public expression of interest on /participar (D-086): name, email and
 * phone, nothing else (`validateInterest` in src/domain/interest.ts is the
 * boundary; callers must have run it). Creates the participant, their contact
 * row and a PUBLIC_FORM application in one transaction, audited as the
 * participant, and returns the participant code.
 *
 * The code is built from the person's initials and the submission month and
 * year (D-087, e.g. P-JM1026), with a numeric suffix when that is taken. Codes
 * are unique per study, so creation takes a transaction-scoped advisory lock
 * on the base code: two people with the same initials submitting at once are
 * serialized instead of one of them hitting the unique constraint.
 *
 * Duplicates follow D-013: a known email in this study gets a new application
 * on the same participant, and a repeat inside the dedupe window returns the
 * same code instead of a second application. Unlike the IMPORT route, an
 * existing person's contact details are NOT overwritten: this route needs no
 * authentication, so anyone who knows an email could otherwise rewrite that
 * person's phone. Staff see the new application and reconcile by hand.
 */
export async function submitInterest(params: {
  studyId: string;
  locale: Locale;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  /** ISO 3166-1 alpha-2 (D-153); callers have validated it. */
  residenceCountry: string;
}): Promise<InterestResult> {
  const { studyId, locale, firstName, lastName, fullName, email, phone, residenceCountry } = params;
  const emailNormalized = normalizeEmail(email);

  return getDb().transaction(async (tx) => {
    const existing = await findParticipantByEmail(tx, studyId, emailNormalized);

    let participantId: string;
    let participantCode: string;

    if (existing) {
      participantId = existing.id;
      participantCode = existing.code;

      const [recent] = await tx
        .select({ id: applications.id })
        .from(applications)
        .where(
          and(
            eq(applications.participantId, participantId),
            gt(applications.submittedAt, new Date(Date.now() - DUPLICATE_SUBMISSION_WINDOW_MS)),
          ),
        )
        .limit(1);
      if (recent) return { participantCode, deduplicated: true };
      // Contact details are never overwritten from this unauthenticated route,
      // but a country nobody has recorded yet is filled in (D-153): someone
      // who applied before the question existed gives it when they reapply.
      await tx
        .update(participantContacts)
        .set({ residenceCountry, updatedAt: new Date() })
        .where(and(eq(participantContacts.participantId, participantId), isNull(participantContacts.residenceCountry)));
    } else {
      const [study] = await tx
        .select({ timezone: studies.timezone })
        .from(studies)
        .where(eq(studies.id, studyId))
        .limit(1);
      if (!study) throw new Error(`Study ${studyId} not found`);
      const baseCode = formatInterestCode({ firstName, lastName, submittedAt: new Date(), timeZone: study.timezone });

      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${studyId}), hashtext(${baseCode}))`);
      const taken = new Set(
        (
          await tx
            .select({ code: participants.code })
            .from(participants)
            .where(and(eq(participants.studyId, studyId), like(participants.code, `${baseCode}%`)))
        ).map((r) => r.code),
      );
      let attempt = 1;
      while (taken.has(withCollisionSuffix(baseCode, attempt))) attempt++;
      participantCode = withCollisionSuffix(baseCode, attempt);

      const [created] = await tx
        .insert(participants)
        .values({ studyId, code: participantCode, locale, recruitmentStatus: "INTERESTED" })
        .returning({ id: participants.id });
      participantId = created.id;

      await tx.insert(participantContacts).values({
        participantId,
        studyId,
        fullName,
        email,
        emailNormalized,
        phone,
        residenceCountry,
      });

      await recordAuditEvent(tx, {
        studyId,
        actor: { type: "PARTICIPANT", id: participantId },
        action: "participant.created",
        entityType: "participant",
        entityId: participantId,
        // By code, not contact details: the audit log is read under a
        // different permission and should not widen PII exposure.
        after: { code: participantCode, recruitmentStatus: "INTERESTED", source: "PUBLIC_FORM" },
        metadata: { contactStored: true },
      });
    }

    const [application] = await tx
      .insert(applications)
      .values({ studyId, participantId, locale, status: "SUBMITTED", source: "PUBLIC_FORM" })
      .returning({ id: applications.id });

    const nextStatus = recruitmentStatusForApplication("SUBMITTED");
    if (nextStatus) {
      await tx.update(participants).set({ recruitmentStatus: nextStatus }).where(eq(participants.id, participantId));
    }

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "PARTICIPANT", id: participantId },
      action: "application.submitted",
      entityType: "application",
      entityId: application.id,
      after: { status: "SUBMITTED", source: "PUBLIC_FORM", participantCode, answerCount: 0 },
      metadata: { existingParticipant: Boolean(existing) },
    });

    const { eventId } = await recordStudyEvent(tx, {
      studyId,
      eventType: "APPLICATION_SUBMITTED",
      subject: { kind: "PARTICIPANT", id: participantId },
      metadata: { participantCode, source: "PUBLIC_FORM" },
    });

    return { participantCode, deduplicated: false, eventId };
  });
}

export class DuplicateExternalRefError extends Error {
  constructor(externalRef: string) {
    super(`A participant with external reference ${externalRef} already exists in this study`);
    this.name = "DuplicateExternalRefError";
  }
}

export class InvalidExternalRefError extends Error {
  constructor() {
    super("External reference must be an identifier, not free text");
    this.name = "InvalidExternalRefError";
  }
}

export interface QualtricsIntakeResult {
  participantId: string;
  participantCode: string;
  applicationId: string;
}

/**
 * Record the anonymized outcome of a Qualtrics screening (D-031).
 *
 * THIS IS THE PRIMARY INTAKE ROUTE, and it is deliberately austere. It creates
 * a participant, an application row so the person is counted in the funnel, and
 * nothing else. In particular it writes **no** `participant_contacts` row: the
 * name, email and phone stay in Qualtrics, where the person gave them after
 * accepting the digital consent, and there is no authorization to move them
 * here (docs/research-data-boundaries.md).
 *
 * Identity is the external reference — the Qualtrics response ID — not an
 * email. That is what makes the record operable without being identifiable.
 * A repeat reference is refused rather than merged: two rows for one response
 * would double-count the person in a flow diagram.
 *
 * Contact details can still be added later, by a staff member with
 * `participants.contact.read`, when the person reaches the stage that needs
 * them (scheduling the initial visit). That is an explicit, audited act rather
 * than a side effect of intake.
 */
export async function recordQualtricsIntake(params: {
  studyId: string;
  actorId: string;
  externalRef: string;
  locale?: Locale;
}): Promise<QualtricsIntakeResult> {
  const { studyId, actorId } = params;
  const externalRef = params.externalRef.trim();
  const locale = params.locale ?? "es";

  if (!isValidExternalRef(externalRef)) throw new InvalidExternalRefError();

  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: participants.id, code: participants.code })
      .from(participants)
      .where(and(eq(participants.studyId, studyId), eq(participants.externalRef, externalRef)))
      .limit(1);
    if (existing) throw new DuplicateExternalRefError(externalRef);

    const [{ nextval }] = await tx.execute<{ nextval: string }>(
      sql`select nextval('participant_code_seq') as nextval`,
    );
    const participantCode = formatParticipantCode(Number(nextval));

    const [participant] = await tx
      .insert(participants)
      .values({
        studyId,
        code: participantCode,
        externalRef,
        locale,
        recruitmentStatus: "INTERESTED",
      })
      .returning({ id: participants.id });

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "participant.created",
      entityType: "participant",
      entityId: participant.id,
      // The external reference IS recorded here: it is an opaque identifier,
      // it is the only handle the record has, and an intake with no trace of
      // which response it came from would be unauditable.
      after: {
        code: participantCode,
        recruitmentStatus: "INTERESTED",
        source: "QUALTRICS",
        externalRef,
      },
      metadata: { contactStored: false },
    });

    const [application] = await tx
      .insert(applications)
      .values({ studyId, participantId: participant.id, locale, status: "SUBMITTED", source: "QUALTRICS" })
      .returning({ id: applications.id });

    const nextStatus = recruitmentStatusForApplication("SUBMITTED");
    if (nextStatus) {
      await tx
        .update(participants)
        .set({ recruitmentStatus: nextStatus })
        .where(eq(participants.id, participant.id));
    }

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "application.submitted",
      entityType: "application",
      entityId: application.id,
      after: {
        status: "SUBMITTED",
        source: "QUALTRICS",
        participantCode,
        // No answers are imported, so there is nothing to count.
        answerCount: 0,
      },
    });

    await recordStudyEvent(tx, {
      studyId,
      eventType: "APPLICATION_SUBMITTED",
      subject: { kind: "PARTICIPANT", id: participant.id },
      metadata: { participantCode, source: "QUALTRICS" },
    });

    // A response in Qualtrics means its consent page was accepted (D-139).
    await ensureDigitalConsent(tx, {
      studyId,
      participantId: participant.id,
      participantCode,
      enrollmentStatus: null,
      actorId,
    });

    return { participantId: participant.id, participantCode, applicationId: application.id };
  });
}

export class InvalidTransitionError extends Error {
  constructor(from: ApplicationStatus, to: ApplicationStatus) {
    super(`Cannot move an application from ${from} to ${to}`);
    this.name = "InvalidTransitionError";
  }
}

/**
 * Staff triage. The caller must already have asserted applications.manage.
 * Advancing the application also advances the participant's funnel status when
 * the vocabulary implies one — inside the same transaction, with its own audit row.
 */
export async function setApplicationStatus(params: {
  studyId: string;
  applicationId: string;
  actorId: string;
  status: ApplicationStatus;
  /**
   * True for a staff correction rather than ordinary triage (D-066): bypasses
   * the forward-only transition graph and audits under a distinct action
   * (`application.status_corrected`) so the two can never be mistaken for
   * each other in the history. No reason text travels with it — free text
   * does not go into an audit snapshot in this codebase (see
   * `device_incident.reported` in services/logistics.ts, same rule).
   */
  correction?: boolean;
}): Promise<void> {
  await getDb().transaction((tx) => setApplicationStatusIn(tx, params));
}

async function setApplicationStatusIn(
  tx: DbExecutor,
  params: { studyId: string; applicationId: string; actorId: string; status: ApplicationStatus; correction?: boolean },
): Promise<{ participantId: string; participantCode: string }> {
  const { studyId, applicationId, actorId, status, correction = false } = params;
  {
    const [current] = await tx
      .select({
        id: applications.id,
        status: applications.status,
        participantId: applications.participantId,
        recruitmentStatus: participants.recruitmentStatus,
        participantCode: participants.code,
        enrollmentStatus: participants.enrollmentStatus,
      })
      .from(applications)
      .innerJoin(participants, eq(participants.id, applications.participantId))
      .where(and(eq(applications.id, applicationId), eq(applications.studyId, studyId)))
      .limit(1);

    if (!current) throw new Error(`Application ${applicationId} not found in study ${studyId}`);
    if (current.status === status) {
      return { participantId: current.participantId, participantCode: current.participantCode };
    }
    if (!correction && !canTransitionApplication(current.status, status)) {
      throw new InvalidTransitionError(current.status, status);
    }

    await tx.update(applications).set({ status }).where(eq(applications.id, applicationId));

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: correction ? "application.status_corrected" : "application.status_changed",
      entityType: "application",
      entityId: applicationId,
      before: { status: current.status },
      after: { status },
    });

    // Passing to screening means the team has the Qualtrics response, and with
    // it the digital consent that precedes it. Interest alone proves neither:
    // someone can leave their name here and never open the questionnaire.
    if (status === "ACCEPTED_FOR_SCREENING") {
      await ensureDigitalConsent(tx, {
        studyId,
        participantId: current.participantId,
        participantCode: current.participantCode,
        enrollmentStatus: current.enrollmentStatus,
        actorId,
      });
    }

    const nextRecruitment = recruitmentStatusForApplication(status);
    if (nextRecruitment && nextRecruitment !== current.recruitmentStatus) {
      await tx
        .update(participants)
        .set({ recruitmentStatus: nextRecruitment })
        .where(eq(participants.id, current.participantId));

      await recordAuditEvent(tx, {
        studyId,
        actor: { type: "STAFF", id: actorId },
        action: "participant.recruitment_status_changed",
        entityType: "participant",
        entityId: current.participantId,
        before: { recruitmentStatus: current.recruitmentStatus },
        after: { recruitmentStatus: nextRecruitment },
        metadata: { via: "application", applicationId },
      });
    }
    return { participantId: current.participantId, participantCode: current.participantCode };
  }
}

/**
 * The team's evaluation outcome, recorded from the application card (D-155).
 *
 * The evaluation happens in Qualtrics; staff come to the card already knowing
 * whether the person continues. One transaction:
 *
 *   - the application moves to "Continúa" (ACCEPTED_FOR_SCREENING) or
 *     "No continúa" (NOT_PURSUED), audited like any triage move;
 *   - the eligibility result staff chose is recorded through the screening
 *     write (`recordEligibilityMoveIn`): ELIGIBLE, or INELIGIBLE with the
 *     reason, which is required, and its one-line note ("Otros, ¿cuál?").
 *
 * Nothing is decided here (rule 3): the outcome and the reason are what the
 * person picked. No email is sent: that is a separate button (D-156).
 */
export async function recordEvaluationDecision(params: {
  studyId: string;
  applicationId: string;
  actorId: string;
  status: EvaluationDecisionStatus;
  reasonId?: string | null;
  reasonNote?: string | null;
}): Promise<void> {
  const { studyId, applicationId, actorId, status } = params;
  const result = status === "ACCEPTED_FOR_SCREENING" ? "ELIGIBLE" : "INELIGIBLE";

  await getDb().transaction(async (tx) => {
    const { participantId } = await setApplicationStatusIn(tx, { studyId, applicationId, actorId, status });

    const [participant] = await tx
      .select({ eligibilityStatus: participants.eligibilityStatus })
      .from(participants)
      .where(eq(participants.id, participantId))
      .limit(1);
    // Already recorded (for example on the participant page): nothing to add.
    if (participant?.eligibilityStatus === result) return;

    await recordEligibilityMoveIn(tx, {
      studyId,
      participantId,
      actorId,
      result,
      reasonId: result === "INELIGIBLE" ? params.reasonId : null,
      reasonNote: result === "INELIGIBLE" ? params.reasonNote : null,
      via: "application_card",
    });
  });
}

async function findParticipantByEmail(
  executor: DbExecutor,
  studyId: string,
  emailNormalized: string,
): Promise<{ id: string; code: string } | null> {
  const [row] = await executor
    .select({ id: participants.id, code: participants.code })
    .from(participantContacts)
    .innerJoin(participants, eq(participants.id, participantContacts.participantId))
    .where(
      and(
        eq(participantContacts.studyId, studyId),
        eq(participantContacts.emailNormalized, emailNormalized),
      ),
    )
    .limit(1);
  return row ?? null;
}
