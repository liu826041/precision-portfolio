import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { evaluate, ExpressionError, type ResultFormat, type Step } from './engine.ts'

type Fixture = { input: string; result?: string; steps?: Step[]; format?: ResultFormat; code?: string; position?: number }
const fixtures: Fixture[] = JSON.parse(
  readFileSync(new URL('../../../../contracts/calculation-cases.json', import.meta.url), 'utf8'),
)
for (const fixture of fixtures) {
  test(JSON.stringify(fixture.input), () => {
    if (fixture.code) {
      assert.throws(() => evaluate(fixture.input, fixture.format), (error) =>
        error instanceof ExpressionError && error.code === fixture.code && error.position === fixture.position,
      )
      return
    }
    const actual = evaluate(fixture.input, fixture.format)
    assert.equal(actual.result, fixture.result)
    if (fixture.steps) assert.deepEqual(actual.steps, fixture.steps)
  })
}

test('expression length limit', () => {
  assert.throws(() => evaluate('1'.repeat(257)), { code: 'EXPRESSION_LIMIT', position: 256 })
})
