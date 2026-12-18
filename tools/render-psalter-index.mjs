import { displayTitle, sectionPath } from './render-psalter-pages.mjs';

/** Only bibliographic metadata for the selected number range, not lyrics,
 * audio, or crawler-specific text. */
const escape = (value) => String(value).replace(/[&<>"']/g, (ch) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

export function renderPsalterIndex(metadata, approvedAbc = new Map()) {
  const entries = metadata.filter(({ number, variant }) => number >= 1 && number <= 434 && variant === '');
  if (entries.length !== 434 || entries.some(({ number, id, title }, i) =>
    number !== i + 1 || id !== `psalter${number}` || !title?.trim())) {
    throw new Error('Expected one titled primary setting for each 1912 Psalter number 1–434.');
  }
  const supplements = metadata.filter(({ number, variant }) => number >= 435 && number <= 450 && variant === '');
  if (supplements.length !== 16 || supplements.some(({ number, id, title }, i) =>
    number !== i + 435 || id !== `psalter${number}` || !title?.trim())) {
    throw new Error('Expected one titled viewer setting for every later addition, 435–450.');
  }
  const abcLinksByNumber = new Map();
  for (const item of approvedAbc.values()) {
    if (!abcLinksByNumber.has(item.number)) abcLinksByNumber.set(item.number, []);
    abcLinksByNumber.get(item.number).push(item);
  }
  const sourceLinks = (number) => (abcLinksByNumber.get(number) ?? []).map(({ abc, variant }) =>
    ` · <a class="source-abc" href="/abc/psalter-1912/${escape(abc.slice(2))}" aria-label="${variant ? 'Alternate ABC' : 'Original ABC'} for Psalter ${number}${variant ? escape(variant) : ''}">${variant ? 'Alternate ABC' : 'Original ABC'}</a>`).join('');
  const groups = Array.from({ length: 9 }, (_, i) => entries.slice(i * 50, (i + 1) * 50));
  const heading = (group) => `${group[0].number}–${group.at(-1).number}`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="description" content="Browse 1912 Psalter numbers 1–434 by title, tune, or Psalm reference. Open later additions 435–450 directly in the score viewer." />
  <link rel="canonical" href="https://oldpsalter.com/psalter-index.html" />
  <link rel="icon" href="/icons/hymnal-v1.svg" type="image/svg+xml" />
  <title>1912 Psalter Index and Later Additions | Old Psalter</title>
  <style>
    :root { color: #18352d; background: #f7f4eb; font-family: system-ui, sans-serif; }
    body { max-width: 52rem; margin: 0 auto; padding: 1.25rem; line-height: 1.65; }
    h1, h2 { font-family: Georgia, serif; line-height: 1.2; }
    a { color: #175c45; text-underline-offset: .2em; }
    nav ul { display: flex; flex-wrap: wrap; list-style: none; gap: .5rem 1rem; padding: 0; }
    .psalter-entry { margin: .45rem 0; }
    @media screen and (prefers-color-scheme: dark) {
      :root { color-scheme: dark; color: #f8edda; background: #27231f; }
      a { color: #f5dfbc; }
      a:focus-visible { outline: 3px solid #e6c68e; outline-offset: 4px; }
    }
    @media print { :root { color: #000; background: #fff; } }
  </style>
</head>
<body>
  <header><a href="/">Old Psalter viewer</a> · <a href="/about.html">Guide and source notes</a></header>
  <main>
    <h1>1912 Psalter index</h1>
    <p>Browse selections 1–434 in Old Psalter, a collection based on <cite>The Psalter</cite> (1912). Each number opens a page with tune and Psalm details and links to sheet music, practice playback, and printing. Later additions 435–450 are listed separately and open directly in the viewer.</p>
    <p>This index works without JavaScript. The sheet music viewer requires JavaScript.</p>
    ${approvedAbc.size ? '<p><a href="/abc/psalter-1912/index.json">Machine-readable ABC source index</a> for the original-edition transcriptions and verified alternate settings.</p>' : ''}
    <nav aria-label="Jump to a number range"><ul>
      ${groups.map(group => `<li><a href="#numbers-${group[0].number}">${heading(group)}</a></li>`).join('\n      ')}
      <li><a href="#numbers-435">Later additions 435–450</a></li>
    </ul></nav>
    ${groups.map(group => `<section aria-labelledby="numbers-${group[0].number}">
      <h2 id="numbers-${group[0].number}">Psalter numbers ${heading(group)}</h2>
      <ul>
        ${group.map(({ number, title, psalmNumber, tune }) => `<li class="psalter-entry"><a href="${sectionPath(number)}">Psalter ${number}: ${escape(displayTitle(number, title))}</a>${psalmNumber ? ` · Psalm ${psalmNumber}` : ''}${tune ? ` · Tune: ${escape(tune)}` : ''}${sourceLinks(number)}</li>`).join('\n')}
      </ul>
    </section>`).join('\n    ')}
    <section aria-labelledby="numbers-435">
      <h2 id="numbers-435">Later additions: Psalter numbers 435–450</h2>
      <p>These later settings are available in the interactive viewer. They do not have separate selection pages or archival ABC downloads in this index.</p>
      <ul>
        ${supplements.map(({ number, id, title }) => `<li><a href="/?book=psalter-1912&amp;number=${number}&amp;tune=${id}">Psalter ${number}: ${escape(displayTitle(number, title))}</a></li>`).join('\n        ')}
      </ul>
    </section>
  </main>
</body>
</html>
`;
}
