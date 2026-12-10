# Research data boundaries

This application is an **operations** tool. It is not the research outcomes database and not a REDCap substitute.

## Three categories

| Category | Examples | Stored here? |
|---|---|---|
| A. Operational identity | Name, email, phone, shipping address, timezone, cohort, schedule | Yes, minimum necessary, contact fields gated by `participants.contact.read` |
| B. Study operations | Screening *status*, eligibility *result*, consent *status*, randomization *status* and arm, attendance, VR readiness, logistics, communications | Yes |
| C. Research / clinical | Screening answers, psychometrics, clinical notes, outcome measures, adverse events, health history | **No.** Lives in the institution's approved system. This app stores only `external_record_id` and result/status fields. |

Keep the separation visible: no table or column for Category C data may be added without a recorded researcher decision in `docs/decisions.md`.

### How Phase 2 holds the line

`screenings` deliberately has **no free-text column**. It stores an appointment,
a staff-recorded eligibility result, and `external_record_id` — an opaque pointer
to the approved system, capped at 120 characters and validated against
`^[\\w.:/-]*# Research data boundaries

This application is an **operations** tool. It is not the research outcomes database and not a REDCap substitute.

## Three categories

| Category | Examples | Stored here? |
|---|---|---|
| A. Operational identity | Name, email, phone, shipping address, timezone, cohort, schedule | Yes, minimum necessary, contact fields gated by `participants.contact.read` |
| B. Study operations | Screening *status*, eligibility *result*, consent *status*, randomization *status* and arm, attendance, VR readiness, logistics, communications | Yes |
| C. Research / clinical | Screening answers, psychometrics, clinical notes, outcome measures, adverse events, health history | **No.** Lives in the institution's approved system. This app stores only `external_record_id` and result/status fields. |

Keep the separation visible: no table or column for Category C data may be added without a recorded researcher decision in `docs/decisions.md`.

 so prose is refused. `consents` likewise stores a status, a form
version label and an external reference, never the signed document.

Database check constraints enforce the rules rather than trusting application
code: a result requires status COMPLETED, a completed screening requires a
timestamp, and 'PENDING' is rejected as a result.

### Where Category C is most likely to leak in

`application_answers` (Phase 1) stores free-form answers to questions that are **configuration rows**, so the boundary depends on what is configured rather than on the schema. Per D-014, application questions may ask only operational things — contact, availability, location, referral source, consent to be contacted. A health, symptom, diagnosis, medication or psychometric question would put Category C data in this app.

Today that boundary is a documented convention, not a database constraint. The form warns applicants not to include health information and caps free text at 1000 characters, but nothing prevents a future admin UI from configuring a prohibited question. Enforcing it in the database is an open question.

### How the headset map holds the line

A headset out with a participant is at their home, so `devices.location_*`
(D-143) is treated as Category A contact data, not as equipment. It needs
`participants.contact.read`, is erased when the headset comes back, and is never
copied into an audit snapshot. Map tiles come from OpenStreetMap, which sees the
area viewed. A location search (D-145) sends it the typed text, which can be a
home address, from the server and only when someone presses Buscar, with no
participant, code or study attached; whether that is acceptable is an open
question for the institution.

### How Phase 4a holds the line

The initial screening lives in Qualtrics, and so does its identifiable half. CLP
Hub holds `participants.external_ref` — an opaque response ID, pattern-checked in
SQL so it cannot become a place to write a name — and nothing else about the
person until staff deliberately add contact details to arrange a visit (D-031).

The landing page's contact dialog (D-052) renders a name, email and message
form. Since D-088 it goes to the Hub's inquiry inbox, and because free text from
prospective participants invites Category C, the text is kept only while the
inquiry is pending: answering or closing it erases the name, email and message
(enforced by a check constraint), the reply is never stored, and the staff
notification email does not contain the question. It asks visitors not to
include health information.

Since D-118 an email sent to the study's address (`info@numadelic.org`) becomes
the same kind of inquiry, under the same erasure: the Hub reads it from the
provider, keeps only its sender, subject and new text (quoted history dropped,
up to 5000 characters) while it is pending, and stores no attachment. An email
cannot carry a warning about health information the way the form does, so this
door is more likely to receive Category C text; it is erased on answer like
everything else, but it does sit in the inbox until then. Resend also keeps its
own copy of received mail under its retention policy, outside the Hub.

`/participar` takes exactly four facts before the Qualtrics questionnaire:
name (as first name and surname), email and phone (D-086, D-087), so the team
can contact the person, and the country they live in (D-153), picked from a
list and stored as a two-letter code in `participant_contacts.residence_country`
(contact data, behind `participants.contact.read`). A test pins that the server
action reads only those fields. The country is a filter for staff, never an
input to any rule. This deliberately reverses D-031's order (consent in Qualtrics before any
datum), at the founder's direction; whether that fits the ethics-approved
procedure is an open question for the study team. Everything else, including the
consent and every screening answer, stays in Qualtrics.

`qualtrics_field_mappings` configures a read-only integration that **does not
exist yet**. Its value is the check constraint: a mapping whose `source_class` is
IDENTIFIABLE or RESEARCH cannot be inserted. Identifiable screening data
therefore cannot be transferred by misconfiguration, only by a migration and a
recorded decision.

Eligibility reasons (D-030) carry a CONSORT category and a study-configured
label that says *that* a criterion was not met, never which. The one free-text
field, the 280-character single-line note, is the narrow exception — never copied
into audit snapshots, so it exists in one place and can be erased.

### How Phase 6 holds the line

`devices`, `device_assignments` and `device_incidents` are asset tracking. The
incident vocabulary names only things that happen to equipment — there is no
category, and no column, for an adverse event, which is Category C and belongs in
the institution's approved system. The incident description is capped at 500
characters, the form says in Spanish that it is about the headset and not the
person, and its content never reaches an audit snapshot.

The logistics screen shows participant codes rather than names, even for the
LOGISTICS role which may read contact data: an address is needed on a shipping
label, not on a dashboard.

### How Phase 7 holds the line

A message template may contain only the nine placeholders in
`src/domain/communication.ts` — nothing clinical, no eligibility, no consent
status, no allocation, no email or phone. A body using anything else is refused
on save, and `nombre` needs `participants.contact.read` to render at all.

A template addressed to a cohort channel may not use `{{nombre}}` or
`{{codigo}}` (D-041): a group channel is read by every member, so naming one
person there identifies them to the rest of the cohort. Refused on save, and the
variable list shown to the author shrinks to match.

The rendered message is never stored. `communications.template_body` keeps the
template with placeholders intact, so "what did we send on the 4th" is answerable
without a second copy of the person's name and location. There is no inbound path
and no reply column: this application never holds a WhatsApp conversation.

### The evaluation reasons (D-155)

The reasons offered for "No continúa" on a Solicitudes card are CLP configuration, entered as the researcher (Joana) listed them on 2026-12-10. Some of them name a clinical criterion ("Problemas de salud mental graves", "No tiene una enfermedad potencialmente mortal", "Percepción de amenaza menor que 5"), which departs from the rule above that a reason says *that* a criterion was not met, never which. The founder chose to store them as listed; this is a recorded researcher decision, not a code default, and the question of whether that is acceptable under the study's data-protection approval stays open (see decisions, Open questions). The codes remain plain labels: no score, no answer and no free clinical text is stored, the "Otros" note is the usual 280-character single line, and the evaluation itself happens in Qualtrics.

The control group's follow-up (D-158) stores only whether a person was marked as having answered a questionnaire, never the answers.

## Explicit non-features

- No randomization algorithm. The `RandomizationProvider` interface exists in
  `src/domain/randomization.ts`; its only implementation is manual entry, which
  passes through exactly what staff read from the approved system. A demo or
  fixture provider was considered and **rejected** (D-018): no allocation-producing
  code belongs in this repository at all, because an absolute guarantee is easier
  to audit than a guarded one. `tests/cohorts.test.ts` asserts the module contains
  no source of randomness.
- No eligibility logic. Staff record results produced elsewhere.
- No AI decisions, no AI participant chat, no therapeutic advice.
- No inferred readiness or behavioural analytics. `vr_readiness` defaults to
  UNKNOWN and is only ever set by a person reporting it (D-038); a test asserts
  `src/domain/logistics.ts` contains no telemetry or last-seen logic.
- **No Qualtrics data transfer.** No HTTP client, credential, webhook or
  scheduled pull exists in this repository. `tests/intake.test.ts` asserts that
  `src/domain/intake.ts` contains none, the same absolute-guarantee argument
  D-018 makes about randomization.
- **No WhatsApp sending, and email only through one module.** No WhatsApp
  client, token or webhook exists (D-004, D-039). An automatic email (D-116)
  goes to one participant's own address, rendered only with their first name,
  code and cohort code, never with a date, place or anything clinical; the
  rendered text is not stored. `tests/communication.test.ts` asserts the
  communications feature itself has no client, and `tests/automation.test.ts`
  pins the mailer's callers.
- No flow-diagram percentages or retention rates. `getStudyFlowCounts` returns
  categories, never a single folded figure (the argument of D-024).

## Privacy and governance items (open)

1. **Hosting approval.** Vercel + Supabase regions are not yet approved for real participants. Until they are, only synthetic data may exist in any environment.
2. **Public form abuse protection.** The application form has only a honeypot and a fill-time floor (D-015). Rate limiting is to be done by Vercel WAF rules (D-147, rules in `docs/load-testing.md`); until someone sets them up in the Vercel project, there is none. A captcha is deferred to the privacy review. IP addresses are deliberately not stored here, as that would add a data category with no approved purpose.
3. **Right to erasure vs. append-only audit.** Proposed approach: pseudonymize contact data on request while keeping operational history keyed by participant code. Needs researcher / DPO sign-off.
4. **Audit snapshots may contain PII.** `before_json`/`after_json` can include contact fields. Access requires `audit.read`; retention policy to be defined. Phase 1 deliberately keeps them out: recruitment audit rows identify the person by `participants.code` and record answer *counts*, never names, emails or answer text. Later phases should follow the same rule.
5. **Public content pages** must never embed participant data or unguessable-but-personal state; they are the same for everyone. Implemented in Phase 5: `/estudio/…` pages take no session, read only PUBLISHED content, and render identically for every reader. The URL names a study session, never a cohort or a person — which version a cohort was pinned to is internal (D-028).
6. **Staff MFA** before production.
7. **Dedicated database role** with least privilege instead of the Supabase `postgres` role before production.
8. **Logs** redact identity fields (see `src/lib/logger.ts`); never log message bodies or screening results.
9. **No PII in URLs**, analytics parameters, or tracking pixels. The app sets `robots: noindex, nofollow` on every page and serves a `robots.txt` that disallows crawling outright (`src/app/robots.ts`).

Security features existing in the code do **not** constitute GDPR, clinical, trial or institutional compliance. Those are external determinations.
