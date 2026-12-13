// Retire caches from the former competition when browsers reconnect.
self.addEventListener("install",e=>e.waitUntil(self.skipWaiting()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{
 await Promise.all(["topten-pages-v1","topten-assets"].map(name=>caches.delete(name)));
 await self.registration.unregister();
})()));
