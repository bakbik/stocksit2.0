// The numbered steps of the Excel method, as display rows. Shared by the ribbon and the stock page.
import type { ScreenResult } from './screen'

export type StepState = 'ok' | 'no' | 'na'
export interface Step {
  no: number // the step number in the Excel sheet
  label: string
  rule: string
  value: number | null
  kind: 'ratio' | 'money' | 'pe'
  state: StepState | null // null = a calculation, not a check
}

const check = (v: number | null, ok: (v: number) => boolean): StepState => (v == null ? 'na' : ok(v) ? 'ok' : 'no')

export function screenSteps(r: ScreenResult, pe: number | null): Step[] {
  return [
    { no: 1, label: 'מכפיל רווח', rule: 'בין 2 ל-40', value: pe, kind: 'pe', state: pe == null ? 'na' : r.peOk ? 'ok' : 'no' },
    { no: 2, label: 'יחס הון למאזן', rule: 'הון עצמי חלקי סך מאזן, מעל 20%', value: r.equityRatio, kind: 'ratio', state: check(r.equityRatio, () => r.equityOk) },
    { no: 3, label: 'רווח נקי גלום במחיר המניה', rule: 'שווי שוק חלקי מכפיל הרווח', value: r.impliedProfit, kind: 'money', state: null },
    { no: 4, label: 'רווח 4 רבעונים', rule: 'סך הרווח הנקי של 4 הרבעונים האחרונים', value: r.last4QProfit, kind: 'money', state: null },
    { no: 5, label: 'הפרש', rule: 'בין סעיף 4 לסעיף 3, פחות מ-5%', value: r.gap, kind: 'ratio', state: check(r.gap, () => r.gapOk) },
  ]
}

export function growthSteps(r: ScreenResult): Step[] {
  const pos = (v: number | null) => check(v, (x) => x > 0)
  if (r.mode === 'q4') {
    return [
      { no: 6, label: 'שינוי בהכנסות', rule: `הכנסות ${r.year} מול ${r.year! - 1}`, value: r.revenueGrowth, kind: 'ratio', state: pos(r.revenueGrowth) },
      { no: 7, label: 'שינוי ברווח', rule: `רווח נקי ${r.year} מול ${r.year! - 1}`, value: r.profitGrowth, kind: 'ratio', state: pos(r.profitGrowth) },
      { no: 8, label: 'רבעון 4 מול רבעון 3', rule: `רווח נקי, ${r.year}`, value: r.q4VsQ3, kind: 'ratio', state: pos(r.q4VsQ3) },
      { no: 9, label: 'רבעון 4 מול רבעון 4', rule: `רווח נקי, ${r.year} מול ${r.year! - 1}`, value: r.q4VsLastQ4, kind: 'ratio', state: pos(r.q4VsLastQ4) },
    ]
  }
  const Y = r.year ?? 0
  if (r.mode === 'q1') {
    return [
      { no: 6, label: 'שינוי ברווח בשנה הקודמת', rule: `רווח נקי ${Y - 1} מול ${Y - 2}`, value: r.prevYearProfitGrowth, kind: 'ratio', state: pos(r.prevYearProfitGrowth) },
      { no: 7, label: 'הכנסות צפויות', rule: 'הכנסות רבעון 1 כפול 4', value: r.expectedRevenue, kind: 'money', state: null },
      { no: 8, label: 'שינוי בהכנסות', rule: `סעיף 7 מול הכנסות ${Y - 1}`, value: r.revenueGrowth, kind: 'ratio', state: pos(r.revenueGrowth) },
      { no: 9, label: 'רווח נקי צפוי', rule: 'רווח נקי רבעון 1 כפול 4', value: r.expectedProfit, kind: 'money', state: null },
      { no: 10, label: 'שינוי ברווח', rule: `סעיף 9 מול רווח ${Y - 1}`, value: r.profitGrowth, kind: 'ratio', state: pos(r.profitGrowth) },
      { no: 11, label: 'רבעון 1 מול רבעון 1 אשתקד', rule: `רווח נקי, Q1/${Y} מול Q1/${Y - 1}`, value: r.q1VsLastQ1, kind: 'ratio', state: pos(r.q1VsLastQ1) },
    ]
  }
  const how = r.mode === 'q2' ? 'סך 2 הרבעונים של השנה כפול 2' : 'סך 3 הרבעונים של השנה, חלקי 3 כפול 4'
  return [
    { no: 6, label: 'הכנסות צפויות', rule: how, value: r.expectedRevenue, kind: 'money', state: null },
    { no: 7, label: 'שינוי בהכנסות', rule: `מול הכנסות ${Y - 1}`, value: r.revenueGrowth, kind: 'ratio', state: pos(r.revenueGrowth) },
    { no: 8, label: 'רווח נקי צפוי', rule: how, value: r.expectedProfit, kind: 'money', state: null },
    { no: 9, label: 'שינוי ברווח', rule: `מול רווח ${Y - 1}`, value: r.profitGrowth, kind: 'ratio', state: pos(r.profitGrowth) },
    { no: 10, label: 'פוטנציאל', rule: 'סעיף 8 חלקי סעיף 3, פחות 1', value: r.potential, kind: 'ratio', state: pos(r.potential) },
  ]
}

/** The buy rule for the stock's algorithm, in the sheet's words. */
export function buyRule(r: ScreenResult): string {
  if (r.mode === 'q1') return 'לקנות כשהסינון עובר וכל ארבעת החישובים (6, 8, 10, 11) חיוביים.'
  if (r.mode === 'q4') return 'לקנות כשהסינון עובר וכל ארבעת השינויים (6–9) חיוביים.'
  return 'לקנות כשהסינון עובר ושלבים 7, 9 ו-10 חיוביים, עם דגש על 10.'
}

export const MODE_NAME: Record<string, string> = {
  q1: 'אחרי רבעון 1',
  q2: 'אחרי רבעון 2',
  q3: 'אחרי רבעון 3',
  q4: 'אחרי רבעון 4 (דוח שנתי)',
}

/** The checks only, in order: what the ribbon lights up. */
export function ribbon(r: ScreenResult, pe: number | null): { screen: Step[]; growth: Step[] } {
  return {
    screen: screenSteps(r, pe).filter((s) => s.state),
    growth: growthSteps(r).filter((s) => s.state),
  }
}
