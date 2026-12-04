/** One reporting period as shown on Bizportal. All money values are in thousands of ₪. */
export interface FinancialPeriod {
  period: string // "Q3/2026" or "Y/2025"
  totalAssets: number | null // סך מאזן
  equity: number | null // הון עצמי
  revenue: number | null // הכנסות
  netProfit: number | null // רווח נקי
}

/** Raw scraped data for one stock — the same fields as the stocking_biz.py Excel report. */
export interface StockData {
  id: number // Bizportal / TASE security number
  name: string
  url: string
  price: number | null // agorot
  changePct: number | null
  marketCap: number | null // thousands ₪
  turnover?: number | null // the day's turnover, thousands ₪ (absent in snapshots taken before the experiment)
  peRaw: string | null // as shown, e.g. "12.4" or "הפסד"
  pe: number | null
  quarters: FinancialPeriod[] // newest first
  years: FinancialPeriod[] // newest first
  returns: { m3: number | null; m12: number | null; y3: number | null }
  error: string | null
}

export interface Snapshot {
  takenAt: string // ISO timestamp
  stocks: StockData[]
}
