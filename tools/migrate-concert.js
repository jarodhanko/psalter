/* Imported by the generated worker. Never request a sample during install.
   Cache entries are usable independently; the reader checks the entire
   manifest before saying the bank is ready offline. */
self.addEventListener('install', event => {
  event.waitUntil(migrateConcert().catch(error => console.warn('Concert cache migration unavailable', error)));
});
async function migrateConcert() {
  const scope = self.registration.scope;
  const name = 'workbox-precache-v2-' + scope;
  if (!await caches.has(name)) return;
  const old = await caches.open(name);
  const base = new URL('soundfonts/FluidR3_Salamander_GM/acoustic_grand_piano-mp3/', scope);
  const keys = new Map();
  for (const key of await old.keys()) {
    if (!key.url.startsWith(base.href)) continue;
    const url = new URL(key.url);
    url.searchParams.delete('__WB_REVISION__');
    keys.set(url.href, key);
  }
  if (!keys.size) return;
  const dest = await caches.open('psalter-optional-instruments-v1');
  const files = /*CONCERT_FILES*/;
  for (const file of files) {
    const url = new URL(file.name + '.mp3', base).href;
    const key = keys.get(url);
    if (!key) continue;
    const response = await old.match(key);
    if (!response?.ok) continue;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== file.bytes) continue;
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    if (Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('') !== file.sha256) continue;
    await dest.put(url, new Response(bytes, {headers: {'Content-Type': 'audio/mpeg'}}));
  }
}
