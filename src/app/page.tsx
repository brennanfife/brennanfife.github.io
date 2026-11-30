import { preload } from "react-dom";

type ProfileLink = {
  label: string;
  href: string;
};

const siteUrl = "https://www.brennan.dev";
const email = "brennan@brennan.dev";

const profiles: ProfileLink[] = [
  { label: "GitHub", href: "https://github.com/brennanfife" },
  { label: "LinkedIn", href: "https://www.linkedin.com/in/brennan-fife/" },
  { label: "X", href: "https://x.com/brennandoteth" },
];

const photo = {
  avif: "/images/boulder-1200.avif 1200w, /images/boulder-2400.avif 2400w",
  webp: "/images/boulder-1200.webp 1200w, /images/boulder-2400.webp 2400w",
  // 32px-wide copy of the photo, shown blurred until the real photo paints.
  placeholder:
    "data:image/webp;base64,UklGRrQAAABXRUJQVlA4IKgAAADwBACdASogABgAPu1gq02ppSQiMBgMATAdiWcAAOPhjpUsTyzVOO0st5QRPMvW0+AA/vSYJhxkS7oVhMwPFv6Ayrg2h6o1w2iCUyFqg7e9wAYOgS8RjNPN7CyVHWHmDvPosEqPL3uz0n9FnMAjeFLHhGK1jgS0xWoyY1PCRilBOmlcgNNOO9qzMXjrDx4XLGxOrgJbcAvUZ1HuO9qDQdkWAJyZH3KQAAA=",
  // Keeps the band of city lights in frame on wide and narrow screens.
  position: "50% 62%",
};

const personJsonLd = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: "Brennan Fife",
  url: siteUrl,
  jobTitle: "Full-stack engineer",
  sameAs: profiles.map((profile) => profile.href),
};

// The email address is shown in full: people can read and copy it.
const links: ProfileLink[] = [
  { label: email, href: `mailto:${email}` },
  ...profiles,
];

export default function Home() {
  // The <img> sits inside <picture>, so React does not preload it on its own.
  // Browsers without AVIF skip this hint and fetch the WebP source instead.
  preload("/images/boulder-2400.avif", {
    as: "image",
    type: "image/avif",
    imageSrcSet: photo.avif,
    imageSizes: "100vw",
    fetchPriority: "high",
  });

  return (
    <div className="relative isolate flex min-h-svh flex-col overflow-hidden">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD from a constant, with "<" escaped
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(personJsonLd).replace(/</g, "\\u003c"),
        }}
      />

      {/* "Lights on": the photo starts dark and the city comes up, like eyes adjusting at night. */}
      <div className="lights-on absolute inset-0 -z-10">
        <div
          aria-hidden="true"
          className="absolute inset-0 scale-110 bg-cover blur-2xl"
          style={{
            backgroundImage: `url(${photo.placeholder})`,
            backgroundPosition: photo.position,
          }}
        />
        <picture>
          <source type="image/avif" srcSet={photo.avif} sizes="100vw" />
          <img
            src="/images/boulder-2400.webp"
            srcSet={photo.webp}
            sizes="100vw"
            alt="Boulder's city lights at night from Flagstaff Mountain, with Brennan in a headlamp resting on the snowy rocks"
            fetchPriority="high"
            className="absolute inset-0 h-full w-full object-cover"
            style={{ objectPosition: photo.position }}
          />
        </picture>
      </div>
      {/* Phones put the text over the lights, so the scrim darkens early. Wide screens keep the runner on the left visible. */}
      <div className="absolute inset-0 -z-10 bg-linear-to-b from-ink/40 via-ink/75 to-ink/95 lg:from-ink/30 lg:via-ink/10 lg:to-ink/55" />
      <div className="absolute inset-0 -z-10 hidden bg-linear-to-l from-ink/90 via-ink/45 to-transparent lg:block" />

      {/* Wide screens: a map-style label pinned to the runner's headlamp. The frame matches the
          photo's object-cover box, so percentages land on the same spot at every size. */}
      <div
        aria-hidden="true"
        className="pin-layer pointer-events-none absolute inset-0 [container-type:size]"
      >
        <div className="photo-frame">
          <div className="pin absolute text-xs leading-snug">
            <span className="absolute -top-3.5 -left-3.5 size-7 rounded-full border border-glow/80" />
            {/* The stem runs from the ring to the top of the label: 4rem of gap plus three text lines (3lh). */}
            <span className="absolute bottom-3.5 left-0 h-[calc(4rem+3lh)] w-px bg-glow/70" />
            <span className="absolute right-2 bottom-[calc(0.875rem+4rem)] text-right whitespace-nowrap text-white/85">
              Me, 9&nbsp;pm
              <br />
              <span className="text-muted">
                Flagstaff Mountain
                <br />
                Late-night run
              </span>
            </span>
          </div>
        </div>
      </div>

      <main className="flex w-full flex-1 flex-col justify-end px-6 pt-24 pb-12 md:px-[6vw] md:pb-16 lg:items-end">
        <div className="lg:max-w-[40rem]">
          <h1 className="font-display text-[clamp(3.25rem,10vw,9rem)] leading-[0.9] font-[number:var(--display-weight)] tracking-[var(--display-tracking)] text-white lg:text-[clamp(4.5rem,7.5vw,8rem)]">
            Brennan Fife
          </h1>
          <p className="mt-6 max-w-xl text-pretty text-lg leading-relaxed text-neutral-200 md:text-xl">
            Full-stack TypeScript engineer. I build software that moves money
            and keeps secrets.
          </p>
          <nav
            aria-label="Contact and profiles"
            className="mt-6 flex flex-wrap items-center gap-x-4 md:gap-x-6"
          >
            {links.map((link, i) => [
              // Phones: the email gets its own line, the profiles share the next one.
              i === 1 && (
                <span
                  key="break"
                  aria-hidden="true"
                  className="basis-full md:hidden"
                />
              ),
              <a
                key={link.label}
                href={link.href}
                {...(link.href.startsWith("http")
                  ? { target: "_blank", rel: "me noreferrer" }
                  : {})}
                className="inline-flex h-11 items-center rounded-sm text-[0.9375rem] text-white underline md:text-base decoration-white/30 underline-offset-[6px] transition-colors hover:text-glow hover:decoration-glow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-glow"
              >
                {link.label}
              </a>,
            ])}
          </nav>
        </div>
      </main>

      <footer className="photo-caption w-full px-6 pb-8 text-xs text-muted md:px-[6vw]">
        Photo: Flagstaff Mountain at 9&nbsp;pm, on a late-night run.
      </footer>
    </div>
  );
}
