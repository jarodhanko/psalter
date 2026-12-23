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
const packs=[{id:manifest.id,hash,bin}];
const records=await load('tools/public-revised-preview-records.json');
// The checked-in list is the exact public-source subset whose actual screen
// and paper projections independently matched the corresponding proof digests.
const approved=["1A","1B","11A","11B","16B","16C","16D","19D","23A","23B","23E","25D","25E","32C","33C","34B","38C","39B","40D","42C","42D","51B","40C","56A","57A","67A","68B","69A","70A","73C","76A","77A","79A","80A","86A","87A","90A","90B","91B","91C","92A","92B","95A","95B","95C","96A","96B","96C","97B","98A","98B","98D","98E","99A","99B","99C","100A","100B","100C","102A","102B","102C","103C","4B","4C"];
assert.deepEqual(records.map(r=>r.id),approved);
for(const proof of records){
 const {id,canonicalSha256,stanzaCount,events,writtenCounts,sourceHashes,layout,packSha256}=proof;
 assert.deepEqual(Object.keys(proof).sort(),['canonicalSha256','events','id','layout','packSha256','sourceHashes','stanzaCount','writtenCounts']);
 const entry=admission.entries[id];assert(entry);
 assert.equal(entry.abcSha256,canonicalSha256);
 assert.equal(digest(await read('src/data/revisedPsalter/abc/'+id+'.abc')),canonicalSha256);
  // Exact historical 4B/C admission has a reviewed decoded SMF graph digest,
  // rather than the later integer timedEvents field. Recompute the established
  // decoder identity; never fill a missing historical metadata field.
  const historical = {'4B':['fe009de54bf593644163b7e98df9621b53b7eb2441aca792a53f2fd1ab591b65','18cb147e687cc14f896322789c04b03044f882e91d5f2edaf00b3a5d48068b88',[47,48,46,45]],'4C':['68a5c9aecf3bb412e3317221c490b6c30849ef479f7280b8084f8ee9d8f116ee','f9e2dbac58b976d3cb305e137706ee863d9e5b5f0821219daa13378f2ebe9129',[24,23,25,26]]}[id];
  if(historical){
    assert.equal(canonicalSha256,historical[0]);assert.equal(entry.timedEvents,undefined);
    assert.equal(entry.timedSha256,historical[1]);
    const {default:abcjs}=await import('abcjs');
    const {decodeRevisedPsalterMidi}=await import('./revised-psalter-midi.mjs');
    const source=String(await read('src/data/revisedPsalter/abc/'+id+'.abc'));
    const data=Buffer.from(abcjs.synth.getMidiFile(source,{midiOutputType:'binary'})[0]);
    const graph=decodeRevisedPsalterMidi(data,id,source);
    assert.equal(digest(JSON.stringify(graph)),historical[1]);
    assert.deepEqual(graph.map(v=>v.length),historical[2]);assert.deepEqual(writtenCounts,historical[2]);
    assert.equal(graph.reduce((n,v)=>n+v.length,0),events);
  }

 if(entry.stanzaCount!==undefined)assert.equal(entry.stanzaCount,stanzaCount);assert.equal(Math.max(...layout[2].map(g=>g[0])),stanzaCount);assert.equal(entry.events,events);
 assert(writtenCounts.length===4&&writtenCounts.every(n=>Number.isInteger(n)&&n>0));assert.equal(writtenCounts.reduce((a,b)=>a+b,0),events);
 assert(sourceHashes.every(h=>/^[a-f0-9]{64}$/.test(h))&&new Set(sourceHashes).size===sourceHashes.length);
 assert.equal(layout.length,4);assert.deepEqual(layout[0],[writtenCounts]);
 assert.deepEqual(layout[1],sourceHashes.map((_,i)=>[i,i,0,6,0]));
 const groups=layout[2];assert(groups.some(g=>g[0]===stanzaCount&&g.length===5));
 assert.equal(new Set(groups.map(g=>JSON.stringify(g))).size,groups.length);
 for(const [size,transpose,mask,accidentals,...ordered] of groups){
   assert(Number.isInteger(size)&&size>0&&size<=stanzaCount);
   assert.deepEqual([transpose,mask,accidentals],[0,15,0]);
   assert(ordered.length>0&&ordered.every(i=>Number.isInteger(i)&&i>=0&&i<sourceHashes.length));
 }
 assert.equal(new Set(groups.flatMap(g=>g.slice(4))).size,sourceHashes.length);
 assert.equal(layout[3].length,1);assert.equal(layout[3][0].o,1);assert.equal(layout[3][0].guardInk,1);
 assert(Object.keys(layout[3][0]).every(k=>['o','guardInk','cadenceBreaks','cadence'+id].includes(k)));
 const payload=Buffer.from(zlibSync(Buffer.from(JSON.stringify(layout)),{level:9}));
 assert.deepEqual(JSON.parse(new TextDecoder().decode(unzlibSync(payload))),layout);
 const rec=Buffer.alloc(40);rec.write('PSR2');rec.writeUInt32LE(sourceHashes.length,4);Buffer.from(canonicalSha256,'hex').copy(rec,8);
 const body=Buffer.concat([rec,...sourceHashes.map(h=>Buffer.from(h,'hex')),payload]),head=Buffer.alloc(16);
 head.write('PSA1');head.writeUInt32LE(1,4);head.writeUInt32LE(16,8);head.writeUInt32LE(16+body.length,12);
 const exact=Buffer.concat([head,body]);assert.equal(digest(exact),packSha256,'Reviewed public '+id+' pack digest changed.');
 packs.push({id,hash:packSha256,bin:exact});
}
const directIndex=await load('src/features/viewer/revisedPreviewIndex.json');
assert.deepEqual(directIndex,packs.map(({id,hash,bin})=>{
 const r=bin.subarray(16),count=r.readUInt32LE(4),groups=JSON.parse(new TextDecoder().decode(unzlibSync(r.subarray(40+32*count))))[2];
 return [id,hash,id==='65A'?[5]:[...new Set(groups.map(g=>g[0]))]];
}));
const expected=packs.map(p=>p.hash+'.bin').sort();
const folder=resolve(root,requested==='--prepare'?'public':'dist',target);
if(requested==='--prepare'){
 await mkdir(folder,{recursive:true});
 const found=await readdir(folder);
 assert(found.every(name=>expected.includes(name)),'Unexpected stale or unreviewed public revised proof asset.');
 for(const pack of packs){
   const name=pack.hash+'.bin';
   if(found.includes(name))assert.deepEqual(await read('public/'+target+'/'+name),pack.bin);
   else await writeFile(join(folder,name),pack.bin,{flag:'wx'});
   console.log('Exact public source-bound '+pack.id+' proof prepared ('+pack.bin.length+' bytes).');
 }
}else{
 assert.deepEqual((await readdir(folder)).sort(),expected);
 const sw=String(await read('dist/sw.js'));
 for(const pack of packs){
   const rel=target+'/'+pack.hash+'.bin';
   assert.deepEqual(await read('dist/'+rel),pack.bin);
   const index=sw.indexOf(rel);
   assert(index>=0&&sw.indexOf(rel,index+rel.length)===-1,pack.id+' public proof precache mismatch.');
   const item=sw.slice(index,sw.indexOf('}',index));
   assert(item.includes('sha256-'+Buffer.from(pack.hash,'hex').toString('base64')),'Offline integrity digest missing.');
   console.log('Exact public '+pack.id+' proof, with offline integrity.');
 }
}
