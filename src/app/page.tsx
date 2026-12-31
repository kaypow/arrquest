import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, Search, Server } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { SignInView } from "@/components/SignInView";
import { getCurrentUser } from "@/lib/auth/session";
import { isDevAuthEnabled } from "@/lib/config";
import { getDb, getSetting } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();

  if (!user) {
    return <SignInView devAuthEnabled={isDevAuthEnabled()} />;
  }

  const db = getDb();
  const hasPlexUrl = Boolean(getSetting("plex_server_url", db));
  const hasTmdbKey = Boolean(getSetting("tmdb_api_key_enc", db));
  const serviceCount = (
    db.prepare("SELECT COUNT(*) as count FROM service_connections").get() as {
      count: number;
    }
  ).count;

  const isAutoApproved = user.effective_approval_mode === "auto";

  return (
    <>
      <AppHeader user={user} />
      <main className="page-shell">
        <section className="search-hero" aria-labelledby="discover-heading">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div>
              <h1 id="discover-heading" className="page-title">
                Find movies &amp; TV shows
              </h1>
              <p className="page-subtitle">
                Search for titles to check Plex availability or submit a new
                request.
              </p>
            </div>

            <span
              className={`badge ${isAutoApproved ? "badge-green" : "badge-amber"}`}
              title="Your effective request approval policy"
            >
              {isAutoApproved ? <CheckCircle2 size={14} /> : <Clock size={14} />}
              {isAutoApproved
                ? "Auto-approve enabled"
                : "Requests require admin approval"}
            </span>
          </div>

          <div className="search-bar">
            <Search size={18} style={{ color: "var(--text-muted)" }} />
            <input
              id="discover-search-input"
              type="search"
              disabled
              placeholder="TMDB search & Plex availability badges arrive in Phase 2…"
              aria-label="Search movies and TV shows"
            />
            <button type="button" className="btn btn-primary" disabled>
              Search
            </button>
          </div>
        </section>

        {user.role === "admin" && (
          <section className="panel" aria-labelledby="setup-heading">
            <div className="panel-header">
              <div>
                <h2 id="setup-heading" className="panel-title">
                  Server Setup Readiness
                </h2>
                <p className="panel-desc">
                  Connect Plex, TMDB, and your *arr services before Phase 2
                  discovery and Phase 3 fulfillment.
                </p>
              </div>
              <Link href="/admin" className="btn btn-secondary" id="link-open-admin">
                <Server size={15} />
                <span>Open Admin Settings</span>
                <ArrowRight size={15} />
              </Link>
            </div>

            <div className="checklist-grid">
              <div className="status-row">
                <span>Plex Server URL</span>
                <span className={`badge ${hasPlexUrl ? "badge-green" : "badge-neutral"}`}>
                  {hasPlexUrl ? "Configured" : "Not set"}
                </span>
              </div>
              <div className="status-row">
                <span>TMDB API Key</span>
                <span className={`badge ${hasTmdbKey ? "badge-green" : "badge-neutral"}`}>
                  {hasTmdbKey ? "Saved" : "Not set"}
                </span>
              </div>
              <div className="status-row">
                <span>Connected *arr Services</span>
                <span
                  className={`badge ${serviceCount > 0 ? "badge-green" : "badge-neutral"}`}
                >
                  {serviceCount > 0 ? `${serviceCount} configured` : "None yet"}
                </span>
              </div>
            </div>
          </section>
        )}
      </main>
    </>
  );
}
