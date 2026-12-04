'use client'
// The experiment's chart: what ₪10,000 is worth day by day in the portfolio and in the two
// control groups. One shared ₪ axis; the portfolio is the one committed (green) line, the
// controls are neutral and told apart by dash and by their end labels.
// Time runs left to right even though the page is right to left.
import { useEffect, useMemo, useRef, useState } from 'react'
import { dayLabel, pct, shekel } from '@/lib/format'

export interface ChartPoint {
  date: string // YYYY-MM-DD
  portfolio: number
  weighted?: number // absent on days before the second portfolio existed
  sp500: number
  ta125: number
}

const SERIES = [
  { key: 'portfolio', label: 'שווה', cls: 'p' },
  { key: 'weighted', label: 'לפי פוטנציאל', cls: 'w' },
  { key: 'sp500', label: 'S&P 500', cls: 's' },
  { key: 'ta125', label: 'ת"א 125', cls: 't' },
] as const

const DAY = 86_400_000
const dayNo = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY
}
const MIN_SPAN_DAYS = 14 // a young chart keeps room on the right for the days to come

function niceTicks(min: number, max: number, count = 4): number[] {
  const raw = (max - min) / count
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) out.push(Math.round(v * 100) / 100)
  return out
}

export function ProfitChart({ points: raw, initial }: { points: ChartPoint[]; initial: number }) {
  // before the second portfolio existed its money sat untouched
  const points = useMemo(() => raw.map((p) => ({ ...p, weighted: p.weighted ?? initial })), [raw, initial])
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(920)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const narrow = width < 560
  const height = narrow ? 240 : 320
  const m = { top: 14, bottom: 30, left: 58, right: narrow ? 14 : 100 }
  const innerW = width - m.left - m.right
  const innerH = height - m.top - m.bottom

  const g = useMemo(() => {
    const t0 = dayNo(points[0].date)
    const t1 = Math.max(dayNo(points.at(-1)!.date), t0 + MIN_SPAN_DAYS)
    const values = points.flatMap((p) => [p.portfolio, p.weighted, p.sp500, p.ta125]).concat(initial)
    const lo = Math.min(...values)
    const hi = Math.max(...values)
    const pad = Math.max((hi - lo) * 0.12, initial * 0.01)
    const ticks = niceTicks(lo - pad, hi + pad)
    const y0 = Math.min(lo - pad, ticks[0])
    const y1 = Math.max(hi + pad, ticks.at(-1)!)
    const x = (date: string) => m.left + ((dayNo(date) - t0) / (t1 - t0)) * innerW
    const y = (v: number) => m.top + (1 - (v - y0) / (y1 - y0)) * innerH
    const span = t1 - t0
    const every = span <= 16 ? 2 : span <= 45 ? 7 : span <= 120 ? 14 : 30
    const xTicks: { x: number; label: string }[] = []
    for (let t = t0; t <= t1; t += every) {
      const d = new Date(t * DAY)
      xTicks.push({ x: m.left + ((t - t0) / span) * innerW, label: `${d.getUTCDate()}.${d.getUTCMonth() + 1}` })
    }
    return { x, y, ticks, xTicks }
  }, [points, initial, innerW, innerH, m.left, m.top])

  const last = points.at(-1)!
  const shown = hover != null ? points[hover] : null

  // end labels, pushed apart when the lines finish close together
  const ends = SERIES.map((s) => ({ ...s, y: g.y(last[s.key]) })).sort((a, b) => a.y - b.y)
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 15)
  const overflow = ends.at(-1)!.y - (m.top + innerH)
  if (overflow > 0) for (const e of ends) e.y -= overflow

  function nearest(clientX: number) {
    const box = wrap.current!.getBoundingClientRect()
    const px = clientX - box.left
    let best = 0
    for (let i = 1; i < points.length; i++) if (Math.abs(g.x(points[i].date) - px) < Math.abs(g.x(points[best].date) - px)) best = i
    return best
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Escape') return
    e.preventDefault()
    if (e.key === 'Escape') return setHover(null)
    const from = hover ?? points.length - 1
    setHover(Math.max(0, Math.min(points.length - 1, from + (e.key === 'ArrowRight' ? 1 : -1))))
  }

  const tipX = shown ? g.x(shown.date) : 0
  const tipLeft = tipX > width / 2

  return (
    <div
      ref={wrap}
      className="pc"
      dir="ltr"
      tabIndex={0}
      role="group"
      aria-label={`גרף: שווי שני התיקים ושתי קבוצות הביקורת, ${points.length} ימים. חצים ימינה ושמאלה עוברים בין הימים; הנתונים המלאים בטבלה שמתחת.`}
      onPointerMove={(e) => setHover(nearest(e.clientX))}
      onPointerLeave={() => setHover(null)}
      onBlur={() => setHover(null)}
      onKeyDown={onKey}
    >
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {g.ticks.map((v) => (
          <g key={v}>
            <line className={`pc-grid${v === initial ? ' base' : ''}`} x1={m.left} x2={m.left + innerW} y1={g.y(v)} y2={g.y(v)} />
            <text className="pc-axis" x={m.left - 8} y={g.y(v)} dy="0.32em" textAnchor="end">{shekel(v)}</text>
          </g>
        ))}
        {g.xTicks.map((t) => (
          <text key={t.x} className="pc-axis" x={t.x} y={height - 9} textAnchor="middle">{t.label}</text>
        ))}
        {shown && <line className="pc-cross" x1={tipX} x2={tipX} y1={m.top} y2={m.top + innerH} />}
        {[...SERIES].reverse().map((s) => (
          <g key={s.key}>
            {points.length > 1 && (
              <path className={`pc-line ${s.cls}`} d={points.map((p, i) => `${i ? 'L' : 'M'}${g.x(p.date).toFixed(1)},${g.y(p[s.key]).toFixed(1)}`).join('')} />
            )}
            <circle className={`pc-dot ${s.cls}`} cx={g.x(last.date)} cy={g.y(last[s.key])} r={4} />
            {shown && shown !== last && <circle className={`pc-dot ${s.cls}`} cx={tipX} cy={g.y(shown[s.key])} r={4} />}
          </g>
        ))}
        {!narrow &&
          ends.map((e) => (
            <text key={e.key} className={`pc-end ${e.cls}`} x={g.x(last.date) + 10} y={e.y} dy="0.32em">{e.label}</text>
          ))}
      </svg>
      {shown && (
        <div className="pc-tip" dir="rtl" style={tipLeft ? { right: width - tipX + 12 } : { left: tipX + 12 }}>
          <b className="num">{dayLabel(shown.date, true)}</b>
          {SERIES.map((s) => (
            <div key={s.key}>
              <i className={s.cls} aria-hidden="true" />
              <strong className="num">{shekel(shown[s.key])}</strong>
              <span className={`num${shown[s.key] < initial ? ' neg' : ''}`}>{pct(shown[s.key] / initial - 1, { digits: 2 })}</span>
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
