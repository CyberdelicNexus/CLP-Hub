-- =============================================================================
-- CLP Hub · Migration 0036 · Evaluation on the application card, cohort codes,
-- and the control group's activation and follow-up (D-155 to D-158)
--
-- Alters: application_status (+ INCOMPLETE, TEST), eligibility_reasons
--         (+ requires_note), studies (+ evaluation email templates),
--         participants (code format), study_arms (+ participant_code_prefix),
--         cohorts (+ number, plan_activated_at/by), cohort_planned_messages
--         (+ expects_response, reminder_template_id)
-- Creates: cohort_plan_responses
--
-- Nothing is destructive. Every existing row passes the new checks. Cohorts
-- whose plan already sent something are marked activated, so the processor
-- keeps doing for them what it did before this migration.
-- =============================================================================

-- D-155: the team's four application options. ACCEPTED_FOR_SCREENING reads
-- "Continúa" and NOT_PURSUED "No continúa"; these two are the others.
alter type application_status add value if not exists 'INCOMPLETE';
alter type application_status add value if not exists 'TEST';

-- D-155: "Otros (con un campo para indicar cuál)": a reason that refuses to be
-- saved without the one-line note (D-030's 280 characters, no newlines).
alter table eligibility_reasons
  add column if not exists requires_note boolean not null default false;

-- D-156: which template each evaluation email uses. Configuration, chosen in
-- Configuración, never a key written into the code (rule 6).
alter table studies
  add column if not exists evaluation_continue_template_id uuid references communication_templates(id) on delete set null,
  add column if not exists evaluation_decline_template_id uuid references communication_templates(id) on delete set null;

-- D-157: cohort codes. "P011" = arm prefix P, participant 01, cohort 1.
-- One capital letter, then at least three digits. The two older shapes stay.
alter table participants drop constraint if exists participants_code_format;
alter table participants add constraint participants_code_format
  check (code ~ '^(P-([0-9]{6,}|[A-Z]{2}[0-9]{4}(-[0-9]+)?)|[A-Z][0-9]{3,8})$');

alter table study_arms
  add column if not exists participant_code_prefix text;
alter table study_arms drop constraint if exists study_arms_participant_code_prefix_format;
alter table study_arms add constraint study_arms_participant_code_prefix_format
  check (participant_code_prefix is null or participant_code_prefix ~ '^[A-Z]$');

alter table cohorts
  add column if not exists number integer,
  add column if not exists plan_activated_at timestamptz,
  add column if not exists plan_activated_by uuid references users(id);
alter table cohorts drop constraint if exists cohorts_number_range;
alter table cohorts add constraint cohorts_number_range
  check (number is null or (number between 1 and 999));
create unique index if not exists cohorts_number_unique
  on cohorts (study_id, arm_id, number) where number is not null;

-- D-158: a planned message whose answer the team follows up, and the WhatsApp
-- template used to remind someone who has not answered.
alter table cohort_planned_messages
  add column if not exists expects_response boolean not null default false,
  add column if not exists reminder_template_id uuid references communication_templates(id) on delete set null;

-- Responded / not responded per member and planned message. A status a person
-- records, never the questionnaire's content (Category C stays in Qualtrics).
create table if not exists cohort_plan_responses (
  id                  uuid primary key default gen_random_uuid(),
  study_id            uuid not null references studies(id) on delete restrict,
  planned_message_id  uuid not null references cohort_planned_messages(id) on delete cascade,
  participant_id      uuid not null references participants(id) on delete restrict,
  status              text not null default 'PENDING',
  reminders_sent      integer not null default 0,
  last_reminder_at    timestamptz,
  updated_by          uuid references users(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint cohort_plan_responses_unique unique (planned_message_id, participant_id),
  constraint cohort_plan_responses_status check (status in ('PENDING', 'RESPONDED', 'NO_RESPONSE')),
  constraint cohort_plan_responses_reminders check (reminders_sent between 0 and 50)
);

create index if not exists cohort_plan_responses_study_idx on cohort_plan_responses (study_id);

-- Keep existing behaviour for a plan that has already been sending.
update cohorts c
   set plan_activated_at = now()
 where c.plan_activated_at is null
   and exists (
     select 1 from cohort_planned_messages p
      where p.cohort_id = c.id and p.processed_at is not null
   );

-- Security: deny the Supabase API keys entirely --------------------------------
alter table cohort_plan_responses enable row level security;
revoke all on cohort_plan_responses from anon, authenticated;
