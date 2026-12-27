import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

const javaEndpoint = '**/api/calc/evaluate'

test('verifies Java results, falls back on a network failure and can reconnect', async ({ page }) => {
  const response = page.waitForResponse(reply => reply.url().endsWith('/api/calc/evaluate') && reply.ok())
  await page.goto('/')
  const traceId = (await response).headers()['x-trace-id']
  expect(traceId).toMatch(/^[0-9a-f-]{36}$/u)
  const calculator = page.getByRole('region', { name: '表达式工作台' })
  const engine = calculator.locator('[data-state]')
  const output = page.getByLabel('计算结果')
  await expect(engine).toHaveAttribute('data-state', 'java')
  await expect(output).toHaveText('3')
  await page.getByText('与浏览器核对一致', { exact: true }).click()
  await expect(page.getByText(traceId)).toBeVisible()

  if (process.env.JAVA_EVIDENCE_PATH) {
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await calculator.screenshot({ path: process.env.JAVA_EVIDENCE_PATH })
  }

  await page.route(javaEndpoint, route => route.abort('internetdisconnected'))
  await page.getByLabel('算式', { exact: true }).fill('0.1 + 0.2')
  await expect(engine).toHaveAttribute('data-state', 'fallback')
  await expect(output).toHaveText('0.3')
  await expect(page.getByText(traceId)).toHaveCount(0)

  await page.unroute(javaEndpoint)
  await page.getByRole('button', { name: '重试 Java' }).click()
  await expect(engine).toHaveAttribute('data-state', 'java')
  await expect(output).toHaveText('0.3')
  await expect(page.getByText('与浏览器核对一致', { exact: true })).toBeVisible()
})

test('shares precision settings, replays steps and exports history', async ({ context, page }) => {
  const query = new URLSearchParams({ expr: '+sqrt(4) + pct(25)', scale: '1', rounding: 'HALF_UP' })
  await page.goto('/?' + query)
  await expect(page.getByLabel('计算结果')).toHaveText('2.3')
  await expect(page.locator('[data-state]')).toHaveAttribute('data-state', 'java')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByRole('button', { name: '分享算式' }).click()
  await expect(page.getByText('算式链接已复制。')).toBeVisible()
  const share = new URL(await page.evaluate(() => navigator.clipboard.readText()))
  expect(Object.fromEntries(share.searchParams)).toEqual(Object.fromEntries(query))
  expect(share.hash).toBe('#calculator')
  const steps = page.getByRole('list', { name: '计算过程' }).getByRole('listitem')
  await page.getByRole('button', { name: '逐步回放' }).click()
  await expect(steps).toHaveCount(1)
  await expect(steps.first()).toHaveText(/sqrt\(4\).*2/u)
  await page.getByRole('button', { name: '下一步' }).click()
  await expect(steps).toHaveCount(2)
  await expect(steps.last()).toHaveAttribute('aria-current', 'step')
  await page.getByRole('button', { name: '上一步' }).click()
  await expect(steps).toHaveCount(1)
  await page.getByRole('button', { name: '查看全部' }).click()
  await expect(steps.last()).toHaveText(/2 \+ 0\.25.*2\.25/u)
  await expect(page.getByText('结果舍入 · 2.25 → 2.3')).toBeVisible()

  const input = page.getByLabel('算式', { exact: true })
  await input.press('Enter')
  await expect(page.getByText('计算已保存到本地历史。')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: /^历史/u }).click()
  const jsonDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 JSON' }).click()
  const json = await jsonDownload
  expect(json.suggestedFilename()).toBe('precision-history.json')
  expect(JSON.parse(await readFile(await json.path(), 'utf8'))).toEqual({
    version: 1,
    entries: [{ expression: '+sqrt(4) + pct(25)', result: '2.3', format: { scale: 1, rounding: 'HALF_UP' } }],
  })
  const csvDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 CSV' }).click()
  const csv = await csvDownload
  expect(csv.suggestedFilename()).toBe('precision-history.csv')
  expect(await readFile(await csv.path(), 'utf8')).toBe(
    '\uFEFF"expression","result","scale","rounding"\r\n"\'+sqrt(4) + pct(25)","2.3","1","HALF_UP"\r\n',
  )

  await input.fill('9')
  await page.getByRole('button', { name: '+sqrt(4) + pct(25) 2.3', exact: true }).click()
  await expect(input).toHaveValue('+sqrt(4) + pct(25)')
  await expect(page.getByLabel('结果小数位')).toHaveValue('1')
  await expect(page.getByLabel('结果舍入')).toHaveValue('HALF_UP')
})
