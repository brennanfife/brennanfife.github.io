import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { marked, Renderer, type Token, type Tokens } from "marked";
import sharp from "sharp";
import { parse } from "yaml";
import { z } from "zod";

export type Post = {
  slug: string;
  /** ISO date from the file name, like "2026-12-29". */
  date: string;
  /** ISO date of the last change. */
  updated: string;
  title: string;
  /** Start of the first paragraph with text, as plain text. Empty if the post has none. */
  description: string;
  html: string;
};

const postsDir = path.join(process.cwd(), "content/blog");
const fileNamePattern = /^(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;

// Unknown fields fail, so private details of a note stay out of this public repo.
const fieldsSchema = z.strictObject({
  updated: z.iso.date(),
  // A draft that ends up in this folder stops the build.
  status: z.literal("published"),
});

function readFields(yaml: string) {
  const result = fieldsSchema.safeParse(parse(yaml));
  if (!result.success) throw new Error(z.prettifyError(result.error));
  return result.data;
}

function plainText(token: Token): string {
  if (token.type === "image") return "";
  if ("tokens" in token && token.tokens) {
    return token.tokens.map(plainText).join("");
  }
  if (token.type === "br") return " ";
  return "text" in token && token.type !== "html" ? token.text : "";
}

function describe(tokens: Token[]): string {
  const text =
    tokens
      .filter((token) => token.type === "paragraph")
      .map((token) => plainText(token).replace(/\s+/g, " ").trim())
      .find((paragraph) => paragraph !== "") ?? "";
  return text.length > 160 ? `${text.slice(0, 157).trimEnd()}...` : text;
}

// Text that only means something in Obsidian, and may be private.
const obsidianSyntax =
  /%%|\[\[|\[\^[^\]]+\]|(?<![\w=])==[^\s=][^\n]*?==(?![\w=])|\]\([^)\n]*\.md\)|\s\^[\w-]+$/m;

type ImageSizes = Map<string, { width: number; height: number }>;

/** Gives each image its size, so the text does not move when the image loads. */
class PostRenderer extends Renderer {
  sizes: ImageSizes;

  constructor(sizes: ImageSizes) {
    super();
    this.sizes = sizes;
  }

  override image(token: Tokens.Image): string {
    const html = super.image(token);
    const size = this.sizes.get(token.href);
    if (!size) return html;
    return html.replace(
      /^<img /,
      `<img width="${size.width}" height="${size.height}" `
    );
  }
}

/**
 * Stops on anything that a reader should not see or that would not work on the site.
 * Returns the sizes of the images.
 */
async function checkBody(
  fileName: string,
  tokens: Token[]
): Promise<ImageSizes> {
  let prose = "";
  const images: string[] = [];

  marked.walkTokens(tokens, (token) => {
    if (token.type === "html") {
      throw new Error(`${fileName} has HTML in it: ${token.raw.trim()}`);
    }
    if (token.type === "link" && !/^(https?:|mailto:|\/|#)/.test(token.href)) {
      throw new Error(`${fileName} has a link that won't work: ${token.raw}`);
    }
    if (token.type === "image") images.push(token.href);
    if (token.type === "text" && !token.tokens) prose += token.text;
    else if (!["strong", "em", "del", "link"].includes(token.type)) {
      prose += "\n";
    }
  });

  const leftover = obsidianSyntax.exec(prose);
  if (leftover) {
    const start = Math.max(0, leftover.index - 20);
    const nearby = prose.slice(start, leftover.index + 40).trim();
    throw new Error(`${fileName} has Obsidian syntax in it: ${nearby}`);
  }

  const sizes: ImageSizes = new Map();
  for (const image of images) {
    // The site's security policy blocks images from other websites.
    if (!image.startsWith("/images/")) {
      throw new Error(
        `${fileName} has an image from outside /images: ${image}`
      );
    }
    const file = path.join(process.cwd(), "public", image);
    await access(file).catch(() => {
      throw new Error(`${fileName} has an image that is missing: ${image}`);
    });
    const { width, height } = await sharp(file).metadata();
    sizes.set(image, { width, height });
  }
  return sizes;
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
  if (!/^# +\S/.test(firstLine)) {
    throw new Error(`${fileName} needs a "# Title" line after its fields`);
  }
  if (!z.iso.date().safeParse(date).success) {
    throw new Error(`${fileName} starts with a date that does not exist`);
  }
  if (fields.updated < date) {
    throw new Error(`${fileName} was updated before its publish date`);
  }

  const tokens = marked.lexer(body.join("\n"));
  const sizes = await checkBody(fileName, tokens);
  return {
    slug,
    date,
    updated: fields.updated,
    title: firstLine.slice(2).trim(),
    description: describe(tokens),
    html: marked.parser(tokens, { renderer: new PostRenderer(sizes) }),
  };
}

/** All posts, newest first. */
export async function getPosts(): Promise<Post[]> {
  const fileNames = await readdir(postsDir);
  const posts = await Promise.all(
    fileNames
      .filter((name) => name.endsWith(".md") && name !== "README.md")
      .map((fileName) => {
        const [, date, slug] = fileNamePattern.exec(fileName) ?? [];
        if (!date || !slug) {
          throw new Error(
            `${fileName} is not named like 2026-12-29-a-title.md`
          );
        }
        return readPost(fileName, date, slug);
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
