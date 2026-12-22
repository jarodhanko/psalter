import { createHash } from 'node:crypto';
import banks from './src/features/viewer/optionalInstrumentManifest.json';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { previewDataPacking } from './tools/previewDataPacking.mjs';
import { VitePWA } from 'vite-plugin-pwa';

// A direct Vite build must apply the same dependency fixes as the release build.
for (const script of ['patch-abcjs.mjs', 'patch-workbox.mjs']) {
  execFileSync(process.execPath, [resolve(import.meta.dirname, 'tools', script)], {
    cwd: import.meta.dirname,
    stdio: 'inherit',
  });
}

execFileSync(process.execPath, [resolve(import.meta.dirname, 'tools', 'prepare-revised-preview.mjs'), '--prepare'], {
  cwd: import.meta.dirname, stdio: 'inherit',
});

// Also covers direct Vite invocations, which bypass npm lifecycle hooks.
const generateCanonicalPsalter = () => execFileSync(process.execPath, [fileURLToPath(new URL('./tools/generate-legacy-psalter-data.mjs', import.meta.url))], {
  cwd: import.meta.dirname,
  stdio: 'inherit',
});
generateCanonicalPsalter();

// Complete migration during install, before Workbox cleans the old precache on activation.
const migration = readFileSync(resolve(import.meta.dirname, 'tools/migrate-concert.js'), 'utf8')
  .replace('/*CONCERT_FILES*/', JSON.stringify(banks.acoustic_grand_piano.map(({name, bytes, sha256}) =>
    [name, bytes, Buffer.from(sha256, 'hex').toString('base64')])));
const migrationFile = 'concert-migration-' + createHash('sha256').update(migration).digest('hex').slice(0,16) + '.js';

const canonicalPsalterSource: Plugin = {
  name: 'canonical-psalter-source',
  configureServer(server) {
    const entrypoint = resolve(import.meta.dirname, 'src/psalter-abc.ts');
    const modules = resolve(import.meta.dirname, 'src/psalter-abc');
    server.watcher.add([entrypoint, modules]);
    let pending: ReturnType<typeof setTimeout> | undefined;
    const regenerate = (_event: string, changedPath: string) => {
      const path = resolve(changedPath);
      if (path !== entrypoint && !path.startsWith(`${modules}/`) && !path.startsWith(`${modules}\\`)) return;
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => {
        try {
          generateCanonicalPsalter();
          server.moduleGraph.invalidateAll();
          server.ws.send({ type: 'full-reload' });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          server.config.logger.error(message);
          server.ws.send({ type: 'error', err: { message, stack: '' } });
        }
      }, 50);
    };
    server.watcher.on('all', regenerate);
    server.httpServer?.once('close', () => {
      if (pending) clearTimeout(pending);
      server.watcher.off('all', regenerate);
    });
  },
};

const packageVersion = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;
const buildCommit = (() => {
  const ciCommit = process.env.GITHUB_SHA;
  if (ciCommit && /^[a-f0-9]{40}$/i.test(ciCommit)) return ciCommit.slice(0, 7);
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { cwd: import.meta.dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return 'local'; }
})();

export default defineConfig({
  // These values travel with this JS bundle, including when it is served offline.
  define: {
    __APP_VERSION__: JSON.stringify(packageVersion),
    __APP_BUILD__: JSON.stringify(buildCommit),
  },
  plugins: [
    canonicalPsalterSource,
    {
      name: 'preload-explicit-1912-score-viewer',
      transformIndexHtml: {
        order: 'post',
        handler(_html, { bundle, path }) {
          if (path !== '/index.html') return;
          const viewer = Object.values(bundle ?? {}).find(
            (chunk) => chunk.type === 'chunk' &&
              chunk.facadeModuleId?.replaceAll('\\', '/').endsWith('/src/features/viewer/ScoreViewer.tsx'),
          );
          if (!viewer || viewer.type !== 'chunk') return;
          // Bare home and numbered 1912 links were measured; other books keep the
          // original loading order and can fetch their own catalog first.
          return [{
            tag: 'script',
            injectTo: 'head',
            children: `{const params=new URLSearchParams(location.search);if(location.pathname==="/"&&
              (!params.has("number")||/^[0-9]+$/.test(params.get("number")??""))&&[null,"psalter-1912"].includes(params.get("book"))){
                const link=document.createElement("link");link.rel="modulepreload";
                link.crossOrigin="anonymous";link.fetchPriority="low";
                link.href=${JSON.stringify('/' + viewer.fileName)};document.head.append(link);
              }}`,
          }];
        },
      },
    },
    { name: 'concert-precache-migration', apply: 'build', generateBundle() {
      this.emitFile({ type: 'asset', fileName: migrationFile, source: migration });
    } },
    previewDataPacking(),
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/hymnal-v1-apple-180.png'],
      manifest: {
        name: 'The Psalter',
        short_name: 'Psalter',
        description: 'Search, read, transpose, and hear the complete Psalter.',
        // The OS splash has one static color; matching the icon's binding makes its tile disappear.
        theme_color: '#642a35',
        background_color: '#642a35',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icons/hymnal-v1.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icons/hymnal-v1-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/hymnal-v1-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/hymnal-v1-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/hymnal-v1-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        importScripts: [migrationFile],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,mp3,txt}', 'preview-renderer/packs-v10/*.bin', 'preview-renderer/revised-v1/*.bin'],
        globIgnores: [migrationFile, '**/glasses/**', '**/glasses-*.*', '**/soundfonts/FluidR3_Salamander_GM/**', '**/psalter/**', '**/topics/**', '**/abc/**','**/soundfonts/optional-v1/**', '**/psalter-icon.svg', '**/psalter-icon-192.png', '**/psalter-icon-512.png', '**/icons/hymnal-v1*'],
        // Give Workbox the same content digest that the reader checks. This lets
        // it repair a missing proof on reconnect and reject corrupt installations.
        manifestTransforms: [async entries => ({
          manifest: entries.map(entry => {
            const digest = /^preview-renderer\/(?:packs-v10|revised-v1)\/([a-f0-9]{64})\.bin$/.exec(entry.url)?.[1];
            return digest ? { ...entry, integrity: 'sha256-' + Buffer.from(digest, 'hex').toString('base64') } : entry;
          }),
          warnings: [],
        })],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/glasses(?:[/?]|$)/, /^\/psalter(?:[/?]|$)/, /^\/topics(?:[/?]|$)/, /^\/abc(?:[/?]|$)/, /^\/(?:about|psalter-index)\.html(?:\?|$)/],
      },
    }),
    {
      name: 'glasses-web-app-html',
      enforce: 'post',
      transformIndexHtml: {
        order: 'post',
        handler(html, { path }) {
          if (!path.startsWith('/glasses')) return;
          return html
            .replace(/<link\b[^>]*rel=["']manifest["'][^>]*>/gi, '')
            .replace(/<script\b[^>]*id=["']vite-plugin-pwa:register-sw["'][^>]*>[\s\S]*?<\/script>/gi, '');
        },
      },
    },
  ],
  // Build validation follows emitted imports instead of one chunk filename.
  build: {
    manifest: true,
    rolldownOptions: {
      input: { index: resolve(import.meta.dirname, 'index.html'), glasses: resolve(import.meta.dirname, 'glasses/index.html') },
      output: {
        entryFileNames: chunk => chunk.name === 'glasses' ? 'glasses/assets/[name]-[hash].js' : 'assets/[name]-[hash].js',
        chunkFileNames: chunk => chunk.facadeModuleId?.replaceAll('\\', '/').includes('/src/features/glasses/')
          ? 'glasses/assets/[name]-[hash].js' : 'assets/[name]-[hash].js',
        assetFileNames: asset => asset.names.includes('glasses.css') ? 'glasses/assets/[name]-[hash][extname]' : 'assets/[name]-[hash][extname]',
      },
    },
  },
  server: {
    watch: {
      ignored: ['**/temp/**', '**/transcriptions/**', '**/psalter-work/**', '**/reference/**'],
    },
  },
});
