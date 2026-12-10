# Central Archives

A static home for novels with a library, searchable chapter indexes, and a dedicated reader. The build creates an HTML page for every chapter so direct links and chapter navigation work with JavaScript disabled. Themes, text size, and reading position are stored in the reader’s browser.

## Local preview

Use Node.js 22 or later. There are no dependencies to install.

```sh
npm run dev
```

Open [the local preview](http://127.0.0.1:4173/). To rebuild after editing the catalog or chapters, run `npm run build` in a second terminal and refresh the browser.

## Add or update a novel

1. Create a folder such as `content/my-novel/` and add UTF-8 chapter files named `00001.txt`, `00002.txt`, and so on. The filenames determine reading order and URLs. Use blank lines between paragraphs. A first line like `Chapter 1: The Beginning` gives the chapter its display title. Files with titles like `CH 1` show the chapter number alone.
2. Add one cover image to `site/covers/`. Use a WebP, JPEG, or PNG file with a lowercase filename.
3. Add the novel’s `slug`, `title`, `author`, `genre`, `description`, `cover` filename, and optional `source` link to [content/library.json](content/library.json). The slug must match the folder name. Set `featured` to the slug you want on the homepage.
4. Run `npm run build`. Keep existing slugs and chapter numbers stable so published links and reading positions still work.

The two bundled chapter sets retain the supplied numbering and text. Publisher cover and author sources are [Wuxiaworld for Dao of the Bizarre Immortal](https://www.wuxiaworld.com/novel/dao-of-the-bizarre-immortal) and [WebNovel for Swallowed Star](https://www.webnovel.com/book/swallowed-star_7213811205000505). Confirm you have the rights to publish the text and covers before making the site or repository public.

## Publish to GitHub Pages

1. Push the project files to the `main` branch of your GitHub repository. The generated `dist/` directory is ignored and rebuilt on GitHub.
2. Open **Settings → Pages** and choose **GitHub Actions** as the source. [GitHub Pages configuration guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
3. Under **Actions**, run **Publish Central Archives** once if the initial push happened before Pages was enabled. Later pushes to `main` publish automatically.

The workflow publishes `dist/` at the Pages URL. Links and assets are relative so the same build works under a repository path or a custom domain.
