# Deploying Arrquest on Synology NAS

This guide walks through running **Arrquest** as a single Docker container on a Synology NAS behind Synology DDNS and the built-in Reverse Proxy.

---

## 1. Prepare Persistent Storage

Create a dedicated config folder on your Synology NAS (e.g., via File Station):

```text
/volume1/docker/arrquest/config
```

This single directory stores:
- `arrquest.db` (SQLite database with users, requests, Plex library cache, and encrypted service configs)
- `.secret` (auto-generated AES-256-GCM encryption key if `APP_SECRET` is not set)

> **Important:** Back up both `arrquest.db` and `.secret` together. Without `.secret` (or your `APP_SECRET` env var), stored `*arr` API keys and Plex tokens cannot be decrypted.

---

## 2. Deploy via Container Manager (`docker-compose.yml`)

Arrquest automatically builds and publishes multi-arch (`linux/amd64` & `linux/arm64`) Docker images to GitHub Container Registry (`ghcr.io/kaypow/arrquest:latest`) on every push to `main`.

> **Private Repo Note:** Because `kaypow/arrquest` is a private repository, its GHCR package is private by default. On your Synology, either:
> - **Option A (Recommended):** Create a GitHub Personal Access Token (classic) with `read:packages` scope, then add `ghcr.io` in **Container Manager → Registry → Settings** (or run `docker login ghcr.io -u kaypow` via SSH).
> - **Option B:** Change the `arrquest` package visibility on GitHub to Public (code stays private; only the container image is pullable).

1. Create `/volume1/docker/arrquest/docker-compose.yml`:

```yaml
services:
  arrquest:
    image: ghcr.io/kaypow/arrquest:latest
    container_name: arrquest
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      - TZ=America/Los_Angeles
      - CONFIG_DIR=/config
      - APP_URL=https://your-nas.synology.me:5443
    volumes:
      - /volume1/docker/arrquest/config:/config
```

2. In **Synology Container Manager → Project → Create**, point to `/volume1/docker/arrquest` and start the project.
3. Verify the container is healthy:
   ```bash
   curl http://localhost:3000/api/health
   ```

To update later, open the project in Container Manager and click **Action → Build / Pull** (or `docker compose pull && docker compose up -d`).

---

## 3. Configure Synology DDNS & Reverse Proxy

Use a dedicated custom HTTPS port like `5443` (or any unused port) to avoid conflicts with `443`, DSM (`5000`/`5001`), and `synology-docker-mcp` (`3443`).

1. **DDNS:** In **Control Panel → External Access → DDNS**, configure your `*.synology.me` (or custom) hostname and enable Let's Encrypt SSL under **Control Panel → Security → Certificate**.
2. **Reverse Proxy:** In **Control Panel → Login Portal → Advanced → Reverse Proxy → Create**:
   - **Source:**
     - Protocol: `HTTPS`
     - Hostname: `your-nas.synology.me`
     - Port: `5443`
   - **Destination:**
     - Protocol: `HTTP`
     - Hostname: `localhost` (or your Synology LAN IP)
     - Port: `3000`
   - **Custom Header tab:** Click **Create → WebSocket** (adds `Upgrade` & `Connection` headers). Synology automatically forwards `X-Forwarded-Proto`, `X-Forwarded-Host`, and `X-Forwarded-Port`, which Arrquest honors for secure cookies and webhook URLs.
3. **Router Port Forwarding:** Forward TCP port `5443` → `<NAS_LAN_IP>:5443` on your router. **Do not** expose Sonarr (`8989`), Radarr (`7878`), or Prowlarr (`9696`) to the internet—Arrquest talks to them over your local network.

---

## 4. First-Time Setup

1. Open `https://your-nas.synology.me:5443` and click **Sign in with Plex** using your **Plex server owner account**.
   - The first account to sign in is automatically promoted to **Admin** and detects your Plex Machine ID.
2. Go to **Admin → Plex & Metadata**:
   - Confirm your local Plex Server URL (e.g., `http://192.168.1.x:32400`).
   - Add your free **TMDB API Key** (v3 key or v4 Read Access Token).
   - Click **Sync Plex Library Now**.
3. Go to **Admin → *arr Services**:
   - Add your local **Radarr** and **Sonarr** instances and click **Test & Sync Profiles** on each.
4. Go to **Admin → Notifications & Webhooks**:
   - Copy the **Radarr** and **Sonarr** webhook URLs into each app (**Settings → Connect → Webhook**, enable *On Grab* and *On Import/Download*).
   - Optionally configure **Discord**, **Telegram**, **Email (SMTP)**, or **Web Push**.
5. On phones, open your Arrquest URL in Safari (iOS) or Chrome (Android) and choose **Add to Home Screen** to install it as a PWA.

---

## 5. Backup & Restore

### Automated Backup (Synology Hyper Backup)
Include `/volume1/docker/arrquest/config` in your Synology Hyper Backup task. Because SQLite uses WAL mode, for a guaranteed consistent point-in-time snapshot you can also run a scheduled Synology Task Scheduler script:

```bash
sqlite3 /volume1/docker/arrquest/config/arrquest.db ".backup '/volume1/backups/arrquest-$(date +%F).db'"
cp /volume1/docker/arrquest/config/.secret /volume1/backups/arrquest.secret
```

### Restore
1. Stop the `arrquest` container in Container Manager.
2. Replace `arrquest.db` (and remove any stale `-wal` / `-shm` files) and `.secret` inside `/volume1/docker/arrquest/config/`.
3. Start the container and verify `/api/health`.
