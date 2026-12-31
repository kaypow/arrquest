# Arrquest

Self-hosted media request web app (PWA) for Plex, designed to replace Requestrr with a clean, mobile-friendly web experience for friends and family and an extensible `*arr` integration layer (Sonarr, Radarr, and future Lidarr/Readarr adapters).

## Features
- **Plex OAuth (PIN Flow):** Friends & family sign in with their existing Plex accounts. The first account to sign in bootstraps as Admin; subsequent logins verify Plex Media Server membership.
- **Flexible Approval Rules:** Manual approval by default, with a global toggle (`Manual` / `Auto-Approve`) and per-user overrides (`Inherit Global` / `Auto-Approve` / `Manual`).
- **TMDB Discovery & Plex Library Sync:** Live movie/TV search, trending & popular feeds, detail pages (synopsis, trailer, cast, per-season availability), and `On Plex` / `Partial` / `Requested` / `Pending` badges.
- **Sonarr & Radarr v3 Fulfillment:** Shared `ServarrBaseAdapter`, connection testing + quality profile / root folder sync, per-season TV requests, Admin approval queue with overrides, and a **My Requests** dashboard.
- **Webhooks, Notifications & Issues:** Inbound webhooks for Radarr, Sonarr, and Plex; outbound notifications via Discord, Telegram, Email (SMTP), and Web Push (PWA); and user issue reporting on Plex titles.
- **Synology-Ready PWA & Single Container:** Installable mobile PWA, AES-256-GCM encrypted secrets at rest, IP rate limiting, HTTP security headers, structured JSON logging, and SQLite persisted in `/config`.

See [ROADMAP.md](./ROADMAP.md) for project status and [docs/SYNOLOGY_DEPLOY.md](./docs/SYNOLOGY_DEPLOY.md) for the full Synology NAS + Reverse Proxy + Backup/Restore guide.

## Local Development

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`. With `ARRQUEST_DEV_AUTH=true` in `.env.local`, you can test Admin and User views locally without a live Plex login (automatically disabled in production).

## Tests, Lint & Build

```bash
npm test
npm run lint
npm run build
```
