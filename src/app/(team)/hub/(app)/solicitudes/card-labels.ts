import "server-only";
import { getTranslations } from "next-intl/server";
import { APPLICATION_STATUSES, type ApplicationStatus } from "@/domain/recruitment";
import { ELIGIBILITY_STATUSES } from "@/domain/participant-state";
import { SCREENING_STATUSES } from "@/domain/screening";
import type { EligibilityReason } from "@/domain/eligibility-reason";
import type { ReasonOption } from "../participantes/participant-forms";
import type { ApplicationCardLabels } from "./application-card";

/**
 * Everything the application card says, resolved on the server. Shared by
 * Solicitudes and the participant page, which carries the same status and
 * email controls (D-170), so both read exactly the same words.
 */
export async function buildApplicationCardLabels(): Promise<ApplicationCardLabels> {
  const t = await getTranslations();
  const statusLabels = Object.fromEntries(
    APPLICATION_STATUSES.map((s) => [s, t(`applications.status.${s}`)]),
  ) as Record<ApplicationStatus, string>;
  const statusErrors = {
    forbidden: t("common.noAccess"),
    invalid: t("applications.error.invalid"),
    failed: t("applications.error.failed"),
    reasonRequired: t("applications.evaluation.reasonRequiredHere"),
  };
  return {
    statusLabels,
    screeningStatusLabels: Object.fromEntries(
      SCREENING_STATUSES.map((s) => [s, t(`participants.screeningStatus.${s}`)]),
    ),
    eligibilityLabels: Object.fromEntries(
      ELIGIBILITY_STATUSES.map((s) => [s, t(`participants.eligibility.${s}`)]),
    ),
    statusLabel: t("applications.card.statusLabel"),
    noTransitions: t("applications.card.noTransitions"),
    decline: {
      title: t("applications.evaluation.declineTitle", { code: "{code}" }),
      boundary: t("applications.evaluation.declineBoundary"),
      reason: t("applications.evaluation.reason"),
      other: t("applications.evaluation.other"),
      otherPlaceholder: t("applications.evaluation.otherPlaceholder"),
      confirm: t("applications.evaluation.confirm"),
      cancel: t("common.cancel"),
      noReasons: t("applications.evaluation.noReasons"),
    },
    recorded: t("applications.evaluation.recorded"),
    reasonShown: t("applications.evaluation.reasonShown"),
    email: {
      sendContinue: t("applications.email.sendContinue"),
      sendDecline: t("applications.email.sendDecline"),
      sendReminder: t("applications.email.sendReminder"),
      previewTitle: t("applications.email.previewTitle"),
      previewHelp: t("applications.email.previewHelp"),
      subjectLabel: t("applications.email.subjectLabel"),
      bodyLabel: t("applications.email.bodyLabel"),
      editedNote: t("applications.email.editedNote"),
      reset: t("applications.email.reset"),
      send: t("applications.email.send"),
      sent: t("applications.email.sent"),
      sentOn: t("applications.email.sentOn", { date: "{date}" }),
      noEmail: t("applications.email.noEmail"),
      notConfigured: t("applications.email.notConfigured"),
      errors: Object.fromEntries(
        [
          "forbidden",
          "invalid",
          "failed",
          "notDecided",
          "editInvalid",
          "notConfigured",
          "templateRefused",
          "alreadySent",
          "mailNotConfigured",
          "noEmail",
          "missingValues",
          "notAllowed",
          "rejected",
          "network",
          "notFound",
        ].map((k) => [k, t(`applications.email.error.${k}`)]),
      ),
    },
    // Placeholders filled per card on the client.
    screeningOn: t("applications.card.screeningOn", { date: "{date}" }),
    screeningResult: t("applications.card.screeningResult", { result: "{result}" }),
    recordResult: t("applications.card.recordResult"),
    recordResultTitle: t("applications.card.recordResultTitle", { code: "{code}" }),
    recordResultBoundary: t("applications.card.recordResultBoundary"),
    noResultTitle: t("applications.card.noResultTitle"),
    openParticipant: t("applications.card.openParticipant", { code: "{code}" }),
    submitting: t("common.loading"),
    statusErrors,
    screeningErrors: {
      forbidden: t("common.noAccess"),
      invalid: t("participants.error.invalid"),
      notFound: t("participants.error.notFound"),
      badReference: t("participants.error.badReference"),
      failed: t("participants.error.failed"),
      reasonRequired: t("participants.error.reasonRequired"),
      reasonNotAllowed: t("participants.error.reasonNotAllowed"),
      reasonNotApplicable: t("participants.error.reasonNotApplicable"),
      noteTooLong: t("participants.error.noteTooLong"),
      noteRequired: t("participants.error.noteRequired"),
    },
    completeForm: {
      submit: t("participants.recordResult"),
      submitting: t("common.loading"),
      result: t("participants.result"),
      reference: t("participants.externalRef"),
      referenceHelp: t("participants.externalRefHelp"),
      reason: t("participants.reason"),
      reasonRequiredHint: t("participants.reasonRequiredHint"),
      reasonNote: t("participants.reasonNote"),
      reasonNoteHelp: t("participants.reasonNoteHelp"),
      reasonNoneConfigured: t("participants.reasonNoneConfigured"),
    },
    closeOptions: ["NO_SHOW", "CANCELLED"].map((s) => ({
      value: s,
      label: t(`participants.screeningAction.${s}`),
    })),
    // The same four results Evaluación offers; staff pick, nothing is inferred.
    results: ["ELIGIBLE", "INELIGIBLE", "REVIEW_REQUIRED", "WAITLIST"].map((r) => ({
      value: r,
      label: t(`participants.eligibility.${r}`),
    })),
  };
}

/** The study's active reasons, as the card's "No continúa" dialog lists them. */
export function toReasonOptions(reasons: readonly EligibilityReason[]): ReasonOption[] {
  return reasons
    .filter((r) => r.active)
    .map((r) => ({ id: r.id, label: r.labelEs, appliesTo: [...r.appliesTo], requiresNote: Boolean(r.requiresNote) }));
}
