import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const read=n=>JSON.parse(readFileSync(new URL('./data/'+n,import.meta.url)));
const {books}=read('catalog.json'), data=read('lyrics.json'), used=new Set();
const legacy=books['psalter-1912'];
assert.equal(legacy.filter(r=>r.notice&&r.n<=413).length,23);
assert.equal(legacy.filter(r=>r.notice&&r.n>413).length,37);
const revised=books['psalter-revised-2025'];
assert.equal(revised.filter(e=>e.notice).length,57);
assert.ok(revised.find(x=>x.id==='18A')?.notice);
assert.equal(revised.filter(x=>x.key).length,73);
assert.ok(books['psalter-1912'].find(x=>x.n===442)?.notice);
for(const rows of Object.values(books))for(const row of rows) {
  assert.equal(Number(!!row.key)+Number(!!row.notice)+Number(!!row.redirect),1);
  if(!row.key) {
    assert.equal(row.first,undefined);assert.equal(row.tune,undefined);
    if(row.redirect)assert.ok(books[row.redirect.bookId].some(e=>e.n===row.redirect.number));
    continue;
  }
  const blob=data[row.key];used.add(row.key);
  assert.equal(createHash('sha256').update(JSON.stringify(blob)).digest('hex'),row.key);
  assert.ok(blob.verses.length);assert.ok(blob.attribution.length);
  assert.ok(blob.verses.every(([n,lines])=>Number.isInteger(n)&&n>0&&lines.length&&lines.every(l=>typeof l==='string')));
}
assert.equal(used.size,Object.keys(data).length);
console.log('Verified public selection, omissions, redirects, provenance and integrity.');
