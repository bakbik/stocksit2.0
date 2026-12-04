// Scrapes the Yeter index and stores a snapshot. Called daily by Vercel Cron (vercel.json).
// With CRON_SECRET set, Vercel sends "Authorization: Bearer <secret>" and only that is accepted.
// Without it the endpoint is open, but refuses to run again within an hour of the last snapshot,
// so it cannot be used to hammer Bizportal or burn function time.
import { NextResponse } from 'next/server'
import { scrapeYeter } from '@/lib/bizportal'
import { experimentWaitingToStart, runExperiment } from '@/lib/experimentRun'
import { listSnapshots, saveSnapshot } from '@/lib/store'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const MIN_INTERVAL_MS = 60 * 60 * 1000
const RESTART_INTERVAL_MS = 5 * 60 * 1000

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const auth = request.headers.get('authorization')
  if (secret && auth !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 })
  }
  if (!secret) {
    const last = (await listSnapshots(1))[0]
    const age = last ? Date.now() - new Date(last).getTime() : Infinity
    // one exception to the hour: a new experiment rulebook waiting to start needs a fresh snapshot
    const restart = age < MIN_INTERVAL_MS && age >= RESTART_INTERVAL_MS && (await experimentWaitingToStart())
    if (age < MIN_INTERVAL_MS && !restart) {
      return NextResponse.json({ ok: false, error: 'refreshed less than an hour ago', last }, { status: 429 })
    }
  }

  const t0 = Date.now()
  try {
    const stocks = await scrapeYeter({ concurrency: 10 })
    const takenAt = new Date().toISOString()
    await saveSnapshot({ takenAt, stocks })
    const experiment = await runExperiment({ takenAt, stocks }) // the paper portfolio's daily step
    const failed = stocks.filter((s) => s.error).map((s) => `${s.id} ${s.name}: ${s.error}`)
    return NextResponse.json({ ok: true, takenAt, stocks: stocks.length, failed, experiment, seconds: (Date.now() - t0) / 1000 })
  } catch (e) {
    console.error('refresh failed', e)
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 })
  }
}
