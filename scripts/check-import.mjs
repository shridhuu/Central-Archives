import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { chapterNumber, parseChapter } from './content.mjs';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { cover: { type: 'string' }, output: { type: 'string' } },
});
if (positionals.length !== 1) {
  console.error('Usage: npm run check-import -- <chapter directory> [--cover <image>] [--output <preview.html>]');
  process.exitCode = 1;
} else {
  await preview(resolve(positionals[0]), values);
}

async function preview(folder, options) {
  const files = (await readdir(folder, { withFileTypes: true })).filter(file => file.isFile());
  const sources = files.map(({ name }) => ({ name, number: chapterNumber(name) }))
    .filter(({ number }) => Number.isFinite(number)).sort((a, b) => a.number - b.number);
  const mismatches = files.length - sources.length;
  const chapters = [];
  const errors = [];
  const known = new Set();
  const bodies = new Map();
  const gaps = [];

  for (const { name, number } of sources) {
    try {
      if (!Number.isSafeInteger(number) || known.has(number)) throw new Error('Invalid or duplicate chapter number');
      known.add(number);
      const chapter = parseChapter(await readFile(join(folder, name)), number, name);
      const flags = [];
      if (chapter.headingNumber === null) flags.push('No chapter heading');
      if (chapter.headingNumber !== null && chapter.headingNumber !== number) flags.push('Heading number differs: ' + chapter.headingNumber);
      const hash = createHash('sha256').update(chapter.paragraphs.join('\n\n')).digest('hex');
      if (bodies.has(hash)) flags.push('Same text as chapter ' + bodies.get(hash));
      else bodies.set(hash, number);
      chapters.push({ ...chapter, flags });
    } catch (error) {
      errors.push(name + ' · ' + error.message);
    }
  }
  for (let i = 1; i < chapters.length; i++) {
    const start = chapters[i - 1].number + 1;
    const end = chapters[i].number - 1;
    if (end >= start) gaps.push(end === start ? String(start) : start + '–' + end);
  }
  if (!sources.length) errors.push('No numbered .txt chapters found.');

  let cover = '';
  if (options.cover) {
    const extension = extname(options.cover).toLowerCase();
    const formats = { '.webp': 'webp', '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg' };
    const format = formats[extension];
    if (!format) throw new Error('Use a JPG, PNG, or WebP cover.');
    cover = '<img alt="Cover preview" src="data:image/' + format + ';base64,' + (await readFile(options.cover)).toString('base64') + '">';
  }
  const output = resolve(options.output || join(tmpdir(), 'central-archives-' + Date.now() + '-import.html'));
  if (!/\.html?$/i.test(output)) throw new Error('Choose an .html preview file.');
  const summary = chapters.length + ' chapters · ' + errors.length + ' errors · ' +
    chapters.filter(chapter => chapter.flags.length).length + ' chapters to review · ' + mismatches + ' other files skipped';
  const title = escape(basename(folder));
  const first = chapters[0];
  const rows = chapters.map(chapter => '<tr><td>' + chapter.number + '</td><td>' + escape(chapter.title) + '</td><td>' +
    chapter.paragraphs.length + '</td><td>' + escape(chapter.flags.join(', ')) + '</td></tr>').join('\n');
  const html = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    '<title>Import preview · ' + title + '</title><style>' +
    'body{max-width:65rem;margin:2rem auto;padding:0 1rem;background:#f5f4f2;color:#252321;font:1rem/1.55 system-ui}' +
    'img{max-width:10rem}p{max-width:70ch}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ccc;padding:.4rem;text-align:left}' +
    '</style><main><h1>' + title + '</h1>' + cover + '<p>' + summary + '</p>' +
    (gaps.length ? '<p>Missing numbers within the imported range: ' + escape(gaps.join(', ')) + '</p>' : '') +
    (errors.length ? '<h2>Errors</h2><ul>' + errors.map(error => '<li>' + escape(error) + '</li>').join('') + '</ul>' : '') +
    (first ? '<h2>Chapter ' + first.number + ' preview</h2>' + first.paragraphs.slice(0, 4).map(p => '<p>' + escape(p) + '</p>').join('') : '') +
    '<h2>Chapter list</h2><table><thead><tr><th>Chapter</th><th>Title</th><th>Paragraphs</th><th>Review</th></tr></thead><tbody>' +
    rows + '</tbody></table></main></html>';
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, html);
  console.log(summary);
  console.log(pathToFileURL(output).href);
  if (errors.length) process.exitCode = 1;
}
