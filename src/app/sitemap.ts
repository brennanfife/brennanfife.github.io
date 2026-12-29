import type { MetadataRoute } from "next";

import { getPosts } from "@/lib/posts";
import { siteUrl } from "@/lib/site";

// Static export only builds route handlers that opt in to static output.
export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await getPosts();
  return [
    { url: `${siteUrl}/` },
    { url: `${siteUrl}/blog/` },
    ...posts.map(({ slug, updated }) => ({
      url: `${siteUrl}/blog/${slug}/`,
      lastModified: updated,
    })),
  ];
}
