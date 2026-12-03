// CSV of a snapshot in the stocking_biz.py Excel layout, plus the screening columns.
// UTF-8 with BOM so Excel opens the Hebrew correctly.
import { getSnapshot } from '@/lib/store'
import { screenAll } from '@/lib/screen'
import { MODE_NAME } from '@/lib/steps'

export const dynamic = 'force-dynamic'

const FIELDS = [
  ['totalAssets', 'סך מאזן'],
  ['equity', 'הון עצמי'],
  ['revenue', 'הכנסות'],
  ['netProfit', 'רווח נקי'],
] as const

const cell = (v: unknown) => {
  if (v == null) return ''
  const s = typeof v === 'number' ? String(Math.round(v * 10000) / 10000) : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export async function GET(request: Request) {
  const at = new URL(request.url).searchParams.get('at') ?? undefined
  const snap = await getSnapshot(at)
  if (!snap) return new Response('no snapshot yet', { status: 404 })

  const rows = screenAll(snap.stocks)
  // period columns in the order the first full stock reports them, like the Python script
  const periods: string[] = []
  for (const { stock } of rows)
    for (const p of [...stock.years, ...stock.quarters]) if (!periods.includes(p.period)) periods.push(p.period)
  const order = (p: string) => (p.startsWith('Y') ? 0 : 1)
  periods.sort((a, b) => order(a) - order(b) || b.localeCompare(a, 'en', { numeric: true }))

  const header = [
    'שם החברה', 'מספר סידורי', 'שער מניה', 'שווי שוק', 'מכפיל רווח',
    ...periods.flatMap((p) => FIELDS.map(([, he]) => `${p} ${he}`)),
    'תשואות 3 חודשים', 'תשואות 12 חודשים', 'תשואות 3 שנים',
    'רבעון אחרון', 'אלגוריתם', 'יחס הון מאזן', 'רווח נקי גלום במחיר המניה', 'רווח 4 רבעונים', 'הפרש',
    'שינוי רווח שנה קודמת', 'הכנסות צפויות', 'שינוי הכנסות', 'רווח נקי צפוי', 'שינוי רווח', 'פוטנציאל',
    'רבעון 1 מול רבעון 1 אשתקד', 'רבעון 4 מול 3', 'רבעון 4 מול 4', 'עובר סינון', 'לקנות',
  ]
  const lines = [header.map(cell).join(',')]
  for (const { stock: s, result: r } of rows) {
    const byPeriod = new Map([...s.years, ...s.quarters].map((p) => [p.period, p]))
    lines.push(
      [
        s.name, s.id, s.price, s.marketCap, s.peRaw,
        ...periods.flatMap((p) => FIELDS.map(([k]) => byPeriod.get(p)?.[k] ?? null)),
        s.returns.m3, s.returns.m12, s.returns.y3,
        r.latestPeriod, r.mode ? MODE_NAME[r.mode] : '', r.equityRatio, r.impliedProfit, r.last4QProfit, r.gap,
        r.prevYearProfitGrowth, r.expectedRevenue, r.revenueGrowth, r.expectedProfit, r.profitGrowth, r.potential,
        r.q1VsLastQ1, r.q4VsQ3, r.q4VsLastQ4, r.passes ? 'כן' : '', r.buy ? 'לקנות' : '',
      ]
        .map(cell)
        .join(','),
    )
  }
  const date = snap.takenAt.slice(0, 10).split('-').reverse().join('_')
  return new Response('﻿' + lines.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="stocks_${date}.csv"`,
    },
  })
}
