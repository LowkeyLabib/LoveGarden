// Temporary offline switch: the site is taken down. Drop cached copies and let every request hit the (404) network.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())await caches.delete(k);
 await self.clients.claim();
 for(const c of await self.clients.matchAll({type:'window'}))c.navigate(c.url).catch(()=>{});
})()));
try{importScripts('/push-sw.js');}catch{}
