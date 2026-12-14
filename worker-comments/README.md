# `shukelabs-comments` — generic product comments

This standalone Cloudflare Worker + D1 store powers the site's product comment
blocks. A successful submission is **published immediately**; there is no
pending or approval state. The Worker is generic: `slug` is data, so Ferry,
HappyNotes, NewWords and later products share one Worker, one database and one
component.

The Worker has no GitHub credential and never creates an issue, sends email or
sends a notification. The moderator (贝塔) reads the listing, files a useful
issue in the product's owning repository when appropriate, then marks the
comment handled; spam is removed with a reason and a body-free audit record.

## API

| Method | Path | Auth | Effect |
| --- | --- | --- | --- |
| `GET` | `/comments/:slug` | none | Return the live comments for that slug. The public response contains only id, slug, display name, body and creation time. |
| `POST` | `/comments/:slug` | site Origin + Turnstile | Validate, rate-limit and publish a comment immediately. |
| `GET` | `/audit` | none for the shell | Open the same-origin moderator UI; the UI asks for the Bearer secret in memory. |
| `GET` | `/internal/moderation` | Bearer | List unhandled/handled live comments, recently removed comments and deletion records. |
| `POST` | `/internal/delete` | Bearer | Remove a live comment and record its slug, id, reason and removal time. |
| `POST` | `/internal/handle` | Bearer | Mark a live comment handled with an HTTPS issue URL. |
| `GET` | `/internal/deletions/:id` | Bearer | Return one stable deletion record URL. The secret is never part of the URL. |
| `GET` | `/audit/deletions/:id` | none for the shell | Open the data-free detail shell for a deletion record. Enter the secret to load it. |

Public `GET` is intentionally open because it exposes only public comment
fields. CORS grants browser reads to `https://shukelabs.com` and
`https://beta.shukelabs.com`; an unknown Origin does not receive a CORS grant.
`POST` requires one of those site Origins.

## Numbered D1 migrations

`schema.sql` is the complete schema for a fresh database. Changes to an already
provisioned live database use numbered files in `migrations/`, named
`NNNN_short_description.sql`, and must be applied in order before deploying code
that depends on them. The `app_version` migration is additive and nullable, so
old comment rows remain valid:

```bash
npx wrangler d1 execute shukelabs-comments --remote \
  --file=./migrations/0001_add_app_version.sql
```

Apply that file once before deploying the Worker version that writes
`app_version`; do not use the fresh-database `schema.sql` command as a substitute
for an already provisioned database.

## Abuse and retention rules

- Turnstile is verified exactly once before the limiter. The comment body and
  display name are not included in the verification request; only the one-use
  anti-bot token is sent to Cloudflare's verification endpoint.
- Ferry's optional `appVersion` submission value is trimmed and capped at 80
  characters. Empty or missing input is stored as `NULL`. The value is
  user-supplied context for moderator diagnosis, returned only by the
  authenticated moderation listing and shown in `/audit`; public comment reads
  never expose it, and the Worker does not infer or collect it automatically.
- A salted SHA-256 of the client IP is the limiter key. The raw IP is never
  stored. One fixed UTC-hour bucket accepts at most 3 comments. Because this is
  a fixed bucket rather than a rolling window, a boundary can admit up to 6
  submissions in a rolling hour.
- Comment and display-name bounds are 2000 and 80 characters. Delete reasons
  are capped at 500 characters. Rejected submissions do not insert a comment.
- Ordinary comments have no creation-time expiry. A moderator removal sets
  `deleted_at` and `deleted_reason` and hides the comment from public reads at
  once. The comment row, including its body, remains available to moderators
  until the Worker Cron (`0 * * * *`) physically deletes it on the first run at
  or after 30 days from removal. The body-free `moderation_log` tombstone keeps
  the slug, reason and removal time after that; there is no read-time expiry
  filter standing in for physical deletion.
- Rate-limit rows use fixed UTC-hour buckets and are retained for a 24-hour
  window. The same hourly Cron deletes buckets older than the cutoff, so
  physical cleanup can therefore happen up to one hour after the 24-hour mark.
- A manual deletion record never stores the deleted text. Its stable detail URL
  is `/audit/deletions/:id`; hand the URL and the moderator credential to shuke
  through the team's private relay, never by putting the credential in the URL
  or repository.

## One-time provisioning and deploy

Run these commands from this directory with `npx wrangler`. The placeholder
database id remains in the repository until an operator provisions the live
resource.

```bash
# 1. Create the independent D1 database and put the printed id in wrangler.toml.
npx wrangler d1 create shukelabs-comments

# 2. Apply the schema remotely.
npx wrangler d1 execute shukelabs-comments --remote --file=./schema.sql

# 3. Set the secret paired with src/config/site.ts:TURNSTILE_SITE_KEY and the
#    private moderator bearer. Neither value belongs in git.
npx wrangler secret put TURNSTILE_SECRET
npx wrangler secret put INTERNAL_SECRET

# 4. Deploy the Worker and its custom domain + Cron trigger.
npx wrangler deploy
```

The custom-domain route provisions `comments.shukelabs.com` when the zone is
in the same Cloudflare account. Otherwise point the DNS record at the Worker as
usual. The site uses the public `TURNSTILE_SITE_KEY` already shared with the
idea form; the Worker secret must be the matching private key.

## Moderator day one

1. Open `https://comments.shukelabs.com/audit` and enter `INTERNAL_SECRET`.
   The page is noindex/no-store, uses no third-party script, and never saves
   the secret to URL, localStorage or logs.
2. Read **Live, unhandled comments**. For a useful suggestion, file the issue
   in the repository that owns the product, then paste its HTTPS URL and choose
   **Mark handled**. The comment remains public but will not reappear as
   unhandled.
3. For spam or abuse, enter a short reason and choose **Delete**. The Worker
   returns a stable deletion-record URL. Pass that URL and the credential to
   shuke privately if he wants to inspect it; the Worker sends no notification.
4. The hourly Cron physically removes comments 30 days after a moderator
   removal. The body-free deletion records remain, and a handled comment is
   not removed merely because it was handled.

## Local checks

The Worker tests use a stateful fake D1 because the repository's CI runs Node
22, where `node:sqlite` still needs an experimental flag. They exercise the
same `prepare().bind().first()/.all()/.run()` and `batch()` calls used by the
Worker, including the single-statement limiter contract:

```bash
node --test worker-comments/test/*.test.mjs
```
