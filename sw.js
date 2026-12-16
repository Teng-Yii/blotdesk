// One public, content-verified application per release. Never cache a file from the editor.
const home = self.registration.scope
const revision = '816e461a8f2db944550dfd0ff068c599cdcac14a288140ecace38c1ca18f227e'
const prefix = 'blotdesk-release-' + new URL(home).pathname + '-'
const name14 = prefix + revision

async function verified(response) {
  if (!response || response.status !== 200 || response.redirected ||
      !/^text\/html\b/i.test(response.headers.get('content-type') || '')) return false
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer())
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('') === revision
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // The initial navigation just downloaded the entire app. Do not redownload it on installation.
    let doc = await fetch(home, {mode:'same-origin', cache:'only-if-cached'}).catch(() => null)
    if (!await verified(doc)) {
      if (!self.registration.active) throw Error('No matching local page')
      // Only a worker update needs a fresh copy when the old document is cached.
      doc = await fetch(home, {mode:'same-origin',cache:'reload'})
      if (!await verified(doc)) throw Error('Deployment not synchronized')
    }
    const cache = await caches.open(name14)
    await cache.put(home, doc)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== name14).map(k => caches.delete(k)))
  })())
})

async function openPage(request) {
  const cached = await caches.match(home,{cacheName:name14}).catch(() => null)
  if (!await verified(cached).catch(() => false)) return fetch(request)
  if (request.cache === 'reload' || request.cache === 'no-cache') {
    // Explicit refresh can pick up a newly published version without replacing ongoing work.
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 3500)
    try {
      const fresh = await fetch(request,{signal:ctrl.signal})
      if (fresh.ok) return fresh
    } catch (_) { /* offline */ }
    finally { clearTimeout(timer) }
  }
  return cached
}

self.addEventListener('fetch', event => {
  const r = event.request
  if (r.method === 'GET' && r.mode === 'navigate' && r.url === home)
    event.respondWith(openPage(r))
})
