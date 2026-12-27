import type { ResultFormat } from './engine'

export type HistoryItem = { expression: string; result: string; format?: ResultFormat }

function csvCell(value: string) {
  // Spreadsheet apps can evaluate a formula even when the CSV field is quoted.
  const safe = /^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(value) ? "'" + value : value
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function exportHistory(items: HistoryItem[], format: 'csv' | 'json') {
  if (format === 'json') {
    return new Blob([JSON.stringify({ version: 1, entries: items }, null, 2) + '\n'], {
      type: 'application/json',
    })
  }
  const rows = [
    ['expression', 'result', 'scale', 'rounding'],
    ...items.map(item => [
      item.expression,
      item.result,
      String(item.format?.scale ?? ''),
      item.format?.rounding ?? '',
    ]),
  ]
  return new Blob(['\uFEFF', rows.map(row => row.map(csvCell).join(',')).join('\r\n'), '\r\n'], {
    type: 'text/csv;charset=utf-8',
  })
}
