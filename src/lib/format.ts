// Display formatting. Money arrives in thousands of ₪; ratios as fractions (0.14 = 14%).

const nf = (digits: number) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** thousands of ₪ → "₪873M", "₪1.57B", "₪640K" */
export function money(thousands: number | null | undefined): string {
  if (thousands == null) return '—'
  const v = thousands * 1000
  const a = Math.abs(v)
  const sign = v < 0 ? '−' : ''
  if (a >= 1e9) return `${sign}₪${nf(2).format(a / 1e9)}B`
  if (a >= 1e6) return `${sign}₪${nf(a >= 1e8 ? 0 : 1).format(a / 1e6)}M`
  if (a >= 1e3) return `${sign}₪${nf(0).format(a / 1e3)}K`
  return `${sign}₪${nf(0).format(a)}`
}

/** thousands of ₪ as the plain figure Bizportal shows: "1,234,567" */
export function thousands(v: number | null | undefined): string {
  if (v == null) return '—'
  return (v < 0 ? '−' : '') + nf(0).format(Math.abs(v))
}

/** ratio → "+14.0%"; signed by default */
export function pct(ratio: number | null | undefined, opts: { signed?: boolean; digits?: number } = {}): string {
  if (ratio == null || !Number.isFinite(ratio)) return '—'
  const { signed = true, digits } = opts
  const v = ratio * 100
  const d = digits ?? (Math.abs(v) >= 100 ? 0 : 1)
  const body = nf(d).format(Math.abs(v))
  const zero = Number(body.replace(/,/g, '')) === 0
  const sign = zero ? '' : v < 0 ? '−' : signed && v > 0 ? '+' : ''
  return `${sign}${body}%`
}

/** already-percent number from Bizportal (e.g. returns: -31.07) */
export function pctRaw(v: number | null | undefined): string {
  return v == null ? '—' : pct(v / 100)
}

export function num(v: number | null | undefined, digits = 2): string {
  return v == null ? '—' : nf(digits).format(v)
}

/** agorot price as listed: "6,334" / "30.9" */
export function price(v: number | null | undefined): string {
  if (v == null) return '—'
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(v)
}

export function shortPeriod(p: string | null): string {
  return p ? p.replace(/\/20(\d\d)$/, '/$1') : '—'
}

const TZ = 'Asia/Jerusalem'
/** "30.11" style day.month, Israel time */
export function shortDate(iso: string, withYear = false): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(new Date(iso))
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return withYear ? `${get('day')}.${get('month')}.${get('year')}` : `${get('day')}.${get('month')}`
}
export function stamp(iso: string): string {
  const d = new Date(iso)
  const date = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, day: 'numeric', month: 'numeric', year: 'numeric' }).format(d)
  const time = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(d)
  return `${date}, ${time}`
}

/** whole ₪: "₪10,134" ; negative "−₪12" */
export function shekel(v: number | null | undefined, digits = 0): string {
  if (v == null || !Number.isFinite(v)) return '—'
  const body = nf(digits).format(Math.abs(v))
  return `${v < 0 && Number(body.replace(/,/g, '')) !== 0 ? '−' : ''}₪${body}`
}

/** "2026-12-04" → "4.12" (or "4.12.2026") */
export function dayLabel(date: string, withYear = false): string {
  const [y, m, d] = date.split('-').map(Number)
  return withYear ? `${d}.${m}.${y}` : `${d}.${m}`
}
