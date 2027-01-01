import type { Metadata } from "next";
import Link from "next/link";

import { getPosts } from "@/lib/posts";
import { PostDates } from "./post-dates";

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
        <ul className="mt-6 max-w-[38rem] space-y-8">
          {posts.map((post) => (
            <li key={post.slug}>
              <Link href={`/blog/${post.slug}/`}>{post.title}</Link>
              {post.description && <p className="mt-1">{post.description}</p>}
              <p className="mt-1 text-base text-muted">
                <PostDates date={post.date} updated={post.updated} />
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
