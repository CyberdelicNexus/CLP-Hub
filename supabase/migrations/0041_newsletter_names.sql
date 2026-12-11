-- =============================================================================
-- CLP Hub · Migration 0041 · Name and surname on the newsletter list (D-169)
--
-- Alters: newsletter_subscribers (+ first_name, last_name)
--
-- The founder asked for the sign-up form to take the person's name and
-- surname as well as the email. The form requires both; the columns stay
-- nullable so the code deployed before this change keeps working until the
-- new code is live (the table was empty when this ran).
-- =============================================================================

alter table newsletter_subscribers
  add column if not exists first_name text check (char_length(first_name) between 1 and 120),
  add column if not exists last_name text check (char_length(last_name) between 1 and 120);
