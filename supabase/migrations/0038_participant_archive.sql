-- =============================================================================
-- CLP Hub · Migration 0038 · Archiving a participant (D-162)
--
-- Alters: participants (+ archived_at, archived_by)
--
-- For demo accounts, test entries and anyone else the team wants out of the
-- way. Archiving hides the person from lists, counts and messages; it deletes
-- nothing, and it can be undone. Nothing is destructive: every row starts
-- unarchived.
-- =============================================================================

alter table participants
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references users(id);

create index if not exists participants_archived_idx
  on participants (study_id) where archived_at is not null;
