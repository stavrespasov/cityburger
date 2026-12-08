import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import pg from 'pg'

export async function openStore(seed, options = {}) {
  if (options.databaseUrl) return openPostgres(seed, options.databaseUrl)
  const folder = resolve(options.dataDir || '.data')
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(resolve(folder, options.demo ? 'demo.sqlite' : 'restaurant.sqlite'))
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS cityburger_state (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS cityburger_media (id TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BLOB NOT NULL);
  `)
  db.prepare('INSERT OR IGNORE INTO cityburger_state VALUES (1, ?)').run(JSON.stringify(seed))
  const read = () => JSON.parse(db.prepare('SELECT body FROM cityburger_state WHERE id=1').get().body)
  return {
    read,
    change(update) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const state = read()
        const result = update(state)
        db.prepare('UPDATE cityburger_state SET body=? WHERE id=1').run(JSON.stringify(state))
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    putMedia(id, mime, bytes) {
      db.prepare('INSERT INTO cityburger_media VALUES (?, ?, ?)').run(id, mime, bytes)
    },
    media(id) {
      return db.prepare('SELECT mime, bytes FROM cityburger_media WHERE id=?').get(id)
    },
    close: () => db.close()
  }
}

async function openPostgres(seed, connectionString) {
  const pool = new pg.Pool({ connectionString, max: 5, connectionTimeoutMillis: 5000 })
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS cityburger_state (id INTEGER PRIMARY KEY CHECK(id=1), body JSONB NOT NULL);
      CREATE TABLE IF NOT EXISTS cityburger_media (id TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BYTEA NOT NULL);
    `)
    await pool.query('INSERT INTO cityburger_state VALUES (1, $1) ON CONFLICT DO NOTHING', [seed])
  } catch (error) {
    await pool.end()
    throw error
  }
  return {
    async read() {
      return (await pool.query('SELECT body FROM cityburger_state WHERE id=1')).rows[0].body
    },
    async change(update) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const state = (await client.query('SELECT body FROM cityburger_state WHERE id=1 FOR UPDATE')).rows[0].body
        const result = update(state)
        await client.query('UPDATE cityburger_state SET body=$1 WHERE id=1', [state])
        await client.query('COMMIT')
        return result
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
    },
    putMedia: (id, mime, bytes) => pool.query('INSERT INTO cityburger_media VALUES ($1, $2, $3)', [id, mime, bytes]),
    async media(id) {
      return (await pool.query('SELECT mime, bytes FROM cityburger_media WHERE id=$1', [id])).rows[0]
    },
    close: () => pool.end()
  }
}
