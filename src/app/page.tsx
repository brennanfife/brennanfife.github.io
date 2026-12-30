import type { Metadata } from "next";
import Link from "next/link";

import { siteUrl } from "@/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const email = "brennan@brennan.dev";

const profiles = {
  github: "https://github.com/brennanfife",
  linkedin: "https://www.linkedin.com/in/brennan-fife/",
  x: "https://x.com/brennandoteth",
};

const personJsonLd = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: "Brennan Fife",
  url: siteUrl,
  jobTitle: "Software developer",
  sameAs: Object.values(profiles),
};

// Wide screens crop the photo to a 5:6 frame, so its full width is set by the frame's height.
const photoSizes = "(min-width: 64rem) 120vh, 100vw";

export default function Home() {
  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-12 lg:flex-row lg:justify-between lg:gap-16">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD from a constant, with "<" escaped
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(personJsonLd).replace(/</g, "\\u003c"),
        }}
      />

      <div className="flex max-w-[30rem] flex-col gap-5 lg:justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Brennan Fife</h1>
          <p className="mt-6">
            I’m a software developer in Denver, Colorado. I’ve built products in
            security and finance.
          </p>
        </div>
        <p>
          You can read my <Link href="/blog/">blog</Link>, email me at{" "}
          <a href={`mailto:${email}`}>{email}</a>, or find me on{" "}
          <a href={profiles.github} rel="me">
            GitHub
          </a>
          ,{" "}
          <a href={profiles.linkedin} rel="me">
            LinkedIn
          </a>{" "}
          and{" "}
          <a href={profiles.x} rel="me">
            X
          </a>
          .
        </p>
      </div>

      <figure className="shrink-0">
        <picture className="photo-frame">
          <source
            type="image/avif"
            srcSet="/images/boulder-1200.avif 1200w, /images/boulder-2400.avif 2400w"
            sizes={photoSizes}
          />
          <img
            src="/images/boulder-1200.webp"
            srcSet="/images/boulder-1200.webp 1200w, /images/boulder-2400.webp 2400w"
            sizes={photoSizes}
            width={2400}
            height={1800}
            alt="Boulder’s city lights at night from Flagstaff Mountain, with Brennan in a headlamp resting on the snowy rocks"
            fetchPriority="high"
          />
        </picture>
        <figcaption className="mt-3 text-base text-muted">
          Flagstaff Mountain in Boulder, Colorado, 9&nbsp;pm.
        </figcaption>
      </figure>
    </main>
  );
}
