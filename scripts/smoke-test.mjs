import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { setTimeout } from 'node:timers/promises'

const allowedOrigin = 'https://liu826041.github.io'
const origin = process.env.SMOKE_ORIGIN ?? 'http://127.0.0.1:18080'
const server = process.env.SMOKE_ORIGIN ? undefined : spawn('java', [
  '-jar', 'target/precision-portfolio-1.0.0.jar', '--server.address=127.0.0.1', '--server.port=18080',
], { env: { ...process.env, CALC_ALLOWED_ORIGINS: allowedOrigin } })
let output = ''
server?.stdout.on('data', chunk => { output += chunk })
server?.stderr.on('data', chunk => { output += chunk })
server?.on('error', error => { output += error.message })

async function waitForServer() {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (server && server.exitCode !== null) break
    try {
      if ((await fetch(origin + '/actuator/health', { signal: AbortSignal.timeout(500) })).ok) return
    } catch {
      // The process is still starting.
    }
    await setTimeout(250)
  }
  throw new Error('Java server did not become healthy.')
}

function calculate(body, headers = {}) {
  return fetch(origin + '/api/calc/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body,
    signal: AbortSignal.timeout(4000),
  })
}

function preflight(requestOrigin) {
  return fetch(origin + '/api/calc/evaluate', {
    method: 'OPTIONS',
    headers: {
      Origin: requestOrigin,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'Content-Type',
    },
  })
}

try {
  await waitForServer()
  const page = await fetch(origin)
  assert.equal(page.status, 200)
  const markup = await page.text()
  assert.match(markup, /精度实验室/)
  const script = markup.match(/src="([^"]+\.js)"/u)?.[1]
  assert.ok(script)
  assert.equal((await fetch(new URL(script, origin))).status, 200)
  assert.match(await (await fetch(origin + '/api/openapi.yaml')).text(), /openapi: 3\.1\.0/)

  const accepted = await preflight(allowedOrigin)
  assert.equal(accepted.status, 200)
  assert.equal(accepted.headers.get('access-control-allow-origin'), allowedOrigin)
  assert.equal((await preflight('https://example.net')).status, 403)

  const response = await calculate(JSON.stringify({ expression: '(0.1 + 0.2) × 10' }), { Origin: allowedOrigin })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('access-control-expose-headers'), /X-Trace-Id/i)
  assert.match(response.headers.get('x-trace-id'), /^[0-9a-f-]{36}$/u)
  const calculation = await response.json()
  assert.equal(calculation.result, '3')
  assert.deepEqual(calculation.steps, [
    { operation: '0.1 + 0.2', result: '0.3', operator: '+', operands: ['0.1', '0.2'] },
    { operation: '0.3 × 10', result: '3', operator: '*', operands: ['0.3', '10'] },
  ])
  assert.deepEqual(calculation.precision, { significantDigits: 34, arithmeticRounding: 'HALF_EVEN', outputFormat: null })
  assert.ok(Number.isSafeInteger(calculation.elapsedMicros) && calculation.elapsedMicros >= 0)

  const rounded = await calculate('{"expression":"sqrt(4) + pct(25)","format":{"scale":1,"rounding":"HALF_UP"}}')
  assert.equal(rounded.status, 200)
  assert.equal((await rounded.json()).result, '2.3')
  const divideByZero = await calculate('{"expression":"1/0"}')
  assert.equal(divideByZero.status, 422)
  assert.deepEqual(await divideByZero.json(), { code: 'DIVIDE_BY_ZERO', position: 1 })
  assert.equal((await calculate('{"expression":"1","format":{"scale":35,"rounding":"HALF_UP"}}')).status, 400)
  assert.equal((await calculate('{"expression":12}')).status, 400)
  assert.equal((await calculate('{"expression":"1"} {}')).status, 400)
  assert.equal((await calculate(JSON.stringify({ expression: '1'.repeat(4096) }))).status, 413)

  if (process.env.SMOKE_ORIGIN) {
    const burst = await Promise.all(Array.from({ length: 40 }, () => calculate('{"expression":"1+1"}')))
    assert.ok(burst.some(result => result.status === 429), 'Nginx should throttle bursts')
    assert.ok(burst.every(result => [200, 429].includes(result.status)))
  }
  console.log('Static files, Java health, CORS, trace, calculation and error responses verified.')
} catch (error) {
  console.error(output)
  throw error
} finally {
  server?.kill()
}
