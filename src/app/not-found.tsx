import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <main className="mx-auto max-w-7xl space-y-6">
      <h1 className="text-4xl font-bold tracking-tight">Page not found</h1>
      <p>
        This page does not exist, or it moved.{" "}
        <Link href="/">Go to the home page</Link>.
      </p>
    </main>
  );
}
