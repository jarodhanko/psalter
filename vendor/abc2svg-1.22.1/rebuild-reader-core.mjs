// Rebuild the reader's replaceable, unminified core from the corresponding sources.
// The file order follows the upstream abc2svg-1.js build target.
import { readFile } from 'node:fs/promises';
const files = [
  'core/license', 'core/abc2svg.js', 'core/deco.js', 'core/draw.js', 'font.js',
  'core/format.js', 'core/front.js', 'core/music.js', 'core/parse.js', 'core/subs.js',
  'core/svg.js', 'core/tune.js', 'core/lyrics.js', 'core/gchord.js', 'core/tail.js',
  'core/modules.js',
];
for (const file of files) {
  process.stdout.write(await readFile(new URL(file, import.meta.url)));
  process.stdout.write('\n');
}
process.stdout.write('abc2svg.version="1.22.1";abc2svg.vdate="2022-09-13"\n');
