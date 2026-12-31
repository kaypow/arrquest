import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["better-sqlite3", "nodemailer", "web-push"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "plex.tv" },
      { protocol: "https", hostname: "*.plex.tv" },
      { protocol: "https", hostname: "image.tmdb.org" },
    ],
  },
};

export default nextConfig;
