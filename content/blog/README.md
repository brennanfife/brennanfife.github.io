# Writing a post

Posts are written in Obsidian, in the `Blog` folder, and copied here by the
`publish-post` skill. To add one by hand, name the file
`YYYY-MM-DD-some-title.md`. The publish date and the web address
(`/blog/some-title/`) come from the file name:

```md
---
created: 2026-12-29
updated: 2026-12-29
status: published
category: engineering
tags: []
---

# Some title

The post starts here.
```

The build checks these fields. The rules, including the list of categories, are
in `src/lib/posts.ts`. Files with any other name, like this one, are not
published.
