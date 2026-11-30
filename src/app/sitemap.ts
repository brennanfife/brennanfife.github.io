import type { MetadataRoute } from "next";

// Static export only builds route handlers that opt in to static output.
export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: "https://www.brennan.dev/" }];
}
