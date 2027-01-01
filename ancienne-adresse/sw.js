// Remplace le service worker de l'ancien Carnet, qui gardait l'application en cache :
// vide ce cache, se retire, puis recharge les pages ouvertes. Doit garder ce nom et cet emplacement.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  // Les caches sont communs à tous les sites de cette origine : ne toucher qu'à ceux de Carnet.
  for (const k of await caches.keys()) if (k.includes(self.registration.scope)) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) await c.navigate(c.url).catch(() => { /* page fermée */ });
})()));
