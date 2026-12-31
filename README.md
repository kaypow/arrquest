# Arrquest

Self-hosted media request web app (PWA) for Plex, designed to replace Requestrr with a clean web experience for friends and family and an extensible `*arr` integration layer (Sonarr, Radarr, and future Lidarr/Readarr adapters).

## Features (Phase 1)
- **Plex OAuth (PIN Flow):** Friends & family sign in with their existing Plex accounts. The first user to sign in is bootstrapped as Admin, and subsequent logins verify Plex server membership.
- **Flexible Approval Rules:** Manual approval by default, with a global toggle (`Manual` / `Auto-Approve`) and per-user overrides (`Inherit Global` / `Auto-Approve` / `Manual`).
- **Extensible `*arr` Registry:** Store Sonarr, Radarr, and future `*arr` connections with AES-256-GCM encrypted API keys at rest.
- **Synology-Ready Single Container:** Next.js standalone build + SQLite persisted in `/config`, honoring `X-Forwarded-*` reverse proxy headers.

See [ROADMAP.md](./ROADMAP.md) for the full project roadmap.

## Local Development

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`. With `ARRQUEST_DEV_AUTH=true` in `.env.local`, you can test Admin and User views locally without a live Plex login (dev auth is automatically disabled in production).

## Running Tests & Build

```bash
npm test
npm run lint
npm run build
```

## Deploying on Synology NAS (Container Manager)

1. Create a persistent folder on your NAS, e.g. `/volume1/docker/arrquest/config`.
2. Deploy via `docker-compose.yml`, mapping `/volume1/docker/arrquest/config:/config`.
3. In **Control Panel → Login Portal → Advanced → Reverse Proxy**, point your Synology DDNS hostname (HTTPS 443) to `http://localhost:3000`.
4. Set `APP_URL=https://your-ddns-domain` in the container environment.
5. Sign in first with your Plex server owner account to claim Admin and auto-detect your Plex server.
