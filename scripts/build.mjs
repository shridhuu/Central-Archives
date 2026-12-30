import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { chapterPage, chapterShell, libraryPage, novelPage, notFoundPage, shelfPage, siteUrl, updatesPage } from './pages.mjs';
import { chapterNumber, parseChapter, volumeStarts } from './content.mjs';
import { archiveReleases, rss } from './releases.mjs';
import { versionAssets } from './assets.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const content = join(root, 'content');
const output = join(root, 'dist');
const bundleDirectory = process.env.READER_BUNDLE_DIRECTORY;
const bundleOrigin = process.env.READER_BUNDLE_ORIGIN;
if (Boolean(bundleDirectory) !== Boolean(bundleOrigin)) {
  throw new Error('Set both the reader bundle directory and origin for remote chapter storage.');
}
const library = JSON.parse(await readFile(join(content, 'library.json'), 'utf8'));

const slugs = new Set();
const novels = library.novels.map(novel => ({ ...novel, related: [] }));
for (const novel of novels) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(novel.slug) || slugs.has(novel.slug)) {
    throw new Error(`Invalid or duplicate novel slug: ${novel.slug}`);
  }
  if (!/^[a-z0-9-]+\.(webp|jpe?g|png)$/i.test(novel.cover)) {
    throw new Error(`Invalid cover filename for ${novel.slug}`);
  }
  if (typeof novel.coverAlt !== 'string' || !novel.coverAlt.trim()) {
    throw new Error(`Missing cover description for ${novel.slug}`);
  }
  if (!Array.isArray(novel.genres) || !novel.genres.length || new Set(novel.genres).size !== novel.genres.length ||
      novel.genres.some(genre => typeof genre !== 'string' || !genre || genre !== genre.trim() || genre.includes('|'))) {
    throw new Error(`Invalid genres for ${novel.slug}`);
  }
  slugs.add(novel.slug);
  await readFile(join(root, 'site', 'covers', novel.cover));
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

await rm(output, { recursive: true, force: true });
await cp(join(root, 'site'), output, { recursive: true });
await versionAssets(output);
for (const novel of novels) {
  const folder = join(content, novel.slug);
  const names = await readdir(folder);
  const files = names.filter(name => /^\d+\.txt$/i.test(name));
  const translations = names.includes('bilingual')
    ? new Set(await readdir(join(folder, 'bilingual'))) : new Set();
  const chapterTitles = names.includes('chapter-titles.json')
    ? JSON.parse(await readFile(join(folder, 'chapter-titles.json'), 'utf8'))
    : null;
  const numbers = new Set();
  const chapters = [];
  function addChapter(number, name, bytes, label) {
    if (!Number.isSafeInteger(number) || number < 0 || numbers.has(number)) {
      throw new Error(`Invalid or duplicate chapter number in ${novel.slug}/${name}`);
    }
    numbers.add(number);
    const chapter = parseChapter(bytes, number, `${novel.slug}/${name}`);
    if (label) chapter.label = label;
    chapters.push(chapter);
    return chapter;
  }
  // Keep large imports together while using the same parser as individual chapter files.
  if (names.includes('chapters.json.gz')) {
    const source = gunzipSync(await readFile(join(folder, 'chapters.json.gz')));
    const entries = JSON.parse(source.toString('utf8'));
    for (const [number, label, text] of entries) {
      if (typeof text !== 'string' || (label !== null && (typeof label !== 'string' || !label.trim()))) {
        throw new Error(`Invalid packed chapter ${number} in ${novel.slug}`);
      }
      const chapter = addChapter(number, 'chapters.json.gz', Buffer.from(text), label);
      if (chapter.headingNumber !== number) throw new Error(`Wrong heading in ${novel.slug} chapter ${number}`);
    }
  }
  for (const name of files) {
    const chapter = addChapter(chapterNumber(name), name, await readFile(join(folder, name)));
    const translated = name.replace(/\.txt$/i, '.json');
    if (translations.delete(translated)) {
      const { heading, passages } = JSON.parse(await readFile(join(folder, 'bilingual', translated), 'utf8'));
      chapter.translation = {
        heading,
        passages: passages.map(([before, text, pinyin]) => [Math.max(0, before - chapter.credits.length), text, pinyin]),
      };
    }
  }
  if (translations.size) throw new Error(`Unmatched chapter translations in ${folder}`);
  if (!chapters.length) throw new Error(`No chapters in ${folder}`);
  const byNumber = new Map(chapters.map(chapter => [chapter.number, chapter]));
  if (chapterTitles) {
    for (const [number, title] of Object.entries(chapterTitles.titles ?? {})) {
      const chapter = byNumber.get(Number(number));
      if (!chapter || typeof title !== 'string' || !title.trim() || /[\r\n]/.test(title)) {
        throw new Error(`Invalid title override for ${novel.slug} chapter ${number}`);
      }
      chapter.title = title.trim();
    }
    for (const [number, label] of Object.entries(chapterTitles.labels ?? {})) {
      const chapter = byNumber.get(Number(number));
      if (!chapter || !(typeof label === 'string' && label.trim() || Number.isSafeInteger(label) && label > 0)) {
        throw new Error(`Invalid chapter label for ${novel.slug} chapter ${number}`);
      }
      chapter.label = typeof label === 'number' ? `Chapter ${label}` : label.trim();
      if (typeof label === 'number') chapter.displayNumber = label;
    }
  }
  chapters.sort((left, right) => left.number - right.number);
  const aliases = chapterTitles?.aliases ?? {};
  const order = chapterTitles?.order ?? chapters.map(chapter => chapter.number);
  const listed = new Set(order);
  const aliasEntries = Object.entries(aliases).map(([number, target]) => [Number(number), target]);
  if (listed.size !== order.length || order.some(number => !byNumber.has(number)) ||
      aliasEntries.some(([number, target]) => !byNumber.has(number) || listed.has(number) || !listed.has(target)) ||
      listed.size + aliasEntries.length !== chapters.length) {
    throw new Error(`Invalid chapter order or alias in ${novel.slug}`);
  }
  const ordered = order.map(number => byNumber.get(number));
  const alternatePages = aliasEntries.map(([number, target]) => [order.indexOf(target), byNumber.get(number)]);
  const volumes = novel.volumes ?? volumeStarts(ordered);
  if (!Array.isArray(volumes) || volumes.some(({ start, label }, index) =>
    !numbers.has(start) || typeof label !== 'string' || !label.trim() || (index > 0 && volumes[index - 1].start >= start))) {
    throw new Error(`Invalid volume start in ${novel.slug}`);
  }
  novel.chapterAliases = aliases;
  await writeNovel({ ...novel, chapters: ordered, alternatePages, titleSource: chapterTitles?.source, volumes });
  // The shared catalog and release history only need chapter numbers and labels.
  const summary = ({ number, label }) => ({ number, label });
  novel.chapters = ordered.map(summary);
  novel.alternatePages = alternatePages.map(([index, chapter]) => [index, summary(chapter)]);
}
const releases = archiveReleases(root, novels);

await writeFile(join(output, '.nojekyll'), '');
await writeFile(join(output, 'index.html'), libraryPage(novels, featured));
await writeFile(join(output, '404.html'), notFoundPage(process.env.PAGES_BASE_PATH));
await mkdir(join(output, 'my-shelf'));
await writeFile(join(output, 'my-shelf', 'index.html'), shelfPage());
await mkdir(join(output, 'updates'));
await writeFile(join(output, 'updates', 'index.html'), updatesPage(releases));
await writeFile(join(output, 'feed.xml'), rss(releases, siteUrl));
await writeFile(join(output, 'catalog.json'), JSON.stringify(novels.map(({ slug, title, author, cover, chapters, alternatePages, chapterAliases }) => ({
  slug, title, author, cover, count: chapters.length, first: chapters[0].number, chapters: chapters.map(ch => ch.number),
  ...(Object.keys(chapterAliases).length ? { aliases: chapterAliases } : {}),
  labels: Object.fromEntries([...chapters, ...alternatePages.map(([, chapter]) => chapter)]
    .filter(chapter => chapter.label).map(chapter => [chapter.number, chapter.label])),
}))));

async function writeNovel(novel) {
  const folder = join(output, 'novels', novel.slug);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'index.html'), novelPage(novel));
  const index = novel.chapters.map(({ number, label, title }) => [number, label, title]);
  await writeFile(join(folder, 'chapters.json.gz'), gzipSync(JSON.stringify(index)));
  const searchFolder = join(folder, 'search');
  await mkdir(searchFolder);
  const remote = bundleDirectory && novel.remoteBundles;
  const storage = remote ? join(bundleDirectory, novel.slug) : searchFolder;
  if (remote) await mkdir(storage, { recursive: true });
  const shards = [];
  async function writeBundle(entries, id) {
    const records = entries.map(([index, chapter]) => [
      chapter.number, chapter.title, chapter.paragraphs.join('\n\n'), chapter.label,
      chapterPage(novel, { ...chapter, paragraphs: [] }, index, Boolean(chapter.translation)),
      chapter.translation,
    ]);
    const compressed = gzipSync(JSON.stringify(records));
    const suffix = createHash('sha256').update(compressed).digest('hex').slice(0, 12);
    // Keep older URLs readable while a new version of the site is deploying.
    const name = remote ? `${id}-${suffix}.json.gz` : `${id}.json.gz`;
    const file = remote ? new URL(`${novel.slug}/${name}`, bundleOrigin).href : name + '?v=' + suffix;
    await writeFile(join(storage, name), compressed);
    await Promise.all(entries.map(async ([index, chapter]) => {
      const chapterFolder = join(folder, `chapter-${chapter.number}`);
      await mkdir(chapterFolder, { recursive: true });
      await writeFile(join(chapterFolder, 'index.html'), chapterShell(novel, chapter, index, remote ? file : '../search/' + file));
    }));
    return { file, chapters: records.map(([number]) => number) };
  }
  const entries = Array.from(novel.chapters.entries());
  for (let i = 0; i < entries.length; i += 24) {
    shards.push(await writeBundle(entries.slice(i, i + 24), shards.length));
  }
  if (novel.alternatePages.length) await writeBundle(novel.alternatePages, 'legacy');
  await writeFile(join(searchFolder, 'index.json'), JSON.stringify(shards));
  console.log(`${novel.title}: ${novel.chapters.length.toLocaleString('en-US')} chapters`);
}
console.log('Built dist/');
