import { makeApp } from '../server/index.js'

let appReady

function getApp() {
  const databaseUrl = process.env.CITYBURGER_DATABASE_URL || process.env.POSTGRES_URL
  const ownerPassword = process.env.CITYBURGER_OWNER_PASSWORD
  const origin = process.env.CITYBURGER_ORIGIN
  const preview = !databaseUrl || !ownerPassword || !origin
  appReady ??= makeApp({ apiOnly: true, demo: false, dev: false, preview, databaseUrl, ownerPassword, origin })
    .catch(error => {
      appReady = undefined
      throw error
    })
  return appReady
}

export default async function dispatch(req, res) {
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname === '/api/dispatch') {
    const route = url.searchParams.get('__cityburgerRoute')
    if (!route || route.split('/').some(part => !/^[\w-]+$/.test(part))) {
      res.statusCode = 404
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: 'API route not found.' }))
      return
    }
    url.pathname = '/api/' + route
  }
  url.searchParams.delete('__cityburgerRoute')
  req.url = url.pathname + url.search

  try {
    const { app } = await getApp()
    app(req, res)
  } catch {
    res.statusCode = 503
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify({ error: 'Cityburger trenutno ni dosegljiv.' }))
  }
}
