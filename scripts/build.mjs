import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chapterPage, libraryPage, novelPage, notFoundPage, shelfPage, siteUrl, updatesPage } from './pages.mjs';
import { chapterNumber, parseChapter, volumeStarts } from './content.mjs';
import { archiveReleases, rss } from './releases.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const content = join(root, 'content');
const output = join(root, 'dist');
const library = JSON.parse(await readFile(join(content, 'library.json'), 'utf8'));

const slugs = new Set();
const novels = [];
for (const novel of library.novels) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(novel.slug) || slugs.has(novel.slug)) {
    throw new Error(`Invalid or duplicate novel slug: ${novel.slug}`);
  }
  if (!/^[a-z0-9-]+\.(webp|jpe?g|png)$/i.test(novel.cover)) {
    throw new Error(`Invalid cover filename for ${novel.slug}`);
  }
  slugs.add(novel.slug);
  await readFile(join(root, 'site', 'covers', novel.cover));
  const folder = join(content, novel.slug);
  const names = await readdir(folder);
  const files = names.filter(name => /^\d+\.txt$/i.test(name));
  const chapterTitles = names.includes('chapter-titles.json')
    ? JSON.parse(await readFile(join(folder, 'chapter-titles.json'), 'utf8'))
    : null;
  const numbers = new Set();
  const chapters = [];
  for (const name of files) {
    const number = chapterNumber(name);
    if (!Number.isSafeInteger(number) || number < 0 || numbers.has(number)) {
      throw new Error(`Invalid or duplicate chapter number in ${novel.slug}/${name}`);
    }
    numbers.add(number);
    chapters.push(parseChapter(await readFile(join(folder, name)), number, `${novel.slug}/${name}`));
  }
  if (!chapters.length) throw new Error(`No numbered chapter files in ${folder}`);
  if (chapterTitles) {
    const byNumber = new Map(chapters.map(chapter => [String(chapter.number), chapter]));
    for (const [number, title] of Object.entries(chapterTitles.titles)) {
      const chapter = byNumber.get(number);
      if (!chapter || typeof title !== 'string' || !title.trim() || /[\r\n]/.test(title)) {
        throw new Error(`Invalid title override for ${novel.slug} chapter ${number}`);
      }
      chapter.title = title.trim();
    }
  }
  chapters.sort((left, right) => left.number - right.number);
  const volumes = novel.volumes ?? volumeStarts(chapters);
  if (!Array.isArray(volumes) || volumes.some(({ start, label }, index) =>
    !numbers.has(start) || typeof label !== 'string' || !label.trim() || (index > 0 && volumes[index - 1].start >= start))) {
    throw new Error(`Invalid volume start in ${novel.slug}`);
  }
  novels.push({ ...novel, chapters, titleSource: chapterTitles?.source, volumes, related: [] });
}

const featured = novels.find(novel => novel.slug === library.featured);
if (!featured) throw new Error('Set featured to a novel slug from content/library.json');
for (const novel of novels) {
  if (!novel.sequel) continue;
  const sequel = novels.find(book => book.slug === novel.sequel);
  if (!sequel || sequel === novel) throw new Error(`Unknown sequel for ${novel.slug}`);
  novel.related.push({ slug: sequel.slug, label: `Sequel: ${sequel.title}`, next: true });
  sequel.related.push({ slug: novel.slug, label: `Previous novel: ${novel.title}` });
}
const releases = archiveReleases(root, novels);

await rm(output, { recursive: true, force: true });
await cp(join(root, 'site'), output, { recursive: true });
await writeFile(join(output, '.nojekyll'), '');
await writeFile(join(output, 'index.html'), libraryPage(novels, featured));
await writeFile(join(output, '404.html'), notFoundPage(process.env.PAGES_BASE_PATH));
await mkdir(join(output, 'my-shelf'));
await writeFile(join(output, 'my-shelf', 'index.html'), shelfPage());
await mkdir(join(output, 'updates'));
await writeFile(join(output, 'updates', 'index.html'), updatesPage(releases));
await writeFile(join(output, 'feed.xml'), rss(releases, siteUrl));
await writeFile(join(output, 'catalog.json'), JSON.stringify(novels.map(({ slug, title, author, cover, chapters }) => ({
  slug, title, author, cover, count: chapters.length, first: chapters[0].number, chapters: chapters.map(ch => ch.number),
}))));

for (const novel of novels) {
  const folder = join(output, 'novels', novel.slug);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'index.html'), novelPage(novel));
  const searchFolder = join(folder, 'search');
  await mkdir(searchFolder);
  const shards = [];
  for (let i = 0; i < novel.chapters.length; i += 24) {
    const chapters = novel.chapters.slice(i, i + 24);
    // Fetch small batches only when a reader searches this novel.
    const file = `${shards.length}.json`;
    shards.push({ file, chapters: chapters.map(ch => ch.number) });
    await writeFile(join(searchFolder, file), JSON.stringify(chapters.map(({ number, title, paragraphs }) => [number, title, paragraphs.join('\n\n')])));
  }
  await writeFile(join(searchFolder, 'index.json'), JSON.stringify(shards));
  for (const [index, chapter] of novel.chapters.entries()) {
    const chapterFolder = join(folder, `chapter-${chapter.number}`);
    await mkdir(chapterFolder, { recursive: true });
    await writeFile(join(chapterFolder, 'index.html'), chapterPage(novel, chapter, index));
  }
  console.log(`${novel.title}: ${novel.chapters.length.toLocaleString('en-US')} chapters`);
}
console.log('Built dist/');
