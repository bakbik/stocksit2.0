// One step of the experiment: apply the rulebook to a snapshot and store the result. Called
// after every snapshot; never throws, so a problem here cannot cost the day's snapshot.
// The market data (fund prices, the holdings' dividend tables) comes with the snapshot when
// the owner's PC uploads it (/api/upload); otherwise it is fetched here.
import { step, type Experiment, type Market, type StepAction } from './experiment'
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

/** The stocks either portfolio holds: their dividend tables are part of the market data a step needs. */
export function heldIds(exp: Experiment | null): number[] {
  return exp?.version === 2 ? [...new Set([...exp.holdings, ...(exp.weighted?.holdings ?? [])].map((h) => h.id))] : []
}

export async function runExperiment(snap: Snapshot, given?: Market): Promise<ExperimentRun> {
  try {
    const prev = await getExperiment()
    let market = given
    if (!market) {
      const urls = new Map(snap.stocks.map((s) => [s.id, s.url]))
      market = await fetchMarket(heldIds(prev).flatMap((id) => (urls.has(id) ? [{ id, url: urls.get(id)! }] : [])))
    }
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
