# Deployment (Vercel)

One Next.js application on Vercel, one Postgres database on Supabase (D-005,
`docs/architecture.md`). This page is what a deployment needs and what it will
serve; `docs/development.md` covers the local loop.

**Nothing here is approved for real participants.** Hosting regions and data
processing agreements are still open (`docs/research-data-boundaries.md`), so
any deployment is a prototype carrying synthetic data only. The whole site is
`robots: index: false, follow: false` (`src/app/layout.tsx`) and `/robots.txt`
disallows crawling outright (`src/app/robots.ts`), so no deployment should
reach a search engine. A deployment URL is still public to anyone who has it,
custom domain included: treat the link as internal.

## What each environment serves

`APP_ENV` decides what the public landing page does, and it is the single most
important variable to get right:

| `APP_ENV` | Landing page at `/` | Markers (`FALTA CONTENIDO APROBADO`) | Seeding |
|---|---|---|---|
| `development` | The full landing page | Drawn | Allowed with `ALLOW_DEMO_DATA=true` |
| `staging` | The full landing page | Drawn | Allowed with `ALLOW_DEMO_DATA=true` |
| `production` | **The holding page**, while any protocol value is unapproved | Never drawn | Refused |

That is the publication gate (D-042): in production the page refuses to publish
until `missingContentList()` is empty, and it is not empty today. **A review
deployment must therefore use `APP_ENV=staging`**, or the team will see the
holding page instead of the site.

On staging the landing draws no markers of its own any more (D-061), with one
exception: the final invitation shows `URL_QUALTRICS` while no open study has a
screening URL configured, because the CTA has nowhere to send anyone. The three
legal pages draw their own markers, which is the point of them.

## Environment variables

Set these in Vercel under **Project → Settings → Environment Variables**, for
every environment the project builds (Production, Preview, Development). Values
come from the Supabase project; never commit them (`.env*` is git-ignored, and
`.env.example` is the template).

| Variable | Required | Notes |
|---|---|---|
| `APP_ENV` | Yes | `staging` for a review deployment. See the table above. |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Publishable key. Browser-safe; staff auth only. |
| `DATABASE_URL` | Yes | Use Supabase's **Transaction pooler** URI on Vercel: the app runs serverless and a direct connection exhausts Postgres connections. |
| `LOG_LEVEL` | No | Defaults to `info`. |
| `CRON_SECRET` | Only for Phase 8 automation | 16 characters or more. Unset means the processor endpoint refuses every request (503), which is the closed state. |
| `RESEND_API_KEY`, `MAIL_FROM`, `APP_URL` | Only for the inquiry inbox (D-088) | Blank means unset. See "Email" below. Without them the inbox works but staff are not emailed and replies are refused. |
| `SUPABASE_SERVICE_ROLE_KEY` | Never in Vercel | Scripts only (seeding), from a local shell. Application code never reads it. |

The first four are not optional at runtime: `getEnv()` parses them on the
request, so a deployment missing any of them answers `/` with a 500 rather than
a page. Verified against a production build with them unset.

The *build* needs none of them, and no database: every route is dynamic
(`ƒ` in the build's route table), so nothing is prerendered and the build
container never opens a connection. A first deploy will therefore go green
before the variables are set, and then serve 500s — set them first.

## First deployment

1. Push the branch to GitHub (`origin`, `CyberdelicNexus/CLP-Hub`).
2. In Vercel, **Add New → Project**, import that repository. Framework preset
   Next.js; build command, output directory and install command are all the
   defaults.
3. Set the environment variables above **before** the first build.
4. Deploy. The production branch is `main`; any other branch, `implementation`
   included, gets a preview deployment with its own URL, which is the right
   thing to hand to reviewers.
5. Apply migrations against the database the deployment points at
   (`npm run db:migrate` from a local shell with that `DATABASE_URL`). Vercel
   runs no migrations; nothing in the build touches the schema.
6. Staff need accounts before `/hub` is usable: this application grants and
   revokes roles but cannot create an account (D-044). On a throwaway review
   database, `npm run db:seed` creates the synthetic study and staff.

## Scheduled actions (Phase 8, optional)

The processor is a plain endpoint; Vercel Cron calls it (D-005). `vercel.json`
schedules it once a day at 07:00 UTC (09:00 in Madrid in summer, 08:00 in
winter), because Vercel's Hobby plan allows only daily cron jobs. On Pro,
`*/15 * * * *` works and emails go out within a quarter of an hour.

**Every 15 minutes through GitHub Actions (D-176).**
`.github/workflows/process-scheduled-actions.yml` calls the same endpoint every
15 minutes with `Authorization: Bearer $CRON_SECRET`, so a planned email goes
out close to its time instead of the next morning. Add a repository secret
`CRON_SECRET` (GitHub → Settings → Secrets and variables → Actions) with
**the same value as in Vercel**, and optionally a variable `HUB_URL` if the
Hub is not at https://numadelic.org. GitHub may start a scheduled run a few
minutes late. The daily Vercel cron stays as a backstop: overlapping runs are
safe because each action is claimed before it is sent. The repository is
public, so the workflow prints only the HTTP status. "Run workflow" on the
Actions tab runs it on demand.

Set `CRON_SECRET` (16+ characters) in Vercel: Vercel sends it as
`Authorization: Bearer` on its GET. Without it the endpoint answers 503 to
everything, so an unconfigured deployment is closed rather than open
(`docs/automations.md`). Since D-116 this run **sends** AUTOMATIC emails, so it
also needs the email variables below.

**Order matters for migration 0026** (D-116): run `npm run db:migrate` against
the deployment's database *before* the code that reads the new columns is
deployed, or the team pages that read them answer 500.
The same holds for 0036 (D-155 to D-158), 0037 (D-161), 0038 (D-162),
0039 (D-167), 0040 (D-168), 0041 (D-169) and 0042 (D-174): the cohort, settings, participant, Solicitudes
and Boletín pages, and numadelic.org/newsletter, read their new tables and
columns. The newsletter's confirmation link is built from `APP_URL`: without
it the sign-up form answers with an error and sends nothing. Sending an issue
from Boletín (D-174) also needs `APP_URL` (each email's unsubscribe link) and
the email variables below; it sends one email about every 0.55 s, so a list of
1,000 takes about nine minutes with the Hub page open.

## Email (inquiry inbox, D-088)

The inquiry inbox emails staff when a question arrives and sends the staff reply
to the person, through Resend (`src/services/mailer.ts`).

| Variable | Value |
|---|---|
| `RESEND_API_KEY` | A Resend API key with **Full access**. A "Sending access" key can send but cannot read received emails, so D-118's inbox would refuse every email to info@ (Resend answers `restricted_api_key`; found 2026-10-14). |
| `MAIL_FROM` | The sender, `Clear Light <address@your-verified-domain>`. |
| `APP_URL` | The Hub's public address, only to link the inbox from the notification. |

**Testing before a domain exists.** Resend refuses any sender on a domain that is
not verified in the account (a `@usc.es` or `@gmail.com` `MAIL_FROM` gets a 403).
Use Resend's shared test sender, `MAIL_FROM=Clear Light <onboarding@resend.dev>`,
which can only deliver **to the address the Resend account was created with**.
So in that mode a reply to an inquiry works only if the person's email is that
address, and the notification to the team is rejected (logged as
`mail.rejected`, and the submission still succeeds) because their addresses are
not the account owner's.

**Going live** needs a domain the team controls, verified at Resend:

1. In Resend, Domains, add the domain. Prefer a **subdomain used only for
   sending** (for example `mail.example.org`): it leaves the root domain's own
   mail untouched and keeps this sender's reputation separate. Pick the **EU
   (Ireland) region**: this is a study with participants in Spain.
2. Resend then shows the DNS records to create (normally an SPF pair, a DKIM
   key, and optionally DMARC). The exact values are specific to the domain and
   come only from the Resend dashboard; they are not in this repository.
3. Whoever holds the domain adds them at the DNS host, then presses Verify in
   Resend (propagation is usually minutes, up to 48 hours).
4. Set `MAIL_FROM` to an address on that domain and redeploy.

Since D-118 the app's key must be **Full access**: reading an email received at
info@ (`GET /emails/receiving/{id}`) is refused to a sending-only key. Resend has
no narrower permission that covers both sending and reading received mail, so
this key can also manage the account's domains: keep it only in Vercel and
`.env.local`, and rotate it if it is ever exposed.

### The domain: numadelic.org

**State on 2026-10-14** (public lookups against `ns1.vercel-dns.com` and
`8.8.8.8`). This supersedes the GoDaddy notes below where they disagree:

- The nameservers are now **Vercel's** (`ns1/ns2.vercel-dns.com`), so every
  record has to exist in Vercel's DNS for the domain (Vercel, Domains,
  numadelic.org, DNS Records), not at GoDaddy.
- **None of the Resend records exist there**: no TXT `resend._domainkey`, no
  CNAME `send` or `rsend`, no TXT `_dmarc`. A wildcard answers every name with an
  `A` record instead, which is why Resend shows DKIM and `rsend` as Failed. The
  `send` "Verified" in Resend is very likely left over from the GoDaddy zone.
- **There is no MX record either.** The root's 123-reg mailboxes (`mx0/mx1.123-reg.co.uk`)
  did not move with the nameservers, so mail to `@numadelic.org` is probably not
  being delivered. Re-create the MX records first.
- To fix: in Vercel's DNS add the MX pair, then the four Resend records exactly
  as the Resend dashboard shows them (TXT `resend._domainkey`, CNAME `send`,
  CNAME `rsend`, TXT `_dmarc` `v=DMARC1; p=none;`), and press Verify in Resend.

State on 2026-09-25 (public DNS lookups; the account is held by David):

- DNS is hosted at **GoDaddy** (`ns49/ns50.domaincontrol.com`).
- The root already has **live email hosting**: MX records at `mx0/mx1.123-reg.co.uk`.
  Never change or remove them. It has no SPF and no DMARC record, and its
  `A` records look like a parked page.
- The site is served from the **root**, `numadelic.org`, with Clear Light under
  `/clearlight` and a placeholder home page at `/` (D-104, replacing the
  `clearlight.numadelic.org` subdomain planned on 2026-09-25). A path cannot be
  set in DNS, so the root itself points at Vercel:
  - `A` `@` to `216.198.79.1` (the value the Vercel Domains page showed on
    2026-10-07; its legacy `76.76.21.21` also works, and whatever that page
    shows wins if different).
  - Delete the root's two parked `A` records, `76.223.67.189` and
    `13.248.213.45` (GoDaddy's parking page). While they exist Vercel reports
    "Invalid Configuration" and most visitors land on the parking page.
  - `CNAME` `www` to `cname.vercel-dns.com`, with `www.numadelic.org` added in
    Vercel as a redirect to the root.
  - Never touch the `MX` records.

  Then set `APP_URL=https://numadelic.org` in Vercel and add that address to
  Supabase Auth's Site URL and redirect URLs, or staff login will send people
  back to the old address. Staff sign in at `numadelic.org/hub/login`.
- Email is sent from the **root** `numadelic.org` registered in Resend (EU
  Ireland), as `info@numadelic.org` (2026-10-14: a general address rather than
  a study-specific one, so a later study, in English or otherwise, can send from
  it too; only the display name before it needs to change). The records Resend issued
  (2026-09-25) all live on their own names and do not touch the root's MX:
  CNAME `send` to `send.forge.rmta.net`, CNAME `rsend` to
  `rsend-euw1.forge.rmta.net`, TXT `resend._domainkey` (the DKIM public key,
  copied from the Resend dashboard), and a recommended TXT `_dmarc`
  (`v=DMARC1; p=none;`, monitoring only, since none existed). Resend generates
  the values per domain, so re-copy them from its dashboard if the domain is ever
  re-added.
- **Verified in Resend on 2026-10-14** (records re-created in Vercel's DNS after
  the nameserver move). `MAIL_FROM=Clear Light <info@numadelic.org>`.
- **Mail sent to `info@numadelic.org` lands in Consultas** (D-118), through
  Resend's receiving, not a mailbox. To switch it on:
  1. In Resend, Domains, numadelic.org: enable **Receiving**. Resend shows an
     **MX** record for the root (`@`); add it in Vercel's DNS exactly as shown
     (host, value, priority). There is no other MX record, so nothing conflicts.
  2. In Resend, Webhooks: add an endpoint
     `https://numadelic.org/api/webhooks/resend` for the event
     **`email.received`**, and copy its signing secret (`whsec_...`).
  3. In Vercel, set `RESEND_WEBHOOK_SECRET` to that secret and redeploy.
     Without it the endpoint answers 503 to everything (closed).
  4. Send a test email to info@ and check Consultas.
  Any address at the domain reaches the inbox, not only `info@`. Replies to
  answered inquiries still go to the staff member who wrote them, and automatic
  emails reply to the team mailbox (`studies.contact_email`).

## Before anything real

Still open, and none of it is satisfied by deploying (`docs/research-data-boundaries.md`):
hosting region and data processing agreements, staff MFA, a least-privilege
database role instead of the Supabase `postgres` role, captcha or WAF plus rate
limiting on the public form, audit retention, and the erasure approach. The
landing page also still needs native Spanish editorial, clinical and ethics
review, and its legal pages need a lawyer or DPO. Until then: synthetic data
only, in every environment.
