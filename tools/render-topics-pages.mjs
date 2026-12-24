import { compactStaticAttributes } from './compact-static-attributes.mjs';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { rolldown } from 'rolldown';
import { sectionPath, escapeHtml as esc, siteUrl } from './render-psalter-pages.mjs';
const rootDir = resolve(import.meta.dirname, '..');
const hash = value => createHash('sha256').update(value).digest('hex');
const read = (root, path) => readFileSync(resolve(root,path),'utf8');
const json = (root, path) => JSON.parse(read(root,path));
// Import only pure data modules through the pinned build bundler; supports the project's
// Node baseline without experimental TS loaders or Vite/DOM/network side effects.
const dataTs = async (root,path) => {
  const bundle = await rolldown({input:resolve(root,path),platform:'node'});
  try {
    const { output } = await bundle.generate({format:'esm'});
    if(output.length!==1||output[0].type!=='chunk'||output[0].imports.length)throw Error('Expected self-contained data module '+path);
    return import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
  } finally { await bundle.close(); }
};
const legacyMetadata = async root => (await dataTs(root,'src/data/generated/legacyPsalterMetadata.ts')).legacyPsalterMetadata;
const compare = new Intl.Collator('en',{numeric:true,sensitivity:'base'}).compare;
const lyricRows = abc => /^\s*[wW]:[^\r\n]*\p{L}/mu.test(abc);
async function verifiedRows(root, legacySongs) {
  const {topicLabels,topicSeeds}=await dataTs(root,'src/features/topics/topicsSeed.ts');
  const {revisedRightsNotice}=await dataTs(root,'src/data/revisedPsalter/rights.ts');
  const {traditionalMoves}=await dataTs(root,'src/data/hymns/totalMembershipMoves.ts');
  const revised=json(root,'src/data/revisedPsalter/admission.json').entries;
  // The public partial catalogue has no private supplemental notice files.
  // Admission membership and exact rights are still mandatory in both builds.
  const optionalJson=path=>existsSync(resolve(root,path))?json(root,path):{};
  const retired=optionalJson('src/data/revisedPsalter/retired58A.json');
  const placeholders=new Set((optionalJson('src/data/revisedPsalter/reviewPlaceholders.json').entries??[]).map(x=>x.id));
  const hymns=json(root,'src/data/hymns/generated/hymnbooks.json');
  const legacy=new Map((legacySongs ?? await legacyMetadata(root)).map(s=>[s.id,s]));
  const rows=[];
  for(const [bookId,id,sha,tags] of topicSeeds){
    if(!/^[a-zA-Z0-9_-]+$/.test(id)||!/^[a-f0-9]{64}$/.test(sha)) throw Error('Invalid reviewed Topics identity');
    let title,number,book,abc,url,tune;
    if(bookId==='psalter-1912'){
      const song=legacy.get(id);
      if(!song||song.unavailableReason||song.reviewPlaceholder||song.revisedMusicOnly||!song.voices?.length)continue;
      abc=song.abc??(await dataTs(root,`src/data/generated/abc/${id}.ts`)).default;
      number=String(song.number);book='Psalter (1912)';title=song.title;tune=song.tune;
      url=song.variant||song.number>434?`/?number=${song.number}&book=${bookId}&tune=${encodeURIComponent(id)}`:sectionPath(song.number);
    }else if(bookId==='psalter-revised-2025'){
      const song=revised[id];
      if(!song||revisedRightsNotice(id)||id===retired.number||placeholders.has(id)||song.abcSha256!==sha)continue;
      const source=`src/data/revisedPsalter/abc/${id}.abc`;
      if(!existsSync(resolve(root,source)))continue;
      abc=read(root,source);number=id;title=song.title;book='Psalter 2025';url=`/?number=${encodeURIComponent(id)}&book=${bookId}&tune=${encodeURIComponent(id)}`;
    }else{
      const owner=hymns.books.find(b=>b.id===bookId);
      if(!owner||!id.startsWith('hymn-')||(owner.key==='book1'&&traditionalMoves.some(m=>m.songId===id)))continue;
      const editionId=id.slice(5), sourceIndex=hymns.sources.findIndex(([sourceId])=>sourceId===editionId);
      if(sourceIndex<0)continue;
      const slot=owner.entries.findIndex(([index])=>Number(index)===sourceIndex);
      if(slot<0)continue;
      const source=`src/data/hymns/editions/hymnEdition-${editionId}.json`, notation=`src/data/hymns/notation/hymnAbc-${editionId}.ts`;
      if(!existsSync(resolve(root,source))||!existsSync(resolve(root,notation)))continue;
      const edition=json(root,source);
      if(edition.sourceSha256!==sha||edition.metadata.id!==id||!edition.metadata.voices?.length||!edition.memberships.some(m=>m.book===owner.key&&m.catalog_id===String(owner.entries[slot][1])))continue;
      abc=(await dataTs(root,notation)).default;number=String(slot+1);title=edition.metadata.title;book=owner.displayName;
      url=`/?number=${number}&book=${bookId}&tune=${encodeURIComponent(id)}`;
    }
    if(typeof abc!=='string'||hash(abc)!==sha||!lyricRows(abc)||!title?.trim())continue;
    rows.push({bookId,id,title,book,number,url,tags,tune});
  }
  return { labels:topicLabels,rows:rows.sort((a,b)=>compare(a.bookId,b.bookId)||compare(a.number,b.number)) };
}
const pathFor = slug => `/topics/${slug?slug+'/':''}`;
const css=':root{color-scheme:light;font-family:system-ui,sans-serif;color:#18352d;background:#f7f4eb}body{max-width:48rem;margin:0 auto;padding:1.25rem;line-height:1.6}h1,h2{font-family:Georgia,serif;line-height:1.2}a{color:#175c45;text-underline-offset:.2em}a:focus-visible{outline:3px solid #005fcc;outline-offset:4px}li{margin:.7rem 0}nav{display:flex;flex-wrap:wrap;gap:.8rem}footer{border-top:1px solid #c4cec5;margin-top:2rem;padding-top:1rem}@media screen and (prefers-color-scheme:dark){:root{color-scheme:dark;color:#f8edda;background:#27231f}a{color:#f5dfbc}a:focus-visible{outline-color:#e6c68e}footer{border-color:#a9947f}}@media print{:root{color:#000;background:#fff}}';
function template(path,title,description,body){return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="${esc(description)}"><link rel="canonical" href="${siteUrl}${path}"><title>${esc(title)} | Old Psalter</title><style>${css}</style></head><body><header><nav aria-label="Site"><a href="/">Score viewer</a><a href="/about.html">Features and guide</a>${path===pathFor('')?'':'<a href="/topics/">All topics</a>'}</nav></header><main>${body}<p>These are selected reviewed themes, not an exhaustive classification or worship recommendation. Open Library → Topics in the interactive viewer to filter, sort or shuffle a selected group. The static list works without JavaScript; scores and playback need the viewer.</p></main><footer><a href="/about.html#features">Features and source notes</a></footer></body></html>\n`;}
export async function topicPagePaths(root=rootDir){const {labels,rows}=await verifiedRows(root);return [pathFor(''),...Object.keys(labels).filter(t=>rows.some(r=>r.tags.includes(t))).map(pathFor)];}
export async function renderTopicsPages(root,legacySongs){
  const {labels,rows}=await verifiedRows(root,legacySongs);
  const active=Object.keys(labels).filter(tag=>rows.some(r=>r.tags.includes(tag)));
  const save=(slug,html)=>{const dir=resolve(root,'public/topics',slug);mkdirSync(dir,{recursive:true});writeFileSync(resolve(dir,'index.html'),compactStaticAttributes(html));};
  save('',template(pathFor(''),'Curated Psalter and hymn topics','Browse reviewed themes across the published Old Psalter songbooks, with original setting links.',`<h1>Curated Psalter and hymn topics</h1><p>Browse ${rows.length} reviewed settings across the available books.</p><ul>${active.map(t=>`<li><a href="${pathFor(t)}">${esc(labels[t])}</a> (${rows.filter(r=>r.tags.includes(t)).length} settings)</li>`).join('')}</ul>`));
  for(const [tag,label] of Object.entries(labels)){
    const matches=rows.filter(r=>r.tags.includes(tag));
    if(!matches.length){const old=resolve(root,'public/topics',tag,'index.html');if(existsSync(old))unlinkSync(old);continue;}
    // In one static theme, identical legacy titles/numbers can have different
    // destinations. Name both printed tunes only for those colliding links.
    const legacyLabels=new Map();
    const labelKey=r=>`${r.bookId}/${r.number}/${r.title}`;
    for(const r of matches)if(r.bookId==='psalter-1912'){
      const key=labelKey(r);legacyLabels.set(key,(legacyLabels.get(key)??0)+1);
    }
    const tuneSuffix=r=>r.bookId==='psalter-1912'&&legacyLabels.get(labelKey(r))>1&&r.tune?.trim() ? ' · '+esc(r.tune) : '';
    save(tag,template(pathFor(tag),label+' · Psalter and hymn settings',`Browse reviewed Old Psalter settings for ${label.toLowerCase()}, with original book and number links.`,`<h1>${esc(label)}</h1><p>${matches.length} reviewed settings.</p><ul>${matches.map(r=>`<li><a href="${esc(r.url)}">${esc(r.book)} #${esc(r.number)}: ${esc(r.title)}${tuneSuffix(r)}</a></li>`).join('')}</ul>`));
  }
  const sitemapPath=resolve(root,'public/sitemap.xml');const sitemap=readFileSync(sitemapPath,'utf8');
  writeFileSync(sitemapPath,sitemap.replace('</urlset>',[pathFor(''),...active.map(pathFor)].map(p=>`<url><loc>${siteUrl}${p}</loc></url>`).join('')+'</urlset>'));
  console.log(`Generated ${active.length+1} static Topics pages with ${rows.length} exact reviewed settings.`);
}
