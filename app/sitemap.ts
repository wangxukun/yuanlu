import { MetadataRoute } from "next";
import {
  getEpisodesForSitemap,
  getPodcastsForSitemap,
} from "@/lib/podcast-service";

const BASE_URL = (
  process.env.NEXT_PUBLIC_BASE_URL || "https://www.wxkzd.com"
).replace(/\/+$/, "");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let podcastEntries: MetadataRoute.Sitemap = [];
  let episodeEntries: MetadataRoute.Sitemap = [];

  // Skip database queries when DATABASE_URL is unavailable (e.g., CI build environments)
  if (process.env.DATABASE_URL) {
    try {
      const [podcasts, episodes] = await Promise.all([
        getPodcastsForSitemap(),
        getEpisodesForSitemap(),
      ]);

      podcastEntries = podcasts.map((podcast) => ({
        url: `${BASE_URL}/podcast/${podcast.podcastid}`,
        lastModified: new Date(podcast.createAt || Date.now()),
        changeFrequency: "weekly",
        priority: 0.8,
      }));

      episodeEntries = episodes.map((episode) => ({
        url: `${BASE_URL}/episode/${episode.episodeid}`,
        lastModified: new Date(
          episode.updateAt ||
            episode.publishAt ||
            episode.createAt ||
            Date.now(),
        ),
        changeFrequency: "monthly",
        priority: 0.7,
      }));
    } catch (e) {
      console.error("Failed to generate sitemap entries during build:", e);
    }
  }

  // Static public routes
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: BASE_URL,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${BASE_URL}/discover`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${BASE_URL}/download`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    },
  ];

  return [...staticRoutes, ...podcastEntries, ...episodeEntries];
}
