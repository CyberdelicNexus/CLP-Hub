-- =============================================================================
-- CLP Hub · Migration 0037 · An arm whose cohorts get the message plan (D-161)
--
-- Alters: study_arms (+ message_plan)
--
-- Until now a cohort showed the dated message plan (the control group's
-- template, D-136) only once it was paired with another cohort (D-116). An arm
-- can now say so itself: its cohorts have no sessions of their own and show the
-- plan straight away, paired or not. Configuration, set per arm in
-- Configuración; nothing in code knows which arm is the control group (rule 6).
--
-- Nothing is destructive. An arm that already has a paired cohort is switched
-- on, so every cohort that showed the plan before still shows it.
-- =============================================================================

alter table study_arms
  add column if not exists message_plan boolean not null default false;

update study_arms a
   set message_plan = true
 where a.message_plan = false
   and exists (
     select 1 from cohorts c
      where c.arm_id = a.id and c.paired_cohort_id is not null
   );
