import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { deflateSync } from 'node:zlib';
import { unzlibSync } from 'fflate';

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
      const value=JSON.stringify(JSON.parse(source)), compressed=deflateSync(value,{level:9});
      if (new TextDecoder().decode(unzlibSync(compressed))!==value) throw Error('Packed data differs from '+file);
      const encoded = compressed.toString('base64');
      const kind = written ? 'psalter-data' : hymn ? 'hymn-notation' : file.includes('/hymns/editions/') ? 'hymn-editions' : null;
      if (kind) records.set(id, { id, kind, bytes: encoded.length + 110 });
      const result='unpackPreviewValue('+JSON.stringify(encoded)+')';
      return {code:"import { unpackPreviewValue } from '/src/data/packedPreviewValue.ts';\n"+
        (table?'export const '+table[1]+' = ':'export default ')+result+';',map:null};
    },
  };
}
