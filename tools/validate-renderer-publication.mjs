import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import { approvedAbc } from './render-approved-abc.mjs';
import index from '../src/features/viewer/publicRendererIndex.json' with { type: 'json' };

const folder = new URL('../public/preview-renderer/packs-v10/', import.meta.url);
// Scores with changed notation use Standard until fresh, source-matched proofs are approved.
const approved = new Map(approvedAbc.filter(row => !["psalter64","psalter119","psalter91b","psalter92"].includes(row.id)).map(row => [row.id, row.sourceSha256]));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const { songs, packs } = index;
const groupSize = 16;
assert.deepEqual(songs, [...approved.keys()].sort(), 'The public renderer index must contain precisely the approved ABC sources.');
assert.equal(packs.length, Math.ceil(songs.length / groupSize));
assert.equal(new Set(packs).size, packs.length);
assert.deepEqual((await readdir(folder)).sort(), packs.map(hash => hash + '.bin').sort(), 'Unexpected or missing public renderer file.');

for (const [group, hash] of packs.entries()) {
  assert.match(hash, /^[a-f0-9]{64}$/);
  const bytes = await readFile(new URL(hash + '.bin', folder));
  const ids = songs.slice(group * groupSize, (group + 1) * groupSize);
  assert.equal(sha256(bytes), hash);
  assert.equal(bytes.toString('ascii', 0, 4), 'PSA1');
  assert.equal(bytes.readUInt32LE(4), ids.length);
  let start = 8 + 4 * (ids.length + 1);
  assert.equal(bytes.readUInt32LE(8), start);

  for (const [slot, id] of ids.entries()) {
    const end = bytes.readUInt32LE(12 + 4 * slot);
    assert.ok(start < end && end <= bytes.length, id);
    const record = bytes.subarray(start, end);
    assert.equal(record.toString('ascii', 0, 4), 'PSR2', id);
    assert.equal(record.subarray(8, 40).toString('hex'), approved.get(id), id);
    const hashCount = record.readUInt32LE(4);
    const tableEnd = 40 + 32 * hashCount;
    assert.ok(hashCount > 0 && tableEnd < record.length, id);
    const compressed = record.subarray(tableEnd);
    const payload = inflateSync(compressed, { info: true });
    assert.equal(payload.engine.bytesWritten, compressed.length, id + ' contains extra bytes.');
    const json = payload.buffer.toString('utf8');
    // A published score can reference its own explicit layout rules. It must
    // not carry a nested plan assigned to a different score or hymn edition.
    for (const [reference] of json.matchAll(/\b(?:psalter[0-9][a-z0-9_]*|hymn-[a-z0-9_-]+)\b/gi)) {
      assert.equal(reference, id, id + ' contains a cross-score renderer reference.');
    }
    const tables = JSON.parse(json);
    assert.ok(Array.isArray(tables) && tables.length === 4 && tables.every(Array.isArray), id);
    start = end;
  }
  assert.equal(start, bytes.length, 'Renderer pack contains unassigned data.');
}
console.log('Public renderer publication verified: ' + songs.length + ' source-bound records in ' + packs.length + ' packs.');
