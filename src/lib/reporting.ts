// Reporting cadence and status: which quarter a stock last reported, whether it reports
// quarterly or only twice a year (H1 in "Q2", annual in "Q4"), and whether its latest
// expected report is out, judged against Israeli filing deadlines.
import type { FinancialPeriod } from './types'

export type Frequency = 'quarterly' | 'semi'
export type ReportState = 'current' | 'awaiting' | 'late' | 'none'

export interface ReportStatus {
  frequency: Frequency | null
  latest: string | null // "Q3/2026"
  latestQ: number | null // 1..4
  latestIndex: number | null
  expected: string | null // newest report whose deadline has passed
  pending: { period: string; deadline: string } | null // ended, deadline still ahead
  state: ReportState
}

/** "Q3/2026" → 2026*4+3 */
export function qIndex(period: string): number | null {
  const m = /^Q([1-4])\/(\d{4})$/.exec(period.trim())
  return m ? parseInt(m[2], 10) * 4 + parseInt(m[1], 10) : null
}
export const qLabel = (idx: number) => {
  const year = Math.floor((idx - 1) / 4)
  const q = idx - year * 4
  return `Q${q}/${year}`
}

/**
 * Filing deadlines: quarterly and half-year reports within two months of the quarter's end,
 * the annual report (Q4) within three. Returned as 20:00 UTC, late evening of that day in Israel.
 */
export function deadline(idx: number): Date {
  const year = Math.floor((idx - 1) / 4)
  const q = idx - year * 4
  if (q === 4) return new Date(Date.UTC(year + 1, 2, 31, 20)) // 31 Mar, ~23:00 Israel time
  const endMonth = q * 3 // quarter ends at the end of month 3, 6, 9 → deadline end of month +2
  return new Date(Date.UTC(year, endMonth + 2, 0, 20)) // day 0 of next month = last day
}
function quarterEnd(idx: number): Date {
  const year = Math.floor((idx - 1) / 4)
  const q = idx - year * 4
  return new Date(Date.UTC(year, q * 3, 0, 20))
}

/**
 * Twice-a-year reporters show only Q2 and Q4 periods. Decided from the latest gap, so a
 * company that switched cadence is judged by how it reports now.
 */
export function frequency(quarters: FinancialPeriod[]): Frequency | null {
  const idx = quarters.map((q) => qIndex(q.period)).filter((x): x is number => x != null)
  if (idx.length === 0) return null
  if (idx.length === 1) return 'quarterly'
  const [a, b] = idx
  const isHalf = (i: number) => i % 4 === 2 || i % 4 === 0
  return a - b === 2 && isHalf(a) && isHalf(b) ? 'semi' : 'quarterly'
}

/**
 * For a given date: the newest report whose deadline has passed (`expected`) and the oldest
 * quarter that has ended but is still inside its filing window (`pending`), as quarter indexes.
 */
export function season(at: Date, freq: Frequency): { expected: number | null; pending: number | null } {
  const counts = (i: number) => freq === 'quarterly' || i % 4 === 2 || i % 4 === 0
  const nowIdx = at.getUTCFullYear() * 4 + Math.floor(at.getUTCMonth() / 3) + 1
  let expected: number | null = null
  let pending: number | null = null
  for (let i = nowIdx; i > nowIdx - 12; i--) {
    if (!counts(i) || quarterEnd(i) > at) continue
    if (deadline(i) <= at) {
      expected = i
      break
    }
    pending = i
  }
  return { expected, pending }
}

/** Next report a reporter of this cadence owes after `at`: the pending one, else the next quarter to end. */
export function nextReport(at: Date, freq: Frequency): { period: string; deadline: Date } {
  const { pending } = season(at, freq)
  let i = pending ?? at.getUTCFullYear() * 4 + Math.floor(at.getUTCMonth() / 3) + 1
  if (pending == null) while (freq === 'semi' && i % 4 !== 2 && i % 4 !== 0) i++
  return { period: qLabel(i), deadline: deadline(i) }
}

export function reportStatus(quarters: FinancialPeriod[], at: Date): ReportStatus {
  const freq = frequency(quarters)
  const latestIndex = quarters.length ? qIndex(quarters[0].period) : null
  const base: ReportStatus = {
    frequency: freq,
    latest: quarters[0]?.period ?? null,
    latestQ: latestIndex == null ? null : latestIndex - Math.floor((latestIndex - 1) / 4) * 4,
    latestIndex,
    expected: null,
    pending: null,
    state: 'none',
  }
  if (latestIndex == null || !freq) return base

  const { expected, pending } = season(at, freq)
  const out: ReportStatus = {
    ...base,
    expected: expected == null ? null : qLabel(expected),
    pending: pending == null ? null : { period: qLabel(pending), deadline: deadline(pending).toISOString() },
  }
  if (pending != null && latestIndex >= pending) out.state = 'current'
  else if (expected == null || latestIndex >= expected) out.state = pending != null ? 'awaiting' : 'current'
  else out.state = 'late'
  return out
}
