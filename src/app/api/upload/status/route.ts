// What the PC uploader needs to know before it scrapes: when the last snapshot was taken, which
// stocks the experiment holds (their dividend tables go with the upload), and the last marked
// day (its official closes go with the upload, see verifyCloses). Public: all of it is shown on
// the site anyway.
import { NextResponse } from 'next/server'
import { heldIds } from '@/lib/experimentRun'
import { getExperiment, listSnapshots } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function GET() {
  const [last, exp] = await Promise.all([listSnapshots(1), getExperiment()])
  return NextResponse.json({ lastSnapshot: last[0] ?? null, held: heldIds(exp), lastMark: exp?.version === 2 ? (exp.marks.at(-1)?.date ?? null) : null })
}
