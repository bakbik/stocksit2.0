'use client'
import { useMarks } from '@/lib/marks'

export function MarkCircle({ on }: { on: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="6.5" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}

/** Stand-alone mark toggle with a visible label, for the stock page. */
export function MarkButton({ id, name }: { id: number; name: string }) {
  const { marks, toggle } = useMarks()
  const on = marks.has(id)
  return (
    <button type="button" className="markbtn" aria-pressed={on} onClick={() => toggle(id)} aria-label={on ? `הסר את ${name} מהסימונים שלי` : `סמן את ${name}`}>
      <MarkCircle on={on} />
      {on ? 'מסומנת אצלי' : 'סמן לרשימה שלי'}
    </button>
  )
}
