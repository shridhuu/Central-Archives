import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chapterPage, libraryPage, novelPage, notFoundPage } from './pages.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const content = join(root, 'content');
const output = join(root, 'dist');
const library = JSON.parse(await readFile(join(content, 'library.json'), 'utf8'));
const decoder = new TextDecoder('utf-8', { fatal: true });

function parseChapter(bytes, number, name) {
  const text = decoder.decode(bytes).replace(/\r\n?/g, '\n').trim();
  const firstBreak = text.indexOf('\n');
  const heading = (firstBreak < 0 ? text : text.slice(0, firstBreak)).trim();
  const match = heading.match(/^(?:chapter|ch)\s*0*(\d+)\b\s*[:.\-–—]?\s*(.*)$/i);
  const title = match?.[2] || '';
  const body = match ? text.slice(heading.length).trim() : text;
  const paragraphs = body.split(/\n[^\S\n]*\n(?:[^\S\n]*\n)*/).map(paragraph => paragraph.trim()).filter(Boolean);
  const credits = [];
  while (/^(?:translator|editor):\s*\S/i.test(paragraphs[0] || '') && !paragraphs[0].includes('\n')) {
    credits.push(paragraphs.shift());
  }
  if (!paragraphs.length) throw new Error(`Missing chapter text in ${name}`);
  return { number, title, paragraphs, credits };
}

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
  const files = (await readdir(folder)).filter(name => /^\d+\.txt$/i.test(name));
  const numbers = new Set();
  const chapters = [];
  for (const name of files) {
    const number = Number.parseInt(name, 10);
    if (!Number.isSafeInteger(number) || number < 1 || numbers.has(number)) {
      throw new Error(`Invalid or duplicate chapter number in ${novel.slug}/${name}`);
    }
    numbers.add(number);
    chapters.push(parseChapter(await readFile(join(folder, name)), number, `${novel.slug}/${name}`));
  }
  if (!chapters.length) throw new Error(`No numbered chapter files in ${folder}`);
  chapters.sort((left, right) => left.number - right.number);
  novels.push({ ...novel, chapters });
}

const featured = novels.find(novel => novel.slug === library.featured);
if (!featured) throw new Error('Set featured to a novel slug from content/library.json');

await rm(output, { recursive: true, force: true });
await cp(join(root, 'site'), output, { recursive: true });
await writeFile(join(output, '.nojekyll'), '');
await writeFile(join(output, 'index.html'), libraryPage(novels, featured));
await writeFile(join(output, '404.html'), notFoundPage(process.env.PAGES_BASE_PATH));

for (const novel of novels) {
  const folder = join(output, 'novels', novel.slug);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'index.html'), novelPage(novel));
  for (const [index, chapter] of novel.chapters.entries()) {
    const chapterFolder = join(folder, `chapter-${chapter.number}`);
    await mkdir(chapterFolder, { recursive: true });
    await writeFile(join(chapterFolder, 'index.html'), chapterPage(novel, chapter, index));
  }
  console.log(`${novel.title}: ${novel.chapters.length.toLocaleString('en-US')} chapters`);
}
console.log('Built dist/');
