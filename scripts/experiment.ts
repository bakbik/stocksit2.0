// Run the experiment's daily step on the latest stored snapshot, without scraping again.
// Usage: npm run experiment
import { runExperiment } from '../src/lib/experimentRun'
import { getSnapshot } from '../src/lib/store'

async function main() {
  const snap = await getSnapshot()
  if (!snap) throw new Error('no snapshot yet: run "npm run refresh" first')
  console.log(`snapshot ${snap.takenAt}:`, await runExperiment(snap))
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
