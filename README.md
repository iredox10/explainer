# Explainer

Visual journalism and scrollytelling platform built with **Astro 5** (SSR, `@astrojs/node` standalone), **React 18**, **Tailwind CSS**, and **Appwrite** (Auth, TablesDB, Storage, Teams, Sites, Functions).

## Setup

```sh
bun install
cp .env.example .env   # fill in Appwrite endpoint, project ID, and API key
bun scripts/setup-appwrite.js   # provisions DB, tables, indexes, bucket, team, settings, admin
```

The setup script is idempotent and reads `.env`. Set `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` to create the first superadmin.

## Commands

| Command | Action |
| :--- | :--- |
| `bun dev` | Start dev server at `localhost:4321` |
| `bun run build` | Build production SSR output to `./dist/` |
| `bun run preview` | Preview the production build locally |
| `bun astro check` | Type-check Astro files |
| `bun scripts/setup-appwrite.js` | Provision Appwrite resources |

## Structure

- `src/pages/` — Astro routes (public site + `/admin` dashboard)
- `src/pages/api/` — API routes (admin users, campaigns, cron, submissions, subscribe)
- `src/components/` — Astro/React components (`admin/`, `ui/`, `templates/`)
- `src/lib/` — Appwrite clients (`appwrite.js`, `server-appwrite.js`), services (`services.js`), helpers
- `src/layouts/` — Page layouts
- `scripts/setup-appwrite.js` — Appwrite schema provisioning

## Environment

See `.env.example`. `PUBLIC_*` variables are exposed to the browser; all other values are server-only. Never commit `.env`.

## Deployment

Hosted on **Appwrite Sites** (framework `astro`, adapter `ssr`, build runtime Node). Configure the environment variables from `.env.example` in the site settings, then deploy. Scheduled publishing is triggered by an Appwrite Function cron that calls `/api/cron/publish-scheduled` with `Authorization: Bearer $CRON_SECRET`.

See `AGENTS.md` for architecture and coding conventions.
