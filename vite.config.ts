import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      'lightweight-charts': resolve(
        root,
        'vendor/lightweight-charts@5.3.0/lightweight-charts.standalone.production.mjs',
      ),
    },
  },
  plugins: [
    {
      name: 'version-json',
      closeBundle() {
        const dir = resolve(root, 'site/assets');
        try {
          const files = readdirSync(dir);
          const js = files.find((f) => /^index-.*\.js$/.test(f));
          const css = files.find((f) => /^index-.*\.css$/.test(f));
          const panel = files.find((f) => /^panel-.*\.js$/.test(f));
          const xappBoot = files.find((f) => /^xapp-boot-.*\.js$/.test(f));
          const font = files.find((f) => /JetBrainsMono.*\.woff2$/.test(f));
          if (!js) return;
          writeFileSync(resolve(root, 'site/version.json'), `${JSON.stringify({ js, css, t: Date.now() })}\n`);
          const htmlPath = resolve(root, 'site/index.html');
          let html = readFileSync(htmlPath, 'utf8');
          const preloads = [panel, xappBoot]
            .filter((file): file is string => Boolean(file))
            .map((file) => `<link rel="modulepreload" crossorigin href="./assets/${file}">`)
            .join('');
          if (preloads) html = html.replace('<head>', `<head>${preloads}`);
          if (css) {
            const cssText = readFileSync(resolve(dir, css), 'utf8')
              .replace(/url\(\.\//g, 'url(./assets/')
              .replace(/<\/style/gi, '<\\/style');
            html = html.replace(
              /<link rel="stylesheet"[^>]*href="\.\/assets\/index-[^"]+\.css">/,
              `<style>${cssText}</style>`,
            );
          }
          writeFileSync(htmlPath, html);
          const precache = ['./index.html', `./assets/${js}`, panel && `./assets/${panel}`, xappBoot && `./assets/${xappBoot}`, font && `./assets/${font}`]
            .filter((item): item is string => Boolean(item));
          const swPath = resolve(root, 'site/sw.js');
          const sw = readFileSync(swPath, 'utf8').replace('const PRECACHE = [];', `const PRECACHE = ${JSON.stringify(precache)};`);
          writeFileSync(swPath, sw);
        } catch {
          /* preview without a prior build */
        }
      },
    },
  ],
  build: {
    outDir: 'site',
    emptyOutDir: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
