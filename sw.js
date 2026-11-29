'use strict';

// Change this value whenever a deploy changes a cached shell file.
const CACHE_VERSION = 'stage-4.20';
const APP_SCOPE = new URL(self.registration.scope);
const CACHE_PREFIX = `mini-ledger:${APP_SCOPE.pathname}:shell:`;
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

// Include every runtime module needed by the current shell.
const SHELL_PATHS = [
  './',
  './index.html',
  './styles.css',
  './assets/fonts/golos-text.woff2',
  './assets/fonts/jetbrains-mono.woff2',
  './manifest.json',
  './js/app.js',
  './js/ozon-ocr.js',
  './js/notes-import.js',
  './js/quick-tiles.js',
  './js/filters.js',
  './js/micro.js',
  './js/ledger-actions.js',
  './js/screens.js',
  './js/insights.js',
  './js/backup.js',
  './js/money.js',
  './js/storage.js',
  './js/budget.js',
  './js/dates.js',
  './js/recurrence.js',
  './js/motion.js',
  './js/sound.js',
  './js/sheet.js',
  './js/pwa.js',
  './assets/icons/app.svg',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/maskable-512.png'
];
const SHELL_URLS = SHELL_PATHS.map((path) => new URL(path, APP_SCOPE).href);
const SHELL_SET = new Set(SHELL_URLS);
const INDEX_URL = new URL('./index.html', APP_SCOPE).href;

function isInScope(url) {
  return url.origin === APP_SCOPE.origin && url.pathname.startsWith(APP_SCOPE.pathname);
}

function sendReply(event, payload) {
  event.ports[0]?.postMessage(payload);
}

self.addEventListener('install', (event) => {
  // addAll is atomic: a failed download cannot produce a ready partial shell.
  // The worker waits after installing; no unconditional skipWaiting here.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(SHELL_URLS.map((url) => new Request(url, { cache: 'reload' })));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (!event.data || typeof event.data.type !== 'string') return;
  if (!event.source?.url || !isInScope(new URL(event.source.url))) return;

  if (event.data.type === 'GET_SHELL_STATUS') {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE_NAME);
      const matches = await Promise.all(SHELL_URLS.map((url) => cache.match(url)));
      sendReply(event, {
        type: 'SHELL_STATUS',
        ready: matches.every(Boolean),
        version: CACHE_VERSION
      });
    })());
    return;
  }

  if (event.data.type === 'ACTIVATE_UPDATE') {
    event.waitUntil((async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const appClients = clients.filter((client) => isInScope(new URL(client.url)));
      // Other tabs may contain session-only data or unsaved forms.
      if (appClients.length > 1) {
        sendReply(event, { accepted: false, reason: 'other-tabs' });
        return;
      }
      sendReply(event, { accepted: true });
      await self.skipWaiting();
    })());
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!isInScope(url)) return;

  if (request.mode === 'navigate') {
    // Keep HTML and its ES modules from the same active shell version.
    // Hash routes never produce separate server paths.
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const shell = await cache.match(INDEX_URL);
      if (shell) return shell;
      try {
        return await fetch(request);
      } catch {
        return new Response(
          '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mini Ledger</title><body><h1>Нужен первый запуск с интернетом</h1><p>Подключитесь к сети и откройте Mini Ledger ещё раз.</p></body></html>',
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
    })());
    return;
  }

  url.hash = '';
  if (!SHELL_SET.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const response = await cache.match(url.href);
    return response || fetch(request);
  })());
});
