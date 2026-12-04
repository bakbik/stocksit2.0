// One step of the experiment: fetch the funds' prices and the holdings' dividend tables,
// apply the rulebook to the snapshot, store the result. Called after every refresh; never
// throws, so a problem here cannot cost the day's snapshot.
import { step, type StepAction } from './experiment'
import { fetchMarket } from './quotes'
import { getExperiment, saveExperiment } from './store'
import type { Snapshot } from './types'

export interface ExperimentRun {
  action: StepAction | 'failed'
  note?: string
  portfolio?: number
  trades?: number
  orders?: number
}

/** True while the stored experiment predates the current rulebook (or does not exist) and is waiting for a refresh to start. */
export async function experimentWaitingToStart(): Promise<boolean> {
  return (await getExperiment().catch(() => null))?.version !== 2
}

export async function runExperiment(snap: Snapshot): Promise<ExperimentRun> {
  try {
    const prev = await getExperiment()
    const urls = new Map(snap.stocks.map((s) => [s.id, s.url]))
    const ids = prev?.version === 2 ? [...new Set([...prev.holdings, ...(prev.weighted?.holdings ?? [])].map((h) => h.id))] : []
    const held = ids.flatMap((id) => (urls.has(id) ? [{ id, url: urls.get(id)! }] : []))
    const market = await fetchMarket(held)
    const { exp, action } = step(prev, snap, market)
    await saveExperiment(exp)
    const missing = (['sp500', 'ta125'] as const).filter((k) => market[k] == null)
    return {
      action,
      note: missing.length ? `no fund price today for: ${missing.join(', ')}` : undefined,
      portfolio: exp.marks.at(-1)?.portfolio,
      trades: exp.trades.length - (prev?.version === 2 ? prev.trades.length : 0),
      orders: exp.orders.length,
    }
  } catch (e) {
    console.error('experiment step failed', e)
    return { action: 'failed', note: e instanceof Error ? e.message : String(e) }
  }
}
