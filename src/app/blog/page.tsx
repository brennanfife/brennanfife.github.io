import type { Metadata } from "next";
import Link from "next/link";

import { formatDate, getPosts } from "@/lib/posts";

const description = "Brennan Fife’s blog.";

export const metadata: Metadata = {
  title: "Blog",
  description,
  alternates: { canonical: "/blog/" },
  openGraph: {
    title: "Blog",
    description,
    url: "/blog/",
    siteName: "Brennan Fife",
    type: "website",
    images: "/opengraph-image.jpg",
  },
};

export default async function Blog() {
  const posts = await getPosts();

  return (
    <main className="mx-auto max-w-7xl">
      <Link href="/">Brennan Fife</Link>
      <h1 className="mt-10 text-4xl font-bold tracking-tight">Blog</h1>
      {posts.length === 0 ? (
        <p className="mt-6">No posts yet.</p>
      ) : (
        <ul className="mt-6 max-w-[38rem] space-y-4">
          {posts.map((post) => (
            <li
              key={post.slug}
              className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between sm:gap-8"
            >
              <Link href={`/blog/${post.slug}/`}>{post.title}</Link>
              <p className="shrink-0 text-base text-muted">
                Posted <time dateTime={post.date}>{formatDate(post.date)}</time>
                <br />
                Updated{" "}
                <time dateTime={post.updated}>{formatDate(post.updated)}</time>
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
