// The daily snapshot, uploaded from the owner's PC (scripts/upload.ts). Since 8.12.2026
// Bizportal's Cloudflare blocks cloud networks (Vercel, GitHub Actions), so the scrape runs
// on a home connection and only the result comes here. Protected by UPLOAD_SECRET.
import { NextResponse } from 'next/server'
import { verifyCloses, type GapDay, type Market } from '@/lib/experiment'
import { runExperiment } from '@/lib/experimentRun'
import { getExperiment, listSnapshots, saveExperiment, saveSnapshot } from '@/lib/store'
import type { Snapshot } from '@/lib/types'
import { refuseUnlessOwner } from '@/lib/uploadAuth'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const isSnapshot = (s: unknown): s is Snapshot =>
  !!s && typeof s === 'object' && typeof (s as Snapshot).takenAt === 'string' && !Number.isNaN(Date.parse((s as Snapshot).takenAt)) && Array.isArray((s as Snapshot).stocks)
const isMarket = (m: unknown): m is Market => !!m && typeof m === 'object' && typeof (m as Market).events === 'object'
const isCloses = (d: unknown): d is GapDay =>
  !!d && typeof d === 'object' && typeof (d as GapDay).date === 'string' && typeof (d as GapDay).prices === 'object' &&
  typeof (d as GapDay).sp500 === 'number' && typeof (d as GapDay).ta125 === 'number'

/** The official closes of the last marked day, checked before today's step; never blocks the upload. */
async function verify(closes: unknown): Promise<{ date: string; fixed?: string[]; error?: string } | undefined> {
  if (closes == null) return undefined
  if (!isCloses(closes)) return { date: '?', error: 'closes: expected a GapDay' }
  try {
    const exp = await getExperiment()
    if (exp?.version !== 2) return { date: closes.date, error: 'no experiment running' }
    const { exp: out, fixed } = verifyCloses(exp, closes)
    if (fixed.length) await saveExperiment(out)
    return { date: closes.date, fixed }
  } catch (e) {
    return { date: closes.date, error: e instanceof Error ? e.message : String(e) }
  }
}

export async function POST(request: Request) {
  const refused = refuseUnlessOwner(request)
  if (refused) return refused

  let body: { snapshot?: unknown; market?: unknown; closes?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'body is not JSON' }, { status: 400 })
  }
  const { snapshot, market } = body
  if (!isSnapshot(snapshot) || !isMarket(market)) return NextResponse.json({ ok: false, error: 'expected { snapshot, market }' }, { status: 400 })
  const failed = snapshot.stocks.filter((s) => s.error).length
  if (snapshot.stocks.length < 100 || failed > snapshot.stocks.length / 2)
    return NextResponse.json({ ok: false, error: `snapshot looks broken: ${snapshot.stocks.length} stocks, ${failed} failed` }, { status: 422 })
  const last = (await listSnapshots(1))[0]
  if (last && Date.parse(snapshot.takenAt) <= Date.parse(last))
    return NextResponse.json({ ok: false, error: 'not newer than the last snapshot', last }, { status: 409 })

  await saveSnapshot(snapshot)
  const verified = await verify(body.closes) // before the step, while the books are still in that day's state
  const experiment = await runExperiment(snapshot, market)
  return NextResponse.json({ ok: true, takenAt: snapshot.takenAt, stocks: snapshot.stocks.length, failed, verified, experiment })
}
