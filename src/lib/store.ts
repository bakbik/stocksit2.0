// Snapshot storage. One row per refresh, holding the whole scraped index as JSON.
// - Postgres when DATABASE_URL is a postgres URL (production on Vercel).
//   Uses its own table, so tables from the old app are left untouched.
// - Local JSON files in .data/snapshots otherwise (development).
import { promises as fs } from 'fs'
import path from 'path'
import postgres from 'postgres'
import type { Experiment } from './experiment'
import type { Snapshot } from './types'

const isPg = (u?: string) => !!u && /^postgres(ql)?:\/\//.test(u)
// Vercel's Postgres integrations set DATABASE_URL and/or POSTGRES_URL
const url = [process.env.DATABASE_URL, process.env.POSTGRES_URL].find(isPg) ?? ''
const usePg = url !== ''
const DIR = path.join(process.cwd(), '.data', 'snapshots')
const EXPERIMENT_FILE = path.join(process.cwd(), '.data', 'experiment.json')

let sql: postgres.Sql | null = null
let ready: Promise<unknown> | null = null

function db() {
  if (!sql) {
    sql = postgres(url, { max: 1, idle_timeout: 20, prepare: false })
    ready = sql`
      CREATE TABLE IF NOT EXISTS yeter_snapshots (
        id SERIAL PRIMARY KEY,
        taken_at TIMESTAMPTZ NOT NULL UNIQUE,
        data JSONB NOT NULL
      )`
  }
  return { sql, ready: ready! }
}

export async function saveSnapshot(snap: Snapshot): Promise<void> {
  if (usePg) {
    const { sql, ready } = db()
    await ready
    await sql`INSERT INTO yeter_snapshots (taken_at, data) VALUES (${snap.takenAt}, ${sql.json(snap as never)})`
    // ~400KB per snapshot: keep 180 days of history
    await sql`DELETE FROM yeter_snapshots WHERE taken_at < now() - interval '180 days'`
    return
  }
  await fs.mkdir(DIR, { recursive: true })
  await fs.writeFile(path.join(DIR, snap.takenAt.replace(/:/g, '-') + '.json'), JSON.stringify(snap))
}

/** Timestamps of stored snapshots, newest first. */
export async function listSnapshots(limit = 60): Promise<string[]> {
  if (usePg) {
    const { sql, ready } = db()
    await ready
    const rows = await sql<{ taken_at: Date }[]>`
      SELECT taken_at FROM yeter_snapshots ORDER BY taken_at DESC LIMIT ${limit}`
    return rows.map((r) => r.taken_at.toISOString())
  }
  try {
    const files = await fs.readdir(DIR)
    return files
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.slice(0, -5).replace(/T(\d\d)-(\d\d)-(\d\d)/, 'T$1:$2:$3'))
      .sort()
      .reverse()
      .slice(0, limit)
  } catch {
    return []
  }
}

/** A snapshot by timestamp, or the latest one when `takenAt` is omitted. */
export async function getSnapshot(takenAt?: string): Promise<Snapshot | null> {
  if (usePg) {
    const { sql, ready } = db()
    await ready
    const rows = takenAt
      ? await sql<{ data: Snapshot }[]>`SELECT data FROM yeter_snapshots WHERE taken_at = ${takenAt}`
      : await sql<{ data: Snapshot }[]>`SELECT data FROM yeter_snapshots ORDER BY taken_at DESC LIMIT 1`
    return rows[0]?.data ?? null
  }
  const ts = takenAt ?? (await listSnapshots(1))[0]
  if (!ts) return null
  try {
    return JSON.parse(await fs.readFile(path.join(DIR, ts.replace(/:/g, '-') + '.json'), 'utf8'))
  } catch {
    return null
  }
}

// The experiment (src/lib/experiment.ts) is one small JSON document, rewritten on every step.
let experimentReady: Promise<unknown> | null = null
function experimentDb() {
  const { sql } = db()
  experimentReady ??= sql`
    CREATE TABLE IF NOT EXISTS yeter_experiment (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`
  return { sql, ready: experimentReady }
}

export async function getExperiment(): Promise<Experiment | null> {
  if (usePg) {
    const { sql, ready } = experimentDb()
    await ready
    const rows = await sql<{ data: Experiment }[]>`SELECT data FROM yeter_experiment WHERE id = 'main'`
    return rows[0]?.data ?? null
  }
  try {
    return JSON.parse(await fs.readFile(EXPERIMENT_FILE, 'utf8'))
  } catch {
    return null
  }
}

export async function saveExperiment(exp: Experiment): Promise<void> {
  if (usePg) {
    const { sql, ready } = experimentDb()
    await ready
    await sql`
      INSERT INTO yeter_experiment (id, data) VALUES ('main', ${sql.json(exp as never)})
      ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`
    return
  }
  await fs.mkdir(path.dirname(EXPERIMENT_FILE), { recursive: true })
  await fs.writeFile(EXPERIMENT_FILE, JSON.stringify(exp, null, 1))
}
