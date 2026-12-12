import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const directory = new URL('../site/assets/', import.meta.url);
const worker = await readFile(new URL('../site/sw.js', import.meta.url), 'utf8');
const files = (await readdir(directory)).filter(file => /\.(?:js|css)$/.test(file)).sort();
const sources = await Promise.all(files.map(async file => [file, await readFile(new URL(file, directory), 'utf8')]));
const hash = createHash('sha256').update(worker);
for (const [file, source] of sources) hash.update(file).update('\0').update(source);
export const assetQuery = '?v=' + hash.digest('hex').slice(0, 12);

export async function versionAssets(output) {
  // Every static import uses the same revision as the document's entry point.
  const localImport = /((?:\bfrom|\bimport)\s+)(['"])(\.\/[\w-]+\.js)\2/g;
  await Promise.all(sources.filter(([file]) => file.endsWith('.js')).map(([file, source]) =>
    writeFile(join(output, 'assets', file), source.replace(localImport, `$1$2$3${assetQuery}$2`))));
  await writeFile(join(output, 'sw.js'), worker.replace('__ASSET_QUERY__', assetQuery));
}
