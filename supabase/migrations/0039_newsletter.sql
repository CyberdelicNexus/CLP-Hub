-- =============================================================================
-- CLP Hub · Migration 0039 · The Numadelic newsletter list (D-167)
--
-- Creates: newsletter_subscribers
--
-- People who ask, at numadelic.org/newsletter, to receive Numadelic's news.
-- Double opt-in: a row is PENDING until the person confirms from the email we
-- send, and an unconfirmed row is deleted after a few days. Unsubscribing
-- deletes the row: nothing is kept about someone who left.
--
-- Not tied to a study: the newsletter is Numadelic's, beyond Clear Light. Only
-- the email address and the language are stored, never a name or anything
-- about health. Research data never lives here.
-- =============================================================================

create table if not exists newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  -- Lower-cased and trimmed: one row per address, whatever its casing.
  email_normalized text not null unique,
  locale text not null default 'es' check (locale in ('es', 'en', 'gl')),
  status text not null default 'PENDING' check (status in ('PENDING', 'CONFIRMED')),
  -- Where the person found the form: WEB, or the email that linked to it.
  source text not null default 'WEB' check (source ~ '^[A-Z_]{2,40}$'),
  -- A random capability for the confirmation and unsubscribe links. Holding
  -- it only lets someone confirm or leave this one subscription.
  token text not null unique,
  -- Which wording of the consent the person ticked (D-167).
  consent_version text not null,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  check ((status = 'CONFIRMED') = (confirmed_at is not null))
);

create index if not exists newsletter_subscribers_status_idx
  on newsletter_subscribers (status, created_at);

-- Deny-all safety net, as for every table: the app reaches it through the
-- server-side connection only.
alter table newsletter_subscribers enable row level security;
revoke all on newsletter_subscribers from anon, authenticated;
