// Loaded into the generated service worker (vite.config.ts, workbox.importScripts).
// Shows LoveGarden notifications and opens the garden when one is tapped.
/* eslint-env serviceworker */

self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = { body: event.data ? event.data.text() : '' };
  }
  const title = typeof message.title === 'string' && message.title ? message.title : 'LoveGarden';
  event.waitUntil(self.registration.showNotification(title, {
    body: typeof message.body === 'string' ? message.body : '',
    // The same tag replaces the last notice of its kind, so a burst shows once.
    tag: typeof message.tag === 'string' ? message.tag : 'garden',
    renotify: true,
    icon: '/icons/icon-192.png',
    data: { url: typeof message.url === 'string' ? message.url : '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const origin = self.location.origin;
  let target = new URL('/', origin);
  try {
    const wanted = new URL(event.notification.data && event.notification.data.url || '/', origin);
    if (wanted.origin === origin) target = wanted;
  } catch { /* keep the garden's front page */ }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((client) => new URL(client.url).origin === origin);
    if (open) {
      await open.focus();
      open.postMessage({ type: 'lovegarden:open', url: target.pathname + target.search });
      return;
    }
    await self.clients.openWindow(target.href);
  })());
});
