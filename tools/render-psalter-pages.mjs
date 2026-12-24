import { compactStaticAttributes } from './compact-static-attributes.mjs';
import { createHash } from 'node:crypto';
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
const selectionCss = "    :root { color: #302821; background: #f7f4eb; font-family: system-ui, sans-serif; }\n    body { max-width: 42rem; margin: 0 auto; padding: clamp(1rem, 4vw, 2rem); line-height: 1.6; }\n    h1, h2, h3 { font-family: Georgia, serif; line-height: 1.2; }\n    h1 { font-size: clamp(1.9rem, 6vw, 3rem); }\n    h3 { margin-bottom: .4rem; }\n    a { color: #652e3c; text-underline-offset: .2em; }\n    a:focus-visible { outline: 3px solid #652e3c; outline-offset: 4px; }\n    nav { display: flex; flex-wrap: wrap; gap: .75rem 1.25rem; }\n    small { font: .8rem system-ui, sans-serif; }\n    li p { margin: .3rem 0; }\n    footer { margin-top: 2rem; padding-top: 1rem; border-top: 1px solid #d4c9b6; }\n  @media screen and (prefers-color-scheme: dark) {\n    :root { color-scheme: dark; color: #f8edda; background: #27231f; }\n    a { color: #f5dfbc; }\n    a:focus-visible { outline: 3px solid #e6c68e; outline-offset: 4px; }\n    footer { border-color: #a9947f; }\n  }\n@media print { :root { color: #000; background: #fff; } }\n";
const selectionCssPath = '/psalter/appearance-' + createHash('sha256').update(selectionCss).digest('hex').slice(0, 16) + '.css';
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
  await mkdir(output, { recursive: true });
  await writeFile(resolve(root, 'public' + selectionCssPath), selectionCss);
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
      return `    <li><h3>${esc(label)}${j === 0 && setting.tune ? ' <small>· Main setting</small>' : ''}</h3>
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
  <link rel="stylesheet" href="${selectionCssPath}" />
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
    // Drop source-only indentation before generated tags. This preserves
    // text and accessible names while keeping the distribution cap.
    // Join adjacent head tags only; text, metadata, and body markup are unchanged.
    const compactHtml = html.replace(/<head>[\s\S]*?<\/head>/, head => head.replace(/>\n[ \t]*(?=<)/g, '>'));
    // These templates have no preformatted content. Adjacent body elements
    // are block or flex-navigation items; keep all inline textual separators.
    // HTML void tags need no XHTML closing slash.
    const compactDocument = compactHtml.replace(/^[ \t]+(?=<)/gm, '')
      .replace(/^[ \t]*\r?\n/gm, '')
      .replace(/>\r?\n(?=<)/g, '>')
      .replace(/(<(?:meta|link)\b[^>]*?) \/>/g, '$1>');
    await writeFile(resolve(dir, 'index.html'), compactStaticAttributes(compactDocument));
  }
  const paths = ['/', guidePath, indexPath, ...selections.map(({ number }) => sectionPath(number))];
  await writeFile(resolve(root, 'public/sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(path => `<url><loc>${siteUrl}${path}</loc></url>`).join('')}</urlset>
`);
}
