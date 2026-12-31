import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Arrquest — Plex Media Requests",
    short_name: "Arrquest",
    description:
      "Browse and request movies and TV shows for your Plex Media Server.",
    start_url: "/",
    display: "standalone",
    background_color: "#0c0e14",
    theme_color: "#e5a00d",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
