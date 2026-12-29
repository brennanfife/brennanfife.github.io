# Blog posts

Posts are written in Obsidian, in the `Blog` folder. Don't edit them here, because
the next update from Obsidian replaces them. These commands move them:

```sh
npm run post -- start "Title"
npm run post -- preview "Title"
npm run post -- publish "Title"
npm run post -- remove "Title"
```

`publish` also updates a post. The code is in `scripts/`.

A post is named `YYYY-MM-DD-some-title.md`. The publish date and the web address
(`/blog/some-title/`) come from the name:

```md
---
updated: 2026-12-29
status: published
---

# Some title

The post starts here.
```

The build checks every post. The rules are in `src/lib/posts.ts`.
