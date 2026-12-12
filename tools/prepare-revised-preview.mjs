import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { zlibSync, unzlibSync } from 'fflate';

const root = resolve(import.meta.dirname, '..');
const read = (p) => readFile(resolve(root, p));
const load = async (p) => JSON.parse(await read(p));
const digest = (b) => createHash('sha256').update(b).digest('hex');
const manifest = await load('src/features/viewer/revisedPreview65A.json');
const admission = await load('src/data/revisedPsalter/admission.json');
const target = 'preview-renderer/revised-v1';
const requested = process.argv[2];
assert.ok(['--prepare','--built','--digest'].includes(requested));
assert.deepEqual(Object.keys(manifest).sort(), ['all','canonicalSha256','five','id','packSha256','writtenCounts']);
assert.equal(manifest.id,'65A');
assert.equal(manifest.canonicalSha256, admission.entries['65A'].abcSha256);
assert.equal(digest(await read('src/data/revisedPsalter/abc/65A.abc')),manifest.canonicalSha256);
assert.equal(admission.entries['65A'].stanzaCount,10);
assert.deepEqual(manifest.writtenCounts,[32,35,34,33]);
assert.equal(manifest.writtenCounts.reduce((a,b)=>a+b),admission.entries['65A'].events);
// Hashes come from the real reader's ordered SATB projections, not hand-filtered ABC.
assert.equal(manifest.five.length,2);
const sources=[...manifest.five,manifest.all];
assert.equal(new Set(sources).size,3);assert.ok(sources.every(s=>/^[a-f0-9]{64}$/.test(s)));
const supported = [[[32,35,34,33]], sources.map((_,i)=>[i,i,0,6,0]), [[5,0,15,0,0,1],[10,0,15,0,2]], [{o:1,guardInk:1}]];
const payload = Buffer.from(zlibSync(Buffer.from(JSON.stringify(supported)),{level:9}));
assert.deepEqual(JSON.parse(new TextDecoder().decode(unzlibSync(payload))),supported);
const record = Buffer.alloc(40);
record.write('PSR2');record.writeUInt32LE(sources.length,4);Buffer.from(manifest.canonicalSha256,'hex').copy(record,8);
const body=Buffer.concat([record,...sources.map(s=>Buffer.from(s,'hex')),payload]);
const header=Buffer.alloc(16);
header.write('PSA1');header.writeUInt32LE(1,4);header.writeUInt32LE(16,8);header.writeUInt32LE(16+body.length,12);
const bin=Buffer.concat([header,body]), hash=digest(bin);
if(requested==='--digest'){console.log(hash);process.exit(0);}
assert.equal(hash,manifest.packSha256,'The reviewed proof pack digest cannot drift.');
const rel=target+'/'+hash+'.bin';
if(requested==='--prepare'){
 const folder=resolve(root,'public',target);await mkdir(folder,{recursive:true});
 const found=await readdir(folder);
 assert.deepEqual(found,found.length?[hash+'.bin']:[],'Unexpected stale or unreviewed revised proof asset.');
 if(found.length) assert.deepEqual(await read('public/'+rel),bin);
 else await writeFile(join(folder,hash+'.bin'),bin,{flag:'wx'});
 console.log('Exact source-bound 65A proof prepared ('+bin.length+' bytes).');
}else{
 assert.deepEqual(await read('dist/'+rel),bin);
 assert.deepEqual(await readdir(resolve(root,'dist',target)),[hash+'.bin']);
 const sw=String(await read('dist/sw.js'));
 const index=sw.indexOf(rel);
 assert.ok(index>=0&&sw.indexOf(rel,index+rel.length)===-1,'65A experimental proof must be precached once.');
 const entry=sw.slice(index,sw.indexOf('}',index));
 assert.ok(entry.includes('sha256-'+Buffer.from(hash,'hex').toString('base64')),'Offline integrity digest missing.');
 console.log('Built 65A proof exact, sole revised asset, with offline integrity.');
}
