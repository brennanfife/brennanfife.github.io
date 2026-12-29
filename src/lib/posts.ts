import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { marked, type Token } from "marked";
import { parse } from "yaml";
import { z } from "zod";

export type Post = {
  slug: string;
  /** ISO date from the file name, like "2026-12-29". */
  date: string;
  /** ISO date of the last change. */
  updated: string;
  title: string;
  /** Start of the first paragraph, as plain text. Empty if the post has none. */
  description: string;
  html: string;
};

const postsDir = path.join(process.cwd(), "content/blog");
const fileNamePattern = /^(\d{4}-\d{2}-\d{2})-([a-z0-9-]+)\.md$/;

// The fields at the top of a post. Unknown fields fail, so private notes about a post stay out of this repo.
const fieldsSchema = z.strictObject({
  created: z.iso.date(),
  updated: z.iso.date(),
  // A draft that ends up in this folder stops the build.
  status: z.literal("published"),
  category: z.enum(["engineering", "career", "personal"]),
  tags: z.array(z.string()).nullish(),
});

function readFields(yaml: string) {
  const result = fieldsSchema.safeParse(parse(yaml));
  if (!result.success) throw new Error(z.prettifyError(result.error));
  return result.data;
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
  const [block, yaml] = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(source) ?? [];
  if (!block || !yaml) {
    throw new Error(`${fileName} must start with a block of fields`);
  }

  let fields: ReturnType<typeof readFields>;
  try {
    fields = readFields(yaml);
  } catch (error) {
    throw new Error(`${fileName} has a problem in its fields`, {
      cause: error,
    });
  }

  const [firstLine = "", ...body] = source
    .slice(block.length)
    .trimStart()
    .split(/\r?\n/);
  if (!firstLine.startsWith("# ")) {
    throw new Error(`${fileName} needs a "# Title" line after its fields`);
  }
  if (!z.iso.date().safeParse(date).success) {
    throw new Error(`${fileName} starts with a date that does not exist`);
  }
  if (fields.updated < date) {
    throw new Error(`${fileName} was updated before its publish date`);
  }

  const tokens = marked.lexer(body.join("\n"));
  return {
    slug,
    date,
    updated: fields.updated,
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
