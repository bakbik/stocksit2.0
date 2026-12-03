import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deadline, frequency, qIndex, reportStatus } from './reporting'
import type { FinancialPeriod } from './types'

const Q = (...periods: string[]): FinancialPeriod[] =>
  periods.map((period) => ({ period, totalAssets: 1, equity: 1, revenue: 1, netProfit: 1 }))
const day = (s: string) => new Date(`${s}T12:00:00Z`)
const ymd = (d: Date) => d.toISOString().slice(0, 10)

test('filing deadlines', () => {
  assert.equal(ymd(deadline(qIndex('Q1/2026')!)), '2026-05-31')
  assert.equal(ymd(deadline(qIndex('Q2/2026')!)), '2026-08-31')
  assert.equal(ymd(deadline(qIndex('Q3/2026')!)), '2026-11-30')
  assert.equal(ymd(deadline(qIndex('Q4/2026')!)), '2027-03-31')
})

test('frequency from the latest gap', () => {
  assert.equal(frequency(Q('Q3/2026', 'Q2/2026', 'Q1/2026', 'Q4/2025', 'Q3/2025')), 'quarterly')
  assert.equal(frequency(Q('Q2/2026', 'Q4/2025', 'Q2/2025', 'Q4/2024', 'Q2/2024')), 'semi')
  assert.equal(frequency(Q('Q4/2025', 'Q2/2025', 'Q4/2024')), 'semi')
  // switched from half-yearly to quarterly this year
  assert.equal(frequency(Q('Q3/2026', 'Q2/2026', 'Q1/2026', 'Q4/2025', 'Q2/2025')), 'quarterly')
  // switched to half-yearly: skipped Q1/2026
  assert.equal(frequency(Q('Q2/2026', 'Q4/2025', 'Q3/2025', 'Q2/2025')), 'semi')
  assert.equal(frequency([]), null)
})

test('quarterly reporter in early December: Q3 was due 30.11', () => {
  const at = day('2026-12-03')
  assert.equal(reportStatus(Q('Q3/2026', 'Q2/2026'), at).state, 'current')
  const late = reportStatus(Q('Q2/2026', 'Q1/2026', 'Q4/2025'), at)
  assert.equal(late.state, 'late')
  assert.equal(late.expected, 'Q3/2026')
})

test('half-year reporter in December is current with its H1 report', () => {
  const s = reportStatus(Q('Q2/2026', 'Q4/2025', 'Q2/2025'), day('2026-12-03'))
  assert.equal(s.frequency, 'semi')
  assert.equal(s.state, 'current')
  assert.equal(s.expected, 'Q2/2026')
})

test('in February the annual report is pending until 31.3', () => {
  const quarterly = reportStatus(Q('Q3/2026', 'Q2/2026', 'Q1/2026'), day('2027-02-10'))
  assert.equal(quarterly.state, 'awaiting')
  assert.equal(quarterly.pending?.period, 'Q4/2026')
  const semi = reportStatus(Q('Q2/2026', 'Q4/2025', 'Q2/2025'), day('2027-02-10'))
  assert.equal(semi.state, 'awaiting')
  assert.equal(semi.pending?.period, 'Q4/2026')
  // already filed the annual report early
  assert.equal(reportStatus(Q('Q4/2026', 'Q2/2026', 'Q4/2025'), day('2027-02-10')).state, 'current')
})

test('half-year reporter is never expected to file Q1 or Q3', () => {
  // mid-June: Q1 deadline passed 31.5, but a half-year reporter owes nothing new
  const s = reportStatus(Q('Q4/2026', 'Q2/2026', 'Q4/2025'), day('2027-06-15'))
  assert.equal(s.state, 'current')
  assert.equal(s.expected, 'Q4/2026')
  // a quarterly reporter in the same position is late for Q1
  assert.equal(reportStatus(Q('Q4/2026', 'Q3/2026', 'Q2/2026'), day('2027-06-15')).state, 'late')
})
