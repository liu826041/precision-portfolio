<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowRight, Check, ChevronDown, Clipboard, Delete, FlaskConical, History, Link2, ListTree, Server } from '@lucide/vue'
import { evaluate, ExpressionError, type Evaluation } from './engine'

const defaults = '(0.1 + 0.2) × 10'
const examples = [
  { label: '小数精度', expression: defaults },
  { label: '无限小数', expression: '1 ÷ 3' },
  { label: '运算优先级', expression: '−2^2 + 3 × 5' },
]
const keys = [
  { text: 'C', label: '清除', kind: 'clear' }, { text: '(', label: '左括号', kind: 'operator' },
  { text: ')', label: '右括号', kind: 'operator' }, { text: '⌫', label: '退格', kind: 'action' },
  ...['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '^', '+', '%', '='].map(text => ({
    text, label: ({ '÷': '除', '×': '乘', '−': '减', '+': '加', '^': '乘方', '%': '取余', '=': '计算', '.': '小数点' } as Record<string, string>)[text] ?? text,
    kind: text === '=' ? 'equals' : '÷×−+^%'.includes(text) ? 'operator' : 'number',
  })),
]
const errors: Record<string, string> = {
  EXPRESSION_LIMIT: '算式最多支持 256 个字符。',
  NUMBER_LIMIT: '单个数字最多支持 64 个字符。',
  INVALID_CHARACTER: '请使用数字、括号和受支持的运算符。',
  UNEXPECTED_TOKEN: '这里需要一个运算符，请检查相邻的数字或括号。',
  EXPECTED_NUMBER: '请补全数字或括号中的算式。',
  MISSING_PAREN: '请补全右括号。',
  DIVIDE_BY_ZERO: '除数不能为零。',
  POWER_LIMIT: '指数必须是 −32 到 32 之间的整数。',
  RESULT_LIMIT: '结果的数量级超出了支持范围。',
}

type HistoryItem = { expression: string; result: string }
const storageKey = 'precision-portfolio-history-v1'
function readHistory(): HistoryItem[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(stored) ? stored.filter(item =>
      item && typeof item.expression === 'string' && item.expression.length <= 256 &&
      typeof item.result === 'string' && item.result.length <= 240,
    ).slice(0, 12) : []
  } catch {
    return []
  }
}

const shared = new URLSearchParams(window.location.search).get('expr')
const expression = ref((shared ?? defaults).slice(0, 256))
const history = ref(readHistory())
const input = ref<HTMLInputElement | null>(null)
const tab = ref<'steps' | 'history'>('steps')
const submitted = ref(shared !== null)
const notice = ref('')
const verification = ref('')
const verifying = ref(false)
const hasBackend = import.meta.env.VITE_JAVA_MODE !== 'disabled'
let request: AbortController | undefined

const preview = computed<{ value?: Evaluation; error?: ExpressionError }>(() => {
  if (!expression.value.trim()) return {}
  try { return { value: evaluate(expression.value) } }
  catch (error) {
    if (error instanceof ExpressionError) return { error }
    throw error
  }
})
const result = computed(() => preview.value.value)
const errorMessage = computed(() => {
  if (!submitted.value) return ''
  const error = preview.value.error
  if (!error) return result.value ? '' : '输入算式后再计算。'
  return '第 ' + (error.position + 1) + ' 个字符附近。' + errors[error.code]
})

watch(expression, () => {
  submitted.value = false
  notice.value = ''
  verification.value = ''
  request?.abort()
})

watch(history, (items) => {
  try { localStorage.setItem(storageKey, JSON.stringify(items)) }
  catch { /* The current session still keeps its history. */ }
})
onBeforeUnmount(() => request?.abort())

function submit() {
  submitted.value = true
  tab.value = 'steps'
  if (!result.value) return
  const entry = { expression: expression.value, result: result.value.result }
  history.value = [entry, ...history.value.filter(item => item.expression !== entry.expression)].slice(0, 12)
  notice.value = '计算已保存到本地历史。'
}

async function load(value: string) {
  expression.value = value
  tab.value = 'steps'
  await nextTick()
  input.value?.focus({ preventScroll: true })
  input.value?.setSelectionRange(value.length, value.length)
}

async function press(key: string) {
  if (key === '=') { submit(); return }
  if (key === 'C') { await load(''); return }
  const current = expression.value
  const start = input.value?.selectionStart ?? current.length
  const end = input.value?.selectionEnd ?? start
  const deleteFrom = key === '⌫' && start === end ? Math.max(0, start - 1) : start
  const inserted = key === '⌫' ? '' : key
  const next = current.slice(0, deleteFrom) + inserted + current.slice(end)
  if (next.length > 256) { notice.value = '算式最多支持 256 个字符。'; return }
  expression.value = next
  await nextTick()
  input.value?.focus({ preventScroll: true })
  const caret = deleteFrom + inserted.length
  input.value?.setSelectionRange(caret, caret)
}

async function copy(kind: 'result' | 'link') {
  if (!result.value) return
  const url = new URL(window.location.href)
  url.searchParams.set('expr', expression.value)
  url.hash = 'calculator'
  try {
    await navigator.clipboard.writeText(kind === 'link' ? url.href : result.value.result)
    notice.value = kind === 'link' ? '算式链接已复制。' : '结果已复制。'
  } catch {
    notice.value = '当前浏览器无法访问剪贴板。'
  }
}

async function verify() {
  const local = result.value
  if (!local || verifying.value || !hasBackend) return
  const controller = new AbortController()
  request = controller
  verifying.value = true
  verification.value = ''
  try {
    const response = await fetch('/api/calc/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expression: expression.value }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
    })
    if (!response.ok) throw new Error('API returned ' + response.status)
    const remote = await response.json() as Evaluation
    if (controller.signal.aborted) return
    const matches = remote.result === local.result && Array.isArray(remote.steps) &&
      remote.steps.length === local.steps.length && remote.steps.every((step, index) =>
        step.operation === local.steps[index].operation && step.result === local.steps[index].result,
      )
    verification.value = matches ? 'Java 核算通过，结果与求值步骤一致。' : '两套引擎的结果或步骤存在差异。'
  } catch {
    if (!controller.signal.aborted) verification.value = 'Java 服务暂时不可用，浏览器仍可计算。'
  } finally {
    if (request === controller) {
      verifying.value = false
      request = undefined
    }
  }
}
</script>

<template>
  <section id="calculator" class="calculator" aria-labelledby="calculator-title">
    <header class="calc-header">
      <span class="calc-icon"><FlaskConical :size="19" aria-hidden="true" /></span>
      <div class="calc-name">
        <h2 id="calculator-title">表达式工作台</h2>
        <p>高精度十进制计算</p>
      </div>
      <span class="browser-status"><span></span>浏览器计算</span>
    </header>

    <form class="calc-main" @submit.prevent="submit" @keydown.esc.prevent="load('')">
      <div class="screen">
        <label for="expression">算式</label>
        <input id="expression" ref="input" v-model="expression" maxlength="256" autocomplete="off"
          spellcheck="false" placeholder="例如 0.1 + 0.2" aria-describedby="calculator-hint"
          :aria-invalid="Boolean(errorMessage)">
        <div class="result-line">
          <output for="expression" aria-label="计算结果" :title="result?.result">{{ result?.result ?? '—' }}</output>
          <button type="button" class="icon-button" aria-label="复制结果" title="复制结果" :disabled="!result" @click="copy('result')">
            <Clipboard :size="16" aria-hidden="true" />
          </button>
          <button type="button" class="icon-button" aria-label="分享算式" title="复制算式链接" :disabled="!result" @click="copy('link')">
            <Link2 :size="18" aria-hidden="true" />
          </button>
        </div>
        <p v-if="errorMessage" class="error-message" role="alert">{{ errorMessage }}</p>
      </div>

      <div class="sample-row">
        <button v-for="example in examples" :key="example.expression" type="button" :aria-pressed="expression === example.expression"
          @click="load(example.expression)">{{ example.label }}</button>
      </div>

      <div class="keypad">
        <button v-for="key in keys" :key="key.text" type="button" :aria-label="key.label" :class="'key-' + key.kind"
          @click="press(key.text)">
          <Delete v-if="key.text === '⌫'" :size="17" aria-hidden="true" />
          <template v-else-if="key.text === '='">{{ key.text }} <span>计算</span><ArrowRight :size="16" aria-hidden="true" /></template>
          <template v-else>{{ key.text }}</template>
        </button>
      </div>
      <p id="calculator-hint" class="keyboard-hint">Enter 计算 · Esc 清空 · % 取余</p>
    </form>

    <div class="inspection">
      <div class="inspection-bar">
        <div class="trace-tabs" role="group" aria-label="结果详情">
          <button type="button" :aria-pressed="tab === 'steps'" @click="tab = 'steps'"><ListTree :size="16" aria-hidden="true" /> 求值步骤</button>
          <button type="button" :aria-pressed="tab === 'history'" @click="tab = 'history'"><History :size="16" aria-hidden="true" /> 历史<span v-if="history.length"> {{ history.length }}</span></button>
        </div>
        <button v-if="hasBackend" type="button" class="verify" :disabled="!result || verifying" @click="verify">
          <Server :size="15" aria-hidden="true" /> {{ verifying ? '核算中' : 'Java 核算' }}
        </button>
      </div>

      <ol v-if="tab === 'steps' && result?.steps.length" class="steps">
        <li v-for="(step, index) in result.steps" :key="index">
          <span class="step-number">{{ index + 1 }}</span><span>{{ step.operation }}</span><strong>= {{ step.result }}</strong>
        </li>
      </ol>
      <p v-else-if="tab === 'steps'" class="empty-state">{{ result ? '这个算式只包含一个数值。' : '输入一个有效算式，查看求值步骤。' }}</p>
      <div v-else class="history-panel">
        <p v-if="!history.length" class="empty-state">按 Enter 或点击计算后，结果会保存在这里。</p>
        <template v-else>
          <button v-for="item in history" :key="item.expression" type="button" class="history-item" @click="load(item.expression)">
            <span>{{ item.expression }}</span><strong>{{ item.result }}</strong>
          </button>
          <button type="button" class="clear-history" @click="history = []; notice = '历史已清空。'">清空历史</button>
        </template>
      </div>
      <p v-if="verification" class="verification" role="status">{{ verification }}</p>
      <p v-if="notice" class="notice" role="status"><Check :size="14" aria-hidden="true" />{{ notice }}</p>
      <details v-if="!hasBackend" class="static-note">
        <summary><ChevronDown :size="14" aria-hidden="true" /> Java 服务使用方式</summary>
        <p>此页面在浏览器中计算。仓库 README 提供 Java 核算服务的启动命令。</p>
      </details>
    </div>
  </section>
</template>
