import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseHistory } from './quotes'

test('price history: date → close in agorot, and the page count', () => {
  const text =
    '~3^[{"DateObj":20261209,"Date":"09/12/2026","Rate":6153,"ChangeInPercent":-0.32},{"DateObj":20261208,"Date":"08/12/2026","Rate":6173,"ChangeInPercent":0.37}]'
  assert.deepEqual(parseHistory(text), { closes: { '2026-12-09': 6153, '2026-12-08': 6173 }, pages: 3 })
})

test('price history: an empty or unexpected answer gives nothing', () => {
  assert.deepEqual(parseHistory(''), { closes: {}, pages: 0 })
  assert.deepEqual(parseHistory('<!DOCTYPE html>'), { closes: {}, pages: 0 })
  assert.deepEqual(parseHistory('~1^[{"Date":"09/12/2026","Rate":0}]'), { closes: {}, pages: 1 })
})
