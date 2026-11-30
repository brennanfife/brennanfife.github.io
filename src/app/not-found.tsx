import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col justify-end px-6 pt-24 pb-16 md:px-[6vw] md:pb-20">
      <h1 className="font-display text-[clamp(3rem,8vw,7rem)] leading-[0.9] font-[number:var(--display-weight)] tracking-tight text-white">
        Page not found
      </h1>
      <p className="mt-6 max-w-xl text-lg leading-relaxed text-neutral-300 md:text-xl">
        This page does not exist, or it moved.
      </p>
      <Link
        href="/"
        className="mt-8 inline-flex h-11 w-fit items-center rounded-sm text-sm font-medium text-white underline decoration-white/30 underline-offset-4 transition hover:decoration-glow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-glow"
      >
        Go to the home page
      </Link>
    </main>
  );
}
