import type { Metadata, Viewport } from "next";
import { Overpass } from "next/font/google";
import type { ReactNode } from "react";

import { siteUrl } from "@/lib/site";
import "@/styles/globals.css";

// Overpass is an open-source take on Highway Gothic, the lettering on US road signs.
const overpass = Overpass({
  subsets: ["latin"],
  variable: "--font-overpass",
  display: "swap",
});

const description =
  "Brennan Fife is a software developer in Denver, Colorado, who has built products in security and finance.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Brennan Fife | Software developer in Denver, Colorado",
    template: "%s | Brennan Fife",
  },
  description,
  openGraph: {
    title: "Brennan Fife",
    description,
    url: "/",
    siteName: "Brennan Fife",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    creator: "@brennandoteth",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf8f3" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" className={overpass.variable}>
      <body className="px-6 py-10 sm:p-12">{children}</body>
    </html>
  );
}
