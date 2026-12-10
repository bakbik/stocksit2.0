// Trading days no snapshot reached the site get a chart mark from their closing prices,
// sent by the owner's PC (scripts/backfill.ts). Protected by UPLOAD_SECRET.
import { NextResponse } from 'next/server'
import { backfill, type GapDay } from '@/lib/experiment'
import { getExperiment, saveExperiment } from '@/lib/store'
import { refuseUnlessOwner } from '@/lib/uploadAuth'

export const dynamic = 'force-dynamic'

const isDay = (d: unknown): d is GapDay =>
  !!d && typeof d === 'object' && typeof (d as GapDay).date === 'string' && typeof (d as GapDay).prices === 'object' &&
  typeof (d as GapDay).sp500 === 'number' && typeof (d as GapDay).ta125 === 'number'

export async function POST(request: Request) {
  const refused = refuseUnlessOwner(request)
  if (refused) return refused

  let body: { days?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'body is not JSON' }, { status: 400 })
  }
  const days = body.days
  if (!Array.isArray(days) || days.length === 0 || !days.every(isDay)) return NextResponse.json({ ok: false, error: 'expected { days: GapDay[] }' }, { status: 400 })

  let exp = await getExperiment()
  if (exp?.version !== 2) return NextResponse.json({ ok: false, error: 'no experiment running' }, { status: 409 })
  try {
    for (const day of days) exp = backfill(exp, day) // all or nothing: saved only if every day passes
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 422 })
  }
  await saveExperiment(exp)
  return NextResponse.json({ ok: true, marks: exp.marks.filter((m) => days.some((d) => d.date === m.date)) })
}
