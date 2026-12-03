// Scrapes the Yeter index and stores a snapshot. Called daily by Vercel Cron (vercel.json).
// When CRON_SECRET is set, Vercel sends it as "Authorization: Bearer <secret>"; anything else is refused.
import { NextResponse } from 'next/server'
import { scrapeYeter } from '@/lib/bizportal'
import { saveSnapshot } from '@/lib/store'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 })
  }

  const t0 = Date.now()
  try {
    const stocks = await scrapeYeter({ concurrency: 10 })
    const takenAt = new Date().toISOString()
    await saveSnapshot({ takenAt, stocks })
    const failed = stocks.filter((s) => s.error).map((s) => `${s.id} ${s.name}: ${s.error}`)
    return NextResponse.json({ ok: true, takenAt, stocks: stocks.length, failed, seconds: (Date.now() - t0) / 1000 })
  } catch (e) {
    console.error('refresh failed', e)
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 })
  }
}
