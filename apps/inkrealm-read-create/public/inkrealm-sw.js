// v2: scripts, styles and pages are fetched from the network first so a new
// publish is never hidden behind a cached bundle. The cache is only an offline fallback.
const CACHE='inkrealm-shell-v2';
const SHELL=['/offline.html','/manifest.webmanifest','/inkrealm-icon.svg'];
const MAX_CACHE_ENTRIES=150;
async function putBounded(request,response){
 const cache=await caches.open(CACHE);
 await cache.put(request,response);
 const keys=await cache.keys();
 const overflow=keys.length-MAX_CACHE_ENTRIES;
 if(overflow>0)await Promise.all(keys.slice(0,overflow).map(key=>cache.delete(key)));
}
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('inkrealm-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
const networkFirst=(request,fallback)=>fetch(request).then(response=>{if(response.ok){const copy=response.clone();void putBounded(request,copy);}return response;}).catch(async()=>(await caches.match(request))||(fallback?await fallback():Response.error()));
self.addEventListener('fetch',event=>{
 const request=event.request;if(request.method!=='GET')return;
 const url=new URL(request.url);if(url.origin!==self.location.origin)return;
 if(/^\/(api|_server|_serverFn|_zite|__zite|rpc|trpc|auth|uploads)(\/|$)/.test(url.pathname))return;
 if(request.mode==='navigate'){
  event.respondWith(networkFirst(request,async()=>(await caches.match('/'))||(await caches.match('/offline.html'))));
  return;
 }
 if(/\.(?:js|css|svg|png|webp|jpg|jpeg|woff2?|ttf|ico)$/.test(url.pathname)||url.pathname==='/manifest.webmanifest'){
  event.respondWith(networkFirst(request));
 }
});
