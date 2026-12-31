"use client";

import { useRef } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import type { MediaSummary } from "@/lib/tmdb/client";
import { MediaCard } from "./MediaCard";

interface MediaCarouselProps {
  id: string;
  title: string;
  items: MediaSummary[];
  seeAllHref?: string;
  subtitle?: string;
}

export function MediaCarousel({
  id,
  title,
  items,
  seeAllHref,
  subtitle,
}: MediaCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);

  if (items.length === 0) return null;

  function scrollByAmount(delta: number) {
    trackRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  }

  return (
    <section className="media-section" aria-labelledby={id}>
      <div className="media-section-header">
        <div>
          <h2 id={id} className="media-section-title">
            {title}
          </h2>
          {subtitle && (
            <p className="media-section-subtitle">{subtitle}</p>
          )}
        </div>

        <div className="carousel-controls">
          {seeAllHref && (
            <Link href={seeAllHref} className="see-all-link">
              <span>See all</span>
              <ArrowRight size={14} />
            </Link>
          )}
          <div className="carousel-nav-btns">
            <button
              type="button"
              className="icon-circle-btn"
              aria-label={`Scroll ${title} left`}
              onClick={() => scrollByAmount(-520)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="icon-circle-btn"
              aria-label={`Scroll ${title} right`}
              onClick={() => scrollByAmount(520)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      <div ref={trackRef} className="carousel-track">
        {items.map((item) => (
          <div
            key={`${item.mediaType}-${item.id}`}
            className="carousel-item"
          >
            <MediaCard item={item} />
          </div>
        ))}
      </div>
    </section>
  );
}
