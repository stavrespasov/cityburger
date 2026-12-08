import express from 'express'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { makeApi } from './api.js'
import { seedState } from './domain.js'
import { openStore } from './store.js'

export async function makeApp(options = {}) {
  const preview = options.preview === true
  const demo = !preview && (options.demo ?? process.env.CITYBURGER_DEMO === '1')
  const dev = options.dev ?? process.argv.includes('--dev')
  const ownerPassword = options.ownerPassword ?? process.env.CITYBURGER_OWNER_PASSWORD
  const origin = options.origin ?? process.env.CITYBURGER_ORIGIN
  const databaseUrl = demo ? undefined : options.databaseUrl ?? process.env.CITYBURGER_DATABASE_URL
  const dataDir = options.dataDir ?? process.env.CITYBURGER_DATA_DIR
  if (!demo && !preview && (!ownerPassword || ownerPassword.length < 12)) throw new Error('Set CITYBURGER_OWNER_PASSWORD to at least 12 characters.')
  if (!demo && !preview && !origin?.startsWith('https://')) throw new Error('Set CITYBURGER_ORIGIN to the HTTPS public origin.')
  if (!demo && !preview && !databaseUrl && !dataDir) throw new Error('Set CITYBURGER_DATABASE_URL or a durable CITYBURGER_DATA_DIR.')
  const intake = {
    bookings: process.env.CITYBURGER_ALLOW_BOOKINGS === '1',
    ordering: process.env.CITYBURGER_ALLOW_ORDERING === '1',
    catering: process.env.CITYBURGER_ALLOW_CATERING === '1'
  }
  const email = !demo && !preview && process.env.RESEND_API_KEY && process.env.CITYBURGER_EMAIL_FROM
    ? { key: process.env.RESEND_API_KEY, from: process.env.CITYBURGER_EMAIL_FROM } : null
  const seed = seedState({ demo, ownerPassword: preview ? undefined : ownerPassword })
  const store = preview ? { read: () => seed } : await openStore(seed, { databaseUrl, dataDir, demo })
  const app = express()
  const server = createServer(app)
  app.disable('x-powered-by')
  if (process.env.CITYBURGER_TRUST_PROXY) app.set('trust proxy', process.env.CITYBURGER_TRUST_PROXY)
  app.use((_, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
    })
    if (!dev) res.set('Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")
    if (!demo) res.set('Strict-Transport-Security', 'max-age=31536000')
    next()
  })
  app.use('/api', makeApi(store, { demo, origin, intake, email, preview }))
  let vite
  if (!options.apiOnly && dev) {
    const { createServer: createVite } = await import('vite')
    vite = await createVite({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' })
    app.use(vite.middlewares)
  } else if (!options.apiOnly) {
    const root = resolve('dist')
    app.use(express.static(root))
    app.get(/^(?!.*\.).*$/, (_, res) => res.sendFile(resolve(root, 'index.html')))
  }
  return { app, server, close: async () => { await vite?.close(); await store.close?.() }, store }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { server, close } = await makeApp()
  const port = Number(process.env.PORT || 3000)
  server.listen(port, process.env.HOST || '0.0.0.0', () => console.log('Cityburger listening on port ' + port))
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(async () => { await close(); process.exit(0) }))
}
