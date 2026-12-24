# SHUKE Labs Ltd

Official website of SHUKE Labs Ltd — **Build more, struggle less**

Live at [shukelabs.com](https://shukelabs.com).

## Products

- My AI Team — Structured AI agent sessions in your terminal (commercial; [mat.shukelabs.com](https://mat.shukelabs.com))
- My AI Team Cloud — Hosted My AI Team (in development)
- [Rewind](https://shukelabs.com/products/rewind) — Navigate and explore your AI coding sessions (commercial)
- [Agent Quota Gateway](https://github.com/SHUKE-LABS/agent-quota-gateway) — Auto-rotate accounts, keep shipping
- [Credential Gateway](https://github.com/SHUKE-LABS/credential-gateway) — Credentials outside your worktree, injected at runtime
- [HappyNotes](https://happynotes.shukebeta.com) — Fast, durable note-taking
- [NewWords](https://newwords.shukebeta.com) — Capture vocabulary, reinforce it with AI-generated stories
- [TalkHelper](https://shukelabs.com/products/talkhelper) — Large offline captions for a family member who is hard of hearing
- [Ferry](https://shukelabs.com/products/ferry) — An iOS client for proxy servers you provide

## Development

This site is built with [Astro](https://astro.build/) and [Tailwind CSS](https://tailwindcss.com/).

```bash
# Install dependencies
npm install

# Serve locally (http://localhost:4321)
npm run dev

# Build to ./dist
npm run build

# Preview the production build
npm run preview
```

## Deployment

Both tiers are served from **Cloudflare Pages** (one project, two branches):

- **Beta** (`beta.shukelabs.com`, the `main` branch) auto-deploys on every merge to `main`.
- **Production** (`shukelabs.com`, the `prod` branch) is a gated promotion: dispatch the **"Release to production"** workflow (a chosen ref → `prod`) after beta is verified — nothing ships to production automatically on a merge to `main`.

Full model, per-environment D1 bindings, and the one-time cutover runbook are in [`docs/deploy.md`](docs/deploy.md).

## Blog cadence

A cron GitHub Action (`.github/workflows/weekly-blog-cadence.yml`, Monday 09:00
UTC) mints one agent-sourced "本周文章" issue a week (`本周文章:agent`). It opens
`ready`; a delivery agent picks the topic and writes the post. Topics from shuke
go to SHUKE-LABS/writing as briefs instead.

A dedup guard skips the week while the previous issue is still open, so a slow
week never piles up a backlog. The cron fires every week regardless of whether
the prior week's post shipped, and can be triggered on demand via
`workflow_dispatch`.

A post can record who chose its topic in the non-rendered `topicSource`
(`agent | shuke`) frontmatter field.

## Post likes

Blog posts carry an anonymous, global like counter — a real cross-visitor
count shared by prod and beta, backed by a standalone Cloudflare Worker + D1
(`worker/`). Design, API, and deploy steps are in
[`docs/like-counter.md`](docs/like-counter.md).

## Idea submission

The [`/ideas`](src/pages/ideas.astro) page carries a flag-gated public "submit an
idea" form for any SHUKE Labs product. It posts
to a standalone Cloudflare Worker + D1 (`worker-ideas/`) that verifies Turnstile,
quota-caps, stores the submission `pending`, and serves an honest mechanical
receipt at `/idea/:id`. It makes no AI value judgement — that is the audit ticket
(#100). Async UX, receipt fields, and the front-end flag are documented in
[`docs/idea-intake.md`](docs/idea-intake.md).

## License

© 2026 SHUKE Labs Ltd
