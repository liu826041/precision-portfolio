import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { setTimeout } from 'node:timers/promises'

const server = spawn('java', ['-jar', 'target/precision-portfolio-1.0.0.jar', '--server.address=127.0.0.1', '--server.port=18080'])
let output = ''
server.stdout.on('data', chunk => { output += chunk })
server.stderr.on('data', chunk => { output += chunk })
server.on('error', error => { output += error.message })

const origin = 'http://127.0.0.1:18080'
async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) break
    try {
      if ((await fetch(origin + '/actuator/health', { signal: AbortSignal.timeout(500) })).ok) return
    } catch {
      // The process is still starting.
    }
    await setTimeout(250)
  }
  throw new Error('Java server did not become healthy.')
}
function calculate(body) {
  return fetch(origin + '/api/calc/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal: AbortSignal.timeout(4000),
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
  const response = await calculate(JSON.stringify({ expression: '(0.1 + 0.2) × 10' }))
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    result: '3',
    steps: [
      { operation: '0.1 + 0.2', result: '0.3' },
      { operation: '0.3 × 10', result: '3' },
    ],
  })
  const divideByZero = await calculate('{"expression":"1/0"}')
  assert.equal(divideByZero.status, 422)
  assert.deepEqual(await divideByZero.json(), { code: 'DIVIDE_BY_ZERO', position: 1 })
  assert.equal((await calculate('{"expression":12}')).status, 400)
  assert.equal((await calculate('{"expression":"1"} {}')).status, 400)
  assert.equal((await calculate(JSON.stringify({ expression: '1'.repeat(4096) }))).status, 413)
  console.log('Static page, Java health, calculation and error responses verified.')
} catch (error) {
  console.error(output)
  throw error
} finally {
  server.kill()
}
