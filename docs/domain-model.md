# Domain model

Core model: **Study → Study Arm → Cohort → Participant → State → Event → Rule → Action.**

## Implemented (Phase 0)

| Table | Purpose | Notes |
|---|---|---|
| `studies` | Multi-study root | `code` unique, `status`, `default_locale`, `timezone`, recruitment window; `evaluation_continue_template_id` / `evaluation_decline_template_id` / `evaluation_reminder_template_id` name the emails sent by hand from a Solicitudes card: Continúa, No continúa (D-156) and Incompleta, the questionnaire reminder (D-168) |
| `users` | Staff profiles | `id` = `auth.users.id`; `preferred_locale`; `active` (deactivate, never delete) |
| `user_roles` | Study-scoped role grants | Historical: `revoked_at` instead of delete; one active grant per (user, study, role) |
| `audit_events` | Append-only audit log | Trigger blocks UPDATE/DELETE; `action` must match `<entity>.<verb>` |
| `schema_migrations` | Applied migration names | Managed by `scripts/migrate.ts` |

Enums: `staff_role`, `study_status`, `ui_locale`, `audit_actor_type`. Every enum has a TypeScript mirror in `src/domain`.

## Implemented (Phase 1 · migration 0002)

| Table | Purpose | Notes |
|---|---|---|
| `participants` | People in the intake funnel | `code` from `participant_code_seq` (D-016); `recruitment_status` only — eligibility/enrollment are Phase 2. `archived_at` hides someone from lists, counts and messages without deleting anything (D-162) |
| `participant_contacts` | Category A identity, 1:1 with participant | Gated by `participants.contact.read`; unique `(study_id, email_normalized)` enforces duplicate linking (D-013); `residence_country` is an ISO alpha-2 code from the public form (D-153) |
| `application_questions` | Per-study form configuration | Operational questions only (D-014); Spanish label required |
| `applications` | One submission | `status` is operational triage, **not** an eligibility decision |
| `application_answers` | Answers, one per question | `value` is jsonb (scalar, or array for MULTI_SELECT) |

Added enums: `recruitment_status`, `application_status`, `application_source`, `question_type` — mirrored in `src/domain/recruitment.ts`.

## Implemented (Phase 2 · migration 0003)

| Table | Purpose | Notes |
|---|---|---|
| `screenings` | Appointment plus recorded result | **No free-text column.** `result` is a staff-recorded determination; `external_record_id` is an opaque pointer to the approved system (D-019) |
| `consents` | Consent status and form version | Historical: superseded, never rewritten; one active row per participant (D-020) |

Also adds `participants.eligibility_status` (default PENDING) and
`participants.enrollment_status` (nullable — null means the participant is not in
the enrollment pipeline at all, which is a different statement from CONSENT_PENDING).

Added enums: `eligibility_status`, `enrollment_status`, `screening_status`,
`consent_status`. RANDOMIZED and COHORT_ASSIGNED exist in the vocabulary but no
Phase 2 code path can set them (D-017).

## Implemented (Phase 3a · migration 0004)

| Table | Purpose | Notes |
|---|---|---|
| `study_arms` | Arm configuration | Labels only. **No allocation ratio column** — this system does not allocate. `participant_code_prefix` (one letter, P / C) builds cohort codes (D-157). `message_plan`: its cohorts have no sessions and show the dated message plan (D-161) |
| `cohorts` | Group lifecycle | Forward-only status (D-023); capacity is informational. `number` (unique per arm) builds member codes (D-157); `plan_activated_at` gates automatic plan emails (D-158) |
| `cohort_staff` | Who runs which cohort | Historical; also the narrowing behind `cohorts.read.all` (D-022) |
| `participant_cohort_assignments` | Membership | Historical; one active cohort per participant |
| `randomizations` | Recorded allocation outcome | Manual entry only; one per participant; never generated (D-018/D-021) |

Added enums: `cohort_status`, `allocation_method`. RANDOMIZED and COHORT_ASSIGNED
become reachable in this phase.

## Implemented (Phase 3b · migration 0005)

| Table | Purpose | Notes |
|---|---|---|
| `session_templates` | Programme definition | Session names are configuration rows; `arm_id` nullable = applies to every arm (D-026) |
| `cohort_sessions` | Scheduled instance for a cohort | `template_id` nullable so ad-hoc sessions are possible; no notes column |
| `session_attendance` | One row per participant per session | Opens as EXPECTED when scheduled (D-025); TECHNICAL_FAILURE is never an absence (D-024) |

Added enums: `session_modality`, `session_status`, `attendance_status`.

## Implemented (Phase 5 · migration 0006)

| Table | Purpose | Notes |
|---|---|---|
| `contents` | Identity of a page | `key` is the public URL slug; `session_template_id` links session material by FK (D-029) |
| `content_versions` | Explicit version per locale | Publishing never mutates a published row; one PUBLISHED per (content, locale) |
| `content_assignments` | Which version a session was pinned to | Pinned at scheduling (D-028); superseding inserts a row rather than editing one |

Added enums: `content_type`, `content_status`. Bodies are typed blocks in jsonb,
validated on save and on read — never HTML (D-027).

## Implemented (Phase 4a · migration 0007)

| Table | Purpose | Notes |
|---|---|---|
| `eligibility_reasons` | Why a determination came out as it did | Wording is configuration; the CONSORT category is a fixed enum (D-030). A reason states *that* a criterion was not met, never which, except CLP's evaluation reasons, a recorded researcher decision (D-155). `requires_note` makes the 280-character note mandatory ("Otros") |
| `qualtrics_field_mappings` | Configuration for a future READ-ONLY integration | **No transfer is implemented.** A check constraint refuses IDENTIFIABLE and RESEARCH source classes outright (D-031) |

Also adds `studies.screening_url` and `studies.qualtrics_mode`,
`participants.external_ref` (unique per study, the Qualtrics response handle),
and `screenings.reason_id` / `screenings.reason_note`.

Added enums: `eligibility_reason_category`, `qualtrics_field_class`,
`intake_target`, `integration_mode`. `application_source` gains `QUALTRICS`;
`PUBLIC_FORM` is retired but kept so historical rows stay readable.

Check constraints doing real work here: an INELIGIBLE or REVIEW_REQUIRED result
requires a reason; ELIGIBLE accepts none; a note exists only beside a reason, is
one line and at most 280 characters; and a Qualtrics mapping cannot name an
identifiable or research field at all.

## Implemented (Phase 4b · migration 0008)

| Table | Purpose | Notes |
|---|---|---|
| `consent_scopes` | Authorizations a physical consent may grant | Configuration rows, PHYSICAL only. Codes, never boolean columns (D-032) |

Also adds `consents.consent_type` (DIGITAL / PHYSICAL) and
`consents.granted_scopes`, plus `study_arms.requires_physical_consent`.

**Replaces** the index `consents_one_active_per_participant` with
`consents_one_active_per_participant_type`: a participant may now hold one active
consent *per type*. Reversible; see the migration header for the impact.

Added enum: `consent_type`.

## Implemented (Phase 4c · migration 0009)

Alters `cohorts` only — no new table.

| Column | Purpose | Notes |
|---|---|---|
| `arm_id` | The arm this cohort runs | Nullable; null takes anyone, which is every pre-existing cohort. Once set, arm compatibility is enforced on assignment (D-034) |
| `min_size` / `max_size` | Configured group size | "Between 6 and 8" is data, never code. Checked only when a cohort is marked ACTIVE, and overridable with a recorded reason (D-033) |

`capacity` is **renamed** to `max_size` — reversible, no value lost. See the
migration header for the impact.

New service: `transferToCohort`, which moves a participant between cohorts in one
transaction and audits it as `cohort_assignment.moved`.

## Implemented (Phase 4d · migration 0010)

| Table | Purpose | Notes |
|---|---|---|
| `participant_responsibilities` | Who runs the initial visit, and who handles the headset | Historical; one active holder per role. Grants **no** extra visibility, unlike `cohort_staff` (D-035) |
| `initial_visits` | The in-person visit where the physical consent is signed and equipment handed over | Historical; one open at a time. Carries the app's only two open free-text fields, both capped and never audited by content (D-035) |

Added enums: `responsibility_role`, `visit_status`.

New pure module `src/domain/next-step.ts`: what record is MISSING for a
participant, never a judgement about them (D-036). New read service
`src/services/audit-trail.ts`: the audit log, redacted to field names (D-037).

Participants can now be filtered by eligibility, enrollment, cohort, arm and
responsible, and the list shows each participant's next step.

## Implemented (Phase 6 · migration 0011)

| Table | Purpose | Notes |
|---|---|---|
| `devices` | Headset inventory | Asset data only. Deactivated, never deleted |
| `device_assignments` | One device out with one participant | Historical; one open per device and per participant. **No responsible column** and **no next-session column** — both are read from existing tables (D-038). `shipment_tracking` and `return_tracking` hold the courier references (D-154), never audited by value |
| `device_incidents` | Equipment problems | Equipment only; no category names anything that happened to a person |

Added enums: `device_status`, `vr_readiness`, `incident_kind`.

`readiness` defaults to UNKNOWN and is reported, never inferred (D-003).
The device lifecycle permits the reversals logistics actually has, unlike the
strictly-forward cohort lifecycle (D-038).

## Implemented (Phase 7 · migration 0012)

| Table | Purpose | Notes |
|---|---|---|
| `communication_templates` | Reusable messages, by stage | Spanish mandatory; body limited to the closed variable allow-list; `version` bumps on edit |
| `communications` | That a message was sent, or deliberately skipped | Holds the TEMPLATE body with placeholders intact — **never the rendered message**. No reply column, no delivery status (D-039) |

Added enums: `communication_stage`, `communication_channel`,
`communication_status` (SENT, SKIPPED only).

**Phase 7b · migration 0014** adds `communication_templates.session_template_id`
(a foreign key, so renaming a session does not orphan its messages) and
`audience` (PARTICIPANT / COHORT_CHANNEL), and lets `communications` point at a
cohort instead of a participant — exactly one of the two, by check constraint. A
COHORT_CHANNEL template may not use `{{nombre}}` or `{{codigo}}` (D-041).

Added enum: `communication_audience`.

`CONTENT_TYPES` keeps EMAIL_TEMPLATE and WHATSAPP_TEMPLATE for readability, but
`AUTHORABLE_CONTENT_TYPES` no longer offers them: message templates live here now.

## Implemented (Phase 8 · migration 0015)

| Table | Purpose | Notes |
|---|---|---|
| `study_events` | Operational facts a rule can hang off | Plain rows, not event sourcing. Carries `occurred_at` AND `anchor_at` — the time a rule offsets from |
| `automation_rules` | Configuration: when, how long before, what | `conditions_json` is a closed allow-list of boolean predicates. `delivery_mode` may not be AUTOMATIC (check constraint) |
| `scheduled_actions` | One rule firing for one subject | No SENT and no DELIVERED. READY is as far as the system goes; DONE is a person. Unique per `(rule_id, event_id)` |
| `tasks` | Human work | Created by a person or a TASK rule. Staff-authored free text, same boundary as the visit note (D-035) |
| `alerts` | Operational risk | About the DATA, never about a person. Deduplicated by `<kind>:<subjectKind>:<subjectId>` with no date in the key |

Added enums: `automation_event_type`, `automation_subject_kind`,
`automation_action_kind`, `automation_delivery_mode`, `scheduled_action_status`,
`task_status`, `task_priority`, `task_origin`, `alert_kind`, `alert_severity`,
`alert_status`.

No event carries a determination, an arm or a contact detail.
`ELIGIBILITY_DETERMINED` records that a determination was made, never what it
was. Full description in `docs/automations.md` and D-043.

## Implemented (Phase 4f · migration 0016)

| Table | Purpose | Notes |
|---|---|---|
| `program_stages` | The programme's named stages for a study | Configuration rows, same reasoning as `session_templates` (D-026): a stage called "Cuerpos de luz" is this trial's design, never a value in code. Reuses `session_modality` rather than a second enum |

Adds two columns to `cohorts`: `current_stage_id` (nullable FK to
`program_stages`, null = programme not started for this cohort) and
`current_stage_entered_at`. Unlike `cohort_status`, there is no forward-only
transition graph for a stage — `setCohortStage`
(`src/services/program-stages.ts`) allows moving to any configured stage,
audited under `cohort.stage_changed`, because the field is a record of where
the cohort actually is rather than a one-way gate. See D-067.

**Migration 0017** adds `session_templates.stage_id` (nullable FK to
`program_stages`), so a session template can declare which stage it belongs
to. The demo seed links all seven of its templates one-to-one with its seven
stages (D-068), but the column is optional: an ad-hoc session, or a study
that hasn't configured stages, is still a valid template without one.

## Implemented (D-116 · migration 0026)

| Column | Purpose |
|---|---|
| `cohorts.paired_cohort_id` | The cohort whose calendar this one follows. A control cohort has no sessions; its emails are timed by the paired programme cohort's sessions. One pair per cohort, never itself, never a chain |
| `automation_rules.arm_id` | Scope: the rule applies only to cohorts configured with this arm (read from the cohort, never from an allocation) |
| `automation_rules.session_template_id` | Scope: a session rule applies only to sessions of this template, e.g. S0 |
| `scheduled_actions.audience_cohort_id` | Whose members a scoped action is for, e.g. the control cohort for the programme cohort's S0 |
| `studies.contact_email` | Team mailbox: gets inquiry notices, and is the Reply-To of automatic emails |

`alert_kind` gains `EMAIL_NOT_CONFIGURED` and `EMAIL_NOT_SENT`. The "never
AUTOMATIC" constraints become "AUTOMATIC only for a MESSAGE"; that the message is
an individual email is enforced in the service (see `docs/automations.md`).

## Implemented (D-167 · migration 0039)

| Table | Purpose | Notes |
|---|---|---|
| `newsletter_subscribers` | The Numadelic newsletter list, from numadelic.org/newsletter | Not tied to a study. Only `first_name`, `last_name` (D-169, migration 0041; required by the form, nullable in SQL), `email` (unique when lower-cased) and `locale`, plus `source` (`WEB`, `EVALUATION_DECLINE`, `HOME` since D-172), the `consent_version` ticked, and a random `token` for the confirmation and unsubscribe links. Double opt-in: `PENDING` until confirmed (`confirmed_at`), deleted after 7 days unconfirmed; unsubscribing or a staff removal deletes the row. Never research data |
| `newsletter_issues` | One newsletter email, written and sent from Boletín (D-174, migration 0042) | Not tied to a study. `subject`, `preview` (the inbox preview line) and `body`, the content editor's rich-text JSON (`domain/rich-text.ts`), re-validated on every save. `DRAFT` while editable; `SENDING` from the moment a staff member sends it (`sent_by`, `send_started_at`, `recipient_count` = everyone confirmed at that moment); `SENT` once every recipient has been tried (`sent_at`). Only a draft can change or be deleted. |
| `newsletter_deliveries` | One recipient of one issue: the send's work list (D-174) | `issue_id` (cascade), `subscriber_id` (set null when the person leaves; never an address), `status` `PENDING`/`SENDING` (claimed, `claimed_at`)/`SENT`/`FAILED` (`failure` = the mailer's reason code)/`SKIPPED` (left before their turn). Unique per issue and subscriber; its id is the mail provider's idempotency key, so nobody gets an issue twice. |

## Implemented (D-143 · migration 0033)

| Change | Purpose | Notes |
|---|---|---|
| `devices.location_label`, `location_lat`, `location_lng`, `location_updated_at` | Where a headset is, in words and as a pin | Contact-gated, erased on return, never audited by value |

## Implemented (D-139 · migration 0031)

| Change | Purpose | Notes |
|---|---|---|
| `consent_status` + `VOIDED` | A physical-consent tick made by mistake | Service only, never in force, not a withdrawal |
| `session_templates.visit_checks` | What an individual visit collects | `PHYSICAL_CONSENT`, `QUESTIONNAIRE`; configuration |
| `participant_visits.questionnaire_captured_at` / `_by` | That the questionnaire was filled in at the visit | Status only, never an answer |

The DIGITAL consent row is written by the Hub (`ensureDigitalConsent`), not by staff.

Migration 0032 adds `INITIAL_VISIT` to `visit_checks`: that session's date on the
card keeps `initial_visits` in step (`syncInitialVisit`, D-140).

## Implemented (D-136 · migration 0030)

| Table / column | Purpose |
|---|---|
| `session_templates.attendance` | `GROUP` (one date for the cohort, as before) or `INDIVIDUAL` (a visit per participant) |
| `session_templates.device_handoff` | `NONE`, `DELIVERY` or `PICKUP`: whether an individual visit is when the headset is handed over or collected. Configuration (Configuración → programme); never moves a device by itself |
| `participant_visits` | One participant's date for an INDIVIDUAL session (S0's video call once the posted headset has arrived, the POST return by courier, D-154). Unique per participant and template. A plan; the hand-over and return stay on `device_assignments`, recorded by staff |
| `cohort_planned_messages` | A cohort's dated message plan (the control group, which has no sessions). Unique per cohort and template. An EMAIL the D-116 limits allow is sent at `send_at` by the processor; anything else is a dated reminder to copy. Locked once processed (`SENT`/`PARTIAL`/`FAILED`). `expects_response` and `reminder_template_id` set up the follow-up (D-158) |
| `cohort_plan_responses` | One member's answer state for one plan entry that expects a response: `PENDING` / `RESPONDED` / `NO_RESPONSE`, reminders sent (0..50), last reminder time. Marked by staff, never read from Qualtrics (D-158) |

`devices` rows can now be renamed (`device.updated`) and removed: deleted when
nothing ever referred to them, otherwise deactivated (`active = false`) so their
history stays readable.

## Planned by phase

Every table in the original brief now exists. Further work is refinement of what
is here, not new phases — see the open questions in `docs/decisions.md`.

Dropped from the original brief by decision D-003: `participant_progress` (no participant accounts, no per-participant page tracking).

## Participant state (Phase 1–2, fixed vocabularies)

Three independent status fields, never one blended string:

- **recruitment_status**: INTERESTED, APPLICATION_STARTED, APPLICATION_SUBMITTED, PRESCREEN, SCREENING_PENDING, SCREENING_SCHEDULED
- **eligibility_status**: PENDING, ELIGIBLE, INELIGIBLE, REVIEW_REQUIRED, WAITLIST
- **enrollment_status**: CONSENT_PENDING, ENROLLED, RANDOMIZED, COHORT_ASSIGNED, WITHDRAWN, COMPLETED

Transitions of eligibility, physical consent, randomization and withdrawal are explicit staff actions with audit rows; the digital consent is recorded by the Hub, with its own audit row (D-139). Nothing transitions automatically without an approved rule.

## Other fixed vocabularies (from the brief)

- Cohort status: PLANNING, RECRUITING, PREPARATION, ACTIVE, INTEGRATION, FOLLOW_UP, COMPLETED
- Session modality: ZOOM, VR, IN_PERSON, ASYNCHRONOUS, OTHER
- Attendance: EXPECTED, ATTENDED, LATE, ABSENT, EXCUSED, TECHNICAL_FAILURE, WITHDRAWN (TECHNICAL_FAILURE ≠ ABSENT)
- Consent status: PENDING, CONSENTED, DECLINED, WITHDRAWN, SUPERSEDED, VOIDED (D-139)
- Consent type: DIGITAL, PHYSICAL (D-032)
- Responsibility role: INITIAL_SESSION, VR_EQUIPMENT (D-035)
- Visit status: SCHEDULED, COMPLETED, NO_SHOW, CANCELLED (D-035)
- Device status: AVAILABLE, RESERVED, PREPARING, SHIPPED, DELIVERED, ACTIVE, RETURN_REQUESTED, RETURN_IN_TRANSIT, RETURNED, CLEANING, MAINTENANCE (D-038)
- VR readiness: UNKNOWN, READY, NOT_READY, NEEDS_SUPPORT — reported, never inferred (D-003, D-038). UNKNOWN is the default: "nobody has told us" is not "it does not work"
- Communication status: SENT, SKIPPED only (D-039). QUEUED/DELIVERED/FAILED/CANCELLED were dropped: nothing here queues or observes delivery, so they would be claims rather than records
- Delivery mode: AUTOMATIC, APPROVAL_REQUIRED, MANUAL (WhatsApp is always MANUAL, D-004)

## Conventions

- UUID primary keys, `timestamptz` in UTC, localized display using the study timezone.
- Historical tables (`user_roles`, cohort assignments, consents, content versions, communications) are never updated destructively.
- Trial-specific values (arm names, session names such as "Vida", timings) are rows, not code.
