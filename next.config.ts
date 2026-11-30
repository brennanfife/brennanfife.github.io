import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: {
    // Static export has no Image Optimization API, so images are served as-is from /public.
    unoptimized: true,
  },
  experimental: {
    // Puts the Tailwind CSS in a <style> tag, so the first paint does not wait on a CSS request.
    inlineCss: true,
  },
};

export default nextConfig;
