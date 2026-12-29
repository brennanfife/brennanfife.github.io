// Moves blog posts between Obsidian and this site. Run `npm run post` for help.
import { execFile, execFileSync, spawn } from "node:child_process";
import {
  cp,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs, promisify } from "node:util";
import { parse } from "yaml";

import { convertNote, PostError, plainTitle, slugify } from "./convert.mts";

const run = promisify(execFile);

const help = `Usage:
  npm run post -- start "Title" [--category name]
  npm run post -- preview "Note name" [--alt "photo.jpg=description"]
  npm run post -- publish "Note name" [--alt "photo.jpg=description"]
  npm run post -- remove "Note name"

publish also updates a post that is already on the site.
--trailer "Key: value" adds a line to the end of the commit message.`;

const siteUrl = "https://www.brennan.dev";
const statusUrl =
  "https://api.github.com/repos/brennanfife/brennanfife.github.io/commits";
const vault = path.join(
  homedir(),
  "Library/Mobile Documents/iCloud~md~obsidian/Documents/Notes"
);
const folders = {
  blog: path.join(vault, "Blog"),
  attachments: path.join(vault, "Attachments"),
};
const postsDir = "content/blog";
const imagesDir = "public/images/blog";
const previewDir = path.join(tmpdir(), "brennan-dev-preview");
const previewPort = 4410;

const today = () => new Date().toLocaleDateString("en-CA");

// ---------- notes ----------

type Note = {
  name: string;
  file: string;
  fields: Record<string, unknown>;
  body: string;
};

const fieldsBlock = /^---\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function readNote(name: string): Promise<Note> {
  const file = path.join(folders.blog, `${name}.md`);
  const source = await readFile(file, "utf8");
  const [block = "", yaml = ""] = fieldsBlock.exec(source) ?? [];
  let fields: unknown;
  try {
    fields = parse(yaml) ?? {};
  } catch (error) {
    throw new PostError(
      `The fields at the top of "${name}" are not valid. ${error}`
    );
  }
  if (typeof fields !== "object" || fields === null || Array.isArray(fields)) {
    throw new PostError(`The fields at the top of "${name}" are not valid.`);
  }
  return {
    name,
    file,
    // A slug like 2026 reads as a number.
    fields:
      "slug" in fields && fields.slug
        ? { ...fields, slug: String(fields.slug) }
        : { ...fields },
    body: source.slice(block.length),
  };
}

async function noteNames(): Promise<string[]> {
  return (await readdir(folders.blog))
    .filter((file) => file.endsWith(".md") && file !== "AGENTS.md")
    .map((file) => file.slice(0, -3).normalize("NFC"));
}

async function findNote(wanted: string): Promise<Note | undefined> {
  const key = wanted.replace(/\.md$/, "").trim().normalize("NFC").toLowerCase();
  const name = (await noteNames()).find((item) => item.toLowerCase() === key);
  return name === undefined ? undefined : readNote(name);
}

async function getNote(wanted: string): Promise<Note> {
  const note = await findNote(wanted);
  if (note) return note;
  const names = (await noteNames()).map((name) => `  ${name}`).join("\n");
  throw new PostError(
    `There is no note called "${wanted}" in Blog. The notes are:\n${names}`
  );
}

/** Changes single-line fields in a note and leaves every other line as it is. */
async function setFields(
  file: string,
  values: Record<string, string>
): Promise<void> {
  const source = await readFile(file, "utf8");
  const match = fieldsBlock.exec(source);
  const lines = match?.[1] ? match[1].split(/\r?\n/) : [];
  for (const [key, value] of Object.entries(values)) {
    const index = lines.findIndex((line) => line.startsWith(`${key}:`));
    if (index === -1) lines.push(`${key}: ${value}`);
    else lines[index] = `${key}: ${value}`;
  }
  const body = source.slice(match?.[0].length ?? 0);
  await writeFile(file, `---\n${lines.join("\n")}\n---\n${body}`);
}

// ---------- repo ----------

async function git(...args: string[]): Promise<string> {
  const { stdout } = await run("git", args);
  return stdout.trim();
}

let changing = false;
/** The commit to go back to if a push is interrupted. */
let beforePush: string | undefined;

/** Puts the post folders back as they were. They are always clean before a change starts. */
function rollBack(): void {
  if (!changing) return;
  if (beforePush) execFileSync("git", ["reset", "-q", "--soft", beforePush]);
  for (const folder of [postsDir, imagesDir]) {
    const options = { encoding: "utf8" } as const;
    execFileSync("git", ["reset", "-q", "--", folder]);
    if (execFileSync("git", ["ls-tree", "HEAD", folder], options)) {
      execFileSync("git", ["checkout", "-q", "--", folder]);
    }
    execFileSync("git", ["clean", "-fdq", "--", folder]);
  }
  changing = false;
}

async function checkRepo(): Promise<void> {
  const branch = await git("branch", "--show-current");
  if (branch !== "main") {
    throw new PostError(`The site repo is on "${branch}", not on main.`);
  }
  const changes = await git("status", "--porcelain");
  if (changes) {
    throw new PostError(
      `The site repo has other changes. Commit them or put them away first:\n${changes}`
    );
  }
  await git("fetch", "-q", "origin", "main");
  if (await git("rev-list", "origin/main..HEAD")) {
    throw new PostError(
      "The site repo has commits that are not pushed. Push them first, so they don't go out with the post."
    );
  }
  await git("merge", "-q", "--ff-only", "origin/main");
}

type PublishedPost = {
  file: string;
  slug: string;
  updated: string;
  source: string;
};

async function publishedPosts(): Promise<PublishedPost[]> {
  const files = (await readdir(postsDir)).filter((file) =>
    /^\d{4}-\d{2}-\d{2}-.+\.md$/.test(file)
  );
  return Promise.all(
    files.map(async (name) => {
      const file = path.join(postsDir, name);
      const source = await readFile(file, "utf8");
      const updated = /^updated: (\S+)$/m.exec(source)?.[1] ?? "";
      return { file, slug: name.slice(11, -3), updated, source };
    })
  );
}

async function build(): Promise<void> {
  try {
    await run(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
      maxBuffer: 2 ** 26,
    });
  } catch (error) {
    const output =
      error instanceof Error && "stdout" in error && "stderr" in error
        ? `${error.stdout}\n${error.stderr}`
        : String(error);
    const reason = /Error: (\S+\.md .*)/.exec(output)?.[1];
    if (reason) throw new PostError(`The post can't be published: ${reason}`);
    throw new PostError(
      `The site did not build:\n${output.trim().split("\n").slice(-30).join("\n")}`
    );
  }
}

/** Commits the post folders and pushes. Returns the commit, or undefined if nothing changed. */
async function push(
  subject: string,
  trailer: string | undefined
): Promise<string | undefined> {
  const folder = (await stat(imagesDir).catch(() => undefined))
    ? [postsDir, imagesDir]
    : [postsDir];
  await git("add", "-A", "--", ...folder);
  const staged = await git("diff", "--cached", "--name-only");
  if (!staged) {
    changing = false;
    return undefined;
  }

  beforePush = await git("rev-parse", "HEAD");
  const message = ["-m", subject.slice(0, 72)];
  await git("commit", "-q", ...message, ...(trailer ? ["-m", trailer] : []));
  const commit = await git("rev-parse", "HEAD");
  try {
    await git("push", "-q", "origin", `${commit}:refs/heads/main`);
  } catch (error) {
    // The push can reach GitHub even if the reply does not reach us.
    await git("fetch", "-q", "origin", "main").catch(() => undefined);
    if ((await git("rev-parse", "origin/main")) !== commit) {
      throw new PostError(
        `Could not push, so nothing was published. Try again.\n${String(error)}`
      );
    }
  }
  changing = false;
  beforePush = undefined;
  return commit;
}

// ---------- live site ----------

async function waitForDeploy(commit: string): Promise<void> {
  // GitHub allows 60 of these calls an hour without a login.
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await fetch(`${statusUrl}/${commit}/status`).catch(
      () => undefined
    );
    const body: unknown = response?.ok ? await response.json() : undefined;
    const state =
      typeof body === "object" && body !== null && "state" in body
        ? body.state
        : "unknown";
    if (state === "success") return;
    if (state === "failure" || state === "error") {
      throw new PostError(
        `Commit ${commit.slice(0, 7)} is pushed, but Vercel could not build it. The live site did not change. The note keeps its old status.`
      );
    }
    await sleep(10_000);
  }
  throw new PostError(
    `Commit ${commit.slice(0, 7)} is pushed, but Vercel did not finish in 5 minutes. Check the Vercel dashboard, then run this command again.`
  );
}

async function fetchPage(
  url: string
): Promise<{ status: number; text: string }> {
  try {
    const response = await fetch(url, { cache: "no-store" });
    return { status: response.status, text: await response.text() };
  } catch {
    return { status: 0, text: "" };
  }
}

/** Waits for three good results in a row, because old pages can show up during a rollout. */
async function waitFor(what: string, check: () => Promise<boolean>) {
  let passed = 0;
  for (let attempt = 0; attempt < 30; attempt++) {
    passed = (await check()) ? passed + 1 : 0;
    if (passed === 3) return;
    await sleep(2000);
  }
  throw new PostError(
    `Vercel finished, but ${what}. Look at the page, then run this command again.`
  );
}

const articleIn = (html: string) =>
  /<article[\s\S]*<\/article>/.exec(html)?.[0];

// ---------- commands ----------

async function start(title: string, category: string | undefined) {
  // Obsidian does not allow these characters in a name.
  const name = title
    .replace(/[\\/:*?"<>|#^[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  if (!slugify(name))
    throw new PostError("The title needs letters or numbers.");
  if (await findNote(name)) {
    throw new PostError(`There is already a note called "${name}".`);
  }

  const file = path.join(folders.blog, `${name}.md`);
  const template = await readFile(
    path.join(folders.blog, "Templates/Blog post.md"),
    "utf8"
  );
  const heading = name === title.trim() ? "" : `# ${title.trim()}\n\n`;
  await writeFile(
    file,
    template.replace(/"?\{\{date[^}]*\}\}"?/g, today()) + heading,
    { flag: "wx" }
  );
  if (category) await setFields(file, { category: JSON.stringify(category) });

  const target = encodeURIComponent(`Blog/${name}`);
  await run("/usr/bin/open", [
    `obsidian://open?vault=Notes&file=${target}`,
  ]).catch(() =>
    console.log("Could not open Obsidian. Open the note yourself.")
  );
  console.log(`Created the note "${name}" in Blog.`);
}

/** Writes the converted note and its images into the repo. */
async function writePost(note: Note, alts: Map<string, string>) {
  const posts = await publishedPosts();
  const others: Note[] = [];
  for (const name of await noteNames()) {
    if (name === note.name) continue;
    // A mistake in another note should not stop this one.
    const other = await readNote(name).catch((error: unknown) => {
      console.log(`Note: ${error instanceof Error ? error.message : error}`);
    });
    if (other) others.push(other);
  }
  const published = new Map(
    others.flatMap(({ name, fields }) =>
      posts.some((post) => post.slug === fields.slug)
        ? [[name.toLowerCase(), String(fields.slug)] as const]
        : []
    )
  );

  const saved = note.fields.slug;
  // The title is the note's name, unless the note starts with its own "# Title".
  const body = note.body.replace(/\r\n/g, "\n");
  const heading = /^(?:\s|%%[\s\S]*?%%)*# +(\S[^\n]*)(?:\n|$)/.exec(body);
  const title = heading?.[1] ? plainTitle(heading[1]) : note.name;
  const slug = saved ? String(saved) : slugify(title);
  if (!slug || slug !== slugify(slug)) {
    throw new PostError(`"${slug}" can't be used as a web address.`);
  }
  const twin = others.find((other) => other.fields.slug === slug);
  if (twin) {
    throw new PostError(
      `The note "${twin.name}" already uses the link /blog/${slug}/. Give this note its own slug field.`
    );
  }
  const live = posts.find((post) => post.slug === slug);
  if (live && !saved) {
    throw new PostError(
      `The site already has a post at /blog/${slug}/. If this note is that post, add "slug: ${slug}" to its fields. If not, change its title.`
    );
  }

  const converted = await convertNote(body.slice(heading?.[0].length ?? 0), {
    slug,
    folders,
    alts,
    previous: live?.source ?? "",
    published,
  });
  const { markdown: text, images, notices } = converted;
  if (!title || !text) {
    throw new PostError(`The note "${note.name}" has no text yet.`);
  }

  const sourceFor = (updated: string) =>
    `---\nupdated: ${updated}\nstatus: published\n---\n\n# ${title}\n\n${text}\n`;
  const same = live?.source === sourceFor(live?.updated ?? "");
  const updated = live && same ? live.updated : today();
  const file = live?.file ?? path.join(postsDir, `${today()}-${slug}.md`);

  changing = true;
  await writeFile(file, sourceFor(updated));
  const folder = path.join(imagesDir, slug);
  await rm(folder, { recursive: true, force: true });
  if (images.size > 0) await mkdir(folder, { recursive: true });
  for (const [name, data] of images) {
    await writeFile(path.join(folder, name), data);
  }
  return { slug, updated, isNew: !live, images: [...images.keys()], notices };
}

async function preview(wanted: string, alts: Map<string, string>) {
  const note = await getNote(wanted);
  if (await git("status", "--porcelain", "--", postsDir, imagesDir)) {
    throw new PostError(
      `The site repo has changes in ${postsDir} or ${imagesDir}. Commit them or put them away first.`
    );
  }
  const { slug, notices } = await writePost(note, alts);
  await build();
  rollBack();

  await rm(previewDir, { recursive: true, force: true });
  await cp("out", previewDir, { recursive: true });
  const url = `http://localhost:${previewPort}/blog/${slug}/`;
  if ((await fetchPage(url)).status !== 200) {
    spawn(process.execPath, [import.meta.filename, "serve"], {
      detached: true,
      stdio: "ignore",
    }).unref();
    for (let attempt = 0; (await fetchPage(url)).status !== 200; attempt++) {
      if (attempt === 25) throw new PostError(`Could not open ${url}`);
      await sleep(200);
    }
  }
  for (const notice of notices) console.log(`Note: ${notice}`);
  console.log(
    `Preview: ${url}\nNothing is published. The link works for an hour.`
  );
}

async function publish(
  wanted: string,
  alts: Map<string, string>,
  trailer: string | undefined
) {
  const note = await getNote(wanted);
  await checkRepo();
  const { slug, updated, isNew, images, notices } = await writePost(note, alts);
  await build();
  const article = articleIn(
    await readFile(`out/blog/${slug}/index.html`, "utf8")
  );
  // Saved before the push, so a second try after a failed deploy finds the same post.
  await setFields(note.file, { slug: JSON.stringify(slug) });
  const subject = `docs: ${isNew ? "publish" : "update"} ${slug}`;
  const pushed = await push(subject, trailer);

  const commit = pushed ?? (await git("rev-parse", "HEAD"));
  await waitForDeploy(commit);
  const url = `${siteUrl}/blog/${slug}/`;
  await waitFor("the live post is not the same as the note", async () => {
    const page = await fetchPage(url);
    return page.status === 200 && articleIn(page.text) === article;
  });
  for (const image of images) {
    const { status } = await fetchPage(
      `${siteUrl}/images/blog/${slug}/${image}`
    );
    if (status !== 200) throw new PostError(`The image ${image} is not live.`);
  }

  await setFields(note.file, {
    status: "published",
    updated,
  });
  for (const notice of notices) console.log(`Note: ${notice}`);
  console.log(
    pushed
      ? `${isNew ? "Published" : "Updated"}: ${url}\nCommit: ${pushed.slice(0, 7)}`
      : `Already up to date: ${url}`
  );
}

async function remove(wanted: string, trailer: string | undefined) {
  const note = await findNote(wanted);
  await checkRepo();
  // A post can also be removed by its slug, in case its note is gone.
  const slug = String(note?.fields.slug ?? wanted);
  const post = (await publishedPosts()).find((item) => item.slug === slug);
  // An earlier try can have pushed the removal and stopped before the site changed.
  if (!post && note?.fields.status !== "published") {
    throw new PostError(`"${wanted}" is not on the site.`);
  }

  if (post) {
    changing = true;
    await rm(post.file);
    await rm(path.join(imagesDir, slug), { recursive: true, force: true });
    await build();
    await push(`docs: remove ${slug}`, trailer);
  }
  const commit = await git("rev-parse", "HEAD");
  await waitForDeploy(commit);
  await waitFor("the post is still on the live site", async () => {
    const page = await fetchPage(`${siteUrl}/blog/${slug}/`);
    const list = await fetchPage(`${siteUrl}/blog/`);
    return (
      page.status === 404 &&
      list.status === 200 &&
      !list.text.includes(`/blog/${slug}/`)
    );
  });
  if (note) await setFields(note.file, { status: "draft" });
  for (const other of await publishedPosts()) {
    if (other.source.includes(`(/blog/${slug}/)`)) {
      console.log(
        `Note: /blog/${other.slug}/ still links to this post. Publish it again to remove the link.`
      );
    }
  }
  console.log(`Removed: /blog/${slug}/\nCommit: ${commit.slice(0, 7)}`);
}

/** Serves the last preview on this computer only, for an hour. */
function serve() {
  const types: Record<string, string> = {
    ".css": "text/css",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".svg": "image/svg+xml",
  };
  createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const name = pathname.endsWith("/") ? `${pathname}index.html` : pathname;
    try {
      const file = path.join(previewDir, decodeURIComponent(name));
      if (!file.startsWith(previewDir + path.sep)) throw new Error("outside");
      const data = await readFile(file);
      const type = types[path.extname(file)];
      response.writeHead(200, type ? { "Content-Type": type } : {});
      response.end(data);
    } catch {
      response.writeHead(404).end("Not found");
    }
  }).listen(previewPort, "localhost");
  setTimeout(() => process.exit(), 3_600_000);
}

function readAlts(values: string[]): Map<string, string> {
  return new Map(
    values.map((value) => {
      const index = value.indexOf("=");
      if (index < 1)
        throw new PostError('Write --alt as "file name=description".');
      return [value.slice(0, index).trim(), value.slice(index + 1).trim()];
    })
  );
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      alt: { type: "string", multiple: true, default: [] },
      category: { type: "string" },
      trailer: { type: "string" },
    },
  });
  const [command, name, ...extra] = positionals;
  if (command === "serve") return serve();
  if (!command || !name || extra.length > 0) throw new PostError(help);

  process.chdir(path.join(import.meta.dirname, ".."));
  if (command === "start") return start(name, values.category);
  if (command === "preview") return preview(name, readAlts(values.alt));
  if (command === "publish") {
    return publish(name, readAlts(values.alt), values.trailer);
  }
  if (command === "remove") return remove(name, values.trailer);
  throw new PostError(help);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    rollBack();
    process.exit(1);
  });
}

try {
  await main();
} catch (error) {
  rollBack();
  if (isMissing(error)) console.error("Could not read a file it needs.");
  console.error(error instanceof PostError ? error.message : error);
  process.exitCode = 1;
}
