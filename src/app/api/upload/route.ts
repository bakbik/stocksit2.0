// The daily snapshot, uploaded from the owner's PC (scripts/upload.ts). Since 8.12.2026
// Bizportal's Cloudflare blocks cloud networks (Vercel, GitHub Actions), so the scrape runs
// on a home connection and only the result comes here. Protected by UPLOAD_SECRET.
import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import type { Market } from '@/lib/experiment'
import { runExperiment } from '@/lib/experimentRun'
import { listSnapshots, saveSnapshot } from '@/lib/store'
import type { Snapshot } from '@/lib/types'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function authorized(request: Request, secret: string): boolean {
  const got = Buffer.from(request.headers.get('authorization') ?? '')
  const want = Buffer.from(`Bearer ${secret}`)
  return got.length === want.length && timingSafeEqual(got, want)
}

const isSnapshot = (s: unknown): s is Snapshot =>
  !!s && typeof s === 'object' && typeof (s as Snapshot).takenAt === 'string' && !Number.isNaN(Date.parse((s as Snapshot).takenAt)) && Array.isArray((s as Snapshot).stocks)
const isMarket = (m: unknown): m is Market => !!m && typeof m === 'object' && typeof (m as Market).events === 'object'

export async function POST(request: Request) {
  const secret = process.env.UPLOAD_SECRET
  if (!secret) return NextResponse.json({ ok: false, error: 'UPLOAD_SECRET is not set on the server' }, { status: 503 })
  if (!authorized(request, secret)) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 })

  let body: { snapshot?: unknown; market?: unknown }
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
  const experiment = await runExperiment(snapshot, market)
  return NextResponse.json({ ok: true, takenAt: snapshot.takenAt, stocks: snapshot.stocks.length, failed, experiment })
}
