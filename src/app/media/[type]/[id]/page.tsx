import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Clock,
  Film,
  Play,
  Star,
  Tv,
  User,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { AvailabilityBadge } from "@/components/AvailabilityBadge";
import { MediaCarousel } from "@/components/MediaCarousel";
import { ReportIssueButton } from "@/components/ReportIssueButton";
import { RequestActionPanel } from "@/components/RequestActionPanel";
import { getCurrentUser } from "@/lib/auth/session";
import { enrichMediaDetail } from "@/lib/availability";
import {
  getMediaDetails,
  type DiscoverMediaType,
  type MediaDetail,
} from "@/lib/tmdb/client";

export const dynamic = "force-dynamic";

export default async function MediaDetailPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/");
  }

  const { type, id } = await params;
  if (type !== "movie" && type !== "tv") {
    notFound();
  }

  const tmdbId = Number(id);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    notFound();
  }

  let detail: MediaDetail | null = null;
  let loadError: string | null = null;

  try {
    const raw = await getMediaDetails(type as DiscoverMediaType, tmdbId);
    detail = enrichMediaDetail(raw);
  } catch (err) {
    loadError =
      err instanceof Error && err.message === "TMDB_NOT_CONFIGURED"
        ? "TMDB API key is not configured yet."
        : "Unable to load title details from TMDB.";
  }

  return (
    <>
      <AppHeader user={user} />
      <main className="page-shell">
        <div style={{ marginBottom: 18 }}>
          <Link href="/" className="btn btn-ghost" id="btn-back-discover">
            <ArrowLeft size={16} />
            <span>Back to Discover</span>
          </Link>
        </div>

        {loadError || !detail ? (
          <section className="panel">
            <h1 className="panel-title">Could not load title</h1>
            <p className="panel-desc">{loadError}</p>
          </section>
        ) : (
          <>
            <section className="detail-backdrop" aria-labelledby="media-title">
              {detail.backdropUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={detail.backdropUrl}
                  alt=""
                  className="detail-backdrop-img"
                />
              )}
              <div className="detail-backdrop-scrim" />

              <div className="detail-hero-content">
                <div className="detail-poster">
                  {detail.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={detail.posterUrl}
                      alt={detail.title}
                      className="media-poster-img"
                    />
                  ) : (
                    <div className="media-poster-fallback">
                      {detail.mediaType === "movie" ? (
                        <Film size={36} />
                      ) : (
                        <Tv size={36} />
                      )}
                      <span>{detail.title}</span>
                    </div>
                  )}
                </div>

                <div>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: 10,
                      marginBottom: 8,
                    }}
                  >
                    <span className="badge badge-neutral">
                      {detail.mediaType === "movie" ? "Movie" : "TV Series"}
                    </span>
                    {detail.isAnime && (
                      <span className="badge badge-amber">Anime</span>
                    )}
                    <AvailabilityBadge status={detail.availability.status} />
                  </div>

                  <h1 id="media-title" className="page-title">
                    {detail.title}
                  </h1>

                  {detail.tagline && (
                    <p
                      style={{
                        color: "var(--text-muted)",
                        fontStyle: "italic",
                        marginTop: 4,
                      }}
                    >
                      {detail.tagline}
                    </p>
                  )}

                  <div className="detail-meta-row">
                    {detail.year && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <Calendar size={14} />
                        {detail.year}
                      </span>
                    )}
                    {detail.runtimeMinutes && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <Clock size={14} />
                        {detail.mediaType === "movie"
                          ? `${detail.runtimeMinutes} min`
                          : `${detail.runtimeMinutes} min / ep`}
                      </span>
                    )}
                    {detail.mediaType === "tv" && detail.numberOfSeasons && (
                      <span>
                        {detail.numberOfSeasons}{" "}
                        {detail.numberOfSeasons === 1 ? "Season" : "Seasons"}
                      </span>
                    )}
                    {detail.voteAverage !== null && (
                      <span className="media-rating">
                        <Star size={14} fill="currentColor" />
                        {detail.voteAverage.toFixed(1)}
                      </span>
                    )}
                    {detail.statusText && <span>• {detail.statusText}</span>}
                  </div>

                  {detail.genres.length > 0 && (
                    <div className="detail-genres">
                      {detail.genreItems && detail.genreItems.length > 0
                        ? detail.genreItems.map((genre) => (
                            <Link
                              key={genre.id}
                              href={`/browse?type=${detail.mediaType}&genre=${genre.id}`}
                              className="badge badge-neutral genre-link"
                            >
                              {genre.name}
                            </Link>
                          ))
                        : detail.genres.map((genre) => (
                            <span key={genre} className="badge badge-neutral">
                              {genre}
                            </span>
                          ))}
                    </div>
                  )}

                  {detail.overview && (
                    <p className="detail-overview">{detail.overview}</p>
                  )}

                  <div className="detail-actions">
                    <RequestActionPanel
                      mediaType={detail.mediaType}
                      externalId={String(detail.id)}
                      tvdbId={detail.tvdbId}
                      isAnime={detail.isAnime}
                      title={detail.title}
                      year={detail.year}
                      posterUrl={detail.posterUrl}
                      availabilityStatus={detail.availability.status}
                      seasons={detail.seasons}
                      isAutoApproved={user.effective_approval_mode === "auto"}
                    />

                    {detail.trailerUrl && (
                      <a
                        href={detail.trailerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary"
                        id="btn-watch-trailer"
                      >
                        <Play size={15} />
                        <span>Watch Trailer</span>
                      </a>
                    )}

                    <ReportIssueButton
                      mediaType={detail.mediaType}
                      externalId={String(detail.id)}
                      title={detail.title}
                    />
                  </div>
                </div>
              </div>
            </section>

            {detail.mediaType === "tv" && detail.seasons.length > 0 && (
              <section className="panel" aria-labelledby="seasons-heading">
                <div className="panel-header">
                  <div>
                    <h2 id="seasons-heading" className="panel-title">
                      Seasons
                    </h2>
                    <p className="panel-desc">
                      Availability synced from your Plex TV library.
                    </p>
                  </div>
                </div>

                <div className="season-list">
                  {detail.seasons.map((season) => (
                    <div key={season.seasonNumber} className="season-item">
                      <div>
                        <div style={{ fontWeight: 600 }}>{season.name}</div>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          {season.episodeCount} episodes
                          {season.airDate ? ` • ${season.airDate.slice(0, 4)}` : ""}
                        </div>
                      </div>
                      <span
                        className={`badge ${
                          season.availableOnPlex ? "badge-green" : "badge-neutral"
                        }`}
                      >
                        {season.availableOnPlex ? "On Plex" : "Missing"}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {detail.cast.length > 0 && (
              <section className="panel" aria-labelledby="cast-heading">
                <div className="panel-header">
                  <h2 id="cast-heading" className="panel-title">
                    Top Cast
                  </h2>
                </div>

                <div className="cast-grid">
                  {detail.cast.map((member) => (
                    <div key={member.id} className="cast-card">
                      <div className="cast-photo">
                        {member.profileUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={member.profileUrl}
                            alt={member.name}
                            loading="lazy"
                          />
                        ) : (
                          <User size={28} />
                        )}
                      </div>
                      <div className="cast-info">
                        <div className="cast-name">{member.name}</div>
                        {member.character && (
                          <div className="cast-character">{member.character}</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {detail.recommendations && detail.recommendations.length > 0 && (
              <MediaCarousel
                id="recommendations-carousel"
                title="More Like This"
                items={detail.recommendations}
              />
            )}
          </>
        )}
      </main>
    </>
  );
}
