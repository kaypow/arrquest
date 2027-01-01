import { describe, expect, it } from "vitest";
import {
  buildDiscoverUrl,
  getBackDestinationLabel,
  isSafeInternalPath,
  readLastBrowseUrl,
  saveLastBrowseUrl,
} from "./navigation-history";

describe("navigation-history helpers", () => {
  describe("buildDiscoverUrl", () => {
    it("returns root path for empty or 1-character queries with default filter", () => {
      expect(buildDiscoverUrl("", "all")).toBe("/");
      expect(buildDiscoverUrl("   ", "all")).toBe("/");
      expect(buildDiscoverUrl("a", "all")).toBe("/");
    });

    it("encodes valid query, media filter, and loaded pages", () => {
      expect(buildDiscoverUrl("  Dune  ", "all")).toBe("/?q=Dune");
      expect(buildDiscoverUrl("dune", "movie")).toBe("/?q=dune&type=movie");
      expect(buildDiscoverUrl("", "tv")).toBe("/?type=tv");
      expect(buildDiscoverUrl("a", "tv", 3)).toBe("/?type=tv");
      expect(buildDiscoverUrl("dune", "movie", 2)).toBe(
        "/?q=dune&type=movie&pages=2"
      );
    });

    it("clamps pages greater than 5 to 5", () => {
      expect(buildDiscoverUrl("star wars", "all", 9)).toBe(
        "/?q=star+wars&pages=5"
      );
    });
  });

  describe("isSafeInternalPath", () => {
    it("accepts single-slash internal paths", () => {
      expect(isSafeInternalPath("/")).toBe(true);
      expect(isSafeInternalPath("/?q=dune")).toBe(true);
      expect(isSafeInternalPath("/browse?type=anime")).toBe(true);
    });

    it("rejects external, protocol-relative, and empty values", () => {
      expect(isSafeInternalPath("https://evil.com")).toBe(false);
      expect(isSafeInternalPath("//evil.com")).toBe(false);
      expect(isSafeInternalPath("browse")).toBe(false);
      expect(isSafeInternalPath("")).toBe(false);
      expect(isSafeInternalPath(null)).toBe(false);
      expect(isSafeInternalPath(undefined)).toBe(false);
    });
  });

  describe("getBackDestinationLabel", () => {
    it("maps internal paths to descriptive back button labels", () => {
      expect(getBackDestinationLabel("/")).toBe("Back to Discover");
      expect(getBackDestinationLabel("/?q=dune")).toBe("Back to Search Results");
      expect(getBackDestinationLabel("/?q=a")).toBe("Back to Discover");
      expect(getBackDestinationLabel("/?type=movie")).toBe("Back to Discover");
      expect(getBackDestinationLabel("/browse")).toBe("Back to Browse");
      expect(getBackDestinationLabel("/browse?type=anime")).toBe("Back to Browse");
      expect(getBackDestinationLabel("/requests")).toBe("Back to My Requests");
    });
  });

  describe("storage helpers in node environment", () => {
    it("no-ops on save and falls back to root on read when window is undefined", () => {
      expect(() => saveLastBrowseUrl("/browse?type=anime")).not.toThrow();
      expect(readLastBrowseUrl()).toBe("/");
    });
  });
});
