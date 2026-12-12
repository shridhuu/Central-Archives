const decoder = new TextDecoder('utf-8', { fatal: true });
export const chapterNumber = name => /^\d+\.txt$/i.test(name) ? Number.parseInt(name, 10) : NaN;

export function parseChapter(bytes, number, name) {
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
  return { number, title, paragraphs, credits, headingNumber: match ? Number(match[1]) : null };
}

export function volumeStarts(chapters) {
  const seen = new Set();
  const volumes = [];
  for (const chapter of chapters) {
    const match = chapter.title.match(/^(Book|Volume) (\d+)\b|\s·\s(Book|Volume) (\d+)\b(?:\s*:\s*(.+))?$/i);
    if (!match) continue;
    const label = `${match[1] || match[3]} ${match[2] || match[4]}`;
    if (seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    volumes.push({ start: chapter.number, label: match[5] ? `${label} · ${match[5]}` : label });
  }
  return volumes.length > 1 ? volumes : [];
}
