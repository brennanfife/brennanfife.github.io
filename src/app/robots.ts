import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site";

// Static export only builds route handlers that opt in to static output.
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
