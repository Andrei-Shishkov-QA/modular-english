import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

// Канал выкладки (ADR-0022): VITE_CHANNEL=beta — бета по адресу /beta/, своя метка версии.
const beta = process.env['VITE_CHANNEL'] === 'beta';
const sha = (process.env['GITHUB_SHA'] ?? 'local').slice(0, 7);
const version = beta ? `${pkg.version}-beta.${sha}` : pkg.version;

const src = (p: string) => fileURLToPath(new URL(`./src/${p}`, import.meta.url));

export default defineConfig({
  // Относительный base: сайт живёт в подпапке GitHub Pages (/modular-english/),
  // а маршруты у нас hash (#/...), поэтому так работает и локально, и на Pages.
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  resolve: {
    alias: {
      '@app': src('app'),
      '@core': src('core'),
      '@ports': src('services/ports'),
      '@services': src('services'),
      '@modules': src('modules'),
      '@ui': src('ui'),
      '@shared': src('shared'),
    },
  },
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icons/apple-touch-icon.png', 'icons/favicon.svg'],
      manifest: {
        id: './',
        name: beta ? 'Модульный английский (бета)' : 'Модульный английский',
        short_name: beta ? 'Английский β' : 'Английский',
        description: 'Тренажёр английских конструкций до автоматизма',
        lang: 'ru',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f6f6f4',
        theme_color: '#f6f6f4',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,png,svg,webmanifest,json}'],
        navigateFallback: 'index.html',
        // Бета живёт в /beta/ со своим service worker — основной не должен её подменять.
        navigateFallbackDenylist: [/\/beta\//],
        cleanupOutdatedCaches: true,
        // Записи фраз (ADR-0018) не входят в установку: скачиваются, когда фраза впервые
        // звучит, и дальше играют без интернета.
        globIgnores: ['audio/**/*.mp3'],
        runtimeCaching: [
          {
            urlPattern: /\/audio\/[^/]+\/manifest\.json$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'phrase-audio-list' },
          },
          {
            urlPattern: /\/audio\/.+\.mp3$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'phrase-audio',
              expiration: { maxEntries: 20000 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        // Новая версия включается сразу после скачивания, а не ждёт, пока закроют
        // все окна приложения (на iPhone их почти никогда не закрывают). Страница
        // после этого перезагружается сама (registerType: 'autoUpdate').
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
      include: ['src/core/**', 'src/modules/*/engine/**'],
      exclude: ['**/*.test.*'],
      thresholds: { lines: 90, branches: 85 },
    },
  },
});
