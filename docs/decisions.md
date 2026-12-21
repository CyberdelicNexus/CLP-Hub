# Decision log

Append-only. Newest at the bottom. Record assumptions here rather than silently deciding.

**Current phase: 4 (Operational refinement) — started 2026-09-11 on founder approval. Phases 0–3 and 5 shipped.**

Phase 4 was skipped when content was brought forward; it is now the number for the
refinement pass agreed at the 2026-09-11 meeting. Phases 6 (VR logistics) and 7
(communications) were also approved in the same meeting and keep their numbers.

---

## D-001 · 2026-09-03 · Monolith on Next.js 16 + Supabase Postgres

One app, one database, Drizzle with hand-written SQL migrations. Matches the founder's other project's conventions (Next 16, React 19, Tailwind 4, shadcn). Drizzle Kit is used for checks only; migrations stay reviewable SQL that can also be pasted into the Supabase dashboard.

## D-002 · 2026-09-03 · No external error monitoring

Founder decision: no Sentry. Structured pino logs with PII redaction. Operational failures will surface as in-app alerts (Phase 8).

## D-003 · 2026-09-03 · Participants never authenticate

Founder decision: the "study hub" is not a learning platform. Study material is published as public, blog-style Spanish pages. Consequences: no magic links, no per-participant progress table, no personalised hub. Public pages must contain no participant data. VR readiness is captured by staff or via a simple public form, not inferred.

## D-004 · 2026-09-03 · WhatsApp is manual

No WhatsApp API. Each cohort gets a "Mensajes" page with every message rendered in Spanish with real dates and links plus a copy button. Facilitators paste manually and mark as sent, which creates the immutable communication record. Email may remain automatable for logistics via Resend (Phase 7).

## D-005 · 2026-09-03 · Vercel Cron instead of Trigger.dev

With WhatsApp manual and email volume low, a cron-invoked processor over `scheduled_actions` is sufficient. The processor boundary keeps the option to swap in Trigger.dev later.

## D-006 · 2026-09-03 · Authorization in code, RLS as deny-all

Permissions live in `src/domain/permissions.ts` and are enforced server-side. All tables have RLS enabled with no policies and explicit revokes for `anon`/`authenticated`, so the Supabase API keys cannot read anything. This avoids duplicating the permission matrix in SQL. Hardening item: dedicated least-privilege DB role before real data.

## D-007 · 2026-09-03 · Locale via cookie, no URL prefix

Staff UI locale comes from an httpOnly `clp_locale` cookie synced with `users.preferred_locale` (audited). Public pages default to Spanish. No `/es/` `/en/` routing.

## D-008 · 2026-09-03 · Roles as enum, no `roles` table

The five roles are a fixed vocabulary with permissions in code; a `roles` table would add nothing. `user_roles` is historical (revoke, never delete).

## D-009 · 2026-09-03 · All communication touchpoints Spanish

Every template must have a Spanish version; English is optional and only for staff preview. Enforced in Phase 7 schema constraints.

## D-010 · 2026-09-03 · Naming

Repository "CLP Hub" (`clp-hub`). The trial's name is not referenced in code; the seed study is `DEMO`. Team dashboard lives under `/equipo`.

## D-011 · 2026-09-03 · Design system: "soft modern", light and dark

Founder direction, from reference dashboards. A bento-grid surface system: rounded
cards, pastel accent surfaces, soft diffuse elevation, Plus Jakarta Sans display
over Geist body. Full token layer in `src/app/globals.css` with complete `:root`
and `.dark` palettes; see `docs/design-system.md`.

Considered and rejected: an industrial-brutalist direction (zero radius, hazard
red, monospace, scanlines). It conflicts with the reference material and reads as
a strong personality for a tool clinical staff use daily. Its defensible parts were
kept — deterministic grid, tabular numerals for metrics, semantic markup.

Consequences: pastel tokens are backgrounds only and always paired with an `-ink`
foreground, so no accent ever carries meaning by itself; contrast stays ≥ 4.5:1 in
both modes. Also fixed a latent bug where `--font-sans` resolved to nothing and the
UI fell back to the browser default font.

## D-012 · 2026-09-03 · Theme preference is device-local and not audited

`next-themes` stores light/dark/system in `localStorage`. Deliberately unlike the
locale (D-007), which lives on the staff profile and is audited: the theme is a
rendering preference, not user state or a research-relevant setting, so it gets no
database column, no cookie and no audit row. Revisit only if staff ask for the
choice to follow them across devices.

## D-013 · 2026-09-04 · Repeat applications link to the existing participant

Founder decision. Within one study, a submission whose email matches an existing
participant (trimmed + lowercased) attaches a new application to that participant
instead of creating a second person. Enforced by a unique index on
`participant_contacts (study_id, email_normalized)`, so the rule holds under
concurrent submissions rather than only in application code.

Normalisation is trim + lowercase only. Provider-specific tricks (stripping dots,
removing `+` tags) are deliberately not applied: they would merge two people who
are genuinely distinct.

This is an identity-resolution claim — "same email means same person" — recorded
here because it is an assumption, not a fact. Repeat submissions inside a
two-minute window return the existing application rather than creating another, so
a double-click does not produce duplicates.

## D-014 · 2026-09-04 · Application questions are operational only, by convention

Founder decision (convention, not a database constraint). `application_questions`
may ask only operational things: contact details, availability, location, referral
source, and consent to be contacted. Health, symptom, diagnosis, medication and
psychometric questions are Category C research data and must not be configured
here (`docs/research-data-boundaries.md`).

The boundary is documented in `src/domain/recruitment.ts`, in migration 0002, in
the seed, and on the form itself, which tells applicants not to include health
information and caps free text at 1000 characters.

Accepted risk: nothing in the database prevents a future admin UI from adding a
health question. A check constraint or an allow-list of question keys was
considered and deferred. Revisit before question configuration is exposed to
staff in the UI.

## D-015 · 2026-09-04 · Public form anti-abuse is deliberately minimal

The public form has a honeypot field and a fill-time floor only. The honeypot
reports success so a bot learns nothing; the fill-time floor reports a real error
asking the person to retry, because it is timed from server render and could
otherwise silently discard a fast human's application.

This is **not** sufficient protection for public exposure. A captcha or WAF plus
IP-based rate limiting is a prerequisite before the form accepts real traffic,
alongside the hosting approval already tracked below. IP addresses are
deliberately not stored today, since that would add a data category with no
approved purpose.

## D-016 · 2026-09-04 · Participant codes come from a database sequence

`participants.code` (e.g. `P-000042`) is generated from `participant_code_seq`
rather than counted per study, so concurrent submissions cannot collide. The code
is the pseudonymous handle that operational history and audit rows are keyed by,
which is what makes the proposed erasure approach — clear contact data, keep
history — possible. Audit snapshots reference the code, not the person's name or
email.

## D-017 · 2026-09-05 · Randomization moves to Phase 3, with study arms

Founder decision, amending the phase plan in `docs/domain-model.md`. `randomizations`
cannot record a meaningful allocation without an arm to point at, and `study_arms`
was scheduled for Phase 3. Rather than store an unvalidated arm code and migrate
it later, both tables land together in Phase 3.

Consequences: `enrollment_status` keeps its full vocabulary, but RANDOMIZED and
COHORT_ASSIGNED are deliberately unreachable in Phase 2 — no code path can set
them, and `PHASE_3_ENROLLMENT_STATUSES` in `src/domain/participant-state.ts`
names them so the gap is explicit rather than accidental.

Also noted: `docs/permissions.md` defines `randomization.read` but no
`randomization.manage`, so as written nobody could record an allocation. The key
was **not** added now, since an unused permission is worse than a missing one.
Adding it is a prerequisite for Phase 3.

## D-018 · 2026-09-05 · Allocations are recorded manually, never generated

Founder decision, settled ahead of Phase 3. When randomization arrives, a
`RandomizationProvider` interface will exist so an approved mechanism can be
plugged in, but the only implementation will be manual entry: staff record an
arm and an external reference produced by the approved system.

A demo fixture provider was considered and rejected. No code capable of producing
an allocation belongs in this repository, not even guarded by `ALLOW_DEMO_DATA` —
the guarantee is easier to audit if it is absolute.

## D-019 · 2026-09-05 · Screening stores an appointment and a result, nothing else

The `screenings` table has no free-text column at all, deliberately. Screening
answers, instrument scores and clinical notes are Category C and live in the
institution's approved system; `external_record_id` is an opaque pointer to it,
capped at 120 characters and validated against `^[\w.:/-]*$` so it cannot quietly
become a notes field. A staff member who types prose there is told why it was
refused.

Database constraints back this up rather than trusting application code: a result
requires status COMPLETED, a completed screening requires a timestamp, and
'PENDING' is rejected as a result because "not determined" is expressed by the
absence of one.

New vocabulary: screening status SCHEDULED / COMPLETED / NO_SHOW / CANCELLED.
This is **not** from the founder's brief — it is an assumption, and researchers
should confirm it covers the real workflow (see open questions).

## D-020 · 2026-09-05 · Consent is a status record, and is historical

`consents` records which form version was used, when the decision was made, who
recorded it and an external reference. No document, no signature, no upload.

Rows are never rewritten into a different decision: re-consenting to a newer
version creates a new row and marks the previous one SUPERSEDED, and a partial
unique index permits only one PENDING/CONSENTED row per participant at a time.
SUPERSEDED is not reachable by any staff action — only the service sets it.

Consenting enrols the participant in the same transaction. Declining or
withdrawing consent does **not** automatically un-enrol anyone: that is a
separate, deliberate decision, recorded on its own.

## D-021 · 2026-09-08 · Recording an allocation is never refused

Founder decision. The application does **not** check consent or eligibility
before recording a randomization: staff record what the approved mechanism
actually produced, which is the most faithful reading of "results are determined
elsewhere".

Because nothing is refused, the audit row carries the participant's state at the
moment of recording — the latest consent status of any kind,
`hadActiveConsentAtRecording`, and the eligibility status. This makes an anomaly
visible afterwards instead of silently lost. It does not block anything.

This behaved exactly as intended on first use: an allocation was recorded for a
synthetic participant whose consent had been withdrawn, and the audit row shows
it. Whether such a case should raise an alert is a Phase 8 question.

A duplicate allocation for the same participant **is** refused, by a unique
constraint. That is data integrity, not a clinical rule. How a genuine correction
should be recorded is an open question.

## D-022 · 2026-09-08 · Cohort scoping is a permission, not a role check

Facilitators see only the cohorts they staff. Rather than checking for the
FACILITATOR role — which non-negotiable 8 forbids in feature code — this is
expressed as a new permission, `cohorts.read.all`. A caller holding it sees every
cohort in the study; a caller without it is narrowed to their `cohort_staff` rows.

The narrowing is applied in service queries via `ctx.cohortScope`, resolved once
per request. `authorize.ts` and the shape of the permission model are unchanged.
An out-of-scope cohort returns 404 rather than a permission error, because for
that caller it genuinely does not exist.

Consequence worth noting: assigning someone to `cohort_staff` also widens what
they can see. That write is therefore gated on `cohorts.manage` and its audit row
is flagged `grantsCohortVisibility`.

`randomization.manage` was also added, closing the gap recorded in D-017.

## D-023 · 2026-09-08 · Cohort lifecycle runs forward only

PLANNING → RECRUITING → PREPARATION → ACTIVE → INTEGRATION → FOLLOW_UP →
COMPLETED, with no way back. The brief supplies the vocabulary but not the
permitted moves, so this is an **assumption**: sessions and attendance will hang
off the stage, and silently reversing it would rewrite history they depend on.
Recorded as an open question.

Cohorts accept new participants only while PLANNING, RECRUITING or PREPARATION.
Capacity is informational and does not block assignment — over-filling a cohort
is an operational judgement, not something the app should refuse.

## D-024 · 2026-09-08 · TECHNICAL_FAILURE is never an absence

The brief states TECHNICAL_FAILURE ≠ ABSENT. This is implemented as a property of
the domain rather than a convention:

- `countsAsAbsent` returns true for ABSENT and nothing else. TECHNICAL_FAILURE is
  neither present nor absent — it is excluded from adherence figures entirely,
  alongside EXPECTED, EXCUSED and WITHDRAWN.
- `tallyAttendance` returns separate counts and deliberately does **not** return a
  single attendance percentage. A "70% attendance" figure that quietly swallowed
  three headset failures would be a false statement about those participants.
- The session page shows the counts side by side with a note explaining why.
  TECHNICAL_FAILURE is styled as a warning, not as an error and not as the same
  neutral as an excused absence: it is an equipment problem to fix, and it must
  never look like ABSENT.
- `tests/sessions.test.ts` asserts every status falls in exactly one bucket, that
  adding failures never changes the absence count, and that ABSENT is the only
  status attributable as a real absence.

Recording TECHNICAL_FAILURE is offered as directly as any other status, because
if it were harder to reach staff would reach for ABSENT when a headset failed.

## D-025 · 2026-09-08 · Registers open when a session is scheduled

Scheduling a session immediately creates an EXPECTED attendance row for every
current cohort member, so the register is complete before the session happens
rather than being reconstructed afterwards from whoever someone remembered to
write down. "Not recorded" is therefore visible and countable.

Refreshing a register adds members who joined the cohort later; it never removes
anyone, because a record of who was expected is history. Attendance stays
editable after a session is HELD — corrections are ordinary, and every change
writes an audit row carrying the previous value.

Session status vocabulary (SCHEDULED / HELD / CANCELLED) is an **assumption**:
the brief supplies modality and attendance vocabularies but not one for the
session itself. Recorded as an open question.

## D-026 · 2026-09-08 · Session templates are configuration, arm-agnostic by default

`session_templates` holds the programme: names, order, modality, duration and a
day offset. This is where a real trial's session names live — a session called
"Vida" is a row, never a value in code.

`arm_id` is nullable and null by default, meaning a template applies to every
arm. Making templates arm-specific would assert a trial design this application
has no business encoding; the column exists so an approved design can say so
explicitly, without the schema presuming it.

`cohort_sessions.template_id` is likewise nullable, so an ad-hoc session can be
scheduled without inventing a template for it.

## D-027 · 2026-09-09 · Content bodies are typed blocks, and no HTML is ever produced

Founder decision. A content body is a JSON array of nine typed blocks (TEXT,
VIDEO, IMAGE, CHECKLIST, CALLOUT, CONTEMPLATION, BUTTON, TECHNICAL_STEP,
SUPPORT_BOX). Text-bearing blocks accept a deliberately tiny Markdown subset —
bold, italic, inline code, links, paragraphs and lists — and nothing else.

The reason is that study content is authored by staff and rendered on **public**
pages. Rather than parse Markdown to HTML and then try to sanitise it, the parser
in `src/domain/markdown.ts` produces a typed token tree that the renderer turns
into React elements. No HTML string is ever constructed, `dangerouslySetInnerHTML`
is never used, and there is no sanitiser to get wrong.

Consequences:
- Raw HTML an author types is rendered as literal text, not markup.
- Link and media URLs are scheme-checked; `javascript:` and `data:` are refused
  both by the Zod schema on save and by the parser on render. An unsafe link is
  shown as plain text rather than silently deleted.
- Bodies are validated on save AND on read: a row hand-edited in the database
  drops its malformed blocks rather than taking a public page down.
- `tests/content.test.ts` covers each of these.

Message templates (EMAIL_TEMPLATE, WHATSAPP_TEMPLATE) are excluded from public
routing entirely — they are drafted here for Phase 7 and must never be reachable
as a web page.

## D-028 · 2026-09-09 · Content versions are pinned when a session is scheduled

Founder decision. When a session is scheduled, the currently published version of
its session content is pinned in `content_assignments`, so "which version did
Cohort 04 receive?" is answerable.

**Known consequence, accepted deliberately:** if content is republished between
scheduling and the session actually happening, the pinned version is not what
participants saw on the day. The alternative — pinning when the session is marked
HELD — would record what was actually delivered but would not let staff see in
advance what a cohort is going to get.

Mitigation in place: `countStaleAssignments` finds scheduled sessions pinned to a
version that is no longer published, so the drift is detectable rather than
silent. Re-pinning is deliberately not automatic; how it should work is an open
question.

## D-029 · 2026-09-09 · The block editor is a validated JSON editor, for now

Authors edit the block array as JSON, with live validation and a preview rendered
by the very same component the public page uses — so what an author sees is what
a participant gets, and an invalid body cannot be saved.

This is an honest interim, recorded as a limitation rather than presented as
finished: study staff writing preparation material should not be editing JSON. A
block-by-block editor is a follow-up. The data model does not change when it
arrives, because the blocks are already typed and validated.

Also deviating slightly from `docs/content-model.md`: `contents` gained a nullable
`session_template_id` foreign key. The design said content keys reference session
templates; a real foreign key does the same job while making it impossible to
orphan a preparation page by renaming a session.


## D-030 · 2026-09-11 · A determination carries a standardized reason, and one line of context

Founder decision, from the 2026-09-11 meeting. An exclusion with no recorded
reason cannot be reported in a flow diagram, and "requires review" with no
statement of what needs reviewing is a dead end rather than a handover. So
INELIGIBLE and REVIEW_REQUIRED now require a reason, enforced by a check
constraint on `screenings` rather than by application code.

The reason's **wording** is configuration (`eligibility_reasons`, per study); the
**category** it reports under is a fixed enum in
`src/domain/eligibility-reason.ts`. Those categories are the CONSORT groupings —
did not meet criteria, declined, unreachable, logistics, withdrew before
allocation, duplicate, study capacity, other. A reporting standard, not a
clinical rule, which is why it is code.

**The Category C line:** a reason says *that* a criterion was not met and never
*which*. "No cumple un criterio de inclusión" is the whole statement. The
criterion, the score and the reasoning stay in the approved system.
`tests/intake.test.ts` asserts no category name encodes a clinical concept.

ELIGIBLE accepts no reason at all — a reason beside an inclusion would be a
clinical justification. WAITLIST may carry one but is not forced.

**Accepted risk, stated plainly:** the optional note is free text next to a
determination, which D-019 deliberately refused for screenings. It was added
because staff asked for context a fixed category cannot carry ("reagendar en
septiembre"). Mitigations: 280 characters, newlines rejected in the domain, the
server action and SQL; the form warns in Spanish that clinical information does
not go there; and the note's **content is never copied into an audit snapshot** —
only whether one exists — so it lives in exactly one place and can be erased.
That makes it small, not safe. Revisit if notes start carrying narrative.

## D-031 · 2026-09-11 · Qualtrics is the intake, and identifiable screening data stays there

Founder decision, from the 2026-09-11 meeting, and a real change of direction:
**the public application form is retired.**

Initial screening happens in Qualtrics, and the digital consent is accepted there
*before* any datum about the person — their name included — is collected. A form
in CLP Hub would necessarily collect a name before that consent existed, which is
the exact order the study must not work in. `/participar` is now a hand-off: an
explanation and one outbound link to `studies.screening_url`. It renders no
`<form>`, no `<input>` and no server action, and `tests/intake.test.ts` asserts
that it stays that way.

Consequences:

- **Identity is the external reference, not the email.** `participants.external_ref`
  holds the opaque Qualtrics response ID, unique per study. `recordQualtricsIntake`
  creates a participant and an application row and writes **no**
  `participant_contacts` row at all. Contact details are added later, by someone
  who needs them to arrange the initial visit — an explicit, audited act rather
  than a side effect of intake.
- **D-013 is narrowed, not revoked.** The email-based duplicate rule still governs
  staff-entered contacts and the IMPORT route; it is simply no longer the entry
  point. A repeat external reference is refused outright rather than merged, since
  two rows for one response would double-count the person in a flow diagram.
- **PUBLIC_FORM survives in the enum.** Postgres cannot drop an enum value safely,
  and rewriting historical rows to hide where they came from would be falsifying
  the record. `ACTIVE_APPLICATION_SOURCES` is what code may create; the seed was
  changed to IMPORT so even it stops producing PUBLIC_FORM rows.

**On the future integration:** no transfer is implemented. There is no HTTP
client, credential, webhook or scheduled pull in this repository, and
`tests/intake.test.ts` asserts it. `qualtrics_field_mappings` configures which
fields *would* move, per field, off by default — and a check constraint refuses
any mapping whose source class is IDENTIFIABLE or RESEARCH. That refusal is a
database constraint, not a promise made by application code: a mapping for a
name, an email or a screening answer cannot be stored, not merely ignored.

`studies.qualtrics_mode` is DISABLED or TEST_ANONYMIZED. There is deliberately no
live mode to switch to; adding one is a migration plus a recorded decision.

**Open:** moving identifiable data would need explicit authorization and would
change `FIELD_CLASSES_NEVER_TRANSFERABLE`, the check constraint and this entry
together. None of that is done here.

## D-032 · 2026-09-11 · Consent is two decisions, and the physical one can carry authorizations

Founder decision, from the 2026-09-11 meeting.

The study has two consent moments, not two wordings of one:

- **DIGITAL** — accepted remotely in the screening platform, before any datum
  about the person is collected, their name included (D-031).
- **PHYSICAL** — signed in person at the initial visit, and the only one that can
  carry extra authorizations such as an interview or appearing in a documentary.

The enum values are deliberately generic. The platform's name is configuration,
so screening somewhere other than Qualtrics is not a migration.

**What had to be relaxed, stated plainly.** Migration 0003 enforced *one* active
consent per participant via a partial unique index, which makes holding both
impossible. Migration 0008 replaces it with one scoped per `(participant, type)`.
The old invariant no longer holds — that is the point of the change, not a side
effect. It is reversible: drop the new index, recreate the old one, no row is
deleted. Existing rows are backfilled to DIGITAL; under non-negotiable 9 all of
them are synthetic, so no real decision is relabelled. **If that ever stops being
true, the backfill must be revisited before this migration runs** — retyping a
real consent falsifies a record of what a person agreed to.

`startConsent` supersedes only within the same type. Starting the physical
consent must not quietly retire the digital one.

**Authorizations are rows, not columns.** `consent_scopes` is configuration per
study; a consent stores the granted codes in `granted_scopes`. Boolean columns
named `allows_interview` / `allows_documentary` were considered and rejected:
that is one trial's media plan, and as columns it would sit in every study's
schema (non-negotiable 6). A check constraint keeps the array empty for a DIGITAL
consent, and the checkboxes are never pre-ticked — a pre-ticked box is not
consent. `tests/consent-types.test.ts` asserts no identifier in the schema or the
domain names a specific authorization.

**Which arms sign in person is configuration, not a rule in code.**
`study_arms.requires_physical_consent`. The application never decides that a
control arm needs less than an experimental one; `missingConsentTypes` subtracts
what is recorded from what researchers configured, and an unallocated participant
is reported as missing nothing, because nobody yet knows which arm they are in.

**It is advisory only.** Nothing refuses an action because a consent is missing —
the same reasoning as D-021. A visible gap gets fixed; a blocked screen gets
worked around.

## D-033 · 2026-09-11 · Cohort size is configuration, checked once, and overridable

Founder decision, from the 2026-09-11 meeting: an experimental cohort forms with
between 6 and 8 participants.

**Those numbers are data, not code.** `cohorts.min_size` / `cohorts.max_size` are
configured per cohort (non-negotiable 6), and `tests/cohort-rules.test.ts`
asserts that neither 6 nor 8 appears as a constant in `src/domain/cohort.ts`. A
cohort with no bounds configured is unbounded, not implicitly 6–8.

**Where the rule bites.** Only when a cohort is marked ACTIVE. Assignment is
still never refused on size — that remains the operational judgement D-023
describes, and a cohort has to be allowed to pass through being too small on its
way to being the right size. The question "is this cohort ready to run" is asked
once, at the moment someone says it is running.

**And it is a speed bump, not a wall.** A refused activation hands the counts
back to the form, which turns into a confirmation with a required one-line
reason. The reason lands on the audit row, together with the member count and the
bounds — so a cohort of five that ran anyway is answerable, rather than either
impossible or invisible. `sizeIsCheckedAt` statuses always record those numbers,
override or not.

The detail page also warns *before* the button is pressed. Someone about to
activate a short cohort should find that out in time to go and fill it.

**`capacity` was renamed to `max_size`, not duplicated.** Two columns meaning
"how many fit" would drift apart. A rename preserves every value and is
reversible with one statement; `capacity` was already informational (D-023), so
nothing that read it was enforcing anything. Readers outside this repository
would break — inside it, all of them are updated in the same commit.

## D-034 · 2026-09-11 · A cohort can name its arm, and then the arm is enforced

`cohorts.arm_id` is nullable and null by default, so every cohort that existed
before this phase keeps taking anyone. Once a cohort names an arm:

- A participant allocated to a different arm is **refused**. This is data
  integrity, not a clinical rule — their recorded allocation and the group they
  actually attend would disagree, and every attendance figure built on the cohort
  would then be wrong. It is the same category of refusal as the duplicate
  allocation in D-021.
- A participant with **no allocation recorded** is also refused, and this is the
  deliberate half: they are not compatible by default. Assigning someone to an
  arm-specific cohort before anyone knows their arm is exactly the accident this
  exists to prevent.

**Moving between cohorts is one action.** `transferToCohort` removes and
re-inserts inside a single transaction and writes a `cohort_assignment.moved`
audit row carrying `movedFrom` / `movedTo`. Done as "remove, then assign" there
is a moment where the person belongs to no cohort, and if the second step fails
they simply stay there — the history then reads as an unexplained departure
followed by an unexplained arrival. Both assignment rows remain historical, as
before.

## D-035 · 2026-09-11 · Per-participant responsibles, the initial visit, and one more free-text field

Founder decision, from the 2026-09-11 meeting.

**Responsibles.** `participant_responsibilities` answers "for this person, who
runs the initial visit, and who takes or sets up the headset when that is someone
else". Cohort-level staffing (`cohort_staff`, D-022) is not duplicated — this is
the narrower question. Historical: revoked, never deleted.

One active holder per role, enforced by a partial unique index. Two people
simultaneously responsible for the headset is how a headset ends up with nobody
carrying it, so a new assignment supersedes rather than joins.

**Unlike `cohort_staff`, this grants no visibility.** D-022 flagged that a cohort
staffing row widens what someone can see precisely because that is unusual; this
one does not, the audit row says so explicitly (`grantsCohortVisibility: false`),
and the UI says so in Spanish. Widening access stays a permission change.

**The initial visit.** `initial_visits` is the in-person appointment where the
physical consent is signed and the equipment is handed over — distinct from
`screenings` (earlier, about eligibility) and from `cohort_sessions` (later, per
cohort). Historical in the same way screenings are: a visit that happened is not
edited into a different outcome, a repeat is a new row, at most one open at a
time.

**Accepted risk, stated plainly.** This adds the two most open free-text fields
in the application: a location (200 chars) and operational notes (500). That is a
real widening of the line D-019 drew for screenings, taken because "aparcar
detrás, el portero abre a las 9" is logistics, and refusing to store it does not
delete it — it moves it to WhatsApp where nobody but the sender can see it.

Mitigations, none of which make it *safe*, only small:
- Capped in the domain, in the server action and in a SQL check constraint.
- The form says, in Spanish, that clinical information does not go there.
- **Never copied into an audit snapshot.** The log records `hasNotes`, not the
  note. The audit table is append-only, so anything written there could not
  later be erased; this way the text lives in exactly one place.
- Never logged.
- Dropped from the audit history's changed-field list entirely.

Revisit if notes start carrying narrative.

## D-036 · 2026-09-11 · The next step names a missing record, never a judgement

`src/domain/next-step.ts` answers "what is outstanding for this person". Every
value is a statement about a MISSING RECORD: `RECORD_ALLOCATION` means the
allocation field is empty, not that the participant should be randomized, is
ready to be, or deserves to be.

The distinction is the whole point. A function that said "ready for
randomization" would be making a clinical judgement with a friendly label on it
(non-negotiable 3). Three consequences are visible in the code and locked by
`tests/next-step.test.ts`:

- **It never reads eligibility.** An INELIGIBLE participant's next step is still
  whatever record is missing; the eligibility badge beside it is what tells staff
  not to proceed. The app does not quietly withhold a step because it has formed
  an opinion. A test asserts the module's source mentions no eligibility value.
- **It never invents a requirement.** A physical consent is "missing" only where
  `requiresPhysicalConsent` says the arm signs one, and `null` (not yet
  allocated) is never read as `false`.
- **Only two steps get visual weight**, and neither ranks a participant: a booked
  visit with no outcome, and a booked visit with nobody running it. Those fail
  silently; everything else is simply work not yet done.

It is computed only for a viewer holding both `screening.read` and
`consent.read`. A step derived from a partial view would be a confident, wrong
instruction.

## D-037 · 2026-09-11 · The audit log becomes readable, in a redacted form

The audit log has been written since Phase 0, but nothing in the product could
read it back, which made "consultar el historial de cambios relevantes" a
database task. `src/services/audit-trail.ts` is that read and only that read — it
contains no insert, update or delete.

Audit rows are keyed by the entity they changed, so "this participant's history"
means the participant plus every screening, consent, randomization, cohort
assignment, responsibility and visit belonging to them. Those ids are gathered
and matched in one query.

**What is shown: the action, when, who, and the NAMES of changed fields. Not
their values.** `before_json` / `after_json` can carry contact fields on rows
written by earlier phases (research-data-boundaries, open item 4). Sensitive
names are dropped from the list entirely rather than shown redacted: "email ●●●"
still tells the reader an email was touched, which in a study this small is
itself informative.

Snapshot values are reachable through `includeSnapshots`, which the participant
panel deliberately does not pass. Exposing them carries its own retention
question, and a panel that quietly showed them would settle that question by
accident.

Access requires `audit.read` — held by ADMIN and STUDY_MANAGER today.

## D-038 · 2026-09-11 · VR logistics reuses what exists rather than restating it

Phase 6, approved at the 2026-09-11 meeting. `devices`, `device_assignments` and
`device_incidents` track equipment. Everything here is asset data attached to a
participant *code*; no column holds anything research-related.

**What is deliberately absent, and why.** The brief asked not to duplicate
existing entities, and two obvious columns were left out for that reason:

- **No `responsible_user_id` on an assignment.** Who handles a participant's
  equipment is `participant_responsibilities` with role VR_EQUIPMENT (D-035). A
  column here would be the same fact written twice, and the two would disagree
  the first time somebody changed one. The logistics views join to that table, so
  the dashboard and the participant page cannot contradict each other.
- **No `next_session_at`.** That is `cohort_sessions` for the participant's
  cohort, read at display time. Copied onto the assignment it would go stale the
  moment a session moved.

**Readiness is reported, never inferred (D-003).** The default is UNKNOWN rather
than NOT_READY, because "nobody has told us" is a different fact from "it does
not work". NEEDS_SUPPORT is its own value rather than a flavour of NOT_READY, the
same argument D-024 makes about TECHNICAL_FAILURE: folding them together loses
the one that requires someone to act. A test asserts the domain module contains
no telemetry or last-seen inference.

**The device lifecycle goes backwards, unlike the cohort one.** D-023 made the
cohort lifecycle strictly forward because sessions depend on the stage. Logistics
is different: shipments get recalled, returns get cancelled because someone kept
the headset for one more session, devices come back from maintenance to the
shelf. Refusing those would make staff record something untrue. What *is* refused
is a jump that skips the physical world — AVAILABLE straight to RETURNED, from
somewhere it was never sent.

**What logistics refuses, and why each refusal is integrity rather than
judgement:** a device already out cannot be re-assigned, a participant cannot
hold two, and an assignment cannot be closed while the device has not come back
or an incident is still open. The first two are physically impossible and a
record saying otherwise would make every later figure wrong; the third is the
mechanism by which a broken headset gets forgotten.

**Incidents are about equipment.** There is no category, and no column, for
something that happened to a *person* — an adverse event is Category C and
belongs in the institution's approved system. The form says so in Spanish, the
description is capped at 500 characters, and its content is never copied into an
audit snapshot (the D-035 rule). A test asserts no incident kind names a clinical
concept.

**The logistics screen shows participant codes, never names**, even though the
LOGISTICS role holds `participants.contact.read`. An address is needed on a
shipping label, not on a dashboard, and an operations screen listing everyone's
name is a re-identification surface for anyone walking past it.

## D-039 · 2026-09-11 · Message templates, and what a send record is allowed to hold

Phase 7, approved at the 2026-09-11 meeting. `communication_templates` holds
reusable messages organised by the stage they belong to; `communications` records
that one was sent.

**Nothing sends anything**, and nothing in the schema could (D-004). No API
token column, no queue, no scheduled-send table, no webhook.
`tests/communication.test.ts` asserts the absence across the domain module, the
service and the server actions, rather than trusting it — the same
absolute-guarantee argument D-018 makes about randomization. A system that
*could* send an unapproved message to a participant would eventually send one.

**The variable allow-list is the safety model.** A template may contain only
`codigo`, `nombre`, `fecha`, `hora`, `lugar`, `responsable`, `cohorte`, `enlace`
and `instrucciones`. Nothing clinical, no eligibility, no consent status, no
allocation, no email address, no phone number. A body using anything else is
refused on save, and the placeholder pattern is deliberately permissive about
what it *captures* (any `{{word}}`) so that an unrecognised placeholder is caught
rather than silently passed through and sent as literal text.

`nombre` needs `participants.contact.read` to render. Without it the placeholder
falls back to the participant code rather than being blanked: "Hola P-000042," is
honest about what the sender could see; "Hola ," just looks broken.

`renderTemplate` is not a template engine — one pass of literal replacement, no
conditionals, no loops, and a value containing `{{nombre}}` is inserted as those
characters because the scan runs over the original body, never over its own
output. Unsupplied values render as `⟨fecha⟩` rather than as nothing, because a
message reading "nos vemos el  a las " gets sent and one reading "nos vemos el
⟨fecha⟩" gets fixed.

**THE RENDERED MESSAGE IS NEVER STORED.** `communications.template_body` holds
the template *with its placeholders intact*. That answers "what did we send
P-000042 on the 4th" without copying their name, date and location into a second
table. The composer builds the rendered text in the browser, shows it, copies it
to the clipboard — and the form that marks it as sent submits the template id and
nothing else. A hidden field would be exactly how a rendered message ends up in
the database.

There is **no inbound path and no reply column**: this application never holds a
WhatsApp conversation, which is what "no almacenar conversaciones" asks for.

**Statuses are SENT and SKIPPED only.** No DELIVERED, no FAILED. Nothing here
observes delivery, and a status the application cannot verify would be a claim
rather than a record.

**Recording a send needs `communications.read`, not `.manage`.** The facilitator
who pasted the message is the person who should be able to say they did;
authoring a template is the privileged act.

**Message templates moved out of the content system.** `CONTENT_TYPES` keeps
EMAIL_TEMPLATE and WHATSAPP_TEMPLATE so existing rows stay readable, but
`AUTHORABLE_CONTENT_TYPES` no longer offers them and the server action refuses
them. A message is plain text with placeholders organised by stage, not a page of
typed blocks with a URL key — and two places to write the same message is exactly
the duplication the brief asked to avoid.

**Operational account.** Which WhatsApp account staff paste into is outside this
application's reach; it is recorded here as a standing instruction on the
communications screen and as an open item below, not as a setting this app can
enforce.

## D-040 · 2026-09-11 · The overview answers "what needs a person today"

The home screen kept counts and one link. It now carries an attention panel that
gathers, in one place: determinations parked for review, eligible people with no
allocation recorded, cohorts at the edge of their configured size, and device
assignments whose step is waiting on somebody.

Three rules it follows:

- **Every row links to where the work is done.** A dashboard that reports a
  problem without taking you to it gets read once.
- **Each section is gated by the permission that owns its data**, so a
  facilitator does not see a logistics queue they cannot act on and a researcher
  does not see one at all.
- **Nothing merely in progress appears.** A cohort still filling and a device
  that left yesterday are not problems. Showing them would make the panel
  wallpaper, which is the failure mode of every operations dashboard.

It shows counts and codes, never a participant name, even for a viewer entitled
to read one: this is the screen most likely to be left open on a shared monitor.

## D-041 · 2026-09-11 · Messages divide by stage AND session, and a channel message never names a person

Founder clarification after Phase 7 shipped: WhatsApp does not need to be
connected to CLP Hub at all — what the team needs is every communication
**divided by stage and by session**, ready to copy into the relevant channel.

Three consequences.

**Session is a foreign key, not a label.** `communication_templates.session_template_id`
points at the programme row, for the reason D-029 gives about content: renaming a
session must not orphan the messages about it, and a text field like "Sesión 1"
drifts the moment two people spell it differently. Null means the message is not
about a session — a waiting-list note, a closing message — and those sort last
within their stage rather than first.

**A message is addressed to a cohort channel or to one person.**
`audience` is PARTICIPANT or COHORT_CHANNEL. The distinction is not cosmetic; it
changes what the message may contain:

> A COHORT_CHANNEL template may not use `{{nombre}}` or `{{codigo}}`.

A group channel is read by every member of the cohort. "Hola María" pasted there
tells six other people that María is in this study, and "Hola P-000042" is no
better — inside a cohort of eight, a code addressed to one person is trivially
matched to whoever replies next. Both are refused at save time, the variable hint
list shrinks to match so the rule is visible before it bites, and
`tests/communication.test.ts` locks it down along with the seeded templates.

The audience is fixed once a template exists. Re-scoping one that staff already
use would silently change what is legal inside it.

**A channel message is recorded once, against the cohort.**
`communications.participant_id` becomes nullable and `cohort_id` joins it, with a
check constraint keeping exactly one of them set — the old guarantee "every send
has a subject" widened rather than weakened. Expanding a channel message into a
row per member was considered and rejected: the log would assert that each person
was written to individually, and their own page would then show a personal
message they never received.

**Still nothing sends anything.** This changes who the copied text is addressed
to, not who copies it. There is no client, credential or endpoint, and the tests
that assert their absence are unchanged.

## D-042 · 2026-09-11 · The public landing page is the Clear Light recruitment site, built from the V3 handoff

`/` stops being a generic design-foundation shell and becomes the Spanish
recruitment landing page for the trial, built to the V3 design handoff (eight
locked sections, one living light, a feathered human reveal, one dark theme).
Full description in `docs/landing-page.md`.

Four choices worth recording.

**The copy is a typed module, not messages and not the database.** Recruitment
copy is neither a staff UI string (messages/*.json, D-009) nor participant
session content (the versioned content model, D-029). It changes through review,
not through a dashboard, and it must be diffable against the approved protocol
wording. So it lives in `src/content/landing/clear-light.ts` with tests that pin
the rules that protect participants (no dashes, one CTA label, two identical
groups, no promised outcome). Moving it into managed content later is an open
question, not a rejected one.

**Unresolved protocol values are markers, and production refuses to publish
them.** A missing criterion or contact renders as `FALTA CONTENIDO APROBADO:
KEY` outside production. When `APP_ENV` is `production` and any marker remains,
the route renders a holding page. Nothing invented reaches the public, and the
gate is in code rather than in a checklist. The Qualtrics URL is configuration
(`studies.screening_url`, D-031) and drops out of the list once set.

**The only outbound link sits after the randomization explanation.** The nav and
hero "Comprobar si puedo participar" anchor to the final invitation; the
outbound Qualtrics link exists only there. The brief requires the two groups to
be explained before the CTA, and a visitor who skips ahead does so by their own
click.

**The scroll engine is vendored verbatim and loaded as a script.** The
scroll-craft engine (`public/landing/scrollcraft.js`) is the mechanism the
handoff asked for; its rule is that it is never edited per project, so it is not
bundled, linted or typed. Page code drives everything bespoke from the `--sc-p`
variable it publishes. Pinned acts exist only on wide, motion-allowed, scripted
viewports; every other reader gets the same content stacked in document flow.

Not done here, on purpose: no analytics, no form, no captions invented for the
film, no team section, and no documentary onboarding photos that the team has
not supplied. The old `LandingNav`, which listened to window scroll, is removed.

## D-043 · 2026-09-13 · Automation prepares work; it never delivers any of it (Phase 8)

Phase 8 lands the last planned tables — `study_events`, `automation_rules`,
`scheduled_actions`, `tasks`, `alerts` (migration 0015) — plus a cron-invoked
processor and the `/equipo/tareas` and `/equipo/alertas` surfaces. Full
description in `docs/automations.md`.

Six choices worth recording.

**READY is the end of what the system can do alone.** A processor that walks a
queue of due reminders is one HTTP client away from being a mailer, so Phase 8
does not weaken D-004 or D-039 — it restates them in a place where they are
easier to break. `scheduled_actions.status` has no SENT and no DELIVERED; DONE
is a person saying they acted. `tests/automation.test.ts` asserts that no HTTP
client, credential or endpoint exists across the domain module, the service and
the processor route, the same way D-018 makes randomization an absence rather
than a set of guards.

**AUTOMATIC stays in the vocabulary and is refused at save time.** The design
called for three delivery modes and the enum keeps all three, because deleting
the value would lose the record of what was intended. What must never exist is a
STORED rule claiming it — the team would believe their reminders were going out
on their own. It is refused in the domain (`isDeliveryModeAvailable`), in the
service (`createRule`) and by a check constraint. Refusing at save time rather
than at execution time means the misunderstanding surfaces while somebody is
still looking at the form.

**An event carries two timestamps, and that is what makes one engine enough.**
`occurred_at` is when the fact was recorded; `anchor_at` is what a rule's offset
is measured from. "Immediately after the application" is the same instant for
both. "24 h before session 2" anchors on the session's start, which is still in
the future when the event is written. No rule has to know which kind it is
reading, and `scheduled_for = anchor_at + offset_minutes` is the whole
calculation.

**Rule conditions are a closed allow-list of operational predicates.** Eight
named booleans — `participantActive`, `sessionScheduled`, `deviceOut` and so on
— with no operators, no values and no field access. This is the same safety model
as `TEMPLATE_VARIABLES` (D-039) and the same reasoning as non-negotiable 3: a
rule that could read an arbitrary column would eventually branch on a screening
result. `consentActive` asks whether a consent row exists and stands, never what
it granted. An unknown key in a stored row is dropped rather than honoured or
thrown on, and raises `RULE_MISCONFIGURED`.

**The go/no-go is taken when the action is due, and the snapshot is never
consulted.** `snapshot_json` exists so somebody can later see what the world
looked like when the action was planned; the decision reads the state as it is at
execution. A reminder scheduled on Monday for a participant who withdrew on
Tuesday is SKIPPED with the unmet condition named. There is no grace window
either: an action the processor missed on Friday is prepared on Monday with its
original time visible and marked late, because dropping it silently would hide an
outage. Rescheduling or cancelling cancels the open actions against that subject
rather than editing them, so the audit trail of what was planned survives.

**Alerts answer four open questions the same way: surface it, name it, let a
person decide.** "Should recording an allocation for a participant without active
consent raise an alert?" — yes, CRITICAL. "Should an under-sized cohort activated
with an override raise one?" — yes, WARNING. So do a headset past its return date
and an exclusion recorded with no reason. Every alert kind is about the DATA:
something missing, late or inconsistent in the records the team keeps. None is a
judgement about a participant, and none can be, because the sweeps that raise
them read only operational columns. An exclusion count is raised against the
STUDY rather than against one of the excluded people. Severity is fixed in code
rather than configurable, because a team that can turn "allocation without
consent" down to INFO will, on the week it fires. Nothing resolves its own
alerts: a sweep that did would erase the record that something was wrong for a
fortnight.

**No sweep contains a trial-specific number.** Each reads either a configured
bound (`cohorts.min_size`) or a fact with no threshold at all. A check like "warn
48 h before the session if the headset is not ready" has this trial's number in
it, so it is a rule row — event `SESSION_SCHEDULED`, negative offset, action
ALERT — and the seed ships one as a worked example. A test asserts the sweep
bodies contain no bare duration or group-size constant (non-negotiable 6).

Not done here, on purpose: no reschedule path for a session (so
`SESSION_RESCHEDULED` is in the vocabulary and not yet emitted), no approval
workflow behind `communications.approve`, no per-study on/off switch for sweeps,
and no delivery of any kind.

## D-044 · 2026-09-13 · Study settings and team membership are the last two stub sections

`/equipo/configuracion` and `/equipo/equipo` stop being "Próximamente" cards.
Neither needed a migration: `studies` already carries what settings edits, and
`user_roles` has carried grant/revoke history with `granted_by` since migration
0001.

**This application cannot create a login, and should not be able to.** Staff
accounts live in Supabase Auth. An app that could mint one would be an
account-creation surface sitting behind a single compromised session. Someone is
invited through Supabase, appears in `/equipo/equipo` once they exist, and is
then GRANTED a role — which is the part that is this application's business and
the part that is audited.

**A grant is never deleted.** Revoking stamps `revoked_at` and `revoked_by`, so
"who could see this in March" stays answerable. Roles are not exclusive: someone
can facilitate and handle logistics, and forcing a single role would push the
team into granting the broader of the two.

**Settings edits are audited with before and after, because they change what the
application does.** The screening URL is where every applicant is sent (D-031);
the timezone is what every date on every screen is rendered in; the status is
what the processor uses to decide which studies to work through. A silent change
to any of them would be indistinguishable from a bug.

**Automation rules are configuration, so they are edited here** rather than on
the communications screen. `study.settings.manage` gates the whole section — a
facilitator who can use a template should not be able to change when it fires.

**And the stub route is gone.** `[section]/page.tsx` answered any unknown path
under `/equipo` with a "Próximamente" card. That was right while sections were
still arriving; now that every nav entry has a route, it would turn a typo into
a false promise. A wrong path is a 404, and `tests/settings.test.ts` asserts
every nav entry has a page.

## D-045 · 2026-09-13 · Message files are checked by tests, not by opening the page

Running the new screens in a browser surfaced two message-file bugs that had
been shipping for a while and that no gate could see. Both are fixed, and both
now have a test, because the failure mode is the same: `typecheck`, `lint` and
`vitest` all passed while every team page logged an error on load.

**An audit action keeps its dot; its message key does not.** `audit.action` was
keyed by the stored action — `"participant.created"` — and next-intl reads a dot
in a key as nesting, so it rejected the whole namespace as malformed on every
render. The stored action is not negotiable: `<entity>.<verb>` is the database
vocabulary and `src/audit/record.ts` validates that shape. So the MESSAGE key
uses `__` instead and the separator is translated at lookup. `tests/messages.test.ts`
now refuses any key containing a dot.

**A literal brace in a message has to be quoted.** Two strings showed the
template syntax to the author — "no puede usar {{nombre}}" — and ICU reads `{` as
an argument opener, so they threw MALFORMED_ARGUMENT at render. The fix is
`'{{'nombre'}}'`; the test now parses every string in every locale as ICU.

**And every audit action a service writes must have a label in every locale.**
The audit panel deliberately falls back to the raw key rather than hiding an
entry, so a missing label is cosmetic — but forty of the sixty-five actions were
falling back, which is half the history screen in snake_case. The test collects
the actions from the source rather than from a list somebody has to remember to
update, and fails both ways: a missing label, and a label for an action nothing
writes.

The locale files are also now checked for key parity, so a string added in
Spanish and forgotten in English fails before it reaches a screen.

## D-046 · 2026-09-14 · The hero and sections 2 and 3 are one opening sequence driven by events, not scrubbing

The founder supplied higher-resolution renders of both hero layers (3344x1882)
and an 8-second clip of the seven light bodies gathering into one light, which
then sinks to the bottom of the frame and rises to the top. That is the
handoff's own "light below section 2, above section 3", filmed.

**One pinned stage on desktop, starting in the hero.** `opening.tsx` puts the
hero, "El porqué" and "El qué" in one pinned act over the hero media; the stacked
variant (mobile, reduced motion, no JS) is the same three flow sections as
before. A first attempt put a scrubbed act under sections 2 and 3 only; the
founder rejected it because the gathering must happen in the hero, and because
scrubbing frames felt clunky.

**Scroll triggers events; the clip plays at its own rate.** Act progress picks a
destination; `light-sequence.tsx` plays the clip to that destination's rest
frame (0, 5.25s sunk, 7.92s risen) and the copy follows the playhead, so each
text arrives when the light does. Forward motion always stops at the next rest
and dwells 2.4s, so continuous scrolling cannot skip "El porqué"; the reader is
never held (leaving the pin cuts to "El qué"). Going back, anchor links and
keyboard focus dip to dark and cut rather than rewind, because reverse playback
means seeking backwards frame by frame, which is exactly the stutter that was
rejected. The alternative, text in normal flow over a sticky clip, was rejected
because moving copy would pass over the orb and the reveals could not be
synchronised with it.

**The handoff from still to clip is registered, not approximated.** The clip's
first frame differs from the still by a measurable scale and offset (fitted on
the seven heart lights). A transform in container units undoes it at rest and
eases away once the bodies move, so the switch is invisible while the still
keeps its full resolution.

**Anchors and focus.** The pinned panels share one sticky box, so `#porque`
cannot point at the panel. Anchor spans sit in the act's scroll track and take
the ids only while the pinned stage is showing; the server markup gives them to
the stacked sections, so no-JS and mobile anchors keep working.

**Hero pixelation was the pipeline, not the source.** The derivative was a
1600px WebP at quality 82, which `next/image` re-encoded at its Next 16 default
quality of 75 and a retina screen stretched. Masters are now full resolution at
WebP 95/92, served at quality 90 (`images.qualities` in next.config.ts). The
CSS `--exit` shrink and fade on the hero is removed in both variants.

**Section 3's film is a YouTube embed**, per the founder, loaded only on click
(`youtube-nocookie.com`), with a 16:9 preview cropped from the physical hero
photograph and no text beneath it. `SUBTITULOS_VIDEO` is no longer rendered as
a marker but still blocks publication.

**Two page-wide fixes found on the way.** `.cl p` and `.cl h1, h2, h3` reset
margins at a higher specificity than every component class, so intended gaps
such as `.hero__support` and `.que__body` were zeroed; the resets now use
`:where()`. And changed derivatives get new file names (`-hd`, `-circle`),
because the image optimizer and browsers cache by URL.

## D-047 · 2026-09-14 · Section 5 uses supplied photographs, step 3 is cohort assignment, and the ground is true black

**Step 3 changed at the founder's direction.** "Decide con toda la información"
(consent information before joining) became "Asignación a tu cohorte": if
selected, the person is assigned to a study cohort and a visit is arranged to
hand over and explain the headset. This departs from the handoff's locked
"questionnaire, conversation, informed decision" sequence; the founder outranks
it, but two things need protocol review before publication: the three steps no
longer mention informed consent (the page still says interest is not consent,
in the invitation and FAQ), and "cohorte" appears before section 6 explains
random assignment to two groups, so a reader could take the cohort for the
group. The em dash in the supplied wording is not rendered; the numeral and the
label are separate elements and the page bans em dashes.

**The FOTOS_INCORPORACION marker is retired.** It existed because section 5
had no photographs; the founder supplied three. They are generated images, so
their approval and public-use rights join the hero participants in the pending
list rather than blocking the page as a marker. The source file numbers do not
follow the step order (`01-habla` is the conversation); the mapping is by what
each image shows.

**The fade is black, and the ground is true black.** `--sc-canvas` moves from
`#080c0d` to `#000`, which every scrim and fade already mixes from, so the
footage and photographs sit on the same black as the page. The section 5 fade
uses the stops the founder proposed (0, 37, 58, 78%) in that token rather than
the proposed `#050708`, plus a top and bottom fade so the photograph has no hard
edge while the stage slides in and out. The three descriptions now share one
grid cell, so the slot grows to the longest; the previous fixed-height slot
would have let step 3 overlap the supporting line.

## D-048 · 2026-09-15 · Section 4 shows one supplied image per stage, and the timeline's active node is its own dot

**Seven images replace the interim footage.** The founder supplied one image per
stage (`stock-images/Etapas/S0.png` to `S6.png`). They sit on black at mixed
aspect ratios, from 3:2 to a 2.33:1 film strip, so they are shown whole rather
than cropped into the previous square frame: each image is its own box, sized
to fit the middle column and the height above the timeline, with a feathered
mask on its real edges (several run content right up to an edge, which would
read as a hard line on the black page). With no clips left, `stage-media.tsx`
and the phase-footage encoding in `scripts/landing-media.mjs` are removed.

**The blue dot is gone; the node's own dot marks the active stage.** The
`.timeline__lit` accent dot was misaligned because it carried an engine cue,
and a cue writes an inline `transform` that replaced the dot's centring
translate. It also painted above the travelling light. The active stage is now
shown by the same white dot growing and brightening, driven by CSS against
`--sc-p` over the stage's window (the section 5 step-rail pattern), and the
travelling light sits in its own layer above the nodes so it passes over each
dot.

**Stage names use the founder's `#887cde`** (5.98:1 on the black ground). A
first pass used the founder's `#624d7b`, which measured 2.87:1, below the 3:1
large-text minimum; the founder then chose the brighter shade. Names take a
heading line height (1.08) instead of inheriting the body copy's, and the right
column's minimum grows from 16rem to 19.5rem (the left shrinks to 15rem) so
every name sets on one line; the image column gives up about 7% at 1440.

## D-049 · 2026-09-15 · Section 6 explains the trial, and its split is an event with one geometry

**The lights left their lines.** The lights moved in a straight diagonal driven
by `--sc-p` while the lines were SVG curves drawn by a dash offset. Chrome
computes dashes in screen space under `vector-effect: non-scaling-stroke`, so
`pathLength` did not hold and the lines looked complete while the lights were
still 15% short; the two only met at the very end, and the split happened
while the diagram was still entering from the bottom of the viewport.
`split-stage.tsx` now builds both curves from the diagram's measured pixels
and places each light at a distance along its own curve, drawing the line to
just behind it. Following the founder's direction for the opening sequence
(D-046), it is an event, not a scrub: it waits until the diagram is wholly on
screen, pauses 600ms and plays once.

**The lines take the light's colours.** A gradient from transparent at the fork
through violet to a pale warm tint at the light, at the founder's request. This
is a narrow exception to "Living Teal is the only interface accent": the lines
belong to the light imagery, not the interface.

**The copy explains a randomized controlled trial.** The founder chose, from
three drafts, the plain comparison framing ("Dos grupos para saber si la
experiencia ayuda."), and for the group text a role-based draft that says what
each group contributes to the comparison and nothing about what the control
group receives, so it cannot contradict whatever the protocol says (waiting
list, usual care or an active comparator). It still has not had clinical or
ethics review.

**The markers are not drawn in section 6, but still block publication.** At the
founder's direction the yellow `CONDICION_GRUPO_*` and `ETIQUETAS_GRUPOS`
markers no longer render here. The keys stay in `missingContentList()`, so
production still shows the holding page until the group wording and labels are
approved.

## D-050 · 2026-09-15 · Section 6 follows scroll again, the control group "receives a similar experience", and labels move to Poppins

**Scroll, not an event.** Having seen D-049's timed split, the founder preferred
the split to follow scrolling. Unlike the opening footage (D-046), where
scrubbing frames felt clunky, this is geometry, so it scrubs smoothly: the
lights wait at the fork until the whole diagram is up from the bottom of the
viewport, travel as it rises and reverse on the way back, with a small inertia.
D-049's single geometry stays, so the lights remain on their lines.

**The heading returns to "La asignación se realiza al azar."** The trial
explanation in the body stays.

**The control group "recibe una experiencia similar para comparar."** The
founder's wording, so that patients are not discouraged by the prospect of
being in the control group. This supersedes D-049's protocol-neutral draft and
is a factual claim about the control condition: **it must match the
protocol**. If control is a waiting list or usual care, this line would
mislead people deciding whether to take part, and has to change before
publication. The body now says the same ("el otro en una experiencia
similar"). `CONDICION_GRUPO_CONTROL` still blocks publication.

**Group names get distinct gradients.** Violet to pink and teal to blue, at
matched lightness, so the groups are told apart without either looking
brighter. The lights themselves stay identical.

**Poppins for eyebrows, group names and the closing line.** The 0.72rem IBM
Plex Mono eyebrow rendered pixelated on black; eyebrows and the section 3 facts
move to Poppins at 0.85 to 0.95rem. The closing line ("misma importancia") is
larger with a slow shimmer that stops under reduced motion and "Pausar
animación". Hovering a light or its text brightens that side.

## D-051 · 2026-09-15 · Section 6's lights reunite into section 7's light, and section 7 gets general answers instead of markers

**One journey, driven by scroll.** At the founder's direction, after the group
text is read the two lights leave their lines, travel down and reunite at the
top of the participant photograph, where they become section 7's light, which
then sinks into the heart. This is the handoff's `HEART_DISSOLVE` beat ("the
lights reunite and dissolve into the VR participant's heart center"), which the
page previously skipped: section 7's light used to descend on its own flow
progress. Scrolling back reverses the whole journey. `split-stage.tsx` now
drives section 7's `--t` too, so the descent cannot start before the lights
arrive; the section's CSS fallback is unchanged for reduced motion and no
JavaScript. The lines fade as the lights leave rather than staying as
disconnected tails, since the founder asked that a light never look detached
from its line.

**Section 7's copy, chosen by the founder from drafts.** Every answer is
general and states no protocol fact the team has not supplied:

- Criteria: the two the founder supplied mid-change, "Tener una enfermedad que
  amenaza la vida" and "Hablar castellano" (the first worded like section 2's
  "una enfermedad que amenaza la vida"), followed by a line that remits the rest
  to the call "según todos los criterios aprobados". They are not the complete
  protocol set (no exclusion criteria, age or residence), so `CRITERIOS` still
  blocks publication.
- What participating involves and headset use: only what the page already says
  (seven stages, video calls, VR sessions, home delivery and explanation of the
  headset from step 3). Duration and schedule are promised "antes de empezar".
- Benefits and risks: the minimum ("no se garantiza", "todavía no sabemos"),
  plus that the team will explain them before the reader decides. No risk is
  named, so none needs clinical sign-off yet.
- What each group receives: the section 6 wording, including the control
  group's "experiencia similar" (still subject to D-050's protocol check).
- Withdrawal: "en cualquier momento, sin tener que dar explicaciones", standard
  wording that the ethics committee must still confirm.
- Contact and registry: the team will get in touch after the questionnaire;
  registry and contact details will be published here.

**The markers are gone from section 7, but not from the gate.** The registry
and team markers above the heading are removed along with the in-answer
markers. Every key stays in `missingContentList()`, so production still shows
the holding page. The criteria label moves to Poppins like the other labels.

## D-052 · 2026-09-15 · Footer rebuilt with a design-only contact dialog, cookie consent, draft legal pages, and a lavender accent

**The contact form sends nothing.** The founder asked for a contact form in a
centred modal. Where messages go was put to the founder as a decision, because
any destination changes what the site collects: a message from a prospective
participant can easily contain health information (Category C,
docs/research-data-boundaries.md), and storing it here would need a table,
anti-abuse protection (the same gap as D-015), a legal basis and a privacy
notice. The founder chose design only for now. The dialog is complete, but its
form has no action and makes no request, and submitting says so. A test pins
that. `CONTACTO_FORMULARIO` blocks publication until a destination is chosen.
The dialog asks visitors not to include health information.

**Consent covers the one optional item.** The public pages set no cookie for
an anonymous visitor (the Supabase session cookie exists only for staff), so
the only content that needs consent is the section 3 YouTube film. The banner
styles accept and reject identically, as the AEPD guidance asks. The choice is
stored in localStorage for 12 months and can be reopened from the footer, and
the film asks for consent in place instead of loading YouTube.

**Legal pages are drafts with marked gaps.** `/aviso-legal` (legal notice and
terms of use, since Spanish sites combine the two under LSSI-CE), `/privacidad`
and `/cookies` follow the structure LSSI-CE and GDPR arts. 13 and 14 ask for.
They describe only what the code does, and every fact the team has not supplied
(site owner, controller, DPO, legal basis, retention, processors and hosting
region) is a marker that blocks publication, as is `REVISION_LEGAL`. Nothing
here claims compliance; that is for a lawyer or the DPO to determine. The
founder did not know the data controller yet.

**The pause control stays, as an icon.** The founder asked to remove the
"Pausar animación" link. Removing the control would leave the breathing lights,
fire glow and shimmer with no way to stop them (WCAG 2.2.2), so the founder
chose a small labelled icon button in the footer instead. The team access link
is gone; staff use `/equipo/login` directly.

**Lavender replaces Living Teal as the accent.** At the founder's request,
buttons use a lavender-to-violet-to-pink gradient with dark ink (the darkest
stop is still over 6:1 against the ink), links get a gradient underline, and
the accent token (focus rings, eyebrows, FAQ marks) moves to lavender. This
departs from the handoff design system's "Living Teal is the only interface
accent". Section 6's teal-to-blue control group name is a group colour, not the
accent, and stays.

**Section 7 additions.** The "Posibles beneficios y riesgos" answer carries the
founder's text, moved from "usted" ("obtenga") to the page's "tú" ("obtengas")
with two typos corrected (remunerada, amenazante). A new "Confidencialidad y
protección de datos" answer describes only what the system does (participant
codes, research answers kept in the institution's systems apart from contact
data) and the reader's GDPR rights; `PROTECCION_DATOS` blocks publication until
the DPO or ethics committee approves it.

**Media.** Section 8 uses the founder's footer frame (six bodies around the
fire) in place of the two "CL circle 2" crops, with a soft CSS glow breathing
over the fire. Section 7 uses the founder's 2400px upscale under a new file
name, so caches do not keep serving the old image.

## D-053 · 2026-09-15 · Section 7 photo replaced again, under a new file name

The founder supplied another participant photo (`FAQ-enhanced-image.jpeg`, in
fact a PNG despite the extension; sharp reads it by content), replacing
D-052's upscale. Same pose and composition (near 3:4, matching the section's
portrait frame closely), so no layout change was needed. Written to
`participant-heart-v2.webp`, a new name rather than overwriting
`participant-heart-hd.webp`: this project's media pipeline warns that
`next/image` and browsers cache derivatives by URL, and reusing the old name
during this same change did in fact keep serving the old photo in the dev
server until the file was renamed and the Next.js image cache cleared.

## D-054 · 2026-09-15 · The hero's explicit reveal toggle is removed, not relocated

The founder asked to remove "the buttons on the right corner" of the hero
(the "Revelar a las personas" toggle and its hint text). The first pass moved
the control to bottom-left instead of deleting it, reasoning that it was the
only way keyboard-only and reduced-motion visitors could ever see the
physical layer, per the master brief ("touch: press-and-hold or an explicit
button"; "reduced motion: a stable layered still with an accessible reveal
toggle"). The founder repeated the request with a screenshot of the exact
control and "we dont need it": deleted outright.

Pointer hover and touch press-and-hold are untouched, since neither depends
on the button. Keyboard-only and reduced-motion visitors now see only the
seven light bodies for the whole session; the physical photograph (the Quest
3 headsets, which the master brief calls out as required content: "revealed
people must visibly wear Quest 3 headsets and hold Quest 3 controllers") is
unreachable for them. This is a real, knowing gap against the locked
accessibility requirement, kept because the founder's direction outranks it
per the page's own authority order, and recorded rather than hidden.

Removed with it: the `revealed` state and `.is-revealed` CSS path (dead once
nothing could set it), the `HERO.reveal` copy fields for the button's labels
(`show`/`hide`/`pointerHint`/`touchHint`; the alt text fields stay), and a
`light-sequence.tsx` focus-order special case that existed only to treat the
button as belonging to the hero state.

## D-055 · 2026-09-15 · Two more founder upscales replace the S2 and "responde" photos

`S2-enhanced.jpeg` and `02-responde-enhanced.jpeg` (both in fact PNGs despite
the extension; sharp reads by content, as D-053 already established) replace
the section 4 S2 image and the section 5 "Responde el cuestionario" photo.
Same scenes, higher resolution (3632x2048 for both); no copy or layout change.

`etapa-s2.webp` keeps its name: `tests/landing-content.test.ts` pins the
`etapa-s${k}.webp` pattern for every stage image, so instead of a fresh file
name this one derivative was overwritten in place and `.next/cache/images` was
cleared by hand, as D-053 first had to. `join-responde.webp` has no such test
pin, so it follows the normal rule and becomes `join-responde-v2.webp`; the
superseded file is removed.

## D-056 · 2026-09-15 · The two cache-pinned image names give way; the section 7 photo changes again

D-055 overwrote `etapa-s2.webp` in place, because a test pinned that exact
name, and cleared the dev server's Next.js image cache. The founder still saw
the old photo: some cache this project does not control (very likely the
browser's own disk cache, since the URL for that image never changed) kept
serving the old bytes. The fix is the one the project already documents for
this exact situation: give the file a real new name, `etapa-s2-v2.webp`, and
loosen `tests/landing-content.test.ts`'s exact-match assertion to a pattern
that still pins the stage-index prefix but allows a `-v<n>` suffix. Every
other stage still resolves to its plain `etapa-s${k}.webp`, so this is a
narrow exception, not a relaxation of the naming discipline.

The founder also supplied a third section 7 photo (`FAQ-enhanced-image-3.jpeg`,
2048x2720, in fact a PNG despite the name), replacing D-053's. Same treatment:
`participant-heart-v3.webp`, a new name, superseded file removed.

## D-057 · 2026-09-15 · S2 reverts to the founder's own edit, and a portrait stage image gets a narrower mobile box

The founder edited `claude-handoff-v3/assets/stock-images/Etapas/S2.png`
directly (Affinity, 1838x2048, a different crop from the file D-048 first
used, 1672x941) and asked for it back in place of D-055/D-056's enhanced
swap. New derivative name again (`etapa-s2-v3.webp`), for the same reason as
D-056.

**A portrait stage image needs its own box on the stacked list.** Every other
stage photo is landscape, so `.etapas-list__figure img { width: 100% }` (full
mobile column width) has always kept them a modest height. S2's new crop is
nearly square, so filling that same width made it roughly 390px tall on a
narrow phone, visibly dominating the row the founder was looking at.
`stages.tsx` now flags any stage whose image is taller than it is wide, and
`.etapas-list__figure--portrait` caps that image at 70% width (about 30%
smaller), bringing it back in line with the rest; the rule reads by aspect
ratio, so it will apply automatically to a future portrait stage image too,
not just this one. The desktop pinned panel is unaffected, since it already
sizes by a fixed container height rather than the page's own width.

## D-058 · 2026-09-15 · S2 goes landscape, so the portrait-only narrower box stops applying on its own

The founder re-edited the same `S2.png` landscape (3632x2048, same scene as
D-057's portrait crop). New derivative name again, `etapa-s2-v4.webp`. No
markup or CSS change was needed: D-057's narrower mobile box keys off the
image's own width and height (`media.width < media.height`), so a landscape
S2 falls through to the plain full-width treatment every other stage image
already gets. Verified rendered at 350x197 on a 390px phone, matching the
other stages' proportions, with no `--portrait` class applied.

## D-059 · 2026-09-15 · The hero's revealed-people photo is upscaled

`hero-circle-humans-enhanced.png` (5460x3072) is the founder's upscale of the
same photograph already used for the hero's physical (revealed) layer, not a
different composition: same room, poses, lighting and near-identical aspect
ratio (1.7773 against the original 1.7770), confirmed by eye against the
original before swapping. New derivative name, `hero-physical-v2.webp`, per
this session's now-standard practice; the superseded `hero-physical-hd.webp`
is removed.

The section 3 film poster (`film-poster-circle.webp`) still crops from the
*original* `Numadelics_Magnific Precision Upscale V2` source, not this
upscale: its extract rectangle is pixel coordinates sized for that file's
3344x1882, and recomputing them for the new file's size was out of scope for
"update the hero" alone.

Verified in Chrome at 1440 and 390: the revealed photo still registers with
the luminous light bodies (each headset under its orb, same arc), at rest and
mid-reveal, with no console errors.

## D-060 · 2026-09-15 · Hero physical layer re-rendered again, and the section 3 poster becomes an unrelated photo

The founder re-rendered `hero-circle-humans-enhanced.png` a second time ("without
the weird carpet issue", the earlier render's floor texture), 3360x1888.
`hero-physical-v3.webp`, a fresh name again; `hero-physical-v2.webp` removed.

While investigating a reported misalignment between this layer and the fixed
luminous light-body layer, comparing the old and new physical photographs
point-by-point (a bright reference candle, and matched crops at three regions
of the frame) showed they agree to well under a pixel at every point checked:
the "enhanced" renders are faithful re-renders of the same photograph, not
regenerated content. Swapping back to the pre-D-059 photograph reproduced the
same local mismatch at the same spot, so it predates this session's photo
changes entirely: the light-body illustration and the photograph are two
separately authored images with only a shared "where the group roughly sits"
framing (both start their content around the same distance from the left
edge), not per-body-part registration, and a few figures — especially the
rightmost one — sit further from their corresponding glow than the rest.
`object-position` has only a few pixels of range to work with at typical
widths (the two images' aspect ratios are within 0.2% of each other, so
`cover` has almost no crop slack to redistribute), and a `transform: translate`
large enough to fix one figure measurably worsens others, since the
per-figure offsets are not uniform. Closing this properly needs one of the two
source images redone to register against the other; it is not a CSS fix. Left
as a known limitation for now.

**The section 3 video thumbnail changes to an unrelated photo.** It no longer
derives from the hero's physical layer at all: the founder supplied
`physical-cloud-reveal-reference.png` (2400x1372, one participant meditating
against a blue backdrop, not the circle of seven) specifically for this slot.
Its aspect ratio is already close to the frame's 16:9, so no manual crop was
needed; `.film__frame img { object-fit: cover }` frames it well on its own.
The poster alt text is rewritten for the new, different scene.

## D-061 · 2026-09-16 · The stacked variant gets a reading light, and the opening sequence holds the scroll

Six changes for the founder's review build, five of them the phone's:

**The hero frame fills the phone.** The frame's composition keeps the circle in
its right two thirds and leaves the left third black for the desktop copy. On a
phone there is no copy beside it, so that third was empty space and the bodies
sat small and off to the right. Under 861px the box becomes 8:7 with a
right-anchored crop, which drops the empty third; the layers keep one
`object-position`, so the reveal stays registered.

The first attempt at this (6:5, 1:1 under 420px) still looked off-centre,
because both numbers were guesses. Measuring the frame settles it: the bodies
span 37.3% to 98.3% of its width, centroid 67%. A cover crop shows a slice of
the width whose size is fixed by the box ratio alone, so exactly one ratio puts
that slice's centre on 67% at `object-position: 100%`, and it is 8:7. Squarer
clips the outer two bodies; wider shrinks them. Measured on the rendered page
at 360, 390, 430, 700 and 860px: the bodies sit 2.2 to 2.7% from the left edge
and 2.3 to 2.6% from the right at every width, filling ~95% of the box.

**A reading light carries sections 2 and 3 on the phone.** The desktop opening
sequence reveals that copy through the clip's wipes; stacked, it all arrived at
once. `reading-light.tsx` runs a small lavender light down the two sections with
the reader, lighting each block as it reaches it. It passes *behind* the copy
(z-index 0, under both sections): in front it read as a smudge over the words.
Three rules it keeps: nothing hides until the script sets `data-reading="live"`
(no-JS and pre-hydration readers see finished copy, verified with JavaScript
off), a block that has been lit stays lit, and reduced motion or "Pausar
animación" opts out entirely.

**Etapas and the onboarding steps fade up** through the vendored engine's own
`data-sc-in`, which fires once per item on entry. That attribute's base style
lives in scrollcraft.css and starts at `opacity: 0`, so the resilience rule in
landing.css, which until now only covered `[data-sc-cue]`, had to be widened:
without it a no-JS reader would have found those items invisible.

**The onboarding steps become cards.** The photographs are lit from the right
and fade to black on the left, so a picture hanging under its paragraph showed
that fade as a hard odd edge. Each step is now a card with the photograph as its
ground and the copy over it, numeral first.

**Section 6's copy narrows on a phone.** Centred copy at a phone's full width
set too many long lines; the head, body and closing line get their own measures
under 640px.

**`DESCRIPCION_ETAPAS` is no longer drawn** (founder's request), like the other
markers before it. It still blocks publication. No marker is now drawn anywhere
on the landing page.

**The opening sequence holds the scroll.** At the founder's request, scrolling
down during a transition is held until the clip reaches its rest and the copy
has wiped in, so the sequence cannot be skipped: about 6.9s for the first
transition (the clip's own 5.25s plus the hold) and 4.3s for the second. This is
scroll-jacking, which is hostile if it goes wrong, so every exit is open:
scrolling up, Escape, any other key, moving focus to a control, leaving the
stage, "Pausar animación", and a hard `LOCK_MAX_MS` cap that releases the page
whatever the clip does. It never runs on the stacked variant, under reduced
motion, or without scripting, and scrolling up behaves exactly as before.
`DWELL_MS` drops from 2400 to 1600, since the lock now does the anti-skip work
the dwell was doing alone, and the lock releases exactly when the next
transition may start, so the scroll after it begins the next event rather than
falling into a dead dwell.

Verified in Chrome: the lock holds at one scroll position through six further
wheel notches, releases with "El porqué" fully revealed, holds again for the
second transition, then leaves the page free; an upward notch releases it at
once.

## D-062 · 2026-09-17 · The opening's scroll hold moves to the edge of the next sequence, and gets shorter

D-061 held scroll from the moment a transition began until the clip had
arrived and the copy had wiped in: about 6.9s for the first transition and
4.3s for the second. The founder reported that visitors to the review build
read this as the site failing to respond, "maybe too many seconds without
scroll... people feel is their computer not able to render the website."

Removing the hold outright was tried first. The founder asked for one more
approach before giving up on it: freeze for less time, and at the edge where
the next sequence begins rather than at the start of the animation. That is
what `light-sequence.tsx` now does, with two refinements to the idea.

**Where it holds.** The scroll that starts a transition is never held, so the
reader always sees their input begin the clip. The hold is a wall at the scroll
position where the next sequence would begin: just before `ENTER[1]` while the
light travels to "El porqué", the end of the pin while it travels to "El qué".
The engine's pinned progress is linear in scroll (`p = (y - top) / (height -
vh)`), so the wall is computed from the act's geometry on each check and stays
right after a resize. It stands only while the transition is in flight or its
copy is wiping in.

**Refinement 1: pushing is answered.** The wall alone would not shorten much:
the first clip is 5.25s and a steady scroller reaches the wall after about a
second, so they would still wait four. Inside a pinned stage nothing moves when
scroll moves, so a held reader has no sign the page heard them. While they push
against the wall, the clip plays faster, easing up to `PUSH_RATE` (2x) and back
down when they stop. Their input visibly does something, and the wait halves.
`PUSH_RATE = 1` turns this off if the faster gathering reads as rushed.

**Refinement 2: it lifts exactly when the next scroll can act.** In D-061 the
lock released on one timer while `DWELL_MS` gated the next transition on
another, so a release could still be followed by a push that did nothing.
`DWELL_MS` (1100ms, enough for the 1300ms copy wipe that starts just before the
clip lands) is now both the hold after arrival and the gate on the next play.

Exits are unchanged in spirit: scrolling up is never held; Escape, focus leaving
the stage, any in-page link, a jump larger than half a viewport (navigation,
find in page, a scrollbar drag), "Pausar animación", leaving the stage and a 6s
`HOLD_SAFETY_MS` cap release it; a reader already past the wall is never pulled
back. The non-passive wheel, touch and key listeners exist only while the wall
stands, so the rest of the page keeps scrolling without waiting on script.

**Verified in Chrome at 1440x900 against the dev server** (Playwright driving
installed Chrome, which decodes the H.264 clip):

| Reader | Result |
|---|---|
| Mouse wheel spun nonstop | Clip starts 155ms after the first notch. Held at the wall (782px, never past it) from 1.2s to 4.5s: **3.3s**, was 6.9s. "El qué" starts 50ms after release. Second hold **1.7s**, was 4.3s. Out of the opening at 7.7s |
| One notch, then waits | Never meets the wall; clip plays at 1x ("El porqué" at 5.3s); the next notch starts "El qué" within 110ms |
| Trackpad (18px every 16ms) | "El porqué" 3.9s, "El qué" 6.8s, out at 8.9s; the pinned stage moved 0px on every frame before leaving, so holding the overshoot causes no visible jitter |
| Space held | Out of the opening at 6.9s |
| Scrolls back up mid-transition | Scroll is free; cuts back to the hero |
| Nav link mid-transition | Lands on "Preguntas", not pulled back to the wall |

The first run of these checks found a bug the unit tests could not: at 2x the
clip often reaches a rest through the controller's second arrival path (within
`EPS` of the rest but short of its frame), which did not start the release, so
the first hold lasted 4.9s until the safety cap. Both arrival paths now start it.

**Performance review in the same pass** (the founder also asked for the site to
run well on most computers without losing quality). Nothing else changed,
because nothing showed a cost worth the risk: images ship as full-resolution
`sharp` masters that `next/image` resizes per device (by design,
`scripts/landing-media.mjs`); the landing page loads no UI library
(`@base-ui/react` is unused there, the contact dialog is a native `<dialog>`);
the light and fire animations only animate `transform` and `opacity`; and every
scroll-driven controller (`light-sequence.tsx`, `hero-reveal.tsx`,
`reading-light.tsx`, `split-stage.tsx`) already gates its per-frame work on an
`IntersectionObserver`. The one change with a performance reason is the one
above: D-061's non-passive listeners were also only attached during a hold, and
still are, so the rest of the page never waits on script to scroll.

## D-063 · 2026-09-17 · The public site in Spanish, English and Galician

The founder asked for a language switch on the site, Spanish, English and
Galician, for accessibility. It covers the landing page and the legal pages,
with their footer, contact dialog and cookie banner. It does not cover
`/participar`, study content under `/estudio` (D-029) or the staff dashboard.

**The visitor chooses; Spanish stays the default.** No detection from
`Accept-Language`: the page is Spanish first (operating rule 7), and a visitor
who wants another language picks it. `ES · EN · GL` sits in the top bar.

**A cookie, as in D-007, but not the same cookie.** The switch sets
`clp_public_locale`, not the staff `clp_locale`. A staff member reading the
public site in Galician must not change their dashboard, and the staff UI has
no Galician messages (the `ui_locale` enum is `es`/`en`). No `/en/` or `/gl/`
prefixes: routes and anchors keep their Spanish names. The cookie is technical
(it stores a choice the visitor made), is set only when they switch, and is
listed in the cookie policy and the privacy text in all three languages.

**Plain links to a route handler, not a form or a client toggle.**
`/idioma/[locale]?desde=/privacidad` sets the cookie and redirects 303. It works
without JavaScript, and it reloads the whole document, which the landing's
vendored scroll engine needs (it mounts on load). `desde` is checked against the
four public pages so the route cannot redirect elsewhere. The landing
components still contain no form (the "collects nothing" test covers the
switch).

**Translations are typed modules beside the Spanish one** (`clear-light.en.ts`,
`clear-light.gl.ts`, `legal.en.ts`, `legal.gl.ts`), not message files, for the
same reason as D-042: they are recruitment material that must be diffable
against approved wording. Components receive the copy as props instead of
importing Spanish constants. A test holds each translation to the Spanish
shape, including identical links, media and ids, and requires it to reuse the
Spanish `Missing` objects, so the publication gate is computed once and cannot
be satisfied in one language but not another. `public.holding` moved from
`messages/*.json` into the modules so the holding page follows the visitor's
language.

**Published without review, at the founder's direction.** Asked whether the
English and Galician drafts should stay hidden in production until approved,
the founder chose to publish them on merge. They were drafted in this change,
not by a native translator, and no editorial, clinical, legal or ethics
reviewer has seen them. The production gate applies to every language exactly
as before: nothing is public while a Spanish marker remains.

Known gaps, all visible to a non-Spanish reader:

- The Qualtrics questionnaire the CTA leads to is in Spanish.
- One listed criterion is "Speak Spanish" / "Falar castelán", translated
  faithfully. An English page may attract people that criterion excludes.
- The legal texts are translations of drafts that name Spanish law; nothing says
  which language version prevails.
- `SUBTITULOS_VIDEO` concerns Spanish captions only; the YouTube player is asked
  for the page language, which may have no captions.
- The cookie table still calls section 3 «El qué» (and its translations), a name
  the page never shows as a heading.

## D-064 · 2026-09-17 · The reading light starts on the hero, and the seam light waits for it

Founder request against the mobile build: the stacked variant's reading light
(D-061) started at the top of "El porqué", with nothing tying it to the hero
above. It now starts on the hero photograph itself, at the body facing away
from camera, and ends at the centre of the seam light (`.porque__light`,
why-what.tsx), which starts breathing only once it arrives instead of always.

**The anchor point is measured, not guessed**, the same discipline D-061 used
for the hero crop. `hero-physical-v3.webp` was cropped with `sharp` around the
foreground figure and re-inspected: the headset strap sits at roughly 68%/46%
of the frame and the torso at roughly 68%/70%; the luminous layer's own
brightest point (the same figure, undressed of the photograph) sits at
67%/62%. `HERO_ANCHOR_Y = 0.6` in `reading-light.tsx` is the compromise, and
no `--lx` is needed at all: on the mobile crop (right-anchored, D-061) that
horizontal position resolves to within a percent of dead centre — the same
50% the seam light already sits at — so only the vertical position travels.

**`ReadingLight` now wraps the hero, not just the two sections after it**, so
its track can measure both ends: `heroMedia.getBoundingClientRect()` for the
start, `porque__light`'s own rect for the end, both read fresh every frame
(scroll, not resize, is what moves them) the same way the existing focus-line
math already re-reads the track's own rect each frame. The light's screen
position is unchanged (pinned to `FOCUS = 38%` down the viewport while
travelling) — only where that travel is clamped moved, from `[0, track
height]` to `[hero anchor, seam centre]`.

**Document order does the z-index work.** The light has to paint over the
hero photograph but stay behind "El porqué" / "El qué" copy, as it always did
(D-061's reasoning: in front of the copy it reads as a smudge over the
words). Both are true of the same `z-index: 0` span for the same reason
D-061 relied on already — position in the stacking order follows DOM order
among un-indexed siblings — once the span sits between the hero (now a
`hero` prop rendered first) and the copy sections (still `children`,
rendered after). No conditional z-index, no second element.

**The seam light's own breathing is now conditional**, which is new: it used
to run unconditionally wherever `.porque__light` appeared, like every other
`.signal--breath` instance on the page. `reading-light.tsx` sets
`[data-arrived]` on it, once, the first frame the travelling light reaches its
centre — sticky, per D-061's "lit is one way" rule, so scrolling back up does
not stop it. `.porque__light.signal--breath` now starts
`animation-play-state: paused` and only `[data-arrived]` sets it running; the
existing `data-still` rule (`animation: none`) still wins over both, since the
shorthand clears the animation name entirely. This is scoped to the class,
not to `.signal--breath` itself, so every other light on the page (section 6's
`join__light`, the participant and allocation signals) keeps breathing on load
exactly as before.

**No-JS consequence, accepted.** A visitor with motion allowed but scripting
off never gets `[data-arrived]`, so the seam light would sit still instead of
breathing — where before it always breathed. This matches how the rest of the
reading light already behaves without JS (the copy shows finished, D-061); a
static seam light is a smaller loss than the block-reveal choreography this
component already forgoes for that visitor.

Verified against the dev server with Playwright driving installed Chrome at a
390×844 viewport: the light fades in exactly as the front-centre light body's
own bright point crosses the focus line, tracks 1:1 with scroll, and comes to
rest precisely centred inside `.porque__light`, matching the founder's two
reference screenshots (the hero body, and the arrived orb).

## D-065 · 2026-09-18 · Staff UI refresh: one attention board, brand gradient, glass sidebar, and a temporary PII rollback for the demo

Founder request ahead of a team demo. Four changes, scoped to the staff
dashboard chrome and the operational screens that already read participant
data — nothing here touches randomization, eligibility, or Category C data.

**One "Requiere atención" panel, not two.** The overview page
(`src/app/(team)/equipo/(app)/page.tsx`) had a small card titled `attention`
next to "Hoy", and the full `AttentionPanel` below it carrying the same title
with richer content — a leftover from an earlier layout. The small card is
gone; the "today" card stands alone. `AttentionPanel` itself now renders as a
board of columns (alerts, prepared messages, open tasks, review required, no
cohort assigned, cohorts near their limit, VR logistics) instead of stacked
sections — each column a small stack of link-cards, closer to a kanban board
of outstanding work than a list. The three governing rules from the original
docstring (every row links to where the work happens, every section is gated
by the permission that owns its data, nothing merely-in-progress appears)
still hold; only the layout changed.

**Brand gradient**, added as tokens rather than one-off colours:
`--gradient-brand` (linear, `chart-1 → chart-2 → chart-3`) with two
utilities, `.text-gradient-brand` and `.bg-gradient-brand`
(`src/app/globals.css`). Used for the new dashboard greeting and a thin accent
strip on the four stat tiles. Scoped to the team dashboard, not the landing
page (D-042's system is locked and separate).

**Glass sidebar and header**, `.glass-panel` / `.glass-panel-strong`
utilities (translucent fill, hairline border, inset highlight,
`backdrop-filter: blur()` behind an `@supports` + `prefers-reduced-transparency`
guard) applied to the sidebar panel and the header bar — chrome only, not
content `Card`s, per rule 2 (inspect before modifying, don't rewrite working
architecture for stylistic preference). The sidebar also gained a collapse
toggle (`SidebarShell`, `src/components/team/sidebar-shell.tsx`): an icon-rail
collapsed state held in `localStorage`, the same device-local, unaudited
pattern the theme preference already uses (see "Theming" in
`docs/design-system.md`). Full detail in `docs/design-system.md`.

**PII rollback for this demo build, temporary and explicitly not final.**
D-038 and D-040 each held that an operations screen (VR logistics; the
overview's attention panel) shows participant codes only, never a name, even
for a viewer entitled to one — reasoning it is the screen most likely to be
left open on a shared monitor. For this build, at the founder's explicit
request (to keep the team's own follow-up workable without a second lookup)
and with the trade-off named to them beforehand, that rule is reversed in
both places, still gated by `participants.contact.read`:

- `listOpenAssignments` (`src/services/logistics.ts`) now left-joins
  `participant_contacts` and always selects `fullName` as `participantName` on
  `AssignmentRow`; the query stays cheap to fetch, callers decide whether to
  render it.
- The VR logistics page and the attention board's logistics column show
  `{name} ({code})` when the viewer holds `participants.contact.read`, and
  fall back to the code alone otherwise — the permission gate itself is
  unchanged, only the blanket suppression on top of it is gone.
- `participantes` and `solicitudes` were not touched: they already showed
  contact fields under the same permission (`includeContact`), so there was
  nothing to roll back there.

This is a per-build reversal, not a re-decision of D-038/D-040 — see the open
question below. `RESEARCHER` continues to demonstrate what a viewer without
`participants.contact.read` sees: codes only, unchanged.

**Four named demo accounts.** `DEMO_STAFF` (`scripts/seed.ts`) keeps its five
role-based emails (`demo.<role>@example.com`, unchanged — `docs/development.md`
and README.md's facilitator-scoping walkthrough depend on the email staying
stable) but four of five `displayName`s are now a person's first name —
Cathy (ADMIN), Jose (STUDY_MANAGER), Joana (FACILITATOR), David (LOGISTICS) —
so the new dashboard greeting ("Hola, {name}") reads naturally in a demo.
RESEARCHER keeps a generic `Demo RESEARCHER (SINTÉTICO)` name: only four
names were given for five roles. Still obviously fake per rule 9 — the
`(SINTÉTICO)` suffix stays; the greeting shows only the first word of
`displayName`, so it reads "Hola, Cathy" while the account menu still shows
the full "Cathy (SINTÉTICO)".

## D-066 · 2026-09-18 · Solicitud detail page: contact and answers in one accordion, and a status-correction escape valve

Continuation of D-065's UI pass, now on the application detail page
(`src/app/(team)/equipo/(app)/solicitudes/[id]/page.tsx`), at the founder's
request.

**Layout.** Contact details and the submitted answers used to be two
separate cards (answers on the left spanning two columns, contact stacked
above triage on the right). They are now one `Accordion`
(`src/components/ui/accordion.tsx`, a thin wrapper over `@base-ui/react`'s
Accordion — the first use of that primitive in this codebase, following the
same wrapper convention as `sheet.tsx` and `dropdown-menu.tsx`) in the main
column, both sections open by default and independently collapsible. The
management controls (triage buttons, now including the correction control
below) moved to their own card on the right, so the page reads as "what this
person said" on the left and "what to do about it" on the right.

**Status correction.** `APPLICATION_STATUS_TRANSITIONS` (domain/recruitment.ts)
is deliberately forward-only and terminal states stay terminal — undocumented
as a numbered decision before now, but explicit in the code's own comment.
The founder asked for a way to fix a status set by mistake, terminal
included. Rather than loosening the transition graph itself (which would
make an ordinary triage action from a terminal state possible by mistake,
exactly what the graph exists to prevent), `setApplicationStatus`
(services/recruitment.ts) gained a `correction` flag: when true, it bypasses
`canTransitionApplication` entirely — any status to any other — but writes
its audit row under a **distinct action**, `application.status_corrected`
rather than `application.status_changed`, so a correction is never
indistinguishable from an ordinary transition in the history. The graph
itself, and the ordinary `changeApplicationStatus` action, are unchanged.

The UI control (`CorrectStatusForm`, `solicitudes/correct-status-form.tsx`)
is deliberately not a peer of the normal triage buttons: collapsed behind a
small "Corregir estado" disclosure, and picking a destination status takes a
second confirming click before it submits. Two frictions, not one, because
this bypasses a graph that exists specifically to make an accidental
backward move impossible.

**No reason field.** The founder's request didn't specify whether a
correction needs a written reason, and the existing codebase has a clear,
repeated answer for free text next to an audit row: it does not go into the
audit snapshot (see `device_incident.reported` in `services/logistics.ts`,
and D-035's visit-note reasoning) — before/after values there stay to fixed
vocabulary. Adding a reason column to `applications` for this alone would be
a schema change for one feature the founder did not ask to persist as
searchable text. The distinct audit action plus the actor already on every
audit row (who corrected what, and when) covers "what happened"; asking the
person directly covers "why", the same way it would for any other action in
this system. Revisit if the team wants a written reason kept — see open
question below.

## D-067 · 2026-09-18 · Kanban boards, an Evaluación dashboard, a Cohortes gallery, and the programme timeline

Continuation of D-065/D-066's UI pass, at the founder's request, covering the
rest of the original list: drag-and-drop views for solicitudes/participantes/
tareas, a real dashboard for Evaluación, a gallery for Cohortes, and — the
piece asked to get right — an interactive timeline of the programme's stages.
Four changes, each with its own reasoning below.

**Kanban boards (solicitudes, participantes, tareas).** `@dnd-kit/core` and
`@dnd-kit/utilities` are new dependencies — nothing drag-and-drop existed in
the codebase to reuse. One generic component, `src/components/team/kanban.tsx`,
knows only about dragging, optimistic UI (`useOptimistic`) and a `readOnly`
fallback for viewers without manage permission; each page supplies its own
columns and its own `onMove`, which is always the **same server action the
page's ordinary form already called** — `moveApplicationStatus` wraps
`setApplicationStatus` exactly like `changeApplicationStatus` does,
`moveTaskStatus` wraps `closeTask` exactly like `closeTaskAction` does, and
`moveParticipantEligibility` wraps `completeScreening` exactly like
`completeScreeningAction` does. A drop is not a second, looser path to a
status change; it is the same permission check, the same domain validation,
the same audit row, called a different way.

One real constraint this surfaced: **participant eligibility is not a free
enum a card can just be dragged to.** `completeScreening` requires an open
screening (`screeningId`) and refuses INELIGIBLE/REVIEW_REQUIRED without a
reason (D-030). The participantes board's `isValidTarget` therefore only
allows dragging to ELIGIBLE/WAITLIST, and only for a participant who has an
open screening — every other move stays on the detail page, where the reason
picker and the "schedule a screening first" step actually live. This is not a
missing feature; it is the board being honest about what a drag gesture can
and cannot decide.

Each board's view is a plain `?vista=kanban` URL param next to the existing
list, toggled by a shared `ViewToggle` (`src/components/team/view-toggle.tsx`)
— a link, not client state, so the view stays shareable. `sonner`'s `Toaster`
(already vendored, never mounted) is now mounted in the root layout so a
rejected drop can say why.

**Evaluación becomes a dashboard, and gets the missing write path.** The page
was, and remains, the screening queue plus `StudyFlowSummary` — that
CONSORT-style table is deliberately numbers, not a diagram (its own doc
comment explains why), and nothing about it changed. What's new: four
gradient stat tiles at the top (reusing `countParticipantOps`, no new query),
and — the actual gap the founder named — each queue row is now an
`AccordionItem` (`src/components/ui/accordion.tsx`, a Base UI wrapper
introduced in D-066, reused here) whose panel holds the exact same
`CompleteScreeningForm`/`CloseScreeningForm` the participant page already
used. Recording that Qualtrics (or wherever the study evaluates) said someone
is eligible no longer requires leaving this page to find their profile.

**Cohortes becomes a gallery, with a create modal and a stage chip.** The
list is now a grid of cards (`grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]`)
instead of a table, each with the same gradient accent strip the overview's
stat tiles use. "Crear cohorte" opens `CreateCohortForm` — unchanged — inside
a new `Dialog` (`src/components/ui/dialog.tsx`, the first centred-modal
primitive in this codebase; `Sheet` already wrapped the same Base UI Dialog
as a slide-over, this wraps it centred). On the cohort detail page, each
member row gets a colour-and-shape chip for `enrollmentStatus`
(`ENROLLMENT_TONES` for colour, a new per-status icon map in
`cohortes/stage-icon.tsx` for shape — colour alone repeats, e.g. ENROLLED and
COMPLETED are both "success"), and a new `AddMemberForm` lets staff add a
participant to the cohort from the cohort's own page instead of only from the
participant's page — the mirror of the existing `AssignCohortForm`, same
`assignToCohortAction`, just the other direction. `getCohortDetail`'s member
query now also selects `enrollmentStatus` (one added column, no new query
shape).

**The programme timeline — new schema, not a repurposed one.** The founder
described seven named stages (Preparación, Orientación, Cuerpos de luz, Vida,
Más allá del cuerpo, Ofrenda, Integración grupal) with a modality pattern
(an opening pair on video, one in-person orientation, the rest in VR). THESE
NAMES ARE THIS TRIAL'S PROGRAMME DESIGN, so they are configuration rows in a
new `program_stages` table (migration 0016), not a hard-coded sequence — the
same non-negotiable-6 reasoning `session_templates` already follows. This is
deliberately a NEW table rather than reusing `CohortStatus` (PLANNING →
RECRUITING → … → COMPLETED): that enum is a fixed, forward-only operational
lifecycle already load-bearing elsewhere (size checks in D-033, assignment
eligibility in D-023) and is not this trial's stage names — conflating the
two would mean either inventing seven new `CohortStatus` values every trial
reconfigures (impossible, it's a Postgres enum) or forcing the programme's
stages into a code-fixed vocabulary, exactly what non-negotiable 6 forbids.

`cohorts.current_stage_id` (nullable — null means the programme hasn't
started for that cohort, a real state for one still in PLANNING/RECRUITING)
records where a cohort is. Unlike the cohort status lifecycle, movement
between stages is NOT forward-only: `setCohortStage`
(`src/services/program-stages.ts`) allows any configured stage to any other,
audited under `cohort.stage_changed` every time. The founder's own framing —
"poder mover el cohorte a diferentes etapas" — reads as staff correcting or
adjusting a record of where a cohort actually is, not advancing through a
gate the way a cohort's operational status does; a wrong click costs one more
click to fix, not a size-override confirmation.

The timeline itself (`sesiones/program-timeline.tsx`) sits above the existing
session list on the Sesiones page — unchanged below it — as a horizontal row
of stage nodes (icon = modality: video camera for Zoom, pin for in-person,
glasses for VR) with one progress row per visible cohort. Each stage is a
button when the viewer holds `cohorts.manage`; clicking one is the whole
interaction, calling `setCohortStageAction` directly, no confirmation step,
because a stage is freely correctable by design (see above). Demo stages are
seeded with the founder's real names, `(SINTÉTICA)`-suffixed like every other
seed row (rule 9) — the structure is real, the seed data stays marked fake.

**Explicitly not built, per the founder's own "podríamos incluso" framing**:
merging Cohortes/Sesiones/Comunicaciones/Logística into one page. That was
offered as an idea, not a requirement, and would be a much larger rewrite of
already-working pages (rule 2) for a benefit the founder didn't ask to lock
in yet. The timeline links out to each cohort's own page instead.

## D-068 · 2026-09-18 · Cohortes/Sesiones/Comunicaciones/Contenido merge, ghost gradients, and a read-only Trello

The founder's follow-up to D-067: merge the four pages, restyle Logística VR
to match, add "ghost" gradient backgrounds, seed the full S0–S6 programme so
the schedule-session dropdown isn't three generic entries, surface a
session's content and communications where the cohort actually is in the
programme, reframe tasks as per-cohort checklists, and connect Trello.

**The merge, and what stayed separate.** `/equipo/cohortes` is now a
master-detail workspace: a vertical stack of cohorts on the left
(`?cohorte=<id>`, a link like every other filter here — shareable, no client
state), the selected cohort's full picture on the right
(`cohortes/cohort-panel.tsx`): lifecycle, staff, members with their stage
chip (D-067), the programme timeline (reused from D-067 unchanged), every
S0–S6 session as an accordion row, and its open tasks as a checklist.
`/equipo/cohortes/[id]` and `/equipo/sesiones` are now thin redirects to it,
kept only so old links don't break. `sessions`, `communications` and
`content` are gone from `TEAM_NAV` — checked against the permission matrix
first (`docs/permissions.md`'s grants): every role that could see one of
those three already has `cohorts.read`, so nothing is stranded.

**What did NOT move: authoring.** `/equipo/comunicaciones` (template
management, send log) and `/equipo/contenido` (VR guides, FAQs, versioning)
still exist, unlinked from top nav but reachable from inside a session's
accordion panel ("Gestionar plantillas de comunicación"). Only ADMIN and
STUDY_MANAGER hold `content.manage`, and both already have `cohorts.read` —
so authoring was never in danger of being stranded either, it's just not a
*per-cohort* action the way scheduling a session or completing a screening
is. Rule 2 (don't rewrite working architecture) is why these stayed pages of
their own instead of being folded in too: template/content CRUD is
list-and-edit work across the whole study, not something that reads well
nested three levels into one cohort's accordion.

**Each session row pulls in exactly what already existed, nothing new
computed.** `getPublishedForSession` (services/content.ts, unchanged) for the
session template's published SESSION_PREPARATION content, rendered with the
existing `ContentBlocks` component (`src/components/content/blocks.tsx`) —
the same renderer `/estudio` already uses for participants, reused as-is
since it's already a server component with no client dependencies.
`listTemplates` (communications.ts, unchanged) grouped by `sessionTemplateId`
in the page rather than adding a new service filter, since it was already a
flat field on every row. The accordion item matching the cohort's
`currentStageId` opens by default and gets an "Etapa actual" badge — the
literal reading of "según el cohorte se mueve por las sesiones, deberíamos
ver el contenido que esa sesión necesita compartir."

**Session templates, seeded S0–S6.** `DEMO_SESSION_TEMPLATES` grew from three
generic entries to seven, one per programme stage, each with a `stageCode`
resolved to `session_templates.stage_id` (migration 0017, nullable FK to
`program_stages`) at seed time. Existing codes (`demo_intro`, `demo_vr`,
`demo_followup`) were kept stable — `DEMO_CONTENT` and
`DEMO_CHANNEL_TEMPLATES` reference them by code — only names, order and
timing changed to fit the sequence. This is what makes "Programar sesión"'s
dropdown show the whole programme instead of three placeholders.

**Ghost gradients.** The founder's clarification: gradients should also live
on a div's *background*, not just as a thin accent strip, but faint enough
not to compete with the content on top — "gradientes fantasma". New tokens
`--gradient-brand-ghost` (light and dark, `globals.css`) mix each chart hue
at 9–14% into `--card` via `color-mix()`, so it adapts to the surface it's
drawn on automatically rather than needing separate light/dark stop lists.
`.bg-gradient-brand-ghost` is applied to the dashboard and Evaluación stat
tiles (alongside the existing accent strip) and to the selected cohort's row
in the new stack — a wash, not a strip, and still comfortably clears the
4.5:1 text-contrast rule the accent-surface tokens already follow.

**Logística VR restyle.** The three sections (out / incidents / inventory)
are now one `Accordion` (introduced D-066), all open by default with a count
badge per section, plus ghost-gradient summary tiles — the same treatment
Evaluación and the dashboard already had. No behavioural change, no data
change.

**Tasks as checklists, scoped to a cohort.** `tasks.cohortId` already existed
(Phase 8) but nothing read it outside the flat Tareas list. The cohort
panel's "Pendientes de esta cohorte" is the same open tasks, filtered to this
cohort in the page (a `.filter()`, not a new query — `listTasks` already
returns everything needed), rendered as a checkbox
(`cohortes/task-checklist.tsx`) instead of the Tareas board's buttons. The
checkbox calls the exact same `closeTaskAction` `CloseTaskForm` does — same
permission, same audit row, only the control looks like a reminder instead
of a task-manager row, matching "más como recordatorios de lo que hay que
hacer."

**Trello, read-only, and not connected in this build.** `src/services/trello.ts`
follows the same shape as the Qualtrics integration (D-031): connection
details are configuration (`TRELLO_API_KEY`/`TRELLO_TOKEN`/`TRELLO_BOARD_ID`,
all optional env vars, `.env.example` documents them), and nothing writes
back to Trello — the founder explicitly said updating Trello from here would
be nice but is not this pass. Without credentials (which this environment
does not have) the Tareas page shows a plain "not connected" card explaining
what to set; once configured, it reads the board's lists and cards read-only
via Trello's REST API and shows them as a static board, separate from this
study's own operational task list below it. The founder's Trello board URL
was given in conversation but is deliberately NOT hardcoded anywhere — same
non-negotiable-6 reasoning as everything else here: which board to show is
this team's own configuration, not a value in code.

## D-069 · 2026-09-18 · D-068 follow-up: a real accent instead of a wash, collapsible detail, and per-session content slots

Direct feedback on D-068's first pass, all in `cohortes/cohort-panel.tsx`
and its neighbours unless noted.

**Ghost gradients rejected — replaced with a border-and-highlight accent.**
The founder rejected the D-068 background wash outright ("didnt like the
ghost gradients") and pointed at a reference card whose only gradient is a
thin left-edge highlight bar plus a faint gradient tint *in the border*, not
the fill. `--gradient-brand-ghost` and `.bg-gradient-brand-ghost` are gone —
confirmed zero references left in `src/`. In their place, `globals.css`
defines `--gradient-brand-vertical` (the highlight bar) and
`--gradient-brand-border` (each chart hue mixed toward `--border` via
`color-mix()`, so it still adapts to the surface automatically like the
ghost tokens did) and a `.card-accent` utility: a transparent-bordered card
with a two-layer `background-image` (solid `--card` clipped to padding-box,
gradient clipped to border-box) for the tinted outline, plus a `::before`
3px rounded bar on the left edge for the highlight. Applied everywhere the
ghost wash used to be (dashboard/Evaluación/Logística VR stat tiles, the
selected cohort's row in the stack) — same set of surfaces, different
treatment.

**Trello: no API, a read-only iframe.** The founder's second correction:
"forget the Trello API." `TRELLO_API_KEY`/`TRELLO_TOKEN`/`TRELLO_BOARD_ID`
and the REST-fetching service D-068 described are gone, replaced by one
`TRELLO_BOARD_URL` env var and a component that is just an `<iframe>`
pointed at it (`tareas/trello-board.tsx`). This only works for a board with
public link-sharing turned on (documented in `.env.example`) and is
strictly less capable than the API version — no per-card data to react to,
no way to ever add write-back later without reintroducing the API. Traded
deliberately for the founder's stated preference and because nothing today
reads individual card fields anyway; it was always a static read-only view.

**Evaluación: the flow summary is now four collapsible groups, each row a
bar.** `evaluacion/flow-summary.tsx` wraps its four sections (stages, not
assessed, exclusions, allocation) in an `Accordion` (`multiple`, all open by
default — nothing is hidden by default, just collapsible), and every row
inside gets a proportional bar under the label/count, scaled to that
section's own max value. The bar is explicitly `dl`/`dd` markup with a
code comment that it is not a percentage or a computed statistic — same
boundary D-024 already drew for this page (counts only, no derived rates),
just easier to scan than the flat numbers D-067 shipped.

**Cohortes list and workspace: smaller thumbnails, no re-asked
information, collapsible sections.** Per the founder's list:
- The stack's cards dropped `lg:grid-cols-[20rem_1fr]` to `[15rem_1fr]` and
  the code/status row now leaves room for `CohortOccupancy` and a staff
  count (`listCohorts` gained `staffCount`, a `count(*)` subquery on
  `cohort_staff` rather than a second join, to avoid row fan-out) — status,
  team size and participant count are visible without opening the cohort,
  the stage name moved to its own line below rather than competing for the
  same row.
- `ScheduleSessionForm` no longer asks for a session name or modality — both
  already exist on the template the caller picked (a fixed `AccordionItem`
  in this workspace, never re-selected), so they now travel as hidden
  inputs instead of empty fields staff had to fill in every time.
- The remaining "Lugar o enlace" field is renamed to "Código de sesión o
  enlace de Zoom" (`sessions.field.location`) — same field, clearer about
  what actually goes in it for a VR or Zoom session.
- Both "Sesiones del programa" and "Participantes" are now `<details>`-
  wrapped cards (same collapsible pattern Logística VR already used,
  D-068), open by default, with a `ChevronDown` that rotates via a
  `group-open/section:rotate-180` Tailwind variant — no new JS, matching
  every other collapsible section in this codebase.

**Content: both slots per session, deep-linked into the (still separate)
authoring page.** The founder asked for prep *and* integration content per
session, and a way back into "add content, assign it to a session" without
guessing what that page looks like today. Two changes:
1. `cohort-panel.tsx` now calls `getPublishedForSession` twice per
   template (`SESSION_PREPARATION` and `SESSION_INTEGRATION`, was prep
   only) and renders both as side-by-side slots. An empty slot shows an
   "Añadir contenido" link straight into `/equipo/contenido`, pre-filled via
   `?sessionTemplateId=&type=#create` (both `content-forms.tsx`'s
   `CreateContentForm` and the page now accept/validate these as optional
   defaults — never trusted blindly, only used if they match a real
   type/session). A filled slot shows an "Editar" link straight to that
   content's own editor page instead, which needed `getPublishedForSession`
   to start returning `contentId` (it previously returned only the
   rendered body).
2. The Sessions card header itself gained a "Gestionar contenido" link to
   the plain `/equipo/contenido` index — this is also what makes the
   `TEAM_NAV` comment from D-068 true; before this change nothing in the
   merged workspace actually linked there despite the comment claiming it
   did.

   **Deliberately not done: hardcoding "S0 and S6 are exceptions."** The
   founder described the pattern as "2 per session apart from S0 and S6" —
   S0 (`demo_prep`, before the programme starts) plausibly has nothing to
   *prepare for* before preparation itself, and S6 (`demo_followup`, after
   the last VR session) plausibly has nothing left to *integrate* after
   integration. But which sessions are S0/S6, and whether every study even
   uses seven stages named this way, is exactly the kind of trial-specific
   detail rule 6 puts in configuration, not code. So every template gets
   both slots unconditionally; staff simply leave a slot empty where it
   doesn't apply, same as any other optional field. No code encodes "S0
   never gets a preparation slot."

   **Editor recommendation: keep the block-JSON textarea, don't add
   HTML.** Asked "what's the best way to edit this" — raw HTML input was
   ruled out, not just deprioritized: `ContentBody` is a closed, Zod-
   validated discriminated union of block types rendered through
   `ContentBlocks`, deliberately with no markup escape hatch (`domain/
   content.ts`'s comment: so nothing an author writes can become markup on
   a public page). Raw HTML input would remove that guarantee outright. The
   existing raw-JSON `VersionEditor` (`contenido/content-forms.tsx`) already
   documents its own successor as a known follow-up (D-028): a form-per-
   block-type UI over the *same* `ContentBody` schema, not a data-model
   change. That follow-up is still open — this round only made the existing
   editor reachable from where staff actually think about content (a
   session's slot), it did not build the friendlier editor itself.

## D-070 · 2026-09-19 · Cohort workspace layout pass, a block-based content editor, and sticky notes

The founder's next round of feedback, spanning the whole staff UI. Grouped
by area; each is a small, mostly independent change.

**Global chrome.** `.card-accent`'s `::before` bar goes from a 10%-inset pill
to `inset-block: 0`, and the utility now bakes in `overflow: hidden` so the
card's own border-radius clips the bar's corners instead of the bar
overhanging past them — "the left border should also touch the rounded
corners." A new `--gradient-brand-fill` token (and its `.dark` twin) gives
`.card-accent` a genuinely faint diagonal wash again — chart-1 (purple) into
chart-2 (blue) at 5–10% into `--card` — reversing part of D-069's "no
background wash" call at the founder's explicit request this round ("add a
subtle dark blue and purple gradient in the bg"); the border ring and left
bar stay as they were, this only adds a third, quieter layer under them. A
sibling token, `--gradient-page`, puts the same two hues at 4–8% behind the
whole page (`body`, `background-attachment: fixed`) so it reads as ambient
light rather than a per-card decoration. `Button`'s `link` variant gained a
hover colour shift (it previously only underlined); `default`/`outline`/
`secondary` gained `hover:shadow-soft` for a bit more lift feedback. Every
scrollbar now follows the theme (`scrollbar-color` for Firefox,
`::-webkit-scrollbar*` for everything else) instead of the OS default.

**"(SINTÉTICO)" removed from individual names.** The founder's read: the
study is already unambiguously a demo (`Estudio de demostración (DATOS
SINTÉTICOS)` in the header, `demo.*@example.com` addresses, `DEMO-`/`P-`
prefixed codes) — repeating the suffix on every seeded name was noise, not
signal. `scripts/seed.ts` had the suffix stripped from every display name
(participants, staff, cohorts, session templates, devices, tasks, comms
templates, eligibility reasons) via a scripted removal, keeping it only on
the study's own title — that banner is now the single authoritative marker,
still satisfying rule 9 ("seeds must be obviously fake") the way the rest of
the naming already does. Rows seeded before this change needed a one-off
direct SQL cleanup (not a new migration — display text, not schema) since
`seed.ts`'s upserts don't touch every already-existing row's name columns.

**Cohortes: sticky column, clearer at-a-glance icons, top stat cards.** The
left stack gets `lg:sticky lg:top-6` so it stays visible while the right
panel scrolls. Each compact card's occupancy/team-size numbers are now
`IconChip`s — small coloured, outlined pills (reusing the pastel surface
tokens) instead of plain gray icon+number pairs — plus a warning chip when a
cohort's size is under/over. A new stat-tile row above the stack
(`cohorts.glance.*`) mirrors the dashboard's own tiles: total cohorts,
participants across all visible cohorts, how many have a programme stage
set, how many need attention — computed from the same `listCohorts` rows
already fetched, no new query.

**Cohort workspace layout reordered and compacted.**
- Status and team, previously a full two-card row near the bottom, are now
  one compact `card-accent` row directly under the header. Status is
  already effectively "just a button" (`AdvanceCohortForm` always was one
  button plus a confirm step) — only the card chrome around it shrank. Team
  is now name chips with an inline "Quitar" per person instead of a
  bulleted list, same `RevokeStaffForm`/`AssignStaffForm` underneath.
- Participants moved above the programme timeline and from a `<ul>` to a
  responsive gallery grid (2/3/4 columns), each tile a `Link` straight to
  the participant, with their enrollment-status icon and tone as the
  visual anchor — "a grid of buttons, not a list."
- A manual "Avanzar a: {next stage}" button now sits on the timeline card's
  header, computed as `stages[currentIndex + 1]` and submitted through the
  exact same `setCohortStageAction` the timeline's own per-stage buttons
  use (a new single-argument wrapper, `advanceStageAction`, since a bare
  `<form action={...}>` needs a one-argument action, not
  `useActionState`'s two-argument shape) — this was already possible by
  clicking a stage dot on the timeline; the button just makes the common
  "move to the next one" case one click without picking a specific dot.
- Each session's `AccordionTrigger` now carries `data-open:bg-muted/70` (a
  direct state variant on the trigger itself, not `group-data-open:`,
  since the trigger is the element the open state lives on) so the
  expanded row is visually obvious, and a scheduled session's date/time now
  shows in the row even while collapsed, not only inside the opened panel.
- "Pendientes de esta cohorte" gained a second section underneath: sticky
  notes (`cohort_notes`, migration 0018) — freeform, coloured (one of the
  four pastel surface tones), create-and-delete only, gated on
  `tasks.manage` like the checklist above it. Deliberately its own table
  rather than a `tasks` row with a different shape: a sticky note has no
  status, priority, assignment or due date, and a task is defined by having
  exactly those. Every write is still audited (`cohort_note.created`/
  `.deleted`) — no precedent anywhere in this codebase for an unaudited
  mutation, sticky note or not, so this doesn't start one; the note's own
  text is never in the audit snapshot, same free-text policy as everywhere
  else (D-035).

**Evaluación: donuts and stat tiles instead of length-bars, queue moved to
the top.** The founder's complaint about the D-069 bar rows: "they don't
mean anything." The real problem was conflating two different data shapes
under one visual: `Etapas` and `Evaluaciones sin resultado` are a
*sequential funnel* (applications → people → assessed → …), where a bar
comparing two stages implies a proportion neither carries — these are now
plain stat tiles (`StudyFlowSummary`'s new `Tiles`), one number each,
nothing computed, still inside the same collapsible sections from D-069.
`Motivos de exclusión` and `Asignación por grupo` ARE genuine
part-of-a-whole breakdowns (each reason's share of all exclusions, each
arm's share of allocations) — for those, a new hand-rolled SVG `Donut`
component (`components/charts/donut.tsx`, no charting library, same
reasoning as every other hand-rolled visual primitive here) states a real
relationship instead of a misleading one. D-024's boundary is unchanged:
still counts only, no percentages computed or displayed, no retention rate,
no publication-ready diagram — a donut's *shape* implies proportion but the
labels are still raw counts. Separately, the queue of pending evaluations
moved from the bottom of the page to directly under the boundary notice,
ahead of the stat tiles and the flow summary — "that's the most important
action of this page, the rest is informational."

**Content: back in the nav, a block-based editor, and content can move
between sessions after creation.** Three related changes:
1. `content` is back in `TEAM_NAV` (D-068 removed it when authoring was a
   raw-JSON form buried behind a link; now that it's a real editor it earns
   a destination of its own again — the nav comment there says so). A
   `calendar` entry was added alongside it (see below).
2. `contenido/content-forms.tsx`'s `VersionEditor` now edits `ContentBody`
   through `BlockEditor` (`contenido/block-editor.tsx`) — one form per
   block type (add/reorder/delete, live preview via the same `ContentBlocks`
   the public pages use) instead of a raw JSON textarea. This is exactly the
   "friendlier block-by-block editor" D-028 and D-069 both named as the
   known follow-up, built now because the founder asked for "a markdown
   editor just like Notion... images, videos, bookmarks, callouts."
   Nothing about the schema changed to get there — `BlockEditor` serialises
   to the identical typed shapes `blockSchema` already validated, so the "no
   HTML escape hatch" guarantee (`domain/content.ts`) holds exactly as
   before; a TEXT block's own field is still the same tiny Markdown subset,
   not new rich-text markup. One new block type was added to get to
   "bookmarks": `BOOKMARK` (`url`, `title`, optional `description`),
   rendered as a link-preview card — same "link card, never an embed"
   principle `VIDEO` already used, so this doesn't add a path for this app
   to fetch and render a third party's page preview.
3. `services/content.ts` gained `relinkContentSession` (audited as
   `content.session_relinked`) and `listContentsByType`. Two UIs use them:
   the content detail page now has a "Sesión asociada" field, editable at
   any time, not just at creation (`content.field.session` — "add a
   property that lets you relate content to the S0–S6 session list"); and
   the cohort workspace's content slots gained a "Usar contenido existente"
   toggle that lists all content of that slot's type and assigns the
   chosen one to this session (reassigning moves it, a content row has one
   session at a time). Once a slot has content, it shows three actions
   instead of one: "Ver publicado" (opens the public page), "Copiar
   enlace" (a small client component, `navigator.clipboard`), and "Editar"
   — `getPublishedForSession` had to start returning `contentId` for the
   edit link to be possible, same change D-069 already made.

**Calendar: a new page, not a new query.** `/equipo/calendario`
(`nav.calendar`, gated on `cohorts.read`) is every scheduled session across
every visible cohort, grouped by day, as one chronological agenda —
"keep track of all the important dates." Built as an agenda list rather
than a day-grid calendar: the underlying data is sparse (a handful of
sessions a week), and `listSessions(studyId, { scope })` with no
`cohortId` already returns exactly this shape, sorted by date, respecting
the same facilitator cohort-scoping every other session view uses — no new
service function, just a new page grouping the existing rows by day.

## D-071 · 2026-09-19 · D-070 follow-up: a corner-wrapped border, per-stage colour, and a real block editor

Same-day follow-up to D-070, mostly refining what that round shipped
against a reference image and hands-on testing. Two real bugs surfaced
during that testing and are fixed here too.

**Two bugs, both pre-existing, both from testing this round's own work.**
- Base UI warned "MenuGroupContext is missing" — `Header`'s account menu
  used `DropdownMenuLabel` directly inside `DropdownMenuContent`, never
  wrapped in `DropdownMenuGroup`, which `MenuPrimitive.GroupLabel` requires.
  Wrapped each label (and the sign-out item) in its own group.
- Base UI warned about an Accordion "changing the default value state of an
  uncontrolled Accordion after being initialized" — switching cohorts in
  the workspace re-rendered the Sessions `Accordion` with a new
  `defaultValue` (a different `currentTemplateId`) without remounting it,
  since nothing gave it a `key`. Added `key={cohort.id}` so switching
  cohorts is a fresh mount, not a prop change on a live uncontrolled
  component.

**`.card-accent`'s border, redone a third time.** The founder's reference
image showed a glow that wraps a corner and fades along BOTH edges with
distance — something a 135° linear gradient (D-069) or a conic gradient
centred at the corner (tried first, this round) cannot produce: a conic
gradient's colour only varies by angle, so every point on a straight edge
sits at the same angle from the corner and cannot fade along that edge's
length. `--gradient-brand-border` is now a `radial-gradient` ellipse
anchored at the top-left corner (55% × 100%, taller than wide so the glow
rides further down the left edge than across the top one) — a radial
naturally fades with distance in every direction from its centre, which is
what the reference actually shows. The separate left-edge `::before` bar
from D-069/D-070 is gone; one radial layer now does what two used to.
`--gradient-brand-fill` (the faint wash) was pointed at the same corner for
the same reason — a card should read as one coherent glow, not two
differently-centred effects.

**Cohort workspace, compacted further.** The founder's screenshot: status
and team were still a full card each. Status moved into the page header,
right beside the `StatusBadge` it already had (`AdvanceCohortForm` was
already effectively one button — only the card chrome around it is gone).
Team is one line of name chips with a hover-revealed × per name
(`RevokeStaffForm` gained an `iconOnly` prop for this) and a round dashed
"+" at the end that opens `AssignStaffForm` in a `<details>` popover — same
no-floating-library pattern the content/comms pickers already use.

**Programme timeline: colour and shape by position, not by identity.**
Each stage now gets its own two-hue gradient circle and one of seven
generic shapes (`Circle`, `Square`, `Triangle`, `Diamond`, `Star`,
`Hexagon`, `Octagon`), both assigned by the stage's INDEX in the array,
never by its name or code — a stage's identity is configuration (rule 6),
so nothing here may branch on what one is called; cycling a fixed
palette/shape list by position still gives every stage a distinct look
without the code knowing or caring what any of them mean. A cohort's PAST
stage dots no longer keep their own colour — they render in a darkened
shade of the CURRENT stage's colour (`color-mix(... 55%, black)`), so the
trail visibly leads to wherever the cohort is now rather than each stop
staying independently coloured.

**Content slots: a bookmark, not an embedded page; a colour per slot type.**
`ContentSlot` no longer renders the assigned content's full body inline —
just an icon and its title, plus the View/Copy/Edit row — "don't preview
the page in the box, just add a bookmark." The preparation and integration
slots each carry a distinct tinted ring (mint / sky, the existing pastel
surface tones) instead of a plain border. Communications got the identical
treatment for the first time: `CommsSlot` (new) lists a session's assigned
templates as the same kind of bookmark row, each with a "copy" action that
puts the template's raw wording (placeholders intact) on the clipboard —
still never a rendered message, still never a send (D-004/D-039 unchanged)
— plus the same "pick an existing template" toggle content already had.
That needed the same relation to become editable after creation that
content got in D-070: `relinkTemplateSession` (new, `services/
communications.ts`) reads a template's current wording and resubmits it
with a new `sessionTemplateId` through the existing `updateTemplate`,
because that function takes a full replace, not a patch — reassigning
shouldn't require the caller to already know the template's own body. The
whole communications block also gained a tinted (peach) outline, matching
the founder's "add a colour outline box to distinguish that area."

**Pending: tasks and notes as two tabs, plus a "new task" modal.** The
founder's framing was explicit uncertainty ("we don't want more task
management, Trello is the source... but maybe checkbox reminders per
session or cohort") — resolved as the smallest useful thing: a
`PendingToggle` (new) switches the existing task checklist and existing
sticky notes between two tabs in the same card instead of always stacking
both, and a "＋ tarea" button opens the exact same `CreateTaskForm` the
Tareas page uses (which also moved into a `Dialog` there, from a standing
card — "the new task should be a button that opens a modal") with the
cohort pre-selected (`CreateTaskForm` gained an optional `defaultCohortId`).
Nothing new was built for "assign a task to a participant" — `tasks.
participantId` already existed (Phase 8) and the form already offered it;
opening it from a cohort's own page just makes it reachable in fewer
clicks. Deeper task/Trello integration (e.g. two-way sync) stayed
explicitly out of scope, matching the founder's own hesitation.

**The block editor: insert-anywhere, drag-to-reorder, and a selection
toolbar.** Three changes to `BlockEditor` (`contenido/block-editor.tsx`):
- The bottom row of ten always-visible "add block" buttons is gone,
  replaced by a small "+" between (and above/below) every block — hover
  reveals it, click opens a dropdown of the ten types (reusing
  `DropdownMenu`, now that its Group bug above is fixed) — "with a plus
  button you get the list of things you can add," Notion's own pattern. A
  slash-command shortcut was NOT built (typing "/" inside a plain textarea
  to summon a menu is materially more work than a hover button, and wasn't
  separately asked for beyond "or a plus button") — the "+" is the only
  entry point today.
- Reordering is drag-and-drop (`@dnd-kit/sortable`, a new dependency — the
  existing `@dnd-kit/core` this app already uses for its kanban boards
  covers column-based dragging, not a plain reorderable list, so this is
  the companion package built for exactly that). The up/down arrow buttons
  stayed alongside it rather than being replaced, matching `components/
  team/kanban.tsx`'s own stated position: a pointer drag has no equivalent
  for a keyboard or screen-reader user, so it is additional, never the only
  way. Blocks carry no id of their own (a stored block is just its typed
  fields) — the editor mints one locally per block and keeps a parallel
  `ids` array in lockstep with `blocks` through every add/remove/move/
  insert, used only for React keys and drag identity; what actually saves
  is still plain `ContentBlock[]`.
- A small floating toolbar (Bold/Italic/Code/Link) appears above a
  TEXT-bearing textarea's selection and wraps it in the corresponding
  Markdown syntax — "when you highlight text you can format it." This is
  NOT contentEditable and NOT rich text: it manipulates the plain
  `<textarea>`'s value via `selectionStart`/`selectionEnd`, the same
  mechanism any plain-text editor's "wrap selection" command uses. The
  stored value is still the identical tiny Markdown subset `domain/
  markdown.ts` already parses — the "no HTML escape hatch" guarantee is
  untouched, this only saves typing `**`/`*`/`` ` `` by hand.

**A cover image, and video that plays where it can.** `content_versions`
gained `cover_image_url` (migration 0019) — a version-level field, not a
block, shown above the title on the detail page's editor/previews and on
both public page templates. The `VIDEO` block now plays natively
(`<video controls>`) for a direct file URL (`.mp4`/`.webm`/`.ogg`/`.mov`,
matched by extension) instead of always being a link-out card — "videos
should be able to be played in the page." Anything else (a YouTube or
Vimeo page, say) stays a link card: an iframe embed of THAT would hand a
frame — and whatever it phones home — to that third party, exactly what
`VIDEO`'s original design comment already refused to do, and nothing about
this round's request changes that reasoning. `IMAGE` gained
`aspect-video`/`object-cover` so a mis-sized or partially-broken source
image can no longer distort the layout the way an unconstrained
`w-full`/`h-auto` image could — the specific image the founder flagged as
showing "a weird line" turned out to be a broken external URL from earlier
manual testing (a `magnific.com` link that doesn't reliably resolve), not
a rendering bug; it was swapped for a working placeholder.

**Public content pages, widened and enlarged.** "Most users will be older
adults" — the shared `/estudio` layout's column went from `max-w-2xl`
(42rem) to `max-w-3xl` (48rem), and both page templates wrap their
`ContentBlocks` in `text-lg` (was the ambient 1rem). Back-link and footer
text sized up a step too.

**Content list: status as a button, a popup to change it — scoped to this
one list.** The founder's ask was explicit that this should "apply to all
lists in the system." That did not happen this round: every other list
(Solicitudes, Participantes, Tareas' own list view, and so on) already has
its own bespoke inline editing pattern built around what that record's
actual transitions are — converting all of them to one uniform
click-cell-open-modal shape is a real redesign of each page, not a
component to drop in, and was judged too large to fold into an
already-large round. What DID ship: the Content list's "Publicada"/"En
preparación" columns merged into one "Estado" column; for a manager it's
now a button (`StatusPopup`, new) that opens the exact same status-change
actions (`VersionStatusForm`/`PublishForm`/`NewDraftForm`) the detail page
already had, without navigating there first. `listContents` had to start
returning `workingVersionId`/`publishedVersionId` (previously only version
NUMBERS) for the popup to have anything to submit against.

**Calendar: a month grid alongside the agenda.** D-070 shipped the agenda
only, reasoning the data was too sparse for a grid to earn its space; the
founder asked for the grid too ("also a calendar where we can see the
events"), so `MonthView` (new, same file) was added as a second view.
Both are plain links (`?vista=mes`, `?mes=2026-09`), not client state —
shareable, work without JS, same as this app's other view toggles
(`ViewToggle`, D-053) — navigating months is `?mes=` arithmetic on the
server, not a client-side calendar library.

**Trello: the founder's real board URL is wired in, and it may not
render.** `TRELLO_BOARD_URL` now points at the actual board
(`.env.local`, never committed). Testing this surfaced something no
amount of code here can fix: Trello's own `frame-ancestors`
Content-Security-Policy only allow-lists a short list of Microsoft/
Atlassian domains — it refuses to be iframed by an arbitrary third-party
site, full stop, regardless of the board's own "anyone with the link"
sharing setting. A blocked frame fails silently (nothing on this page can
detect it and react), so `TrelloBoard` now always prints an "open in
Trello" link beneath the iframe rather than only on an untriggerable error
state — today, that link is not a fallback for an edge case, it is very
likely the primary way anyone actually sees the board from here.

## D-072 · 2026-09-19 · Trello's own embed script, a single-column Notion-style editor, and inline video

Same-day follow-up to D-071, driven by hands-on feedback after that round's
work was actually tried: the founder found Trello's documented embed
mechanism, rejected the two-column editor outright, and asked for two
presentation changes (inline video, a redesigned cover banner) that follow
from "the editor should look like the real page."

**Trello: the documented embed, not an iframe.** D-071 closed with an "open
in Trello" fallback link beside an iframe that Trello's `frame-ancestors`
CSP silently blocks for everyone (the underlying problem was diagnosed
correctly there, just not yet solved). The founder found Atlassian's own
guide (`developer.atlassian.com/cloud/trello/guides/embedding/
embedding-boards/`): a board embeds via a `<blockquote
class="trello-board-compact">` wrapping a plain link, upgraded client-side
by `https://p.trellocdn.com/embed.min.js` (loaded with `next/script`,
`strategy="afterInteractive"`) — Trello's own script controls the frame it
creates, so it is exempt from the CSP that blocks a hand-written iframe.
`TrelloBoard` (`tareas/trello-board.tsx`) is rewritten around this; the
`blockedHelp` fallback text and prop are gone since there is no longer a
known-blocked case to explain.

**The content editor: single column, edit on the real page, Notion-style.**
D-071's block editor put a form on the left and a live `ContentBlocks`
preview on the right — the founder's response: *"instead of having two
columns... we only should have one which is the actual page preview and
you edit on the actual preview, just like Notion Pages."* The fix is not a
tweak but a different editing model, so `block-editor.tsx` and
`content-forms.tsx`'s `VersionEditor` are rewritten around it:
- Every block renders in its near-final visual shape inline — a TEXT block
  is an auto-growing, borderless textarea with a selection-triggered
  Bold/Italic/Code/Link toolbar (string-splicing markdown into the same
  value, still no HTML — the "no HTML escape hatch" invariant from D-028 is
  unchanged); a CALLOUT is the actual tinted box with an editable title/body
  and its tone swatches inline, not a form field describing one.
- IMAGE/VIDEO/BOOKMARK blocks go further: they render through the real
  public `ContentBlocks` component (`body={[block]}`), so what staff see
  editing is pixel-for-pixel what a participant will see, including actual
  inline video playback — not an approximation of it. A small toggleable
  panel beneath (closed once a URL exists, open when empty) holds the
  fields that don't have an obvious on-canvas home (URL, caption/alt).
  Deliberately built as `useState`, not `<details open={hasUrl}>` — an
  `open` prop reacting to every keystroke in the URL field would snap the
  panel shut the moment the first character landed.
- The up/down reorder buttons D-071 kept as an explicit non-drag path are
  gone from the visible UI; `@dnd-kit`'s `SortableContext` (unchanged
  since D-071) still registers a `KeyboardSensor` alongside the
  `PointerSensor`, so reordering by keyboard remains possible, just no
  longer has an on-screen button of its own. Flagged below as an open
  discoverability question, not a lost capability.
- The title is a seamless `text-3xl` input, the whole editor sits in one
  card with the cover banner atop it, and "Guardar borrador" is the only
  button below — no side-by-side preview to keep in sync, because there is
  only the one surface now.

**Video: named platforms embed inline; everything else still just links
out.** *"Make sure video players appear on the page to play the video
there, we don't want users to go to another page to watch the video"* — a
repeat, more emphatic ask than D-070's original VIDEO block, which only
played direct file URLs natively and showed a link-out card for anything
else (YouTube/Vimeo included). `resolveVideoEmbed` (new,
`src/domain/video.ts`) is a pure classifier: direct file extensions
(mp4/webm/ogg/mov) still get a native `<video controls>`; recognized
`youtube.com`/`youtu.be`/`vimeo.com`/`player.vimeo.com` URLs now resolve to
a real `<iframe>` on `youtube-nocookie.com`/`player.vimeo.com`'s own embed
paths; anything else still falls back to the existing link-card. This is a
deliberate, narrow reversal of "never embed a third party's page" — scoped
to two named video platforms chosen for having a privacy-respecting embed
mode, not opened up to arbitrary hosts.

**Cover image: a thin fading banner, not a photo block.** The founder's
screenshot showed a cosmic newsletter page where the cover reads as an
ambient backdrop behind the title — short, always centred, fading into the
page background rather than ending on a hard edge — plus an explicit new
ask: reposition the image on the Y axis. `contentVersions` gained
`coverImagePosition` (`integer`, 0–100, default 50, `supabase/migrations/
0020_content_cover_image_position.sql`, `check (... between 0 and 100)`)
threaded through `services/content.ts` and the save action. Two components
split the read/write concerns:
- `CoverImage` (new, `src/components/content/cover-image.tsx`) — a plain
  server component, `h-40 sm:h-52`, `object-position: center {position}%`
  (horizontal is hard-coded to `center`, never adjustable — "keep the image
  always centred" was explicit), with a `bg-gradient-to-b from-transparent
  to-background` strip across its bottom edge. Shared by the editor's own
  read-only paths, the published-version card, and both public page
  templates (`estudio/[key]`, `estudio/sesiones/.../[part]`) — one shape,
  four call sites, rather than four hand-rolled banners.
- `CoverBanner` (new, `contenido/cover-banner.tsx`) — the editable version:
  empty state is a small "+ Añadir portada" link that reveals an inline URL
  input (Enter or blur commits); filled state is the same banner with a
  hover-revealed Y-position range slider and a remove button layered on top.

**Left orphaned rather than cleaned up, for time.** Several i18n keys the
two-column editor used no longer have a caller:
`content.field.coverImageHelp`, `content.blockEditor.add/moveUp/moveDown`,
`content.blockField.tone`, `content.preview`, `content.previewEmpty` (both
`messages/es.json` and `messages/en.json`). Unused, not wrong — safe to
delete whenever someone next touches this area.

**Verified this round:** `npm run typecheck`, `npm run lint`, `npm test`
(375/375), and `npm run build` all clean; then a headless Playwright pass
against the running dev server confirmed the single-column editor renders
blocks in-place (including a real tinted CALLOUT with working tone
swatches), that inserting a VIDEO block and pasting a YouTube URL produces
a genuine inline `<iframe>` rather than a link card, and that no console or
page errors were raised across the whole flow. The cover-image add/
reposition flow was exercised the same way; the test image itself did not
render in the sandboxed headless browser (no route to `picsum.photos`),
but the component markup it produced — thin banner, centred crop, bottom
fade — matches the source directly.

## D-073 · 2026-09-19 · An accessibility toolbar, a full-bleed public hero, and a round of smaller fixes across Contenido, Cohortes, Sesiones, Tareas and the dashboard

Same-day follow-up covering eleven separate asks in one message — most are
independent, contained fixes; two (the public hero and the accessibility
toolbar) share the same layout rework.

**Public study pages: a full-bleed hero, always first on the page, plus an
accessibility toolbar.** *"Update the cover to fill the whole page and
always at the top of the page."* `CoverImage` (`src/components/content/
cover-image.tsx`) gained a `variant: "card" | "hero"` prop — `"hero"` uses
the standard `left-1/2 -mx-[50vw] w-screen` full-bleed trick (works nested
inside a constrained column, since the offset is computed against the
viewport, not the parent), taller (`h-56 sm:h-72 md:h-80`), same Y-position
and bottom-fade as before. Getting it "always at the top" meant restructuring
`estudio/layout.tsx`: `<main>` lost its own padding and `max-w-3xl` wrapper
entirely (pushed down into each page component instead, so the cover can
render before any padding constrains it), and the back-link/theme-toggle
header became a floating `glass-panel` overlay (`fixed`, `pointer-events-none`
on the wrapper, `pointer-events-auto` on the pill itself) rather than a
block above the content — the same "chrome over content" pattern the team
header already uses. A page with no cover clears the floating header via
`pt-20` on its own content wrapper instead.

Alongside that: *"Add accessibility tools on the right like increase text
size and making the content wither."* `AccessibilityToolbar` (new,
`src/components/accessibility-toolbar.tsx`) is a fixed, vertically-centred
glass pill offering three independent, persisted (localStorage, the same
module-level-store-plus-`useSyncExternalStore` pattern `sidebar-shell.tsx`
already uses for its collapsed flag) preferences: three-step text size,
"mute colour" ("wither" read as a plain-language ask for less visual
intensity — implemented as `saturate(0.35)`, not grayscale, so imagery
still reads as imagery), and looser line/letter spacing — plus a reset,
shown only once any preference differs from default. `A11yContentWrapper`
applies the resulting classes to whatever it wraps; the toolbar and the
wrapper read the same store, so the two never need prop-drilling between
them. Scoped to the public study pages only (not the whole site) — that's
where the existing "this audience skews older adult" reasoning already
lives (both page templates' `text-lg` body copy), not the marketing
landing or staff pages.

One bug this surfaced in testing: at ~390px the toolbar's fixed position
ran text and a wide callout block underneath it. Fixed by giving each
page's content wrapper `pr-14` (vs. the ordinary `pl-4`) below `sm:` —
enough gutter to clear the toolbar's own footprint; from `sm:` up the
reading column already has margin to spare on both sides.

**Light mode's page gradient, strengthened.** *"Add a gradient bg to light
mode, currently feels too white."* `--gradient-page` (`globals.css`) went
from a 4-5% colour mix to 11-12%, plus a third low radial wash so it doesn't
read as "coloured only in the top corners." Dark mode was already visible
enough and is untouched.

**Content editor: "Versión publicada" collapses by default.** A plain
`<details>`/`<summary>` (JS-free, same pattern as the filter dropdowns
elsewhere in this app) replaces the always-open `<Card>` on `contenido/
[id]/page.tsx` — staff editing a draft don't need the published page open
beside it by default; it's a reference they open on demand. Not `<Card>`
itself: its own vertical padding would double up with the `<summary>`/
`<CardContent>` padding this needed.

**Cohort sidebar sticks 10px below the floating nav, not at the viewport
edge.** The header is `mt-3` (0.75rem) + `h-14` (3.5rem) tall, bottom edge
at 4.25rem; `lg:top-6` (1.5rem) let the cohort list's sticky sidebar slide
up underneath it. Now `lg:top-[4.875rem]` (4.25rem + 10px).

**Timeline colours: why they read as red, and the fix.** *"Not sure why the
timeline colours became red."* `STAGE_HUES` (D-071's per-stage palette)
cycled through all five `--chart-*` tokens, and `--chart-5`'s hue (~12-14°)
reads as warm red/coral — the one hue this app's status vocabulary
(`--destructive`, `--status-critical-*`) otherwise reserves for "something
is wrong." Whichever stage landed on that index (mod 5) rendered as an
alarm on a screen showing ordinary progress. Dropped to four hues
(`--chart-1`..`--chart-4`). Separately, *"use in each stage the gradient
you applied to the bg of the icon, and modulate brightness depending on the
current stage"*: stage dots now render with the SAME two-hue gradient as
their icon (previously a flat single hue for the current stage, and the
ACTIVE stage's colour reused across every past stop, which is the other
half of why the trail could turn uniformly red) — past stops keep their
own identity gradient, dimmed by `filter: brightness()` scaled to how many
steps behind the current stage they are, rather than converging on one
borrowed colour.

**Participant names, editable again for the demo.** *"Bring back the
ability to add names to the participants for the demo."* There was no
staff-facing way to set a participant's name by hand — `participant_contacts.
full_name` only ever arrived via the (now-retired, D-031) public
application form or the seed script's synthetic `DEMO_APPLICANTS`. Added
`setParticipantContactName` (`services/participant-ops.ts`, upsert since a
manually-created participant might have no contact row at all) and
`ContactNameField` (`participantes/participant-forms.tsx`) — click a pencil
next to the name on the participant detail page, type, Enter or the Save
button commits, Escape cancels. Gated on `participants.manage`, same
permission and audit (`participant.contact_name_set`) as every other
write here — this is ordinary Category A contact data (docs/
research-data-boundaries.md), not a new kind of field.

**Tasks: kanban is now the default view.** `isKanban = params.vista !==
"list"` (inverted from `=== "kanban"`) — `/equipo/tareas` with no query
now opens the board. The status-filter chips (`Filtro` card, which only
narrows the LIST) now link with `?vista=list&estado=...` explicitly, since
they used to rely on "no `vista` param" meaning list.

**Alerts moved into the horizontal nav as a bell with a badge.** *"Move
alertas on the horizontal nav bar and add notification number icon on a
dark red gradient."* `TeamShell` pulls the `alerts` nav entry out of the
items list it hands to `SidebarNav` (desktop rail and the mobile Sheet
alike) and passes it separately to `Header`, which renders a `Bell` link
with a badge — `linear-gradient(135deg, oklch(0.5 0.19 25), oklch(0.34 0.15
20))`, a dark red distinct from every other accent colour in this app,
matching the ask. The badge count is `countUnresolvedAlerts` (OPEN +
ACKNOWLEDGED) — the same "unresolved" the alerts page's own attention tile
already uses — not a stricter "OPEN only" count, which a first pass got
wrong and which testing caught: an acknowledged-but-not-yet-resolved alert
still belongs on the badge.

**Dashboard: two new cards tagged to the signed-in user.** *"Update the
main dashboard with more relevant information and information tagged to
the user."* The "Hoy" card was dead weight — permanently empty, no query
behind it at all. Replaced (retitled "Próximas sesiones") with real
upcoming-session data (`listSessions`, filtered client-side to `SCHEDULED`
and in the future, since the service doesn't filter by time), each row
badged "Tú facilitas" when the session's facilitator matches the viewer —
compared by display name, not id, because `listSessions`'s query doesn't
currently select `facilitatorId`; good enough for this demo, worth a real
id comparison if this becomes load-bearing. Alongside it, a new "Tus
tareas abiertas" card: `listTasks(..., { assignedTo: ctx.session.userId,
status: "OPEN" })`, capped at 5 with a "ver todas" link — genuinely
personal, unlike the existing study-wide `AttentionPanel` below it.

**Mobile responsiveness: one real bug, everything else already worked.** A
dedicated sweep (`general-purpose` subagent, full app) found the rest of
the codebase already handled ~360-400px widths correctly — tables already
wrapped in `overflow-x-auto`, the three kanban boards already scroll
horizontally, forms already used the `sm:grid-cols-2` mobile-first
pattern. One real fix: the cohort workspace's "assign staff" popover
(`cohortes/cohort-panel.tsx`) was a fixed `w-72` box with no right-edge
constraint — on a narrow phone, once the "+" trigger sits late in a
wrapped chip row, the popover could run off the right edge entirely. Now
`right-0` anchored with `max-w-[calc(100vw-2rem)]`. (The program timeline's
own mobile fix — up to seven equal-width stage columns going illegible
below `sm:` — was handled directly, in the same pass as the colour fix
above: header row and every cohort row now share one `overflow-x-auto`
wrapper with a shared `min-width` scaled to stage count, so columns stay
aligned across rows while scrolling together.)

**Verified this round:** `npm run typecheck`, `npm run lint`, `npm test`
(375/375, after adding the missing `participant__contact_name_set` audit
label both locales' action-label test requires), and `npm run build` all
clean. Playwright passes at both 390px and 1440px confirmed: the hero
cover and floating nav on a public page with no cover configured (clears
correctly via `pt-20`), the accessibility toolbar's text-size cap and
colour-mute both visibly working and no longer overlapping content once
the gutter fix landed, the light-mode gradient now visible, Tareas opening
straight to kanban, the timeline's four-hue palette with no red anywhere,
"Versión publicada" collapsed by default, and the alert badge showing "1"
once it was corrected to count ACKNOWLEDGED alongside OPEN.

## D-074 · 2026-09-19 · A new SUPERVISOR role, an animated collapsed-sidebar tooltip, and real staff accounts

Two independent pieces of same-day follow-up.

**Collapsed sidebar: a name badge that slides out on hover, not an OS
tooltip.** `SidebarNav` (`components/team/sidebar-nav.tsx`) previously gave
a collapsed item a plain `title` attribute — an OS tooltip with its own
timing and no animation. Replaced with Base UI's `Tooltip` (`@base-ui/react/
tooltip`; a generated wrapper already existed at `components/ui/tooltip.tsx`
but was unused anywhere — this is its first real usage, built here directly
against the primitives rather than through that wrapper, so the wrapper
stays a neutral, arrow-bearing system tooltip for whatever uses it next).
The badge slides in from the left on hover/focus and slides back out to the
left on release (`slide-in-from-left-2` / `slide-out-to-left-2`, from
`tw-animate-css`, already imported), grouped under one `TooltipPrimitive.
Provider` so sweeping across icons doesn't re-run the open delay for each
one. Using a portal-based tooltip wasn't a style choice — it's the only way
this works at all: the collapsed rail sits inside two nested
`overflow-hidden` ancestors (`sidebar-shell.tsx`'s glass panel and its own
scroll container), which would clip a plain `position: absolute` badge
before it ever cleared the icon; Base UI's `Tooltip.Portal` renders to
`document.body` instead.

**A new SUPERVISOR role.** Setting up real staff accounts (below) surfaced
two people ("Supervisor" of facilitators and sessions) who didn't fit any
of the five existing roles. Rather than force-fit them into STUDY_MANAGER
(too broad — full participant-pipeline management) or FACILITATOR (too
narrow — cohort-scoped, no contact/screening/consent visibility), added
`SUPERVISOR` as a genuine sixth role: study-wide visibility
(`cohorts.read.all`, unlike FACILITATOR) plus running sessions/attendance
across every cohort, with enough participant/screening/consent/
randomization *read* access to oversee readiness — but no `.manage` on any
of those, and none of applications/cohorts/logistics/communications
management. See `src/domain/permissions.ts`'s `SUPERVISOR` entry and
`docs/permissions.md` for the full reasoning; this is a first cut, not a
settled design, and the founder should flag anything a real supervisor
needs that this doesn't grant. Mechanically: `STAFF_ROLES` gained the
value, migration `0021_supervisor_role.sql` runs `ALTER TYPE staff_role ADD
VALUE` on its own (must not share a transaction with anything that USES the
new value), and both message files gained a `roles.SUPERVISOR` label —
"Supervisión" in Spanish, matching the existing abstract-noun style
(Administración, Coordinación del estudio, ...) rather than the literal
"Supervisor" the founder used conversationally.

**Five real staff accounts, in both DEMO and a new real study.** The
founder named five real people, their real emails, and — for two of them —
a role ("Supervisor") this app didn't have yet. `scripts/provision-
staff.ts` (new, one-off, NOT part of `seed.ts`'s synthetic data — rule 9 is
about that script's demo content, not this) does three things: creates a
real "Clear Light Program" study (code `CLP`, `DRAFT`, recruitment closed,
timezone matching DEMO's `Europe/Madrid` — the app is Spanish-first and
nothing said otherwise), creates five real Supabase Auth accounts (all on
`SEED_STAFF_PASSWORD` from `.env.local`, per the founder's explicit choice
to reuse it) and grants each their role in BOTH the DEMO and CLP studies,
and revokes the DEMO study's `demo.<role>@example.com` placeholder grants
whose roles didn't match what these real people actually do — a mismatch
that existed because `DEMO_PERSON_NAMES` (D-065ish, giving the demo
personas the founding team's first names so demos felt personal) was a
guess made before real role assignments were known. Granting the SAME five
people roles in two studies wasn't a UI feature to build: `Header` already
renders a study-switcher `<select>` whenever `studies.length > 1`
(`shell.tsx`'s `uniqueStudies`) — it just had never had a reason to show
before, because no user held more than one membership.

**Left as the founder's own follow-up, not done here:**
- The `SEED_STAFF_PASSWORD` shared across all five real accounts —
  including one ADMIN — is a real security trade-off the founder chose
  explicitly ("use the numadelic.team password set in the .env.local")
  over generating unique ones. Worth revisiting before this goes further
  than internal testing: a leaked password compromises all five at once,
  and there's no forced first-login change.
- `scripts/provision-staff.ts` has five real people's real personal email
  addresses hardcoded in it, unlike everything in `seed.ts`. It ran
  successfully and is idempotent, so there's no need to run it again — the
  founder may want to delete it, or scrub the addresses, before this
  repository's history picks it up permanently.
- The CLP study was created `DRAFT` with recruitment closed and no
  screening URL — it exists so the five accounts have somewhere real to
  land, not because it's ready to run. Configuring it for real use is
  separate work.

**Verified this round:** `npm run typecheck`, `npm run lint`, `npm test`
(375/375), and `npm run build` all clean; `provision-staff.ts` run twice to
confirm idempotence (second run granted nothing new and found nothing left
to revoke); Playwright confirmed signing in as `jose@metanoic.vision`
lands as ADMIN with 33 permissions, the study switcher shows both DEMO and
CLP, and the DEMO study's team list now shows only the five real people —
the old demo placeholders are gone from it, present only as still-valid,
now-roleless Supabase accounts.

**Same-day fix: a visible seam in `.bg-aurora`.** Spotted on the dashboard
in dark mode, right through the new "Próximas sesiones"/"Tus tareas
abiertas" row — a hard horizontal line where the background suddenly
stopped fading. `.bg-aurora`'s third radial-gradient layer was anchored
`at 50% 100%`, i.e. exactly on the bottom edge of whatever box paints it —
a radial gradient's `0%` stop is its brightest point, so anchoring it
exactly on a clipping edge (here, `TeamShell`'s fixed `h-96` aurora div)
put that peak precisely on the clip boundary instead of fading into it,
which read as a hard line rather than a glow. The two corner-anchored
layers never had this problem because their centres sit safely inside the
box. Moved the anchor to `50% 130%` (below the box, radii enlarged to
compensate) so only its already-fading edge is ever visible — fixes every
`.bg-aurora` use (dashboard, public study pages, the login page), not just
the dashboard.

## D-075 · 2026-09-19 · The real mobile overflow bug: two CSS traps a visual audit can't see

The founder tested Cohortes on an actual phone and had to zoom out to see
it — direct evidence that D-073's mobile-responsiveness sweep missed
something real, even though it reported everything (bar one popover)
already working. It had a structural blind spot: it audited pages
visually/by inspection, on a study (CLP, freshly created that same round)
that had no cohorts, no participants, no content — every list page it
looked at was rendering its EMPTY state. This round re-audited
mechanically instead of visually: a Playwright script that logs in,
switches to the DEMO study (which has real data), and at each route reads
`document.documentElement.scrollWidth` against the viewport width — the
actual signal a mobile browser uses to decide whether to zoom out, not
something a screenshot reliably shows. That found four real regressions,
none of them things a visual pass would have caught, because all four are
INVISIBLE:

**Root cause 1 — an invisible `.sr-only` label escaping its table's
scroll clipping.** Solicitudes, Participantes and Contenido's list tables
each end their header row with `<th><span className="sr-only">{...}</span
></th>` — the accessible name for the "open record" column, which has no
visible header text. Tailwind's `.sr-only` is `position: absolute` with no
inset values; with no POSITIONED ancestor between it and `<body>` (a
`<th>` is not positioned by default, and neither is the `overflow-x-auto`
div wrapping the table), its containing block became the document root.
Its "static position" — where the browser computes an unpositioned
element would sit, which absolute positioning then uses as the default —
was calculated from the FULL, unscrolled table width (up to 891px for
Participantes' widest table), and that computed position escaped the
table's own `overflow-x-auto` clipping entirely. The element is still
1×1px and invisible (`clip: rect(0,0,0,0)`) — nothing was ever visibly
wrong — but its layout box still counted toward `document.documentElement.
scrollWidth`, which is exactly the signal that makes a mobile browser
render the page pre-zoomed-out to fit it. Fixed by adding `relative` to
each of the three `<th>` elements, giving the span a nearby containing
block that's already inside the properly-clipping scroll region.

**Root cause 2 — a CSS Grid item with no `min-w-0`.** Cohortes' two-column
layout (`grid ... lg:grid-cols-[15rem_1fr]`) had no `min-w-0` on either
child. A grid item's default `min-width` is `auto` — its content's own
min-content size — not `0`, so below `lg:` (where the explicit column
template stops applying and the layout should just stack to one column)
the sidebar column still refused to shrink past whatever its widest piece
of content needed, and the column — and the whole page — grew wider than
the viewport instead of that content wrapping or truncating. This is the
grid equivalent of the well-known flexbox `min-width: auto` trap; `shell.
tsx`'s own top-level flex row already had `min-w-0` (D-05x era), which is
presumably why THAT layer never showed this symptom, but nothing carried
it into this page's own grid. Fixed by adding `min-w-0` to both grid
children.

**Root cause 3 — a popover's positioned ancestor wasn't actually catching
it.** The cohort workspace's "assign staff" popover (`right-0` on a div
inside a `<details className="relative">`) was still landing off its
trigger — its measured position matched neither "flush against the
`<details>` element's right edge" (what `position:relative` + `right:0`
should produce) nor anything else predictable. The likely cause: modern
Chromium's `<details>` rendering wraps non-`<summary>` children in an
internal `::details-content` box, which may not hand off as a normal
containing block. Fixed by moving `position: relative` off `<details>`
entirely and onto a plain wrapping `<span>` around it — CSS containing-block
resolution walks up past any unpositioned ancestor to find the nearest
positioned one, so the span catches it regardless of `<details>`'s own
internals.

**What this means for D-073's sweep going forward:** a visual/inspection-based
mobile audit cannot catch either of these classes of bug — both produce
zero visible symptoms in a screenshot and only show up as a numeric
`scrollWidth` mismatch or an actual on-device pinch-to-zoom. Any future
mobile-responsiveness pass on this app should measure
`document.documentElement.scrollWidth` against real data (not an empty
study), not eyeball screenshots.

**Verified this round:** the same scrollWidth-measuring script re-run
against all 25 routes (every team page, every detail page, the public
study page, every marketing/legal page) with DEMO's real data active —
all 25 report `scrollWidth` exactly matching the 390px viewport, zero
overflow. The assign-staff popover was additionally checked open and
closed at 360px (narrower than the main sweep) with no change in
scrollWidth either way. `npm run typecheck`, `npm run lint`, `npm test`
(375/375), and `npm run build` all clean.

## D-076 · 2026-09-20 · Contact email and phone editable, same two roles as name

*"I need to be able to edit the person name, email and phone for demo
purposes... this is an internal tool, we do need to know who is the
participant and their details in case we need to reach out directly."*

D-073 made `fullName` editable inline on the participant detail page,
gated on `participants.manage`. Extended the same pattern to `email` and
`phone`, generalizing `ContactNameField` into `ContactField`
(`participantes/participant-forms.tsx`) — one component parameterized by
`field`/`inputType`/`maxLength`/`action`, since the three fields are
otherwise identical (click the pencil, type, Enter or the button saves,
Escape cancels). Two new service functions
(`setParticipantContactEmail`/`Phone`, `services/participant-ops.ts`)
mirror `setParticipantContactName`'s upsert-plus-audit shape; email
additionally normalizes (`normalizeEmail`, the same D-013 canonical form
every other email-writing path uses) and checks for a collision with a
DIFFERENT participant's email in the study before writing, throwing a new
`DuplicateContactEmailError` rather than letting the partial unique index
(`participant_contacts_email_unique`) surface as a raw constraint failure.

**On "lower that security" — nothing in the permission model actually
changed.** The founder asked to scope this to "2 account levels, admin and
coordination, the rest can't see it," which turned out to already be
exactly what `participants.manage` grants — ADMIN and STUDY_MANAGER only,
per the existing matrix (`docs/permissions.md`), unchanged since D-04x.
`participants.contact.read` (ADMIN, STUDY_MANAGER, and LOGISTICS — the
last for shipping VR equipment to a real address) still only shows the
value; holding it alone does not grant the pencil. So: FACILITATOR/
RESEARCHER/SUPERVISOR see nothing (no `contact.read` at all), LOGISTICS
sees but cannot edit, ADMIN/STUDY_MANAGER see and edit — exactly the two
levels asked for, with LOGISTICS's existing view-only access left alone
since removing it would break their actual ability to ship a device
(not something this request was about, and not mentioned as a target).

**Verified this round:** `npm run typecheck`, `npm run lint`, `npm test`
(375/375, after adding `participant__contact_email_set`/
`participant__contact_phone_set` audit labels in both locales), and
`npm run build` all clean. Playwright confirmed editing email and phone
on a real DEMO participant, reloading, and seeing both values persist
(the phone edit initially looked like it hadn't saved in one run — a
test-script race, submitting two edits 600ms apart, not a bug: re-tested
phone alone, with the actual server response awaited, and it persisted
correctly).

## D-077 · 2026-09-23 · Hero simplified for patients: no more scroll-jacked clip, "aNUma" gone, a partners band added

*"we need to take out the scroll animation from the hero unfortunately. The
team decided to make the website more simple for patients... We need to
remove the Anuma branding... add a research partners [section]... this
project is financed by Tiny Blue Dot Foundation."*

Three changes to the public landing page, requested together.

**The pinned opening sequence is gone.** Sections 1 to 3 used to be one
pinned, clip-driven stage on a wide viewport (D-046 through D-062:
`light-sequence.tsx`, the threshold hold, the directional wipes) — an
elaborate, carefully tuned mechanism, deleted in full rather than disabled,
because "feel free to experiment" plus "more simple for patients" reads as
license to remove complexity, not hide it behind a flag nobody would ever
flip back on. `opening.tsx` now just renders `Hero` then `Why`/`What` inside
`ReadingLight`, unconditionally — the same component that already drove the
mobile/reduced-motion fallback (D-061), just no longer gated to
`(min-width: 861px)…`. That fallback was already extensively verified on its
own terms, so promoting it to the only variant is a deletion, not new
animation code: the "fade into the next section" and "fade bottom up" the
request asked for is `reading-light.tsx`'s existing block-by-block reveal,
now visible everywhere instead of only under 861px. The one genuinely new
touch is a `data-sc-in` fade-up on the hero's own copy (`hero.tsx`), since
neither variant previously animated the hero itself in. `light-sequence.tsx`
and every `.op__*`/`.opening__act` CSS rule are deleted, not commented out;
`docs/landing-page.md`'s old "opening sequence" section is kept as marked
history rather than deleted outright, since it documents real design
reasoning (the clip-to-still registration math, the threshold-hold's
D-061→D-062 fix) that a future "bring the intro back" request would want to
read. `light-sequence.mp4` itself is left in `public/landing/media/`, unused;
deleting media assets felt outside this round's scope.

**Hero recentred, video removed, photo reveal kept.** The request named "the
video," not the pointer-tracking feathered photo reveal (`hero-reveal.tsx`,
D-054) — those are different features that happen to share a section, and
only the former is scroll-jacking. Kept the interactive reveal, recentred the
copy on both axes (`.hero__inner`, `.hero__copy`: was a left-anchored band
with a one-sided linear scrim, now centred with a symmetric radial vignette
so the text reads over the photograph from any side).

**"aNUma" branding removed.** It was not only a nav-bar wordmark: "aNUma" and
"aNUma Clear Light" appeared in the nav, the footer, three page titles, and
throughout the legal pages' copy across all three languages — a global,
mechanical `aNUma Clear Light` → `Clear Light`, then `aNUma` → `Clear Light`,
across every file the phrase appeared in (`clear-light-landing.tsx`,
`site-footer.tsx`, `legal-page.tsx`, the three public page.tsx title lines,
and the ES/EN/GL content and legal copy). Every result read naturally
afterward (verified by grep, not just by eye).

**A research-partners / funding-credit band, `partners.tsx`.** Not one of the
eight locked sections (docs/landing-page.md) — an institutional trust band
between the final invitation and the footer, added to `Invitation` just
before `SiteFooter`. New `PARTNERS` content block
(`content/landing/clear-light.ts` and its `.en`/`.gl` translations): four
partner marks (CiTIUS, Xunta de Galicia, USC, Intangible Realities
Laboratory) plus a separate "funded by" line for Tiny Blue Dot Foundation.
Institution names are proper nouns, kept identical across languages; only the
two headings translate.

**The five logo files were not supplied in this round and are not faked.**
The user pasted five logo images into the conversation; there is no tool
available here to save a pasted chat image to disk, only to read a file that
already exists at a given path — the same limitation hit, and resolved the
same way (asking for a saved path), when the sidebar logo was added earlier
in this project. Rather than block the whole round on that one asset, the
content model, the component, and the CSS were all built to their final
shape with the real expected paths (`/landing/media/partners/citius.webp`
etc., sizes taken from the images as pasted) and left to 404 gracefully:
`next/image` renders alt text and the layout holds, nothing crashes or looks
broken beyond the expected missing-image icon. Asked the user, after this
message, to save the five files to disk so they can be dropped in.

**Verified:** `npm run typecheck`, `npm run lint`, `npm test` (375/375, after
replacing the pinned-sequence-specific test in `landing-content.test.ts`'s
"mobile reading" describe block with one asserting the deleted controller
left no trace), and `npm run build` all clean. Playwright against the dev
server at 1440x900 and 390x844: no horizontal overflow at either width, no
console errors beyond the five expected logo 404s, hero visibly recentred
and video-free, "El porqué"/"El qué" fading up correctly, "Clear Light" in
place of "aNUma" in the nav and footer, and the partners band rendering in
its intended position with correct alt text.

## D-078 · 2026-09-23 · Hero reverted, the travelling light dropped for a starfield, S0/S1 swapped, real partner logos in

*"Revert the changes you did on the hero text, keep them how it was, it works
better. Not a fan of the light traveling down, its better to make the text
reveal effects. If you want to add something interactive perhaps a bg with
interactive particles that resemble stars. Swap the image of S0 to S1 and S1
to S0. I have uploaded the logos..."*

Same-day follow-up to D-077, correcting two of that round's own calls and
adding two new small requests.

**Hero reverted, not just "kept as-is."** D-077 recentred `.hero__inner` on
both axes over a symmetric vignette; this request said that was a step back
("it works better" the way it was), so `.hero__inner`/`.hero__copy`/
`.hero__title`/`.hero__support`/`.hero__actions`/`.hero__scrim` went back to
their exact pre-D-077 values (left band, one-sided linear scrim). The
`data-sc-in` fade-up added to the hero's own copy in D-077 was left in place —
the founder's complaint was about position, not about the hero fading in at
all, and a fade-up is exactly the "text reveal effect" asked for two lines
later.

**The travelling reading light is gone, not just hidden from a narrower
viewport this time — deleted.** D-077 had *promoted* `reading-light.tsx` from
the mobile/reduced-motion fallback to the only variant; this round removed it
outright, since the complaint ("not a fan of the light traveling down") was
about the mechanism itself, not where it ran. Replaced with the same
`data-sc-in` fade-up-once-per-element the vendored engine already gives
`sections/stages.tsx` and `sections/join.tsx`'s list items — swapped
`data-reading-block` for `data-sc-in` on each block in `why-what.tsx`, deleted
`reading-light.tsx`, and deleted the now-dead `.reading`/`.reading__light`/
`[data-reading=…]` CSS. One knock-on fix: `.porque__light`'s breathing
animation was gated on `[data-arrived]`, an attribute only `reading-light.tsx`
ever set (D-061) — with that script gone the seam light would have stayed
permanently paused, so that gate is removed and it just breathes like every
other `.signal--breath` light now.

**An interactive starfield, `star-field.tsx` — offered, not required.** The
request framed this as optional ("if you want"); read it as license to add
something in the gap the travelling light left, not an instruction. A canvas
fixed behind the whole page: a few hundred stars (density-scaled to viewport
area, capped at 220) twinkle via a per-star sine phase and drift a few pixels
with the pointer (`PARALLAX` px of lerped offset, not per-star physics — cheap
enough to redraw every frame at this count). Respects `prefers-reduced-motion`
(stars placed once, no animation loop at all, not just a frozen one) and
"Pausar animación" (`data-still`, read once per frame rather than wired
through a `MutationObserver`, since a frame is already ticking regardless).
Stacking took a moment to get right: `.cl` doesn't itself establish a
stacking context (`position: relative` alone, no `z-index`), so a naive
`position: fixed; z-index: -1` descendant would have escaped to the document
root and could have painted behind or in front of page content unpredictably
depending on what else acquires a stacking context. Settled on `z-index: 0`
on the canvas plus `.cl > main { position: relative; z-index: 1; }`, so
`main` — which already wraps every real section, footer included — simply
stacks above it regardless of the starfield's own context details; `.bar`
(the nav) already carries `--sc-z-chrome`, well above either.

**S0 and S1 swapped — the image files, not the code's index-to-name
mapping.** First attempt swapped which `src` string each stage's content
pointed to; that broke `tests/landing-content.test.ts`'s existing invariant
that a stage's image filename carries its own index (`etapa-s{k}.webp`), a
guard against exactly this kind of drift. Better fix: swap the two files'
*bytes* on disk (`etapa-s0.webp` ⇄ `etapa-s1.webp`, confirmed by file size
before/after) and leave every stage's `src` pointing at its own index-matched
filename — same visual result, the naming convention and its test both stay
intact. Only each stage's `alt` text moved with its image (alt describes what
is actually shown); `name` and `description` stayed with their stage code,
since "Preparación" is still S0's name regardless of which photo illustrates
it.

**Five real logo files landed and were renamed to match the content
model.** The user saved them to `public/landing/media/partners/` with their
original download names (`image 11.png`, `xunta.png`, a `.svg (1).webp`
double extension, etc.) — matched each to its institution by opening the
ambiguous ones (`image 11.png` = CiTIUS by its wordmark, `image 12.png` = the
small "INTANGIBLE REALITIES LABORATORY" mark), renamed all five to the
kebab-case paths `PARTNERS` already expected, and read each file's actual
pixel dimensions with `sharp` (already a project dependency, used by
`scripts/landing-media.mjs`) rather than trust the placeholder sizes D-077
guessed from the chat's displayed-image metadata — three of the five matched
exactly, but the IRL mark (280x140, not the guessed 1200x480) and the Tiny
Blue Dot Foundation mark (1500x308, not 1512x293) would have rendered
squashed or oversized on the guessed numbers. Kept the source formats as
uploaded (four PNG, one WebP) rather than reprocessing them through the
`landing-media.mjs` pipeline; `next/image` optimizes on request regardless of
source format, so there was nothing to gain from a conversion pass here.

**Verified:** `npm run typecheck`, `npm run lint`, `npm test` (375/375, after
rewriting the D-077 describe block in `landing-content.test.ts` — the two
tests asserting `reading-light.tsx`'s internals were replaced with one
confirming no file under `components/landing` still references it, plus one
confirming `why-what.tsx` carries `data-sc-in` on at least four blocks), and
`npm run build` all clean. Playwright against the dev server at 1440x900: no
console errors, no horizontal overflow, hero visually matches the pre-D-077
screenshot, no light orb travels through "El porqué", stars visible across
every plain-black section, the S0/S1 card swap confirmed by which photograph
shows under which stage name, and all five real partner/funder logos render
at full quality with no broken-image icons.

## D-079 · 2026-09-23 · El porqué/El qué pinned again, but as a video-free crossfade; the seam light dropped; the funding logo centred

*"Instead of the second section text moving up and down, it should stay put
and only gets revealed and dissolved, then the next section is revealed in
the same position. Remove the light orb from the section with the video. The
tiny blue dot logo needs to be centered."*

Third same-day round on the landing page, and the second correction to the
opening's reveal mechanism specifically (D-077 removed the pinned clip,
D-078 replaced what took its place, this round replaces D-078's replacement).

**Read "stay put... revealed and dissolved... next section revealed in the
same position" as a request for a pinned crossfade, not a smaller CSS
tweak.** D-078's `data-sc-in` fade-up-14px-on-entry was itself the "moving"
being complained about: in ordinary document flow, content that fades in as
it scrolls up into place also keeps scrolling up and away as the reader
continues — the fade-up is subtle, but the section's own departure off the
top of the screen is what reads as "moving up and down." The only way for a
section to genuinely "stay put" while dissolving, and hand off to the next
section "in the same position," is for both to occupy one fixed screen slot
— which means pinning is back for "El porqué"/"El qué", deliberately, after
two rounds of moving away from it. The scope is narrower than what D-077
removed though: no video, no scroll hold, no threshold wall — just the
vendored engine reading scroll position and writing `opacity` on two stacked
panels, the exact mechanism `stages.tsx` already uses (safely, for a long
time) for its own active image/text crossfade. `data-sc-rise="0"` — an
existing engine feature, not new code — is what removes the small default
vertical drift the engine's cues normally add, giving pure opacity, no
movement at all.

**`WhyWhat` (`why-what.tsx`) replaces the separate `Why`/`What`
components.** One pinned stage (span 2), two absolutely-positioned panels
each carrying a `data-sc-cue` window computed by the same `from/to/rampIn/
rampOut` formula `stages.tsx` uses (generalized to N=2, 0.14 overlap): "El
porqué" holds full opacity for the first 36% of the act's progress, dissolves
over the middle 28%, and "El qué" then holds for the last 36%. `WhyCopy`/
`WhatCopy` (the actual headline/body/facts JSX) lost the reveal attributes
they carried in D-078 — the pinned variant now reveals a whole panel at
once via its wrapping `data-sc-cue`, not per element — and the stacked
(mobile/reduced-motion/no-JS) fallback, still required by this page's own
rule that nothing essential lives only in a pinned state, adds `data-sc-in`
itself at the call site, one per whole block rather than per line.

An id-uniqueness wrinkle: with content now duplicated across a pinned and a
stacked rendering, giving both copies of a heading the same `id` (needed for
`aria-labelledby`) would be invalid HTML, present in the DOM simultaneously
even though only one is visible via a CSS media query. Suffixed the stacked
variant's heading ids (`porque-title-stacked`, `que-title-stacked`); the
outer `#porque` anchor id — the one thing actually linked to, from the nav
and the hero's "Conocer el estudio" — sits once on the wrapper that contains
both variants, so `href="#porque"` resolves correctly regardless of which is
showing. `#que` was never linked from anywhere, so it does not need an id of
its own any more (it did in the old opening sequence, which used it for
JS-driven anchor-swapping — a mechanism this round has no equivalent of).

**The seam light is deleted, not relocated.** `<Signal className="porque__light"
breath />` used to rest half outside the bottom of "El porqué" and half
outside the top of "El qué"; asked to remove it from "the section with the
video," which is where it visually sat regardless of which component's JSX
rendered it. Also dropped the `--cl-light`-reserving padding on the stacked
variant's `.porque`/`.que` (previously `calc(var(--cl-light) / 2 + Nrem)`,
padding sized to leave room for a light that no longer exists) and a CSS
rule that gated `.porque__light`'s breathing animation on `[data-arrived]`,
an attribute only D-061's now-deleted `reading-light.tsx` ever set — already
dead after D-078, only now actually removed since nothing referenced
`.porque__light` at all to notice it was dead.

**The funding logo's centring bug: `next/image` renders a block-level
`<img>`.** `.partners__funding`'s `text-align: center` (inherited from
`.partners`) does nothing to a block box — text-align only ever affected
inline/inline-block content, and `.partners__logo` (the four-across research
partners row) only looked centred because its parent is a flex container
with `justify-content: center`, not because of text-align. Measured before
fixing: the logo's centre sat at 538.6px in a 1440px viewport (should be
720px), off by exactly half its own width, consistent with a plain
left-alignment inside a wider box. Fix: `margin: 1.25rem auto 0` (margin
auto is the correct centring technique for a block box) instead of relying
on inherited text-align.

**Verified:** `npm run typecheck`, `npm run lint`, `npm test` (377/377 —
rewrote the D-077/078 describe block once more to assert the new pinned
crossfade's shape — `data-sc-act="pin"`, two `data-sc-cue`s, `data-sc-rise="0"`
on both, no seam light in source or CSS — rather than the plain-flow
assertions it replaced), and `npm run build` all clean. Playwright against
the dev server at 1440x900: sampled each panel's computed opacity at nine
points across the pin's actual sticky-scroll travel range (not its total
height, which includes the sticky viewport itself and does not map linearly
to scroll progress) and got a smooth dissolve — (1, 0) → (0.944, 0.055) →
(0.755, 0.243) → (0.499, 0.499) → (0.243, 0.755) → (0.055, 0.944) → (0, 1) —
confirming a real crossfade rather than a hard cut; confirmed no vertical
position change at any sampled point; confirmed no seam light renders;
re-measured the funding logo's centre at exactly the viewport centre after
the fix.

## D-080 · 2026-09-23 · Partner logos bigger and undimmed, matching a DevTools edit

The user had already dialed this in live, in the browser's DevTools, and
asked to have it saved into the source rather than lost on the next reload —
a case this codebase has no tooling for (no way to pull the current state of
someone else's open tab), so the fix came from a screenshot of the edited
result instead of an exact diff. `.partners__logo`: height
`clamp(2rem, 4vw, 2.75rem)` → `clamp(3rem, 6vw, 4.5rem)`, `max-width: 11rem`
→ `16rem`, `opacity: 0.78` (with a hover-to-1) → removed, full strength
always. `.partners__funding-logo` scaled to match (height
`clamp(2.25rem, 4.5vw, 3rem)` → `clamp(3.5rem, 7.5vw, 5.5rem)`, `max-width:
14rem` → `20rem`). `.partners__list`'s `gap` widened
(`clamp(1.75rem, 4vw, 3.25rem)` → `clamp(2.5rem, 6vw, 5rem)`) so five bigger
marks still read as one row rather than crowding together.

**Same-day follow-up:** more breathing room requested between the two rows
and below the funding logo. `.partners__funding`'s `margin-top`
(`clamp(2rem, 4vw, 3rem)` → `clamp(3.5rem, 7vw, 5.5rem)`) separates the
partner-logos row from "Con la financiación de"/Tiny Blue Dot Foundation;
`.partners`'s own bottom padding, previously `0` (the section had no space
of its own below the funding logo, relying on the footer's top border to
read as a break), is now `clamp(3rem, 6vw, 4.5rem)`, matching its top.

**Verified:** `npm run typecheck`, `npm run lint`, `npm test` (377/377,
unaffected — this round touched no markup, no content, nothing the test
suite asserts on), and `npm run build` all clean. Playwright screenshot of
the partners band alone, cropped to its own bounding box, compared by eye
against the user's screenshot of their DevTools edit: same undimmed
brightness, same enlarged, evenly spaced logos.

## D-081 · 2026-09-24 · Layout polish after the copy lengthened, no text touched

The founder rewrote several strings directly (hero eyebrow, section 6
branches, step 01 of "Cómo incorporarse") as part of the working-copy pass
that produced the current draft, and asked for three layout fixes to catch up
with the new lengths — explicitly not touching the words themselves.

**Hero eyebrow.** `HERO.eyebrow` grew from a three-word tag ("Estudio de
investigación · Realidad virtual compartida") into a full sentence
describing the RCT design. `.cl-eyebrow`'s all-caps, `0.12em`-tracked
treatment suits a short label; stretched across a full sentence it read as
two lines of shouting. Added a `.hero__eyebrow` modifier (composed with the
shared `.cl-eyebrow` for the accent colour) that drops the caps and tracking
and sets its own size/line-height/max-width, so this one instance reads as a
quiet sentence instead. `.cl-eyebrow` itself, and the other three places that
use it (S0 to S6 stage codes, the section 6 antetítulo), are untouched.

**Step 01, "Cómo incorporarse."** Its body grew from one sentence to four
(now covers the consent signature and the team's review before assignment).
The pinned desktop stage renders all three steps' bodies in one shared grid
cell (`.steps__desc`, so the crossfade never reflows the layout underneath
it), sized to the tallest — at the old `34ch` and the old `5fr/7fr` column
split, step 01 alone wrapped to 7 lines and pushed the whole pinned section
close to its fixed `100svh` height, which does not scroll internally.
`.stage--join`'s column split went to `6fr/7fr` and `.steps__body`'s
`max-width` to `44ch`, which uses the column's real available width instead
of an arbitrary narrower one; step 01 now wraps to 5 lines. Widened
`.join-list__copy` to match (`32ch/36ch` → `38ch/42ch`) for the same reason
in the stacked/mobile card variant, where the card just grows rather than
overflowing, but the same narrower-than-necessary wrap made it taller than
its neighbours for no reason.

**Section 6 branches.** `SPLIT.branches[1]`'s (Grupo de comparación) second
line grew to describe the end-of-study PDF and Clear Light Solo offer, at
roughly twice the length of the programme group's equivalent line. Both
columns are a subgrid (`.azar__branch`, 3 shared rows) so the name and first
line already started level; the long second line still made the comparison
column visibly heavier (4 wrapped lines against 2). No CSS can equalise
different real content, but `.azar__stage` was narrower than it needed to be
(`52rem`, chosen when both branches were one short line each): widened to
`64rem`, which lets the long line wrap to 3 instead of 4, and, as a side
effect, lets both first lines fit on one line each, so both branches now
start with a single-line row before the two second lines diverge.

**Verified:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run
build` all clean (pre-existing es/en/gl drift from the founder's own text
edits is separate, see below, and none of it is new). Playwright screenshots
at 1440×900 (desktop pinned join stage at each step's scroll position, the
`prefers-reduced-motion: reduce` end state for section 6) and 390×844
(mobile hero) before and after, compared by eye.

**Left alone, flagged instead of fixed:** running `npm test` on the working
tree already showed `criteriaItems` no longer matching its test's literal
string, and the en/gl translations no longer matching Spanish's shape in
`ELIGIBILITY` (both from the founder's own direct edits to `clear-light.ts`
before this session, not from this change). Fixing either means writing new
English/Galician copy or deciding new test literals, which is a content
decision, not a layout one, so it stays open rather than done implicitly
inside a "no cambies el texto" pass.

## D-082 · 2026-09-24 · DPO contact resolved from the CEImG-approved consent form; every other legal-page marker stays gated

The founder shared `docs/Consentimiento castellano limpio (1).docx` — the
participant consent form approved by the Galician medicines research ethics
committee (CEImG) — as the source for the legal pages' still-open facts.

Read against what each marker in `legal.ts` actually asks for
(`missing()`'s `needs` text), only one of the seven legal-page keys is fully
answered by this document:

- `DPO` asks for "Datos de contacto del Delegado de Protección de Datos." The
  consent form's "Información relativa a sus datos" section gives this
  verbatim, for two DPOs: USC (`dpd@usc.gal`, `881 81 10 00`) and SERGAS/CHUS
  (`DPD@sergas.es`). Resolved: `DPO` in `legal.ts` is now that string, not a
  `Missing`. `legalMissing()` drops it from the gate on its own (it already
  treats any non-string row value as unresolved), so no page-rendering code
  changed. `LEGAL_MISSING.DPO` is still exported by the same name, so
  `legal.en.ts`/`legal.gl.ts` show the same (untranslated — it is contact
  details, not prose) text without any change on their side.
- `RESPONSABLE_TRATAMIENTO` asks for "entidad, NIF, domicilio y contacto."
  The document names the entity ("la institución en la que se desarrolla
  esta investigación," i.e. USC) and a contact route (the DPO above), but no
  NIF or registered address. Left gated.
- `TITULAR_WEB` (the LSSI-CE notice for the *website*, a distinct legal
  concept from the study's data controller) is not addressed by a participant
  consent form at all. Left gated.
- `BASE_JURIDICA`, `PLAZO_CONSERVACION`, `ENCARGADOS_TRATAMIENTO` each need a
  specific legal categorisation, retention figure, or processor/hosting list
  the form does not state in those terms (it says data are pseudonymised and
  eventually deleted or anonymised "según lo que escoja," not a duration).
  Left gated.
- `REVISION_LEGAL` is a lawyer's sign-off on *this website's* wording
  specifically; a study consent form is not that review, however
  ethics-committee-approved. Left gated.

None of this is treated as "the legal pages are now compliant" (CLAUDE.md
rule 10): a DPO's contact is a fact GDPR art. 37(7) requires an organisation
to publish, not a determination this code is making on the study's behalf,
so resolving just that one marker does not touch `REVISION_LEGAL` or claim
anything about the rest of the page.

**Also surfaced, not acted on:** the consent form's inclusion description
still reads "diagnóstico de enfermedad amenazante para la vida" — the exact
"amenaza la vida" phrasing Catherine and Joana were discussing softening to
"enfermedad grave" earlier this week (see the landing-copy proposals sent
2026-09-23). Whatever the team decides for the recruitment copy, the
CEImG-approved consent form is presumably the version of record for the
actual eligibility wording, and this discrepancy has not been reconciled
here — surfaced for the study team, not resolved in code (CLAUDE.md rule 3:
eligibility criteria are never this codebase's call). The form also has
concrete numbers not yet used anywhere in the landing copy (6 sessions of
~60 minutes, a pre/post home visit with ECG, questionnaires at baseline/3
weeks/3 months, 46 participants per arm) that would resolve `DEDICACION` and
most of `RIESGOS`/`EQUIPAMIENTO` on the landing page's own FAQ (a separate,
larger content change from the legal pages, not made in this pass).

**Verified:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run
build`.

## D-083 · 2026-09-24 · "El porqué" fades in place instead of rising into view

Request: a smooth fade on the second section's text, so it appears already in
position rather than visibly coming from below.

D-079 made the pinned stage opacity-only (`data-sc-rise="0"`), but "El
porqué"'s cue started fully opaque at p = 0. The engine's pinned progress is
0 for the whole entry slide (the stage still scrolling up into place), so the
text was visible and travelling with the page until it pinned. That travel was
the "coming from below".

- Pinned: the cue now ramps in over the first 10% of the pin (`FADE_IN` in
  `why-what.tsx`). Opacity is 0 while the stage arrives and the text is
  revealed once it has landed. Because a jump to `#porque` (the hero button,
  the nav) lands at p = 0, `.porque-que` gets `scroll-margin-top: -12vh`
  inside the pinned media query, so the jump arrives just past the fade
  rather than on a blank stage. Not applied to the stacked variant, where it
  would clip the heading under the nav.
- Stacked (mobile, reduced motion, no-JS): the block used the engine's flow
  reveal, which fades and lifts 14px. `.porque__inner[data-sc-in]` now
  cancels the lift; opacity only.
- "El qué" is unchanged (it already fades in over the crossfade overlap).

**Verified:** `npm run typecheck`, `npm run lint` and `npm run build` pass.
`npm test` passes except 6 assertions in `landing-content.test.ts` about
eligibility/benefit copy wording, left failing by the same-day copy edits
(D-081/D-082 notes on "enfermedad grave" vs the consent form's "amenaza la
vida"); none touch this change. Not checked in a browser.

## D-084 · 2026-09-25 · Partners band: more room under the headings, one shared rhythm

Team feedback on D-080's enlarged logos: the band felt tight under its two
headings and uneven. CSS only, `landing.css` `.partners`: both headings now
sit the same distance above their logos (`--partners-head-gap`, previously
two different values), the gap between the two groups grows, and the padding
above and below the band grows. No copy, markup or logo change. Checked in a
browser at 1440px and 390px.

## D-085 · 2026-09-25 · The primary CTA goes to a dedicated `/participar` page that frames the Qualtrics questionnaire

Founder request: bring the Qualtrics link into the landing's look, choosing
between a modal and a page. A page: a long multi-page survey in a modal means
scroll-in-scroll and a covered keyboard on phones, and no Back button or
shareable URL.

- `/participar` (previously a staff-styled hand-off page) is rebuilt in the
  landing theme: heading (the one primary-CTA label), what happens first,
  then the questionnaire in a frame. The invitation section's button links to
  it; the nav and hero links still scroll to the invitation section, so the
  two-group explanation still comes before any CTA.
- **Still collects nothing (D-031).** No form, input or server action on the
  page; `tests/intake.test.ts` and `landing-content.test.ts` pin it. The
  frame renders only when the open study has `screening_url`; that URL stays
  configuration (staff Configuración), not code.
- **Consent for the embed.** Same rule as the YouTube film (D-052): the iframe
  mounts only after a click and with third-party consent, asked in place
  otherwise; sandboxed (`allow-scripts allow-same-origin allow-forms
  allow-popups ...`); a "new tab" link is always shown because embedding
  depends on the Qualtrics account's settings and small screens.
- **Wording changes this forced, for legal review:** the cookie banner body,
  a Qualtrics row in the cookie table, and the "third-party services" sentence
  in the privacy text (all three languages) now say Qualtrics may be shown
  inside the page. These are draft legal texts (still `REVISION_LEGAL`); the
  DPO/lawyer should confirm them. Nothing claims compliance.
- Removed the now-unused `public.apply.*` strings from `messages/*.json`;
  the page's copy is study-public copy in `src/content/landing` (rule 7).
  The language switch may return to `/participar`.

The real questionnaire link was set on the CLP study's `screening_url` on
2026-09-25 by a one-off script, at the founder's request, with an audit row
(`study.settings_changed`, SYSTEM actor). `recruitment_open` was left as it
was (false): the public page keeps offering the DEMO study's placeholder link
until someone opens CLP recruitment and closes DEMO's.

Checked in a browser: the frame appears only after click and consent, and the
real questionnaire loads inside the sandbox (this account allows embedding).
Qualtrics renders it on its default white theme; matching it to the site is
done in Qualtrics' Look & Feel, not here. The questionnaire's own text still
calls the project "Numadélicas", which the landing dropped (D-077); worth
aligning in Qualtrics.

## D-086 · 2026-09-25 · `/participar` takes name, email and phone before the questionnaire (reverses D-031's order)

Founder decision. With the questionnaire embedded (D-085), a submission
reached Qualtrics and nothing reached the Hub: an iframe from another origin
cannot be read, and Qualtrics' response API was ruled out on cost. The founder
set the boundary: the Hub takes **name, email and phone, and the participant
code**, nothing else. Offered two ways: Qualtrics custom JavaScript posting
the fields to the page after its consent (keeps D-031's order), or a Hub step
before the questionnaire. The founder chose the Hub step, knowing it collects
contact data before the questionnaire's consent.

- **Step 1** (`apply-flow.tsx`, `participar/actions.ts`,
  `submitInterest` in `services/recruitment.ts`): three fields plus a
  required privacy acknowledgement. One transaction creates the participant,
  their `participant_contacts` row and a `SUBMITTED` application with source
  `PUBLIC_FORM` (revived; see `domain/recruitment.ts`), audited as the
  participant, by code only, plus the `APPLICATION_SUBMITTED` study event.
  The study is the open one, read on the server. `domain/interest.ts` is the
  boundary; tests pin that the action reads only those fields.
- **Step 2**: the D-085 frame. (The first version passed `?codigo=<code>`; D-087
  removed it, since Qualtrics responses carry no code.)
- **Duplicates** (D-013): a known email in the study gets a new application
  on the same participant; a repeat within two minutes returns the same code.
  Unlike IMPORT, an existing person's contact details are **not** overwritten,
  because this route is unauthenticated and anyone knowing an email could
  otherwise rewrite that person's phone.
- **Abuse**: a honeypot field only. There is no rate limiting anywhere in the
  app; a public write endpoint may need one before wide recruitment (open
  question below).
- **Locale**: participants know `es`/`en`; a Galician visitor is recorded
  as `es`.
- Copy changed to match (all three languages): the page's steps no longer
  say "no data before consent", and the privacy policy now lists the
  application (name, email, phone, application code) as its own item. Both
  are draft legal text for the DPO/lawyer (`REVISION_LEGAL`).

**For the study team, not decided here:** whether collecting contact
details before the questionnaire's consent fits the ethics-approved
recruitment procedure (CEImG). The consent form describes consent before
data collection. The code does what the founder asked; the ethics question
is theirs.

Verified end to end in a browser against the DEMO study with synthetic data:
the application, contact row and two audit rows were created, and the frame
opened `...SV_40IE1sQCH58DWm2?codigo=P-000014`.

## D-087 · 2026-09-25 · Public participant codes are built from initials; Qualtrics is matched by name

Founder request after a real test submission: the code should be the initials
of name and surname plus month and year of the submission (`P-JM1026`), and
since Qualtrics responses have no code, the two records are cross-referenced by
the name (the questionnaire asks for name, email and phone as well).

- **Code**: `formatInterestCode` in `domain/recruitment.ts`. Initials of the
  first name and the first surname, accents folded (Á to A), `X` when a name has
  no Latin letter; month and year read in the **study's** timezone, not the
  server's. A repeat in the same month gets `-2`, `-3`, ... (`P-JM1026-2`),
  chosen under a transaction-scoped advisory lock on the base code so two
  simultaneous submissions cannot collide on the unique index.
- **Name asked as two fields** (first name, surname) instead of one, because
  "Nombre y apellidos" in one box cannot say where the given names end
  (Spanish names have one or two given names and two surnames). Stored joined
  as `full_name`, the way the questionnaire's own "Nombre y apellidos" is typed.
- **Migration 0022** replaces `participants_code_format` so it accepts both the
  sequence shape (`P-000042`, still used by staff entry, IMPORT and the
  Qualtrics-reference route, and by every earlier participant) and the initials
  shape. Applied to the hosted database on 2026-09-25 at the founder's
  confirmation; no row was touched.
- **No code sent to Qualtrics.** `?codigo=` and its helper are gone. The page
  tells the person to type their name, email and phone the same way in the
  questionnaire. Matching by name is only as good as that: "Juan M." versus
  "Juan Martínez", or two people with one name, will not match by name alone,
  so staff should also use email and phone.

**What this trades away, decided by the founder.** The sequence code was
pseudonymous, which the rest of the design leans on: D-038 and D-040 show codes
instead of names "even for an entitled viewer", audit rows identify people by
code precisely so they hold no PII, and the erasure plan in
`docs/research-data-boundaries.md` keeps history "keyed by participant code"
after contact data is pseudonymized. An initials code breaks each of these in a
small way: initials plus a month are visible on screens and in audit rows that
were meant to be anonymous, and remain in history after an erasure. In a study
of about 46 people per arm, initials plus month narrows an identity a lot.
Nothing was changed to compensate. Only the public route uses the new shape,
so reverting is one function (`submitInterest`) and, once no initials code
exists, the old constraint.

The privacy text (all three languages, still draft legal text) now says the
code is made of initials and month/year and that the team matches by name,
email and phone.

Verified end to end in a browser with synthetic data: `P-JM0926`, a second
"JM" as `P-JM0926-2`, and `P-AN0926` for "Álvaro Núñez".

**Follow-up, same day: the public page no longer shows the code.** A test with
an email that already belonged to an older participant (P-000013, from
2026-09-20) attached the new application to that person and displayed *their*
code. That is D-013 working as designed (a known email joins the existing
participant, and contact details are not overwritten), but it exposed that
returning the code from an unauthenticated form leaks it: typing a stranger's
email would reveal their initials and month. The thank-you message now carries
no reference, and `submitInterestAction` cannot return one (a test pins it).
The code is still created and stored; matching with Qualtrics is by name, so the
visitor never needed it. A new and an already-registered email now get the
identical message.

## D-088 · 2026-09-25 · Public questions land in a Hub inbox, answered in the Hub and by email

Founder request: the landing's contact form ("questions before they apply")
should not go nowhere. Staff should answer in the Hub and be emailed when one
arrives, for now Cathy, Joana and Jose.

**This reverses D-039/D-043** ("no inbound path, no reply column, never a
mailer") and resolves the `CONTACTO_FORMULARIO` publication marker. The
founder chose it knowingly when offered three models: inbox and reply in the
Hub (chosen), inbox with replies from personal email, or notification only.

- **Where it goes.** `contacto/actions.ts` (public server action: name, email,
  message and a honeypot, nothing else; the study is the open one, read on the
  server) creates an `inquiries` row (migration 0023). Staff read and answer at
  `/equipo/consultas` (permission `inquiries.manage`).
- **Who is notified.** Everyone who holds `inquiries.manage` in the study
  with an active account, looked up when an inquiry arrives, not a hardcoded
  list. Today that is ADMIN (Jose), STUDY_MANAGER (Cathy) and RESEARCHER
  (Joana). Changing who is notified is changing who holds the permission.
  RESEARCHER otherwise never sees contact data; this is a deliberate,
  documented exception, limited to an open inquiry's name and email.
- **The text does not stay.** `name`, `email` and `message` exist only while
  the inquiry is NEW. Answering or closing it sets them to NULL in the same
  transaction as the status change, and check constraints make "handled but
  still holding text" impossible. The reply text is never stored. So a health
  detail typed into a public box (the notice asks people not to) is not kept. A
  handled row shows only status, who and when.
- **The notification email does not contain the question**, only that one
  arrived, and a link when `APP_URL` is set. A mailbox is a worse place for a
  possible health detail than the Hub.
- **Send first, then erase.** `answerInquiry` emails the reply, and only if that
  succeeds marks it answered and erases the text. With no mail configured or a
  provider error the inquiry stays pending with its text and the screen says so,
  so an answer is never recorded as sent when it was not. The reply carries the
  answering person's address as Reply-To, so the person's next message goes
  straight to them, outside the Hub. The person's own question is quoted in the
  reply, since the Hub keeps no copy.
- **Email provider.** Resend (`src/services/mailer.ts`, one function, no queue,
  no retries, no delivery tracking), configured by `RESEND_API_KEY`, `MAIL_FROM`
  (an address on a domain verified at Resend) and optional `APP_URL`. Blank means
  unset. D-043 still holds for automation: nothing scheduled or rule-driven
  sends anything; `mailer.ts` is only called by this feature.
- **Abuse.** The app has no rate limiting; this endpoint also causes emails, so:
  a honeypot, a hard cap of 30 inquiries per hour per study (refused as
  "unavailable"), and staff are emailed for only the first 5 in an hour.
- **Audit.** `inquiry.received` (SYSTEM), `inquiry.answered`, `inquiry.closed`
  (STAFF), carrying the inquiry id and status only, never its text.
- **Public copy** (three languages, draft legal text): the contact dialog now
  says the message is received; the privacy text says the team replies by email
  and deletes name, email and message once it replies.

**Not done, deliberately.** Nothing emails the person on receipt (only the
answer does), unanswered inquiries are never auto-deleted (a spam or ignored
one keeps its text until someone closes it), there is no unread badge on the nav
or overview, and the inbox does not thread replies (a follow-up goes by email to
whoever answered).

**Setup needed before the emails work.** Create a Resend account, verify a
sending domain, and set `RESEND_API_KEY` and `MAIL_FROM` (and `APP_URL`) in the
environment. Until then the inbox works but staff are not emailed and replies
are refused.

Verified: typecheck, lint, tests and build; in a browser, the public form's
validation and confirmation; and against the database, the constraint that
forbids an answered inquiry keeping text, a reply refused with no provider
leaving the inquiry pending with its text, close erasing it, a second close
refused, and the audit rows. **Not verified:** the staff page in a browser (the
demo accounts have no roles and a real team login was not used) and an actual
email send (no provider configured).

**Follow-ups to D-088, same day.**

- **Confirmation copy.** After sending, the contact dialog now retitles itself
  "Mensaje enviado", drops the intro line, says the team will read and reply by
  email, and says the message is kept only until it is answered (true by
  design) and to check spam. Focus moves to the close button, since the form that
  had it is gone.
- **The inbox is laid out like a chat app** (`consultas/inbox.tsx`): conversations
  on the left (avatar with initials, name, time, one-line preview, a dot while
  pending, tabs Pendientes/Respondidas/Cerradas, newest first) and the open one
  on the right (the question as an incoming bubble, a message bar at the foot,
  "Cerrar sin responder" in the header). One pane at a time on a phone. The
  selection is `?consulta=<id>` in the URL, validated as a UUID and looked up in
  this study only, so every row is a plain link.
- **It is a chat in appearance only.** Because the text is erased once an
  inquiry is answered or closed and the reply is never stored, a handled
  conversation shows a single line ("Respondida por X el ..., el texto se ha
  borrado") instead of a history. Keeping conversations would reverse D-088's
  privacy design and is an open question below.
- **Sending needs Ctrl or Cmd + Enter, not Enter**: an email cannot be unsent.
  Closing without replying asks for confirmation first, since it erases the text.
- Verified by rendering the component with synthetic data into the dev server's
  real stylesheet at desktop and phone widths (list, open chat, empty state,
  handled state), and the changed queries against the database. Not verified: the
  page inside the real authenticated shell, the interactive send, or dark mode.

## D-089 · 2026-09-28 · A programme configuration screen, cohort editing, and archive vs. delete

Founder report, in the real study rather than DEMO: creating a new cohort
showed no sessions to schedule. **Root cause, not a cohort bug.** Every cohort
already shares one study-wide set of `session_templates` and `program_stages`
(D-026, D-067) — the timeline the founder described as "todas las cohortes se
mueven através de las mismas sesiones" is already how the architecture works.
What the real study lacked was any *row* in either table: only
`scripts/seed.ts` ever wrote them, and only for DEMO. There was, until this
change, no admin screen that could — the same gap already named as an open
question for `eligibility_reasons` ("no admin UI, only seed or a direct
database change"). This closes it for the programme specifically.

**A configuration screen, not another seed.** `/equipo/configuracion` gains a
"Programa" section: create and edit programme stages and session templates
(name, modality, order, day offset, which stage a session belongs to), and
retire one by flag rather than delete — `setSessionTemplateActive` /
`setProgramStageActive` never remove the row, because past sessions and
content already point at it by id (D-026, D-029) and deleting it would orphan
them. Gated on `study.settings.manage`, ADMIN only, the same reasoning
D-044 gives automation rules: a facilitator who schedules one session for
their own cohort should not be able to redefine what every cohort's sessions
are. No new permission key — this is the existing key's boundary drawn
around a second kind of configuration.

**Cohort editing.** `updateCohort` lets staff correct a cohort's own code,
name, dates, arm and size bounds after creation — fields that had a create
form but no edit path. It deliberately never touches `status` or
`currentStageId`: those carry rules (the forward-only lifecycle, the size
check at ACTIVE, the arm check) that a generic field edit must not bypass, so
they stay behind `advanceCohortStatus` and `setCohortStage`. Audited with only
the fields that actually changed, the same pattern `updateStudySettings`
(D-044) already established.

**Archive, and separately, delete — two different questions with two
different answers.** The founder asked for a delete button for demo and draft
cohorts, and separately offered archiving as a fallback. Both were built,
because they answer different questions:

- **Archive (`archivedAt`, nullable)** hides a cohort from the ordinary
  workspace list without touching anything it carries — reversible, and
  deliberately not a new terminal `CohortStatus` value: archiving says
  nothing about where a cohort was in its programme, the same reasoning
  `active` already gives `session_templates` and `program_stages`. This is
  the safe default and needs no justification to use.
- **Delete (`deleteCohort`)** permanently removes the cohort and everything
  scoped to it — sessions, attendance, pinned content, staff, notes, tasks,
  logged communications, automation bookkeeping, and the participants' own
  assignment rows to it.

**Why delete exists at all, stated plainly.** Every other removal in this
codebase is historical — `removedAt`, `revokedAt`, SUPERSEDED — precisely so
"who was in what cohort when" stays reconstructable (D-023, D-025, D-035,
D-038). A real hard delete of participant assignment history is exactly the
thing this application otherwise refuses everywhere else, and it was not
added lightly: the founder was asked directly whether a narrower design
(delete blocked once a cohort had any participant, ever) would cover the
need, and confirmed the actual need is broader — deleting a demo or draft
cohort outright, participants and all, not correcting a cohort that actually
ran. Two things keep it from being a silent eraser:

- **A one-line reason is required**, not optional, and is written to the
  audit row — together with a snapshot of the cohort's own configuration and
  *counts* of what it carried (members, sessions, staff) — in the same
  transaction, before the destructive deletes run. Never a participant's code
  or name: this is the one place in the codebase that erases the rows
  themselves, so what stays behind must not become a second, unredacted place
  identities are readable from (D-037's redaction stance, extended to this
  case). "A cohort of N people was deleted, by whom, when and why" stays
  answerable after the rows are gone; who those N people were does not.
- **Nothing cascades from `cohorts` at the database level.** Every foreign
  key into a cohort is a plain reference, no `ON DELETE CASCADE` — so an
  ordinary removal elsewhere in the codebase can never accidentally take a
  cohort's history with it. `deleteCohort` deletes each dependent table
  explicitly, in its own transaction, which is the only path this destruction
  can happen through.

**What this is not.** Not a correction tool — a participant wrongly assigned
to a cohort is moved with `transferToCohort` or taken out with
`removeFromCohort`, both already historical. Not a substitute for archiving —
the button labels and the in-app warning both point at "Archivar" first for
anyone who only wants a cohort off the list.

Verified: typecheck, lint, the full test suite (433 tests, including a new
`tests/cohort-admin.test.ts` asserting the audit-before-delete ordering, the
required reason, that participants themselves are never deleted, and the
permission gates on every new action) and the production build. Not
verified: exercised against a real Postgres (this suite has no test database
wired up, matching `tests/settings.test.ts`'s own constraint, noted there
already) or in a browser.

**Same-day follow-up: the CLP study's programme was actually configured**,
closing the loop this decision otherwise leaves as a task for the founder.
The founder confirmed the real trial runs the identical seven-stage S0–S6
programme already modelled for DEMO (D-067, D-068) — same stage names, same
session sequence and day offsets, nothing invented. `scripts/seed-program.ts`
(one-time, idempotent, not synthetic seed data — these are the real trial's
stage and session names for the real CLP study, rule 9 does not apply) wrote
those seven stages and seven session templates against the live database.
Confirmed by querying it directly afterward: both tables now hold the S0–S6
rows for CLP, and the one cohort that already existed there (`C-DEMO`,
RECRUITING) now shares them, same as every cohort created from here on.
Adjusting the programme going forward belongs in Configuración → Programa
(the screen this decision built), not back in this script.

## D-090 · 2026-09-29 · The hero gets a direct application link, overriding D-085's "anchor in-page" rule

Founder request: refine the hero's two buttons. `primaryCta` ("Comprobar si
puedo participar") moves from anchoring at the final invitation (`#invitacion`)
to the eligibility/questions section (`#elegibilidad`) instead — a better
match for what the label actually says, since that section is where criteria,
benefits, risks and other FAQ-style answers live (D-051). `exploreCta` is
renamed "Aplicar al estudio" (EN: "Apply to the study", GL: "Aplicar ao
estudo") and now links straight to `/participar`, the real application
hand-off page, instead of scrolling to the explanation (`#porque`).

**This is a deliberate, confirmed override, not an oversight.** D-042 and
D-085 established — and `tests/landing-content.test.ts` locked down — that no
button in the hero or nav should reach the application before a visitor has
seen the study explained and the two groups described: "everything anchors
in-page; only the final invitation reaches outward." Before making this
change, the founder was shown the conflict directly and asked to confirm
which of two designs was wanted: a strong-looking hero button that still
anchors to the invitation (keeping the safeguard), or a real, direct shortcut
to `/participar` (removing it). **The founder chose the direct shortcut.**

**What did not change.** `NAV` (`#porque`, `#incorporarse`, `#elegibilidad`)
stays entirely in-page — this override is scoped to the hero's own two
buttons, not the top nav. The hero still never references `qualtricsUrl`
directly (D-042's absolute-guarantee pattern): `/participar` is the existing
hand-off page (D-031, D-085), and the actual outbound Qualtrics link still
lives only inside that page's own component. `primaryCta`'s label text is
unchanged, so the "one label for the recruitment intent" rule (D-085,
`tests/landing-content.test.ts`) still holds — only where it points changed.

The test that pinned the old routing (`hero.tsx` must contain
`href="#invitacion"`) is rewritten to assert the new one (`href="/participar"`
and `href="#elegibilidad"`) rather than deleted, so the rule that DOES still
hold — no direct `qualtricsUrl` reference, `NAV` in-page only — stays locked
down. Verified: typecheck, lint, the full test suite (433 tests) and the
production build.

## D-091 · 2026-09-29 · A site-wide page fade, one language dropdown, and D-090's copy actually split in two

Founder request, four parts.

**A fade on every page change, site-wide.** The natural Next 16 App Router way
to do this — React's `<ViewTransition>` component, wrapping the browser's View
Transitions API, which the framework's own docs say "works in the App Router
with no configuration" — turned out not to be available: it needs a React
canary build, and this app pins a stable `react@19.2.8` with no
`ViewTransition` export (checked directly against the installed package, not
assumed from the docs' general claim). Moving the whole app onto a canary
React for one fade effect is a much bigger, riskier change than a visual
transition warrants, so this uses the classic `usePathname` + CSS-opacity
approach instead (`src/components/page-fade.tsx`): on a real route change —
not an in-page anchor, not a search-param-only update like `?cohorte=<id>`,
since `usePathname()` ignores both — the wrapper briefly gets `.page-fade--out`
then loses it a frame later, so the CSS transition carries the fade in. A
`previous`-pathname ref stops it from also firing on first render, which
would otherwise flash every cold load invisible before showing it.

**Scoped to each app's own content slot, not the root layout.** Wrapping the
root layout's `{children}` would have caught the staff sidebar and header
inside the fade too, since they live in the same subtree — every click
between `/equipo` pages would have re-faded the whole shell, sidebar
included, which reads as the interface flickering rather than the page
changing. Instead: `TeamShell`'s `<main>` wraps only its content slot,
`/estudio`'s layout wraps only its content past the fixed back-link bar, and
a new `src/app/(public)/layout.tsx` wraps the whole public group (safe there,
because none of those pages share persistent chrome with each other — each
already renders its own header inline). The CSS lives in `globals.css`,
following `.reveal`'s exact existing convention: scoped to
`@media (scripting: enabled)` so JavaScript off never leaves content stuck
invisible, and explicitly forced back to opaque under `prefers-reduced-motion:
reduce` (on top of the sitewide rule that already collapses every transition
to near-zero duration).

**The three language buttons become one circular globe icon.** A native
`<details>/<summary>` disclosure (`language-switch.tsx`) — the same "no
JavaScript required, keyboard operable" reasoning as every other interactive
bit of landing-page chrome, and the identical pattern the staff app's own
icon-triggered popovers already use. Each option now shows the language's
full name ("Español", "English", "Galego") rather than a two-letter code,
since the dropdown has room a three-button row did not. No prop changed, so
every existing call site — the landing page, `/participar`, the legal pages —
needed no edits.

**D-090's copy, actually split in two, not just re-pointed.** D-090 moved
where the hero's two buttons LINK to but left `primaryCta`'s TEXT — "Comprobar
si puedo participar" — reused on the button now anchored at
`#elegibilidad`. That read wrong: a button captioned "check if I can take
part" landing on a FAQ section is a mismatch the moment someone actually
clicks it expecting an eligibility check and gets criteria-and-questions
instead. So it gets its own label, `ACTIONS.eligibilityCta` ("Requisitos y
preguntas frecuentes"), and `primaryCta` goes back to meaning only what it
always meant elsewhere: SiteBar's nav CTA and the invitation section's own
button, both still "Comprobar si puedo participar" pointed at the final
invitation, untouched.

The same reasoning extended to `/participar`'s own H1, which had reused
`ACTIONS.primaryCta` since D-085 first built the page. The founder's framing —
someone arriving here already thinks they fit the criteria and is ready to
apply, not someone still checking — is a different moment than the hero's
"check if I can take part," so it gets its own copy, `APPLY.title` ("Quiero
participar en el estudio"), and the page's `<title>` tag changes to match. All
three languages were updated together for every new or changed string
(`eligibilityCta`, `APPLY.title`, `APPLY.meta.title`) — `LandingCopy`'s type
(`Translatable<typeof LANDING_ES>`) would have refused to compile EN or GL
missing any of them, which is exactly the safety net that type exists for.

Verified: typecheck, lint, the full test suite (433 tests), the production
build, and — because this touches rendered layout and interactive chrome, not
only copy — a headless Playwright pass against the dev server: the hero's two
buttons show the right text and hrefs, the language dropdown opens and lists
all three names, clicking the eligibility button actually lands on
`#elegibilidad`, `/participar`'s H1 reads the new copy, `.page-fade` is
present, and no console errors.

**Same-day follow-up.** Two more refinements: `eligibilityCta` shortens to
"Requisitos para participar" (was "Requisitos y preguntas frecuentes" — the
section it anchors to answers both, but the button reads better naming the
one thing someone checking eligibility actually wants). And SiteBar's
persistent nav CTA — previously `primaryCta` ("Comprobar si puedo
participar") pointed at `#invitacion` — now shows `exploreCta` ("Aplicar al
estudio") pointed straight at `/participar`, the same label and destination
as the hero's own button. Reusing `exploreCta` rather than adding a third
near-duplicate string, and matching the hero exactly, is what keeps this from
recreating the "which button does what" confusion D-085's original one-label
rule existed to prevent — the nav bar no longer promises something different
from what the hero already does. `primaryCta` now appears only on the
invitation section's own button, still pointed at the final invitation,
unchanged. Verified: typecheck, lint, full suite, build, and a Playwright
check of the rendered nav bar and hero button text/hrefs.

## D-092 · 2026-09-29 · Content editor refinement — lote 1 (quick fixes) and a plan for lotes 2-5

Founder asked for a batch of content-editor improvements (richer text editing,
divider/columns blocks, image upload, block colors/alignment) plus two
reported bugs: a 404 on the published-page link, and a slug that "didn't
respect" what was typed at creation. Investigated directly against the
production database and the live site before writing any code (see the
approved plan, `mighty-pondering-possum.md`, for the full breakdown); the
findings and lote-1 fixes are recorded here, lotes 2-5 (slug editing, new
block types, a Tiptap rewrite of the rich-text fields, Supabase Storage image
upload) are the approved plan for this same session, not yet shipped.

**The 404 was not a code bug.** Queried the production Postgres directly:
the reported URL's `content_versions` row was `PUBLISHED`, valid, and correct.
Fetching the live URL returned **200** with `Cache-Control: no-store` and
`X-Vercel-Cache: MISS` — confirmed (via the build output too: both
`/estudio/[key]` and `/estudio/sesiones/[sessionCode]/[part]` compile as `ƒ`
Dynamic, not static/ISR) that these pages render fresh on every request
because `getLocale()`/`getTranslations` read `cookies()` internally, which
opts the route out of static rendering. No caching layer exists to have
served a stale 404. Most likely explanation: the link was visited in the
few-minute window between the first publish attempt (archived 8 minutes
later) and the version that's live now — a real but transient state, not a
reproducible defect. No code changed for this; if it recurs, the next report
needs the exact URL and timestamp to investigate with fresh data.

**The slug bug is real, but not where it looked.** For `SESSION_PREPARATION`/
`SESSION_INTEGRATION` content, `publicPathFor` (`src/domain/content.ts`)
builds the URL from the linked session template's `code`, never from the
`key` a staff member types when creating the content — that field is
silently decorative for this content type. The session `code` *is* editable,
but only from a completely different screen (`/equipo/configuracion`,
programme setup), which is presumably why it read as "the slug didn't stick."
Separately, discovered there is **no UI to edit `key` after creation at all**,
for any content type. Lote 2 of the plan (not yet shipped) adds a proper
rename UI for non-session content and clarifies the session case in place
rather than pretending `key` is the slug there.

**Accessibility bug, confirmed and fixed.** Used Playwright against the live
site (`getComputedStyle` before/after clicking each toggle) rather than
reading the code and assuming: the "increase text size" control
(`AccessibilityToolbar`, `src/components/accessibility-toolbar.tsx`) correctly
applies an em-based multiplier to a wrapper, but both public page templates
wrapped their body in `<div className="text-lg">` — Tailwind's `text-lg` is
`1.125rem`, an *absolute* unit that resets the cascade rather than compounding
with the toolbar's `em`-based scaling above it. Net effect: the toggle visibly
changed *something* (chrome outside that div) but never actually resized the
one thing that matters, the article body. Fixed by swapping to the
numerically-equivalent `text-[1.125em]` in both
`src/app/(public)/estudio/[key]/page.tsx` and
`.../sesiones/[sessionCode]/[part]/page.tsx` — same default visual size, now
relative. The "muted colours" and "spacing" toggles were separately verified
working correctly; only text-size was broken.

**Also in lote 1**: removed the static "Actualizado el {fecha}" line from
both public page templates (per founder request — it added no value on a page
meant to be read once, not tracked for freshness) and its now-orphaned
`public.study.updated` message key; bumped the CALLOUT block's title to
`text-lg` in both the public renderer and the staff editor (was plain
`font-semibold` at body size, hard to distinguish from the callout's own
text).

Verified: typecheck, lint, full test suite (433 passing), and a production
build — confirming via the build's own route table that the two public
content routes are dynamic, not static, which is what makes the 404 finding
above trustworthy rather than assumed.

## D-093 · 2026-09-29 · Content editor refinement — lote 3 (DIVIDER, COLUMNS, alignment, block colors)

Second batch of the plan started in D-092. Adds two new block types and two
new per-block properties to `blockSchema` (`src/domain/content.ts`), staying
inside the existing "closed, server-validated shape" architecture rather than
opening any free-form styling:

**A fixed color palette, not free color.** Every new color choice (DIVIDER's
line, TECHNICAL_STEP's numbered badge, BUTTON's background) picks from a
closed `TOKEN_COLORS` enum — `default`/`primary`/`chart-1`..`chart-5` — the
same design tokens `globals.css` already defines and CONTEMPLATION already
borrows one of (`border-chart-1`). Each token maps to a fixed Tailwind class,
never a `style="..."` attribute, so a color choice can't become a CSS
injection surface and every color stays on-brand and dark-mode-correct for
free. The render-class maps are duplicated between `block-editor.tsx` and
`components/content/blocks.tsx` rather than shared — matching the existing
`CALLOUT_STYLES` duplication between those two files, which keeps the public
renderer's dependencies independent of the staff-only editor's.

**COLUMNS nests one level only.** A column's content is `leafBlockSchema` — the
same 11 non-COLUMNS block types, not `blockSchema` itself — so a column
cannot contain another COLUMNS block. `domain/content.ts` builds both
`blockSchema` and `leafBlockSchema` from one shared `LEAF_BLOCK_VARIANTS`
array so the two schemas can't drift apart. The editor enforces the same rule
client-side via a new `allowColumns` prop on `BlockEditor` (false when
rendering a column's own nested editor, so "Columns" simply doesn't appear in
that instance's insert menu) — but the server-side schema is what actually
matters; a hand-crafted payload that skipped the UI would still be rejected
by `bodySchema.safeParse` in `saveVersionAction`.

**Column width is a free per-column number (10-100), not auto-balanced.** No
drag-to-resize, no normalization forcing the row to sum to 100 — a staff
member could technically set three columns to 80% each. Deliberate
simplification to ship something usable now rather than build a resize
interaction; revisit if authors find it confusing in practice.

**Alignment applies to standalone content, not full-width cards.** TEXT,
IMAGE, VIDEO, BOOKMARK and BUTTON got an `align` field; CALLOUT, CHECKLIST,
TECHNICAL_STEP, SUPPORT_BOX and CONTEMPLATION did not — those are already
full-width boxes where "align right" has no obvious meaning. For IMAGE/VIDEO/
BOOKMARK specifically, centering or right-aligning also caps the element to
`max-w-md`: they're `w-full` by default, so alignment would otherwise be
invisible (a full-width element centered in its own column looks identical
to a full-width element sitting on the left).

**A TypeScript closure-narrowing gotcha, worth remembering.** In
`block-editor.tsx`'s new COLUMNS case, `block` is narrowed to the COLUMNS
variant by the outer `switch (block.type)`, but that narrowing does not
survive into the nested `updateColumn`/`removeColumn` function declarations —
TypeScript widens `block` back to the full `ContentBlock` union inside any
nested function body, even though `block` is never reassigned. Fixed by
capturing an explicitly-typed `const columnsBlock: Extract<ContentBlock, {
type: "COLUMNS" }> = block` before defining those functions, and closing over
that instead. Same shape of issue would recur for any future block type
whose inline editor needs a nested closure.

**Types added throughout, not left implicit**: `scripts/seed.ts`'s synthetic
content literals needed `align`/`color` added explicitly (Zod's `.default()`
makes a field optional on *input* through `.safeParse()`, but the inferred
TypeScript output type still requires it — these literals are typed directly
against `ContentBlock`, not parsed).

Verified: typecheck, lint, full test suite (433 passing), production build.
Not yet verified with a live browser walkthrough of the new block types
(DIVIDER/COLUMNS insert-and-edit, alignment/color pickers) — deferred to a
single end-to-end Playwright pass after lote 5, rather than re-authenticating
against the staff login for every intermediate batch.

## D-094 · 2026-09-29 · Content editor refinement — lote 4 (Tiptap rich-text editor)

Third batch of the plan started in D-092/D-093, and the biggest architectural
change: replaces `AutoTextarea` (a plain textarea writing a tiny hand-rolled
Markdown subset, `domain/markdown.ts`) with a real Tiptap WYSIWYG editor for
the five block types that carry body text — TEXT, CALLOUT, CONTEMPLATION,
TECHNICAL_STEP, SUPPORT_BOX. The founder explicitly chose this over extending
the Markdown syntax (asked directly, given the size/risk difference) after
being told it was the bigger, riskier option.

**New dependency**: `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`,
`@tiptap/extension-link` at 3.31.3 (checked `npm view` at implementation
time rather than trusting a remembered version). Every StarterKit
sub-extension is configured explicitly (`StarterKit.configure({...})`)
rather than accepting its defaults, so the allowlist is reviewable in one
place and immune to what a future StarterKit major bundles: `blockquote`,
`codeBlock`, `horizontalRule` and `strike` are explicitly turned off
(CONTEMPLATION already owns "set apart, italic" semantics; a divider is its
own block type, lote 3, not a `---` inline shortcut; code blocks and
strikethrough were never requested). `@tiptap/extension-underline` and
`@tiptap/extension-link` turned out to already be bundled inside StarterKit
3.x (checked its `package.json` dependencies directly rather than assuming),
so only `@tiptap/extension-link` was installed separately, to import and
`.configure()` it explicitly with a `validate` callback reusing
`domain/markdown.ts`'s existing `isSafeHref` — one scheme-check function, not
two. `@tiptap/extension-text-style` was installed, then removed again: the
text-color feature is a genuinely standalone `Mark.create()`
(`rich-text-field.tsx`'s `TextColorMark`), not built on Tiptap's own `Color`
extension (which stores arbitrary hex/CSS via `TextStyle` — precisely the
free color picker the founder asked to avoid everywhere else in this app),
so the TextStyle base dependency was never actually needed.

**Storage shape: a validated JSON tree, not markdown-at-rest, but the same
security posture.** New `src/domain/rich-text.ts`: `richTextDocSchema` mirrors
Tiptap's own `.getJSON()` shape but restricted to a closed node/mark
allowlist (paragraph, heading levels 1-4, bulletList/orderedList/listItem,
hardBreak; bold/italic/underline/code/link/textColor marks) with explicit
size limits (per-node text cap, array-length caps at every level, and a
doc-wide total-character-count `.refine()`, the real backstop against a
pathological doc). `dangerouslySetInnerHTML` is still never used anywhere —
the public renderer's new `RichText`/`RichTextInline` (`components/content/
blocks.tsx`) is a direct structural mirror of the existing `Markdown`/
`InlineNodes` pair: a typed tree, switched into real React elements. The
trust boundary doesn't move: `editor.getJSON()` is client editor state, not
a trusted payload, so `saveVersionAction`'s existing `JSON.parse` →
`bodySchema.safeParse` (`contenido/actions.ts`) is exactly what still
catches a hand-crafted payload that skips the UI entirely — a `link` with
`href: "javascript:..."` or a `heading` with `level: 99` gets rejected the
same way an invalid block always has.

**List items are capped to exactly one paragraph, no nested lists.** Matches
what the legacy Markdown subset could already express (flat lists only), so
this isn't a feature regression — and it means the whole schema has a fixed,
shallow depth with no true self-recursion (doc → block → [list → item →
paragraph] → inline), so no `z.lazy()` was needed at all, simpler than
originally scoped.

**No one-shot database migration — a permanent dual-format union instead,
with a tested converter.** This was the highest-risk decision in the whole
plan, made *after* directly confirming the stakes: a production DB query
(during the D-092 investigation) found real, currently-published content
using the old `md: string` shape (`"Que Preparar Para Nuestra Visita"`, the
DEMO content). `parseBody` (`services/content.ts`) silently drops any block
that fails validation rather than throwing — and, until this same batch,
that drop was logged *nowhere*, so a bug in a one-shot rewrite script could
have quietly blanked out real trial content on a public page with zero
error surfaced anywhere. Given the conversion is genuinely mechanical (the
old subset is a strict subset of the new schema's expressiveness) but
"mechanically simple" is exactly the kind of claim that gets the untested
edge case wrong, `md`/`content` both stay optional and valid on all five
block types indefinitely — same shape of decision as D-039 keeping
`EMAIL_TEMPLATE`/`WHATSAPP_TEMPLATE` in the `ContentType` enum forever
because "Postgres cannot drop one safely and any content row already using
them must remain readable." The staff editor eagerly upconverts a legacy
block to the new shape the moment it's loaded (`toRichTextDoc` in
`domain/rich-text.ts`), so a person re-touching an old block migrates it
naturally with a human looking at the WYSIWYG result before saving — far
safer than an unattended script. New saves always write `content`, never
`md`. `markdownAstToRichTextDoc` (the mechanical converter — old AST's
nested mark-wrapper-nodes get flattened onto each text leaf's `marks` array,
since that's Tiptap's model) is unit-tested (`tests/rich-text.test.ts`)
specifically to assert the "lossless" claim rather than just state it,
including that its own output always re-validates against
`richTextDocSchema`. A real one-shot backfill remains available later, once
this organic migration has run its course — same converter, now
de-risked by however many real edits have already gone through it uneventfully.

**Bonus, bundled in because it directly explains the migration-risk
reasoning above**: `parseBody`'s `dropped` count is now logged
(`services/content.ts`'s new `logDroppedBlocks`, `pino`, `content
.blocks_dropped`) — previously computed and silently discarded at both
public read paths. Cheap, independently valuable, and means any future drop
— migration-caused or not — is visible for the first time.

**Fixed toolbar, not floating-on-select** — superseded same-day, see the
correction at the end of this entry. Originally: the old `AutoTextarea`'s
toolbar only appeared once text was selected — fine for a 4-button "wrap
selection" trick, but switching a line to a heading needs no selection
(Notion's own model: put the cursor in the line, click H2). `rich-text-
field.tsx`'s `Toolbar` was fixed above each editor instance instead, one per
rich-text-bearing block, same one-instance-per-block model `AutoTextarea`
already had. Link insertion uses a small inline URL input (matching the
existing `MediaBlock` toggle-open-a-form pattern elsewhere in this editor)
rather than a native `window.prompt()` — this part didn't change.

**Bundle isolation confirmed, not just assumed**: `block-editor.tsx` (and
the new `rich-text-field.tsx`) are under the already-`"use client"` staff
`/equipo/contenido` route; `components/content/blocks.tsx`'s public
`RichText` renderer never imports Tiptap, only the validated JSON type —
checked directly (`grep -rn "tiptap" src/components/content/blocks.tsx
src/app/(public)/`, zero hits) rather than trusted on architecture alone.

Verified: typecheck, lint, full test suite (446 passing, 13 new — schema
closedness, the migration converter's losslessness, and the DIVIDER/COLUMNS
nesting rule), production build.

**Same-day correction, from an actual screenshot of the shipped editor**:
the fixed toolbar looked cluttered in practice — a page with several
TECHNICAL_STEP/TEXT blocks in a row showed a toolbar docked above every
single one, all the time, all at once. The founder's ask was explicit: only
show it as a context menu on text selection. `Toolbar` now renders as
`@tiptap/react/menus`' `BubbleMenu` (already present via `@tiptap/react`'s
own `optionalDependencies`, so no new install needed) instead of a plain
`<div>` — its default `shouldShow` is exactly "editor focused and selection
non-empty," which is the behaviour asked for. Accepted tradeoff: switching a
paragraph to a heading now needs a text selection first (there is no longer
a way to just place the cursor and click H2) — the visual-noise problem was
the more pressing one in practice, and this can be revisited (e.g. a
lightweight per-block hover control for block-type switching, separate from
the inline formatting menu) if losing that convenience turns out to matter.

## D-095 · 2026-09-29 · Content editor refinement — lote 5 (Supabase Storage image upload)

Fourth and final batch of the plan started in D-092. Until now every IMAGE
block and cover banner stored only a pasted external URL — no upload path
existed anywhere in the app.

**New migration**: `supabase/migrations/0025_content_images_bucket.sql`
creates a public-read `content-images` Storage bucket. Staff write access is
scoped by role AND by study via a new `content_images_can_manage(uuid)`
SQL function, checked in three `storage.objects` policies (insert/update/
delete) against `(storage.foldername(name))[1]` — the object path convention
the upload action writes to is `content-images/{studyId}/{uuid}.{ext}`, so
that first path segment is the study id.

**Why a SECURITY DEFINER function instead of a direct RLS policy query**: a
storage policy checking `exists (select 1 from user_roles where ...)`
directly would fail outright, not just return no rows — `user_roles` has
`revoke all from anon, authenticated` (D-006's deny-all default), so the
`authenticated` Postgres role (what every anon-key-authenticated staff
session runs as) has no table-level privilege to even attempt that query,
policy or no policy. `content_images_can_manage` is `security definer`
(runs with the function owner's privileges, bypassing `user_roles`' RLS for
this one check) and only ever answers "does the caller — `auth.uid()`,
never attacker-suppliable — hold ADMIN or STUDY_MANAGER for this specific
study", so it can't be used to read anyone else's role grants. This is the
one deliberate, narrow exception to D-006's "no permission matrix
duplicated in SQL": the two role names are hardcoded in the migration
because SQL cannot import `src/domain/permissions.ts`'s `content.manage`
grant — if that grant ever changes, this function must be updated by hand,
nothing links them automatically. Confirmed by reading `permissions.ts`
directly that only ADMIN (via the `STUDY_MANAGER` role's own permission
list, not derived) and STUDY_MANAGER hold `content.manage` today —
SUPERVISOR and RESEARCHER do not, despite both existing as roles.

**Upload path stays anon-key, cookie-authenticated — no service-role key in
application code.** `env.ts`'s existing rule ("the service-role key must
only ever be read by scripts under /scripts, never by application code") is
the reason the bucket needs its own RLS policies at all rather than a
simpler service-role bypass; `uploadContentImageAction`
(`contenido/actions.ts`) reuses the existing `createSupabaseServerClient()`
(`src/auth/supabase/server.ts`, previously documented as "ONLY for staff
authentication" — comment updated to note this second legitimate use, since
Storage has no Drizzle equivalent and isn't really "data access" in the
sense that comment meant). The action validates MIME type (`image/png`,
`/jpeg`, `/webp`, `/gif`) and a 5 MB size cap server-side before ever calling
Storage — client-side validation is a UX nicety here, not a boundary
anything relies on; the bucket's RLS policies remain the actual gate.

**No schema change to `IMAGE`.** Both the upload path and the existing
"paste a URL" path end at the same `url` field a block already had — the
upload button (`image-upload-button.tsx`, shared by `MediaBlock`'s IMAGE
form and `CoverBanner`) just fills that field with the uploaded file's
public URL instead of a hand-typed one. `blockSchema` and the public
renderer are both untouched by this lote.

**Deploying this migration is a separate step from writing it** — unlike
lotes 1-4 (pure app code, safe to commit and ship together), this one
creates real infrastructure in the production Supabase project (a bucket, a
function, three policies). The migration file is written and reviewed here;
running `npm run db:migrate` against it is confirmed with the founder
separately before it happens, matching how this session has treated every
other action with real, harder-to-reverse footprint.

Verified (code side): typecheck, lint, full test suite (446 passing,
unchanged — no new schema/domain logic to test here, this lote is
infrastructure + a thin upload action + UI), production build.

## D-096 · 2026-09-29 · Content editor: rich text on titles and checklist items, WYSIWYG editor styling, selection-only toolbar

Follow-up requests after the founder's first real look at the shipped
editor (D-092 through D-095), all same-day.

**The Tiptap editor didn't look like the published page.** The founder's
ask was direct: "so you don't have to guess or publish to see how it
looks." `rich-text-field.tsx`'s new `PUBLISHED_LOOK_CLASS` targets the
actual `<h1>`–`<h4>`/`<p>`/`<ul>`/`<ol>`/`<code>`/`<a>` tags Tiptap renders
into the contentEditable root via Tailwind descendant-selector variants
(`[&_h1]:text-2xl` etc.), copied field-for-field from
`components/content/blocks.tsx`'s `RichTextBlock`/`RichTextInline` classes.
`[&>*+*]:mt-3` stands in for that component's `flex flex-col gap-3` — a
contentEditable root can't be a flex container the same way, so margin
does the equivalent spacing. The `textColor` mark needed no entry: it
already renders its own literal `text-chart-*` class via its own
`renderHTML`, identical on both sides by construction.

**Toolbar wrapped onto a second line** — the `max-w-[min(90vw,28rem)]` cap
from D-094 was narrower than the toolbar's actual content width (headings +
formatting + lists + 5 color swatches + remove-color ≈ 480px), so the last
button alone wrapped. Widened to `min(92vw,36rem)`, kept `w-max` +
`flex-wrap` so the deliberate wrap (the link-URL row, `basis-full`, when the
link button is clicked) still behaves as designed — only the *accidental*
wrap was the bug.

**The same rich-text menu now also applies to CALLOUT/TECHNICAL_STEP/
SUPPORT_BOX titles and CHECKLIST items** (asked as "active en todos los
textos de los componentes"; confirmed scope via a follow-up question — NOT
extended to BUTTON's label, BOOKMARK's title/description, IMAGE's alt text,
or any URL field, which stay plain strings on purpose: alt text especially
must remain plain for accessibility, and URLs have no sensible "rich"
form). Same dual-field, non-migrating pattern as lote 4's body text:
- CALLOUT/TECHNICAL_STEP/SUPPORT_BOX gain `titleContent: richTextDocSchema
  .optional()` alongside the existing `title` (now optional on
  TECHNICAL_STEP too — it was `min(1)`-required before; relaxed for
  backward compatibility, not as a new way to ship a title-less step from
  the UI, since the editor always seeds a fresh step with *some*
  `titleContent`).
- CHECKLIST's `items` changed from `z.array(LINE)` to `z.array(z.union([LINE,
  richTextDocSchema]))` — each item is independently either the legacy
  plain string or a rich-text doc, so formatting one item never force-
  upgrades its siblings, mirroring the per-block `md`/`content` coexistence
  applied per array entry instead.
- New `domain/rich-text.ts` helpers: `plainTextToRichTextDoc` (wraps a bare
  string as a one-paragraph doc — titles/items were never Markdown syntax,
  just literal text, so this is a shape change only, not parsing),
  `toTitleRichTextDoc`/`toItemRichTextDoc` (the editor's prefer-new-fall-
  back-to-legacy read path, same shape as `toRichTextDoc`), and
  `inlineOfRichTextDoc` (the *display* path for these inline-only contexts
  — reads only the first block's inline nodes, so a title that somehow
  ends up with a heading/list/multiple paragraphs in it — the toolbar
  doesn't forbid it — still shows something instead of silently dropping
  the field or awkwardly rendering multi-block content where a single line
  is expected).

**Why titles/items could reuse `RichTextField` unmodified**: the earlier
same-day switch to a selection-only `BubbleMenu` (the correction appended
to D-094) is what made this extension trivial — a menu that only appears on
selection looks the same whether the field holds one line (a title) or
several paragraphs (body text). A permanently-docked toolbar would have
looked visually heavier than a one-line title field itself, so doing the
toolbar fix first, before this request even arrived, avoided rework here.

Verified: typecheck, lint, full test suite (451 passing, 5 new — the
dual-field schema acceptance for titles/checklist items, and the three new
`rich-text.ts` helpers), production build.

## D-097 · 2026-09-29 · Accessibility toolbar: text size only, muted-colour and spacing removed

Founder request: keep only the text-size control on the public study pages'
`AccessibilityToolbar`; drop "atenuar colores" (muted/reduced-saturation)
and "aumentar espacio" (looser line-height/letter-spacing) entirely, not
just hide their buttons. Removed the `muted`/`spacing` fields from
`A11yPrefs` outright — `accessibility-toolbar.tsx`'s `isA11yPrefs` type
guard, `a11yContentClassName`, `DEFAULT_PREFS`, and the two `ToolButton`s
are all simplified accordingly, rather than leaving dead state a future
reader would have to figure out was intentionally unreachable. Their two
`public.a11y.*` message keys (`muteColor`, `spacing`) are removed from both
locales too.

A stored preference from before this change (`{"text":"lg","muted":true,
"spacing":true}` in a returning visitor's `localStorage`) still parses
today via a stricter `isA11yPrefs` that now only checks `text` — the extra
keys are simply ignored, not rejected, so no migration or version bump was
needed; the value just quietly stops mattering.

Verified: typecheck, lint, full test suite (451 passing, unchanged),
production build.

## D-098 · 2026-09-29 · Session template codes are now renameable; the programme editing UI is collapsed by default; S0 renamed

Two related requests. First, the founder reported the same
`/estudio/sesiones/preparacion/preparacion` URL from D-092 404ing again.
Re-checked live: it was returning 200 at the time (transient, as in
D-092) — but the founder's real point was that the URL itself is bad: S0's
session template `code` was literally the string `"preparacion"`, which
collides with the fixed `preparacion`/`integracion` part segment
`publicPathFor` (`domain/content.ts`) always appends, producing that
confusing doubled path. Asked for `s0/preparacion` and `s0/integracion`
instead.

**There was no way to rename a session template's `code` at all.**
`updateSessionTemplateAction`'s schema (`configuracion/actions.ts`)
explicitly does `templateSchema.omit({ code: true })` — the same
create-only-immutable gap `renameContentKey` (D-092/lote 2) fixed for
`contents.key`, just on the sessions side. Fixed the same way: a new
`renameSessionTemplateCode` (`services/sessions.ts`, transaction +
uniqueness check + `recordAuditEvent`, action `session_template
.code_renamed`), a server action, and a `RenameSessionTemplateCodeForm`
(`configuracion/program-forms.tsx`) next to each session template's edit
form. Same tradeoff as `renameContentKey`: no redirect from the old code —
that infrastructure still doesn't exist, so a link built from the old code
starts 404ing the moment it's renamed (confirmed directly: `/estudio/
sesiones/s0/preparacion` → 200, `/estudio/sesiones/preparacion/preparacion`
→ 404, immediately after the rename below). The stage-code and template-
code help text (`program.field.stageCodeHelp`/`templateCodeHelp`) both
previously said "cannot be changed later" — now false, corrected in both
locales, and their example changed from the literal `"preparacion"` that
caused this whole report to `"s0"`.

**Second, separately: "hide the ability to edit sessions and programme in
settings — that's already solid and won't change."** The entire Programme
card's body (stages list/create/edit, session templates list/create/edit,
including the new rename form) is now wrapped in a single collapsed
`<details>` (`configuracion/page.tsx`) behind a `program.showEditing`
summary line, rather than always rendered open. Deliberately *hidden*, not
removed — "esconde" was the founder's own word — so the capability (and the
just-added rename form) stays reachable the rare time it's needed without
sitting open by default on a page for a structure the founder considers
finished.

**S0 was actually renamed** (`preparacion` → `s0`) as part of this same
change, using the new `renameSessionTemplateCode` logic — but not by
clicking through the (now-freshly-built, not yet deployed at the time)
UI: replicated by hand in a throwaway script
(`scripts/_rename-s0-code.ts`, deleted immediately after running, not
committed) using the exact same transaction/uniqueness-check/audit-event
shape as the real service function, because every `src/services/*.ts`
module transitively imports `server-only` via `src/db/client.ts`, which
throws when required outside Next's own bundler — the same reason
`scripts/provision-staff.ts` already talks to Drizzle directly instead of
importing the service layer. The audit event now on record was raised
under the CLP study's ADMIN account, same as it would have been from the
UI. This mirrors D-092's own investigation methodology: verify against the
real database and the real live URL, not just the code.

Verified: typecheck, lint, full test suite (451 passing, unchanged —
no new domain logic here beyond the sessions-service mirror of an already-
tested pattern), production build, and the actual public URLs (curled
directly, see above).

## D-099 · 2026-09-29 · Accessibility text-size control moved into the header nav bar

Founder feedback from a phone screenshot: the floating vertical panel
(`+`/`T`/`−`, right edge, `AccessibilityToolbar`) sat cramped right next to
the reading column on a narrow screen, easy to mistake for part of the
article. Asked for it to live in the navigation bar instead, and for the
text to actually be legible.

Redesigned `AccessibilityToolbar` (`src/components/accessibility-toolbar.tsx`)
from a `fixed` vertical increment/decrement panel into a single compact
dropdown — same trigger pattern as the adjacent `ThemeToggle` (`Button
variant="ghost" size="icon-sm"` opening a `DropdownMenu` with the three
sizes as radio items: Normal/Grande/Muy grande) — placed directly inside
`(public)/estudio/layout.tsx`'s existing header bar, next to the theme
toggle. A direct 3-way picker also reaches "muy grande" in one tap instead
of several presses of "+", which is arguably a legibility win on its own
beyond just the placement.

Removing the floating panel let two other things fall out for free: the
`pr-14` right-padding both public page templates ([key]/page.tsx and the
sessions variant) reserved specifically so body content wouldn't run under
the panel is gone (replaced with plain symmetric `px-4`/`sm:px-6`), giving
the reading column its full width back on mobile; and `increaseText`/
`decreaseText`/`reset`'s `public.a11y.*` message keys are replaced with
`textStep.md/lg/xl` in both locales.

Verified visually, not just by the type/lint/test/build gates: ran the
local dev server, drove a real 390×844 mobile-viewport Playwright session
against the live S0 preparation page, confirmed no console errors, and
screenshotted the header control closed, open (all three options visible,
"Normal" checked), and after selecting "Muy grande" (checkmark moved, body
paragraph text visibly larger) — the same page a static build/lint pass
cannot actually observe rendering correctly.

## D-100 · 2026-09-29 · Public page footer: logo instead of the informational blurb

Founder request: drop the footer's explanatory text ("Esta página es
informativa y es igual para todas las personas..."), replaced — same turn,
before the first version even shipped — with the Clear Light logo instead
of leaving the footer empty. `(public)/estudio/layout.tsx`'s `<footer>` now
renders `/brand/logo.png` (the same mark `sidebar-shell.tsx` and the staff
login page already use, via `next/image`) centered, small, and dimmed
(`opacity-70`), with no link and no accompanying text — a quiet sign-off,
not a claim. `alt="Clear Light"`, the participant-facing study name, not
"Clear Light Hub" (the internal tool's own name, which has no business
appearing on a page participants read). `public.study.footerNote` is
removed from both locales; nothing else read it.

Verified: typecheck, lint, full test suite (451 passing, unchanged),
production build, and a real screenshot (scrolled to the footer, 900×900
viewport) confirming the mark actually renders where the text used to be.

## D-101 · 2026-10-02 · The trial section's two lights now land on the stages timeline's S0

The programme stages moved to follow the randomized-trial section, so the
reunion that carried section 6's two lights into the participant photograph
(D-051) no longer had a destination: `split-stage.tsx` only runs it when the
next section is the one it expects, and it had silently stopped. Founder
request: keep the two lights merging, then have the one light move down with
the reader, shrinking, until it lands on S0 at the start of the timeline,
after which the timeline runs as before.

- **Reunion, unchanged from D-051.** After the same reading pause, both
  lights leave their line ends at full size along the original curve
  (straight down, in towards each other, down onto the point together, level
  at every step). Only the meeting point is new: centred under the diagram, at
  42% of the viewport's height when they arrive. There the second light hands
  over and one remains. (A first version moved the meeting point with the
  viewport and shrank the light sooner; the founder preferred the original
  size and curve.)
- **Descent.** The one light glides from that point to where S0's light will
  sit once the stages pin, at full size for the first half, then shrinking to
  the timeline's small size and blending its blur between the two. Because the
  stage is sticky at the act's top, that landing point is fixed in the
  viewport, so the light can travel to it while the timeline rises to meet it.
  It lands exactly when the pin starts, and hands over to the timeline light
  (same component, same size, same point), which waits at opacity 0 via
  `.etapas[data-journey="waiting"]` until then.
- **Timing.** Reunion and descent split the scroll from leaving the lines to the
  pin's start 38/62; at 1440x900 that is roughly 0.3 and 0.5 of a viewport.
- **Where it runs.** Only where the pinned timeline is shown (wide viewport,
  motion allowed). On phones, reduced motion and "Pausar animación" the lights
  stay at the split's ends and the timeline light is untouched.
- Section 7's light keeps descending into the heart on its own flow progress;
  the unused `data-journey` / `--jt` hand-off rules for it are removed.

Verified at 1440x900 scrolling down and back through the whole journey: the
travelling lights keep the section's 144px size through the reunion (an
earlier draft reset the size token and drew them at the hero's 360px, which
also flattened the split's curves) and arrive at the timeline light's exact
centre and size (49px), hand-off happens at the pin start, and scrolling back reproduces the
same states; 390x844 and reduced motion show no journey.

## D-102 · 2026-10-02 · The light carries on through the joining steps into the eligibility photograph

Founder request, following D-101: after the programme stages, move the light
into the next section beside step 1 while it is active, down to step 3, and
after that section into the eligibility/FAQ photograph.

`light-relay.tsx` is one fixed-position `Signal` (the same component, so it
looks like the same light) placed in viewport pixels each frame:

- **Stages to steps.** When the stages pin ends, it takes over from the
  timeline light at S6 (which goes to opacity 0 through `.etapas[data-relay]`)
  and travels to the left of step 1's number, arriving as the joining pin
  starts. Both ends are read live (the S6 light rising with the stages, the
  step rising with its stage), so the hand-over is exact at both ends.
- **Down the steps.** While the joining section is pinned it moves beside step
  2, then step 3, during the overlaps where join.tsx's step windows change
  (progress 0.27-0.37 and 0.61-0.71), reading the engine's own `--sc-p` so it
  moves when the highlight does.
- **Into the photograph.** When that pin ends it grows from the timeline size
  to the photograph light's size and comes down onto it, arriving when the
  eligibility grid's top reaches 28% of the viewport (D-051's timing). The
  photograph's light waits unseen until then and its descent into the heart
  starts only after (`data-journey` / `--jt`, restored from D-051 and now
  written by this script).
- It runs only where both pinned sections are shown and the three sections sit
  in this order. On phones, short viewports, reduced motion and "Pausar
  animación" each section keeps its own light and the photograph falls back to
  its flow-progress descent.
- The light sits beside the step number at 0.55 of its diameter, clamped
  inside the viewport, so on the narrowest desktop widths it can touch the
  number.

`Signal` gained an optional `ref` prop for this. Verified at 1440x900 down and
back: S6 (1236,811) to beside "01" (91,445 against the number at 118,445),
then 02 and 03, then 49px growing to 144px onto the photograph light
(320,363); 390x844 and reduced motion run no relay.

## D-103 · 2026-10-05 · Phone landing: one travelling light, a flip card for the two groups, a softer hero and background

Founder request, phone only (the stacked layout, 860px and below). Three
things: the hero showed the image's edge and its press-to-reveal did not feel
like the desktop hover; the light had no journey on a phone (every section
kept a static light); and the background showed an obvious dark oval.

**Hero.** The frame spans the screen and feathers out by the same amount on
all four sides (two gradients, intersected), with the layers drawn at 0.9 of
the box so the outer two bodies clear the feather: the circle sits centred in
an even fade and the image's rectangle no longer shows. The photograph of the
people carries its own elliptical vignette, because the room around them is
not symmetrical. The light bodies are blurred (5px), and the two images
alternate in a 14s loop: the light bodies alone at full strength, then the
people fading up to full strength while the light bodies fade out
completely, a hold, and back; the travelling light at the circle's centre
stays throughout. Under reduced motion or "Pausar animación" it rests
on a mixed still (light 0.6, people 0.55). This is a deliberate change to
D-054 on phones only: there, every visitor now sees the people faintly,
including keyboard and screen-magnifier users; under reduced motion too, since
it is a still. Desktop is unchanged (pointer window only).

**Light.** `light-journey.tsx` is one fixed `Signal` that visits a list of
stops, each a point on the page read live from its element, with the scroll
positions at which it arrives and leaves. At rest it is fixed to the page;
between stops it travels a curve tied to scroll (the first stretch, from the
circle to "El porqué", is a straight line down). In order: the centre of the hero's circle;
above "El porqué"; the film's play button; the split's fork; the reunion point
under the group card; one point on each stage illustration; the left of each
joining step's number, small and in a straight line; the top of the
eligibility photograph and down its middle onto the heart, where it stays.

- **Glide to the play button.** This one stretch is triggered by scroll but
  runs on the clock, at the founder's request ("go directly to the
  destination, smoothly and slowly"). When "El porqué" nears the top of the
  screen the light is released and glides straight down to the button over
  3.2s, eased at both ends. It goes all the way, leaving the bottom of the
  screen if the button is still below it (a first version waited at the
  bottom edge for the button; the founder asked for that removed), so it is
  already pulsing there when the reader arrives. Scrolling back above the
  trigger sends it back up the same way. The pattern (`GLIDE_MS`) can be
  given to other stretches if wanted.
- **Play button.** The light does not sit on the button. It hands over to
  `.film__halo`, a pulse inside the button and under the disc, and returns
  when the reader scrolls on. The halo leaves with the button, so it is gone
  while the consent prompt or the film is showing.
- **Trial text.** `.azar__head` is revealed from the top down by a mask
  (`--lit`) behind the light as it comes down: the reveal's edge trails the
  light's centre by 0.6 of its diameter, so text appears only where the light
  has already been. It latches: scrolling back never
  hides text again.
- **Split.** split-stage.tsx still owns the two lights. The journey marks the
  section `data-journey="narrow"`; there the lights split as before, hold for
  20% of a viewport of scroll, then come together over 30% at a point under
  the card, and hand back. Both scripts share `splitWindow` and
  `narrowReunion` and read the same unsmoothed scroll position on a phone, so
  both hand-overs land within a pixel.
- **Illustrations.** The resting points are `STAGE_LIGHT_SPOTS` in
  `clear-light.ts`, keyed by image file: the headset changing hands, the
  shared screen, the light at the chest, the sun, the rising light-body, the
  offering, the lamp. They are presentation, not study content.
- **Steps.** The step headings are indented 2.5rem on the stacked layout to
  make room for the light on the left of the numbers. Below 600px each
  step's illustration is centred; right-aligned, it left half the row empty.
- **Heart.** The photograph's own light stays hidden on a phone
  (`data-journey="waiting"`); this light arrives instead, the heart glow rises
  with it (`--jt`), and it breathes there.
- Smaller sizes carry a warm pulsing core (`--core`), because the signal's
  violet haze disappears against the pale illustrations.
- It runs only on the stacked layout with motion allowed. Reduced motion and
  "Pausar animación" release every mark and each section shows its own state.
- light-relay.tsx now undoes only marks it made itself; before, on a phone it
  cleared the eligibility section's `data-journey` every frame.

This reverses D-078 ("not a fan of the light traveling down") for phones, at
the founder's request. It is a different mechanism from the removed reading
light: nothing but the trial section's text depends on it to become visible,
and that text is fully shown without scripting, under reduced motion and with
animation paused.

**Two groups on one card.** At phone width two columns set each group in two
or three words a line. Below 640px the groups now share one card that turns
over on a tap (on the card, or on the labelled control under it, "Ver el otro
grupo", with two dots showing which of the two is up). No timer: a card that
turns by itself can turn mid-sentence. Both faces come from the same
`SPLIT.branches.map`, at the same size, and both stay in the document, so a
screen reader reads both. Without scripting the two groups are stacked. The
programme group is the face shown first, as it is the left column on desktop.

**Starfield on touch devices.** Reported from a real phone: the stars
"glitched" on every touch. Two causes in `star-field.tsx`. The pointer
parallax treated each touch as a pointer position, so the field lurched
towards the finger; and the address bar hiding and showing while scrolling
fires `resize`, which re-seeded every star at a new random place. On touch
devices (`hover: none` or `pointer: coarse`) there is now no parallax, the
field is laid out once at the screen's full height, and only a change of
width lays it out again. Desktop is unchanged.

**Jitter while scrolling on a phone.** Reported from a real phone, worst
scrolling up. Three things moved with the address bar or trailed the scroll,
and scrolling up is when the bar returns:

- The travelling light was `position: fixed` and script moved it every frame
  to follow the page. Phones scroll on the compositor, ahead of script, so it
  trailed by a frame. It is now positioned in the document (absolute in the
  landing root), scrolls with the page for free, and writes nothing at rest.
- Stop positions were fractions of `window.innerHeight`, which changes as the
  bar hides and shows. Both light scripts now use `steadyViewportHeight()`
  (a `100svh` probe) on the stacked layout.
- The atmosphere layer was `inset: 0`, so it resized, and its washes
  rescaled, with the bar; it is `100lvh` tall on the stacked layout. The
  hero's `min-height` there is `100svh` instead of `100dvh`.

Not reproducible in desktop Chrome's emulation, which has no address bar;
checked there only by changing the viewport's height under a resting light.

**Background.** On the stacked layout the two colour lights come from
opposite corners in wide washes that overlap across the middle, and the
darkening is a top-and-bottom falloff with no centre ellipse.

Verified in Chrome at 390x844 (touch): the light's position and opacity read
every 120px down the page and at eight positions again on the way back (same
state); hand-overs at the fork, the reunion and the play button; card flip by
tap and by control; film press removes the halo; pause control releases
everything. Also 360x740, 430x932, 768x1024 and reduced motion (no horizontal
overflow, no journey under reduced motion), and 1440x900 (D-101/D-102 states
unchanged, card and control not shown).

## D-104 · 2026-10-07 · The site moves to numadelic.org, with Clear Light under `/clearlight` and a placeholder at the root

The founder's direction: the address is `numadelic.org/clearlight`, not the
`clearlight.numadelic.org` subdomain planned on 2026-09-25, and the root gets
a placeholder home page for now because the organisation has no site of its
own yet.

**Folders, not `basePath`.** A Next.js `basePath` moves the whole application
under the prefix, which leaves nothing able to render `/`. So the public Clear
Light pages moved one folder down instead: `src/app/(public)/clearlight/`
holds the landing page, `participar`, the three legal pages, `estudio/...`,
`idioma/[locale]` and the contact action. `PUBLIC_BASE_PATH` in
`src/domain/navigation.ts` is the prefix for code that builds a path
(`publicPathFor`, the language route, revalidation, the back links); markup
and the copy files spell `/clearlight/...` out, as they spelt the old paths.
The language switch's `desde` value still names a page of the Clear Light site
(`/`, `/participar`, ...); the route adds the prefix, and anything else still
falls back to the landing page.

**The placeholder** (`src/app/(public)/page.tsx`, copy in
`src/content/home.ts`): the name, "this site is in preparation" in the
visitor's language, and a link to the study. It states nothing about the
organisation, because nothing has been supplied to state. It is still
`noindex` and `robots.txt` still disallows everything, like the rest of the
site.

**Not done, deliberately.**
- The staff area stays at `/equipo`. Moving it would rename every path the
  tests and docs name for no visitor-facing gain; it is unlinked from the
  public site. It does mean `numadelic.org/equipo` is the staff login.
- No redirects from the old root-level paths (`/participar`, `/privacidad`,
  `/estudio/...`): the root's namespace belongs to the future organisation
  site, and nothing real has been sent to participants. A link typed into
  published content by hand as `/estudio/...` has to be re-typed.
- Sharing a hostname: the staff session cookie is scoped to `numadelic.org`,
  so it will be sent to whatever else is later served on that hostname. When
  the organisation's own site arrives, the staff area should move to its own
  hostname, or that site must be one the team controls to the same standard.

## D-105 · 2026-10-09 · numadelic.org gets a home page: a breathing light, a liquid pointer trail, and the research

The founder's brief, replacing D-104's placeholder: one hero on a starry black
ground with a blue, white and purple light that guides a box breath, the
Canvas UI "Liquid" pointer effect, the title "Making the invisible visible",
the definition of *numadelic*, three calls to action (the Clear Light
programme, anuma.com, Numadelic Labs) and a section listing the research from
`numadeliclabs.org/the-science`.

**Where it lives.** `src/app/(public)/page.tsx`, copy and the paper list in
`src/content/home.ts`, styles in `src/components/landing/home.css` on top of
`landing.css` (same tokens, buttons, language switch, starfield and pause
control as the Clear Light site). Nothing in it is study configuration and it
reads nothing from the database.

**The breath is CSS.** (Rhythm and words changed by D-108.) Four equal phases of `--breath-phase` (4s): in, hold,
out, hold. The light, its wide glow and the phase word all run on the one
`--breath-cycle`, so they cannot drift and the page breathes without
JavaScript. "Pausar animación" (`data-still`) pauses all of it; under
`prefers-reduced-motion` the light is still and the words are not shown,
since there is no movement to follow. A first version also drew a rounded
square with a dot walking one side per phase; the founder asked for it removed
the same day.

**The light is a particle of energy, not a disc.** `energy-orb.tsx` draws a
white-blue centre inside a cloud whose edge is lumpy and drifts, from a
reference image the founder supplied: noise in a small WebGL canvas. It draws
only the texture. The swelling and settling is the CSS animation on its
wrapper, and where WebGL is missing a plain CSS light shows instead (the
canvas marks its wrapper `data-orb` only once it has drawn).

**The liquid is vendored.** `src/components/canvasui/Liquid.tsx` is Canvas
UI's `liquid-react` registry item (unmodified here; modified by D-106) under a licence notice (MIT +
Commons Clause: use in a site is allowed, redistribution of the component is
not). It has no dependencies. In today's browsers it draws a WebGL2 fluid on a
transparent canvas; the page-warping mode it also has needs an experimental
browser feature and is not relied on. It sits behind the text, screened, so a
trail tints the ground and never covers the words. It does nothing on reduced
motion, and without WebGL2 the page is simply without it.

**The liquid is tunable by the founder.** Every simulation parameter, plus the
layer's opacity, is one object, `LIQUID_SETTINGS` in
`src/components/landing/home-liquid.tsx`. Opening the page with `?liquid`
in the address shows a panel with a control for each; changes apply live in
that browser only and nothing is stored. "Copy values" copies the object to
paste back into the file, which is the only way a change reaches visitors.

**Languages.** English is the founder's wording. Spanish and Galician are
translations made here and still need a native review, including the word
"numadélico" itself. The page follows D-063 like the rest of the public site:
the visitor's chosen language, otherwise Spanish. `HOME_RETURN` lets the
language switch come back to `/` instead of a Clear Light page.

**Corrected from the brief.** `numadeliclabs.com` does not resolve; the link
goes to `numadeliclabs.org`, the address the research list came from. The
papers are the seven on that page on 2026-10-09 with that page's links; the
list is a copy and will not follow later changes there.

**Still true.** The whole site remains `noindex` with crawling disallowed
(`src/app/robots.ts`), so this page is not findable by search yet.

## D-106 · 2026-10-09 · Home page: the liquid takes the light's texture and a bright core, and the research becomes a row of cards

Two requests from the founder on seeing D-105.

**The liquid component is now a modified copy.** The founder wanted the trail
to have the same cloud texture as the breathing light, and a brighter colour
inside it "like an HDR colour, with intensity and a gradient fade". The
component draws its trail in one flat colour and offers no hook for either,
so `src/components/canvasui/Liquid.tsx` is no longer the unmodified copy
D-105 describes: its display shader and its options gained what is marked
"D-106" in the file. Its licence allows modification; the notice at the top
now says the file is modified.

- Three colours instead of one: `edgeColor` where the trail thins,
  `color` for its body, `coreColor` where it is densest.
- `fade` sets how tight that core is, and `glow` pushes it past its colour
  towards white, the way an overexposed light reads. This is a look, not real
  HDR output: a web canvas here cannot exceed the screen's normal white.
- `texture`, `textureScale` and `textureSpeed`: the same noise as
  `energy-orb.tsx`, bending where the trail is read (a lumpy edge) and
  thinning and thickening it (cloud).

With those options at their defaults the file draws exactly what the original
draws, so a newer upstream copy can replace it and the marked parts be
reapplied. All of them are in `LIQUID_SETTINGS` and in the `?liquid`
panel with the rest.

**The research is a sideways row of cards**, not a list: the same card the
Clear Light page uses (`.research__paper`: a drawn thumbnail, journal and
year, title, authors, "read the paper"), in one row that scrolls
(`paper-rail.tsx`). The row is a plain scrolling list, so touch, trackpad,
keyboard and scrollbar work without script; two arrow buttons move it one card
at a time for a mouse with no sideways wheel, and are hidden on a phone.

The four papers both pages list reuse the Clear Light page's four drawn
thumbnails, so a paper looks the same in both places. The other three got new
ones in the same vocabulary (`home.css`): a line with pulses for the
autonomic study, a crescent holding a light for the lucid-dreaming study, and
three lights sharing a ring for the first Isness paper. They are drawings, as
the existing four are; no figure from any paper is reproduced. Unlike the
Clear Light cards these show each paper's own title and authors rather than a
short translated headline, since no such headlines have been written for the
three new papers.

## D-107 · 2026-10-09 · The team section shows eight people, each in a circle

The founder's request: replace the single team photograph placeholder with one
round portrait per person, with their name, role, a short biography and a
link. The team is eight people.

**Shape.** The section keeps its draft introduction and contact link, now
above a grid of eight (four to a row, three on a tablet, two on a phone). What
does not change with the language (name, photograph, link) is in
`src/content/landing/team.ts`; the role and biography are copy, in each
language's `TEAM.members`, in the same order. The portrait is decorative
(`alt=""`): the name beside it is the text.

**Nobody is invented.** A slot that lacks something is drawn with a labelled
placeholder for that part in development, and a new marker,
`EQUIPO_MIEMBROS`, joins the publication gate until every slot has a name,
a photograph and a Spanish role and biography. A link is optional per person.

**What has been supplied (2026-10-09).** All eight names and biographies, and
three roles (David Glowacki, Joe Hardy, Justin "Lama Karma" Wall). Still to
come: the other five roles, every photograph, and the links. Seven
biographies arrived in English and one (Joana Vidal) in Spanish; the other two
languages of each are translations made here and need the person's or a native
speaker's check. They are otherwise as supplied, including that Joana Vidal's
is in the first person and the rest in the third, and that two of them name
aNUma, which D-077 took out of the rest of the page.

**Gone.** The single-photograph figure and its two caption strings.
`public/landing/media/team-placeholder.svg` is no longer referenced.

## D-108 · 2026-10-12 · Home page: the light breathes 4-1-4-1 with no instruction, and the button names the research study

Two requests from the founder, changing D-105.

**The rhythm.** Four seconds in, one held, four out, one held: a ten-second
cycle instead of the sixteen-second box breath. `home.css` holds the two
durations (`--breath-move`, `--breath-hold`) and derives `--breath-cycle` from
them; the keyframes place the phases at 40%, 50% and 90% of that cycle, so the
durations and those percentages have to change together.

**No instruction.** The word under the light ("Inhala", "Sostén"…) is gone,
and with it the hidden sentence that described the box breath to a screen
reader. The light is now decoration only (`aria-hidden`), and the `breath`
strings are removed from `src/content/home.ts`. Pausing and reduced motion
behave as before.

**The button.** The first call to action reads "Clear Light Research Study"
(was "Clear Light program"). Spanish "Estudio de investigación Clear Light"
and Galician "Estudo de investigación Clear Light" are translations made here
and need the same native review as the rest of the page.

## D-109 · 2026-10-12 · Home page: a sharper centre to the light, and a film between the hero and the research

Two more requests from the founder the same day.

**The light.** "A bit too cloudy": a more defined core and less diffusion,
keeping the cloud's texture. In `energy-orb.tsx` the shader gained a small
white nucleus measured from the true centre (so it stays round whatever the
cloud does), the core is tighter, and the two cloud layers fall off sooner and
carry far less even haze: their brightness now comes almost wholly from the
noise, with its contrast raised, so what is left of the cloud is texture
rather than fog. The CSS glow behind it (`.breath__halo`) is unchanged.

**The film.** `youtube.com/watch?v=r6_VOOe8SMg` (Essentia Foundation, with
David Glowacki) sits in its own section between the hero and the research. It
uses the Clear Light page's `FilmPlayer` unchanged in behaviour, so D-052
holds here too: nothing loads from YouTube until the visitor presses play, and
only with consent, which is asked in place and shared with the Clear Light
site (same stored choice). The embed is `youtube-nocookie.com`.

- **No thumbnail.** (Changed by D-110: the thumbnail is now used, from a
  copy on this site.) `FilmPlayer`'s `poster` is now optional. Without one the
  frame is drawn in CSS (`.film__poster` in `home.css`: the hero's blue and
  violet meeting behind the play button). YouTube's own thumbnail is not used:
  loading it would contact YouTube before consent, and copying it would mean
  republishing another publisher's image. A still of our own can be passed as
  `poster` later.
- **Words.** The label in the frame is the video's own title, in English. The
  heading above it ("David Glowacki, with Essentia Foundation") is a draft
  made here. The video is in English, and the Spanish and Galician play labels
  say so.
- **Not done.** The cookies page (`legal*.ts`) still describes the YouTube
  video as the one in the Clear Light page's "El qué" section. The same
  provider and purpose apply to this second video, but the wording should
  name both pages; left for whoever owns the legal text.

## D-110 · 2026-10-12 · Home page: the film shows its thumbnail, and a press row sits under the research

**The thumbnail.** The founder asked for the video's thumbnail behind the
gradients D-109 drew. It is a copy (`public/landing/media/home-film-poster.jpg`,
YouTube's 1280×720 thumbnail for the video, fetched 2026-10-12), so the
browser gets it from this site and D-052 still holds: nothing is requested
from YouTube before the click and consent. The gradients moved from the empty
frame to a layer over the picture (`.home__film .film__frame::after`), darker
in the middle where the play button sits over the thumbnail's own lettering.
The image is Essentia Foundation's; it is used as the poster of their own
video, by the founder's decision.

**The press row.** "Numadelic in the media", under the research: the same
sideways row (`PaperRail`) and the same card as the papers, without a
thumbnail. Each card gives the outlet, the date, the piece's own title in its
own language, and "Read", "Watch" or "Listen". The list is `HOME_PRESS` in
`src/content/home.ts`, thirteen items, newest first.

The list came from the founder as a draft compiled by a search assistant, with
a request to take what was useful. Every link was opened on 2026-10-12, and
the list differs from the draft where the pages did:

- **Cadena SER.** The draft's audio link opens a different programme segment
  that does not mention the project. The card links to the station's own
  article on the broadcast, with that article's title.
- **TVE Galicia and RNE.** The draft had no links. Both recordings are in the
  CiTIUS media archive and the cards link to the files CiTIUS hosts (an .mp4
  and an .mp3), with the titles and dates the archive gives. RNE's date,
  unknown in the draft, is 2025-02-27.
- **EL PAÍS in Spanish.** Links to the article itself (2025-02-25), not to the
  blog post about it. That address refuses automated requests, so it was not
  opened here; it is the address both David Glowacki's post and the CiTIUS
  archive give.
- **ABC and Lion's Roar.** The ABC title is the page's own, which differs from
  the draft's. "Bringing Death Into Clear Light" carries the date its page
  gives, 2024-04-23, not the draft's 2024-06-21.
- **CiTIUS video.** No date: the page does not state one clearly.
- **Left out.** "Ripple" (2023) is a piece of David Glowacki's own work, not
  coverage. The draft's filters, position counter and "some links may require
  verification" note were not built: one row with the type on each card is
  enough for thirteen items, and nothing unverified is listed.

The CiTIUS archive lists many more pieces about this work (La Voz de Galicia,
El Correo Gallego, Faro de Vigo, MIT Technology Review and others). They were
not added: the founder's list is the selection.

The first card is the film shown two sections above. It is in the row as a
press item in its own right and opens on YouTube.

## D-111 · 2026-10-12 · Home page: each press card carries its outlet's logo

The founder found the press row too plain and asked for the outlet's logo at
the top of each card, in place of a thumbnail.

Ten logos for the thirteen cards (EL PAÍS, Lion's Roar and CiTIUS each appear
twice), in `public/landing/media/press/`, listed as `HOME_PRESS_LOGOS` in
`src/content/home.ts`. Each was fetched on 2026-10-12 and redrawn as a white
shape on a transparent ground, at most 480 × 160 pixels, so that ten marks in
ten colours sit alike on the dark card. The shapes are unaltered; only the
colour is.

| Logo | Source |
|---|---|
| ABC, EL PAÍS, Cadena SER, Infobae, CiTIUS, Lion's Roar, Essentia Foundation, Enfoques.gal | the logo file each outlet's own website serves |
| TVE, RNE | Wikimedia Commons (`TVE.svg`, `Logo RNE.svg`): RTVE's site serves these only as 70-pixel images |

The logo sits in the band where a research card has its drawing, and is
decorative to a screen reader (`alt=""`, `aria-hidden`): the outlet is named
in the line beneath it.

These are other organisations' trademarks, shown to say where a piece
appeared, which is the ordinary use of a press logo. Nobody asked the outlets.
If one objects, removing its entry from `HOME_PRESS_LOGOS` is the whole change
needed, once the card is made to do without (it is required today).

## D-112 · 2026-10-12 · Home page on a phone: the light is drawn at full precision, and the liquid follows a scrolling finger

Two faults the founder saw on an Android phone that a laptop did not show.

**The light looked coarse and lopsided.** Its shader asked for `mediump`
floats. A laptop computes those at full precision regardless, so it looked
right; a phone honours the request with 16-bit floats, at which the noise
function's arithmetic collapses into coarse blocks. The cloud went blocky and
the warp that should leave the centre alone pushed the bright core to one
side of the nucleus. `energy-orb.tsx` now asks for `highp`, which is what the
laptop was using all along, so the two should now match. A device with no
`highp` in fragment shaders draws nothing and keeps the plain CSS light.

**The liquid stopped when a scroll began.** The component followed pointer
events only. When a finger starts to scroll, the browser cancels that pointer
and sends no further `pointermove`, so the trail ended at the first movement.
`Liquid.tsx` (the vendored copy, marked "D-112") now follows fingers through
touch events, which keep arriving for the whole gesture, and ignores the
pointer events a touch also produces so nothing is counted twice. The
listeners are passive: they watch and cannot delay a scroll. Mouse and pen
behave as before.

Neither fix was checked on a phone when it was written: there was no device
to test on, and the cause of each is reasoned from the code and the founder's
screenshot.

## D-113 · 2026-10-12 · Home page: the light is a compact body with an edge

The founder, with the phone fixed: still "a bit too cloudy on the outside",
and two low-resolution stills of the reference the light was first drawn
from, asking to come closer to its shape without copying it or losing the
fidelity reached so far.

The reference is one compact, uneven body: a white centre, a fairly even
periwinkle fill, and an outline that ends in one place. What was on the page
thinned out into cloud for as far as its canvas went. So in `energy-orb.tsx`:

- the body is now a filled shape with a soft edge at a set radius, not a
  falloff with no end;
- the outline is bent by a broader, slower field, so it reads as a lumpy
  body, not a frayed one;
- the cloud is kept as texture inside the body and as a thin indigo fringe
  just past the edge;
- the nucleus and core are as D-109 left them, with a wider pale glow between
  them and the fill.

The CSS glow behind the light (`.breath__halo`) is about a third fainter, since
a strong glow blurred the new edge. Same on desktop and phone: there is one
shader.

The shape was judged from stills computed outside a browser by a line-for-line
copy of the shader's arithmetic, not from the page itself.

## D-114 · 2026-10-13 · Clear Light: one row of collaborators, the funder among them

The founder: David does not like the collaborators being differentiated, so
Tiny Blue Dot goes at the beginning of the same line as the others.

Until now the band under the final invitation had two groups: four logos
under "Colaboran en este estudio", then Tiny Blue Dot alone under "Con la
financiación de" (D-077). Now there is one group and one heading:

- `PARTNERS.items` holds five marks, Tiny Blue Dot Foundation first.
  `PARTNERS.funding` and its heading are gone in all three languages, so the
  page no longer says who funds the study; it says who collaborates on it.
- `partners.tsx` renders the one list. `.partners__funding` and
  `.partners__funding-logo` are removed from `landing.css`.
- From 1000px up the list is a row of equal columns with each mark fitted
  inside its own, so five logos stay on one line whatever their proportions.
  The Tiny Blue Dot wordmark is far wider than it is tall, so it sits lower
  than the others in the row. Below 1000px the row wraps as before.

Not looked at in a browser: typecheck, lint, tests and build only.

## D-115 · 2026-10-14 · Home page: no liquid on a touch screen

The founder: on a phone the liquid distracts. Since D-112 it follows a finger
through the whole scroll, so every swipe through the text left a trail across it.

`home-liquid.tsx` now mounts the liquid only where the browser reports a
mouse or trackpad (`(hover: hover) and (pointer: fine)`). On a touch screen
it is not rendered at all, so no WebGL simulation runs and no touch listeners
are attached; hiding it with CSS would have kept both. A laptop with a touch
screen and a trackpad still gets it. The server renders without it, and it
appears after hydration where it applies. `?liquid` still shows it, and the
tuning panel, on a phone. The D-112 touch handling in `Liquid.tsx` stays: it
is now reached only through `?liquid` or a device that reports both.

Not looked at on a phone: typecheck, lint, tests and build only.

## D-116 · 2026-10-14 · The Hub may send email on its own, for the control group and only by email

The founder, with the team's communications diagram: the control group is
reached only by email, and those emails are automated (welcome and group
assignment, a Qualtrics link a week after S0, another a week after the end,
a follow-up at three months). The programme group stays on WhatsApp and in
person. The founder asked to "expand the rules and allow automated messages to
be sent from the hub, but only those who we need to". This narrows D-043 and
D-004; it does not remove them.

**What may send.** An automation rule in AUTOMATIC mode, whose template is an
EMAIL addressed to ONE participant (`audience = PARTICIPANT`), and whose body
uses only `{{nombre}}`, `{{codigo}}` and `{{cohorte}}` (`AUTOMATIC_VARIABLES`).
A person sending by hand sees `⟨fecha⟩` and fixes it; an unattended send cannot,
so a date or a link is written into the template itself. WhatsApp is never
automatic (`AUTOMATIC_CHANNELS = ["EMAIL"]`). An email to a cohort goes to each
member separately, never as one email with every address on it.

**Where it is enforced.** `createRule` refuses AUTOMATIC for any other template;
the processor re-checks the template as it is when the action comes due (edited
to WhatsApp since → refused, FAILED, alert); migration 0026 replaces the "never
AUTOMATIC" constraints with "AUTOMATIC only for a MESSAGE". The single path to an
inbox is `src/services/email-delivery.ts`, and a test pins that `sendMail` is
called only from there and from the inquiry inbox. `services/automation.ts` and
the processor route still contain no HTTP client and no credential.

**What is recorded.** One `communications` row per recipient (template body
with placeholders intact, `sent_by` null, D-039 unchanged) and an audit row
`communication.sent_automatically` with SYSTEM as actor. The scheduled action
ends DONE. Each send carries a Resend idempotency key per action and person,
and an action is claimed (PENDING → READY) before sending, so an overlapping run
cannot send twice. Nothing is retried: a recipient who did not get it (no email
on file, a value missing, the provider refused) is named by code in a CRITICAL
`EMAIL_NOT_SENT` alert and a person decides. With no sender configured nothing
is claimed; the action stays PENDING behind a CRITICAL `EMAIL_NOT_CONFIGURED`
alert and goes out, visibly late, once mail works (the existing "no grace
window" rule). The template's name is the email's subject.

**Telling the groups apart: paired cohorts, and rule scopes.** A wave is two
cohorts, each running one arm (D-034): "Cohorte 1" for the programme and
"Cohorte 1 control". The control cohort has no sessions of its own; its new
`paired_cohort_id` says whose calendar it follows. One pair per cohort, never
itself, never a chain (unique index and service check). A rule can now be
scoped to an arm and, for session events, to one session template. Scoping reads
the arm the COHORT was configured with, never a participant's allocation row,
and is configuration rather than a condition: `CONDITION_KEYS` is unchanged. A
rule for the control arm on the programme cohort's S0 is addressed to the paired
control cohort (`scheduled_actions.audience_cohort_id`), so "a week after S0" is
one rule. The scope is re-checked when the action comes due; someone moved to
another cohort since is skipped as `outOfScope`. The arms themselves had no
screen (the real study had none); Configuración now has "Grupos del estudio" to
add one. Adding an arm allocates nobody (D-018 unchanged).

**Inquiry notifications.** Already emailed to everyone who answers inquiries
(D-088); now also to the team mailbox, the new `studies.contact_email`, which is
also the Reply-To of every automatic email. In the Hub, the Consultas entry
shows the number waiting and the overview's attention board gets an Inquiries
column.

**A bug found on the way.** Vercel Cron calls with GET, and the processor
refused GET with 405, so the cron that `docs/deployment.md` described could
never have run. GET and POST now share the same secret check (a GET without the
secret is still refused). `vercel.json` adds a daily run at 07:00 UTC (09:00 in
Madrid in summer): Vercel's Hobby plan allows only daily cron jobs, and a
morning batch suits these emails. On Pro it can run every 15 minutes.

**The application email stays in Qualtrics.** The Hub only knows that someone
left their details on `/participar`, not whether they finished the
questionnaire. The "thanks for applying" email belongs in Qualtrics's own
end-of-survey email, which needs no data to move into the Hub (D-031). A Hub rule
on `APPLICATION_SUBMITTED` can still send an "we have your details" email; that
is configuration, not code.

**Not done.** Eligibility emails (yes / no) are not automated: a rule that sent a
different email by outcome would decide by eligibility, which CLAUDE.md rule 3
forbids. They stay staff-sent. There is no opt-out link and no screen listing
sent messages (the communications log has no page; the participant's history
shows the audit rows). Verified end to end against the real schema inside a
transaction that was rolled back, with `fetch` stubbed (21 checks); not looked at
in a browser, because the screens need migration 0026 applied first.

## D-117 · 2026-10-14 · Cohortes: a grid by default, group badges, and a group filter

The founder: make the control / programme difference visible on the cohort
card and on its details, add filter tags (all, control, intervention), and show
a grid of every cohort by default that moves to the left, with the details
fading in, when one is opened.

- **Badge.** `ArmBadge` (`components/team/arm-badge.tsx`) shows the arm a cohort
  runs, on its card and next to its status in the details. The colour comes
  from the arm's position among the study's configured arms, not from its
  name, so "control" is never matched in code (CLAUDE.md rule 6); the same arm
  has the same colour everywhere, and the filter tags use it too. Arms are now
  read for every role that can read cohorts, not only managers.
- **Filter.** `?grupo=<arm code>` (or `sin-grupo` for cohorts naming none), as
  links like every other filter in the app. Tags are "Todas", one per arm with
  its configured name, and "Sin grupo" only when some cohort has no arm. The
  glance tiles count what the filter shows. Tags appear only once the study has
  arms.
- **Grid, then list.** With no `?cohorte=` the page is a grid of cards (the old
  default opened the first cohort). Opening one keeps the cards in a 15rem
  column on the left and the details on the right; "Todas las cohortes" returns
  to the grid. On a phone the open cohort takes the screen and the same link
  goes back. Card links use `scroll={false}` so the page does not jump.
- **Animation.** `cohort-workspace.tsx` animates each card from where it was to
  where it is (FLIP with the Web Animations API, positions measured on the click
  that changes the layout), so the grid visibly slides into the column; the
  details fade and slide in 160 ms later (`.cohort-detail-in`). Cards that
  appear when a filter widens fade in. No movement with reduced motion. React's
  `<ViewTransition>` would do this natively, but D-091 keeps the app off the
  canary React it needs.

Not looked at in a browser (no test account with a role exists in the shared
database, and logging in as a real staff member was not appropriate):
typecheck, lint, tests and build only.

**Follow-up, same day: bigger cards with an edge glow.** In the grid the cards
are larger (at least 19rem wide, taller, more padding, a larger name) and lift
slightly on hover; once a cohort is open the left column keeps the compact
size. Every card has an edge glow (`.edge-glow` in `globals.css`): a thin lit
border, faint at rest, that brightens on hover and follows the pointer along
the edge, with a soft halo outside. The glow is the card's group colour
(`armGlowColor`, the same position-based tone as its badge), brand purple when
the cohort has no group.

## D-118 · 2026-10-14 · Email to info@numadelic.org lands in Consultas

The founder: any message that comes in to info@numadelic.org should go into the
Consultas inbox and notify the addresses set in the study's settings. This
reverses the note in `docs/deployment.md` (same day) that Resend's receiving
would not be used; it is the founder's call, and it fits D-088's model, because
an email to the study is the same thing as a question from the contact form.

- **Path.** Resend receives mail for the domain (an MX record Resend issues) and
  posts `email.received` to `POST /api/webhooks/resend` with the email's id only.
  The route checks the Svix-style signature against `RESEND_WEBHOOK_SECRET`
  (`src/lib/webhook-signature.ts`, no new dependency; closed with 503 when the
  secret is unset), then `receiveEmailInquiry` reads the content from Resend
  (`fetchReceivedEmail` in `mailer.ts`, still the only provider client) and files
  it with the form's own `fileInquiry`: the same hourly cap, audit row and staff
  notification (everyone who answers inquiries plus the team mailbox, D-116).
- **What is kept.** Sender name and address, subject plus the new text (quoted
  history dropped, HTML read as text, capped at 5000 characters; the form stays
  at 1000), `source = EMAIL`, and Resend's id in `external_ref`. No attachment.
  Answering or closing erases name, email and message exactly as for the form
  (0023's checks unchanged). The inbox marks these with an "Email" badge.
- **Guards.** The provider id is unique, so a webhook delivered twice files once.
  The Hub's own sender address, auto-replies (Auto-Submitted, X-Autoreply) and
  bulk or list mail are ignored, so a notification that bounces back cannot
  loop. Over the hourly cap, or when the content cannot be read, the route
  answers 503 so Resend retries later instead of the email being lost.
- **Which study.** The one open for recruitment, as for the form; failing that,
  the one active study with a team mailbox; otherwise nothing is filed and it is
  logged. Every email arrives in Spanish context (`locale = es`).
- **Verified** with real emails to the founder's address from
  `info@numadelic.org`: a plain send, the team notification produced by filing
  a received email, the reply produced by answering it, and an automatic
  control-group email (D-116). The database work ran in a transaction that was
  rolled back, with the provider's stored copy of the inbound email stubbed,
  since receiving needs the MX record and a deployed webhook. Not yet exercised
  end to end through Resend's real receiving.

Open: whether Category C text arriving by email (which, unlike the form, carries
no warning) needs an auto-acknowledgement asking people not to send health
information; and Resend's own retention of received mail, outside the Hub.

## D-119 · 2026-10-14 · The Hub's emails in the site's style, and a quieter notice while testing

The founder asked for emails and notifications that fit the site's brand, using
Resend's agent skills (`npx skills add resend/resend-skills`, installed in the
project under `.agents/skills/`), and for test notices to reach only the founder.

- **Design.** One frame for every email (`src/emails/html.ts`): the landing's
  near-black canvas, a dark card, the lavender gradient line, the logo and
  "Clear Light" with a small label ("Hub del equipo" / "Estudio de
  investigación"), light ink, a lavender pill button, a quieter footer. Three
  emails use it: the staff notice of a new inquiry, the reply to an inquiry
  (es/en/gl, with the question quoted in an accented box), and the automatic
  participant email (D-116), which wraps the study's own template text. Each
  still carries its plain-text twin; the notice still says nothing about what
  was asked (D-088).
- **Built as escaped HTML strings, not React Email.** The skill recommends React
  Email components, and they were tried first, but rendering them needs
  `react-dom/server`, which Next refuses in the server code that sends these
  emails ("react-dom/server is not supported in React Server Components"): the
  inquiry reply would have failed in production. The same email-safe rules are
  kept by hand (presentation tables, inline styles, no flexbox/grid/media
  queries, a hidden preview line, `lang`, one heading, AA contrast), and the
  `react-email` dependency was removed again. Every value a person typed goes
  through `esc`; only https links are made clickable.
- **The logo travels inline** (`cid:`, a 112px PNG of `public/brand/logo.png`,
  ~6 KB, embedded as base64 in `src/emails/logo.ts` so it is in the serverless
  bundle), so it shows where remote images are blocked and no request reports
  an open. Each email is ~11 KB, far under Gmail's 102 KB clipping.
- **Notice recipients.** `studies.notify_staff_of_inquiries` (migration 0028,
  default true): unticked in Configuración, a new inquiry notifies only the team
  mailbox, not everyone who answers inquiries. For testing without emailing the
  rest of the team.

Sent to the founder's address as a check: the notice (one and three inquiries),
an inquiry reply and an automatic participant email, all with placeholder text
rather than any study detail.

## D-120 · 2026-10-16 · A breathing guide at `/meditate`

The founder asked for a page that guides breathing with the home page's light,
with a facilitator mode to change the rhythm and the look, guidance that can be
turned on and off, full screen and a timer.

- **Public, stateless, outside the study.** `/meditate` sits beside the home
  page, not under `/clearlight`, and touches no study data. The rhythms
  (`src/domain/breathing.ts`: calm 4-1-4-1, box, coherent, 4-7-8, long exhale,
  or custom) are general relaxation rhythms, not a protocol: if the study ever
  uses the guide in a session, which rhythm and for how long is the
  researchers' decision, not this page's.
- **Settings live in the address.** Every change in the facilitator panel is
  written into the query string (only what differs from the defaults), so a
  prepared session is a link: "Copiar enlace" hands it to another screen.
  Nothing goes to cookies or local storage, so the cookie policy is unchanged.
- **The light is the home page's shader with uniforms.** `breath-orb.tsx`
  copies energy-orb.tsx's body-with-an-edge (D-112, D-113) and makes its five
  colours, glow and drift adjustable; the home page's component is untouched,
  so tuning the guide cannot change the home page. The "numadelic" palette is
  the home page's colours exactly.
- **JavaScript drives the breath, not a CSS animation.** The rhythm is
  variable and the words, countdown, ring, tones and voice must match it, so
  one animation loop computes the phase from real elapsed time (a throttled
  screen keeps the true rhythm and timer) and writes the light's scale to the
  DOM; React re-renders only when the visible text changes. At the default
  range the light swings between the home page's sizes (0.66 to 1.12).
- **The timer ends on an out-breath**, never mid-breath. Leaving the tab pauses
  the session. While it runs the screen is kept awake (Wake Lock, where
  supported) and the controls fade after 3.5 s without movement.
- **Guidance options:** words, a countdown, a progress line, a breath counter, a
  3-second count-in, soft Web Audio tones and the browser's voice (off by
  default). Keyboard: Space, F, Escape.
- **Progress is a line above the words, not a ring round the light**
  (2026-10-16, founder's review): the ring drew a hard outline round a light
  whose point is that it has no hard outline. The line fills outward from its
  centre with each phase.
- **Start and end.** A session opens with one wave of light leaving the orb. It
  closes with two slower waves, one last full breath of light that then rests
  half open, the stars and side lights dimming, and the closing words arriving
  after the light. None of this plays under reduced motion.
- **Voice** uses the device's own speech voices: the best-named one for the
  language ("Natural", "Neural", "Google"…), and for Galician a Spanish voice
  where the device has no Galician one. Sound can only start from a tap, so
  tones and voice begin with "Empezar".
- **A custom gradient** (founder's request, same day): a sixth colour,
  "Personalizado", with three pickers: the light's own colour and the two
  background lights. The rest of the light is derived from them the way the
  preset palettes are built (white nucleus, centre and glow washed towards
  white, a deeper fringe leaning to the second background colour), so any
  choice still reads as the same light. It starts from the colours on screen.
  "Dirección de la luz" turns the two background lights round the centre for
  every palette. Colours travel in the link as six hex digits without the `#`.
- **Fix:** the session never left "Prepárate" for "running" internally, so
  with the count-in on (the default) no tone or word was ever played and the
  timer could not end the session. The loop now moves it on when the count-in
  ends.
- **A recorded voice for Spanish** (founder's request: the device voices sound
  robotic). One ElevenLabs recording of the six lines (Prepárate, Inhala,
  Mantén, Exhala, Descansa, and the closing two sentences) was cut into
  `public/audio/meditate/es/{ready,inhale,holdIn,exhale,holdOut,done}.mp3` at
  MP3 frame boundaries inside the pauses, without re-encoding (~160 KB in
  all). They are fetched only when the voice is on, decoded once and played
  through Web Audio at the panel's volume. English followed (2026-10-18): the
  same six lines in a British ElevenLabs voice, cut the same way into
  `public/audio/meditate/en/`. Galician has no recording yet and keeps the
  device's voice; adding one is a folder of the same six files and a line in
  `VOICE_CLIPS` (meditate.tsx).
- **Background music** (founder's request). Three of the studio's own tracks
  (`public/audio/meditate/music/`: Guitarra, MP3, 16 min; Relax and Flotar,
  Ogg Vorbis), the first on by default, or a file from the facilitator's device
  (an object URL in that browser only: never uploaded, never in the link, so
  whoever opens a shared link hears the first track). A link to music
  elsewhere was built and then removed on the founder's review: participants
  would not have such links, and it would have shown another site each
  listener's address. The music fades in over 4 s at "Empezar", out on pause,
  out over 8 s with the ending, and loops. It does not dip under the voice: a
  dip for every word made the sound rise and fall all session (founder's
  review). It plays through Web Audio, so volume and fades work on an iPhone
  too. A browser that cannot decode Ogg (older Safari) shows those two tracks
  greyed out rather than failing silently; MP3 copies would fix that. Nothing
  plays until someone presses "Empezar".
- **Opening and closing sounds** (founder's request): each chosen in the panel
  from none, the soft synthesised tone, or three studio recordings named by the
  founder: Campana (`music/sfx/bell.mp3`, about 11 s), Cuenco (`bowl.mp3`,
  4 min) and Ghom (`ghom.wav`, 13 s). Opening Campana, closing Ghom by default. An effect plays once; as the opening, one that runs
  past 12 s is faded out so it does not sit over the breathing. The closing
  sound replaces the old two-note end chime.
- **The tone is a synthesised singing bowl**, not a sine beep (founder: "more
  soothing"). Four partials at ratios inside the ranges measured on real bowls
  (about 2.7–2.9, 4.8–5.7 and 7.5–9.1 × the fundamental; Archives of Acoustics
  2016), each a pair of sines a fraction of a hertz apart for the slow beating
  a bowl has, each with its own decay (high first), a soft 60 ms onset and a
  low-pass at 2.8 kHz. C4 as the breath comes in, G3 as it goes out; the holds
  are silent, so a short pattern is never crowded with sound.
- **The sound with the breath: none, the bowl, or ocean waves.** A breathing
  sound was tried first, synthesised and then from a recording the founder
  chose, stretched to each phase; it did not fit (founder's review) and was
  removed. In its place, ocean waves (`music/sfx/ocean.mp3`, a three-minute
  Pixabay recording, looped and streamed) play all session and move with the
  breath: louder and brighter as it comes in, like a wave up the shore,
  quieter and darker as it goes out (a low-pass from 450 Hz to 7 kHz), held
  through the holds. They follow the light's own eased level, so sound and
  light cannot drift apart; they fade in at "Empezar", out on pause, and out
  with the ending. Links from before the bowl option (`t=1`, "tones on") still
  open with the bowl.
- **A limiter in front of the speakers** (`audio-out.ts`): music, voice,
  breath, bowl and the opening and closing sounds all go through one gentle
  limiter (threshold −6 dB, ratio 12:1), so when several land together their
  sum cannot clip.
- **The light is round and still by default** (2026-10-20, David's review via
  the founder: the noise inside the light and the fluctuating edge were too
  busy; he wanted it symmetrical, without the organic movement). The home
  page's three organic touches became dials in `breath-orb.tsx`, each 0 by
  default and exactly the home page's at 1: "Forma orgánica" (the warp that
  makes the outline uneven), "Borde irregular" (the fine irregularity of the
  edge) and "Textura de nube" (the drifting cloud inside). With texture at 0
  the cloud is replaced by its average, so the body keeps its brightness.
  Three more shape the even light: edge softness, centre brightness and outer
  halo. "Simétrica" and "Asimétrica" (the home page's light) set all six in
  one tap.
  The home page's own light is unchanged: this applies to `/meditate` only.
- **Two panel modes** (founder's request): "Sencillo" shows the everyday
  choices (rhythm presets, words, voice, the sound with the breath, volumes,
  music, colour, size, stars); "Avanzado" adds every nuance (each phase's
  seconds, countdown, progress line, breath counter, count-in, opening and
  closing sounds, the custom gradient, range and glow, the light's shape,
  background light and direction) and saving settings. The mode changes only
  what is shown, never the settings, and is remembered in this browser. Both
  modes open with the presets (founder's review): Simétrica, Asimétrica and
  every saved setup, one tap each, so a facilitator who never opens the
  advanced tools can still use what a colleague saved on that device.
- **Saved settings** (advanced mode): the current setup saved under a name,
  applied or deleted later. Each is stored as the same query string a shared
  link carries, so an older save keeps working as settings are added (what it
  does not name falls back to the default). They live in this browser's local
  storage (`numadelic.meditate.saved`, with the mode in
  `numadelic.meditate.mode`), up to 30, nothing about any person; to move them
  to another device, copy the link. Where storage is blocked they last for the
  visit.
- **Reduced motion:** the light still grows and settles (that is the guide) but
  at a third of the range, with no drifting cloud, and the words appear without
  moving.
- Galician strings still need a native speaker's review, as on the home page.

## D-121 · 2026-10-19 · The hero hands off to "El porqué" on the first scroll

Founder's polish request: scrolling from the hero into "El porqué" showed an
empty screen, because the pinned stage slides up through a full viewport while
"El porqué" is still at opacity 0 (D-083's fade-in, which stops the text being
seen rising from below).

- **A one-off takeover of that seam only.** In the hero, the first downward
  gesture is cancelled and the page glides (1.1 s, eased) to the same landing
  point the `#porque` anchor uses. The panel fades and rises in with the glide
  via a CSS animation, which outranks the engine's inline opacity; 600 ms after
  the glide the attribute is removed and the engine owns opacity again.
- **Not a general scroll-snap.** No other section changes, upward scrolling is
  untouched, and it only runs where the pinned variant does (wide viewport,
  motion allowed, scripting on) and not while the animation is paused. Mobile
  and reduced motion keep the stacked flow.
- **Outside the vendored engine**, which must stay byte-identical
  (`scrollcraft-mount.tsx`): a separate component listening to wheel, touch
  and scrolling keys.

Also in this round: the footer gains "© Intangible Realities Lab 2026" and
loses the "material in preparation" draft note (founder's request), and
Joana Vidal's bio drops the named centre at her request (es as given; en and
gl follow).

## D-122 · 2026-10-20 · Team portraits on one head line; sponsors; press order

From the founder's meeting with David.

- **Team cards.** The portraits were framed differently (half-body, tight
  headshot, off-centre, a dog), and per-card `object-position` tweaks could not
  line them up. They are now regenerated onto one 600x900 canvas by
  `scripts/team-portraits.mjs`: same head height, same head-top line, face
  centred. Head top, chin and face centre were read by eye from a gridded
  contact sheet, not detected, so they are approximate and live in the
  script's table. Tight headshots (Justin, Jose) end above the card's
  bottom; their cut edge is feathered into the card under the name gradient.
  Valérie's and Sila's sources are small (500px) and are enlarged about 2x.
- **Partners band** heading: "Patrocinadores y colaboradores" (en "Sponsors and
  collaborators", gl "Patrocinadores e colaboradores"), since the funder sits
  in it (D-114).
- **Home press:** the Cadena SER item and its logo are removed; the Spanish EL
  PAÍS interview moves to second place. The English EL PAÍS item keeps its
  place.

## D-123 · 2026-10-20 · "El porqué" title forms letter by letter once the stage lands; David is "Director"

Founder's request: in section 2, after the section locks into place, the title
should appear forming from beginning to end, then the text beneath.

- **When.** The scroll engine (vendored, not edited) writes the panel's
  `opacity` as the page scrolls and announces nothing, so `cue-reveal.tsx`
  watches that inline style: at 0.6 or more (the pin has begun and the panel
  has faded in) it sets `data-reveal="go"` on the panel; back at 0 (scrolled
  up past the start) it sets `"wait"`, so the entrance plays each time the
  section lands.
- **How.** The title is rendered one span per letter, grouped by word so a
  line only breaks between words (`LetterTitle` in `why-what.tsx`). Each
  letter rises out of a blur 26 ms after the one before (760 ms each); the
  text beneath rises in once the last letter is mostly formed. A screen reader
  hears the plain title once; the letters are `aria-hidden`.
- **Where it does not run.** Only the pinned variant (wide screens, motion
  allowed, scripting on) has the letters; the stacked variant on phones and
  under reduced motion is unchanged. Nothing is hidden until the engine has
  written an opacity, so if it fails to load the text simply shows.
- **Team:** David Glowacki's role on the Clear Light page is "Director" (was
  "Supervisor") in all three languages. The staff app's `supervisor` access
  role is a different thing and is unchanged.

## D-124 · 2026-10-20 · The real study's fourteen session pages and 24 messages are in the Hub

The founder handed over the team's "Materiales de preparación e integración"
(v3, 2026-10-02) and "Mensajes a participantes" and asked for all of it in the
Hub. `scripts/seed-session-materials.ts` loaded it once, through the same
services the Hub uses (`--conditions=react-server`), so every row carries the
usual audit event, attributed to the staff account passed as `--actor`.

- **Session codes are now `s0`…`s6`.** S0 had already been renamed from the
  Hub; S1–S6 (`orientacion`, `cuerpos-de-luz`, …) were renamed the same way
  (`session_template.code_renamed`), so the pages sit at
  `/clearlight/estudio/sesiones/sN/preparacion|integracion`, the addresses
  the documents and messages use. Nothing in code keyed on the old codes.
- **Pages.** Twelve new pages (S1–S6) and a new published version of each S0
  page. The team's earlier S0 versions (v13, v2) are archived, not lost, and
  their cover images were carried over. Practices are CONTEMPLATION blocks,
  "Datos de la sesión" an INFO callout, the YouTube resources play in place
  (VIDEO), and the other resources are BOOKMARK cards.
- **What changed from the document.** Pages are the same for every cohort
  (D-003), so per-cohort links can't be buttons on them. "Entrar en Zoom" and
  "Unirme al grupo" became "the link reaches you by WhatsApp", and the
  messages carry the link. The study has no public WhatsApp number, so the
  "[Botón: WhatsApp]" became a contact box: "answer any of our WhatsApp
  messages", plus a link to info@numadelic.org. The S2 "guía para entrar
  en la sesión" button was left out because no such page exists yet. S6's
  "cuestionario" and "calendar app link tbc" became "we'll send you the link
  / write to you to arrange the pickup", which matches message 23. The team's
  hotlinked S0 image (a third-party shop's asset) was not carried over.
- **Messages.** One template per message, all addressed to people except
  11–22 (the WhatsApp group: `COHORT_CHANNEL`, no names). 1–6 are EMAIL
  templates whose name is the "Asunto" line (D-116). Page links are written
  out in full. Per-cohort values use `{{fecha}}`, `{{hora}}`, `{{responsable}}`
  and `{{enlace}}`. Free-form gaps use `{{instrucciones}}`: message 3's three
  questionnaire dates, the visit-time options in 8 and 23, the calendar in 7
  and the headset pickup in 21. "[teléfono]" in message 1 became
  info@numadelic.org, because no study phone is on record.
- **No automation rules.** D-116 lets an automatic email use only
  `{{nombre}}`, `{{codigo}}` and `{{cohorte}}`, and messages 3–6 need dates
  and Qualtrics links, so the rule screen will refuse AUTOMATIC for them as
  they stand. To automate one, write its link and any dates into the template
  itself, then add the rule. Message 2 (not eligible) and message 1 stay
  staff-sent in any case (CLAUDE.md rule 3).

## D-125 · 2026-10-20 · The staff Hub gets its own logo: a light orb that blends into the background

The founder supplied a new mark for the Hub: a white-violet light in a dark
sphere. It is `public/brand/hub-logo.png` (144px, from the 1024px original),
used only by the staff area: the sidebar, the header and the login page.
`public/brand/logo.png` stays as it is, because the public study pages and
the emails (`src/emails/logo.ts`) still use it.

**Blending.** The sphere's rim is near-black. In the dark theme the image uses
`mix-blend-mode: screen`, so the rim disappears into the background and only
the glow is left. `screen` would wash it out on a light background, so the
light theme instead fades the rim with a radial mask (opaque to 30%,
transparent by 70%), leaving a violet halo around the light. Checked in both
themes on the login page.

## D-126 · 2026-10-21 · The light's noise is read from an image; the home page's light is the "balanced" preset

**Blocks on one phone.** David opened the home page on his Android phone and
the light broke into large square blocks; the founder's phone, opening the
same link the same way, showed it correctly. So the cause is the phone's GPU,
not Slack or the browser. The cloud is value noise: a grid of random values,
blended across each cell. The random values were made by arithmetic on large
numbers in the shader (`fract(p * 456.21)`), and the cells only join up if the
GPU gets exactly the same answer for a grid point from both sides of it. Some
phone GPUs round that arithmetic differently, even at `highp` (D-112), and
every cell edge became a visible seam. `src/components/landing/orb-noise.ts`
now holds a 256×256 image of seeded random values that the shader reads, one
exact pixel per grid point, so every GPU gets the same value for the same
point. The fbm is unchanged, so the cloud keeps its scale and drift. Both
`energy-orb.tsx` (home) and `breath-orb.tsx` (/meditate) use it, since the
meditate light had the same weakness.

**The home page's light is now the founder's saved "balanced" preset from
/meditate** (`sz=1.25 dp=1.4 dr=1.35 gl=0.7 am=0.35 an=210 eg=1 tx=0.65 sf=1.15
co=2 fr=1.35`, palette numadelic, organic 0). The dials are baked into the home
page's shader and `home.css`, not shared with the guide, so tuning the guide
still cannot change the home page (D-120):
- shape: round (no warp), edge irregularity 1, cloud texture 0.65, softness
  1.15, core ×2, fringe ×1.35, glow ×0.7, drift ×1.35. Without the warp the
  shader also skips two of its four fbm calls;
- `--breath-size` ×1.25 (`clamp(12.5rem, 33.75vmin, 21.25rem)`);
- the breath swings 1.4 times as deep: the light from 0.476 to 1.12 and the
  glow from 0.604 to 1.08 (meditate.tsx's full − swing × depth);
- the halo gradient at 0.7 of its strength, and the hero's two side lights at
  0.35, turned 210° (the blue now comes from the right, the violet from the
  left), at the positions and sizes /meditate draws them.

The meditate guide's idle light sits mid-breath and its backdrop has a
vignette, so the two pages are not pixel-identical; the light itself is.

Checked in desktop Chrome and in a 390px frame. Not checked on David's phone
or any phone with that GPU: that is the test still to do.

The same day the founder adjusted the preset (size 1.25, depth 1.4); the
values above are the adjusted ones.

## D-127 · 2026-10-21 · The site's favicon is the Hub's light orb; numadelic.org shares the founder's photo

**Favicon.** The founder asked for the Hub's logo (D-125) as the favicon.
`src/app/favicon.ico` (16, 32 and 48 px), `src/app/icon.png` (144 px) and
`src/app/apple-icon.png` (180 px, on the page's near-black so iOS shows no
white corners) are all made from `public/brand/hub-logo.png`. They sit at the
app root, so every page carries them: numadelic.org, /clearlight, /meditate
and the staff Hub. The source is only 144 px, so the 180 px Apple icon is
slightly upscaled; a larger export of the original would sharpen it.

**Share image.** `src/app/(public)/opengraph-image.jpg` and `twitter-image.jpg`
are the founder's photo (a person meditating in a VR headset inside violet
light, turquoise clouds either side), cropped to 1200×630 round the centre,
with Spanish alt text beside them. The home page's metadata now also sets
Open Graph and Twitter titles and descriptions from `HOME_COPY.meta`, and a
large-image card. Placed in `(public)`, the image also covers the public pages
without their own (/meditate, /participar); /clearlight keeps its banner.

## D-128 · 2026-10-21 · The team's copy revision, and credentials on the team cards

The team returned the three-language copy document ("Textos Website - ES EN
GL") with edits. That document was exported around 5 October, before later
changes (the fourth joining step, the eight-person team section, the merged
partners row, the footer note's removal), so it was compared against the
5 October export cell by cell, not against the code: only the 44 cells the
team changed were applied, and everything newer in the code was kept.

- **Applied as written:** the link-preview description, the shared hero/top
  bar button ("Participar en el estudio"), the shorter "Requisitos" button,
  both hero and film alt texts, "El porqué" (queremos, crear), "para grupos
  reducidos", the split section's English eyebrow, Spanish first paragraph and
  English paragraphs, both groups' English lines and the comparison group's
  Spanish line, English S2/S3/S6, English step 01 and eligibility intro, the
  dropped "La participación es voluntaria" in the first answer (all three),
  "Participas en todo", and the English withdrawal answer.
- **Applied with a correction, to confirm with the team:**
  - "La asignación se realiza aleatorio" is ungrammatical; written as "de forma
    aleatoria".
  - "randomized control trial" / "Randomized control research study": the term
    is "randomized controlled", and a safeguard test requires it; "Group 1
    receives one treatment 1" lost its stray "1".
  - The two buttons are one string, but the document gave Galician "Participa
    ao estudo" for the bar and kept "Aplicar ao estudo" for the hero; both now
    read "Participar no estudo", matching the Spanish.
  - Galician alt texts: "cada cunhas gafas" and "sobre gafas" read as slips;
    kept "cada unha cunhas" and "cunhas gafas", applying only the removals.
  - Spanish quotes as «Clear Light Solo», with the closing full stop.
- **Not applied:** the Spanish stage title changed to English ("Program
  stages"), taken as a slip; it stays "Etapas del Programa".

Team cards gain credentials at the founder's request: "Dr. David Glowacki, MA,
PhD", and "Dr." with "PhD" for Joe Hardy, Valérie Bonnelle, Catherine Andreu
and Joana Vidal. Names are shared by all three languages, so the Spanish page
also reads "Dr." for the women rather than "Dra.".

## D-129 · 2026-10-21 · The Clear Light wordmark replaces the typed name

The founder supplied a wordmark (revised the same day from lavender to silver
letters): the light in a dark orb over
the "i". It replaces the typed "Clear Light" in the top bar, the footer, and
the headers of /participar and the legal pages (`clear-light-logo.tsx`,
`public/landing/media/clear-light-logo-v2.webp`, trimmed to 880x252).

- **Screened, not cut out.** The orb is a solid near-black disc on a
  transparent ground. Rather than editing the artwork, `.cl-logo` uses
  `mix-blend-mode: screen`, so the disc vanishes into the dark page and only
  the letters and the light show; the letters' drop shadow vanishes with it.
  On a light background it would not work, but the public site has none.
- Alt text "Clear Light" in every language. numadelic.org's home keeps its own
  "Numadelic" name, and the emails keep their orb icon.

## D-130 · 2026-10-21 · An upright tablet gets the phone layout

Founder's request: the tablet breakpoint should look very similar to the phone.
A tablet held upright (641 to 860px) already had the stacked layout, but the
phone-only refinements stopped at 480 to 760px, so it got wide lines, two
side-by-side group columns, two-column steps, stage rows, research cards and
footer, and a wide team rail.

- **The phone rules now reach 860px**, the stacked layout's own edge: the
  shared flip card for the two groups, single-column steps, stage list,
  research cards, footer, legal rows and /participar steps, the team rail and
  the stacked cookie banner. Rules for very small phones (480px and below)
  keep their widths.
- **A phone's measure on a wider screen.** Between 641 and 860px the landing's
  `main` is a centred 34rem column; the stars, colour washes and top bar still
  fill the screen. The travelling light reads element positions, so it
  follows the column.
- A tablet held sideways (wider than 860px) keeps the desktop layout.

## D-131 · 2026-10-21 · The card cut off at the edge of a sideways row fades out

Founder's request: in the home page's two sideways rows (research and press),
the card the screen edge cuts through fades towards that edge, so a visitor
sees another card is coming, at every width. Which card that is depends on the
width (the fifth on a wide screen, the second on a phone), so `paper-rail.tsx`
finds it with an IntersectionObserver on the row rather than counting: any
card less than 98% visible gets `data-peek="end"` (or `"start"` once scrolled
past on the left), and home.css dissolves it with a gradient mask and 75%
opacity. Scrolling it fully into view brings it back. Without scripting the
row is unchanged.

## D-132 · 2026-10-21 · The team row shows part of the next card, faded

What the founder meant by D-131 from the start: the Clear Light team row. On a
wide screen it showed exactly four cards filling the row, so nothing said more
were coming. The columns now leave room for part of the next card (4.35 cards
wide, 3.35 below 1100px; the phone layout already showed part of the second),
and that card fades towards the edge the same way as the home page's rows,
with the same observer in `team.tsx`. Once scrolled to the end, the card cut
off on the left fades the other way. The home page's rows keep D-131.

**Fix (same day, founder's review: "I can see a clear cut").** The gradient
spanned the whole card, so the visible sliver sat in its nearly opaque start
and the cut still showed. Both rows now share `edge-fade.ts`, which also
records the fraction showing (`--peek`), and one rule in landing.css runs the
fade across only that part: from 55% at the visible start to nothing at the
cut.

**Second fix (same day: "it pops from low opacity to full").** A per-card fade
has to switch off once the card is fully in view, and that switch showed. The
fade now belongs to the row's window instead (`.edge-fade`): a fixed gradient
at each edge with more cards beyond it, which cards glide through as the row
scrolls; each edge eases in or out (registered `--edge-start`/`--edge-end`)
when the row reaches or leaves that end. Nothing on a card changes.

## D-133 · 2026-10-21 · Centred text in balanced lines; the hero's eyebrow in two

Founder's review: centred paragraphs ended on short, lopsided lines ("each
group." alone under the trial explanation), and the hero's purple eyebrow
should sit on two balanced lines.

- **Centred blocks use `text-wrap: balance`** ("El porqué", the two groups,
  the invitation, the partners, /participar's centred notes, the home page's
  centred hero and film). The site-wide `pretty` only stops a single word alone
  on a line. Left-aligned text keeps `pretty`; balancing it would narrow every
  line. Chrome balances blocks of up to six lines and wraps longer ones
  normally.
- **The eyebrow balances, and on phones its size follows the width** so the
  longest version (Galician, then Spanish) fits two lines: 12.8px at 390px
  wide, 12px from 360px down. At 360px Spanish fits; Galician may take a third
  line on the narrowest phones rather than go below 12px.

## D-134 · 2026-10-26 · The staff app moves from `/equipo` to `/hub`

The route group folder is now `src/app/(team)/hub` and `TEAM_BASE_PATH` is `/hub`; the
navigation section for the team page keeps its path, so it is `/hub/equipo`. Earlier
entries keep the old `/equipo/...` paths as they were written. Nothing redirects from
the old address: the staff app is not public and no link to it has gone out except the
inquiry notice email, which builds its link from the base path.

## D-135 · 2026-10-26 · Session preparation and integration pages in Galician

- **Same pages, two languages.** `content_versions.locale` now uses a new
  `content_locale` enum (es, en, gl; migration 0029), the public site's
  languages (D-063). The staff app stays es/en. A page keeps one URL; the reader
  picks Español or Galego on it, through the existing language route and cookie,
  and the route now also returns to `/estudio/...` pages.
- **Spanish is the source (D-009).** A Galician version starts as a copy of the
  Spanish text ("Crear la versión en gallego" on the content's page, audited as
  `content_version.translation_started`), then goes through the same
  draft, review and publish steps. Nothing translates automatically and no
  Galician text was written for this change.
- **Fallback.** With no live Galician version, the Spanish page is shown with a
  note in Galician. Cohort pinning stays Spanish-only so a published translation
  does not double the pins.
- **To review.** The few fixed words on the page frame (`src/content/study-pages.ts`)
  are a translation to be checked by a native speaker, like the home page's. The
  text-size control's labels still follow the staff language cookie and are not
  yet in Galician.

- **Galician text loaded (2026-10-28).** The fourteen S0-S6 pages were translated by Claude
  and published in Galician with `scripts/seed-galician-pages.ts`, recorded under
  jose@metanoic.vision. The table is `scripts/session-materials/galician.json`. Session
  names, book and resource titles and addresses were left in Spanish. **Not reviewed by
  a native speaker yet.**

## D-136 · 2026-11-03 · Joana's review of the session pages

Joana Vidal reviewed the fourteen S0-S6 pages in the team's Google Doc ("Clear Light ·
Materiales de preparación e integración") and left wording proposals as comments. Her
wording is used as written, apart from keeping the existing bold and lists.

- **What changed.** 38 sentences across all fourteen pages: S0 (questions step,
  three points of support, return to the body, hand gesture, "mensaje privado" for the
  WhatsApp group link, "cristales" not "lentes" and clearer charging, the Orientación
  note), S1 ("cómo serán las sesiones" instead of "mapa del recorrido", "simplemente
  escuchar" instead of "pasar", "con tu acompañante cerca", the three-words question),
  S2 ("si prefieres no moverte...", "está bien"), S3 (intro, "del día a día" removed,
  "mirar con cariño", "necesita ser reconocida", care note, integration intro, return
  to the present, the note to a past self), S4 (intro, the amplitude question, "si algo
  se ha removido en ti"), S5 ("el grupo" instead of "el círculo", "soltar" instead of
  "dejar descansar", two-hands practice, integration intro and gesture), S6 (intro,
  three moments, "no es una obligación ni un examen", closing text, the seven-day
  practice, "Es muy importante para nosotros que lo respondas").
- **S3 care note gets the contact box.** Joana wrote "[botón de contacto] y mail" into
  it, so "Una nota de cuidado" is now a contact box (the same one each page ends with:
  WhatsApp reply line, info@numadelic.org and the email button) instead of a plain
  callout.
- **Applied for consistency, not asked for.** Her "mapa del recorrido" comment was on
  S1 preparación; the same phrase in S1 integración became "hemos repasado juntos cómo
  serán las sesiones". Her "el círculo" comment was on S5 preparación; the S5
  integración heading now says "al grupo" too.
- **Not applied.** Three October comments asking to remove the S0 and S1 practices
  were resolved by Joana herself, and on 2026-11-03 she reworded two of those same
  practices instead, so they stay. Her comment on the S2 heading ("de realidad virtual"
  instead of "en grupo") was resolved by her minutes after writing it with no change, so
  the heading is unchanged. The comments on the recruitment flow (WhatsApp from the
  landing page, the control group by WhatsApp) and on the doc's broken links are not
  page text and are left to the team.
- **How it reaches the live pages.** The pages have been edited in the Hub since D-124
  (for example S5's heading and S1's RTVE bookmark title), so re-running
  `seed-session-materials.ts` would overwrite those edits. Instead
  `scripts/revise-session-pages.ts` swaps only the listed sentences
  (`scripts/session-materials/revision-2026-11-03.ts`) on the live Spanish and Galician
  versions, through the same services as the Hub, and stops before writing anything if
  a sentence is not found. `pages.ts` carries the new text and the two Hub edits found.
- **Galician.** The 39 new strings were translated by Claude into
  `galician.json`, like D-135's. **Not reviewed by a native speaker yet.** The
  translator was moved to `scripts/session-materials/galician.ts`, shared by both
  scripts.

## D-137 · 2026-11-03 · The study's WhatsApp number on the session pages; Valérie's new photo

- **WhatsApp.** The study now has a WhatsApp number, +34 694 269 223. Every session
  page's contact box (D-124) had "answer any of our WhatsApp messages" and an email
  button because there was no number. Now the line reads "Escríbenos por WhatsApp al
  +34 694 269 223 o por correo a info@numadelic.org." and the button, "Escribir por
  WhatsApp", opens a chat (`https://wa.me/34694269223`). The email stays in the text.
  This covers the doc's "[Botón: WhatsApp]" and S3's "[botón de contacto] y mail".
  It goes live with D-136's run of `scripts/revise-session-pages.ts`, which swaps
  these two strings and the button link on all fourteen pages, Spanish and Galician,
  and keeps each page's cover image (the new version is drafted from the live one).
- **Not changed here.** The message templates (message 1 got the number in D-138). The
  landing page's "CONTACTO" marker stays gated: it also waits on an alternative
  contact route and the registry link.
- **Valérie's photo.** Her team card uses the photo the founder sent on 2026-11-03.
  The background was removed with rembg (`isnet-general-use`) into
  `portraits/Transparent/valerie-bonnelle-2026-11.png`, and her row in
  `scripts/team-portraits.mjs` was re-measured (head top read at the solid hairline,
  not the backlit strands, so her face matches the others' size). Only her card was
  replaced; the other cards were not regenerated.

## D-138 · 2026-11-03 · Founder decisions: floating WhatsApp button, message fixes, S2 heading

The founder answered the open points left by D-136 and D-137.

- **Floating WhatsApp button on every Clear Light page** (Joana's proposal: older
  participants read WhatsApp, not email). `src/components/whatsapp-button.tsx`, placed
  by a new `src/app/(public)/clearlight/layout.tsx`, so it is on the landing page,
  `/participar`, the legal pages and the study pages, and not on the founder's home
  page or the breathing guide. A plain `wa.me` link with a prefilled first line ("Hola,
  tengo una pregunta sobre el estudio Clear Light."), opened in WhatsApp: no script and
  nothing sent until the person presses send, so no cookie-policy change. Icon only on
  phones, icon and "¿Dudas? Escríbenos" from `sm` up, bottom right, above the safe area.
  A darker green than WhatsApp's (#0E7A6E) so the white label passes 4.5:1. While the
  cookie banner is open it sits above the button. Copy in es/gl/en in
  `src/content/contact.ts`, which is now also where the study's email and number live.
- **Message templates.** Message 1 (eligibility email) now gives the WhatsApp number as
  well as the email. **The S0 visit is about two hours**: messages 8 and 23 said "como
  máximo una hora y media" and now say "La visita durará unas dos horas.", matching the
  S0 page (this settles D-124's open question for the visit; message 23 is the closing
  visit and follows the same answer). These go live with the same run of
  `scripts/revise-session-pages.ts`, which swaps just those sentences in the live
  templates and passes every other field (English body, session, active) through.
- **S2 heading** takes Joana's change after all: "Hola, llega el momento de ponerse las
  gafas de realidad virtual." (same script, both languages).

## D-139 · 2026-11-03 · David's landing copy requests: English hero line removed, "Live in Spain" criterion

David Glowacki commented on the team's "Textos Website - ES EN GL" document.

- **English hero line removed.** "Spanish-language research study being carried out in
  Spain." is gone: David found it awkward, and the participation criteria already say
  it. `HERO.eyebrow` is an empty string and the hero renders no eyebrow when it is
  empty (the title then has no top margin). The founder then asked for the Spanish line
  ("Estudio de investigación en España con asignación al azar...") to go too, and the
  Galician one went with it. Random assignment is still explained in "Los dos grupos
  del estudio" and the FAQ; the hero's support line still says "Este estudio
  investiga...". The translation shape test now allows a translation to be empty
  where the Spanish is.
- **Third participation criterion**: "Vivir en España." (es, gl) / "Live in Spain."
  (en), after "Hablar castellano.". This is the listed text only; nothing in the app
  checks eligibility (CLAUDE.md rule 3), and the "CRITERIOS" marker still gates the list
  until the full approved set is in.

## D-152 · 2026-11-18 · The team is emailed about each new application, like a new consulta

The founder: Joana and Cathy (and the team) should be told automatically when a
new application or consulta arrives. Consultas already did this (D-088, D-119);
applications told nobody, staff only saw them in Solicitudes.

- **One recipient list for both.** `staffNotificationRecipients` (new,
  `src/services/staff-recipients.ts`) is the consulta notice's list, moved out
  of `inquiries.ts`: everyone active with `inquiries.manage` in the study, unless
  `notify_staff_of_inquiries` is off, plus the team mailbox. In CLP today that
  is Jose (ADMIN), Cathy (STUDY_MANAGER), Joana (RESEARCHER) and
  joseeduardo.montemayor@usc.es (mailbox). Joana and Cathy were already on it;
  nothing about them is stored separately. Adding or removing someone is done
  through roles in Equipo, not a second list. The settings checkbox label now
  says it covers both.
- **The application notice** ("Nueva solicitud en el Hub de Clear Light")
  names nobody and carries no contact detail, only the number of applications
  still SUBMITTED and a link to Solicitudes; the details are read in the Hub.
  Sent from the public form's `after()`, after the applicant's own
  confirmation email (D-151), best effort and logged, never failing the form.
  A repeat inside the dedupe window sends nothing.
- **Capped at 5 an hour per study**, because `/participar` has no rate limit of
  its own: over that, the notice is skipped and logged; the Hub lists everything.
- Not audited, like the consulta notice: it is a notification to staff, not a
  research or permission change, and records no participant data.
- Only the public form notifies. A staff Qualtrics intake (D-031) is entered by
  the team itself.

## D-153 · 2026-11-22 · The application form asks for the country of residence

The founder: applicants should say where they live, so the team can filter
those in Spain from those who are not. Applications already in are completed by
hand. Chosen with the founder: a required country list, not a yes/no and not a
city.

- **What is stored.** `participant_contacts.residence_country` (migration
  0034), an ISO 3166-1 alpha-2 code checked by the database (`^[A-Z]{2}$`) and
  by `isCountryCode`. It is contact data (Category A, D-014 allows location):
  read with the name, email and phone under `participants.contact.read`, and
  erased with them. Never free text.
- **The form** (`/participar`) gains one required `<select>`, "País de
  residencia", Spain first and the rest by name in the visitor's language
  (`Intl.DisplayNames`, so no list to translate). This widens D-086's
  "exactly three facts" to four; the step copy and the privacy policy (es, en,
  gl) now say so. The policy wording is the minimum change and still needs the
  same legal review as the rest of that page.
- **Reapplying.** The public route still never overwrites an existing person's
  contact details, but fills in a country nobody has recorded yet, so someone
  who applied before the question gives it when they apply again.
- **By hand.** The participant page shows the country under the contact
  details, editable from a list by `participants.manage`, audited as
  `participant.residence_country_set` with the code before and after.
- **The filter.** Participantes (list and kanban) and Solicitudes (every view,
  the kanban included) have "En España / Fuera de España / País sin indicar"
  chips, shown and applied only to viewers with `participants.contact.read`.
- **Not a rule.** Nothing excludes, flags or routes anyone by country: no
  eligibility, next-step or automation code reads it (a test pins this).
  Whether living outside Spain rules someone out is the study team's call,
  made by a person.

Not done: the country is not shown on the cards themselves, only on the
participant page and through the filter; a staff Qualtrics intake (D-031) does
not ask it. The demo seed now gives its people a country (mostly ES).

## D-155 · 2026-12-10 · The evaluation is recorded on the Solicitudes card

The team now runs the evaluation in Qualtrics and comes to the Hub knowing the
outcome. Joana's request (relayed by the founder, 2026-12-10): each application
card offers **Incompleta, Prueba, Continúa, No continúa**, and "No continúa"
asks for a reason from her list.

- **Statuses (migration 0036).** `application_status` gains `INCOMPLETE` and
  `TEST`, both non-terminal. "Continúa" is the existing
  `ACCEPTED_FOR_SCREENING`, "No continúa" the existing `NOT_PURSUED`; only the
  Spanish labels changed. "Prueba" is assumed to mean a test submission made by
  the team (not a trial participant); it is a label and can be renamed in the
  message files if that is wrong.
- **One transaction.** `recordEvaluationDecision` sets the status and records
  the eligibility result through the same path as the participants board
  (`recordEligibilityMoveIn`): Continúa → ELIGIBLE, No continúa → INELIGIBLE with
  the reason. Both audited. Dragging a card to Continúa goes the same way; it
  can no longer be dropped on No continúa, because a reason is required.
  The Evaluación page stays for now but is no longer where the decision starts.
- **Reasons.** Configuration rows (`eligibility_reasons`), created by
  `scripts/seed-evaluation.ts` for CLP: No reside en España (LOGISTICS);
  No tiene una enfermedad potencialmente mortal; Problemas de salud mental
  graves; Deterioro físico que impide la participación en el estudio;
  Percepción de amenaza menor que 5 (DID_NOT_MEET_CRITERIA); Otros (OTHER, with
  the new `requires_note`, so the note says which). Other active INELIGIBLE
  reasons are retired, not deleted.
- **Researcher decision on clinical wording.** Several reasons name the
  criterion, which `research-data-boundaries.md` normally avoids (D-030). The
  founder chose to store them exactly as Joana listed them. Recorded here as the
  researcher's decision; whether it fits the data-protection approval is an open
  question below. No score or answer is stored.

## D-156 · 2026-12-10 · Evaluation emails are sent by a person pressing a button

The founder: "do not send anything yet, make a button for the human to send".
Recording Continúa or No continúa sends nothing. The card then shows
"Enviar correo", which previews the rendered email (subject and body, name
filled in) and sends only on "Enviar". After sending it shows the date.

- Through `deliverAutomaticEmail` (the single path to an inbox), which now takes
  an optional `sentBy`: the `communications` row names the person and the audit
  row is `communication.sent_by_staff` with a STAFF actor. One send per
  application and template (idempotency key). Refused, with a reason shown, if
  the decision is not recorded, no template is configured, the template uses
  more than nombre/codigo/cohorte, no address is on file, or mail is not set up.
- **Which template** is study configuration: `studies.evaluation_continue_template_id`
  and `evaluation_decline_template_id`, chosen in Configuración → "Correos de la
  evaluación" (audited `study.evaluation_templates_changed`). Nothing in code
  knows m01/m02 (rule 6).
- **Wording** is Joana's, exactly (founder's choice: no newsletter, meditation or
  app mention in the decline email): m01 "Clear Light: ¡ya formas parte del
  estudio!", m02 "Clear Light: respuesta a tu solicitud". Written into the
  templates by `scripts/seed-evaluation.ts`. This supersedes the m01 swap of the
  session revision (its test is skipped with a pointer here).
- Needs `applications.manage` and `participants.contact.read`.

## D-157 · 2026-12-10 · Participant codes come from the arm letter and the cohort number

The team: Cohorte 1 intervención P011, P021, P031…; control C011, C021…
(letter + participant number + cohort number). Founder's answers: the code
**replaces** the participant's main code; the participant number is two digits,
restarting in each cohort, followed by the cohort number as it is (cohort 10 →
P0110).

- `study_arms.participant_code_prefix` (one capital letter) and `cohorts.number`
  (unique per arm) are set in the UI (Configuración, cohort edit form). Neither
  is hardcoded.
- Adding someone to a cohort, or moving them, gives them the next free number in
  that cohort (`assignCohortCodeIn`), if the cohort has a number and its arm a
  letter; otherwise the code is left alone. The code can also be typed by hand
  on the participant's page (`setParticipantCode`). Both audited as
  `participant.code_changed` with the old and new codes, which is where the code
  used in the Qualtrics link remains traceable.
- The format constraint now also accepts `[A-Z][0-9]{3,8}` next to the old
  `P-…` codes. Numbers are not reused after someone leaves; 99 per cohort.

## D-158 · 2026-12-10 · A control cohort's emails start with a button, and replies are tracked

The control group has no sessions, only three questionnaire touch points
(m04–m06 on the cohort's dated plan, D-136). Founder: after creating the control
cohort and adding people, a button activates the automated emails; WhatsApp
reminders for those who do not answer; a responded / not responded measure.

- **Activation.** `cohorts.plan_activated_at`; the processor ignores plans of
  cohorts not activated. "Activar envíos automáticos" in the cohort runs the due
  entries at once; "Desactivar" stops them. Audited. Cohorts with entries
  already processed were marked activated by the migration, so nothing that
  worked stops.
- **Follow-up.** A plan entry can expect a response and name a reminder
  template. `cohort_plan_responses` holds one row per member and entry:
  pendiente / respondido / no responde, reminders sent and when. The grid in the
  cohort shows the counts as progress, the reminder text to copy (name filled
  in), and a button that records the reminder (`recordSend`). A person marks who
  answered; nothing reads Qualtrics.
- **Reminder texts** m26/m27 (control group, WhatsApp) are drafts written by
  `scripts/seed-evaluation.ts` for the team to review.
- **The questionnaire emails still contain `{{enlace}}`**, so they stay "copy and
  send by hand" until the Qualtrics links are written into m04–m06. Activation
  only affects emails that can be sent automatically.

**Deployment order.** Run migration 0036 before deploying (the pages select the
new columns). Then `npx tsx --conditions=react-server scripts/seed-evaluation.ts
--actor=<email> --dry-run`, then without `--dry-run`. Then set the arm letters
(P, C) and the cohort numbers in the Hub.

## Open questions for researchers

- D-136: Joana suggested moving the control group's emails (welcome, Qualtrics,
  follow-ups) to WhatsApp. José replied that direct WhatsApp messages could be added
  alongside the email automations. Which of those messages should also go by WhatsApp?
  (The landing page's WhatsApp link was settled in D-138.)

## D-136 · 2026-10-28 · S0 and POST are individual visits tied to the headsets; the control group gets a message plan

The founder's design pass on the Hub. S0 and POST are the only in-person
meetings, held one participant at a time, and they are when the team delivers
and collects the headsets. The control group has no sessions and only gets
emails (and probably a WhatsApp reminder).

- **Individual sessions (migration 0030).** A session template now says how it
  is scheduled: `GROUP` (one date for the cohort, as before) or `INDIVIDUAL`
  (a date per participant, `participant_visits`), and whether that visit
  `DELIVERY`s or `PICKUP`s the headset. It is set in Configuración → the
  session's "Cómo se programa", so nothing in code knows which session is S0
  (rule 6). In the cohort, an individual session lists every member with a date
  field and, when it hands a headset over or back, which headset they have.
  Setting a date never moves a device: hand-over and return stay staff actions
  on the assignment.
- **VR logistics** is three tabs: Asignación, Incidencias, Inventario. Asignación
  lists every member of a live cohort that runs sessions (cohorts that follow
  another, i.e. control, are left out), with the cohort, the headset, and the
  delivery and pickup dates — planned (their DELIVERY/PICKUP visit, else the
  assignment's expected return) and done (the hand-over/return milestones).
  A headset is assigned from the person's own row. An open assignment of
  someone no longer in such a cohort is listed below the table.
- **Inventory.** A headset can be renamed (code, model, serial; `device.updated`)
  and removed: deleted if nothing ever referred to it, otherwise deactivated
  (`devices.active` already existed for this), refused while it is out. The
  reported error ("the data is not valid, or that status change is not
  allowed") came from a code with a space (or a character such as `#` or `/`)
  failing `DEVICE_CODE_PATTERN`; spaces now become hyphens, and a code that
  still does not fit gets a message saying what a code may contain.
- **The control group's template.** A cohort that follows another
  (`paired_cohort_id`, D-116) shows a "Plan de comunicación" instead of the
  timeline and sessions: the followed cohort's session dates for reference, and
  a list of messages, each with a date and its text to copy. An EMAIL that the
  D-116 limits allow is sent at that time by the processor
  (`cohort_planned_messages`, `processDuePlannedMessages`, through
  `deliverAutomaticEmail`); anything else is labelled "Copiar y enviar a mano"
  with the reason. This extends D-116 from "a rule" to "a date a person set";
  the channel, audience and variable limits, the single delivery path, the
  SYSTEM audit rows, no retries and the alert on failure are all unchanged.
  Managing the plan needs `communications.manage`.
- **POST.** `scripts/seed-post-visit.ts` (run once after the migration, through
  the services, like D-124) marks S0 as an individual delivery visit, adds a
  "Post" stage and a `post` session after S6 as an individual pickup visit,
  moves message 23 there, rewrites message 24 (three months later) to carry the
  personal results PDF and the AnumaXR download with its unlock code, and adds
  `m25-post-control`, the control group's email for the same moment. The
  AnumaXR link and code are not on record, so both messages use
  `{{instrucciones}}`; the control email stays copy-only until they are written
  in.
- **Dates typed in the study's timezone.** The new date fields read and write
  wall-clock time in the study's timezone (`src/lib/study-time.ts`). Older forms
  still use `new Date(value)`, i.e. the server's zone (UTC on Vercel) — see the
  open question.

## D-137 · 2026-10-28 · Solicitudes is where applications and screening are managed

The founder: moving an application between statuses, then scheduling the
screening on the participant, then recording it on Evaluación was "a lot of
places for what could be managed in one area".

- Solicitudes opens as a gallery of cards; the view switch reads gallery ·
  kanban · list, with the status filter under it. Recording a Qualtrics
  response is a header button and a modal that closes on success.
- Each card changes the application status through the allowed moves; once it
  is "Pasa a evaluación" a date field books the screening; once booked, a
  "Registrar resultado" modal uses the existing screening forms (result and
  reason, or no-show/cancelled). Same services, same audit rows, same
  permissions. The result is always typed by staff (rule 3).
- Opening a card opens the participant: the application only holds name and
  contact (the answers are in Qualtrics). The application page still exists.
- A compact row of recruitment counts from Study Flow sits at the top. The rest
  of Study Flow moved to the Hub overview; Evaluación keeps its queue and points
  to Solicitudes.

## D-138 · 2026-10-28 · Design pass on the Hub

- **Cohort cards.** The open card's glow sat 1.5px inside its gradient border
  and the column's scroll box clipped the hover shadow into a hard grey
  rectangle. The glow now sits on the border, the card is not clipped, and the
  column has room inside its scroll box.
- **Session rows** in a cohort show the timeline's stage glyph (`StageGlyph`,
  same shape and colour by position) and tint on hover.
- **Creating a cohort** closes the modal (`ClosingDialog` + `useCloseOnSuccess`,
  reused for the device editor and the Qualtrics intake).
- **Shared study pages** take the page's own title, without "· CLP Hub", and a
  description of the study rather than of the platform, in the reader's
  language (`studyPageMetadata`).
- **Calendar.** Month-view sessions are larger, brand-tinted chips with the time
  (`.cal-event`); the agenda's day headings are bolder and in the brand colour
  (`--cal-day-ink`, per theme).

## D-139 · 2026-10-30 · Digital consent records itself; physical consent is a tick; S0 and POST are cards

The founder: the consent is in the Qualtrics application, so everyone has
consented digitally before applying, and only the intervention group consents
again, on paper, at S0. For the team that is one thing to record: the physical
consent, as a check.

- **Digital consent is written by the Hub, never by the team.** The enrollment
  pipeline and `ALLOCATION_WITHOUT_CONSENT` both rest on the row, so it stays a
  row; only the manual step goes. `ensureDigitalConsent` runs inside the
  transaction of the moment the Hub knows a Qualtrics response exists: recording
  a Qualtrics intake, an application passing to screening, and an allocation.
  Interest alone does not count: someone can leave a name on the public page and
  never open the questionnaire. A withdrawn or declined consent is left alone.
  `decided_at` is when the Hub recorded it; the acceptance itself is in Qualtrics.
  `scripts/backfill-digital-consent.ts` catches up people already in the Hub.
- **Physical consent is one tick** (`setPhysicalConsent`), on the participant and
  on the visit card. Ticking reveals the study's configured authorizations
  (D-032), never pre-ticked, recorded with the tick. The form-version field and
  the start/decide steps are gone; `version_label` holds a fixed label.
- **A mistaken tick is VOIDED (migration 0031).** The history is the record of
  what people agreed to, so "undo" cannot be a withdrawal and cannot delete the
  row. `VOIDED` is a new status, set only by the service, never in force, audited
  as `consent.voided`. A real withdrawal is still recorded on the participant,
  under the consent's history.
- **What a visit collects is configuration.** `session_templates.visit_checks`
  (`PHYSICAL_CONSENT`, `QUESTIONNAIRE`), set in Configuración, so nothing in code
  knows S0 or POST (rule 6). The consent check appears only where the cohort's
  arm has `requires_physical_consent`; a cohort with no arm keeps it.
- **Individual sessions show a card per member**: date and time, headset, and
  that checklist. The questionnaire tick is `questionnaire_captured_at` on the
  visit: that it was filled in, never an answer (rule 4). It needs a booked date,
  and the date cannot be cleared while it is ticked.
- **Next step.** `RECORD_DIGITAL_CONSENT` is gone, and `RECORD_PHYSICAL_CONSENT`
  moved after `ASSIGN_COHORT`, because it is signed at a visit the cohort books.
- `seed-post-visit.ts` now also makes S0 in person with the consent check, and
  gives POST the questionnaire check.

## D-140 · 2026-10-30 · The initial visit opens from the S0 card; message 24 drops the questionnaire

Answers the two questions D-139 left open.

- **One appointment, one date.** `initial_visits` stays: it holds the responsible,
  place, notes and outcome. A session with the `INITIAL_VISIT` visit check
  (migration 0032, configuration) keeps it in step with the card:
  `setParticipantVisit` calls `syncInitialVisit` in its transaction. Setting a
  date opens or moves the visit, clearing it cancels an open one, a completed
  visit is never reopened, and after a no-show a new date is a new row.
- **A button and a modal on the card**, reusing the participant page's panel
  (`CareDetails`). The date is booked only on the card, so the participant page's
  booking form, `scheduleInitialVisit` and its action are gone, and that panel
  says where to book. Permissions are unchanged: `participants.read` to see,
  `participants.manage` to act.
- **Message 24 no longer asks for a questionnaire.** The founder confirmed it is
  the same one collected in person at POST. The control group's `m25` keeps its
  link: that group has no visit.
- **S0 is in person and S1 is on Zoom**, correcting the seeded programme, on both
  the session templates and their stages. `seed-post-visit.ts` applies it.

## D-141 · 2026-10-30 · The participants board opens by default and moves any card

The founder: Kanban should be the default view of Participantes, and dragging a
card between columns should change its status. Supersedes the part of D-067 that
kept the board to ELIGIBLE/WAITLIST for people with an open screening.

- **`?vista=list` now names the list**, as on Tareas (D-067 onward); the bare URL
  is the board. Links that filter by eligibility carry `vista=list`.
- **A drop records a determination made elsewhere, as a screening result does**
  (`recordEligibilityMove`, through the same write, audit rows and events).
  Someone with no open screening gets one created and completed in the same
  transaction, so every result still has a `screenings` row. That row has no
  appointment date, and it does not move the recruitment status.
- **INELIGIBLE and REVIEW_REQUIRED ask for the reason in a dialog on drop**
  (`confirmMove` on the generic board, before the transition, because a dialog
  opened inside one would never paint). The card stays put until it is given;
  cancelling leaves everything as it was. WAITLIST's reason stays optional, so
  that drop asks nothing.
- PENDING is still never a target: "not looked at yet" stops being true once a
  result exists (`canTransitionEligibility`).
- A drop has no external reference field; the screening form keeps it.

## D-142 · 2026-10-30 · The participants board's cards edit in place

The founder asked for some properties on the Kanban cards to be editable on the
spot. Chosen for what staff change most on someone they are scanning a column
for: name, phone, email, cohort and the two responsibles. Each goes through the
action the participant page already uses, so permission and audit are the same.

- **Cohort is offered only while the person has none.** Moving someone already in
  a cohort asks for a reason (`TransferCohortForm`), which stays on their page.
  An arm that doesn't match is refused by the server, and the card says why.
- **Dropdowns save on change**; contact fields keep their pencil and Guardar.
- **The properties start folded behind a chevron on each card**, showing the
  name and cohort, so a column stays scannable.
- Eligibility, enrollment and consent are not on the card: the first is the
  column, the others are records with their own steps.
- Viewers without the permission see the same rows as plain text. The drag
  preview has no controls, because a second copy of a card's forms under the
  pointer would hold its own state.
- `listParticipants` now returns email and phone, under the same
  `participants.contact.read` gate as the name.
- **The cards take the cohort cards' edge glow**, in the person's group colour.
  The colour says which group someone is in, so it comes from the arm list gated
  on `randomization.read`; a viewer without that sees the default colour. Only
  this board has it: Solicitudes and Tareas are unchanged.

## D-143 · 2026-10-30 · VR logistics: inventory first, people like cohorts, a board and a map

The founder asked for the inventory first; headset assignment laid out like the
cohorts, with a cohort filter and the menus opening beside the grid; delivery
dates booked there and connected to S0; the edge glow; a Kanban of headset states
per person; and a location input with a map tab.

- **Tabs:** Inventario (the default), Asignacion, Incidencias, Mapa. Links that
  meant the old default now say `?vista=asignacion`.
- **The grid reuses `CohortWorkspace`**, so opening a person moves the cards left
  the same way. It is driven by `?participante=`, and `?cohorte=` filters.
- **A date here is the same `participant_visits` row as the S0/POST card**, so
  there is nothing to keep in step, and moving it also moves the initial visit
  (D-140). Booking stays a plan: it moves no headset (D-136).
- **The LOGISTICS role can book only hand-off visits.** It has no
  `sessions.manage`, so `setHandoffVisitAction` asks for `logistics.manage` and
  the service refuses any session with `device_handoff = NONE`.
- **The board moves the device status, not the milestones.** A drop is
  `setDeviceStatus`. The hand-over and return stay dated records a person makes in
  the panel, so a card in Entregado can still be missing its hand-over.
- **Location is a typed place plus a pin placed by hand on `devices`** (migration
  0033). Out with a participant it is their home, so:
  - it is read and written only with `participants.contact.read`; without it
    there is no location and no Mapa tab, for viewers and in the data sent to them;
  - the audit row says it changed and whether it has a pin, never the place;
  - reaching RETURNED, by milestone or by status, erases it;
  - the pin was a click, with no address search. D-145 changed that.
- **Leaflet with OpenStreetMap tiles** (new dependency). Tiles are the one thing
  fetched from outside: OpenStreetMap receives the area viewed and the viewer's
  IP, never an address or a name. Their public tile server suits this volume.
- Cards glow in the default colour, not the group's as in Cohortes: this role may
  not hold `randomization.read`, and the colour would say who is in which group.

## D-144 · 2026-10-30 · Headset setup is no longer tracked

The founder: all headsets are already configured, so the setup state is not needed.

- **Gone from the product:** the "Estado de configuracion" form and badge, and the
  CONFIRM_SETUP step, which would otherwise ask every delivered headset to confirm
  something nobody tracks. After receipt, the next step is the return.
- **The columns stay.** `device_assignments.readiness` holds what was reported, and
  dropping it would erase that for no gain.
- **`vrNotReady` now means a reported problem, not a missing report.** New
  assignments stay UNKNOWN for good, so the old reading would have made the
  `VR_NOT_READY_BEFORE_SESSION` alert fire for every headset. Only the DEMO study
  has such a rule, and nothing can now trigger it on a new assignment. Reporting a
  headset that does not work is an incident.

## D-145 · 2026-10-30 · A headset's location can be searched from what was typed

The founder expected the location field to place the pin. This reverses D-143's
"no address search", knowingly: the text can be a participant's home address, and
it goes to a third party.

- **Buscar sends the typed text to OpenStreetMap's Nominatim and nothing else**:
  no participant, code or study. It runs from the server, so Nominatim sees this
  application and not the staff member's IP, and the text is not logged here.
- **On a button, not on typing or on save.** Each send is a choice someone made,
  and Nominatim's terms forbid search-as-you-type. The form says what the button
  does and asks for no names.
- **Several matches are offered to choose from**; one is placed directly. Either
  way the pin is only kept on Guardar, and a click on the map still moves it.
- Nominatim is a free public service (one request a second) with no agreement
  behind it. If the institution objects, or volume grows, this is one file to
  replace: `src/services/geocoding.ts`.

## D-146 · 2026-11-09 · Every staff form reads dates in the study's timezone

Founder approval, as part of preparing for a stress test. D-136 left this open:
the older forms parsed `datetime-local` with `new Date(value)`, which reads it in
the server's zone (UTC on Vercel). A session typed as 18:00 was stored as 18:00
UTC and shown as 19:00 or 20:00 in Madrid.

- Session scheduling, screening booking, allocation date, a headset's expected
  return and a task's due date now go through `parseStudyLocal`
  (`src/lib/study-time.ts`), like the visit and plan forms already did.
- Date-only fields have a fixed time of day: an expected return is the start of
  that day, and a due date is 23:59 of it, both in the study's zone.
- Display was already right: every staff screen formats in `study.timezone`.
- **Records saved before this change keep their shifted time.** That's fine on
  synthetic data. Fix any real record by hand rather than with a migration,
  because nothing records which zone an old value was typed in.
- `tests/study-time.test.ts` pins the conversion, including both DST
  changeover days, and fails if a staff action goes back to
  `new Date(parsed.data…)`.

## D-147 · 2026-11-09 · Load testing with k6; rate limiting in the Vercel firewall

Founder decisions for the stress test:

- **Rate limiting lives in the Vercel WAF, not in the app.** No counter table
  and no IP address are stored here, which keeps D-015's "IP addresses are not
  stored". The rules are documented, not committed, in `docs/load-testing.md`,
  and someone with Vercel access has to set them up. The trade-off: the limits
  aren't in version control and nothing tests them.
- **No captcha yet.** Rate limits plus the honeypot cover a stress test. A
  captcha sends visitor signals to a third party, so it waits for the privacy
  and cookie review.
- **`scripts/load/hub-load.js` (k6)** covers public reads with a 3× spike, staff
  browsing, application and contact submissions, and the cron processor. Every
  write scenario is opt-in, and writes are refused against the production
  host. Forms are submitted the way a browser without JavaScript would (the
  page's hidden React inputs plus the fields, as multipart), so the script
  doesn't depend on build-specific action IDs.

## D-148 · 2026-11-09 · A scripted, lived-in DEMO study for presentations

Founder request: show the Hub "working in a real life scenario".
`scripts/seed-demo-scenario.ts` builds one in DEMO. It is synthetic only:
invented names, `demo.*@example.com` addresses and `+34 600 0xx` numbers.

- **Through the services, not raw inserts.** Every row carries the same
  invariants and audit events as the UI writes (rule 5). The one direct write is
  back-dating `applications.submitted_at`, which is not research- or
  permission-relevant, so the funnel isn't all "today".
- **Who did what.** Actions are attributed to the deactivated placeholder
  accounts, whose display names are the team's first names. The audit trail
  reads naturally without claiming a real person did something they didn't.
  Tasks are assigned to the real team members who hold a DEMO role, so they
  show under "Mis tareas".
- **Arms are recorded outcomes** of an imaginary external allocation
  (`DEMO-ALEA-…` references), as every allocation in this system is.
- **Shared database.** Staging also holds the real CLP study, so the script
  touches nothing outside DEMO and leaves recruitment settings alone. Re-running
  `npm run db:seed` would re-open recruitment on DEMO, which could redirect the
  live form.
- Recording a public question emails the team a notification when mail is
  configured. On the first run the provider rejected it (403), so nothing was sent.

## D-149 · 2026-11-10 · Trello shows the board's lists and cards, read server-side

Founder request: the Trello embed "only shows a bookmark". Trello's documented
compact embed is a board preview, never its lists, and trello.com can't be
framed (`frame-ancestors`). So `getTrelloBoard` (`src/services/trello.ts`) now
reads the board from Trello's public REST API, and Tareas draws it read-only.

- **No key, and the board's own sharing setting is the switch.** The API
  answers without credentials for a "public" board and refuses a private one.
  Making the board private turns the view back into the plain link, the old
  fallback.
- **This reverses D-068's "no card data touches this server".** Card names,
  labels and due dates now pass through it. They are fetched per request with
  `cache: "no-store"`, never stored or logged, and descriptions, comments,
  members and attachments are not requested. The board holds general project
  tasks; it must not hold participant data, because anything on it is public.
- Still read-only: every card links to Trello, where changes are made. Writing
  back stays an open question.
- A slow or failed read (5 s timeout) logs `trello.board_unavailable` and falls
  back to the link.

## D-150 · 2026-11-10 · A missing exclusion reason can be added afterwards

The flow summary said "1 exclusion has no recorded reason. Complete them…", but
nothing in the Hub could complete one. Exclusions saved before migration 0007
could have no reason, and re-recording the result makes a new screening while
the old one keeps the gap.

- `completeExclusionReason` (`services/participant-ops.ts`) sets the reason,
  and optionally the one-line note, on a completed INELIGIBLE or
  REVIEW_REQUIRED screening that has none. It only fills a gap: it refuses a
  screening that already has a reason and never changes the result. The same
  `validateReason` rules apply as when recording. It needs `screening.manage`
  and audits `screening.reason_completed` with the reason's code and category
  (the note's content is not snapshotted, as in `screening.completed`).
- The participant page flags such a screening "Sin motivo registrado" with an
  "Añadir motivo" button. The overview warning now links each affected
  participant by code.
- Correcting a reason that already exists is still not offered. That stays
  with the open question on correcting determinations.

## D-151 · 2026-11-11 · An automatic "we have your application" email, sent right away

The founder: applicants should get a branded email confirming their application
and telling them the next step (the team will contact them). The mechanism had
existed since D-116, but nothing reached anyone:

- **CLP had no rule.** No automation rule on `APPLICATION_SUBMITTED` existed in
  the real study (DEMO's is a MANUAL WhatsApp). Created through the services,
  so both are validated and audited, as Jose (ADMIN): template
  `m00-solicitud-recibida` (EMAIL, one participant, stage
  `APPLICATION_RECEIVED`, subject "Clear Light: hemos recibido tu solicitud",
  only `{{nombre}}`) and rule `solicitud-recibida-email` (AUTOMATIC, offset 0,
  condition `participantActive`). Both are configuration and can be edited or
  switched off in the Hub; the wording is the team's to change.
- **The processor runs once a day** (07:00 UTC on Vercel Hobby, D-116), so
  even with a rule the email would arrive the next morning. The public form now
  calls `processAutomaticActionsForEvent` from `after()`, once the application's
  transaction has committed: only that event's AUTOMATIC messages that are
  already due go out, through the processor's own per-action path (claim
  PENDING → READY, send, `communications` row, SYSTEM audit, alert on failure).
  Everything else still waits for the cron, which picks up anything this missed.
  The visitor never waits on the mail provider.
- **Delivery configuration** is outside the code: in Vercel, `MAIL_FROM` must be
  on the verified domain (`info@numadelic.org`, not `onboarding@resend.dev`,
  which only delivers to the Resend account owner), and `MAIL_ALLOWED_RECIPIENTS`
  must be unset, or applicants not on that test list are refused and each one
  raises a CRITICAL `EMAIL_NOT_SENT` alert. `.env.local` keeps both test values.

Not changed: the email is Spanish for everyone (automatic delivery uses
`body_es`; an English body would need delivery to read the participant's
locale). A staff Qualtrics intake also emits `APPLICATION_SUBMITTED` but has no
email on file (D-031), so the rule fails for it at the next cron with an
`EMAIL_NOT_SENT` alert naming the code; that route is rarely used now that
`/participar` collects the email. Repeat submissions inside the dedupe window
send nothing. Checked: the rendered email in the branded frame (screenshot),
typecheck, lint, build, tests; not yet sent end to end from production.

## D-154 · 2026-12-04 · Headsets travel by courier; the site answers "how much time"; papers get abstracts

The team changed the study's logistics: instead of taking the headset to each
participant's home at S0 and collecting it at POST, it is posted with a return
label. The founder's answers (2026-12-04): S0 becomes a one-to-one video call
with the preparation session in VR; the paper consent travels in the box and is
sent back signed; the Hub records the courier tracking numbers for both legs.

**Public site (`/clearlight`, es/en/gl).**
- Section 5's fourth step and the "Uso de las gafas" FAQ say the headset is
  posted, with a return label and the paper consent, set up together on a
  one-to-one video call, and sent back by courier at the end.
- A question from the Nirakara talk ("¿cuánto tiempo hay que dedicarle al
  día?") gets a direct answer: the first FAQ item under "¿Este estudio puede ser
  para mí?" is now "Cuánto tiempo hay que dedicarle": 7 sessions of about an hour
  (45 to 90 minutes), one a week, over about 6 weeks, not daily. The team had
  suggested "6 sessions, 1 hour, 3 to 4 weeks"; the founder chose the Hub's
  configured programme (S0 at day -7, S1 to S6 weekly to day 35) so the page and
  the Hub agree. If the programme changes, this text changes with it.
- Each research card has two plain-language sentences from its paper's abstract
  instead of one line (team request, for orientation). The Clear Light pilot's
  card says it had no comparison group, which is what this trial adds.
  Paper 4's abstract was read from Semantic Scholar/OpenAlex (Springer requires
  sign-in); the other three from the publishers and PMC.

**Hub.**
- **Tracking (migration 0035).** `device_assignments.shipment_tracking` and
  `return_tracking`, typed in the person's panel in Logística VR, saved together
  (`setAssignmentTracking`, `logistics.manage`). Letters, digits, spaces and
  `. _ / -`, at most 64. The audit row `device_assignment.tracking_updated` says
  which are set, never the values: a courier's tracking page can show where the
  parcel went, which is the participant's home (same rule as the location, D-143).
- **Wording.** Staff strings no longer say the headset is handed over or picked
  up at a visit: Envío / Devolución, "Registrar envío", "Enviar las gafas",
  "sesión inicial" for the initial visit (whose record, `initial_visits`, is
  unchanged), "Cuestionario completado", consent "en papel". The device state
  machine already had SHIPPED and RETURN_IN_TRANSIT; PREPARING → DELIVERED stays
  for a headset handed over in person, now the exception.
- **Configuration and messages (`scripts/seed-shipping.ts`)**, through the
  services so each change is audited: S0 stays the individual DELIVERY session
  with the consent and initial-session checks, held in VR instead of in person;
  POST stays the individual PICKUP session with the questionnaire check,
  ASYNCHRONOUS, renamed "POST · Cuestionario final y devolución"; WhatsApp
  messages 07 to 10, 22 and 23 rewritten for posting and returning the headset.
  Nothing in code knows S0 or POST (rule 6).

**Deployment order.** Run migration 0035 before deploying: the logistics page
selects the whole `device_assignments` row. Then the script (dry run first).

**Not changed:** the published session pages that describe the home visit
(`s0-preparacion` es/gl, "Qué preparar para nuestra visita"; `s6-preparacion`
and `s6-integracion` es/gl). They are versioned participant content with their
own approval and need rewriting in the content editor.

**Settled the same day (founder):** there are no physiological measures any
more, so message 23 does not mention them; the signed paper consent goes back
in the box with the headset at the end; the return label is prepaid and the
courier collects the parcel from the participant's home. The site says "sin
coste para ti" and message 23 gives the collection date as `{{fecha}}` (the
POST date).

## D-159 · 2026-12-09 · A session's preparation and integration pages show in every cohort on their own

The founder reported that preparation and integration content could not be
assigned to the sessions in a cohort, and that it should all be assigned
automatically.

**Cause.** The cohort panel's slots read only *published* pages, in the *staff
UI's language*. Session pages exist in Spanish and Galician, never English
(D-135), so with the Hub in English every slot looked empty. "Usar contenido
existente" did save the link (`contents.session_template_id`), but the slot
still looked empty afterwards. A page linked to a session but not yet published
also looked unassigned. The Contenido page was right all along: it always reads
Spanish.

**Change.** The link on the content *is* the assignment, so there is nothing to
assign per cohort: every cohort's session shows its preparation and integration
pages on its own (`listSessionSlotContent`, one read per panel instead of two
per session). It reads Spanish, the source (D-009), whatever the UI language,
and shows a page whether or not it is published. A page with no live Spanish
version is marked "Sin publicar", and its "Ver publicado" and "Copiar enlace"
buttons are hidden because the public link would 404. The picker's titles are
read in Spanish too. The picker is still offered for a session with nothing
linked, and picking a page still *moves* it there from any other session (a
page belongs to one session). What a cohort actually received is still pinned
when a session is scheduled (D-027), unchanged.

No data changed: in the CLP study, S0 to S6 already had both pages linked and
published. POST has none.

## D-160 · 2026-12-10 · No "Evaluación" entry in the menu

Since D-155 the evaluation is recorded on the Solicitudes card, and the founder
still saw the Evaluación tab. It is gone from the team menu (`TEAM_NAV`). The
page itself stays at `/hub/evaluacion`, behind `screening.read` as before, so
nothing that links there breaks; it can be deleted once nobody uses it.

## D-161 · 2026-12-10 · An arm can give its cohorts the message plan instead of sessions

The founder: the control group's template (the dated message plan, D-136,
D-158) showed in the Demo study but not in the main one. A cohort showed the
plan only once it was paired with the cohort whose calendar it follows
(D-116). Demo's control cohorts were paired; CLP's "Demo Control" was not, so
it showed the session timeline.

- **`study_arms.message_plan` (migration 0037).** "Plan de mensajes, sin
  sesiones", a checkbox per arm in Configuración → Grupos, audited as
  `study_arm.message_plan_changed`. A cohort in such an arm shows the plan
  straight away, paired or not. Pairing still works on its own and still
  times the D-116 rules; it is now optional for the plan.
- **No headsets.** Logística VR already left paired cohorts out; it now also
  leaves out cohorts of a message-plan arm.
- **Unpaired.** The plan's "Fechas de …" box says the cohort is not paired and
  how to pair it; the plan itself works the same.
- **Configuration, not a rule (rule 6).** Nothing in code knows which arm is
  the control group. The migration switches the setting on only for arms that
  already had a paired cohort (Demo's Grupo Control), so nothing that showed
  the plan stops. CLP's Grupo Control is switched on by a researcher in
  Configuración.

## D-162 · 2026-12-10 · Participants can be archived

The founder asked for an archive button on participants, to clear out demo
accounts and others. Archiving hides; it never deletes. The research record
(consents, screenings, allocation, audit trail) stays exactly as it was.

- **`participants.archived_at` / `archived_by` (migration 0038).** "Archivar"
  on the participant's page, behind `participants.manage`, asks once more and
  says what it does. "Recuperar" undoes it. Audited as `participant.archived` /
  `participant.unarchived`, with the cohort left and the number of cancelled
  actions.
- **One transaction.** Archiving also takes the person out of their current
  cohort (`cohort_assignment.removed`, reason `participant_archived`) and
  cancels every action still planned for them. Restoring clears the flag only:
  no cohort, and cancelled actions stay cancelled, because putting someone
  back in a cohort is a decision a person makes again.
- **Where they disappear.** The participants list and board, the cohort
  "add member" list (same query), Solicitudes, the evaluation queue, the
  overview tiles and the study-flow counts. The Participantes page has an
  "Archivados" chip to find and restore them. The automation processor treats
  an archived person as not active and leaves them out of cohort recipients,
  so nothing is sent to them even if something was planned by another path.
- **Not changed.** The audit log and anything already sent stay as they are.
  An archived person's code stays taken.

## D-163 · 2026-12-10 · The evaluation email can be edited in its preview; the allowlist says so

**Editing (founder: "enable the capability to edit the message on that modal
too in case it needs to go off script").** The preview from D-156 now has an
editable subject and message, filled from the configured template with the
first name in place. Unchanged, the template goes out exactly as before.
Changed, the edited wording goes out instead, through the same single path
(`deliverAutomaticEmail`, new `override`, honoured only when a person is the
sender):

- The edited message is checked like a template: only the always-known
  variables, so a leftover `{{codigo}}` is filled in and a `{{fecha}}` is
  refused. The subject loses line breaks; empty, or over 200 / 10,000
  characters, is refused (`editInvalid`).
- **What is recorded.** D-039 still holds: `communications.template_body`
  keeps the template, never the edited text, because the edit carries the
  person's name. The audit row (`communication.sent_by_staff`) gains
  `editedBeforeSend: true`, so the record says the wording differed but not
  how. The preview says so before sending. If the team needs the edited text
  kept, that is a change to D-039 and its own decision.
- "Volver al texto original" restores the template text.

**"El proveedor de correo rechazó el envío" in a test environment.** With
`MAIL_ALLOWED_RECIPIENTS` set (staging), an address not on the list was never
sent to Resend, but was reported as a rejection by the provider. The mailer
now returns `not_allowed`, and the card says the environment only emails the
allowed addresses and nothing was sent. The inquiry reply keeps its existing
wording for this case. Production should leave `MAIL_ALLOWED_RECIPIENTS`
unset and use a verified sending domain (not `onboarding@resend.dev`).

**Base UI warning.** "A component is changing the default value state of an
uncontrolled FieldControl": inputs whose saved value changes while they stay
mounted (the group's code letter, a participant's contact field, a visit's
location) are now keyed on that value, as the cohort edit form already was.

## D-164 · 2026-12-10 · The email logo's orb is drawn in CSS

A test email showed the logo as a white square with a dark centre on the
founder's phone. The logo file is the black version; the phone's mail app ran
a dark-mode filter over the image (lightness flipped, hue kept) while leaving
the already-dark email alone.

- The 44px logo is now a cell: black background plus a radial gradient whose
  stops were sampled from `public/brand/logo.png`
  (`LOGO_ORB_GRADIENT`). Those filters leave backgrounds alone.
- Outlook on Windows cannot draw CSS gradients: it gets the inline `cid:`
  image through `<!--[if mso]>`. Other clients reference the same image
  hidden, so it is not listed as an attachment.
- D-119 still holds: nothing is fetched from a server, so no request reports
  that an email was opened. Whether a client strips `radial-gradient` and
  shows a plain black square is to be checked on the team's phones.

## D-165 · 2026-12-11 · "No continúa" without reasons, and where replies go

Joana's first test of the evaluation flow found two problems.

- **"No continúa" was a dead end.** The CLP study had no reasons configured
  (`scripts/seed-evaluation.ts` had never run there; only DEMO had any), so the
  dialog said only that, with no button, and nothing was recorded. A reason
  stays required (D-155). The dialog now says that nothing was saved and who
  can add reasons, and has a close button. The six reasons were added to CLP
  with the new `--reasons-only` flag, which leaves the email wording alone:
  Joana's final wording of m01 and m02, and the WhatsApp drafts m26 and m27,
  still wait for the script's full run.
- **Replies went to the founder.** Hand-sent evaluation emails carry the
  study's "Buzón del equipo" (`studies.contact_email`) as Reply-To, as that
  setting's help text says; CLP's held the founder's university address. It
  is now `info@numadelic.org`, the address the emails name, set through
  `updateStudySettings` so it carries its audit row. No code changed: the
  team can change it in Configuración. The same mailbox also receives the
  notice of each new Consultas question.

## D-166 · 2026-12-11 · `/participar` opens the questionnaire straight after the contact form

The team found that some applicants stopped after the contact form: the page
said "Gracias, hemos guardado tus datos" above an "Abrir el cuestionario aquí"
button, and without third-party consent a second click asked for it. People
read the thanks as the end and never opened the questionnaire, which is where
the information sheet, the consent and the screening live.

- Sending the form now counts as asking for the questionnaire. With
  third-party consent already given, the D-085 frame loads at once and scrolls
  into view (`ApplyFrame autoOpen`). Without it, the tab goes to the Qualtrics
  URL (`window.location.assign`): visiting Qualtrics is not loading its content
  into this site, the same reasoning that always allowed the "new tab" link.
  D-052's rule (no third-party request from this site without consent) holds.
- The "write your details the same way" note now also shows above the submit
  button, since a visitor sent to Qualtrics never sees the page again.
- The text after sending says the application is not finished yet ("Ahora
  falta el cuestionario…", "Abriendo el cuestionario…"), with a plain link in
  case the navigation does not happen.

## D-167 · 2026-12-11 · A Numadelic newsletter list in the Hub, and a CTA in the "No continúa" email

The founder asked for an Instagram and newsletter call to action in the "No
continúa" email, and for the newsletter's list to live in the Hub.

- **The email.** Joana's final wording of m01 and m02 (D-165) is applied word
  for word, and m02 gains two paragraphs after her last line: Instagram
  (@numadelic) and the newsletter (`numadelic.org/newsletter?origen=rechazo`).
  Nobody is added to the list by being sent this email: the person signs up
  themselves.
- **Whose list.** Numadelic's, not Clear Light's (assumed; the founder did not
  say): the page is at the domain's root, `/newsletter`, under the Numadelic
  name, and the table has no study. `newsletter.manage` (ADMIN,
  STUDY_MANAGER) in any study shows the whole list at `/hub/boletin`.
- **Double opt-in** (assumed; recommended over single opt-in): the form takes
  an email and a consent tick, stores the address as PENDING and emails a
  confirmation link. Only a confirmed address is on the list, and the
  confirmation is audited as the proof of consent, with the consent wording's
  version. Unconfirmed rows are deleted after 7 days.
- **Leaving deletes.** The unsubscribe link, or a staff removal, deletes the
  row; nothing is kept about someone who left. Both links open a page with a
  button and change nothing on their own, since mail scanners open links.
- **Only the address and the language.** No name, nothing about health. The
  `?origen=` value is mapped to a fixed list (`WEB`, `EVALUATION_DECLINE`),
  never stored as typed.
- **Sending the newsletter is not in the Hub.** "Descargar CSV" exports the
  confirmed list (audited, with the count), each row with that person's
  unsubscribe link, for whatever tool sends it. That link must go in every
  newsletter.
- The token in both links is random and stored as is (not hashed): it can
  only confirm or remove that one subscription, and the export needs it to
  build the unsubscribe links.
- The privacy policy gains a line about the newsletter in all three languages.
  It is still a draft awaiting legal review (D-042).

## D-168 · 2026-12-11 · A third evaluation email: the questionnaire is missing

Joana's text for applicants who left their details on `/participar` but never
answered the Qualtrics questionnaire.

- It belongs to the card's "Incompleta" status: the team marks such an
  application Incompleta, and its card shows "Enviar recordatorio del
  cuestionario", with the same preview, editing, once-only rule and audit as
  the other two (D-156, D-163).
- Which template it uses is study configuration
  (`studies.evaluation_reminder_template_id`, migration 0040), chosen in
  Configuración beside the other two.
- The template is m28. Its questionnaire link is the study's own
  `screening_url`, written into the text when `seed-evaluation.ts` seeds it:
  templates fill in only name, code and cohort. If the URL changes, edit m28
  in Comunicaciones too.
- The subject, "Clear Light: completa tu solicitud", is the Hub's wording:
  Joana's message had none.
- Once sent, the card says when, and it cannot be sent a second time to the
  same person, like the other two.

## D-169 · 2026-12-11 · The newsletter also takes the name and surname

The founder asked for the newsletter form to take the person's name and
surname, not only the email (D-167 kept the address and language alone).

- The form asks for Nombre and Apellidos, required, validated like
  /participar's (letters, up to 120 characters). The confirmation email greets
  the person by first name; the Boletín page and the CSV export show both.
- Migration 0041 adds `first_name` and `last_name`, nullable in SQL with a
  length check: the code deployed before this change inserts without them, so
  requiring them at the database would have broken sign-ups until the new code
  was live. The table was empty, so no row lacks a name in practice.
- The consent version moves to `2026-12-11-nombre`, and the privacy policy line
  now lists the name and surname, in all three languages.

## D-170 · 2026-12-11 · The participant page carries the application card's controls

The founder asked that the status and email tools on a Solicitudes card also
be usable from the participant's own page.

- A "Solicitud" card at the top of the participant page shows each of the
  person's applications with the card's status select (Incompleta, Prueba,
  Continúa, No continúa with its reason dialog) and its email button (preview,
  editing, once-only). It is the same component (`ApplicationEvaluationPanel`,
  exported from `application-card.tsx`), the same server actions and the same
  audit, behind the same permissions (`applications.read` to see it,
  `applications.manage` to change it, `screening.manage` for Continúa / No
  continúa, `participants.contact.read` too for the email).
- The card's wording is built once (`solicitudes/card-labels.ts`) and shared by
  both pages, so they cannot drift apart.
- The status and email actions now also refresh every participant page
  (`revalidatePath(…/participantes, "layout")`), not only the list.
- An archived participant shows no applications here, as on Solicitudes
  (D-162): recover them first.

## D-171 · 2026-12-11 · Buttons in template emails

The founder asked for the "No continúa" email's Instagram and newsletter links
as buttons instead of bare URLs.

- A line of a template that is only `[Label](https://…)` is drawn as a button
  in the HTML part (`templateText` in `emails/html.ts`), one under the other
  when a paragraph holds several, and written "Label: https://…" in the
  plain-text part (`buttonsToPlainText`). Only https links, labels up to 80
  characters, everything escaped. A button line inside running text reads as a
  plain link.
- It is the template's own syntax, so the team can add or change buttons in
  Comunicaciones or in the card's preview without code; the preview's help
  says so. Other emails (inquiry replies, staff notices) are unchanged.
- m02 now ends with one sentence and two buttons, "Síguenos en Instagram" and
  "Apúntate al boletín", in place of the two URLs.

## D-172 · 2026-12-11 · Home page: newsletter sign-up between the hero and the film

The founder is opening the newsletter and asked for a sign-up section on the
numadelic.org home page, between the hero and the video.

- `src/app/(public)/page.tsx` renders `.home__newsletter` before the film. It
  holds the same eyebrow, title, intro and `SubscribeForm` as `/newsletter`,
  in the visitor's language (`NEWSLETTER_COPY`), and the Instagram line
  underneath. There is one form and one copy source, so the double opt-in,
  consent checkbox, honeypot and rate limits of D-167 and D-169 apply unchanged.
- The form posts with `origen=inicio`, mapped to the new source `HOME`, so the
  Boletín page shows where each subscriber signed up. No migration: `source`
  is free text checked by pattern.
- Styling lives in `home.css` and is centred to match the hero. The form card
  keeps the `/newsletter` look, left-aligned, 100% width up to its own maximum.

## D-173 · 2026-12-11 · The sign-up form becomes one slim strip

The founder found D-172's section "blocky and boring" and asked for a thin
horizontal stack with gradient borders and a hover effect, on the home page and
on `/newsletter`.

- `SubscribeForm` is now one pill (`.nl-strip`, `components/landing/newsletter.css`,
  imported by the form itself): name, surname and email side by side with
  hairlines between them, and the button at the end. The inside is dark and
  see-through. The border is the site's violet-to-pink gradient, drawn as a
  masked 1px ring (not the padding-box trick, whose see-through fill let the
  gradient tint the inside). On hover or focus **only the border** lights up:
  its colours drift and outward box-shadows glow around it. The fields never
  get a fill (founder, same day: "it should not glow in the inside"). The
  placeholder brightens on hover, and the caret marks the field in use. The
  button's arrow moves along and a sheen crosses it.
  Under 720px the strip folds into two rows (name and surname, then email and a
  full-width button). Motion stops under `prefers-reduced-motion`.
- Labels are still in the markup, visually hidden; the placeholders carry them
  on screen. Errors are listed under the strip (field name, then the problem),
  each tied to its input with `aria-describedby`, and the field is tinted.
- **Typed values are kept** when the form is refused. React resets a form after
  its action, which used to wipe what the visitor had typed. The action now
  sends the values back and the inputs use them as defaults.
- The heading around the form on the home page is smaller (`.nl-band`), so the
  section reads as a band between the hero and the film, not a page of its own.
  `/newsletter` keeps its large page title and uses the same strip.

## D-174 · 2026-12-11 · Newsletter issues are written and sent from the Hub

The founder asked for a place in the Hub to see the list and also write and send
an email, with rich text like the content editor.

- **Editor.** Boletín has an "Envíos" card above the subscriber list. "Nuevo
  envío" creates a draft and opens `/hub/boletin/envios/[id]`: subject, preview
  line, and a body that uses the content editor's own `RichTextField` (Tiptap,
  bubble menu on selection: H1–H4, bold, italic, underline, code, links, lists,
  the five palette colours). The body is stored as that same validated JSON
  (`richTextDocSchema`), never as HTML. The draft saves itself a moment after
  each change. A live preview beside it is the real email
  (`newsletterIssueHtml`), drawn in a sandboxed frame.
- **Rendering.** `richDocHtml` (`emails/html.ts`) turns the doc into email-safe
  HTML: inline styles, every text escaped, only safe links, site-relative links
  made absolute, and the palette tokens as fixed hex values. `{nombre}` is
  replaced by each subscriber's first name; without one, the placeholder and
  the space or comma before it are dropped. A paragraph that is only
  `[Label](https://…)` becomes a button, as in templates (D-171). The
  plain-text part is written from the same doc.
- **Sending.** "Enviarme una prueba" saves and sends the draft to the staff
  member's own address, marked "[Prueba]". "Enviar a N personas" asks for
  confirmation, then freezes the draft and copies everyone confirmed at that
  moment into `newsletter_deliveries`. Each person gets their own email, with
  their own unsubscribe link in the footer and in a `List-Unsubscribe` header;
  there is never a shared recipient list.
- **Why the page drives the send.** The only cron is daily (Vercel Hobby), so the
  open Hub page asks the server to keep going. Each request claims ten
  recipients at a time (`for update skip locked`), sends for up to 25 seconds,
  one email every 0.55 s to stay under the provider's rate limit, and answers
  with the count. If the page closes, the send pauses and carries on when it is
  opened again. A claim left by a request that died is taken over after two
  minutes. The delivery's id is Resend's idempotency key, so a takeover or two
  open pages never mail anyone twice. Someone who leaves before their turn is
  skipped. Failed sends are counted and shown; they are not retried
  automatically.
- **Audit.** Created, deleted, test sent, send started (with the recipient
  count) and finished (with the sent, failed and skipped counts). No address
  appears in any audit row or log line; a delivery row keeps only the
  subscriber's id, set to null when they leave.
- **Permission.** `newsletter.manage` covers it (ADMIN, STUDY_MANAGER), like
  the rest of the list. A separate send key was not added: the people who can
  export the list could already send to it from another tool.
- The CSV export stays for anyone who prefers another sending tool.

## D-175 · 2026-12-11 · Cohort status is a dropdown

The founder found it unnecessary to move a cohort through its statuses one at a
time, and asked for a dropdown that clearly looks like one and stands out.

- The status badge and the "Pasar a …" button are replaced by one control
  (`CohortStatusMenu`, `cohortes/cohort-forms.tsx`). The button shows the
  current status with its colour dot and a chevron. It has the brand gradient
  as its edge and glows on hover, on focus and while open. The menu lists the
  whole lifecycle in order, with the current status ticked.
- **Forward only, still.** Any later status can be chosen directly; the
  service already allowed that (`canTransitionCohort` is "any later step"), and
  only the UI offered one step. Earlier statuses are listed but greyed out as
  "Ya pasado". Going back stays closed, as before: moving a cohort back would
  rewrite the history that sessions and attendance depend on. If the team needs
  it, `canTransitionCohort` is the one place to change.
- The size check (D-033) is unchanged. A move to a size-checked status with the
  cohort outside its bounds asks for a reason, which goes on the audit row;
  "Cancelar" backs out. Without `cohorts.manage` the status is a plain badge.

## D-176 · 2026-12-11 · The processor runs every 15 minutes, from GitHub Actions

The founder planned control-group emails a few minutes ahead for a test
participant and received nothing. Nothing was broken. The plan had been
activated at 14:00 UTC for emails dated 14:07–14:09. Activation sends only what
is already due, and the next processor run was the daily Vercel cron at 07:00
UTC the following morning (Vercel Hobby allows only daily crons).

- `.github/workflows/process-scheduled-actions.yml` calls
  `/api/internal/process-scheduled-actions` every 15 minutes with the same
  `CRON_SECRET` bearer the Vercel cron uses. This needs one repository secret
  with the same value as in Vercel. Chosen over Vercel Pro (about $20/month) by
  the founder.
- The Vercel daily cron stays as a backstop. Two overlapping runs are safe:
  automatic actions and planned messages are claimed before sending, and the
  mail provider's idempotency keys stop a second send.
- The repository is public, so the workflow log is public: it prints only the
  HTTP status. The response (counts and study codes) is never shown.
- The plan's help and the activation confirmation now say emails go out "up to
  a quarter of an hour" after their time. GitHub can start a scheduled run a
  few minutes late; for exact timing, a paid scheduler is the next step.

## D-177 · 2026-12-17 · A breathing mirror at `/meditate/espejo` (Practice One)

The founder asked for a mixed-reality version of the breathing guide. The
webcam's image becomes a mirror and the guide's light sits on the person's
heart. As the breaths go by, the room fades away and a translucent field of
light (the "pneumatic smoke body" of the VR experiences) appears round the
body. This is Practice One. Practice Two, the hand movement (hands on the
heart, then forward, then arms opening like two doors, the light travelling
out and back), waits until this one is finished and reviewed.

- **The guide in mirror mode, not a second guide.** `/meditate/espejo` renders
  the same `Meditate` component with a `mirror` prop. The rhythms, words,
  voice, music, timer, facilitator panel, full screen and address-held
  settings are therefore the guide's own. `/meditate` without the prop is
  unchanged. The page is unlisted while it is tried out: nothing links to it,
  and like the whole site it is not indexed (robots.ts).
- **The heart is found from the shoulders.** The pose model gives the
  shoulders. The heart is 0.4 shoulder widths below their midpoint, at right
  angles to the shoulder line, on the midline (`src/domain/mirror.ts`). The
  light's size follows the shoulder width (0.55 at rest), so it stays in
  proportion as the person moves nearer or further. A One Euro filter,
  measured in screen heights, holds the light still through the model's
  tremble and keeps up with real movement. When the shoulders are lost, the
  light eases back to the centre and a line asks the person to come into view.
  When the shoulders take up more than 60 % of the frame, the line asks them to
  step back.
- **The dissolve follows breaths, not seconds.** The room starts to fade after
  the first breath and is gone by the sixth (`dissolveFor`), whatever the
  rhythm. In a timed session the room comes back over the last three breaths
  (never quicker than 15 s), so the person ends the session back in the room.
  A session with no limit, or one ended early, brings the room back over eight
  seconds after the light's last breath. These are constants for now; they can
  become a panel setting if the founder wants one.
- **The body always stays (presence).** After the first test the founder asked
  that the person never disappear: seeing your own body keeps you present
  rather than watching a screen. After the third test the founder asked to go
  further into the virtual. When the room has gone, 3 % of the camera's image
  of the body remains (`BODY_KEEP` in the layer): first 10 %, then lowered
  after the fourth test, so the person can only just make themselves out
  under the light. That trace sits inside the
  glowing outline and the smoke, which fills the body's shape, so the person
  sees themselves as a body of light. In mirror mode the guide's words get a
  soft dark shade to stay legible on it.
- **Two models: the pose for the heart, the selfie segmenter for the
  outline.** The pose model (on the GPU where the device allows it) finds the
  shoulders. The body's outline comes from MediaPipe's selfie segmenter
  (`public/models/selfie_segmenter.tflite`, 250 KB), always on the CPU. The
  first version took the outline from the pose model's own mask on the GPU.
  In this release, reading that mask back gives only zeros, so in the
  founder's test there was no outline and no field. The pose model on the CPU
  would cost 20-35 ms a frame; the segmenter costs a few.
- **The body of light has its own colour and dials** (fifth test: the founder
  found it too blue and wanted to author it). The whole field (smoke, aura,
  rim, outline) takes one colour, purple by default (`#8251ff`), as three
  tones: deep, itself and pale. It no longer follows the light's palette. On
  the mirror the facilitator panel gains a third tab, "Cuerpo", with that
  colour and seven dials: body visible, smoke reach, density, detail, speed,
  aura and outline (`BodySettings` in `src/domain/mirror.ts`). Like the
  guide's other settings they travel in the address (`bk`, `br`, `bd`, `bx`,
  `bs`, `ba`, `bo`, `bc`) and in saved setups, and a plain address stays
  plain. On `/meditate` the tab does not exist.
- **The mirror page never scrolls** (`overflow: clip`). Opening the panel
  scrolled the page sideways, which moved the picture away from the light
  pinned to the screen.
- **MediaPipe's status notes are kept out of the console.** Its engine prints
  "INFO: Created TensorFlow Lite XNNPACK delegate for CPU." and glog warnings
  through console.error, which the Next dev overlay counted as an issue. The
  engine binds console.error when each model is created, so `quietly` in
  camera.ts stands in a filter for that moment only. It drops lines that
  begin "INFO:" or "I…"/"W…" plus four digits, and passes everything else,
  real errors included.
- **The field of light is one WebGL pass** (`mirror/mirror-layer.tsx`). It
  draws the camera's image, mirrored and cropped to cover the screen. The
  outline is blurred three times on the CPU (near, far and wide) and sent as one texture.
  From it the shader draws, in the palette's colours and swelling with each
  in-breath:
  - a line of light on the outline;
  - a glow just outside it;
  - a wider aura;
  - an energy smoke that fills the body and billows a little way off it.
    After the fifth test its texture became the light's own organic cloud
    (breath-orb.tsx: a slow warp, a cloud and finer wisps), here rising; the
    broad noise before it read as waves. It can never pass the widest blur of
    the outline, so it keeps a set distance from the body however it is
    tuned.
  After the founder's second test the small dot particles were removed: the
  smoke follows the founder's reference images of the VR "smoke body"
  (violet fields, soft and blurred). The founder liked the aura and outline,
  which stay as they were. There are no lights in the hands yet.
  Where WebGL is missing, the plain mirrored video shows without the field.
- **The image never leaves the browser.** Frames go to a `<video>` and to the
  pose model in the tab, and are then dropped: nothing is recorded, stored or
  sent. The model (`public/models/pose_landmarker_lite.task`) and MediaPipe's
  WebAssembly runtime are served from this site, never from a CDN. The runtime
  is copied from `node_modules` before `dev` and `build`
  (`scripts/copy-mediapipe.mjs`) and is not committed. The page's
  Content-Security-Policy is `connect-src 'self'`, so no script on it can send
  anything to another site. Its Permissions-Policy allows the camera to this
  site only, and no microphone.
- **A camera picker, when there is more than one camera.** Laptops with a desk
  camera, virtual cameras (OBS) and phones offer several, and the browser's
  first choice is often the wrong one. Once the camera is allowed (only then
  does the browser name them), a menu beside the timer lists them and switches
  live, without leaving the mirror. The choice holds for the visit only:
  nothing goes to storage, as in D-120. A camera that is unplugged
  mid-session falls back to the browser's own choice.
- **MediaPipe is pinned to 0.10.34.** Every 1.x release (from 1.0.0, July 2026)
  starts a usage logger on each task that posts statistics to
  `odml.pa.googleapis.com` once a minute, and there is no option to turn it
  off. 0.10.34 has no logger. The CSP would block the logger anyway, but the
  page should not even try to send. A test checks the pin. Before upgrading,
  check the new bundle for outbound calls.
- **Light enough to run on a laptop.** The pose model reads a 320-pixel-wide
  copy of the frame at most every 30 ms, on the GPU where the device allows it
  and on the CPU otherwise. The full-screen pass draws no more than one pixel
  per CSS pixel. This was checked in Chrome with its fake camera: the model was
  ready in about 5 s, only this site was contacted, and there were no errors.
  The outline, field and return were then checked with a still photo of a
  person as the fake camera (MediaPipe's own test portrait, used locally
  only).
  The tracking itself needs a person in front of a real camera, which is the
  founder's test.

## D-178 · 2026-12-18 · Equipment pages: getting the headset ready and sending it back

*The clip player, the clip files and the page layout were changed the same day by D-179.*

The founder's document "Preparación y devolución" gives the text of two pages a
participant reaches from the QR on the A5 card in the kit, and a set of short
looping clips (Clear-Light-Videos-en-Bucle, version 1). The pages already
existed with a title and no body: `/clearlight/estudio/preparacion-vr`
("Prepara tus gafas") and `/clearlight/estudio/preparacion-equipo` (renamed
"Devuelve el equipo"). The document proposed new `/estudio/equipo/...` paths;
the founder chose these two instead.

- **Looping clips.** A VIDEO block gains two optional fields: `loop` (play
  muted, repeat, keep the native controls as the pause button) and
  `mobileUrl` (the 4:5 file, picked by `<source media>` below the `sm`
  breakpoint, in a 4:5 frame). Playback starts from script, not the
  `autoplay` attribute, so a reader whose system asks for reduced motion
  gets a still player. Both fields are optional, so every existing video and
  the live renderer before this deploy read the same rows: an older build
  drops the unknown keys and shows the 16:9 file with plain controls. The
  Hub's video block has a checkbox and a field for them.
- **Where the clips live.** In the `content-images` bucket under
  `{studyId}/equipo/{portatil|movil}/`, uploaded by
  `scripts/seed-equipment-pages.ts`, so they are served like the pages'
  images and can be replaced without a deploy.
- **How the text gets there.** The same script writes each page as a new
  Spanish draft from its live version through the content services (audit
  rows to `--actor`) and publishes only with `--publish`. Text is the
  document's, word for word, in `scripts/equipment-pages/pages.ts`.
- **Not done, and why.**
  - The battery change is not folded away: there is no collapsible block.
    It is an INFO callout titled "Si tienes que cambiar una pila AA", with
    clip 04 after it.
  - The kit illustration (charger, two spare batteries, the form) is not in
    the zip. Clip 01 stands in, and step 1 says "compáralo con esta lista"
    instead of "con la ilustración" until it arrives.
  - Step 5 (Wi-Fi, Anuma XR, the three lights) is text only until the real
    headset screenshots exist.
  - No official pickup link yet, so step 4 of the return page shows only the
    help line, as the document asks. `--pickup-url=` adds the button and the
    paragraph about choosing a date.
  - Galician versions are not written; the pages show the Spanish one with
    the usual note.
  - Clip 16 ("Reúne todo lo que recibiste") is in the zip but not in the
    document's table, so it is not used.


## D-179 · 2026-12-18 · Looping clips behave like GIFs; columns get presets; the clips are cut out of their frame

The founder, on seeing D-178's pages: the 3-second clips should loop like GIFs,
with no player; and pages like these need columns in different proportions, so
instructions sit on one side and pictures on the other.

- **GIF behaviour, MP4 files.** Converting to GIF was measured and not done:
  clip 04 is 235 KB as MP4 and 4.6 MB as a GIF (clip 02: 43 KB against
  648 KB), so a page would weigh 15–20 MB on a phone instead of about 1 MB,
  with colour lost to a 128–256 colour palette. A looping clip is now a muted
  `<video>` with no controls that starts and repeats on its own, so it looks
  and acts like a GIF. One transparent button covers it: click, tap, Enter or
  Space pause and resume, and a small play/pause icon shows while paused and
  on hover or focus (moving content longer than 5 seconds needs a way to stop
  it, WCAG 2.2.2). Its label comes from `LOOP_CLIP_COPY`, in the language of
  the content around it. With reduced motion, or when the browser refuses to
  start it (iOS Low Power Mode), it shows the first frame and the play icon.
  The caption is now the clip's description (its `aria-label`), not visible
  text, as alt text is for an image.
- **The clips are cut out of their frame.** Each clip in the zip is a 4:3
  drawing inside a navy frame; in the 4:5 phone files the drawing was often
  under half the picture. `scripts/equipment-pages/crop-clips.py` finds the
  drawing in each 16:9 file with ffmpeg's cropdetect, frames it 4:3 (padding
  with the same navy when the drawing is narrower or wider) and writes a
  640×480 silent MP4 (25–260 KB). One file per clip now serves every width, so
  the pages no longer use `mobileUrl`; the field stays for other clips. A
  single-file clip is shown in its own proportions (from its metadata,
  starting at 4:3), never cropped by the frame. Files live under
  `{studyId}/equipo/4x3/`; the first upload's `portatil/` and `movil/` files
  were deleted, nothing pointed at them any more.
- **Columns.** COLUMNS already existed with free widths. It now renders as a
  CSS grid with the widths as fractions, so a 60/40 split is exactly 60/40
  whatever the gap (the flex-basis version over-filled and shrank). New
  optional `verticalAlign: "center"`. The editor offers 50/50, 60/40, 40/60,
  67/33 and 33/67 as one-click buttons with a small picture of the split,
  next to the per-column number fields, and a "Centrar en vertical" box.
- **The two pages** now put each instruction in a 60 % column and its clip in
  a 40 % one, centred vertically; on a phone they stack, instruction first.
  Step 4's paragraph is split in two at a sentence so clips 09 and 10 each
  sit beside the sentence they show. Step 5 (no clips yet) and the closing
  boxes stay full width.


## D-180 · 2026-12-18 · The clips' indications are redrawn so they stand out

*The orange was replaced by brand teal the same day (D-181).*

The founder: the circles in the clips (step 4 first, then the others) were too
pale and dissolved into the violet background. Clip 03 showed the controllers
wrong, and clips 06/15 the wrong strap; the founder sent corrected pictures for
both.

- The six "indication" clips (01, 03, 05, 06/15, 09, 14) are re-rendered by
  `scripts/equipment-pages/marks.py` from their clean first frame (or the new
  picture), not edited from the old video. Each mark is a saturated orange
  ring (brand `chart-4` family, the orange of the illustrations' leaves) with
  a light inner edge, an orange bloom that shows on violet and a soft dark
  halo that shows on the white headset. It pops in, breathes, sends two tap
  ripples and fades, so each loop starts and ends on the clean picture.
  Step 4's volume clip keeps its + / − badges, now orange; the space clip
  (05) highlights each list row with an orange outline and a glowing dot.
- Clip 03 is drawn over the founder's new controllers picture, a ring on
  each controller in turn. Clips 06 and 15 (one file) use the new headset
  picture, ring on the power button. Both at 1024x768, sharper than the zip.
- Positions of the old marks were measured by differencing the zip's frames
  against the first one; specs are in `scripts/equipment-pages/marks/`.
- The Kling clips (02, 04, 07, 10, 17, 18, 20) have no drawn marks and are
  unchanged.
- Uploaded as a new set, `{studyId}/equipo/4x3-v2/` (`--set=4x3-v2`), since
  the files are cached for a year; the `4x3/` set was deleted after the
  drafts pointed at the new one.


## D-181 · 2026-12-18 · Indications in brand teal; the Elite strap steps with clip 07 in three scenes

- **Teal, not orange.** The founder found D-180's orange too aggressive and
  asked for the brand's colours (teal, turquoise or white). The rings are now
  brand `chart-3` teal, a little brighter (`#58E2CA` stroke, `#48D6BE` bloom),
  with a white inner edge; the navy halo stays so they still read on the white
  headset. Badges and the space clip's row highlights follow. Uploaded as
  `equipo/4x3-v3/`; `4x3-v2/` deleted.
- **Step 4 rewritten** with the founder's text for the Elite strap: the
  power-on line beside clip 06, then "Ponte las gafas y ajusta la correa
  Elite" as four numbered TECHNICAL_STEP blocks (first sentence bold, the rest
  below; the Markdown subset cannot start a list at 3, and the steps sit in
  three rows), then "Selecciona con el gatillo" with the wrist straps and the
  trigger, beside clips 09 and 10.
- **Clip 07 (version 2)** is one 10.6 s clip of three scenes with their own
  captions. It is cut at the scene changes (3.42 s and 6.83 s, found from the
  caption area changing) into 07a (putting it on), 07b (the back wheel) and
  07c (the top velcro), each cropped from the 4:5 file to the drawing alone
  (346x456, the 4:5 file shows it larger than the 16:9 one) and made to loop
  without a jump by cross-fading its last 0.4 s into its first. Step 1 and 2
  share 07a; 3 has 07b; 4 has 07c. The written captions are dropped: the page
  carries the text.
- Clip ids in `scripts/equipment-pages/pages.ts` are now the file-name prefix
  as a string ("02", "07a").

## D-182 · 2026-12-18 · Step 5 (Wi-Fi): the founder's text beside one screen recording

*Replaced by D-183: one screenshot per step, the recording taken off the page.*

- The founder sent step 5's final text and a 26 s screen recording
  ("Clear-Light-Conectar-Wi-Fi.mp4", 1024x1024): the "Sin conexión Wi-Fi"
  notice, the network list, the keyboard, the green confirmation, then "Anuma
  vuelve a abrirse". It replaces the placeholder steps written for D-178.
- **One clip, not one per step.** Unlike clip 07 it is not cut apart: the first
  step lasts about a second, too short to loop on its own, and the recording
  reads as one flow. It is clip `11-conecta-al-wifi.mp4`, scaled to 720x720,
  silent, looping without a jump by cross-fading its last 0.4 s (the "vuelve a
  abrirse" card) into its first. It stays a looping clip with the pause button
  rather than a player, like the others.
- **Layout:** the intro paragraph full width; then "Si ves el aviso…" and the
  four numbered steps beside the clip at 50/50, not the page's usual 60/40, so
  the headset screens are large enough to follow; then the weak-signal line
  and "Cuando llegues a la pantalla de las tres luces…" full width. Interface
  labels ("Sin conexión Wi-Fi", "Elegir red Wi-Fi", "Conectar") are in bold.
  `row()` takes the split as an optional third argument.
- Uploaded into the existing `equipo/4x3-v3/` folder: it is a new file name,
  so no cached copy can be stale.

## D-183 · 2026-12-18 · Step 5 (Wi-Fi): one screenshot beside each step

- The founder, after D-182 went live: one recording of the whole Wi-Fi flow
  does not work, it is too many steps in one video. Sent instead
  "Clear-Light-Capturas-Wi-Fi.zip": five headset screenshots, one per step
  ("Sin conexión Wi-Fi", the network list, the keyboard, the Conectar button,
  the green confirmation).
- **Layout:** the intro and "Si ves el aviso Sin conexión Wi-Fi…" full width;
  then four TECHNICAL_STEP rows, each beside its screenshot, like step 4
  (first sentence in bold, the rest below); then the confirmation sentence
  beside the confirmation screenshot; then the weak-signal and three-lights
  lines full width. The rows are 50/50, not 60/40: at 40% the headset's text
  was too small to read.
- **The screenshots are framed, not cropped.** The IMAGE block always shows a
  16:9 box and crops what does not fit, and the screenshots run from tall
  (376x411) to a thin strip (697x215). `scripts/equipment-pages/frame-screenshots.py`
  sets each one whole on a 1280x720 frame of its own border colour, edges
  feathered, as WebP (11 to 33 KB). Changing the IMAGE block to keep an
  image's own proportions was not needed for this.
- The seed script now uploads images too (.webp, .png, .jpg, by file-name
  prefix like the clips: "wifi1" to "wifi5"), into the same `equipo/4x3-v3/`
  folder under new names. The clip of D-182 (`11-conecta-al-wifi.mp4`) is no
  longer used and is deleted from storage once this version is live.

## D-184 · 2026-12-18 · Hub image uploads go straight from the browser to Storage

- **The problem.** The founder: uploading a cover image in the Hub "takes
  ages". The file was sent through a Server Action
  (`uploadContentImageAction`), and Next.js refuses any Server Action request
  over 1 MB (`serverActions.bodySizeLimit`; Vercel functions stop at 4.5 MB
  anyway). The refusal rejected the button's promise, nothing caught it, and
  the spinner never stopped. Only one image (168 KB) had ever been uploaded
  to the bucket; every ordinary photo failed this way.
- **The fix.** `prepareContentImageUploadAction` checks `content.manage`,
  the type and the 5 MB cap, then asks Storage for a single-use signed upload
  URL for a fresh `{studyId}/{uuid}.{ext}` path, still with the staff
  member's cookie-authenticated anon-key client: Storage checks the bucket's
  insert policy when it signs (a call without a staff session is refused,
  "new row violates row-level security policy"), so the RLS gate of D-095
  (migration 0025) is unchanged. The browser then PUTs the file to that URL
  itself; no file passes through the app. A failure of any step now shows
  the "Could not upload" message and stops the spinner.
- **Large photos are shrunk in the browser first**: over 2400 px on the long
  side or over 1.5 MB, they are scaled to 2400 px and re-encoded as WebP
  (JPEG where the browser cannot encode WebP), kept only if smaller. A
  9.6 MB, 5000 px test photo became 400 KB in about a second. GIFs are sent
  as they are (they may be animated). 2400 px stays sharp as a full-width
  cover on a large screen. Raising `bodySizeLimit` instead was rejected: it
  would still stop at Vercel's 4.5 MB and keep the extra hop.
- Not verified with a real staff session in a browser (no staff password
  here); the pieces were checked one by one: signed upload of a 3 MB file
  without an API key (200, then removed), the RLS refusal above, and the
  shrink step in Chrome.

## D-185 · 2026-12-18 · Clips without bands, one framing per clip

- The founder, on "Prepara tus gafas": some clips came from the vertical
  file and some from the horizontal one; one (the AA battery, 04) mixed two
  framings so its second half looked like another video; and the navy bands
  D-179 added around drawings to make every clip 4:3 read as a player frame.
  Asked for: step 2's charging clip and the battery sequence fixed, step 3's
  clip the size of its picture with no space above and below, and the
  trigger clips (09, 10) from the vertical version only, with no border on
  any side.
- **The rule now:** every clip is its drawing alone, cut to the drawing's
  edge, in the drawing's own proportions; no padding to a common shape (the
  player already takes its proportions from the file, D-179). One clip, one
  framing: a source scene that changes framing is cut into separate clips.
- **Clips 02, 04, 09 and 10 come from the zip's vertical (movil) files**, like
  07 (D-181): 02 at 444x600, 10 at 270x360, 09 at 288x280 rendered at
  576x560 with its teal ring redrawn over the vertical file's first frame
  (`frames/09m-0.png`).
- **Clip 04 is two clips** *(replaced by D-186: one clip again, square)*. Its first scene (pressing the button, taking the
  cover off, changing the battery) is wide and uses the whole width, so it
  cannot be made tall without cutting the hand and the battery; its second
  (closing the cover) is tall. 04a (0 to 6.70 s, 480x362) and 04b (6.80 to
  10.05 s, 444x600), both from the vertical file, each looping with a 0.4 s
  cross-fade, stacked beside the battery callout.
- **Clip 05** keeps its wide picture with the list (768x432, the render with
  the teal row highlights), filling the frame: no space above or below.
- **The thin navy margins** (6 to 34 px) D-179's 12 px safety margin left on
  01, 14, 17, 18 and 20 are cut off too, from their originals (01 and 14 from
  the teal renders), so no clip on either page has a band.
- Uploaded as a new folder, `equipo/v4/` (the files are cached for a year).
  `4x3-v3/` is deleted once this version is live.

## D-186 · 2026-12-18 · The battery clip is one clip again, in a square

- The founder, on D-185: the battery sequence must stay one video, not a
  wide clip for taking the cover off and a tall one for putting it back.
- **Both scenes share one square frame.** The wide scene (pressing the
  button, taking the cover off, changing the battery) is cut to a 362 px
  square from x 118, which still holds the button, the cover, the battery and
  both hands in every frame (checked at 2 frames a second); the tall scene
  (closing the cover) to a 444 px square from y 56, which keeps the whole
  controller and both hands and leaves out only the sleeves at the bottom.
  Both at 444x444, from the vertical file, joined by a 0.3 s cross-fade, and
  looping with a 0.4 s cross-fade into the start: 9.3 s, no band, one frame
  from start to end. Back beside the battery callout as `04`.
- A square is the one shape both scenes fit without bands and without
  cutting the action: the wide scene cannot be made tall (the hand and the
  battery reach its right edge) and the tall scene cannot be made wide
  without losing the top of the controller.

## D-187 · 2026-12-20 · The mirror's smoke lives: kept between frames, moved by the body and the breath

- The founder, on D-177: the team liked the mirror. Before any story or
  assets go in, the smoke and aura should feel alive and generative, an
  interactive shader that answers movement, not a texture revealed through
  the body. Reference given: a raymarched smoke built from turbulence
  (layered sine waves whose point is pushed by its own waves, octave by
  octave), glowing where the march passes close to its folds.
- **Why it looked revealed.** The old smoke was a pattern drifting across the
  whole screen with the body as a window onto it: a movement changed which
  part showed, and nothing in the smoke answered.
- **Two small textures now carry it from frame to frame** (shaders.ts, 240 px
  high, half floats):
  - *Movement:* each new mask is compared with the last; where the outline
    moved, its speed across the edge (change over slope) is written in, then
    drifts, spreads and fades.
  - *Smoke:* each frame starts from the last, carried by that movement, a slow
    curl of its own (the turn of a noise, so it neither gathers nor thins), a
    rise, and the breath. It refills where the body is and fades where it is
    not: slowly inside the reach, quickly beyond it, so a wake follows a
    movement and the smoke still keeps its distance (D-177's diameter). It
    also keeps how far its texture has been pushed, so the wisps go with a
    movement and settle back, and a heat that brightens smoke fresh from one.
- **The breath moves it.** While the breath fills, the smoke is drawn in
  towards the light on the heart; while it empties, it is let out. Strongest
  near the heart.
- **The look is the reference's technique, written for the body.** Each pixel
  marches ten steps through a turbulent volume behind it and glows where it
  passes close to the folds; a thin, uneven veil sits under the wisps so the
  body is never a flat fill. Only sines of smooth values, so every GPU draws
  the same thing (D-126; a test guards it). Written from the technique, not
  copied: Shadertoy code is non-commercial by default.
- **Four new dials in the Cuerpo tab**, in the address and saved setups like
  the rest: Estela (`bt`, how long the wake lingers), Remolino (`bw`, its own
  curl), Respuesta al movimiento (`bm`), Pulso de la respiración (`bb`).
- **WebGL2 where it exists**; WebGL1 with half-float textures keeps the smoke
  the same way. Without either, the smoke is drawn where the body is, as
  before, and the wisps still move. The march costs about 0.6 ms a frame at
  1280x800 on a laptop RTX 5070 Ti; an integrated GPU may take ten to twenty
  times that, still within a frame. Phones are not tuned yet.
- Checked with a moving test feed (the local portrait slid side to side, kept
  out of the repo) at full dissolve: wakes trail on the side the body left,
  the wisps stretch with the movement, the in-breath draws them to the heart,
  no console errors on either WebGL version.
- Not yet: hands pushing the smoke from the pose model's wrists (Practice
  Two's groundwork), the aura and outline answering movement, and a full
  fluid simulation if this proves not to be enough.

## D-188 · 2026-12-20 · The mirror's smoke: fog and veins, a wake instead of a warp, relief, gradients

- The founder, on D-187: keep the new veins (like light through water) but
  add back the fuzzy, foggy smoke of before, which is the aesthetic of the
  VR experiences; the movement distorts too much, a trail is better; the
  breath pull works. At full transition the body looks flat because the face
  loses its depth: could the light follow the body's volume? And the colour
  should allow gradients of more than two colours.
- **Two layers.** *Fog:* the kept smoke itself, born uneven (a grain of its
  own), carried by the flow, fuzzed by a fine rising noise; being kept, it is
  what trails behind a movement, and a movement now makes more of it. *Veins:*
  D-187's luminous folds, mostly on the body. Dials Niebla (`bn`) and Venas
  (`bv`); Detalle now names the veins' grain.
- **A wake instead of a warp.** A movement pushes the veins' texture at 30 %
  of what it did and they settle back faster; the breath still pushes them
  fully, since its pull towards the heart was liked. The default trail goes
  from 0.5 to 0.6.
- **Relief, without a picture.** A first try took the face's relief from the
  camera image at full size: it printed the person back onto the body, which
  must not happen once the room has gone. It now comes from the 320 px frame
  the models already read, as brightness blurred twice on the CPU (a soft blur
  against a wide one, kept half old so it does not shimmer). Only the form is
  left: brow, cheekbones, the hollows of the eyes, the arms across the body.
  The outline, blurred and read as a height, gives the body a rounded shape
  lit from above and in front, with light at its edges, and the smoke is
  brighter near the heart. Dial Relieve (`bp`). This is a guess from 2D, not
  measured depth; see below.
- **Gradients.** One to four colours (`bc=8251ff-ff6ad5-4fd8ff`; one-colour
  links made before still read), along the smoke's intensity, the body's
  height, or the distance from the heart (`bg`), and optionally flowing
  through the gradient and back (Flujo del color, `bf`, about twenty
  seconds a cycle at full). The aura and outline take the same colours.
- Checked with the moving test feed: veins over fog, fog in the wake, the
  face and arms as soft form without detail, a three-colour gradient from the
  heart flowing, no console errors.
- **Measured depth, if this is not enough:** MediaPipe's face landmarker
  (same 0.10.34 package, about 4 MB, self-hosted) gives 478 face points with
  depth, enough to light the face as a real surface; a monocular depth model
  (Depth Anything and the like) would give the whole body's depth, but is
  tens of megabytes and wants WebGPU. Neither is built.

## D-189 · 2026-12-20 · The mirror's face in real depth

- The founder, on D-188: try real depth. The face landmarker, as proposed.
- **A third model.** MediaPipe's face landmarker, from the same pinned
  0.10.34 package, served from this site (`public/models/face_landmarker.task`,
  3.8 MB), on the GPU with the CPU as fallback, one face, no blendshapes. If
  it fails to load, everything else carries on with D-188's guess. Like the
  others it runs in the tab; nothing is recorded or sent.
- **The face as a surface.** The mesh comes as 478 points and its edges; the
  triangles are every three points joined to each other (`trianglesFrom`), the
  normals each point's triangles averaged and turned to the viewer
  (`faceNormals`), and each point carries less light the nearer it is to the
  face's outline (`featherFrom`), so the face fades into the body. The points
  are smoothed half old, half new. A small pass draws the mesh into a
  texture laid over the camera's image (normal, nearness, feather), with a
  depth buffer so the nearer side of a turned face wins; the picture reads it
  over a few texels, weighted by cover, so the eyes and mouth close softly,
  and lights the face from it: the key light, a soft sheen, and the nearest
  parts (brow, nose, cheekbones) brightest. Under the same Relieve dial.
- **The relief moved to the GPU.** D-188 read the small frame back to the CPU
  each time to blur it; the face model made the cost of that plain. The
  camera's image now keeps its mipmaps (WebGL2), and the relief reads its
  small copies (levels 4.5 against 7): the same broad form, nothing leaves
  the GPU. A first try at level 3 let the face be recognised again; the
  coarser levels do not. Where the face mesh is, the relief steps back. On
  WebGL1 the relief is off (no mipmaps of a camera-sized image there) and the
  face mesh still works.
- **Cost.** The face model runs on every other detection (about 15 times a
  second), about 7 ms each on this laptop in a headless browser. That
  browser's frame rate also moves a lot between runs for reasons outside the
  page, so a real browser on a target laptop is the measure that counts.
- Checked with the still test portrait: the face reads as sculpted volume in
  the smoke (brow, nose, the shape of the smile) without becoming a picture of
  the person; no console errors.
- Not yet: lighting the face from the heart's light, or the body below the
  face from measured depth (that needs a depth model; D-188).

## D-190 · 2026-12-20 · The face is not lit: the smoke is drawn on the head instead

- The founder, on D-189 with their own camera: the textures are better, but
  the face looks like a 3D plastic thing put on top. The mesh need not show;
  its coordinates should map the effect round the face instead of laying it
  flat.
- **Nothing lights the face any more.** D-189's sheen, nearness glow and face
  normals are gone; the body keeps D-188's soft volume from its outline.
- **The smoke is drawn from the head's own places.** Each face point gets its
  place on the head (`faceFrame`): x from one eye's outer corner to the
  other's, y from forehead to chin, z into the head, in units of the eyes'
  distance, so it is the same place however the head turns or tilts (tested
  with a turned face). The face pass writes those places into its texture.
  On the face, the veins' march starts at the point's place on the head and
  runs along the line of sight in the head's axes, and the fog's grain is
  read from the same places; off it, both are the body's as before, and the
  two cross-fade over the face's feathered edge. So on the face the wisps
  curve with it and turn with the head.
- **Eyes and mouth closed over** (`FACE_OPENINGS`, fanned from each loop's
  first point): the mesh leaves them open, and the smoke changed pattern at
  their rims, drawing small boxes.
- Checked with the still test portrait: no mask and no boxes, the veins
  following the face's curves; no console errors. A turning head cannot be
  checked with a still or sliding picture; it needs a real camera.

## D-191 · 2026-12-20 · Equipment pages follow the revised guide: strap charging, the controllers picture, no pickup booking

- The founder sent a revised "Preparación y devolución" guide (charging
  through the strap, a picture of how to hold the controllers, Wi-Fi steps
  with their own titles, a return page without booking) and asked that the
  strap not be called "Elite": the name means nothing to a participant and
  can confuse. The pages say "correa con batería" or just "la correa"; the
  rest of the guide's Spanish is kept word for word.
- **Charging goes through the port at the back of the strap**, with the
  strap's short cable left in the headset and a charger of 18 W or more.
  Clip 02 showed the cable going straight into the headset, so it is off the
  page; step 2's charging part has no picture until there is a photo of that
  port. Clip 03 stays beside "Comprueba las pilas de los mandos".
- **"Identifica y sujeta los mandos"** (step 4) shows
  `mandos-sujeta-los-mandos.webp`, the founder's picture cut to 16:9 (the
  IMAGE block crops to 16:9, so it is cut beforehand: 72 px off the top, the
  rest off the bottom, keeping both controllers' buttons and the wrist straps).
  X/Y = left hand and A/B = right hand are also in the text beside it, so
  they read on a phone. Its alt text is the guide's.
- **Wi-Fi**: the five screenshots stay, each beside its step, now titled as in
  the guide (Abre la lista de redes, Selecciona tu red…), with the guide's alt
  texts. "Anuma vuelve a abrirse" is a callout after step 5 so it stands out.
- **Return page: no booking.** The team tells each participant the pickup date
  at the agreed address; step 4 is "Revisa el aviso de recogida" and says to
  reply to the message if that day does not work. The booking button and the
  seed script's `--pickup-url` are gone. The checklist and step 3 now include
  every rechargeable AA battery received and the signed consent sheet, which
  is placed on top in the box, beside clip 18.
- Both pages exist only in Spanish (no Galician version in the database), so
  there was nothing to carry over to Galician.

## D-192 · 2026-12-20 · No face mesh: the smoke curves round the head as a whole

- The founder, on D-190 with their own camera: it works, but the face still
  carries an outline that reads as a mask. The aim was only to use the face's
  position for the effect's coordinates, without any mesh; if the mask feeling
  cannot go, the face tracker should not be used at all.
- **The face mesh is gone.** No face pass, no face texture, no triangles,
  feather or closed openings (`trianglesFrom`, `featherFrom`,
  `closeOpenings`, `FACE_OPENINGS` and `faceFrame` removed with their tests).
  Anything drawn from a per-pixel face region has an edge somewhere, and that
  edge is what read as a mask.
- **What the face tracker still gives: the head as a whole.** From four of its
  points (the eyes' outer corners, forehead, chin) `headPose` takes the head's
  centre, its size (the eyes' distance) and its axes; `headTurn` gives the
  turn back from the mirrored view into the head's axes, for the shader. The
  frame loop eases towards each new reading (about 0.12 s) and the head
  fades out half a second after the face is lost.
- **One smoke, bent near the head.** The picture treats the head as a soft
  rounded shape (about 1.05 × 1.4 eye distances across and high), turned as
  the head is turned, and shifts where the veins and the fog's grain are read
  from, as if they lay on it: towards its rim they come from further round, so
  they curve. The shift fades to nothing smoothly with distance from the head
  and is the same smoke everywhere (one march, no second pattern), so there is
  no edge and nothing changes pattern at any line.
- Checked with the still and sliding test portraits: no outline on the face,
  the veins running continuously from body to head; no console errors; an
  exaggerated version confirmed the shape sits on the head at its size. A
  turning head still needs a real camera.
- If the founder still feels a mask, the next step is to remove the face
  tracker and its model file entirely; nothing else depends on it.

## D-193 · 2026-12-20 · The breathing mirror lives at /meditate/mirror

- The founder asked for the mirror to be at `/meditate/mirror`. The page,
  its camera-only headers (CSP `connect-src 'self'`, camera allowed, microphone
  not) and the language switch's way back all moved with it (`MIRROR_PATH`).
- `/meditate/espejo` was already live, unlisted, so it redirects to the new
  address (a temporary 307, so it can still change), keeping the settings in
  its query. The language switch's `desde=espejo` value stays as it was.
- The page itself is still unlisted and Spanish first; only its address is
  in English, as asked.

## D-194 · 2026-12-20 · The mirror tells how far its first download has come, and tracks the body first

- The founder, on the live mirror: the body is not tracked. Nothing was
  missing; every file was served. On a first visit the page needs about
  13 MB (MediaPipe's engine 3.3 MB compressed, the pose model 5.6 MB, the face
  model 3.7 MB, the outline 0.25 MB), and Vercel's Paris edge sent these large
  files at about 200 KB/s on one connection (the same line took 10 MB in
  under 2 s from elsewhere). The live page took about 90 s to be ready, with
  "Preparando el espejo…" and no sign of progress, so it looked broken.
- **The body first.** The page now fetches the engine, the pose model and the
  outline model itself, counting the bytes; the models go to MediaPipe as
  buffers, and the engine fetch only fills the browser's cache, which
  MediaPipe then reads (so it is downloaded once). The mirror is ready as soon
  as those are in; the face model loads afterwards and the head wrap
  (D-192) joins when it arrives.
- **A number while it loads.** "Preparando el espejo… 45 %" (and in English
  and Galician), from the bytes received against each file's size
  (`DOWNLOAD_BYTES`, checked by a test against the files themselves).
- Measured on the production build with the browser held to 220 KB/s: ready
  after 50 s instead of 69 s on a first visit, the face model 30 s later; a
  return visit is ready in 2 s, from the browser's cache. No console errors.
- Not done here: a faster host for the large files (done next, D-195).

## D-195 · 2026-12-20 · The mirror's models come from the project's Supabase Storage

- After D-194 the live mirror still took 98 s on the founder's line. Timed
  back to back, the same 5.7 MB pose model took about 30 s from Vercel and
  about 1 s from Supabase Storage (three rounds each). The founder: move them.
- **A public bucket, `mirror-models`** (migration 0043), with the engine and
  the three models under `mediapipe-0.10.34/`, each with its content type
  (`application/wasm` for the engine, so it compiles while it arrives) and a
  one-year cache. A new MediaPipe release or model goes in a new folder.
  No storage policies: only the service role writes, through
  `scripts/upload-mirror-models.ts`, which uploads from the same files the
  site serves and skips what is already there.
- **Storage first, this site after.** `src/domain/mirror-assets.ts` lists the
  files and their sizes (checked by the test against the files) and builds
  the two sources from `NEXT_PUBLIC_SUPABASE_URL`. If anything from the
  bucket fails, the page loads from `public/models` and `public/mediapipe`
  instead, which stay. The face model follows the source the body came from.
- **The page's CSP now names the project's Supabase** as well as this site:
  `connect-src 'self' https://<project>.supabase.co`. Still nothing outside
  our own infrastructure, and the camera's image still never leaves the
  browser: only these files come in. The engine's loader script also comes
  from the bucket; the page sets no `script-src`, as before.
- Checked on the production build: ready 9 s after the button with every file
  from the bucket (from 50–98 s); with the bucket blocked, ready from this
  site's copies; body tracked, no console errors.

## D-196 · 2026-12-20 · The aura and the outline get their own colours; the fog and the veins get textures

- The founder asked to colour the aura and the outline, with a choice between
  a solid colour and a gradient, and for texture options for the fog and
  the veins.
- **Aura and outline colours.** Each has "Como el humo" (as before: the aura
  in the smoke's colours, the outline nearly white with their tint),
  "Sólido" (one colour) or "Degradado" (two to four). The aura's gradient
  runs from the body outwards, the outline's from head to feet; both move
  with the colours' flow dial, which now shows whenever any of the three has
  a gradient. In the address: `bac` and `boc`, colours joined by "-" like
  `bc`; absent means "like the smoke", so every older link looks as it did.
- **Fog textures** (`bnt`): Suave (as before), Nubes (broad billows with gaps),
  Grano fino, Hebras (drawn out upwards). **Vein textures** (`bvt`):
  Cáusticas (as before), Hilos (finer, crisper lines), Anillos (many folds at
  once, like contour lines), Plasma (soft bright lobes, no lines). All from
  the same smooth noise and turbulence (D-126).
- **Balanced by measurement.** At first, threads and rings were about 15×
  dimmer than the caustics and plasma was flat. The march was run in a
  script over 20,000 points and each texture scaled so that its average and
  its brighter tenth match the caustics; plasma was redrawn as lobes so it
  has the same contrast.
- Checked on the still and moving test feeds and through the panel itself
  (the choices land in the address); no console errors.

## D-197 · 2026-12-20 · Blending modes for the veins, the aura and the outline

- The founder asked for blending modes on the veins, the outline and the aura.
- **Six modes, as in an image editor:** Pantalla (screen, as before), Suma
  (add, burns towards white), Aclarar (lighten), Superponer (overlay: tints
  what is under it, so it shows over the smoke only), Diferencia (inverts
  where layers overlap) and Exclusión (a softer difference). In the address:
  `bvb`, `bab`, `bob`; absent means screen.
- **Layers, bottom to top:** fog, veins, the face's relief, aura, outline,
  then onto the room as before. With every layer on screen this is exactly
  the earlier picture: the old code toned the sum of the aura, outline and
  relief and screened it with the smoke, and screening toned layers equals
  toning their sum. Only when the veins leave screen are fog and veins
  toned apart, so the veins have a layer of their own to blend.
- A shader that fails to compile now says so in the console (the page
  otherwise falls back to the plain camera image without a word), so the
  page checks catch it: an early version did exactly that and was caught
  only by looking at the screenshots.
- Checked with the still test portrait: the default identical to before,
  mixed modes visibly different; no console errors.

## D-198 · 2026-12-20 · The Cuerpo tab in blocks, body presets, the facilitator's own textures, plasma redrawn

- The founder asked for: body presets (looks for the body only, as the
  Avanzado tab has Simétrico and Asimétrico; the saved setups stay as they
  are, whole), the first three being their own setups "Cosmic Spirit Field",
  "Hard Pulse" and "Warm Pulse", Warm Pulse with its custom light colour;
  the Cuerpo tab's settings grouped by what they belong to; their own noise
  textures for the fog and the veins; and a fix for plasma, which showed
  nothing on their camera.
- **Blocks.** Humo (colours, gradient, flow, density, reach), Niebla (texture,
  amount), Venas (texture, blending, amount, detail), Aura (colour, blending,
  amount), Contorno (colour, blending, amount), Movimiento (speed, trail,
  swirl, movement response, breath pulse), Cuerpo (visible body, relief).
  Which dial sits where is `BODY_DIAL_GROUPS`; a test checks every dial is in
  exactly one block.
- **Body presets** (`BODY_PRESETS`): a row of chips at the top of the tab,
  each a saved setup's address. Choosing one sets the body only, and for a
  preset marked `light` the light's palette and colours too; breathing,
  music and guidance are left alone. The chip shows as chosen while the body
  matches it. Five ship, from the founder's saved setups: Cosmic, Spirit,
  Field, Heart Pulse and Warm Pulse, the last with its warm custom light.
  ("Cosmic Spirit Field" and "Hard Pulse", as dictated, were read as the
  saved Cosmic, Spirit and Field, and Heart Pulse.) Each address is cut to
  its body settings, Warm Pulse's light colours kept; a test holds that.
  They are written against today's body defaults: if those change, the
  presets must be written out in full first.
- **Own textures** ("Propia" in each texture menu): a picture from the
  facilitator's device, cut to its middle square at 512 × 512 and kept in
  this browser's storage only (`numadelic.mirror.texture.fog` / `.vein`),
  never uploaded. The fog reads it as its grain, rising slowly; the veins
  show it drifting, a second, larger copy brightening and dimming it in
  passing; the vein detail dial sets how small it tiles. Where there is no
  picture (a link with "custom" opened elsewhere) the default texture draws.
- **Plasma redrawn.** D-196 matched it to the caustics on average, but its
  light spread evenly, and summed through the march's depth its lobes
  blurred into a flat fill: on a camera, nothing. It is now one sample of
  the turbulence, not a march, so the lobes keep their shape: about half the
  area dark, the lobes brighter at their peaks than the caustics.
- Checked through the panel: the blocks, a texture uploaded and shown, the
  address carrying `bvt=custom`; the picture veins and fog and the new plasma
  on the moving test feed; no console errors.
- The body presets are code, not storage: every visitor on every device sees
  them, at the top of the Cuerpo tab under its note. The block appears once
  the list has an entry.

## D-199 · 2026-12-20 · No progress line; the session words at the top; breaths uncounted on every visit

The founder found the progress line distracting, wanted breath counting off
whenever a session opens, and the words at the top of the screen rather than
just above the controls, on a phone too, with the seconds above the word.

- **The progress line is gone**, the setting with it (`ring`, `r` in the
  address, "Línea de progreso"). An old link that carries `r` opens without it.
- **Counting breaths starts off on every visit.** It can still be switched on
  in Avanzado for the session at hand, but it is no longer written to a link
  or a saved setup, and a `c=1` in an old one is ignored, so no address can
  open with it on.
- **The cue moves to the top**, on `/meditate` and the mirror alike: the
  seconds, then the word, then the breath count when it is on. It is placed
  out of the stage's flow and the guide keeps its height, so the light does
  not move when the session starts. On a phone with the panel open the stage
  rises for the sheet; on `/meditate` the cue is moved back down by the same
  amount so it stays under the bar. The opening and closing words keep
  their place at the bottom.
- In the mirror the top of the picture is usually the head, so the words sit
  over the forehead, legible through their shade. Left as asked; a lower
  place, or a placement that follows the head, is a later choice.
- Checked at 1280 × 800 and 390 × 844, on both pages, with the panel open on
  the phone: no line, no count, the seconds above the word, no page errors.

## D-200 · 2026-12-21 · The mirror opens as Cosmic; older links keep their look

The founder asked for the mirror to open with the Cosmic preset's body.

- `BODY_DEFAULTS` is now Cosmic's body: a plain `/meditate/mirror`, and the
  Cuerpo tab's reset, give Cosmic, and its chip shows as chosen. Only the
  body changes: the light, the breathing, the words and the music start as
  before (the founder's saved Cosmic also turned the words and seconds off
  and chose other music; those were left out, as the preset leaves them).
- **Links do not move with the default.** An address carries only the body
  settings that differ from a base, so changing the base would quietly
  change every link already shared and every saved setup. The old starting
  look is kept, frozen, as `BODY_LINK_BASE`, and every address is still
  written and read against it. The one new rule: an address with no body
  setting at all is Cosmic, and Cosmic writes none. A body equal to the old
  base still writes one setting so it is not taken for Cosmic. The five
  presets are unchanged.
- Tests hold it: Cosmic is the default and writes nothing; a plain address
  reads as Cosmic; an old-style link reads its missing settings from the old
  base; the old base and a tuned Cosmic both go and come back whole.
- Vitest's intermittent start-up crash ("reading 'config'") hit every file,
  even a bare one, for a stretch; the `vmThreads` pool ran the full suite
  meanwhile. The project's test settings were not changed.

## Open questions for researchers

- D-136: the AnumaXR download link and unlock code for messages 24 and 25 —
  one shared code, or one per participant? Shared, it can be written into the
  control email so that it sends itself; per person, it stays copy-only.
- D-136: are the personal results and AnumaXR access for the control group
  conditional (message 3 says "more than 85 % of questionnaires")? The Hub
  does not decide who qualifies; whoever sends m25 does.
- D-136: should a POST visit or S0 date also appear on the calendar? The
  calendar still shows group sessions only.
- D-137: a booked screening cannot be rescheduled from its card, and a second
  screening cannot be booked there; both still happen on the participant page.

- D-177: the privacy policy will say that the mirror uses the camera only in
  the visitor's browser, with nothing recorded or sent; the founder: add it
  when the mirror is ready to share beyond the team (for now it is for the
  team only, unlisted). Write the policy text before linking the page.

- The breathing guide now keeps two things in the visitor's browser storage
  when a facilitator uses them (D-120): the panel mode and named saved
  settings. Neither identifies anyone and both serve only what the person
  asked for, but the cookie policy lists the site's technical storage: should
  these two be added to it?

- Are the breathing guide's three music tracks and three sound effects (D-120,
  `public/audio/meditate/music/`) cleared for public use on the site? The
  ocean recording is from Pixabay, whose licence allows use on a website
  without credit; that should be confirmed for the file actually used.

- Should the Consultas inbox keep the conversation (the question and the
  replies) instead of erasing it once handled, so it works like a real chat
  history? It would make the inbox far more useful to the team, and it would
  store free text from the public, including any health detail people type,
  which D-088 was built to avoid. It needs a decision on retention and on who
  may read it.

- Is an initials-based participant code (D-087) acceptable given D-038, D-040
  and the erasure approach, which assumed a code that identifies no one? If
  not, the alternative that keeps the request's spirit is showing the person a
  friendly reference while the stored code stays sequential.
- Does collecting name, email and phone on `/participar` before the
  Qualtrics consent (D-086) need an amendment or notice to the ethics
  committee? And should the public write endpoint get rate limiting before
  recruitment is announced widely?
- Should D-038 and D-040's "codes only, even for an entitled viewer" rule be
  restored after this demo, kept as a permission-gated name display, or
  something in between? The team asked to see it rolled back for one demo;
  nothing here treats that as the final call, and the shared-monitor
  re-identification risk the original decisions named still applies once this
  becomes a day-to-day tool rather than a one-off presentation (D-065).
- Should an application-status correction (D-066) carry a written reason, kept
  somewhere durable and reviewable? Today it is audited (distinctly from an
  ordinary transition) but with no free text, matching how this codebase
  treats free text next to audit rows everywhere else — worth confirming that
  is the right call for a correction specifically, since "why was this
  changed" may matter more for a correction than for routine triage.
- Should entering a programme stage (D-067) automatically surface — not send,
  D-043 already forbids that — the communications and VR-logistics steps
  relevant to that stage, the way the founder's "podríamos incluso" framing
  suggested? Nothing does that yet; `setCohortStage` only records where a
  cohort is. Worth deciding whether that belongs on the stage itself (a
  `program_stages` row referencing templates/checklists) or stays a
  navigation link to the existing Comunicaciones/Logística VR pages.
- Program stage movement (D-067) is deliberately not forward-only, unlike
  cohort status. Confirm that's right once this is more than a demo — a
  cohort visibly "in Ofrenda" then "in Preparación" again may need to be
  distinguishable from a same-named correction (e.g. a re-run) in the audit
  trail, which today just shows two `cohort.stage_changed` rows.
- Now that Sesiones and Comunicaciones are no longer their own nav entries
  (D-068), is the cross-cohort view they used to offer (every session across
  every cohort in one table; every prepared message across every cohort)
  ever actually needed, or does "pick a cohort first" match how the team
  really works? If it's needed, it belongs back as a page, not squeezed into
  the workspace's left-hand stack.
- Should Trello ever write back (D-068)? The founder named it as a possible
  later step, explicitly not this one — today's integration only reads.
  Writing back means deciding what "connect a Trello card to a study task"
  even means (one-directional sync? which system wins a conflict?), which is
  its own design question, not just a permission to add.
- D-072's rewritten block editor dropped the visible up/down reorder
  buttons; reordering is `@dnd-kit`'s `SortableContext` with both a
  `PointerSensor` and a `KeyboardSensor` (`sortableKeyboardCoordinates`)
  registered, so a keyboard-only path still exists (tab to a block's drag
  handle, space to pick up, arrow keys to move, space to drop) — it is just
  no longer visible as its own button. Whether that discoverability loss
  is acceptable, or whether an on-screen affordance for the keyboard path
  is still worth adding, is open.

- Where should contact form messages go: the study mailbox, a CLP Hub inbox, or
  elsewhere? Each changes what the public site collects (D-052).
- Who is the data controller and the DPO for the public site and the study, and
  who reviews the legal pages? (D-052)

- Hosting region / data processing agreements before any real participant.
- Captcha / WAF and rate limiting for the public application form (D-015).
- Whether the permitted application question vocabulary should be enforced in the
  database rather than by convention (D-014).
- Confirm the screening status vocabulary (SCHEDULED / COMPLETED / NO_SHOW /
  CANCELLED) reflects the real workflow — it is an assumption, not from the brief (D-019).
- Whether an eligibility determination may be corrected after the fact, and by
  whom. The app currently permits it and audits every change.
- Consent form versions are free-text labels today. Should they become study
  configuration rows so the set of valid versions is controlled?
- Confirm the cohort lifecycle is strictly forward-only (D-023) — it is an
  assumption, not from the brief.
- How should a genuine randomization correction be recorded? Today a second
  allocation for the same participant is refused outright (D-021).
- Confirm the session status vocabulary (SCHEDULED / HELD / CANCELLED) — it is an
  assumption, not from the brief (D-025).
- Should attendance become locked once a session is HELD, or stay correctable as
  it is now? Every change is audited either way.
- Are session templates ever genuinely arm-specific? The column exists but is
  unused (D-026).
- How should a session be re-pinned when its content is republished before the
  session happens? Drift is detectable today but nothing acts on it (D-028).
- Do participants need an index of the study pages, or are the links only ever
  handed out in messages? There is no /estudio landing page today.
- Should the recruitment landing copy become managed study content instead of a
  typed module, and should `/participar` remain once the landing carries the
  same hand-off? (D-042)
- Should EN translations of study content be required, or is Spanish enough with
  EN only for staff preview (as D-009 implies)?
- Do the English and Galician recruitment pages need ethics committee approval,
  and who reviews them natively? Should the Spanish-language criterion be stated
  earlier for non-Spanish readers? Which language version of the legal pages
  prevails? (D-063)
- Erasure vs. audit immutability: pseudonymization approach acceptable?
- Audit retention period.
- Should the flow-diagram figures suppress small counts before they can be
  exported or screenshotted? Nothing is suppressed today (D-030); disclosure
  control is a researcher decision, not one the app should make silently.
- Who may add or retire an eligibility reason? They are configuration rows today
  with no admin UI, so only a seed or a direct database change creates one.
- Should the reason note be visible to every role that can read screening, or
  gated separately? It is the one free-text field near a determination (D-030).
- Should a channel message be recordable against something other than a cohort —
  a study-wide announcement channel, say? Only cohorts today (D-041).
- Which WhatsApp account is the project's operational one, and who has access to
  it? CLP Hub cannot enforce this (D-039).
- Should message templates require an approval step before staff may use them,
  as `communications.approve` anticipates? Nothing uses that permission yet.
- Should a participant be able to report VR readiness themselves through a
  public form, as D-003 anticipated? Only staff can record it today (D-038).
- What happens to an assignment when a participant withdraws with the headset
  still out? Nothing closes it automatically.
- Should the visit note be visible to every role that can read a participant, or
  gated separately? It is the most open free-text field in the app (D-035).
- Should audit snapshot VALUES ever be shown in the product, and under what
  retention rule? Nothing shows them today (D-037).
- Is ACTIVE the right moment to check cohort size, or should PREPARATION also be
  checked? (D-033)
- Should a cohort whose arm is null be allowed at all once arms exist, or should
  naming an arm become mandatory for new cohorts? (D-034)
- Who may add or retire a consent scope, and what happens to a consent that
  already granted a scope later withdrawn from the study? (D-032)
- Should withdrawing the physical consent also withdraw the authorizations it
  granted, or are those separately revocable? Today they travel with the row.
- Confirm that contact details for a Qualtrics-route participant are only ever
  entered when the initial visit is being arranged (D-031). Nothing enforces the
  timing today.
- ~~Whether email reminders may ever be AUTOMATIC.~~ Answered by D-116: yes,
  for individually-addressed email only; WhatsApp stays manual.
- Do the automatic control-group emails need ethics committee approval of their
  wording and timing, and should they carry an opt-out line? Nothing adds one
  today (D-116).
- Should a programme cohort's session that is moved also move the control
  cohort's emails? There is still no reschedule path, so today a moved S0 means
  cancelling it and scheduling a new one, which cancels and re-plans them
  (D-043, D-116).
- Should the communications log get its own screen? Sent messages, automatic
  ones included, are recorded but only visible as audit rows (D-116).
- Should a study be able to turn an individual sweep off, or is the fixed set
  the right one? Severity is deliberately not configurable (D-043).
- Which timings from the previous study apply to this one? The four rules in the
  seed are synthetic demonstrations, not this trial's schedule.
- How should a session be rescheduled? There is no path today, so
  `SESSION_RESCHEDULED` is in the vocabulary and never emitted (D-043).
- Should `communications.approve` gate the APPROVAL_REQUIRED delivery mode, or
  is the distinction between MANUAL and APPROVAL_REQUIRED only advisory today?
- MFA requirement for staff.
- Who may hold ADMIN, and should granting ADMIN require a second
  administrator's approval? Any ADMIN can grant it today (D-044).
- Should revoking your own last grant be refused? It is permitted today: the
  grant is never deleted, so it can be restored, and a guard would have to
  decide what "locked out" means across five roles and several studies.
- Is "every session template gets both a preparation and an integration
  content slot, left empty where it doesn't apply" (D-069) the right default,
  or should a study be able to declare per-stage which slots it actually
  wants — closer to how `program_stages` already configures names and
  modality? Today it's a UI convention staff follow, not a schema constraint.
- D-070's block-by-block content editor (D-028's original follow-up) covers
  the ten typed block shapes but not inline rich text within a TEXT block
  beyond the existing tiny Markdown subset (bold/italic/code/links/lists) —
  is that subset still enough now that authoring is friendlier, or does
  "just like Notion" eventually mean headings and nested lists too?
- Sticky notes (D-070) have no edit, only create/delete — is that the right
  permanence for a team reminder, or should a mistyped note be correctable
  in place rather than deleted and re-added?
- Reassigning existing content to a different session (D-070's "usar
  contenido existente" / the content detail page's session field) moves it
  outright — the old session immediately loses it. Is a content item ever
  legitimately shared across more than one session, or is one-session-at-a-
  time always right for this study? D-071 gave communication templates the
  identical move-not-copy behaviour, so this applies to both now.
- D-071's "click a status badge to open a popup" pattern is scoped to the
  Content list only. Extending it to Solicitudes/Participantes/Tareas'
  own list view (the founder's original "apply this to all lists" ask) is
  real, separate work — each has its own inline-edit pattern today built
  around that record's own transitions.
- Should the Trello board embed be dropped in favour of just a link, now
  that testing shows Trello's CSP blocks the iframe for most viewers
  (D-071)? The iframe still renders for whoever it does work for; removing
  it would simplify the page for everyone else at the cost of that case.
- `services/communications.ts`'s `relinkTemplateSession` (D-071) re-saves a
  template's current wording verbatim to change only its session, bumping
  `version` even though nothing about the message changed. Is that
  version-number inflation worth a dedicated "relink only" column update
  instead, or is treating every save as a version consistent enough with
  how the rest of this table already works?
- D-073's dashboard "Tú facilitas" badge compares a session's
  `facilitatorName` against the viewer's own display name, because
  `listSessions` doesn't currently select `facilitatorId` — two staff
  members who happen to share a display name would each see the other's
  session badged as their own. Worth adding `facilitatorId` to that query
  and comparing ids instead, if this badge gets used for anything beyond a
  glance.
- D-073 gave participants an editable name field again ("for the demo"),
  entered by hand rather than only arriving through the retired public
  application form or the seed script. Is hand-entry meant to stay a
  permanent capability, or was it explicitly scoped to demo use — and if
  the latter, should it eventually be gated behind something narrower than
  the standing `participants.manage` permission everyone with that role
  already holds?
- D-074's SUPERVISOR permission set is a first cut based on the label
  "supervises facilitators and sessions" alone — no real usage has tested
  it yet. Likely gaps once David and Joe actually use it: should a
  supervisor be able to RECORD a screening/consent outcome (today:
  read-only), or manage cohorts/applications at all?
- D-074's five real staff accounts all share `SEED_STAFF_PASSWORD` — the
  founder's explicit choice, but a real security trade-off (one leaked
  password compromises all five, one of them ADMIN, with no forced
  first-login change). Worth unique passwords, or at least a forced
  password reset, before this study is anything more than internal
  testing.
- D-089's `deleteCohort` also deletes that cohort's logged communications and
  automation bookkeeping (tasks, scheduled actions, study events) rather than
  detaching them. Right for a demo/draft cohort with nothing real in it; worth
  revisiting if a cohort that had already exchanged real messages is ever a
  candidate for deletion — that log might be worth keeping even once the
  cohort itself is gone.
- D-089's `setSessionTemplateActive` / `setProgramStageActive` retire a row by
  flag, permanently — there is no path to actually remove one, even a
  template created by mistake with a typo'd code that nothing has ever
  scheduled against. Worth a narrower "delete, but only if truly unused"
  action if that turns out to be a real annoyance rather than a rare typo.
- D-089 gates programme configuration (session templates, stages) on the same
  `study.settings.manage` key as automation rules and the study record
  itself — ADMIN only. Worth confirming that is the right line once a
  STUDY_MANAGER is actually the one adjusting the programme day to day; today
  they hold `cohorts.manage` but not this.
- D-090's hero now lets a visitor reach `/participar` without scrolling past
  the study explanation or the randomization section at all. Worth watching
  once there is real traffic: does skipping straight there produce more
  people who apply without understanding the two-group design, versus
  people who already knew what they wanted and the extra scroll was only
  friction? Nothing in the app can measure that today (no analytics, D-042).
- D-124: the programme configuration has S1 at 90 minutes where the S1 page
  says 1 hour. Which is right? (The visit length was settled in D-138: about
  two hours.)
- D-124: the resources table asks the team to choose between the two Montse
  Esquerda videos (S1 preparación and S1 integración). Both are in for now.
- D-124: the control group's questionnaire emails (messages 3–6) are ready as
  templates but not automated. Are the Qualtrics links the same for every
  wave, so they can be written into the template once? And what triggers each
  email: D-116's "a week after S0, a week after the end, three months", or
  the dates in message 3?
- D-143, D-145: a headset's pin can mark a participant's home. Map tiles reach
  OpenStreetMap with the viewer's IP and the area viewed, and a location search
  sends it the typed text, which can be a home address. Is that acceptable to the
  institution, and should the participant information mention it?
- D-155: some "No continúa" reasons name a clinical criterion (salud mental
  grave, enfermedad potencialmente mortal, percepción de amenaza). Stored as the
  researcher listed them. Is that acceptable under the study's data-protection
  approval, or should the Hub keep only "no cumple criterios" and leave which
  criterion in Qualtrics?
- D-155: is "Prueba" a test submission by the team (assumed), or something else?
- D-158: are the Qualtrics links the same for every control participant, so they
  can be written into m04–m06 and the emails can send automatically?
