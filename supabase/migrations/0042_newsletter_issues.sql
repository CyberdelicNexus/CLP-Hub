-- =============================================================================
-- CLP Hub · Migration 0042 · Newsletter issues, written and sent from the Hub (D-174)
--
-- Creates: newsletter_issues, newsletter_deliveries
--
-- An issue is one email to the confirmed list: a subject, a preview line and a
-- rich-text body (the content editor's JSON format, validated on every save).
-- DRAFT while it is being written, SENDING once a staff member sends it, SENT
-- when every recipient has been tried.
--
-- Sending snapshots the confirmed list into newsletter_deliveries, one row per
-- recipient, and works through it in small claimed batches: an interrupted send
-- picks up where it stopped and never mails anyone twice. A delivery keeps only
-- the subscriber's id, set to null when that person leaves, never an address.
-- =============================================================================

create table if not exists newsletter_issues (
  id uuid primary key default gen_random_uuid(),
  subject text not null default '' check (char_length(subject) <= 200),
  preview text not null default '' check (char_length(preview) <= 200),
  body jsonb not null,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SENDING', 'SENT')),
  created_by uuid references users(id),
  sent_by uuid references users(id),
  recipient_count integer not null default 0 check (recipient_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  send_started_at timestamptz,
  sent_at timestamptz,
  check ((status = 'DRAFT') = (send_started_at is null)),
  check ((status = 'SENT') = (sent_at is not null))
);

create index if not exists newsletter_issues_created_idx on newsletter_issues (created_at desc);

create table if not exists newsletter_deliveries (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references newsletter_issues(id) on delete cascade,
  subscriber_id uuid references newsletter_subscribers(id) on delete set null,
  -- SENDING: claimed by a worker; a claim older than a couple of minutes is
  -- taken over (the mail provider's idempotency key stops a second send).
  -- SKIPPED: the person left before their turn.
  status text not null default 'PENDING' check (status in ('PENDING', 'SENDING', 'SENT', 'FAILED', 'SKIPPED')),
  failure text check (failure is null or failure ~ '^[a-z_]{1,40}$'),
  claimed_at timestamptz,
  sent_at timestamptz,
  unique (issue_id, subscriber_id)
);

create index if not exists newsletter_deliveries_work_idx on newsletter_deliveries (issue_id, status);

alter table newsletter_issues enable row level security;
alter table newsletter_deliveries enable row level security;
revoke all on newsletter_issues from anon, authenticated;
revoke all on newsletter_deliveries from anon, authenticated;
