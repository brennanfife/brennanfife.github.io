import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { marked, type Token } from "marked";

export type Post = {
  slug: string;
  /** ISO date from the file name, like "2026-12-29". */
  date: string;
  title: string;
  /** Start of the first paragraph, as plain text. Empty if the post has none. */
  description: string;
  html: string;
};

const postsDir = path.join(process.cwd(), "content/blog");
const fileNamePattern = /^(\d{4}-\d{2}-\d{2})-([a-z0-9-]+)\.md$/;

// Date.parse accepts days like February 31 and rolls them into the next month.
function isRealDate(date: string): boolean {
  const parsed = new Date(date);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  );
}

function plainText(token: Token): string {
  if ("tokens" in token && token.tokens) {
    return token.tokens.map(plainText).join("");
  }
  if (token.type === "br") return " ";
  return "text" in token && token.type !== "html" ? token.text : "";
}

function describe(tokens: Token[]): string {
  const paragraph = tokens.find((token) => token.type === "paragraph");
  if (!paragraph) return "";

  const text = plainText(paragraph).replace(/\s+/g, " ").trim();
  return text.length > 160 ? `${text.slice(0, 157).trimEnd()}...` : text;
}

async function readPost(
  fileName: string,
  date: string,
  slug: string
): Promise<Post> {
  const source = await readFile(path.join(postsDir, fileName), "utf8");
  const [firstLine = "", ...body] = source.trimStart().split(/\r?\n/);

  if (!firstLine.startsWith("# ")) {
    throw new Error(`${fileName} must start with a "# Title" line`);
  }
  if (!isRealDate(date)) {
    throw new Error(`${fileName} starts with a date that does not exist`);
  }

  const tokens = marked.lexer(body.join("\n"));
  return {
    slug,
    date,
    title: firstLine.slice(2).trim(),
    description: describe(tokens),
    html: marked.parser(tokens),
  };
}

/** All posts, newest first. */
export async function getPosts(): Promise<Post[]> {
  const fileNames = await readdir(postsDir);
  const posts = await Promise.all(
    fileNames.flatMap((fileName) => {
      const [, date, slug] = fileNamePattern.exec(fileName) ?? [];
      return date && slug ? [readPost(fileName, date, slug)] : [];
    })
  );

  const slugs = new Set(posts.map((post) => post.slug));
  if (slugs.size !== posts.length) {
    throw new Error("Two posts in content/blog share the same title slug");
  }
  return posts.sort((a, b) => b.date.localeCompare(a.date));
}

const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

export function formatDate(date: string): string {
  return dateFormat.format(new Date(date));
}
