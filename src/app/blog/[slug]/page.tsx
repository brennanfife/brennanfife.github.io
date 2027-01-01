import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getPosts } from "@/lib/posts";
import { email, siteUrl } from "@/lib/site";
import { PostDates } from "../post-dates";

// Only the posts that exist at build time have a page.
export const dynamicParams = false;

export async function generateStaticParams() {
  const posts = await getPosts();
  // The static export fails on an empty list, so an empty blog builds one page that is a 404.
  return posts.length > 0
    ? posts.map(({ slug }) => ({ slug }))
    : [{ slug: "no-posts-yet" }];
}

async function findPost(params: PageProps<"/blog/[slug]">["params"]) {
  const { slug } = await params;
  const post = (await getPosts()).find((item) => item.slug === slug);
  return post ?? notFound();
}

export async function generateMetadata({
  params,
}: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const { slug, title, date, updated, ...post } = await findPost(params);
  const url = `/blog/${slug}/`;
  const description = post.description || title;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      title,
      description,
      url,
      siteName: "Brennan Fife",
      publishedTime: date,
      modifiedTime: updated,
      images: "/opengraph-image.jpg",
    },
  };
}

export default async function PostPage({ params }: PageProps<"/blog/[slug]">) {
  const { slug, title, description, date, updated, html } =
    await findPost(params);

  const url = `${siteUrl}/blog/${slug}/`;
  const postJsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description: description || title,
    url,
    mainEntityOfPage: url,
    datePublished: date,
    dateModified: updated,
    author: { "@type": "Person", name: "Brennan Fife", url: siteUrl },
  };

  return (
    <main className="mx-auto max-w-7xl">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD from a post in this repo, with "<" escaped
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(postJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <Link href="/blog/">Blog</Link>
      <article className="mt-10 max-w-[38rem]">
        <h1 className="text-4xl leading-tight font-bold tracking-tight text-balance">
          {title}
        </h1>
        <p className="mt-3 text-base text-muted">
          <PostDates date={date} updated={updated} />
        </p>
        <div
          className="post mt-8"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML from Markdown files in this repo
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </article>
      <footer className="mt-12 max-w-[38rem]">
        You can email me about this post at{" "}
        <a href={`mailto:${email}`}>{email}</a>, or go back to the{" "}
        <Link href="/blog/">blog</Link>.
      </footer>
    </main>
  );
}
