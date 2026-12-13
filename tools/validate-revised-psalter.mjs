import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cue94aId, decodeRevisedPsalterMidi, validate94aAuxiliaryVoice } from './revised-psalter-midi.mjs';

const root = resolve(import.meta.dirname, '..');
const dir = resolve(root, 'src/data/revisedPsalter');
const read = file => readFile(resolve(dir, file));
const sha = value => createHash('sha256').update(value).digest('hex');
const admittedIds = ['1A','1B','4B','4C','11A','13A','16B','16C','16D','19D','23A','23B','23E','25D','25E','32C','39B','42D','11B','33C','34B','38C','40C','40D','42C','49B','51B','54B','56A','57A','58A','59A','65A','67A','68B','69A','70A','73C','76A','77A','79A','80A','81B','86A','87A','90A','90B','91B','91C','92A','92B','95A','95B','95C','96A','96B','96C','97B','98A','98B','98D',cue94aId,'98E','99A','99B','99C','100A','100B','100C','102A','102B','102C','103C'];
const permissions = await read('rights.ts').then(raw=>raw.toString('utf8'));
const scopes = [...permissions.matchAll(/(?:lyrics|music|harmony): '([^']+)'/g)].flatMap(row=>row[1].split(' '));
const stanzaRows = [...permissions.matchAll(/'(\d{2,3}[A-Z])':'[1-6–]+'/gu)].map(row=>row[1]);
const held = new Set([...scopes,...stanzaRows]);
assert.equal(held.size,57,'Printed rights index scope changed; rerun independent review');
const predecessorMap = JSON.parse(await read('predecessors.json'));
assert.equal(Object.keys(predecessorMap).length,20,'Only independently evidenced historical rows may be linked.');
assert.equal(Object.values(predecessorMap).flat().length,21,'Historical link inventory changed');
const legacySource = await readFile(resolve(root,'src/data/generated/legacyPsalterMetadata.ts'),'utf8');
const legacyRows = JSON.parse(legacySource.split('SongbookCatalogSong[] = ')[1].trim().replace(/;$/,''));
for (const [id, numbers] of Object.entries(predecessorMap)) {
  assert.ok(held.has(id) && Array.isArray(numbers) && numbers.length > 0 && new Set(numbers).size === numbers.length,
    'Only held rows with explicit historical entries may link.');
  for (const number of numbers) {
    const old = legacyRows.find(row => row.number === number && row.variant === '');
    assert.ok(Number.isSafeInteger(number) && old?.id === 'psalter'+number &&
      old.psalmNumber === Number(id.match(/^\d+/)?.[0]), 'Historical target is not the published primary same-Psalm setting.');
  }
}

const manifest = JSON.parse(await read('admission.json'));
assert.equal(manifest.edition,'independently-reviewed-digital-settings');
assert.equal(manifest.rightsSource,'Table of Copyright Permissions, p. 688 (printed edition)');
assert.deepEqual(manifest.voices,['S','A','T','B']);
assert.equal(manifest.stanzas,5);
assert.deepEqual(Object.keys(manifest.entries),admittedIds,'New scores require a reviewed allowlist change');
assert.deepEqual((await readdir(resolve(dir,'abc'), { withFileTypes:true })).map(entry=>{
  assert.ok(entry.isFile() && !entry.isSymbolicLink(),'Score inventory must not contain linked or nested assets');return entry.name;
}).sort(),admittedIds.map(id=>id+'.abc').sort());
const { parseOnly, synth } = createRequire(import.meta.url)('abcjs');
const minLyrics = /\b[1-5]\.~[₁₂₃₄₆]/u;
const corpus=[];
for(const id of admittedIds){
 assert.ok(!held.has(id),'Rights-listed entry cannot emit any ABC');
 const item=manifest.entries[id], input=await read('abc/'+id+'.abc'), text=input.toString('utf8');
 corpus.push(input);
 assert.equal(sha(input),item.abcSha256,'Review does not match exact shipped '+id+' bytes');
 assert.match(item.timedSha256,/^[a-f0-9]{64}$/);
 assert.ok(!text.includes('\r') && !/^%%(?:include|svg|beginsvg|beginps|writefields)\b/mi.test(text),'Expected independently authored plain ABC');
 assert.ok(item.witnesses.every(url=>/^https:\/\/(?:www\.prca\.org|thepsalter\.net|play\.google\.com)\//.test(url)),'Witness link not independent issuer');
 assert.equal((text.match(/^\s*X:\d+\s*$/gm)??[]).length,1);
 const rows=text.match(/^w:.*$/gm);
 assert.ok(rows?.length>0,'Review must include all printed stanza text');
 assert.deepEqual([...text.matchAll(/^V:([SATB]) clef=/gm)].map(row=>row[1]),manifest.voices);
 const tunes=parseOnly(text);
 assert.equal(tunes.length,1);
 assert.ok(!tunes[0].warnings?.length,'ABC parser warnings need review');
 if(id===cue94aId)validate94aAuxiliaryVoice(text,tunes[0]);
 const midi=synth.getMidiFile(text,{midiOutputType:'binary'})[0];
 const graph=decodeRevisedPsalterMidi(Buffer.from(midi),id,text);
 assert.equal(sha(JSON.stringify(graph)),item.timedSha256,'Reviewed timed note graph drift: '+id);
 if(item.timedEvents !== undefined) assert.equal(graph.flat().length,item.timedEvents,'Reviewed timed note count changed: '+id);
 const soprano=tunes[0].lines.flatMap(line=>line.staff?.[0]?.voices?.[0]?.filter(note=>note.el_type==='note')??[]);
 if(item.markerTokens){
   assert.equal(soprano[0]?.lyric?.length,item.stanzaCount,'Printed stanza count drift: '+id);
   assert.ok(soprano[0].lyric.every((lyric,index)=>lyric.syllable.startsWith(String(index+1)+'.')),'Printed stanza labels moved: '+id);
   const marks=soprano.flatMap((note,i)=>(note.lyric??[]).flatMap((lyric,j)=>/[₀-₉▸]/u.test(lyric.syllable)?[[j+1,i+1,lyric.syllable]]:[]));
   assert.deepEqual(marks,item.markerTokens,'Printed Psalm verse annotations moved: '+id);
 } else {
   assert.ok(rows.length===5 && rows.every(row=>minLyrics.test(row)),'Printed stanza numbers and Psalm verse subscripts must stay');
   assert.match(rows[2],/▸~/u);
   assert.match(rows[3],/₅/u);
   assert.match(rows[4],/₆/u);
 }
 const notes=tunes[0].lines.reduce((n,line)=>n+(line.staff??[]).reduce((sum,staff)=>sum+(staff.voices??[]).reduce((m,voice)=>m+voice.reduce((k,e)=>k+(e.pitches?.length??0),0),0),0),0);
 assert.equal(notes,item.events,'Reviewed note count changed');
}
assert.equal(sha(Buffer.concat(corpus)),manifest.canonicalAbcSha256);
assert.equal(sha(JSON.stringify(manifest.entries)),manifest.generatedArtifactsSha256);

if(process.argv.includes('--built')){
 const built = JSON.parse(await readFile(resolve(root,'dist/.vite/manifest.json'),'utf8'));
 const scoreChunks = Object.entries(built).filter(([key,entry])=> /\/revisedPsalter\/abc\//.test(key+' '+(entry.src??'')));
 assert.deepEqual(scoreChunks.map(([key])=>key.match(/\/([^/?]+)\.abc/)?.[1]).sort(),[...admittedIds].sort(),'Built app score set drift');
 const index=await readFile(resolve(root,'dist/index.html'),'utf8');
 for(const [,item] of scoreChunks){
   assert.ok(!index.includes(item.file),'Revised scores must stay lazy-loaded');
   const resource=await readFile(resolve(root,'dist',item.file),'utf8');
   assert.match(resource, /%abc-2\.1/);
 }
}
console.log('Revised Psalter gate: exactly '+admittedIds.length+' independently reviewed ABC files and 57 metadata-only restricted IDs; no other score assets.');
