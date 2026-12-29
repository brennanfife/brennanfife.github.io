import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import sharp from "sharp";

import {
  type ConvertOptions,
  convertNote,
  plainTitle,
  slugify,
} from "./convert.mts";

const vault = await mkdtemp(path.join(tmpdir(), "vault-"));
const folders = {
  blog: path.join(vault, "Blog"),
  attachments: path.join(vault, "Attachments"),
};
await mkdir(folders.blog);
await mkdir(folders.attachments);

const pixels = {
  width: 40,
  height: 20,
  channels: 3,
  background: "red",
} as const;
// Orientation 6 means the picture is stored on its side.
await sharp({ create: pixels })
  .withExif({ IFD0: { Make: "TestCam" }, IFD3: { GPSLatitude: "1/1 2/1 3/1" } })
  .withMetadata({ orientation: 6 })
  .jpeg()
  .toFile(path.join(folders.attachments, "My photo.jpg"));
await writeFile(path.join(vault, "private.png"), "private");

const convert = (text: string, options: Partial<ConvertOptions> = {}) =>
  convertNote(text, {
    slug: "a-post",
    folders,
    alts: new Map(),
    previous: "",
    published: new Map([["other post", "other-post"]]),
    ...options,
  });

test("makes web addresses", () => {
  assert.equal(slugify("Don’t panic: Café & Co. -- 2"), "dont-panic-cafe-co-2");
});

test("removes comments, also with code in them", async () => {
  const { markdown } = await convert(
    "a %%secret `code` x%% b\n\n%%\nc\n\nd\n%%\n\ne"
  );
  assert.equal(markdown, "a  b\n\ne");
});

test("leaves code as it is", async () => {
  const text =
    "`[[a]] %%b%%` and ``==c== ` ``\n\n```md\n[[a]] %%b%%\n\n\n\n==c==\n![[x.png]]\n```\n\n> ~~~\n> [[a]]\n> ~~~";
  const { markdown, notices } = await convert(text);
  assert.equal(markdown, text);
  assert.deepEqual(notices, []);
});

test("leaves code in lists as it is", async () => {
  for (const text of [
    "- a\n\n\t```sh\n\tif [[ -f a ]]; then\n\n\techo %%x%% ==y==\n\t```",
    "- ```sh\n  [[ -f a ]]\n\n  echo ==y==\n  ```",
    "1. ```sh\n   [[ -f a ]]\n\n   %%x%%\n   ```",
  ]) {
    assert.equal((await convert(text)).markdown, text);
  }
});

test("makes a title plain, without the names of linked notes", () => {
  const title =
    "Work for [[Acme Corp|a client]]: *the* `x` ==y== [z](/b) %%c%%";
  assert.equal(plainTitle(title), "Work for a client: the x y z");
});

test("removes block IDs", async () => {
  const { markdown } = await convert("A paragraph. ^abc123\n\n^table-1\n\nx^2");
  assert.equal(markdown, "A paragraph.\n\nx^2");
});

test("links to posts on the site and nothing else", async () => {
  const { markdown, notices } = await convert(
    "[[Other post]], [[Other post#Part|this]], [[Private|that]], [[#Part]]"
  );
  assert.equal(
    markdown,
    "[Other post](/blog/other-post/), [this](/blog/other-post/), that, Part"
  );
  assert.equal(notices.length, 2);
});

test("converts callouts and highlights", async () => {
  const { markdown } = await convert(
    "> [!note]- A title\n> Text\n\n==marked== but a == b"
  );
  assert.equal(markdown, "> **A title**\n>\n> Text\n\nmarked but a == b");
});

test("leaves == alone in code comparisons and addresses", async () => {
  const text =
    "Use a==b and c==d. [l](https://x.co/?a==b&c==d) https://x.co/==e==";
  assert.equal((await convert(text)).markdown, text);
});

test("makes a turned web image with no metadata", async () => {
  const result = await convert("![[My photo.jpg|A red box]]");
  const [[name, data] = ["", Buffer.alloc(0)]] = result.images;
  assert.match(name, /^my-photo-[0-9a-f]{8}\.webp$/);
  assert.equal(result.markdown, `![A red box](/images/blog/a-post/${name})`);
  const { width, height, exif } = await sharp(data).metadata();
  assert.deepEqual([width, height, exif], [20, 40, undefined]);

  const again = await convert("![[My photo.jpg|300]]", {
    previous: result.markdown,
  });
  assert.equal(again.markdown, result.markdown);
  const given = await convert("![](My%20photo.jpg)", {
    alts: new Map([["My photo.jpg", "New"]]),
  });
  assert.match(given.markdown, /^!\[New\]/);
});

test("reads sizes, odd file names and animations", async () => {
  const make = (name: string, folder = folders.attachments) =>
    sharp({ create: pixels }).png().toFile(path.join(folder, name));
  await make("q(1).png");
  await make("100%.png");
  await sharp({ create: { ...pixels, height: 20_000 } })
    .png()
    .toFile(path.join(folders.attachments, "tall.png"));
  const frames = await Promise.all(
    ["red", "blue"].map((background) =>
      sharp({ create: { ...pixels, background } })
        .png()
        .toBuffer()
    )
  );
  await sharp(frames, { join: { animated: true } })
    .webp()
    .toFile(path.join(folders.attachments, "moves.webp"));

  const sized = "![[q(1).png|A cat|300]] ![A cat|300](q(1).png)";
  const { markdown } = await convert(sized);
  assert.equal(markdown.match(/!\[A cat\]/g)?.length, 2);
  await convert("![x](100%.png) ![[tall.png|x]]");
  const moving = await convert("![[moves.webp|x]]");
  const [data = Buffer.alloc(0)] = moving.images.values();
  assert.equal((await sharp(data).metadata()).pages, 2);
  await assert.rejects(
    convert("![|300](100%.png)"),
    /need a short description/
  );

  await mkdir(path.join(folders.attachments, "trip"));
  await sharp({ create: { ...pixels, background: "blue" } })
    .png()
    .toFile(path.join(folders.attachments, "trip/same.png"));
  await make("same.png", folders.blog);
  await make("same.png");
  const [picked = Buffer.alloc(0)] = (
    await convert("![[trip/same.png|x]]")
  ).images.values();
  const { dominant } = await sharp(picked).stats();
  assert.ok(dominant.b > dominant.r);
  await assert.rejects(convert("![[same.png|x]]"), /more than one/);
});

test("stops on images it should not publish", async () => {
  await assert.rejects(
    convert("![[My photo.jpg]]"),
    /need a short description/
  );
  await assert.rejects(convert("![[private.png|x]]"), /Could not find/);
  await assert.rejects(convert("![x](../private.png)"), /Could not find/);
  await assert.rejects(convert("![x](https://a.b/c.png)"), /another website/);
  await assert.rejects(convert("![[Private note]]"), /Only images/);
});
