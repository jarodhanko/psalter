import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const siteUrl = 'https://oldpsalter.com';
export const sectionPath = (number) => `/psalter/${number}/`;
export const displayTitle = (number, title) => title.replace(new RegExp(`^${number}[.:]\\s+`), '');
export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (ch) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

const esc = escapeHtml;
const indexPath = '/psalter-index.html';
const guidePath = '/about.html';
const scoreUrl = ({ number, id }) => `/?book=psalter-1912&number=${number}&tune=${id}`;
const titleFor = ({ number, title }) => `Psalter ${number}: ${displayTitle(number, title)}`;

export async function renderPsalterPages(root, metadata, approvedAbc) {
  const selections = metadata.filter(({ number, variant }) => number >= 1 && number <= 434 && variant === '');
  if (selections.length !== 434 || selections.some(({ number }, i) => number !== i + 1)) {
    throw new Error('Expected all 434 Psalter selection pages in numerical order.');
  }
  const output = resolve(root, 'public/psalter');
  // Reserved generated output, never handwritten content.
  await rm(output, { recursive: true, force: true });
  const byNumber = Map.groupBy(metadata, ({ number }) => number);
  for (const [i, entry] of selections.entries()) {
    const { number, psalmNumber } = entry;
    const title = titleFor(entry);
    const canonical = siteUrl + sectionPath(number);
    const description = [
      `${title}${psalmNumber ? ` (Psalm ${psalmNumber})` : ''}.`,
      entry.tune ? `Tune: ${entry.tune}.` : '',
      'Open the score to print, transpose, or hear individual parts.',
    ].filter(Boolean).join(' ');
    const settings = byNumber.get(number);
    const links = settings.map((setting, j) => {
      const source = approvedAbc.get(setting.id);
      const label = setting.tune || (j ? `Alternate setting ${j}` : 'Main setting');
      return `    <li><h3>${esc(label)}${j === 0 ? ' <small>· Main setting</small>' : ''}</h3>
      ${setting.composer ? `<p>Composer or tune credit: ${esc(setting.composer)}</p>` : ''}
      ${setting.meter ? `<p>Meter: ${esc(setting.meter)}</p>` : ''}
      <p><a href="${esc(scoreUrl(setting))}">Open ${esc(label)} sheet music</a>${source ? ` · <a class="source-abc" href="/abc/psalter-1912/${esc(source.abc.slice(2))}">Download source ABC</a>` : ''}</p>
      ${source?.originalEditionScan ? `<p><a href="${esc(source.originalEditionScan)}">Original scan, PDF page ${esc(source.originalEditionPdfPages)}</a></p>` : ''}
      ${source?.sourceNote ? `<p>${esc(source.sourceNote)}</p>` : ''}
    </li>`;
    }).join('\n');
    const prev = selections[i - 1];
    const next = selections[i + 1];
    const hasSource = settings.some(({ id }) => approvedAbc.has(id));
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${canonical}" />
  <link rel="icon" href="/icons/hymnal-v1.svg" type="image/svg+xml" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Old Psalter" />
  <meta property="og:url" content="${canonical}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <title>${esc(title)} | Old Psalter</title>
  <style>
    :root { color: #302821; background: #f7f4eb; font-family: system-ui, sans-serif; }
    body { max-width: 42rem; margin: 0 auto; padding: clamp(1rem, 4vw, 2rem); line-height: 1.6; }
    h1, h2, h3 { font-family: Georgia, serif; line-height: 1.2; }
    h1 { font-size: clamp(1.9rem, 6vw, 3rem); }
    h3 { margin-bottom: .4rem; }
    a { color: #652e3c; text-underline-offset: .2em; }
    a:focus-visible { outline: 3px solid #652e3c; outline-offset: 4px; }
    nav { display: flex; flex-wrap: wrap; gap: .75rem 1.25rem; }
    small { font: .8rem system-ui, sans-serif; }
    li p { margin: .3rem 0; }
    footer { margin-top: 2rem; padding-top: 1rem; border-top: 1px solid #d4c9b6; }
  </style>
</head>
<body>
  <header><nav aria-label="Old Psalter"><a href="/">Viewer home</a><a href="${indexPath}">Psalter number index</a></nav></header>
  <main>
    <h1>${esc(title)}</h1>
    <p>${psalmNumber ? `Psalm ${psalmNumber} · ` : ''}${number <= 413 ? 'The Psalter (1912) collection' : 'Later material in Old Psalter'}</p>
    <p>Use the interactive score to change the key, practice individual harmony parts, or print the music. The score viewer requires JavaScript.</p>
    <h2>${settings.length === 1 ? 'Tune and score' : 'Tunes and scores'}</h2>
    <ul>
${links}
    </ul>
    ${hasSource ? `<p>Source ABC is the published transcription, not an export of your viewer settings. See the <a href="/abc/psalter-1912/index.json">ABC catalog</a> for evidence and rights notes.</p>` : '<p>No archival ABC download is published for this selection. The interactive score remains available.</p>'}
  </main>
  <footer><nav aria-label="Adjacent selections">
    ${prev ? `<a rel="prev" href="${sectionPath(prev.number)}">${esc(titleFor(prev))}</a>` : ''}
    ${next ? `<a rel="next" href="${sectionPath(next.number)}">${esc(titleFor(next))}</a>` : ''}
    <a href="${guidePath}">Guide and source notes</a>
  </nav></footer>
</body>
</html>
`;
    const dir = resolve(output, String(number));
    await mkdir(dir, { recursive: true });
    await writeFile(resolve(dir, 'index.html'), html);
  }
  const paths = ['/', guidePath, indexPath, ...selections.map(({ number }) => sectionPath(number))];
  await writeFile(resolve(root, 'public/sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map(path => `  <url><loc>${siteUrl}${path}</loc></url>`).join('\n')}
</urlset>
`);
}
