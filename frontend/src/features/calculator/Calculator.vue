<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowRight, Check, ChevronDown, Clipboard, Delete, FlaskConical, History, Link2, ListTree, RotateCw } from '@lucide/vue'
import { evaluate, ExpressionError, type Evaluation, type ResultFormat, type Rounding } from './engine'
import { exportHistory, type HistoryItem } from './history-export'
import { calculateInJava, javaAvailable, type JavaEvaluation } from './java-api'

const defaults = '(0.1 + 0.2) × 10'
const examples = [
  { label: '小数精度', expression: defaults },
  { label: '无限小数', expression: '1 ÷ 3' },
  { label: '科学函数', expression: 'sqrt(2) + pct(25)' },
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
  DEPTH_LIMIT: '括号最多嵌套 32 层。',
  EXPECTED_PAREN: '请在函数名后输入左括号。',
  FUNCTION_ARITY: '函数参数数量有误，请检查逗号和括号。',
  FUNCTION_DOMAIN: '平方根的参数必须大于或等于零。',
  SCALE_LIMIT: '小数位数必须是 0 到 34 之间的整数。',
}

type EngineMode = 'java' | 'browser'
type EngineState = 'browser' | 'pending' | 'java' | 'fallback' | 'java-error'
const storageKey = 'precision-portfolio-history-v1'

function parseScale(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^(?:0|[1-9][0-9]?)$/.test(value)) return undefined
  const scale = Number(value)
  return scale <= 34 ? scale : undefined
}

function readHistory(): HistoryItem[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (!Array.isArray(stored)) return []
    return stored.flatMap((item): HistoryItem[] => {
      if (!item || typeof item.expression !== 'string' || item.expression.length > 256 ||
          typeof item.result !== 'string' || item.result.length > 240) return []
      const scale = parseScale(String(item.format?.scale))
      const rounding = item.format?.rounding === 'HALF_UP' ? 'HALF_UP' : 'HALF_EVEN'
      return [{ expression: item.expression, result: item.result, format: scale === undefined ? undefined : { scale, rounding } }]
    }).slice(0, 12)
  } catch {
    return []
  }
}

const query = new URLSearchParams(window.location.search)
const shared = query.get('expr')
const expression = ref((shared ?? defaults).slice(0, 256))
const history = ref(readHistory())
const input = ref<HTMLInputElement | null>(null)
const tab = ref<'steps' | 'history'>('steps')
const replay = ref<number | null>(null)
const stepList = ref<HTMLOListElement | null>(null)
const submitted = ref(shared !== null)
const notice = ref('')
const scale = ref(parseScale(query.get('scale'))?.toString() ?? '')
const rounding = ref<Rounding>(query.get('rounding') === 'HALF_UP' ? 'HALF_UP' : 'HALF_EVEN')
const format = computed<ResultFormat | undefined>(() => {
  const parsed = parseScale(scale.value)
  return parsed === undefined ? undefined : { scale: parsed, rounding: rounding.value }
})
const mode = ref<EngineMode>(javaAvailable ? 'java' : 'browser')
const engineState = ref<EngineState>('browser')
const remote = ref<JavaEvaluation>()
const remoteError = ref<ExpressionError>()
const retry = ref(0)
let saveOnCompletion = false

const preview = computed<{ value?: Evaluation; error?: ExpressionError }>(() => {
  if (!expression.value.trim()) return {}
  try { return { value: evaluate(expression.value, format.value) } }
  catch (error) {
    if (error instanceof ExpressionError) return { error }
    throw error
  }
})
const result = computed(() => remoteError.value ? undefined : remote.value ?? preview.value.value)
const steps = computed(() => result.value?.steps ?? [])
const visibleSteps = computed(() => replay.value === null ? steps.value : steps.value.slice(0, replay.value))
const beforeRounding = computed(() => {
  const last = steps.value.at(-1)?.result
  return format.value && last !== result.value?.result ? last : undefined
})
const errorMessage = computed(() => {
  if (!submitted.value) return ''
  const error = remoteError.value ?? preview.value.error
  if (!error) return result.value ? '' : '输入算式后再计算。'
  return '第 ' + (error.position + 1) + ' 个字符附近。' + (errors[error.code] ?? 'Java 引擎拒绝了这个算式。')
})
const engineLabel: Record<EngineState, string> = {
  browser: '浏览器引擎',
  pending: 'Java 计算中',
  java: 'Java 引擎',
  fallback: '浏览器引擎 · 已降级',
  'java-error': 'Java 返回表达式错误',
}
const agreement = computed(() => {
  const local = preview.value.value
  const server = remote.value
  if (!local || !server) return ''
  const same = server.result === local.result && server.steps.length === local.steps.length &&
    server.steps.every((step, index) => {
      const expected = local.steps[index]
      return step.operation === expected.operation && step.result === expected.result &&
        step.operator === expected.operator && step.operands.length === expected.operands.length &&
        step.operands.every((operand, position) => operand === expected.operands[position])
    })
  return same ? '与浏览器核对一致' : '两套引擎存在差异'
})

watch([expression, format], () => {
  submitted.value = false
  notice.value = ''
  saveOnCompletion = false
})

watch([expression, format, mode, tab], () => { replay.value = null })
watch(() => steps.value.length, length => {
  if (replay.value !== null && (length === 0 || replay.value > length)) replay.value = null
})

watch([expression, format, mode, retry], ([next, output, engine], _old, onCleanup) => {
  remote.value = undefined
  remoteError.value = undefined
  engineState.value = 'browser'
  // Use the local parser to detect incomplete drafts before making network requests.
  if (engine !== 'java' || !preview.value.value) {
    if (saveOnCompletion) {
      saveOnCompletion = false
      saveResult()
    }
    return
  }

  const controller = new AbortController()
  engineState.value = 'pending'
  const timer = setTimeout(async () => {
    try {
      const calculated = await calculateInJava(next, output, controller.signal)
      if (controller.signal.aborted) return
      remote.value = calculated
      engineState.value = 'java'
    } catch (error) {
      if (controller.signal.aborted) return
      if (error instanceof ExpressionError) {
        remoteError.value = error
        engineState.value = 'java-error'
        submitted.value = true
      } else {
        engineState.value = 'fallback'
      }
    }
    if (saveOnCompletion) {
      saveOnCompletion = false
      saveResult()
    }
  }, 250)
  onCleanup(() => {
    clearTimeout(timer)
    controller.abort()
  })
}, { immediate: true })

watch(history, (items) => {
  try { localStorage.setItem(storageKey, JSON.stringify(items)) }
  catch { /* The current session still keeps its history. */ }
})

function sameFormat(left: ResultFormat | undefined, right: ResultFormat | undefined) {
  return left?.scale === right?.scale && left?.rounding === right?.rounding
}

function saveResult() {
  if (!result.value) return
  const entry = { expression: expression.value, result: result.value.result, format: format.value }
  history.value = [entry, ...history.value.filter(item =>
    item.expression !== entry.expression || !sameFormat(item.format, entry.format),
  )].slice(0, 12)
  notice.value = '计算已保存到本地历史。'
}

function submit() {
  submitted.value = true
  tab.value = 'steps'
  if (engineState.value === 'pending') saveOnCompletion = true
  else saveResult()
}

async function restore(item: HistoryItem) {
  scale.value = item.format?.scale.toString() ?? ''
  rounding.value = item.format?.rounding ?? 'HALF_EVEN'
  await load(item.expression)
}

async function moveReplay(position: number) {
  replay.value = position
  await nextTick()
  if (stepList.value) stepList.value.scrollTop = position < 2 ? 0 : stepList.value.scrollHeight
}

function downloadHistory(fileFormat: 'csv' | 'json') {
  if (!history.value.length) return
  const url = URL.createObjectURL(exportHistory(history.value, fileFormat))
  const link = document.createElement('a')
  link.href = url
  link.download = 'precision-history.' + fileFormat
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  notice.value = '已导出 ' + fileFormat.toUpperCase() + ' 历史记录。'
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

async function copy(kind: 'result' | 'link' | 'steps') {
  if (!result.value) return
  const url = new URL(window.location.href)
  url.searchParams.set('expr', expression.value)
  url.searchParams.delete('scale')
  url.searchParams.delete('rounding')
  if (format.value) {
    url.searchParams.set('scale', String(format.value.scale))
    url.searchParams.set('rounding', format.value.rounding)
  }
  url.hash = 'calculator'
  const value = {
    link: url.href,
    result: result.value.result,
    steps: result.value.steps.map(step => step.operation + ' = ' + step.result).join('\n'),
  }[kind]
  try {
    await navigator.clipboard.writeText(value)
    notice.value = { link: '算式链接已复制。', result: '结果已复制。', steps: '求值步骤已复制。' }[kind]
  } catch {
    notice.value = '当前浏览器无法访问剪贴板。'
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
      <span class="browser-status" :data-state="engineState" role="status"><span></span>{{ engineLabel[engineState] }}</span>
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

      <div v-if="javaAvailable" class="engine-options">
        <label class="engine-select">计算引擎
          <select v-model="mode">
            <option value="java">优先 Java</option>
            <option value="browser">只用浏览器</option>
          </select>
        </label>
        <span v-if="engineState === 'pending'" class="engine-note">显示浏览器预览</span>
        <button v-if="engineState === 'fallback'" type="button" class="retry-button" @click="retry++">
          <RotateCw :size="14" aria-hidden="true" /> 重试 Java
        </button>
      </div>
      <p v-if="engineState === 'fallback'" class="engine-note fallback-note" role="status">Java 暂时不可用，当前结果由浏览器计算。</p>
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
      <details class="advanced">
        <summary><ChevronDown :size="14" aria-hidden="true" /> 函数与结果精度</summary>
        <div class="function-tools" aria-label="插入函数或常量">
          <button v-for="name in ['sqrt', 'abs', 'pct', 'round', 'min', 'max', 'pi', 'e']"
            :key="name" type="button" @click="press(name === 'pi' || name === 'e' ? name : name + '(')">{{ name }}</button>
          <button type="button" aria-label="插入参数分隔符" @click="press(',')">,</button>
        </div>
        <div class="format-tools">
          <label>结果小数位
            <select v-model="scale" aria-label="结果小数位">
              <option value="">自动</option>
              <option v-for="places in 35" :key="places" :value="String(places - 1)">{{ places - 1 }}</option>
            </select>
          </label>
          <label>结果舍入
            <select v-model="rounding" aria-label="结果舍入" :disabled="scale === ''">
              <option value="HALF_EVEN">舍入到偶数</option>
              <option value="HALF_UP">四舍五入</option>
            </select>
          </label>
        </div>
        <p class="engine-note">中间运算固定为 34 位有效数字。pct(25) 得到 0.25，% 用于取余。</p>
      </details>
      <p id="calculator-hint" class="keyboard-hint">Enter 计算 · Esc 清空 · % 取余</p>
    </form>

    <div class="inspection">
      <div class="inspection-bar">
        <div class="trace-tabs" role="group" aria-label="结果详情">
          <button type="button" :aria-pressed="tab === 'steps'" @click="tab = 'steps'"><ListTree :size="16" aria-hidden="true" /> 求值步骤</button>
          <button type="button" :aria-pressed="tab === 'history'" @click="tab = 'history'"><History :size="16" aria-hidden="true" /> 历史<span v-if="history.length"> {{ history.length }}</span></button>
        </div>
        <button v-if="tab === 'steps' && steps.length" type="button" class="verify" @click="copy('steps')">
          <Clipboard :size="14" aria-hidden="true" /> 复制步骤
        </button>
      </div>

      <div v-if="tab === 'steps' && steps.length > 1" class="trace-actions" role="group" aria-label="步骤回放">
        <button type="button" @click="replay === null ? moveReplay(1) : replay = null">
          {{ replay === null ? '逐步回放' : '查看全部' }}
        </button>
        <template v-if="replay !== null">
          <button type="button" :aria-disabled="replay <= 1" @click="replay > 1 && moveReplay(replay - 1)">上一步</button>
          <span role="status">第 {{ replay }} / {{ steps.length }} 步</span>
          <button type="button" :aria-disabled="replay >= steps.length" @click="replay < steps.length && moveReplay(replay + 1)">下一步</button>
        </template>
      </div>
      <ol v-if="tab === 'steps' && steps.length" ref="stepList" class="steps" aria-label="计算过程">
        <li v-for="(step, index) in visibleSteps" :key="index" :data-operator="step.operator"
          :aria-current="replay === index + 1 ? 'step' : undefined">
          <span class="step-number">{{ index + 1 }}</span><span>{{ step.operation }}</span><strong>= {{ step.result }}</strong>
        </li>
      </ol>
      <p v-else-if="tab === 'steps'" class="empty-state">{{ result ? '这个算式只包含一个数值。' : '输入一个有效算式，查看求值步骤。' }}</p>
      <div v-else class="history-panel">
        <p v-if="!history.length" class="empty-state">按 Enter 或点击计算后，结果会保存在这里。</p>
        <template v-else>
          <button v-for="(item, index) in history" :key="index" type="button" class="history-item" @click="restore(item)">
            <span>{{ item.expression }}</span><strong>{{ item.result }}</strong>
          </button>
          <div class="trace-actions" role="group" aria-label="历史操作">
            <button type="button" @click="downloadHistory('csv')">导出 CSV</button>
            <button type="button" @click="downloadHistory('json')">导出 JSON</button>
            <button type="button" @click="history = []; notice = '历史已清空。'">清空历史</button>
          </div>
        </template>
      </div>
      <p v-if="tab === 'steps' && beforeRounding && visibleSteps.length === steps.length" class="rounding-note">
        结果舍入 · {{ beforeRounding }} → {{ result?.result }}
      </p>
      <details v-if="remote" class="static-note request-details">
        <summary><ChevronDown :size="14" aria-hidden="true" /> {{ agreement || 'Java 计算详情' }}</summary>
        <dl>
          <div><dt>服务端求值</dt><dd>{{ (remote.elapsedMicros / 1000).toFixed(3) }} ms</dd></div>
          <div v-if="remote.traceId"><dt>请求编号</dt><dd>{{ remote.traceId }}</dd></div>
        </dl>
      </details>
      <p v-if="notice" class="notice" role="status"><Check :size="14" aria-hidden="true" />{{ notice }}</p>
      <p v-if="!javaAvailable" class="engine-note">
        此站点使用浏览器引擎。<a href="https://github.com/liu826041/precision-portfolio#全栈运行">查看 Java 全栈运行方式</a>
      </p>
    </div>
  </section>
</template>
