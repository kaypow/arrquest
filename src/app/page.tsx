import { AppHeader } from "@/components/AppHeader";
import { DiscoverView } from "@/components/DiscoverView";
import { SignInView } from "@/components/SignInView";
import { getCurrentUser } from "@/lib/auth/session";
import { enrichMediaSummaries } from "@/lib/availability";
import { isDevAuthEnabled } from "@/lib/config";
import {
  getPopular,
  getTmdbApiKey,
  getTrending,
  type MediaSummary,
} from "@/lib/tmdb/client";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();

  if (!user) {
    return <SignInView devAuthEnabled={isDevAuthEnabled()} />;
  }

  const hasTmdb = Boolean(getTmdbApiKey());
  let trending: MediaSummary[] = [];
  let popularMovies: MediaSummary[] = [];
  let popularTv: MediaSummary[] = [];
  let initialError: string | null = null;

  if (hasTmdb) {
    try {
      const [rawTrending, rawMovies, rawTv] = await Promise.all([
        getTrending("all", "week"),
        getPopular("movie"),
        getPopular("tv"),
      ]);
      trending = enrichMediaSummaries(rawTrending);
      popularMovies = enrichMediaSummaries(rawMovies);
      popularTv = enrichMediaSummaries(rawTv);
    } catch (error) {
      console.error("Failed to fetch initial discovery feeds:", error);
      initialError =
        "Unable to reach TMDB right now. Check your TMDB API key in Admin Settings.";
    }
  }

  return (
    <>
      <AppHeader user={user} />
      <main className="page-shell">
        <DiscoverView
          isAdmin={user.role === "admin"}
          isAutoApproved={user.effective_approval_mode === "auto"}
          initialConfigured={hasTmdb}
          initialTrending={trending}
          initialPopularMovies={popularMovies}
          initialPopularTv={popularTv}
          initialError={initialError}
        />
      </main>
    </>
  );
}
