import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { deflateSync } from 'node:zlib';
import { unzlibSync } from 'fflate';
import { catalogRows } from '../src/data/legacyCatalogRows.mjs';

// Keep neighboring values together for compression. Undefined optional fields
// become null in the arrays; the reader omits them when rebuilding each entry.
function catalogColumns(rows) {
  const columns = {};
  for (const key of ['variant', 'title', 'tune', 'composer', 'note', 'reference', 'psalmNumber', 'meter']) {
    columns[key] = rows.map(row => row[key]);
  }
  const steps = rows.map((row, i) => row.number - (rows[i - 1]?.number ?? 0));
  const parts = rows.map(row => JSON.stringify(row.voices));
  const voices = [...new Set(parts)];
  return { columns, steps, voices, voiceIndex: parts.map(value => voices.indexOf(value)) };
}

/** Pack large constant tables at build time. Match explicit data modules and
 * validate the decoded value against the source using the browser decoder. */
export function previewDataPacking() {
  const tables = [
    ['/src/data/generated/legacyPsalterMetadata.ts', 'legacyPsalterMetadata'],
    ['/src/data/generated/legacyPsalterSearchIndex.ts', 'legacyPsalterSearchIndex'],
    ['/src/features/viewer/reviewedFermataSources.ts', 'reviewedFermataSources'],
  ];
  const records = new Map();
  const chunkByModule = new Map();
  const order = new Intl.Collator('en', { numeric: true });
  const output = {
    codeSplitting: {
      groups: [
        { name: id => chunkByModule.get(id) ?? null, includeDependenciesRecursively: false },
        {
          name: 'offline-record-decoder',
          test: id => id.endsWith('/src/data/packedPreviewValue.ts') || id.includes('/node_modules/fflate/'),
          includeDependenciesRecursively: false,
        },
      ],
    },
  };
  return {
    name: 'verified-preview-data', enforce: 'post', apply: 'build',
    config: () => ({ build: { rolldownOptions: { output } } }),
    buildEnd(error) {
      if (error) return;
      chunkByModule.clear();
      for (const [kind, target] of [['psalter-data', 7550], ['hymn-notation', 7550], ['hymn-editions', 15000]]) {
        // Keep nearby scores together, charging for exports as well as data.
        // The release check measures the final file after bundling.
        const members = [...records.values()].filter(record => record.kind === kind)
          .sort((a, b) => order.compare(basename(a.id), basename(b.id)));
        let part = 1;
        let used = 130;
        for (const record of members) {
          if (used + record.bytes > target) {
            part++;
            used = 130;
          }
          chunkByModule.set(record.id, kind + '-' + part);
          used += record.bytes;
        }
      }
    },
    transform(_code,id) {
      const file=id.split('?')[0], table=tables.find(([suffix])=>file.endsWith(suffix));
      // Preserve the readable editorial source and the exact source SHA-256
      // tuple; only change the emitted representation of the lazy topic module.
      if(file.endsWith('/src/features/topics/topicsSeed.ts')) {
        const original=readFileSync(file,'utf8');
        const labels=original.match(/export const topicLabels = (\{[\s\S]*?\}) as const;/)?.[1];
        const data=original.match(/export const topicSeeds: readonly TopicSeed\[\] = ([\s\S]+?);\s*$/)?.[1];
        if(!labels||!data) throw Error('Unrecognized reviewed Topics module');
        const rows=JSON.parse(data.replace(/,\s*\]$/,']'));
        const books=[...new Set(rows.map(row=>row[0]))];
        const tags=[...new Set(rows.flatMap(row=>row[3]))];
        const hashes=[...new Set(rows.map(row=>row[2]))];
        const reasons=[...new Set(rows.map(row=>row[4]))];
        const prefixes=books.map(book=>book==='psalter-1912'?'psalter':book==='psalter-revised-2025'?'':'hymn-');
        const compact=rows.map(([book,id,sha,topics,reason])=>{
          const b=books.indexOf(book),prefix=prefixes[b];
          if(!/^[a-f0-9]{64}$/.test(sha)||!id.startsWith(prefix)||tags.length>26) throw Error('Invalid reviewed Topics identity');
          return [b,id.slice(prefix.length),hashes.indexOf(sha),topics.map(tag=>String.fromCharCode(65+tags.indexOf(tag))).join(''),reasons.indexOf(reason)];
        });
        const columns=[0,1,2,3,4].map(i=>compact.map(row=>row[i]));
        const digestBytes=Buffer.concat(hashes.map(sha=>Buffer.from(sha,'hex')));
        const encoded=digestBytes.toString('base64');
        // Direct compact constants avoid inflating the entire catalogue when
        // the user first opens Topics. One digest table also deduplicates the
        // same hymn appearing in both books. The decoded tuple remains exact.
        const restored=Buffer.from(encoded,'base64');
        const reconstructed=columns[0].map((b,i)=>[
          books[b],prefixes[b]+columns[1][i],restored.subarray(columns[2][i]*32,(columns[2][i]+1)*32).toString('hex'),
          Array.from(columns[3][i],c=>tags[c.charCodeAt(0)-65]),reasons[columns[4][i]],
        ]);
        if(JSON.stringify(reconstructed)!==JSON.stringify(rows)) throw Error('Compact reviewed Topics differs from source');
        return {code:'export const topicLabels='+labels+';\n'+
          'const books='+JSON.stringify(books)+',prefixes='+JSON.stringify(prefixes)+',tags='+JSON.stringify(tags)+',reasons='+JSON.stringify(reasons)+';\n'+
          'const hex=Array.from({length:256},(_,i)=>i.toString(16).padStart(2,"0")),raw=atob('+JSON.stringify(encoded)+'),hashes=[];\n'+
          'for(let i=0;i<raw.length;i+=32){let sha="";for(let j=i;j<i+32;j++)sha+=hex[raw.charCodeAt(j)];hashes.push(sha)}\n'+
          'const [bs,ids,hs,ts,rs]='+JSON.stringify(columns)+';\n'+
          'export const topicSeeds=bs.map((b,i)=>[books[b],prefixes[b]+ids[i],hashes[hs[i]],Array.from(ts[i],c=>tags[c.charCodeAt(0)-65]),reasons[rs[i]]]);',map:null};
      }
      // Direct proof fetch/cache keys stay exact hexadecimal SHA-256 digests.
      // Encode them more compactly in the JS index, not in the URLs or proof bins.
      if(file.endsWith('/src/features/viewer/revisedPreviewIndex.json')) {
        const rows=JSON.parse(readFileSync(file,'utf8'));
        const compact=rows.map(([id,sha,sizes])=>{
          if(!/^[a-f0-9]{64}$/.test(sha)) throw Error('Invalid revised proof SHA');
          return [id,Buffer.from(sha,'hex').toString('base64'),sizes];
        });
        if(JSON.stringify(compact.map(([id,sha,sizes])=>[id,Buffer.from(sha,'base64').toString('hex'),sizes]))!==JSON.stringify(rows)) throw Error('Packed proof index differs from source');
        return {code:'const hex=Array.from({length:256},(_,i)=>i.toString(16).padStart(2,"0"));\n'+
          'export default '+JSON.stringify(compact)+'.map(([id,sha,sizes])=>[id,Array.from(atob(sha),c=>hex[c.charCodeAt(0)]).join(""),sizes]);',map:null};
      }
      const json=file.endsWith('/src/features/viewer/optionalInstrumentManifest.json') ||
        /\/src\/data\/(?:psalms\/kjvPsalms|hymns\/editions\/hymnEdition-[^/]+|hymns\/generated\/(?:hymnMetadata|hymnBook[12]Search))\.json$/.test(file);
      const written = /\/src\/data\/generated\/abc\/psalter[0-9]+[a-z]*\.ts$/.test(file);
      const hymn = /\/src\/data\/hymns\/notation\/hymnAbc-[^/]+\.ts$/.test(file);
      if (!table && !json && !written && !hymn) return;
      const original=readFileSync(file,'utf8');
      if (/spotify/i.test(original)) return;
      let source=original;
      if (hymn) {
        const declaration=original.match(/^const abc = (.+);\r?\nexport default abc;\s*$/m);
        if (!declaration) throw Error('Unrecognized hymn notation module '+file);
        source=declaration[1];
      } else if (written) {
        const declaration=original.match(/export default /);
        if (!declaration) throw Error('Missing generated ABC export in '+file);
        source=original.slice(declaration.index+declaration[0].length).trim().replace(/;$/,'');
      } else if (table) {
        const declaration=original.match(/export const [^=]+ = /);
        if (!declaration) throw Error('Unrecognized static declaration in '+file);
        source=original.slice(declaration.index+declaration[0].length).trim().replace(/;$/,'').replace(/^\s*\/\/[^\n]*(?:\n|$)/gm,'');
      }
      const catalog = table?.[1] === 'legacyPsalterMetadata';
      const originalValue = JSON.parse(source);
      const packed = JSON.stringify(catalog ? catalogColumns(originalValue) : originalValue);
      const compressed = deflateSync(packed, { level: 9 });
      const decoded = new TextDecoder().decode(unzlibSync(compressed));
      if (decoded !== packed) throw Error('Packed data differs from '+file);
      if (catalog && JSON.stringify(catalogRows(JSON.parse(decoded))) !== JSON.stringify(originalValue)) {
        throw Error('Reconstructed catalog differs from '+file);
      }
      const encoded = compressed.toString('base64');
      const kind = written ? 'psalter-data' : hymn ? 'hymn-notation' : file.includes('/hymns/editions/') ? 'hymn-editions' : null;
      if (kind) records.set(id, { id, kind, bytes: encoded.length + 110 });
      const unpack = 'unpackPreviewValue(' + JSON.stringify(encoded) + ')';
      const result = catalog ? 'catalogRows(' + unpack + ')' : unpack;
      return {code:"import { unpackPreviewValue } from '/src/data/packedPreviewValue.ts';\n"+
        (catalog ? "import { catalogRows } from '/src/data/legacyCatalogRows.mjs';\n" : '')+
        (table?'export const '+table[1]+' = ':'export default ')+result+';',map:null};
    },
  };
}
