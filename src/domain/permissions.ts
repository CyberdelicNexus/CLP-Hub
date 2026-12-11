import type { StaffRole } from "./roles";

/**
 * Permission keys are the single source of truth for authorization.
 * UI visibility, server actions and service functions all check these.
 * Add a key here first; never encode role names inside feature code.
 *
 * Naming: <area>.<capability>
 * "*.read" is list/detail access, "*.manage" is create/update,
 * more specific keys gate sensitive sub-data (e.g. participants.contact.read).
 */
export const PERMISSIONS = [
  // Study administration
  "study.settings.manage",
  "team.read",
  "team.manage",
  "audit.read",

  // Recruitment (Phase 1)
  "applications.read",
  "applications.manage",

  // Participants (Phase 2)
  "participants.read",
  "participants.manage",
  "participants.contact.read",
  "screening.read",
  "screening.manage",
  "consent.read",
  "consent.manage",
  "randomization.read",
  "randomization.manage",

  // Cohorts and program (Phase 3)
  "cohorts.read",
  /**
   * Unrestricted cohort visibility. Holders see every cohort in the study;
   * a caller WITHOUT this key is narrowed to the cohorts they staff
   * (cohort_staff). Expressed as a permission rather than a role check so that
   * feature code never branches on role names.
   */
  "cohorts.read.all",
  "cohorts.manage",
  "sessions.read",
  "sessions.manage",
  "attendance.manage",

  // Content (Phase 5)
  "content.read",
  "content.manage",
  "content.publish",

  // VR logistics (Phase 6)
  "logistics.read",
  "logistics.manage",

  // Communications (Phase 7)
  "communications.read",
  "communications.manage",
  "communications.approve",

  // Operations (Phase 8)
  "tasks.read",
  "tasks.manage",
  "alerts.read",

  // Public inquiries (D-088)
  /**
   * Read and answer the questions visitors send from the public contact form.
   * Held by the three people who answer them today (ADMIN, STUDY_MANAGER,
   * RESEARCHER). It also decides who is emailed when one arrives, so changing
   * who holds it changes who is notified. RESEARCHER otherwise never sees
   * contact data; this is the one deliberate exception, at the founder's
   * request, and it covers only an open inquiry's name and email, which are
   * erased once it is answered.
   */
  "inquiries.manage",

  // Numadelic newsletter (D-167)
  /**
   * See, export and remove the newsletter list. The list is Numadelic's, not
   * a study's: holding this in any study shows the whole list. Email addresses
   * only, of people who asked to be on it.
   */
  "newsletter.manage",

  // Research
  "exports.research",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ALL: readonly Permission[] = PERMISSIONS;

/**
 * Role → permission matrix. Least privilege by default.
 * Documented in docs/permissions.md; keep both in sync.
 */
export const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  ADMIN: ALL,

  STUDY_MANAGER: [
    "team.read",
    "audit.read",
    "applications.read",
    "applications.manage",
    "participants.read",
    "participants.manage",
    "participants.contact.read",
    "screening.read",
    "screening.manage",
    "consent.read",
    "consent.manage",
    "randomization.read",
    "randomization.manage",
    "cohorts.read",
    "cohorts.read.all",
    "cohorts.manage",
    "sessions.read",
    "sessions.manage",
    "attendance.manage",
    "content.read",
    "content.manage",
    "content.publish",
    "logistics.read",
    "logistics.manage",
    "communications.read",
    "communications.manage",
    "communications.approve",
    "tasks.read",
    "tasks.manage",
    "alerts.read",
    "inquiries.manage",
    "newsletter.manage",
  ],

  // Facilitators see their cohorts and sessions and limited operational
  // participant data. Cohort-level scoping (cohort_staff) arrives in Phase 3.
  FACILITATOR: [
    "participants.read",
    // No cohorts.read.all: facilitators are narrowed to the cohorts they staff.
    "cohorts.read",
    "sessions.read",
    "sessions.manage",
    "attendance.manage",
    "content.read",
    "communications.read",
    "tasks.read",
    "tasks.manage",
    "alerts.read",
  ],

  // Researchers see research-status information, never contact data.
  RESEARCHER: [
    "participants.read",
    "screening.read",
    "consent.read",
    "randomization.read",
    "cohorts.read",
    "cohorts.read.all",
    "sessions.read",
    "content.read",
    "exports.research",
    // Deliberate exception to "never sees contact data" (see the key's note).
    "inquiries.manage",
  ],

  // Logistics needs shipping and contact data; no screening or consent detail.
  LOGISTICS: [
    "participants.read",
    "participants.contact.read",
    "cohorts.read",
    "cohorts.read.all",
    "logistics.read",
    "logistics.manage",
    "tasks.read",
    "tasks.manage",
    "alerts.read",
  ],

  /**
   * Added 2026-09-19 for two real team members overseeing facilitators and
   * sessions study-wide — a tier between FACILITATOR (narrowed to their own
   * cohorts, no contact/screening/consent visibility) and STUDY_MANAGER
   * (manages the participant pipeline itself). A supervisor sees the whole
   * study (`cohorts.read.all`, unlike FACILITATOR) and runs sessions and
   * attendance across every cohort, plus enough participant/screening/
   * consent visibility to oversee readiness — but does not RECORD screening
   * or consent outcomes, manage cohorts, or handle applications/logistics/
   * communications; those stay with STUDY_MANAGER. This is a starting
   * point, not a settled design — adjust as real use surfaces gaps.
   */
  SUPERVISOR: [
    "participants.read",
    "participants.contact.read",
    "screening.read",
    "consent.read",
    "randomization.read",
    "cohorts.read",
    "cohorts.read.all",
    "sessions.read",
    "sessions.manage",
    "attendance.manage",
    "content.read",
    "communications.read",
    "tasks.read",
    "tasks.manage",
    "alerts.read",
  ],
};

export function permissionsForRoles(roles: readonly StaffRole[]): Set<Permission> {
  const set = new Set<Permission>();
  for (const role of roles) {
    for (const p of ROLE_PERMISSIONS[role]) set.add(p);
  }
  return set;
}

export function hasPermission(roles: readonly StaffRole[], permission: Permission): boolean {
  return roles.some((role) => ROLE_PERMISSIONS[role].includes(permission));
}
