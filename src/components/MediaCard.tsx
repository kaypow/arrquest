import Link from "next/link";
import { Film, Star, Tv } from "lucide-react";
import type { MediaSummary } from "@/lib/tmdb/client";
import { AvailabilityBadge } from "./AvailabilityBadge";

interface MediaCardProps {
  item: MediaSummary;
}

export function MediaCard({ item }: MediaCardProps) {
  const href = `/media/${item.mediaType}/${item.id}`;

  return (
    <Link href={href} className="media-card" id={`media-card-${item.mediaType}-${item.id}`}>
      <div className="media-poster-wrap">
        {item.posterUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.posterUrl}
            alt={item.title}
            className="media-poster-img"
            loading="lazy"
          />
        ) : (
          <div className="media-poster-fallback">
            {item.mediaType === "movie" ? <Film size={28} /> : <Tv size={28} />}
            <span>{item.title}</span>
          </div>
        )}

        <div className="media-card-badge">
          <AvailabilityBadge status={item.availability.status} compact />
        </div>

        <span className="media-card-type">
          {item.mediaType === "movie" ? "Movie" : "TV"}
        </span>
      </div>

      <div className="media-card-body">
        <div className="media-card-title" title={item.title}>
          {item.title}
        </div>
        <div className="media-card-meta">
          <span>{item.year ?? "TBA"}</span>
          {item.voteAverage !== null && (
            <span className="media-rating">
              <Star size={11} fill="currentColor" />
              {item.voteAverage.toFixed(1)}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
