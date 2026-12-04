// One-time: fill the experiment's opening orders at the opening day's close (see
// fillOpeningSameDay). Does nothing once anything has traded, so it can only ever act once.
import { NextResponse } from 'next/server'
import { fillOpeningSameDay } from '@/lib/experiment'
import { fetchMarket } from '@/lib/quotes'
import { getExperiment, getSnapshot, saveExperiment } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function POST() {
  const [exp, snap] = await Promise.all([getExperiment(), getSnapshot()])
  if (!exp || !snap) return NextResponse.json({ ok: false, error: 'no experiment or snapshot' }, { status: 404 })
  const { exp: next, filled, reason } = fillOpeningSameDay(exp, snap, await fetchMarket([]))
  if (!filled) return NextResponse.json({ ok: false, error: reason }, { status: 409 })
  await saveExperiment(next)
  const books = [next, ...(next.weighted ? [next.weighted] : [])]
  return NextResponse.json({
    ok: true,
    snapshot: snap.takenAt,
    filled: books.map((b) => b.holdings.length),
    waiting: books.map((b) => b.orders.length),
    cash: books.map((b) => b.cash),
    mark: next.marks.at(-1),
  })
}
