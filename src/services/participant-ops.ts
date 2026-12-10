import "server-only";
import { and, count, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { recordAuditEvent } from "@/audit/record";
import { cancelOpenActionsForParticipant, recordStudyEvent } from "./automation";
import { getDb, type DbExecutor } from "@/db/client";
import {
  cohorts,
  consentScopes,
  consents,
  eligibilityReasons,
  participantCohortAssignments,
  randomizations,
  studyArms,
  participantContacts,
  participants,
  screenings,
  type Consent,
  type Screening,
} from "@/db/schema";
import type { ParticipantSnapshot } from "@/domain/next-step";
import { SPAIN, isCountryCode, type ResidenceFilter } from "@/domain/residence";
import { isVisitStatus } from "@/domain/responsibility";
import {
  canTransitionConsent,
  DIGITAL_CONSENT_LABEL,
  PHYSICAL_CONSENT_LABEL,
  isConsentType,
  enrollmentStatusForConsent,
  scopesFor,
  validateScopes,
  type ConsentScope,
  type ConsentStatus,
  type ConsentType,
  type ScopeProblem,
} from "@/domain/consent";
import {
  REASON_CODE_PATTERN,
  validateReason,
  type EligibilityReason,
  type ReasonProblem,
} from "@/domain/eligibility-reason";
import {
  canTransitionEligibility,
  canTransitionEnrollment,
  type EligibilityStatus,
  type EnrollmentStatus,
} from "@/domain/participant-state";
import { normalizeEmail, type RecruitmentStatus } from "@/domain/recruitment";
import {
  canTransitionScreening,
  RECRUITMENT_STATUS_WHEN_SCHEDULED,
  type ScreeningStatus,
} from "@/domain/screening";

/**
 * Participant operations (Phase 2): screening and consent.
 *
 * Every write runs in one transaction with its audit rows. Nothing here decides
 * anything about a participant: eligibility results and consent decisions are
 * produced outside this application and recorded by staff. No screening answers,
 * scores or clinical notes are read or written — see
 * docs/research-data-boundaries.md.
 */

export class InvalidTransitionError extends Error {
  constructor(entity: string, from: string | null, to: string) {
    super(`Cannot move ${entity} from ${from ?? "none"} to ${to}`);
    this.name = "InvalidTransitionError";
  }
}

export class NotFoundError extends Error {
  constructor(entity: string, id: string) {
    super(`${entity} ${id} not found in this study`);
    this.name = "NotFoundError";
  }
}

/**
 * A determination was recorded without the reason it needs, or with one that
 * does not apply to it. Separate from InvalidTransitionError because the fix is
 * different: the staff member has to choose a reason, not a different outcome.
 */
/** A consent was asked to grant an authorization it cannot carry. */
export class ScopeError extends Error {
  readonly problem: ScopeProblem;
  constructor(problem: ScopeProblem) {
    super(problem);
    this.name = "ScopeError";
    this.problem = problem;
  }
}

export class ReasonError extends Error {
  readonly problem: ReasonProblem;
  constructor(problem: ReasonProblem) {
    super(problem);
    this.name = "ReasonError";
    this.problem = problem;
  }
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export interface ParticipantListRow {
  id: string;
  code: string;
  recruitmentStatus: RecruitmentStatus;
  eligibilityStatus: EligibilityStatus;
  enrollmentStatus: EnrollmentStatus | null;
  createdAt: Date;
  /** Only populated when the caller holds participants.contact.read. */
  fullName: string | null;
  email: string | null;
  phone: string | null;
  /** ISO 3166-1 alpha-2 (D-153). Contact data: null without participants.contact.read. */
  residenceCountry: string | null;
  /** Cohort and arm, for filtering and for the operational columns. */
  cohortId: string | null;
  cohortCode: string | null;
  armId: string | null;
  armCode: string | null;
  /** Everything `nextStep` needs, gathered in the same query. */
  snapshot: ParticipantSnapshot;
}

export interface ParticipantFilters {
  eligibility?: EligibilityStatus;
  enrollment?: EnrollmentStatus;
  cohortId?: string;
  armId?: string;
  /** Narrow to participants this staff member is responsible for. */
  responsibleUserId?: string;
  /**
   * Living in Spain, elsewhere, or not given (D-153). Country is contact data,
   * so callers pass it only when the viewer holds participants.contact.read.
   */
  residence?: ResidenceFilter;
  /** Archived people only (D-162). By default they are left out. */
  archived?: boolean;
}

/**
 * Participants in a study, newest first.
 *
 * As in Phase 1, contact columns are not selected at all unless the caller may
 * see them. Phase 4d adds the operational picture each row needs to show a next
 * step, gathered here as correlated subqueries rather than as one query per row
 * — a list of two hundred participants would otherwise issue two thousand.
 *
 * The subqueries read only STATUS, never content: which consent types are in
 * force, whether an allocation exists, the latest visit's status. No note, no
 * reason text and no contact field is touched by any of them.
 */
export async function listParticipants(
  studyId: string,
  options: ParticipantFilters & {
    includeContact: boolean;
    limit?: number;
  },
): Promise<ParticipantListRow[]> {
  const { includeContact, limit = 200 } = options;

  const conditions = [
    eq(participants.studyId, studyId),
    // Archived people (D-162) appear only when asked for.
    options.archived ? isNotNull(participants.archivedAt) : isNull(participants.archivedAt),
  ];
  if (options.eligibility) {
    conditions.push(eq(participants.eligibilityStatus, options.eligibility));
  }
  if (options.enrollment) {
    conditions.push(eq(participants.enrollmentStatus, options.enrollment));
  }
  if (options.cohortId) {
    conditions.push(sql`${participantCohortAssignments.cohortId} = ${options.cohortId}`);
  }
  if (options.armId) {
    conditions.push(sql`${randomizations.armId} = ${options.armId}`);
  }
  if (options.residence && includeContact) {
    conditions.push(residenceCondition(options.residence));
  }
  if (options.responsibleUserId) {
    conditions.push(sql`exists (
      select 1 from participant_responsibilities pr
      where pr.participant_id = ${participants.id}
        and pr.user_id = ${options.responsibleUserId}
        and pr.revoked_at is null
    )`);
  }

  const rows = await getDb()
    .select({
      id: participants.id,
      code: participants.code,
      recruitmentStatus: participants.recruitmentStatus,
      eligibilityStatus: participants.eligibilityStatus,
      enrollmentStatus: participants.enrollmentStatus,
      createdAt: participants.createdAt,
      fullName: includeContact ? participantContacts.fullName : sql<null>`null`,
      email: includeContact ? participantContacts.email : sql<null>`null`,
      phone: includeContact ? participantContacts.phone : sql<null>`null`,
      residenceCountry: includeContact ? participantContacts.residenceCountry : sql<null>`null`,
      cohortId: cohorts.id,
      cohortCode: cohorts.code,
      armId: studyArms.id,
      armCode: studyArms.code,
      requiresPhysicalConsent: studyArms.requiresPhysicalConsent,
      hasScreeningResult: sql<boolean>`exists (
        select 1 from screenings s
        where s.participant_id = ${participants.id} and s.result is not null
      )`,
      hasOpenScreening: sql<boolean>`exists (
        select 1 from screenings s
        where s.participant_id = ${participants.id} and s.status = 'SCHEDULED'
      )`,
      activeConsentTypes: sql<string[]>`coalesce((
        select array_agg(distinct c.consent_type::text) from consents c
        where c.participant_id = ${participants.id} and c.status = 'CONSENTED'
      ), '{}')`,
      initialVisitStatus: sql<string | null>`(
        select v.status::text from initial_visits v
        where v.participant_id = ${participants.id}
        order by v.created_at desc limit 1
      )`,
      hasInitialSessionResponsible: sql<boolean>`exists (
        select 1 from participant_responsibilities pr
        where pr.participant_id = ${participants.id}
          and pr.role = 'INITIAL_SESSION'
          and pr.revoked_at is null
      )`,
    })
    .from(participants)
    .leftJoin(participantContacts, eq(participantContacts.participantId, participants.id))
    .leftJoin(
      participantCohortAssignments,
      and(
        eq(participantCohortAssignments.participantId, participants.id),
        isNull(participantCohortAssignments.removedAt),
      ),
    )
    .leftJoin(cohorts, eq(cohorts.id, participantCohortAssignments.cohortId))
    .leftJoin(randomizations, eq(randomizations.participantId, participants.id))
    .leftJoin(studyArms, eq(studyArms.id, randomizations.armId))
    .where(and(...conditions))
    .orderBy(desc(participants.createdAt))
    .limit(limit);

  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    recruitmentStatus: r.recruitmentStatus,
    eligibilityStatus: r.eligibilityStatus,
    enrollmentStatus: r.enrollmentStatus,
    createdAt: r.createdAt,
    fullName: r.fullName,
    email: r.email,
    phone: r.phone,
    residenceCountry: r.residenceCountry,
    cohortId: r.cohortId,
    cohortCode: r.cohortCode,
    armId: r.armId,
    armCode: r.armCode,
    snapshot: {
      enrollmentStatus: r.enrollmentStatus,
      hasScreeningResult: Boolean(r.hasScreeningResult),
      hasOpenScreening: Boolean(r.hasOpenScreening),
      activeConsentTypes: (r.activeConsentTypes ?? []).filter(isConsentType),
      // Null until an allocation exists, which is what keeps `nextStep` from
      // asserting a physical consent is missing before anyone knows the arm.
      requiresPhysicalConsent: r.armId ? Boolean(r.requiresPhysicalConsent) : null,
      hasAllocation: Boolean(r.armId),
      hasCohort: Boolean(r.cohortId),
      initialVisitStatus: isVisitStatus(r.initialVisitStatus) ? r.initialVisitStatus : null,
      hasInitialSessionResponsible: Boolean(r.hasInitialSessionResponsible),
    },
  }));
}

export interface ParticipantDetail {
  participant: {
    id: string;
    code: string;
    recruitmentStatus: RecruitmentStatus;
    eligibilityStatus: EligibilityStatus;
    enrollmentStatus: EnrollmentStatus | null;
    createdAt: Date;
    /** D-162: set when the person is archived. */
    archivedAt: Date | null;
  };
  contact: {
    fullName: string | null;
    email: string | null;
    phone: string | null;
    /** ISO 3166-1 alpha-2 (D-153). */
    residenceCountry: string | null;
  } | null;
  screenings: Screening[];
  consents: Consent[];
}

export async function getParticipantDetail(
  studyId: string,
  participantId: string,
  options: { includeContact: boolean; includeScreening: boolean; includeConsent: boolean },
): Promise<ParticipantDetail | null> {
  const db = getDb();

  const [participant] = await db
    .select({
      id: participants.id,
      code: participants.code,
      recruitmentStatus: participants.recruitmentStatus,
      eligibilityStatus: participants.eligibilityStatus,
      enrollmentStatus: participants.enrollmentStatus,
      createdAt: participants.createdAt,
      archivedAt: participants.archivedAt,
    })
    .from(participants)
    .where(and(eq(participants.id, participantId), eq(participants.studyId, studyId)))
    .limit(1);

  if (!participant) return null;

  // Each sub-resource is gated by its own permission, so a viewer who may see a
  // participant but not their consent history simply gets an empty list.
  const [contact, screeningRows, consentRows] = await Promise.all([
    options.includeContact
      ? db
          .select({
            fullName: participantContacts.fullName,
            email: participantContacts.email,
            phone: participantContacts.phone,
            residenceCountry: participantContacts.residenceCountry,
          })
          .from(participantContacts)
          .where(eq(participantContacts.participantId, participantId))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    options.includeScreening
      ? db
          .select()
          .from(screenings)
          .where(eq(screenings.participantId, participantId))
          .orderBy(desc(screenings.createdAt))
      : Promise.resolve([] as Screening[]),
    options.includeConsent
      ? db
          .select()
          .from(consents)
          .where(eq(consents.participantId, participantId))
          .orderBy(desc(consents.createdAt))
      : Promise.resolve([] as Consent[]),
  ]);

  return { participant, contact, screenings: screeningRows, consents: consentRows };
}

/** Screenings that still need to happen, for the evaluation queue. */
export async function listOpenScreenings(
  studyId: string,
  options: { includeContact: boolean; limit?: number },
): Promise<
  {
    id: string;
    participantId: string;
    participantCode: string;
    status: ScreeningStatus;
    scheduledAt: Date | null;
    fullName: string | null;
  }[]
> {
  const rows = await getDb()
    .select({
      id: screenings.id,
      participantId: participants.id,
      participantCode: participants.code,
      status: screenings.status,
      scheduledAt: screenings.scheduledAt,
      fullName: options.includeContact ? participantContacts.fullName : sql<null>`null`,
    })
    .from(screenings)
    .innerJoin(participants, eq(participants.id, screenings.participantId))
    .leftJoin(participantContacts, eq(participantContacts.participantId, participants.id))
    .where(and(eq(screenings.studyId, studyId), eq(screenings.status, "SCHEDULED"), isNull(participants.archivedAt)))
    .orderBy(screenings.scheduledAt)
    .limit(options.limit ?? 100);

  return rows as Awaited<ReturnType<typeof listOpenScreenings>>;
}

export interface ParticipantOpsCounts {
  screeningPending: number;
  eligible: number;
  enrolled: number;
  /** Determinations staff parked for a second look. */
  reviewRequired: number;
  /** Eligible people with no allocation recorded — the funnel's usual bottleneck. */
  waitingForAllocation: number;
  /** Enrollment recorded as COMPLETED by staff: finished the programme. */
  completed: number;
}

/** Counts for the overview tiles. Each is a plain fact, not a derived judgement. */
export async function countParticipantOps(studyId: string): Promise<ParticipantOpsCounts> {
  const db = getDb();
  const [pending, eligible, enrolled, review, unallocated, completed] = await Promise.all([
    db
      .select({ n: count() })
      .from(screenings)
      .where(
        and(
          eq(screenings.studyId, studyId),
          eq(screenings.status, "SCHEDULED"),
          sql`not exists (select 1 from participants p where p.id = ${screenings.participantId} and p.archived_at is not null)`,
        ),
      ),
    db
      .select({ n: count() })
      .from(participants)
      .where(and(eq(participants.studyId, studyId), isNull(participants.archivedAt), eq(participants.eligibilityStatus, "ELIGIBLE"))),
    db
      .select({ n: count() })
      .from(participants)
      .where(
        and(
          eq(participants.studyId, studyId), isNull(participants.archivedAt),
          isNotNull(participants.enrollmentStatus),
          inArray(participants.enrollmentStatus, ["ENROLLED", "RANDOMIZED", "COHORT_ASSIGNED"]),
        ),
      ),
    db
      .select({ n: count() })
      .from(participants)
      .where(
        and(
          eq(participants.studyId, studyId), isNull(participants.archivedAt),
          eq(participants.eligibilityStatus, "REVIEW_REQUIRED"),
        ),
      ),
    db
      .select({ n: count() })
      .from(participants)
      .where(
        and(
          eq(participants.studyId, studyId), isNull(participants.archivedAt),
          eq(participants.eligibilityStatus, "ELIGIBLE"),
          sql`not exists (
            select 1 from randomizations r where r.participant_id = ${participants.id}
          )`,
        ),
      ),
    db
      .select({ n: count() })
      .from(participants)
      .where(and(eq(participants.studyId, studyId), isNull(participants.archivedAt), eq(participants.enrollmentStatus, "COMPLETED"))),
  ]);

  return {
    screeningPending: Number(pending[0]?.n ?? 0),
    eligible: Number(eligible[0]?.n ?? 0),
    enrolled: Number(enrolled[0]?.n ?? 0),
    reviewRequired: Number(review[0]?.n ?? 0),
    waitingForAllocation: Number(unallocated[0]?.n ?? 0),
    completed: Number(completed[0]?.n ?? 0),
  };
}

// ---------------------------------------------------------------------------
// Eligibility reasons (configuration)
// ---------------------------------------------------------------------------

/**
 * The study's configured reasons, active ones first in display order.
 *
 * Inactive reasons are still returned so an already-recorded determination can
 * render its reason's wording; `reasonsFor` in the domain filters them out of
 * the choices offered for a new one.
 */
export async function listEligibilityReasons(studyId: string): Promise<EligibilityReason[]> {
  const rows = await getDb()
    .select({
      id: eligibilityReasons.id,
      code: eligibilityReasons.code,
      category: eligibilityReasons.category,
      labelEs: eligibilityReasons.labelEs,
      labelEn: eligibilityReasons.labelEn,
      appliesTo: eligibilityReasons.appliesTo,
      position: eligibilityReasons.position,
      active: eligibilityReasons.active,
      requiresNote: eligibilityReasons.requiresNote,
    })
    .from(eligibilityReasons)
    .where(eq(eligibilityReasons.studyId, studyId))
    .orderBy(eligibilityReasons.position, eligibilityReasons.code);

  return rows as EligibilityReason[];
}

/**
 * Create or update one configured reason (D-155), audited. Reasons are never
 * deleted (an exclusion recorded against one must stay readable): `active:
 * false` retires one. There is no admin screen for this yet; the team's list
 * arrives through `scripts/seed-evaluation.ts`.
 */
export async function configureEligibilityReason(params: {
  studyId: string;
  actorId: string;
  code: string;
  category: EligibilityReason["category"];
  labelEs: string;
  appliesTo: EligibilityStatus[];
  position: number;
  active: boolean;
  requiresNote: boolean;
}): Promise<"created" | "updated" | "unchanged"> {
  const { studyId, actorId } = params;
  if (!REASON_CODE_PATTERN.test(params.code) || params.appliesTo.includes("ELIGIBLE") || params.appliesTo.includes("PENDING")) {
    throw new ReasonError("reasonNotApplicable");
  }
  return getDb().transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(eligibilityReasons)
      .where(and(eq(eligibilityReasons.studyId, studyId), eq(eligibilityReasons.code, params.code)))
      .limit(1);
    const next = {
      category: params.category,
      labelEs: params.labelEs,
      appliesTo: params.appliesTo,
      position: params.position,
      active: params.active,
      requiresNote: params.requiresNote,
    };
    if (!current) {
      const [created] = await tx
        .insert(eligibilityReasons)
        .values({ studyId, code: params.code, ...next })
        .returning({ id: eligibilityReasons.id });
      await recordAuditEvent(tx, {
        studyId,
        actor: { type: "STAFF", id: actorId },
        action: "eligibility_reason.created",
        entityType: "eligibility_reason",
        entityId: created.id,
        after: { code: params.code, ...next },
      });
      return "created";
    }
    const same =
      current.category === next.category &&
      current.labelEs === next.labelEs &&
      current.position === next.position &&
      current.active === next.active &&
      current.requiresNote === next.requiresNote &&
      current.appliesTo.join() === next.appliesTo.join();
    if (same) return "unchanged";
    await tx
      .update(eligibilityReasons)
      .set({ ...next, updatedAt: new Date() })
      .where(eq(eligibilityReasons.id, current.id));
    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "eligibility_reason.updated",
      entityType: "eligibility_reason",
      entityId: current.id,
      before: {
        category: current.category,
        labelEs: current.labelEs,
        appliesTo: current.appliesTo,
        position: current.position,
        active: current.active,
        requiresNote: current.requiresNote,
      },
      after: { code: params.code, ...next },
    });
    return "updated";
  });
}

/** One reason, scoped to the study and required to be active to be attachable. */
async function loadReason(
  executor: DbExecutor,
  studyId: string,
  reasonId: string,
): Promise<EligibilityReason | null> {
  const [row] = await executor
    .select({
      id: eligibilityReasons.id,
      code: eligibilityReasons.code,
      category: eligibilityReasons.category,
      labelEs: eligibilityReasons.labelEs,
      labelEn: eligibilityReasons.labelEn,
      appliesTo: eligibilityReasons.appliesTo,
      position: eligibilityReasons.position,
      active: eligibilityReasons.active,
      requiresNote: eligibilityReasons.requiresNote,
    })
    .from(eligibilityReasons)
    .where(
      and(
        eq(eligibilityReasons.id, reasonId),
        eq(eligibilityReasons.studyId, studyId),
        eq(eligibilityReasons.active, true),
      ),
    )
    .limit(1);

  return (row as EligibilityReason) ?? null;
}

/** The study's configured consent scopes, active ones plus retired ones. */
export async function listConsentScopes(studyId: string): Promise<ConsentScope[]> {
  const rows = await getDb()
    .select({
      id: consentScopes.id,
      code: consentScopes.code,
      labelEs: consentScopes.labelEs,
      labelEn: consentScopes.labelEn,
      consentType: consentScopes.consentType,
      position: consentScopes.position,
      active: consentScopes.active,
    })
    .from(consentScopes)
    .where(eq(consentScopes.studyId, studyId))
    .orderBy(consentScopes.position, consentScopes.code);

  return rows as ConsentScope[];
}

async function loadConsentScopes(
  executor: DbExecutor,
  studyId: string,
): Promise<ConsentScope[]> {
  const rows = await executor
    .select({
      id: consentScopes.id,
      code: consentScopes.code,
      labelEs: consentScopes.labelEs,
      labelEn: consentScopes.labelEn,
      consentType: consentScopes.consentType,
      position: consentScopes.position,
      active: consentScopes.active,
    })
    .from(consentScopes)
    .where(and(eq(consentScopes.studyId, studyId), eq(consentScopes.active, true)));

  return rows as ConsentScope[];
}

/** Wording for scope codes recorded on a consent, in configured order. */
export function describeScopes(
  scopes: readonly ConsentScope[],
  codes: readonly string[],
): string[] {
  const byCode = new Map(scopes.map((s) => [s.code, s]));
  return codes
    .map((c) => byCode.get(c))
    .filter((s): s is ConsentScope => Boolean(s))
    .sort((a, b) => a.position - b.position)
    .map((s) => s.labelEs);
}

/** Scopes offered when starting a consent of a given type. */
export function offeredScopes(
  scopes: readonly ConsentScope[],
  type: ConsentType,
): ConsentScope[] {
  return scopesFor(scopes, type);
}

// ---------------------------------------------------------------------------
// Screening writes
// ---------------------------------------------------------------------------

/**
 * Book a screening appointment. Also advances the participant's recruitment
 * status, in the same transaction, because scheduling is the event that makes
 * SCREENING_SCHEDULED true.
 */
export async function scheduleScreening(params: {
  studyId: string;
  participantId: string;
  actorId: string;
  scheduledAt: Date;
}): Promise<string> {
  const { studyId, participantId, actorId, scheduledAt } = params;

  return getDb().transaction(async (tx) => {
    const [participant] = await tx
      .select({ id: participants.id, code: participants.code, recruitmentStatus: participants.recruitmentStatus })
      .from(participants)
      .where(and(eq(participants.id, participantId), eq(participants.studyId, studyId)))
      .limit(1);
    if (!participant) throw new NotFoundError("participant", participantId);

    const [created] = await tx
      .insert(screenings)
      .values({ studyId, participantId, status: "SCHEDULED", scheduledAt, recordedBy: actorId })
      .returning({ id: screenings.id });

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "screening.scheduled",
      entityType: "screening",
      entityId: created.id,
      after: {
        participantCode: participant.code,
        status: "SCHEDULED",
        scheduledAt: scheduledAt.toISOString(),
      },
    });

    if (participant.recruitmentStatus !== RECRUITMENT_STATUS_WHEN_SCHEDULED) {
      await tx
        .update(participants)
        .set({ recruitmentStatus: RECRUITMENT_STATUS_WHEN_SCHEDULED })
        .where(eq(participants.id, participantId));

      await recordAuditEvent(tx, {
        studyId,
        actor: { type: "STAFF", id: actorId },
        action: "participant.recruitment_status_changed",
        entityType: "participant",
        entityId: participantId,
        before: { recruitmentStatus: participant.recruitmentStatus },
        after: { recruitmentStatus: RECRUITMENT_STATUS_WHEN_SCHEDULED },
        metadata: { via: "screening", screeningId: created.id },
      });
    }

    // Anchored on the appointment, so "the day before the screening" is a rule
    // a study can configure without this code knowing when that is.
    await recordStudyEvent(tx, {
      studyId,
      eventType: "SCREENING_SCHEDULED",
      subject: { kind: "PARTICIPANT", id: participantId },
      anchorAt: scheduledAt,
      metadata: { participantCode: participant.code },
    });

    return created.id;
  });
}

/**
 * Record the outcome of a screening.
 *
 * `result` is an eligibility determination made elsewhere and typed in by staff.
 * It is copied onto the participant so the funnel is queryable, and both writes
 * plus both audit rows happen in one transaction. PENDING is not accepted as a
 * result: "not determined" is expressed by leaving the screening incomplete.
 */
export async function completeScreening(params: CompleteScreeningParams): Promise<void> {
  await getDb().transaction((tx) => completeScreeningIn(tx, params));
}

interface CompleteScreeningParams {
  studyId: string;
  screeningId: string;
  actorId: string;
  result: Exclude<EligibilityStatus, "PENDING">;
  externalRecordId?: string | null;
  completedAt?: Date;
  /** Required for INELIGIBLE and REVIEW_REQUIRED; refused for ELIGIBLE. */
  reasonId?: string | null;
  /** One line of operational context, at most 280 characters (D-030). */
  reasonNote?: string | null;
}

async function completeScreeningIn(tx: DbExecutor, params: CompleteScreeningParams): Promise<void> {
  const { studyId, screeningId, actorId, result, externalRecordId, completedAt } = params;
  const reasonId = params.reasonId?.trim() || null;
  const reasonNote = params.reasonNote?.trim() || null;

  const [current] = await tx
    .select({
      id: screenings.id,
      status: screenings.status,
      participantId: screenings.participantId,
      participantCode: participants.code,
      eligibilityStatus: participants.eligibilityStatus,
    })
    .from(screenings)
    .innerJoin(participants, eq(participants.id, screenings.participantId))
    .where(and(eq(screenings.id, screeningId), eq(screenings.studyId, studyId)))
    .limit(1);

  if (!current) throw new NotFoundError("screening", screeningId);
  if (!canTransitionScreening(current.status, "COMPLETED")) {
    throw new InvalidTransitionError("screening", current.status, "COMPLETED");
  }
  if (!canTransitionEligibility(current.eligibilityStatus, result)) {
    throw new InvalidTransitionError("eligibility", current.eligibilityStatus, result);
  }

  // Resolve the reason inside the transaction so a reason deactivated a
  // moment ago cannot be attached, and so a reason belonging to another study
  // is a not-found rather than a silent cross-study write.
  const reason = reasonId ? await loadReason(tx, studyId, reasonId) : null;
  if (reasonId && !reason) throw new NotFoundError("eligibility reason", reasonId);

  const problem = validateReason({ status: result, reason, note: reasonNote });
  if (problem) throw new ReasonError(problem);

  const when = completedAt ?? new Date();

  await tx
    .update(screenings)
    .set({
      status: "COMPLETED",
      completedAt: when,
      result,
      externalRecordId: externalRecordId?.trim() || null,
      reasonId: reason?.id ?? null,
      reasonNote: reason ? reasonNote : null,
      recordedBy: actorId,
    })
    .where(eq(screenings.id, screeningId));

  await recordAuditEvent(tx, {
    studyId,
    actor: { type: "STAFF", id: actorId },
    action: "screening.completed",
    entityType: "screening",
    entityId: screeningId,
    before: { status: current.status },
    // The external reference is recorded; no screening content ever is.
    after: {
      status: "COMPLETED",
      result,
      completedAt: when.toISOString(),
      externalRecordId: externalRecordId?.trim() || null,
      // The reason's code and CONSORT category, which are configuration, are
      // safe to snapshot. The note's CONTENT deliberately is not: it is the
      // one free-text field near a determination (D-030), and copying it into
      // an append-only log would make it impossible to erase. Whether a note
      // exists is recorded, so its presence is still auditable.
      reasonCode: reason?.code ?? null,
      reasonCategory: reason?.category ?? null,
      hasReasonNote: Boolean(reason && reasonNote),
    },
  });

  await tx
    .update(participants)
    .set({ eligibilityStatus: result })
    .where(eq(participants.id, current.participantId));

  await recordAuditEvent(tx, {
    studyId,
    actor: { type: "STAFF", id: actorId },
    action: "participant.eligibility_changed",
    entityType: "participant",
    entityId: current.participantId,
    before: { eligibilityStatus: current.eligibilityStatus },
    after: { eligibilityStatus: result, participantCode: current.participantCode },
    metadata: {
      via: "screening",
      screeningId,
      reasonCode: reason?.code ?? null,
      reasonCategory: reason?.category ?? null,
    },
  });

  // Two events, because they are two different things a rule may want. The
  // RESULT is deliberately absent from both: a rule can act on the fact that
  // a determination was made without this log ever carrying what it was
  // (CLAUDE.md rule 3).
  await recordStudyEvent(tx, {
    studyId,
    eventType: "SCREENING_COMPLETED",
    subject: { kind: "PARTICIPANT", id: current.participantId },
    metadata: { participantCode: current.participantCode },
  });
  await recordStudyEvent(tx, {
    studyId,
    eventType: "ELIGIBILITY_DETERMINED",
    subject: { kind: "PARTICIPANT", id: current.participantId },
    metadata: { participantCode: current.participantCode },
  });
}

/**
 * Move a participant to an eligibility column on the board (D-141). The
 * determination is still made elsewhere; this records it, through the same
 * write as a screening result. Someone with no screening open gets one made
 * here for the purpose, in the same transaction, so a refused reason leaves
 * nothing behind.
 */
export async function recordEligibilityMove(params: {
  studyId: string;
  participantId: string;
  actorId: string;
  result: Exclude<EligibilityStatus, "PENDING">;
  reasonId?: string | null;
  reasonNote?: string | null;
}): Promise<void> {
  await getDb().transaction((tx) => recordEligibilityMoveIn(tx, params));
}

/** `recordEligibilityMove` inside a caller's transaction (D-155's evaluation write). */
export async function recordEligibilityMoveIn(
  tx: DbExecutor,
  params: {
    studyId: string;
    participantId: string;
    actorId: string;
    result: Exclude<EligibilityStatus, "PENDING">;
    reasonId?: string | null;
    reasonNote?: string | null;
    via?: string;
  },
): Promise<void> {
  const { studyId, participantId, actorId, result, reasonId, reasonNote } = params;
  {
    const [participant] = await tx
      .select({ code: participants.code })
      .from(participants)
      .where(and(eq(participants.id, participantId), eq(participants.studyId, studyId)))
      .limit(1);
    if (!participant) throw new NotFoundError("participant", participantId);

    const [open] = await tx
      .select({ id: screenings.id })
      .from(screenings)
      .where(and(eq(screenings.participantId, participantId), eq(screenings.status, "SCHEDULED")))
      .orderBy(desc(screenings.createdAt))
      .limit(1);

    let screeningId = open?.id;
    if (!screeningId) {
      const [created] = await tx
        .insert(screenings)
        .values({ studyId, participantId, status: "SCHEDULED", recordedBy: actorId })
        .returning({ id: screenings.id });
      screeningId = created.id;

      await recordAuditEvent(tx, {
        studyId,
        actor: { type: "STAFF", id: actorId },
        action: "screening.scheduled",
        entityType: "screening",
        entityId: screeningId,
        after: { participantCode: participant.code, status: "SCHEDULED", scheduledAt: null },
        metadata: { via: params.via ?? "participants_board" },
      });
    }

    await completeScreeningIn(tx, { studyId, screeningId, actorId, result, reasonId, reasonNote });
  }
}

/** Close a scheduled screening that did not produce a result. */
export async function closeScreening(params: {
  studyId: string;
  screeningId: string;
  actorId: string;
  status: Extract<ScreeningStatus, "NO_SHOW" | "CANCELLED">;
}): Promise<void> {
  const { studyId, screeningId, actorId, status } = params;

  await getDb().transaction(async (tx) => {
    const [current] = await tx
      .select({ id: screenings.id, status: screenings.status })
      .from(screenings)
      .where(and(eq(screenings.id, screeningId), eq(screenings.studyId, studyId)))
      .limit(1);

    if (!current) throw new NotFoundError("screening", screeningId);
    if (!canTransitionScreening(current.status, status)) {
      throw new InvalidTransitionError("screening", current.status, status);
    }

    await tx.update(screenings).set({ status, recordedBy: actorId }).where(eq(screenings.id, screeningId));

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "screening.closed",
      entityType: "screening",
      entityId: screeningId,
      before: { status: current.status },
      after: { status },
    });
  });
}

/**
 * Attach the missing reason to a completed exclusion (2026-11-10, D-150).
 *
 * Exclusions recorded before migration 0007 could be saved without a reason;
 * the flow summary counts them apart ("1 exclusion has no recorded reason")
 * because it groups exclusions by reason. Re-recording the result can't fix
 * that: it makes a new screening and leaves the old one as it was. This fills
 * the gap on the screening itself.
 *
 * It only fills a gap: it refuses a screening that already has a reason, and
 * one that isn't a completed INELIGIBLE or REVIEW_REQUIRED result. The result
 * itself is unchanged; the same reason rules apply as when it was recorded.
 */
export async function completeExclusionReason(params: {
  studyId: string;
  screeningId: string;
  actorId: string;
  reasonId: string;
  reasonNote?: string | null;
}): Promise<void> {
  const { studyId, screeningId, actorId } = params;
  const reasonNote = params.reasonNote?.trim() || null;

  await getDb().transaction(async (tx) => {
    const [current] = await tx
      .select({
        id: screenings.id,
        status: screenings.status,
        result: screenings.result,
        reasonId: screenings.reasonId,
        participantCode: participants.code,
      })
      .from(screenings)
      .innerJoin(participants, eq(participants.id, screenings.participantId))
      .where(and(eq(screenings.id, screeningId), eq(screenings.studyId, studyId)))
      .limit(1);

    if (!current) throw new NotFoundError("screening", screeningId);
    if (
      current.status !== "COMPLETED" ||
      current.reasonId !== null ||
      (current.result !== "INELIGIBLE" && current.result !== "REVIEW_REQUIRED")
    ) {
      throw new InvalidTransitionError("screening reason", current.reasonId ? "SET" : "NOT_APPLICABLE", "SET");
    }

    const reason = await loadReason(tx, studyId, params.reasonId);
    if (!reason) throw new NotFoundError("eligibility reason", params.reasonId);
    const problem = validateReason({ status: current.result, reason, note: reasonNote });
    if (problem) throw new ReasonError(problem);

    await tx
      .update(screenings)
      .set({ reasonId: reason.id, reasonNote })
      .where(eq(screenings.id, screeningId));

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "screening.reason_completed",
      entityType: "screening",
      entityId: screeningId,
      before: { reasonCode: null },
      // As in screening.completed: the reason's code and category are
      // configuration and safe to snapshot; the note's content never is.
      after: {
        participantCode: current.participantCode,
        result: current.result,
        reasonCode: reason.code,
        reasonCategory: reason.category,
        hasReasonNote: Boolean(reasonNote),
      },
    });
  });
}

// ---------------------------------------------------------------------------
// Consent writes
// ---------------------------------------------------------------------------

/**
 * Write down the digital consent, which the person accepted in Qualtrics before
 * applying (D-139). Nobody on the team records it: this runs inside the
 * transaction of the moment the Hub knows a Qualtrics response exists, and
 * `decided_at` is when it was recorded here, not when it was accepted there.
 *
 * It enrols the participant, as any consent does, and returns the enrollment
 * status that results. A row with an outcome is left alone: above all a
 * WITHDRAWN one, which this must never quietly turn back into a consent.
 */
export async function ensureDigitalConsent(
  tx: DbExecutor,
  params: {
    studyId: string;
    participantId: string;
    participantCode: string;
    enrollmentStatus: EnrollmentStatus | null;
    actorId: string;
  },
): Promise<EnrollmentStatus | null> {
  const { studyId, participantId, participantCode, enrollmentStatus, actorId } = params;

  const rows = await tx
    .select({ id: consents.id, status: consents.status })
    .from(consents)
    .where(and(eq(consents.participantId, participantId), eq(consents.consentType, "DIGITAL")));
  const pending = rows.find((r) => r.status === "PENDING");
  if (rows.length > 0 && !pending) return enrollmentStatus;

  const decidedAt = new Date();
  let consentId = pending?.id;
  if (consentId) {
    await tx
      .update(consents)
      .set({ status: "CONSENTED", decidedAt, recordedBy: actorId })
      .where(eq(consents.id, consentId));
  } else {
    const [created] = await tx
      .insert(consents)
      .values({
        studyId,
        participantId,
        consentType: "DIGITAL",
        status: "CONSENTED",
        versionLabel: DIGITAL_CONSENT_LABEL,
        decidedAt,
        recordedBy: actorId,
      })
      .returning({ id: consents.id });
    consentId = created.id;
  }

  await recordAuditEvent(tx, {
    studyId,
    actor: { type: "STAFF", id: actorId },
    action: "consent.digital_recorded",
    entityType: "consent",
    entityId: consentId,
    before: { status: pending ? "PENDING" : null },
    after: { status: "CONSENTED", consentType: "DIGITAL", participantCode },
  });
  await recordStudyEvent(tx, {
    studyId,
    eventType: "CONSENT_RECORDED",
    subject: { kind: "PARTICIPANT", id: participantId },
    metadata: { participantCode },
  });

  // Null has no transition to ENROLLED because it used to pass through a
  // consent process the team opened by hand. There is no such step any more.
  if (enrollmentStatus !== null && !canTransitionEnrollment(enrollmentStatus, "ENROLLED")) {
    return enrollmentStatus;
  }
  await tx.update(participants).set({ enrollmentStatus: "ENROLLED" }).where(eq(participants.id, participantId));
  await recordAuditEvent(tx, {
    studyId,
    actor: { type: "STAFF", id: actorId },
    action: "participant.enrollment_changed",
    entityType: "participant",
    entityId: participantId,
    before: { enrollmentStatus },
    after: { enrollmentStatus: "ENROLLED", participantCode },
    metadata: { via: "consent", consentId },
  });
  return "ENROLLED";
}

/**
 * The physical consent as one tick (D-139). The signed paper lives in the
 * approved system; this says it exists, and which configured authorizations it
 * grants. Those are recorded with the tick and not edited afterwards.
 *
 * `signed: false` is for a tick made by mistake, and voids the row. It does not
 * record a withdrawal: the person did nothing. A real withdrawal stays its own
 * explicit act, `recordConsentDecision`.
 */
export async function setPhysicalConsent(params: {
  studyId: string;
  participantId: string;
  actorId: string;
  signed: boolean;
  grantedScopes?: readonly string[];
}): Promise<void> {
  const { studyId, participantId, actorId, signed } = params;
  const grantedScopes = [...new Set(params.grantedScopes ?? [])];

  await getDb().transaction(async (tx) => {
    const [participant] = await tx
      .select({ code: participants.code })
      .from(participants)
      .where(and(eq(participants.id, participantId), eq(participants.studyId, studyId)))
      .limit(1);
    if (!participant) throw new NotFoundError("participant", participantId);

    const open = await tx
      .select({ id: consents.id, status: consents.status })
      .from(consents)
      .where(
        and(
          eq(consents.participantId, participantId),
          eq(consents.consentType, "PHYSICAL"),
          inArray(consents.status, ["PENDING", "CONSENTED"]),
        ),
      );
    const consented = open.find((c) => c.status === "CONSENTED");
    const pending = open.find((c) => c.status === "PENDING");

    if (!signed) {
      if (!consented) return;
      await tx.update(consents).set({ status: "VOIDED", recordedBy: actorId }).where(eq(consents.id, consented.id));
      await recordAuditEvent(tx, {
        studyId,
        actor: { type: "STAFF", id: actorId },
        action: "consent.voided",
        entityType: "consent",
        entityId: consented.id,
        before: { status: "CONSENTED" },
        after: { status: "VOIDED", participantCode: participant.code },
      });
      return;
    }

    if (consented) return;

    // Scope membership is verified here rather than by a constraint: a CHECK
    // may not contain a subquery, so the database can only guarantee the SHAPE
    // of the array. Reading the configuration inside the transaction also means
    // a scope deactivated a moment ago cannot still be granted.
    if (grantedScopes.length > 0) {
      const configured = await loadConsentScopes(tx, studyId);
      const problem = validateScopes({ type: "PHYSICAL", granted: grantedScopes, configured });
      if (problem) throw new ScopeError(problem);
    }

    const decidedAt = new Date();
    let consentId = pending?.id;
    if (consentId) {
      await tx
        .update(consents)
        .set({ status: "CONSENTED", grantedScopes, decidedAt, recordedBy: actorId })
        .where(eq(consents.id, consentId));
    } else {
      const [created] = await tx
        .insert(consents)
        .values({
          studyId,
          participantId,
          consentType: "PHYSICAL",
          status: "CONSENTED",
          grantedScopes,
          versionLabel: PHYSICAL_CONSENT_LABEL,
          decidedAt,
          recordedBy: actorId,
        })
        .returning({ id: consents.id });
      consentId = created.id;
    }

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "consent.physical_recorded",
      entityType: "consent",
      entityId: consentId,
      before: { status: pending ? "PENDING" : null },
      // Scope CODES are configuration, so snapshotting them is safe and makes
      // "what did this person agree to, and when" answerable from the log.
      after: { status: "CONSENTED", consentType: "PHYSICAL", grantedScopes, participantCode: participant.code },
    });
    await recordStudyEvent(tx, {
      studyId,
      eventType: "CONSENT_RECORDED",
      subject: { kind: "PARTICIPANT", id: participantId },
      metadata: { participantCode: participant.code },
    });
  });
}

/** The physical consent in force for each of these participants, if any. */
export async function listPhysicalConsents(
  studyId: string,
  participantIds: readonly string[],
): Promise<Map<string, Consent>> {
  if (participantIds.length === 0) return new Map();
  const rows = await getDb()
    .select()
    .from(consents)
    .where(
      and(
        eq(consents.studyId, studyId),
        eq(consents.consentType, "PHYSICAL"),
        eq(consents.status, "CONSENTED"),
        inArray(consents.participantId, [...participantIds]),
      ),
    );
  return new Map(rows.map((r) => [r.participantId, r]));
}

/**
 * Record a consent decision. Consenting enrolls the participant in the same
 * transaction; declining or withdrawing does not automatically un-enrol anyone,
 * because that is a separate decision a person has to make deliberately.
 */
export async function recordConsentDecision(params: {
  studyId: string;
  consentId: string;
  actorId: string;
  status: Extract<ConsentStatus, "CONSENTED" | "DECLINED" | "WITHDRAWN">;
  externalRecordId?: string | null;
}): Promise<void> {
  const { studyId, consentId, actorId, status, externalRecordId } = params;

  await getDb().transaction(async (tx) => {
    const [current] = await tx
      .select({
        id: consents.id,
        status: consents.status,
        participantId: consents.participantId,
        participantCode: participants.code,
        enrollmentStatus: participants.enrollmentStatus,
      })
      .from(consents)
      .innerJoin(participants, eq(participants.id, consents.participantId))
      .where(and(eq(consents.id, consentId), eq(consents.studyId, studyId)))
      .limit(1);

    if (!current) throw new NotFoundError("consent", consentId);
    if (!canTransitionConsent(current.status, status)) {
      throw new InvalidTransitionError("consent", current.status, status);
    }

    await tx
      .update(consents)
      .set({
        status,
        decidedAt: new Date(),
        externalRecordId: externalRecordId?.trim() || null,
        recordedBy: actorId,
      })
      .where(eq(consents.id, consentId));

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "consent.decision_recorded",
      entityType: "consent",
      entityId: consentId,
      before: { status: current.status },
      after: { status, externalRecordId: externalRecordId?.trim() || null },
    });

    const nextEnrollment = enrollmentStatusForConsent(status);
    if (
      nextEnrollment &&
      canTransitionEnrollment(current.enrollmentStatus, nextEnrollment)
    ) {
      await tx
        .update(participants)
        .set({ enrollmentStatus: nextEnrollment })
        .where(eq(participants.id, current.participantId));

      await recordAuditEvent(tx, {
        studyId,
        actor: { type: "STAFF", id: actorId },
        action: "participant.enrollment_changed",
        entityType: "participant",
        entityId: current.participantId,
        before: { enrollmentStatus: current.enrollmentStatus },
        after: { enrollmentStatus: nextEnrollment, participantCode: current.participantCode },
        metadata: { via: "consent", consentId },
      });
    }

    // That a decision was recorded, never which one and never what it granted.
    await recordStudyEvent(tx, {
      studyId,
      eventType: "CONSENT_RECORDED",
      subject: { kind: "PARTICIPANT", id: current.participantId },
      metadata: { participantCode: current.participantCode },
    });
  });
}

/**
 * Move a participant along the enrollment pipeline directly (withdraw, complete).
 * Phase 2 exposes only the transitions it owns; RANDOMIZED and COHORT_ASSIGNED
 * belong to Phase 3.
 */
export async function setEnrollmentStatus(params: {
  studyId: string;
  participantId: string;
  actorId: string;
  status: Extract<EnrollmentStatus, "WITHDRAWN" | "COMPLETED">;
}): Promise<void> {
  const { studyId, participantId, actorId, status } = params;

  await getDb().transaction(async (tx) => {
    const [current] = await tx
      .select({ id: participants.id, code: participants.code, enrollmentStatus: participants.enrollmentStatus })
      .from(participants)
      .where(and(eq(participants.id, participantId), eq(participants.studyId, studyId)))
      .limit(1);

    if (!current) throw new NotFoundError("participant", participantId);
    if (!canTransitionEnrollment(current.enrollmentStatus, status)) {
      throw new InvalidTransitionError("enrollment", current.enrollmentStatus, status);
    }

    await tx
      .update(participants)
      .set({ enrollmentStatus: status })
      .where(eq(participants.id, participantId));

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "participant.enrollment_changed",
      entityType: "participant",
      entityId: participantId,
      before: { enrollmentStatus: current.enrollmentStatus },
      after: { enrollmentStatus: status, participantCode: current.code },
    });

    // A withdrawal cancels every action still planned for this person. Nothing
    // prepared after this point can be about them (docs/automations.md).
    await recordStudyEvent(tx, {
      studyId,
      eventType: status === "WITHDRAWN" ? "PARTICIPANT_WITHDRAWN" : "PARTICIPANT_COMPLETED",
      subject: { kind: "PARTICIPANT", id: participantId },
      metadata: { participantCode: current.code },
    });
  });
}

/**
 * Archive a participant, or bring them back (D-162) — for demo accounts, test
 * entries and anyone else the team wants out of the way. One transaction:
 *
 * - Archiving takes them out of their current cohort (the same historical
 *   `removedAt` as "Quitar de la cohorte", audited as such) and cancels every
 *   action still planned for them, so nothing is sent about them afterwards.
 * - It deletes nothing: their consents, screenings, allocation and audit trail
 *   stay as they are, and every list simply leaves them out.
 * - Unarchiving clears the flag only. They are not put back in a cohort and
 *   cancelled actions stay cancelled; a person does that again if needed.
 */
export async function setParticipantArchived(params: {
  studyId: string;
  participantId: string;
  actorId: string;
  archived: boolean;
}): Promise<void> {
  const { studyId, participantId, actorId, archived } = params;

  await getDb().transaction(async (tx) => {
    const [current] = await tx
      .select({ code: participants.code, archivedAt: participants.archivedAt })
      .from(participants)
      .where(and(eq(participants.id, participantId), eq(participants.studyId, studyId)))
      .limit(1);
    if (!current) throw new NotFoundError("participant", participantId);
    if (Boolean(current.archivedAt) === archived) return;

    const now = new Date();
    let removedFromCohortId: string | null = null;
    let cancelledActions = 0;

    if (archived) {
      const [assignment] = await tx
        .select({ id: participantCohortAssignments.id, cohortId: participantCohortAssignments.cohortId })
        .from(participantCohortAssignments)
        .where(
          and(
            eq(participantCohortAssignments.participantId, participantId),
            eq(participantCohortAssignments.studyId, studyId),
            isNull(participantCohortAssignments.removedAt),
          ),
        )
        .limit(1);
      if (assignment) {
        await tx
          .update(participantCohortAssignments)
          .set({ removedAt: now, removedBy: actorId })
          .where(eq(participantCohortAssignments.id, assignment.id));
        await recordAuditEvent(tx, {
          studyId,
          actor: { type: "STAFF", id: actorId },
          action: "cohort_assignment.removed",
          entityType: "participant_cohort_assignment",
          entityId: assignment.id,
          before: { cohortId: assignment.cohortId, active: true },
          after: { active: false, reason: "participant_archived" },
        });
        removedFromCohortId = assignment.cohortId;
      }
      cancelledActions = await cancelOpenActionsForParticipant(tx, studyId, participantId);
    }

    await tx
      .update(participants)
      .set({ archivedAt: archived ? now : null, archivedBy: archived ? actorId : null, updatedAt: now })
      .where(eq(participants.id, participantId));

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: archived ? "participant.archived" : "participant.unarchived",
      entityType: "participant",
      entityId: participantId,
      before: { archived: Boolean(current.archivedAt) },
      after: { archived, participantCode: current.code, removedFromCohortId, cancelledActions },
    });
  });
}

/**
 * Set a participant's full name directly from the staff UI (2026-09-19
 * request: "bring back the ability to add names to the participants for the
 * demo"). Every DEMO_APPLICANTS row the seed script creates already carries
 * a synthetic name; this exists for the case a staff member adds or
 * corrects one by hand mid-demo, without re-running the seed. Category A
 * contact data (docs/research-data-boundaries.md) — same table, same
 * permission (`participants.contact.read`/`.manage`) as every other contact
 * field, not a new kind of data.
 *
 * `upsert` because a participant created without a contact row at all (no
 * application, e.g. a future manual-add path) would otherwise have nowhere
 * for this to land.
 */
export async function setParticipantContactName(params: {
  studyId: string;
  participantId: string;
  actorId: string;
  fullName: string | null;
}): Promise<void> {
  const { studyId, participantId, actorId, fullName } = params;

  await getDb().transaction(async (tx) => {
    const [participant] = await tx
      .select({ id: participants.id, code: participants.code })
      .from(participants)
      .where(and(eq(participants.id, participantId), eq(participants.studyId, studyId)))
      .limit(1);
    if (!participant) throw new NotFoundError("participant", participantId);

    const [existing] = await tx
      .select({ fullName: participantContacts.fullName })
      .from(participantContacts)
      .where(eq(participantContacts.participantId, participantId))
      .limit(1);

    if (existing) {
      await tx
        .update(participantContacts)
        .set({ fullName, updatedAt: new Date() })
        .where(eq(participantContacts.participantId, participantId));
    } else {
      await tx.insert(participantContacts).values({ participantId, studyId, fullName });
    }

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "participant.contact_name_set",
      entityType: "participant",
      entityId: participantId,
      before: { fullName: existing?.fullName ?? null },
      after: { fullName, participantCode: participant.code },
    });
  });
}

/**
 * A study already has a different participant using this normalized email
 * (docs/research-data-boundaries.md's D-013 duplicate-detection key). Caught
 * at the application layer so an edit fails with a clear message instead of
 * the partial unique index (`participant_contacts_email_unique`) surfacing
 * as a raw constraint violation.
 */
export class DuplicateContactEmailError extends Error {
  constructor() {
    super("A participant in this study already uses this email");
    this.name = "DuplicateContactEmailError";
  }
}

/**
 * Set a participant's email directly from the staff UI (2026-09-20
 * request: "I need to be able to edit the person name, email and phone...
 * we do need to know who is the participant... in case we need to reach
 * out directly"). Same upsert shape as `setParticipantContactName`, plus
 * the email-specific normalization and duplicate check every OTHER path
 * that writes an email already goes through.
 */
export async function setParticipantContactEmail(params: {
  studyId: string;
  participantId: string;
  actorId: string;
  email: string | null;
}): Promise<void> {
  const { studyId, participantId, actorId, email } = params;
  const emailNormalized = email ? normalizeEmail(email) : null;

  await getDb().transaction(async (tx) => {
    const [participant] = await tx
      .select({ id: participants.id, code: participants.code })
      .from(participants)
      .where(and(eq(participants.id, participantId), eq(participants.studyId, studyId)))
      .limit(1);
    if (!participant) throw new NotFoundError("participant", participantId);

    if (emailNormalized) {
      const [conflict] = await tx
        .select({ participantId: participantContacts.participantId })
        .from(participantContacts)
        .where(
          and(
            eq(participantContacts.studyId, studyId),
            eq(participantContacts.emailNormalized, emailNormalized),
          ),
        )
        .limit(1);
      if (conflict && conflict.participantId !== participantId) throw new DuplicateContactEmailError();
    }

    const [existing] = await tx
      .select({ email: participantContacts.email })
      .from(participantContacts)
      .where(eq(participantContacts.participantId, participantId))
      .limit(1);

    if (existing) {
      await tx
        .update(participantContacts)
        .set({ email, emailNormalized, updatedAt: new Date() })
        .where(eq(participantContacts.participantId, participantId));
    } else {
      await tx.insert(participantContacts).values({ participantId, studyId, email, emailNormalized });
    }

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "participant.contact_email_set",
      entityType: "participant",
      entityId: participantId,
      before: { email: existing?.email ?? null },
      after: { email, participantCode: participant.code },
    });
  });
}

/**
 * Set a participant's phone directly from the staff UI — see
 * `setParticipantContactEmail`'s doc comment for the request this answers.
 * No normalization: phone formats vary too much across countries/providers
 * to canonicalize safely, and nothing keys off it for deduplication the way
 * email does.
 */
export async function setParticipantContactPhone(params: {
  studyId: string;
  participantId: string;
  actorId: string;
  phone: string | null;
}): Promise<void> {
  const { studyId, participantId, actorId, phone } = params;

  await getDb().transaction(async (tx) => {
    const [participant] = await tx
      .select({ id: participants.id, code: participants.code })
      .from(participants)
      .where(and(eq(participants.id, participantId), eq(participants.studyId, studyId)))
      .limit(1);
    if (!participant) throw new NotFoundError("participant", participantId);

    const [existing] = await tx
      .select({ phone: participantContacts.phone })
      .from(participantContacts)
      .where(eq(participantContacts.participantId, participantId))
      .limit(1);

    if (existing) {
      await tx
        .update(participantContacts)
        .set({ phone, updatedAt: new Date() })
        .where(eq(participantContacts.participantId, participantId));
    } else {
      await tx.insert(participantContacts).values({ participantId, studyId, phone });
    }

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "participant.contact_phone_set",
      entityType: "participant",
      entityId: participantId,
      before: { phone: existing?.phone ?? null },
      after: { phone, participantCode: participant.code },
    });
  });
}

/**
 * Set (or clear) a participant's country of residence from the staff UI
 * (D-153): applications from before the form asked for it are completed by
 * hand. Audited with the code, like the other contact fields.
 */
export async function setParticipantResidenceCountry(params: {
  studyId: string;
  participantId: string;
  actorId: string;
  residenceCountry: string | null;
}): Promise<void> {
  const { studyId, participantId, actorId, residenceCountry } = params;
  if (residenceCountry !== null && !isCountryCode(residenceCountry)) {
    throw new Error(`Not a country code: ${residenceCountry}`);
  }

  await getDb().transaction(async (tx) => {
    const [participant] = await tx
      .select({ id: participants.id, code: participants.code })
      .from(participants)
      .where(and(eq(participants.id, participantId), eq(participants.studyId, studyId)))
      .limit(1);
    if (!participant) throw new NotFoundError("participant", participantId);

    const [existing] = await tx
      .select({ residenceCountry: participantContacts.residenceCountry })
      .from(participantContacts)
      .where(eq(participantContacts.participantId, participantId))
      .limit(1);

    if (existing) {
      await tx
        .update(participantContacts)
        .set({ residenceCountry, updatedAt: new Date() })
        .where(eq(participantContacts.participantId, participantId));
    } else {
      await tx.insert(participantContacts).values({ participantId, studyId, residenceCountry });
    }

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "participant.residence_country_set",
      entityType: "participant",
      entityId: participantId,
      before: { residenceCountry: existing?.residenceCountry ?? null },
      after: { residenceCountry, participantCode: participant.code },
    });
  });
}

/** The SQL for the Spain / elsewhere / not given filter (D-153). */
export function residenceCondition(filter: ResidenceFilter): SQL {
  if (filter === "espana") return sql`${participantContacts.residenceCountry} = ${SPAIN}`;
  if (filter === "fuera") return sql`${participantContacts.residenceCountry} <> ${SPAIN}`;
  return sql`${participantContacts.residenceCountry} is null`;
}
