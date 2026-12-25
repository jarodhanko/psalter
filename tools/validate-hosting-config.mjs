import { topicPagePaths } from './render-topics-pages.mjs';
import { sectionPath } from './render-psalter-pages.mjs';
import { approvedAbc } from './render-approved-abc.mjs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const preview = JSON.parse(await read('firebase.json'));
const production = JSON.parse(await read('firebase.production.json'));
const previewRobots = {
  source: '**',
  headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
};
assert.deepEqual(preview.hosting?.headers?.[0], previewRobots, 'preview must protect every response with noindex, nofollow');

// A Hosting clone preserves the source version's headers. Production must use
// a separate version of the same frozen app bytes, not the preview's config.
const indexablePreview = structuredClone(preview);
indexablePreview.hosting.headers.shift();
assert.deepEqual(production, indexablePreview, 'production may differ only by omitting the preview robots header');

for (const [name, config] of Object.entries({ preview, production })) {
  const hosting = config.hosting;
  assert.equal(hosting?.public, 'dist', `${name}: Firebase Hosting must publish only dist/`);
  assert.equal(hosting.rewrites?.length, 2);
  assert.deepEqual(hosting.rewrites[0], { source: '/glasses{,/}', destination: '/glasses/index.html' });
  assert.equal(hosting.rewrites[1].destination, '/index.html');
  const fallback = new RegExp(hosting.rewrites[1].regex);
  for (const path of ['/', '/deep/link', '/about.html', '/ab', '/abcde', '/psalter-old']) assert.ok(fallback.test(path));
  for (const path of ['/abc', '/abc/', '/abc/psalter-1912/253.abc', '/abc/psalter-1912/foo', '/abc/foo', '/psalter', '/psalter/', '/psalter/203/', '/psalter/999/']) assert.ok(!fallback.test(path));
  assert.deepEqual(hosting.redirects, [{ source: '/psalter{,/}', destination: '/psalter-index.html', type: 301 }]);
  function header(source, key) {
    return hosting.headers?.flatMap((rule) => rule.source === source ? rule.headers : [])
      .filter((entry) => entry.key.toLowerCase() === key.toLowerCase()).map((entry) => entry.value);
  }
  // Firebase matches the original request path before applying a rewrite.
  // /index.html alone does not cover / or a ?number=... deep link.
  for (const route of ['/', '/index.html', '/sw.js', '/manifest.webmanifest']) {
    assert.deepEqual(header(route, 'Cache-Control'), ['no-cache'], `${name}: ${route} must revalidate`);
  }
  assert.deepEqual(header('/abc/psalter-1912/index.json', 'Cache-Control'), ['no-cache']);
  assert.deepEqual(header('/abc/psalter-1912/*.abc', 'Content-Type'), ['text/vnd.abc; charset=utf-8']);
  assert.deepEqual(header('/abc/psalter-1912/*.abc', 'Cache-Control'), ['no-cache']);
  for (const route of ['/assets/**', '/soundfonts/**']) {
    assert.deepEqual(header(route, 'Cache-Control'), ['public,max-age=31536000,immutable'], `${name}: ${route} must be immutable`);
  }
}

assert.ok(!production.hosting.headers.some((rule) => rule.headers.some((entry) =>
  entry.key.toLowerCase() === 'x-robots-tag' && /\b(?:noindex|nofollow|none)\b/i.test(entry.value))),
'production must not send a blocking robots header');

const landingPages = [
  ['index.html', 'https://oldpsalter.com/', '1912 Psalter Online: Sheet Music & Part Playback | Old Psalter'],
  ['public/about.html', 'https://oldpsalter.com/about.html', 'Psalm Singing Guide: The 1912 Psalter Online | Old Psalter'],
  ['public/psalter-index.html', 'https://oldpsalter.com/psalter-index.html', '1912 Psalter Index and Later Additions | Old Psalter'],
];
for (const [path, canonical, title] of landingPages) {
  const html = new JSDOM(await read(path)).window.document;
  for (const meta of html.querySelectorAll('meta[name]')) {
    if (/^(?:robots|googlebot|bingbot)$/i.test(meta.getAttribute('name'))) {
      assert.doesNotMatch(meta.getAttribute('content') ?? '', /\b(?:noindex|nofollow|none)\b/i, `${path}: shared HTML must not block production indexing`);
    }
  }
  assert.equal(html.querySelectorAll('link[rel="canonical"]').length, 1, `${path}: one canonical URL is required`);
  assert.equal(html.querySelector('link[rel="canonical"]').getAttribute('href'), canonical);
  assert.equal(html.title, title);
  assert.ok(html.querySelector('meta[name="description"]')?.getAttribute('content')?.length > 40, `${path}: provide a factual search description`);
}

const robots = await read('public/robots.txt');
assert.match(robots, /^User-agent: \*$/m, 'robots.txt must include the general crawler group');
assert.doesNotMatch(robots, /^Disallow:[ \t]*\S+/m, 'robots.txt must not disallow crawling');
assert.match(robots, /^Sitemap: https:\/\/oldpsalter\.com\/sitemap\.xml$/m, 'robots.txt must advertise the canonical sitemap');
const topicPaths = await topicPagePaths();
for (const path of topicPaths) {
  const doc = new JSDOM(await read(`public${path}index.html`)).window.document;
  assert.equal(doc.querySelector('link[rel="canonical"]')?.getAttribute('href'), 'https://oldpsalter.com' + path);
  assert.equal(doc.querySelectorAll('script').length, 0, `${path} has usable static text`);
  assert.ok(doc.querySelector('main h1')?.textContent.trim());
  assert.ok(doc.querySelectorAll('main li a').length);
  assert.ok([...doc.querySelectorAll('main li a')].every(a => /^\/topics\/[a-z]+\/$|^\/psalter\/\d+\/$|^\/\?number=/.test(a.getAttribute('href'))));
}
const sitemap = new JSDOM(await read('public/sitemap.xml'), { contentType: 'application/xml' }).window.document;
assert.equal(sitemap.documentElement.namespaceURI, 'http://www.sitemaps.org/schemas/sitemap/0.9');
assert.equal(sitemap.documentElement.localName, 'urlset');
assert.deepEqual([...sitemap.querySelectorAll('loc')].map((loc) => loc.textContent), [
  ...landingPages.map((page) => page[1]),
  ...Array.from({ length: 434 }, (_, i) => 'https://oldpsalter.com' + sectionPath(i + 1)),
  ...topicPaths.map(path => 'https://oldpsalter.com' + path),
], 'sitemap lists canonical static pages, not query-state viewer URLs');

const homepage = new JSDOM(await read('index.html')).window.document;
const discovery = homepage.querySelector('.psalter-discovery');
assert.ok(discovery?.textContent.includes('metrical psalms'), 'Home must have useful static copy');
for (const path of ['/psalter-index.html', '/about.html']) {
  assert.ok(discovery.querySelector(`a[href="${path}"]`), `Home discovery links to ${path} even without script execution`);
}
const website = JSON.parse(homepage.querySelector('script[type="application/ld+json"]').textContent);
assert.equal(website['@type'], 'WebSite');
assert.equal(website.url, 'https://oldpsalter.com/');
const index = new JSDOM(await read('public/psalter-index.html')).window.document;
assert.equal(index.scripts.length, 0, 'The number index must not need JavaScript');
const scoreLinks = [...index.querySelectorAll('.psalter-entry a:not(.source-abc)')];
assert.equal(scoreLinks.length, 434);
for (const [i, link] of scoreLinks.entries()) {
  const number = i + 1;
  const path = sectionPath(number);
  assert.equal(link.getAttribute('href'), path);
  assert.match(link.textContent, new RegExp(`^Psalter ${number}: .+`));
  const { window } = new JSDOM(await read(`public${path}index.html`));
  const page = window.document;
  assert.equal(page.scripts.length, 0, `#${number}: landing page must work without JavaScript`);
  assert.equal(page.title, `${link.textContent} | Old Psalter`);
  assert.equal(page.querySelector('h1').textContent, link.textContent);
  assert.equal(page.querySelectorAll('link[rel="canonical"]').length, 1);
  assert.equal(page.querySelector('link[rel="canonical"]').getAttribute('href'), 'https://oldpsalter.com' + path);
  assert.equal(page.querySelector('meta[property="og:url"]').content, 'https://oldpsalter.com' + path);
  assert.ok(page.querySelector('meta[name="description"]').content.startsWith(link.textContent));
  assert.ok(page.querySelector(`a[href="/?book=psalter-1912&number=${number}&tune=psalter${number}"]`), `#${number}: preserve the existing viewer route`);
  const actual = [...page.querySelectorAll('a.source-abc')].map(a => a.getAttribute('href')).sort();
  const expected = approvedAbc.filter(row => row.number === number).map(row => `/abc/psalter-1912/${row.slug}.abc`).sort();
  assert.deepEqual(actual, expected, `#${number}: only reviewed ABC files may be exposed`);
  window.close();
}
const supplements = index.querySelector('section[aria-labelledby="numbers-435"]');
assert.ok(supplements, 'Later viewer-only settings must be a separate section');
assert.ok(index.querySelector('nav a[href="#numbers-435"]'), 'Later settings must have an index shortcut');
const supplementLinks = [...supplements.querySelectorAll('a')];
assert.equal(supplementLinks.length, 16);
for (const [i, link] of supplementLinks.entries()) {
  const number = 435 + i;
  assert.equal(link.getAttribute('href'), `/?book=psalter-1912&number=${number}&tune=psalter${number}`);
  assert.match(link.textContent, new RegExp(`^Psalter ${number}: .+`));
}
assert.equal(scoreLinks[218].textContent, 'Psalter 219: Restoration and Revival');
assert.match(scoreLinks[432].textContent, /Lord.s Prayer/i);
for (const link of index.querySelectorAll('nav a')) assert.ok(index.getElementById(link.hash.slice(1)));
const staticDir = 'public/abc/psalter-1912';
const manifest = JSON.parse(await read(`${staticDir}/index.json`));
assert.equal(manifest.schemaVersion, 1);
assert.equal(manifest.collection, 'psalter-1912');
assert.deepEqual(manifest.sourceFiles.map(({ number, id, sourceSha256 }) => ({ number, id, sourceSha256 })),
  approvedAbc.map(({ number, id, sourceSha256 }) => ({ number, id, sourceSha256 })));
assert.deepEqual((await readdir(staticDir)).sort(), ['index.json', ...approvedAbc.map(({ slug }) => `${slug}.abc`)].sort());
const abcLinks = [...index.querySelectorAll('a.source-abc')];
assert.deepEqual(abcLinks.map(link => link.getAttribute('href')),
  approvedAbc.map(({ slug }) => `/abc/psalter-1912/${slug}.abc`));
for (const { slug, sourceSha256 } of approvedAbc) {
  const body = await read(`${staticDir}/${slug}.abc`);
  assert.equal(createHash('sha256').update(body).digest('hex'), sourceSha256);
}
const llms = await read('public/llms.txt');
for (const [, url] of landingPages) assert.ok(llms.includes(`(${url})`), `Agent reference links to ${url}`);

console.log('Hosting and discovery: preview noindex, indexable production, identical cache/rewrite settings, canonical metadata, robots.txt, and landing-page sitemap verified.');
