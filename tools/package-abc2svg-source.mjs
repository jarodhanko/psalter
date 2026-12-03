// Package the reviewable abc2svg sources, including the source-verified system-slur change for redistribution with the app.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = fileURLToPath(new URL('../', import.meta.url));
const vendor = path.join(root, 'vendor');
const files = {};
async function addDirectory(name) {
  const entries = await fs.readdir(path.join(vendor,name), {withFileTypes:true});
  for (const entry of entries.sort((a,b)=>a.name < b.name ? -1 : 1)) {
    const key = name + '/' + entry.name;
    if (entry.isDirectory()) await addDirectory(key);
    else if (entry.isFile()) files[key] = await fs.readFile(path.join(vendor,key));
    else throw Error('Unexpected vendored source type at ' + key);
  }
}
await addDirectory('abc2svg-1.22.1');
const bytes = zipSync(files, {level:9, mtime:new Date(2000,0,1,0,0,0)});
await fs.writeFile(path.join(root,'public/preview-renderer/abc2svg-1.22.1-source.zip'),bytes);
