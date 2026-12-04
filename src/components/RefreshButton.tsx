'use client'
// "עדכון עכשיו": runs /api/refresh (about 1–2 minutes) and reloads the data when it finishes.
// The endpoint refuses to run within an hour of the last snapshot; the button mirrors that rule.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

const HOUR = 60 * 60 * 1000

type State = { kind: 'idle' } | { kind: 'running'; since: number } | { kind: 'done' } | { kind: 'error'; text: string }

const hhmm = (t: number) =>
  new Date(t).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' })

export function RefreshButton({ latest }: { latest: string | null }) {
  const router = useRouter()
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [now, setNow] = useState(() => Date.now())

  // tick: elapsed seconds while running, and re-enable once the hour passes
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), state.kind === 'running' ? 1000 : 30_000)
    return () => clearInterval(id)
  }, [state.kind])

  const nextAllowed = latest ? new Date(latest).getTime() + HOUR : 0
  const tooSoon = now < nextAllowed

  async function run() {
    setState({ kind: 'running', since: Date.now() })
    try {
      const res = await fetch('/api/refresh', { cache: 'no-store' })
      const body = await res.json().catch(() => ({}))
      if (res.ok && body.ok) {
        setState({ kind: 'done' })
        router.refresh()
      } else if (res.status === 429) {
        setState({ kind: 'error', text: 'כבר עודכן בשעה האחרונה' })
        router.refresh()
      } else {
        setState({ kind: 'error', text: 'העדכון נכשל, נסו שוב מאוחר יותר' })
      }
    } catch {
      setState({ kind: 'error', text: 'אין חיבור לשרת' })
    }
  }

  const running = state.kind === 'running'
  const status = running
    ? `מושך נתונים מביזפורטל… ${Math.floor((now - state.since) / 1000)} שנ׳ (בערך 2 דקות)`
    : state.kind === 'done'
      ? 'עודכן'
      : state.kind === 'error'
        ? state.text
        : tooSoon
          ? `אפשר לעדכן שוב מ-${hhmm(nextAllowed)}`
          : ''

  return (
    <div className="refresh">
      <button type="button" className="rail-btn" onClick={run} disabled={running || tooSoon} aria-busy={running}>
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
          className={running ? 'spin' : undefined}
        >
          <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {running ? 'מעדכן…' : 'עדכון עכשיו'}
      </button>
      <span className="refresh-note" role="status" aria-live="polite">
        {status}
      </span>
    </div>
  )
}
