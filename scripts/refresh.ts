// Manual refresh: scrape the Yeter index and store a snapshot.
// Usage: npm run refresh [-- --limit 20]
import { scrapeYeter } from '../src/lib/bizportal'
import { runExperiment } from '../src/lib/experimentRun'
import { saveSnapshot } from '../src/lib/store'

async function main() {
  const i = process.argv.indexOf('--limit')
  const limit = i > 0 ? parseInt(process.argv[i + 1], 10) : undefined
  const t0 = Date.now()
  const stocks = await scrapeYeter({ limit })
  const takenAt = new Date().toISOString()
  await saveSnapshot({ takenAt, stocks })
  const failed = stocks.filter((s) => s.error)
  console.log(`saved ${takenAt}: ${stocks.length} stocks, ${failed.length} failed, ${((Date.now() - t0) / 1000).toFixed(0)}s`)
  for (const s of failed) console.log(`  failed ${s.id} ${s.name}: ${s.error}`)
  console.log('experiment:', await runExperiment({ takenAt, stocks }))
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
