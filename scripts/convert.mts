import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { marked, type Token } from "marked";
import sharp from "sharp";

const run = promisify(execFile);

/** A problem the author or agent can fix. The message says how. */
export class PostError extends Error {}

export type Folders = { blog: string; attachments: string };

export type ConvertOptions = {
  slug: string;
  folders: Folders;
  /** Descriptions given on the command line, by image file name. */
  alts: Map<string, string>;
  /** The live version of this post, if any. Its image descriptions are reused. */
  previous: string;
  /** Lowercase note names of the posts that are on the site, with their slugs. */
  published: Map<string, string>;
};

export type Converted = {
  markdown: string;
  /** Web images by file name. */
  images: Map<string, Buffer>;
  /** Things the author may want to know. */
  notices: string[];
};

export function slugify(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const imageExtension = /\.(avif|gif|heic|heif|jpe?g|png|tiff?|webp)$/i;

// Fenced code blocks, also in quotes and lists. Then code spans that stay inside one paragraph.
const code =
  /^(?:[ \t>]|[-*+][ \t]|\d+[.)][ \t])*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t>]*\1[`~]*[ \t]*$|(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\2(?!`)/gm;

const comment = /%%[\s\S]*?%%/g;
const wikilink = /\[\[([^\]\n]+)\]\]/g;
// Obsidian needs a word edge outside each "==", so "a==b" is not a highlight.
const highlight = /(?<![\w=])==(?=[^\s=])([^\n]*?[^\s=])==(?![\w=])/g;

function readLink(link: string): { note: string; label: string } {
  const [target = "", alias] = link.split(/\\?\|/);
  const note = target.split("#")[0]?.trim() ?? "";
  const label = alias?.trim() || note || target.replace(/^#+/, "").trim();
  return { note: path.basename(note).toLowerCase(), label };
}

/** The site shows titles as plain text, so links and styles in a title are dropped. */
export function plainTitle(heading: string): string {
  const text = (token: Token): string =>
    "tokens" in token && token.tokens
      ? token.tokens.map(text).join("")
      : "text" in token
        ? token.text
        : "";
  const markdown = heading
    .replace(comment, "")
    .replace(wikilink, (_, link: string) => readLink(link).label)
    .replace(highlight, "$1");
  return marked.Lexer.lexInline(markdown).map(text).join("").trim();
}

/** Drops the size that Obsidian allows at the end of a label, like "A cat|300". */
function withoutSize(label: string): string {
  const parts = label.split(/\\?\|/).map((part) => part.trim());
  if (/^\d+(x\d+)?$/.test(parts.at(-1) ?? "")) parts.pop();
  return parts.join(" ").trim();
}

function decode(address: string): string {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
}

async function exists(file: string): Promise<boolean> {
  return access(file).then(
    () => true,
    () => false
  );
}

/** Finds an image in the blog or attachments folder. Never looks anywhere else. */
async function findImage(ref: string, folders: Folders): Promise<string> {
  const allowed = [folders.blog, folders.attachments];
  const search = async (roots: string[], name: string) => {
    const files = roots
      .map((root) => path.resolve(root, name))
      .filter((file) =>
        allowed.some((folder) => file.startsWith(folder + path.sep))
      );
    const found = await Promise.all(files.map(exists));
    return files.filter((_, index) => found[index]);
  };

  const exact = await search([path.dirname(folders.blog), ...allowed], ref);
  const matches =
    exact.length > 0 ? exact : await search(allowed, path.basename(ref));
  const [file] = matches;
  if (!file) {
    throw new PostError(
      `Could not find the image "${ref}" in the Blog or Attachments folder.`
    );
  }
  if (matches.length > 1) {
    throw new PostError(
      `There is more than one image called "${ref}". Rename one of them.`
    );
  }
  return file;
}

/** Makes a web image with no metadata. The hash in the name changes with the image. */
async function convertImage(
  file: string
): Promise<{ name: string; data: Buffer }> {
  let source = await readFile(file);
  if (/\.hei[cf]$/i.test(file)) {
    // sharp has no HEIC decoder, and macOS does.
    const folder = await mkdtemp(path.join(tmpdir(), "post-image-"));
    try {
      const jpeg = path.join(folder, "image.jpg");
      await run("/usr/bin/sips", [
        ...["-s", "format", "jpeg", "-s", "formatOptions", "best"],
        ...[file, "--out", jpeg],
      ]);
      source = await readFile(jpeg);
    } finally {
      await rm(folder, { recursive: true });
    }
  }

  const data = await sharp(source, { animated: /\.(gif|webp)$/i.test(file) })
    .autoOrient()
    // WebP can't be taller than 16383 pixels.
    .resize({
      width: 2000,
      height: 16_000,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toBuffer()
    .catch((error: unknown) => {
      throw new PostError(`Could not convert the image "${file}": ${error}`);
    });
  const { exif, xmp, iptc } = await sharp(data).metadata();
  if (exif || xmp || iptc) {
    throw new PostError(`Could not remove the metadata from "${file}".`);
  }

  const hash = createHash("sha256").update(data).digest("hex").slice(0, 8);
  const base = slugify(path.parse(file).name) || "image";
  return { name: `${base}-${hash}.webp`, data };
}

async function replaceAsync(
  text: string,
  pattern: RegExp,
  replace: (match: RegExpMatchArray) => Promise<string>
): Promise<string> {
  let result = "";
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    result += text.slice(end, match.index) + (await replace(match));
    end = match.index + match[0].length;
  }
  return result + text.slice(end);
}

/** Turns the text of an Obsidian note into standard Markdown. */
export async function convertNote(
  text: string,
  options: ConvertOptions
): Promise<Converted> {
  const { slug, folders, alts, previous, published } = options;
  const images = new Map<string, Buffer>();
  const notices: string[] = [];
  const undescribed: string[] = [];

  // Finished pieces, such as code, are swapped for a marker so later steps leave them alone.
  const kept: string[] = [];
  const keep = (piece: string) => `\uE000${kept.push(piece) - 1}\uE001`;

  const addImage = async (ref: string, label: string) => {
    if (/^[a-z]+:/i.test(ref)) {
      throw new PostError(
        `The image ${ref} is on another website, which the site blocks. Save it in Obsidian instead.`
      );
    }
    if (!imageExtension.test(ref)) {
      throw new PostError(
        `Can't publish the embed "${ref}". Only images can be embedded.`
      );
    }
    const file = await findImage(ref, folders);
    const { name, data } = await convertImage(file);
    const url = `/images/blog/${slug}/${name}`;
    const before = previous.split(`](${url})`)[0] ?? "";
    const reused =
      before === previous ? "" : before.slice(before.lastIndexOf("![") + 2);
    const alt = (alts.get(path.basename(ref)) ?? withoutSize(label)) || reused;
    if (!alt.trim()) {
      const copy = path.join(tmpdir(), name);
      await writeFile(copy, data);
      undescribed.push(`  ${path.basename(ref)} (look at ${copy})`);
    }
    images.set(name, data);
    return keep(`![${alt.replace(/[[\]\n]/g, " ").trim()}](${url})`);
  };

  let markdown = text
    .replace(/\r\n/g, "\n")
    .replace(code, (match) => keep(match))
    .replace(comment, "")
    // Block IDs, which other notes link to, like ^abc123 at the end of a paragraph.
    .replace(/(?:^|[ \t]+)\^[a-zA-Z0-9-]+[ \t]*$/gm, "")
    // "> [!note] Title" becomes a quote that starts with a bold title.
    .replace(
      /^((?:[ \t]*>)+)[ \t]*\[![^\]\n]+\][+-]?[ \t]*(.*)$/gm,
      (_, quote: string, title: string) =>
        title ? `${quote} **${title}**\n${quote}` : quote
    );

  markdown = await replaceAsync(markdown, /!\[\[([^\]\n]+)\]\]/g, (match) => {
    const [ref = "", ...label] = (match[1] ?? "").split(/\\?\|/);
    return addImage(ref.trim(), label.join("|"));
  });
  markdown = await replaceAsync(
    markdown,
    /!\[([^\]\n]*)\]\((?:<([^>\n]+)>|((?:[^()\s]|\([^()\s]*\))+))(?:\s+"[^"\n]*")?\)/g,
    (match) => addImage(decode(match[2] ?? match[3] ?? ""), match[1] ?? "")
  );
  if (undescribed.length > 0) {
    throw new PostError(
      `These images need a short description for people who can't see them:\n${undescribed.join("\n")}\nRun the same command again with --alt "file name=description" for each one.`
    );
  }

  markdown = markdown
    .replace(wikilink, (_, link: string) => {
      const { note, label } = readLink(link);
      const post = published.get(note);
      if (post) return keep(`[${label}](/blog/${post}/)`);
      notices.push(
        `"${label}" links to a note that is not on the site, so it is plain text in the post.`
      );
      return label;
    })
    // An address can have "==" in it.
    .replace(/\]\([^)\n]*\)|https?:\/\/[^\s<>)]+/g, (address) => keep(address))
    .replace(highlight, "$1")
    .replace(/\n{3,}/g, "\n\n");

  // Kept pieces can hold other kept pieces, so restore the newest first.
  for (let index = kept.length - 1; index >= 0; index--) {
    markdown = markdown.replace(
      `\uE000${index}\uE001`,
      () => kept[index] ?? ""
    );
  }
  return { markdown: markdown.trim(), images, notices };
}
