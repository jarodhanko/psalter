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
