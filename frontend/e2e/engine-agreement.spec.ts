import { expect, test } from '@playwright/test'
import { evaluate, type ResultFormat } from '../src/features/calculator/engine'

test('matches Java results and traces for a seeded set of decimal expressions', async ({ request }) => {
  let seed = 250319
  function next(maximum: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return (seed >>> 8) % maximum
  }
  const decimal = () => `${1 + next(999)}.${String(next(1000)).padStart(3, '0')}`
  const variants = [
    (a: string, b: string, c: string) => `(${a} - ${b}) × (${c} + pct(${b}))`,
    (a: string, b: string, c: string) => `sqrt(${a}) + ${b} ÷ ${c}`,
    (a: string, b: string, c: string) => `min(-${a}, ${b}) % ${c}`,
    (a: string, b: string, c: string) => `max(${a}^${1 + next(8)}, ${b}) ÷ ${c}`,
  ]

  for (let index = 0; index < 96; index++) {
    const expression = variants[index % variants.length](decimal(), decimal(), decimal())
    const format: ResultFormat | undefined = index % 3 === 0
      ? undefined
      : { scale: next(35), rounding: index % 3 === 1 ? 'HALF_EVEN' : 'HALF_UP' }
    const response = await request.post('/api/calc/evaluate', { data: { expression, format } })
    expect(response.status(), expression).toBe(200)
    const { result, steps } = await response.json()
    expect({ result, steps }, expression).toEqual(evaluate(expression, format))
  }
})
