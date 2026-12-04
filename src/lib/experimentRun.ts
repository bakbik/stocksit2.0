// One daily step of the experiment: fetch the control indices, apply the rulebook to the
// snapshot, store the result. Called after every refresh; never throws, so a problem here
// cannot cost the day's snapshot.
import { step, type StepAction } from './experiment'
import { fetchQuotes } from './quotes'
import { getExperiment, saveExperiment } from './store'
import type { Snapshot } from './types'

export interface ExperimentRun {
  action: StepAction | 'failed'
  note?: string
  portfolio?: number
  trades?: number
}

export async function runExperiment(snap: Snapshot): Promise<ExperimentRun> {
  try {
    const [prev, quotes] = await Promise.all([getExperiment(), fetchQuotes()])
    const { exp, action, note } = step(prev, snap, quotes)
    if (exp) await saveExperiment(exp)
    const missing = Object.entries(quotes).filter(([, v]) => v == null).map(([k]) => k)
    return {
      action,
      note: note ?? (missing.length ? `no quote today for: ${missing.join(', ')}` : undefined),
      portfolio: exp?.marks.at(-1)?.portfolio,
      trades: exp ? exp.trades.length - (prev?.trades.length ?? 0) : undefined,
    }
  } catch (e) {
    console.error('experiment step failed', e)
    return { action: 'failed', note: e instanceof Error ? e.message : String(e) }
  }
}
