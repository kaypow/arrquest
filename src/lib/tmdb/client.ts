import { decryptSecret } from "@/lib/crypto";
import { getDb, getSetting } from "@/lib/db";

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

export type DiscoverMediaType = "movie" | "tv";

export type AvailabilityStatus =
  | "available"
  | "partially_available"
  | "processing"
  | "pending"
  | "none";

export interface AvailabilityInfo {
  status: AvailabilityStatus;
  availableSeasons: number[];
  requestId?: number;
}

export interface MediaSummary {
  id: number;
  mediaType: DiscoverMediaType;
  title: string;
  overview: string;
  year: number | null;
  releaseDate: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  voteAverage: number | null;
  availability: AvailabilityInfo;
}

export interface SeasonSummary {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate: string | null;
  posterUrl: string | null;
  availableOnPlex: boolean;
}

export interface CastMember {
  id: number;
  name: string;
  character: string;
  profileUrl: string | null;
}

export interface MediaDetail extends MediaSummary {
  tagline: string | null;
  statusText: string | null;
  runtimeMinutes: number | null;
  originalLanguage: string | null;
  isAnime: boolean;
  genres: string[];
  trailerUrl: string | null;
  imdbId: string | null;
  tvdbId: string | null;
  numberOfSeasons: number | null;
  seasons: SeasonSummary[];
  cast: CastMember[];
}

export function isAnimeTitle(params: {
  mediaType: DiscoverMediaType;
  originalLanguage?: string | null;
  genres: string[];
}): boolean {
  if (params.mediaType !== "tv") return false;
  const isJapanese = params.originalLanguage?.toLowerCase() === "ja";
  const isAnimation = params.genres.some(
    (g) => g.toLowerCase() === "animation"
  );
  return isJapanese && isAnimation;
}

export function tmdbImage(
  path: string | null | undefined,
  size: "w342" | "w500" | "w780" | "w1280" | "w185" = "w500"
): string | null {
  if (!path) return null;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function getTmdbApiKey(): string | null {
  const db = getDb();
  const encrypted = getSetting("tmdb_api_key_enc", db);
  if (encrypted) {
    try {
      const decrypted = decryptSecret(encrypted).trim();
      if (decrypted) return decrypted;
    } catch {
      // Fall through to env fallback
    }
  }
  return process.env.TMDB_API_KEY?.trim() || null;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const tmdbCache = new Map<string, CacheEntry<unknown>>();

async function tmdbFetch<T>(
  endpoint: string,
  params: Record<string, string | number | undefined> = {},
  ttlMs = 5 * 60 * 1000
): Promise<T> {
  const apiKey = getTmdbApiKey();
  if (!apiKey) {
    throw new Error("TMDB_NOT_CONFIGURED");
  }

  const isBearerToken = apiKey.startsWith("eyJ") || apiKey.length > 64;
  const url = new URL(`${TMDB_BASE_URL}${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") {
      url.searchParams.set(k, String(v));
    }
  }
  if (!isBearerToken) {
    url.searchParams.set("api_key", apiKey);
  }

  const cacheKey = `${endpoint}?${url.searchParams.toString()}`;
  const now = Date.now();
  const cached = tmdbCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.value as T;
  }

  const headers: HeadersInit = {
    Accept: "application/json",
  };
  if (isBearerToken) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const res = await fetch(url.toString(), { headers, cache: "no-store" });
  if (!res.ok) {
    throw new Error(`TMDB request failed (${res.status})`);
  }

  const data = (await res.json()) as T;
  tmdbCache.set(cacheKey, { value: data, expiresAt: now + ttlMs });
  return data;
}

interface TmdbListItem {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  overview?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
}

function parseYear(dateStr?: string | null): number | null {
  if (!dateStr || dateStr.length < 4) return null;
  const y = Number(dateStr.slice(0, 4));
  return Number.isFinite(y) ? y : null;
}

function mapSummary(
  item: TmdbListItem,
  fallbackType: DiscoverMediaType
): MediaSummary {
  const mediaType: DiscoverMediaType =
    item.media_type === "tv" || item.media_type === "movie"
      ? item.media_type
      : fallbackType;
  const releaseDate =
    mediaType === "movie"
      ? item.release_date || null
      : item.first_air_date || null;

  return {
    id: item.id,
    mediaType,
    title: item.title || item.name || "Untitled",
    overview: item.overview || "",
    year: parseYear(releaseDate),
    releaseDate,
    posterUrl: tmdbImage(item.poster_path, "w342"),
    backdropUrl: tmdbImage(item.backdrop_path, "w780"),
    voteAverage:
      typeof item.vote_average === "number" && item.vote_average > 0
        ? Math.round(item.vote_average * 10) / 10
        : null,
    availability: { status: "none", availableSeasons: [] },
  };
}

export async function getTrending(
  mediaType: "all" | "movie" | "tv" = "all",
  timeWindow: "day" | "week" = "week"
): Promise<MediaSummary[]> {
  const data = await tmdbFetch<{ results: TmdbListItem[] }>(
    `/trending/${mediaType}/${timeWindow}`
  );
  return data.results
    .filter((item) => {
      if (mediaType === "all") {
        return item.media_type === "movie" || item.media_type === "tv";
      }
      return true;
    })
    .slice(0, 18)
    .map((item) =>
      mapSummary(item, mediaType === "tv" ? "tv" : "movie")
    );
}

export async function getPopular(
  mediaType: DiscoverMediaType
): Promise<MediaSummary[]> {
  const data = await tmdbFetch<{ results: TmdbListItem[] }>(
    `/${mediaType}/popular`
  );
  return data.results.slice(0, 18).map((item) => mapSummary(item, mediaType));
}

export async function searchTmdb(
  query: string,
  type: "all" | DiscoverMediaType = "all",
  page = 1
): Promise<MediaSummary[]> {
  const endpoint = type === "all" ? "/search/multi" : `/search/${type}`;
  const data = await tmdbFetch<{ results: TmdbListItem[] }>(
    endpoint,
    { query, page, include_adult: "false" },
    2 * 60 * 1000
  );

  return data.results
    .filter((item) => {
      if (type === "all") {
        return item.media_type === "movie" || item.media_type === "tv";
      }
      return true;
    })
    .map((item) => mapSummary(item, type === "tv" ? "tv" : "movie"));
}

interface TmdbDetailResponse {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  tagline?: string;
  status?: string;
  original_language?: string;
  release_date?: string;
  first_air_date?: string;
  runtime?: number;
  episode_run_time?: number[];
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  number_of_seasons?: number;
  genres?: Array<{ id: number; name: string }>;
  seasons?: Array<{
    season_number: number;
    name: string;
    episode_count: number;
    air_date?: string | null;
    poster_path?: string | null;
  }>;
  credits?: {
    cast?: Array<{
      id: number;
      name: string;
      character?: string;
      profile_path?: string | null;
    }>;
  };
  videos?: {
    results?: Array<{
      site: string;
      type: string;
      key: string;
      official?: boolean;
    }>;
  };
  external_ids?: {
    imdb_id?: string | null;
    tvdb_id?: number | null;
  };
}

export async function getMediaDetails(
  mediaType: DiscoverMediaType,
  tmdbId: number
): Promise<MediaDetail> {
  const data = await tmdbFetch<TmdbDetailResponse>(
    `/${mediaType}/${tmdbId}`,
    { append_to_response: "credits,videos,external_ids" },
    10 * 60 * 1000
  );

  const releaseDate =
    mediaType === "movie"
      ? data.release_date || null
      : data.first_air_date || null;

  const videos = data.videos?.results || [];
  const trailer =
    videos.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.official) ||
    videos.find((v) => v.site === "YouTube" && v.type === "Trailer") ||
    videos.find((v) => v.site === "YouTube");

  const seasons: SeasonSummary[] =
    mediaType === "tv" && data.seasons
      ? data.seasons
          .filter((s) => s.season_number > 0)
          .map((s) => ({
            seasonNumber: s.season_number,
            name: s.name,
            episodeCount: s.episode_count,
            airDate: s.air_date || null,
            posterUrl: tmdbImage(s.poster_path, "w342"),
            availableOnPlex: false,
          }))
      : [];

  const cast: CastMember[] = (data.credits?.cast || []).slice(0, 10).map((c) => ({
    id: c.id,
    name: c.name,
    character: c.character || "",
    profileUrl: tmdbImage(c.profile_path, "w185"),
  }));

  const runtimeMinutes =
    mediaType === "movie"
      ? data.runtime || null
      : data.episode_run_time?.[0] || null;

  const genres = (data.genres || []).map((g) => g.name);
  const originalLanguage = data.original_language || null;

  return {
    id: data.id,
    mediaType,
    title: data.title || data.name || "Untitled",
    overview: data.overview || "",
    tagline: data.tagline || null,
    statusText: data.status || null,
    year: parseYear(releaseDate),
    releaseDate,
    runtimeMinutes,
    originalLanguage,
    isAnime: isAnimeTitle({ mediaType, originalLanguage, genres }),
    posterUrl: tmdbImage(data.poster_path, "w500"),
    backdropUrl: tmdbImage(data.backdrop_path, "w1280"),
    voteAverage:
      typeof data.vote_average === "number" && data.vote_average > 0
        ? Math.round(data.vote_average * 10) / 10
        : null,
    genres,
    trailerUrl: trailer ? `https://www.youtube.com/watch?v=${trailer.key}` : null,
    imdbId: data.external_ids?.imdb_id || null,
    tvdbId: data.external_ids?.tvdb_id ? String(data.external_ids.tvdb_id) : null,
    numberOfSeasons:
      mediaType === "tv" ? data.number_of_seasons ?? seasons.length : null,
    seasons,
    cast,
    availability: { status: "none", availableSeasons: [] },
  };
}
