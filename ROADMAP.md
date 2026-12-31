# Plex Media Request App — Project Roadmap

A self-hosted, mobile-friendly web app (PWA) to replace Requestrr so friends and family can browse, search, and request movies, TV shows, and other media for your Plex server, backed by an extensible `*arr` integration layer.

---

## Architecture Overview

To keep the app clean while supporting Sonarr, Radarr, and future `*arr` services, the backend decouples **Discovery/Metadata** from **Fulfillment (`*arr` Adapters)** and **Library Sync (Plex)**.

```mermaid
flowchart LR
    U["Friends & Family (Web / PWA)"] --> APP["Request App (UI + API + DB)"]
    APP <--> PLEX["Plex Media Server (OAuth + Library Sync)"]
    APP --> META["Discovery Providers (TMDB, MusicBrainz, OpenLibrary)"]
    APP --> ROUTER["Fulfillment Router (Rules & Multi-Instance)"]
    ROUTER --> SONARR["Sonarr Adapter (TV)"]
    ROUTER --> RADARR["Radarr Adapter (Movies)"]
    ROUTER --> LIDARR["Lidarr Adapter (Music)"]
    ROUTER --> READARR["Readarr Adapter (Books)"]
    SONARR -. Webhooks .-> APP
    RADARR -. Webhooks .-> APP
```

---

## Extensible `*arr` Provider Architecture

Most `*arr` apps (Sonarr, Radarr, Lidarr, Readarr, Whisparr) share the **Servarr** codebase and follow nearly identical REST conventions (`X-Api-Key` header, root folders, quality profiles, tags, lookup endpoints, and webhook events). Designing around a **Provider/Adapter pattern** from day one makes adding new services straightforward:

1. **Media Type Registry**: Define media domains (`movie`, `tv`, `music`, `book`, `comic`) independently of specific backend apps.
2. **Metadata Provider Interface**: Each media domain plugs into a discovery source (`search`, `getDetails`, `getTrending`, `resolveExternalId`) — e.g., TMDB for Movies/TV, MusicBrainz for Music, OpenLibrary/Hardcover for Books.
3. **Fulfillment Adapter Interface** (with a shared `ServarrBaseAdapter` for Servarr-family apps):
   - `testConnection()` — validate URL & API key
   - `getCapabilities()` — fetch quality profiles, root folders, tags, language/metadata profiles
   - `lookup(externalId)` — map discovery ID (TMDB/TVDB/MusicBrainz/etc.) to the `*arr` item
   - `submitRequest(item, options)` — add & trigger search (with season selection, quality profile, root folder)
   - `getStatus(externalId)` — check monitored, downloading, or on-disk state
   - `handleWebhook(payload)` — normalize `OnGrab` / `OnDownload` / `OnImport` events
4. **Multi-Instance Routing Rules**: Support multiple instances of the same adapter (e.g., `Radarr-1080p` vs. `Radarr-4K`, `Sonarr-Main` vs. `Sonarr-Anime`) routed by tags, genre, or user selection.

---

## Phased Roadmap

### Phase 0 — Decisions & Project Setup
- [x] Confirm target stack (TypeScript full-stack Next.js + SQLite in a single Docker container, PWA)
- [x] Confirm hosting & remote access strategy (Docker on Synology NAS + DDNS, Reverse Proxy & port forwarding)
- [x] Define initial user permissions model (Plex OAuth; manual approval by default, global toggle to switch default, per-user overrides)
- [x] Set up repository, linting, formatting, and local dev environment (including Vitest & dev-auth helpers)

### Phase 1 — Core Foundation & Plex Authentication
- [x] Database schema for users, sessions, media cache, requests, and service connections
- [x] **Plex OAuth (PIN flow)** login so users sign in with their existing Plex accounts
- [x] Plex server membership check (restrict access to users who have access to your Plex server)
- [x] Role-based access control (Admin vs. Standard User), global approval mode toggle (`Manual` default / `Auto-Approve`), and per-user override rules (`Inherit Global` / `Auto-Approve` / `Manual`)
- [x] Admin settings UI for configuring Plex and connected services

### Phase 2 — Discovery & Plex Library Awareness
- [x] TMDB integration: search (movies & TV), trending/popular feeds, detail pages (synopsis, trailer, cast, seasons)
- [x] Plex library sync job (initial scan + on-demand sync) mapping Plex GUIDs (`tmdb://`, `tvdb://`, `imdb://`) and available TV seasons
- [x] Availability badges across search and detail pages (`Available`, `Partially Available`, `Requested`, `Pending`)
- [x] Mobile-first responsive UI for browsing and searching

### Phase 3 — Request Engine & Sonarr / Radarr Adapters
- [x] Implement core `FulfillmentAdapter` interface and shared `ServarrBaseAdapter`
- [x] **Radarr v3 adapter**: test connection, sync root folders & quality profiles, submit movie requests
- [x] **Sonarr v3 adapter**: test connection, sync root folders & quality profiles, support **per-season** or full-series requests
- [x] Request lifecycle state machine (`Pending` → `Approved` → `Processing` → `Available` / `Declined` / `Failed`)
- [x] Admin approval queue (approve, decline with reason, override quality profile or root folder)
- [x] User "My Requests" dashboard with live status tracking

### Phase 4 — Webhooks, Notifications & Quality of Life
- [x] Inbound webhook endpoints for Sonarr, Radarr, and Plex to update request status automatically
- [x] Outbound notification adapters: **Discord / Telegram webhooks**, **Email (SMTP)**, and **Web Push (PWA)**
- [x] Admin notifications for new pending requests; user notifications when requests are approved or available
- [x] Basic issue reporting (e.g., "bad audio", "missing subtitles", "wrong video") tied to Plex items

### Phase 5 — Expanding Beyond Sonarr & Radarr
- [ ] Multi-instance routing rules (e.g., 4K Radarr, Anime Sonarr)
- [ ] **Lidarr adapter** + MusicBrainz discovery provider (artists & albums)
- [ ] **Readarr adapter** (or alternative book manager) + book metadata provider (e.g., OpenLibrary / Hardcover)
- [ ] Optional: **Mylar3 / Kapowarr** (comics) or **Bazarr** (subtitle requests)
- [ ] Unified global search with media-type tabs (Movies, TV, Music, Books) enabled dynamically based on configured adapters

### Phase 6 — PWA Polish & Self-Hosting Packaging
- [x] Progressive Web App (PWA) manifest, icons, and offline/app-shell polish ("Add to Home Screen" on iOS & Android)
- [x] Single-container **Docker image** + `docker-compose.yml` template with persistent volume for DB/config
- [x] Health checks, structured logging, and backup/restore documentation
- [x] Security hardening (rate limiting, encrypted API keys at rest, HTTP security headers & cookie hardening)

---

## Decision Log

| Decision | Status | Choice / Notes |
| --- | --- | --- |
| Hosting & Remote access | Decided | Docker on Synology NAS (Container Manager) + Synology DDNS, Reverse Proxy & port forwarding. Must honor `X-Forwarded-*` headers & support single-container `/config` volume. |
| Authentication | Decided | Plex OAuth (PIN flow) with Plex server membership verification. |
| Approval policy | Decided | Manual approval by default, with a global toggle (`Manual` / `Auto-Approve`) and per-user overrides (`Inherit Global` / `Auto-Approve` / `Manual`). |
| App form factor | Decided | Web App / PWA (mobile-first, installable on iOS & Android). |
| Tech stack | Decided | TypeScript full-stack (Next.js) in a single Docker container. |
| Database | Decided | SQLite (persisted in `/config` volume for easy Synology backup). |
| Initial `*arr` targets | Decided | Sonarr & Radarr first, built on an extensible `FulfillmentAdapter` / `ServarrBaseAdapter` layer for future `*arr` services. |
| Notification channels | Decided | Discord / Telegram webhooks, Email (SMTP), and Web Push (PWA). |
| Indexer management | Noted | Prowlarr (managed behind `*arr` apps; optional admin health check later). |
