export type DiscoverSearchFilter = "all" | "movie" | "tv";

export const LAST_BROWSE_STORAGE_KEY = "arrquest:last-browse-url";
export const RESET_DISCOVER_EVENT = "arrquest:reset-discover";

export function buildDiscoverUrl(
  query: string,
  filter: DiscoverSearchFilter,
  pages = 1
): string {
  const qs = new URLSearchParams();
  const trimmed = query.trim();

  if (trimmed.length >= 2) {
    qs.set("q", trimmed);
  }
  if (filter !== "all") {
    qs.set("type", filter);
  }
  if (trimmed.length >= 2 && Number.isInteger(pages) && pages > 1) {
    qs.set("pages", String(Math.min(pages, 5)));
  }

  const serialized = qs.toString();
  return serialized ? `/?${serialized}` : "/";
}

export function isSafeInternalPath(path: string | null | undefined): path is string {
  return typeof path === "string" && path.startsWith("/") && !path.startsWith("//");
}

export function getBackDestinationLabel(href: string): string {
  const [pathname, search = ""] = href.split("?");

  if (pathname === "/") {
    const params = new URLSearchParams(search);
    if ((params.get("q")?.trim().length ?? 0) >= 2) {
      return "Back to Search Results";
    }
    return "Back to Discover";
  }

  if (pathname.startsWith("/browse")) {
    return "Back to Browse";
  }

  if (pathname.startsWith("/requests")) {
    return "Back to My Requests";
  }

  return "Back to Discover";
}

export function saveLastBrowseUrl(url: string): void {
  if (typeof window === "undefined" || !isSafeInternalPath(url)) {
    return;
  }
  try {
    window.sessionStorage.setItem(LAST_BROWSE_STORAGE_KEY, url);
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function readLastBrowseUrl(): string {
  if (typeof window === "undefined") {
    return "/";
  }
  try {
    const stored = window.sessionStorage.getItem(LAST_BROWSE_STORAGE_KEY);
    return isSafeInternalPath(stored) ? stored : "/";
  } catch {
    return "/";
  }
}
