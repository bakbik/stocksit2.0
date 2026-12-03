'use client'
// The owner's own shortlist marks, kept in this browser (localStorage).
import { useEffect, useState } from 'react'

const KEY = 'yeter.marks'

function read(): Set<number> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]'))
  } catch {
    return new Set()
  }
}

export function useMarks() {
  const [marks, setMarks] = useState<Set<number>>(new Set())
  useEffect(() => {
    setMarks(read())
    const sync = (e: StorageEvent) => e.key === KEY && setMarks(read())
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  const toggle = (id: number) =>
    setMarks((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      try {
        localStorage.setItem(KEY, JSON.stringify([...next]))
      } catch {}
      return next
    })
  return { marks, toggle }
}
