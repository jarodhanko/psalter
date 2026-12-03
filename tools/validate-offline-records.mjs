import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const sources = {
  psalter: {
    directory: 'src/data/generated/abc',
    pattern: /^psalter[0-9][0-9a-z_]*\.ts$/,
    literal: /export default (".*");\s*$/s,
  },
  notation: {
    directory: 'src/data/hymns/notation',
    pattern: /^hymnAbc-.+\.ts$/,
    literal: /const abc = (".*");\r?\nexport default abc;\s*$/s,
  },
  editions: {
    directory: 'src/data/hymns/editions',
    pattern: /^hymnEdition-.+\.json$/,
  },
};

/** Check exact decoded values and their multiplicities across download groups.
 * Vite may emit a standalone JSON module with additional named exports. */
export async function validateOfflineRecords(project, assets, family, downloads, required) {
  const { directory, pattern, literal } = sources[family];
  const sourceDir = resolve(project, directory);
  const files = (await readdir(sourceDir)).filter(file => pattern.test(file));
  if (files.length !== required) throw Error(family + ' requires ' + required + ' source records.');
  const counts = new Map();
  for (const file of files) {
    const text = await readFile(resolve(sourceDir, file), 'utf8');
    const json = literal ? text.match(literal)?.[1] : text;
    if (!json) throw Error('Cannot read public source record ' + file);
    const key = JSON.stringify(JSON.parse(json));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let delivered = 0;
  for (const file of downloads) {
    const exports = await import(pathToFileURL(resolve(assets, file)).href);
    const records = Object.hasOwn(exports, 'default') ? [exports.default] : Object.values(exports).map(entry => entry.default);
    for (const record of records) {
      const key = JSON.stringify(record);
      const remaining = counts.get(key);
      if (!remaining) throw Error('Unexpected or duplicate record in ' + file);
      counts.set(key, remaining - 1);
      delivered++;
    }
  }
  if (delivered !== required) throw Error('Incomplete ' + family + ' downloads (' + delivered + ' of ' + required + ').');
  return delivered;
}
