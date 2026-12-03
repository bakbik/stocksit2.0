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
  const n = r.quarter ?? 3
  return [
    { no: 6, label: 'הכנסות צפויות', rule: `ממוצע ${n} הרבעונים של ${r.year ?? ''} כפול 4`, value: r.expectedRevenue, kind: 'money', state: null },
    { no: 7, label: 'שינוי בהכנסות', rule: `מול הכנסות ${r.year ? r.year - 1 : ''}`, value: r.revenueGrowth, kind: 'ratio', state: pos(r.revenueGrowth) },
    { no: 8, label: 'רווח נקי צפוי', rule: `ממוצע ${n} הרבעונים של ${r.year ?? ''} כפול 4`, value: r.expectedProfit, kind: 'money', state: null },
    { no: 9, label: 'שינוי ברווח', rule: `מול רווח ${r.year ? r.year - 1 : ''}`, value: r.profitGrowth, kind: 'ratio', state: pos(r.profitGrowth) },
    { no: 10, label: 'פוטנציאל', rule: 'סעיף 8 חלקי סעיף 3, פחות 1', value: r.potential, kind: 'ratio', state: pos(r.potential) },
  ]
}

/** The checks only, in order: what the ribbon lights up. */
export function ribbon(r: ScreenResult, pe: number | null): { screen: Step[]; growth: Step[] } {
  return {
    screen: screenSteps(r, pe).filter((s) => s.state),
    growth: growthSteps(r).filter((s) => s.state),
  }
}
