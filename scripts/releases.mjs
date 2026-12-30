import { execFileSync } from 'node:child_process';

const xml = text => String(text).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' })[c]);

export function archiveReleases(root, novels) {
  const books = new Map(novels.map(novel => [novel.slug, { novel, numbers: new Set(novel.chapters.map(ch => ch.number)) }]));
  let history;
  try {
    history = execFileSync('git', ['log', '--reverse', '--format=%x00%H %cI', '--name-only', '--diff-filter=A', '--', 'content'], {
      cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch (error) {
    if (error.code !== 'ENOENT' && error.status !== 128) throw error;
    return [];
  }
  const releases = [];
  const seen = new Set();
  for (const commit of history.split('\0').slice(1)) {
    const [header, ...files] = commit.trim().split(/\r?\n/);
    const [sha, date] = header.split(' ');
    if (!sha || !Number.isFinite(Date.parse(date))) continue;
    const batches = new Map();
    for (const file of files) {
      const match = file.match(/^content\/([a-z0-9-]+)\/(?:(\d+)\.txt|chapters\.json\.gz)$/i);
      if (!match || seen.has(file)) continue;
      const [, slug, number] = match;
      const book = books.get(slug);
      if (!book || (number && !book.numbers.has(Number(number)))) continue;
      seen.add(file);
      if (!batches.has(slug)) batches.set(slug, []);
      if (number) batches.get(slug).push(Number(number));
      else batches.set(slug, [...book.numbers]);
    }
    for (const [slug, chapters] of batches) {
      const { novel } = books.get(slug);
      novel.added ||= Date.parse(date);
      const first = Math.min(...chapters);
      const firstLabel = novel.chapters.find(chapter => chapter.number === first)?.label;
      releases.push({ slug, title: novel.title, date, sha, count: chapters.length, first, firstLabel });
    }
  }
  return releases.reverse();
}

export function rss(releases, siteUrl) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel><title>Central Archives additions</title><link>${xml(new URL('updates/', siteUrl))}</link>
    <description>New novels and chapter batches in Central Archives.</description>
    <atom:link href="${xml(new URL('feed.xml', siteUrl))}" rel="self" type="application/rss+xml"/>
    ${releases.slice(0, 75).map(r => `<item>
      <title>${xml(r.title)} — ${r.count} ${r.count === 1 ? 'chapter' : 'chapters'} added</title>
      <link>${xml(new URL(`novels/${r.slug}/chapter-${r.first}/`, siteUrl))}</link>
      <guid isPermaLink="false">${r.sha}-${r.slug}</guid>
      <pubDate>${new Date(r.date).toUTCString()}</pubDate>
    </item>`).join('\n')}
  </channel>
</rss>\n`;
}
