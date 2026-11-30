import type { Metadata, Viewport } from "next";
import { Overpass_Mono } from "next/font/google";
import type { ReactNode } from "react";

import "@/styles/globals.css";

// Overpass Mono is the monospace cut of Overpass, an open-source take on
// Highway Gothic, the lettering on US road signs. The site uses it for everything.
const overpassMono = Overpass_Mono({
  subsets: ["latin"],
  variable: "--font-overpass-mono",
  display: "swap",
});

const description =
  "Brennan Fife: full-stack TypeScript engineer in Denver, building software that moves money and keeps secrets.";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.brennan.dev"),
  title: {
    default: "Brennan Fife",
    template: "%s | Brennan Fife",
  },
  description,
  alternates: {
    canonical: "/",
  },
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
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0d10",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" className={overpassMono.variable}>
      <body className="bg-ink font-sans text-neutral-200">{children}</body>
    </html>
  );
}
