import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '../..');
const read = p => readFileSync(path.join(root,p),'utf8');
const digest = text => createHash('sha256').update(text).digest('hex');
const bookIds = ['psalter-1912','psalter-revised-2025','traditional-christian-hymns','christian-hymns-contemporary'];
const hymnalBases = new Set([
  'Source declares public domain under Open Hymnal US-law scope. No worldwide publication clearance inferred.',
  'Source labels hymn Public Domain - USA; not worldwide clearance.'
]);
const noText = 'No reviewed lyrics included in this package.';
const reviewed = JSON.parse(read('src/data/revisedPsalter/admission.json')).entries;
assert.equal(Object.keys(reviewed).length,73,'This generator only handles the reviewed public edition.');
const vite = await createServer({ root,configFile:false, appType:'custom',
  define:{__APP_VERSION__:JSON.stringify(JSON.parse(read('package.json')).version),__BUILD_ID__:'"local"'},
  optimizeDeps:{noDiscovery:true}, server:{middlewareMode:true,watch:null} });
try {
  const {installedSongbooks,loadRevisedSongbook} = await vite.ssrLoadModule('/src/songbooks/registry.ts');
  const {getStanzas} = await vite.ssrLoadModule('/src/features/glasses/stanzas.ts');
  const {projectHymnLyrics} = await vite.ssrLoadModule('/src/domain/hymnLyricPolicy.ts');
  const {hymnLyricTranscriptFromAbc} = await vite.ssrLoadModule('/src/data/hymns/lyrics.ts');
  await loadRevisedSongbook();
  assert.deepEqual(installedSongbooks.map(b=>b.id),bookIds);
  assert.deepEqual(installedSongbooks.map(b=>b.songs.length),[473,130,52,97]);
  const books={}, data={};
  for(const [i,b] of installedSongbooks.entries()) {
    const entries=books[b.id]=[];
    for(const e of b.songs) {
      const row={id:e.id,n:i===1?e.id:e.number}; entries.push(row);
      const move=b.movedSongs?.find(m=>m.songId===e.id);
      if(move){row.redirect={bookId:move.destination.bookId,number:move.destination.number};continue}
      row.notice=noText;
      if(e.unavailableReason||e.reviewPlaceholder||e.revisedMusicOnly) continue;
      // The public 1912 review covers the original 1–413. Do not infer clearance
      // for later supplements or variant editions simply from a matching number.
      if(i===0 && (e.number>413||e.id!=='psalter'+e.number)) continue;
      if(i===1&&!Object.hasOwn(reviewed,e.id)) continue;
      const song=await b.loadSong(e.id);
      if(!song || song.id!==e.id) continue;
      const p=song.provenance;
      if(i===1 && (digest(song.abc)!==reviewed[e.id].abcSha256 ||
        p?.territory!=='United States public-domain basis; no worldwide claim' ||
        !p.rights.includes('Historical music and lyric text independently checked; no scans, engravings, or recordings from the source edition are included.'))) continue;
      if(i>=2 && !hymnalBases.has(p?.rights?.[0])) continue;
      let source=song;
      const filter=i>=2?projectHymnLyrics(e.id,song.abc,false):undefined;
      if(filter) {
        if(!filter.sourceSupported||!filter.allowedStanzaNumbers.length) continue;
        source={...song, abc:filter.projectedABC, lyricTranscript:hymnLyricTranscriptFromAbc(filter.projectedABC)};
      }
      const verses=getStanzas(source).filter(s=>s.number>0&&(!filter||filter.allowedStanzaNumbers.includes(s.number)))
        .map(s=>[s.number,s.lines??[s.text]]);
      if(!verses.length) continue;
      const attribution=[...new Set([...(p?.credits??[]),...(p?.rights??[]),...(p?.licenseUrls??[]),...(p?.sourceUrls??[]),...(song.rightsNotices??[]),
        p?.territory??'United States: original 1912 Psalter text. No worldwide clearance.'].filter(Boolean))];
      const content={verses,attribution}; const key=digest(JSON.stringify(content));
      delete row.notice;row.key=key;row.first=verses[0][1][0];row.tune=song.tune;data[key]=content;
    }
  }
  const c=JSON.stringify({books}),d=JSON.stringify(data);
  // Exact public text, membership, component permissions and attributions are
  // reviewed together. Later edits must be reviewed rather than silently exported.
  const actual=digest(c+'\n'+d);
  assert.equal(actual,'ec481f2c891076a4c1a8ad1b993d63d8179e5d7227a319d0c2bf77a9cfb6d9e1','Public lyric projection changed; review source and rights before updating the witness');
  mkdirSync(path.join(dir,'data'),{recursive:true});
  writeFileSync(path.join(dir,'data/catalog.json'),c);
  writeFileSync(path.join(dir,'data/lyrics.json'),d);
  for(const [k,rows] of Object.entries(books)) console.log(k,rows.length,'rows,',rows.filter(r=>r.key).length,'lyrics,',rows.filter(r=>r.redirect).length,'redirects.');
} finally { await vite.close(); }
