import { ExpressionError, significantDigits, type Evaluation, type ResultFormat, type Step } from './engine'

export type JavaEvaluation = Evaluation & { elapsedMicros: number; traceId: string | null }
type RemotePayload = {
  result: string
  steps: Step[]
  elapsedMicros: number
  precision: { significantDigits: number; arithmeticRounding: string; outputFormat?: ResultFormat | null }
}

const externalOrigin = (import.meta.env.VITE_CALC_API_ORIGIN ?? '').trim().replace(/\/+$/, '')
export const javaAvailable = import.meta.env.VITE_JAVA_MODE !== 'pages' || externalOrigin !== ''
const endpoint = externalOrigin + '/api/calc/evaluate'

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function isStep(value: unknown): value is Step {
  return isObject(value) && typeof value.operation === 'string' && typeof value.result === 'string' &&
    typeof value.operator === 'string' && Array.isArray(value.operands) &&
    value.operands.every(operand => typeof operand === 'string')
}

function isCalculation(value: unknown): value is RemotePayload {
  return isObject(value) && typeof value.result === 'string' && typeof value.elapsedMicros === 'number' &&
    Number.isSafeInteger(value.elapsedMicros) && value.elapsedMicros >= 0 &&
    Array.isArray(value.steps) && value.steps.every(isStep) && isObject(value.precision) &&
    value.precision.significantDigits === significantDigits && value.precision.arithmeticRounding === 'HALF_EVEN'
}

export async function calculateInJava(expression: string, format: ResultFormat | undefined, signal: AbortSignal): Promise<JavaEvaluation> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expression, format }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(2500)]),
  })
  if (response.status === 422) {
    const body: unknown = await response.json()
    if (isObject(body) && typeof body.code === 'string' && typeof body.position === 'number') {
      throw new ExpressionError(body.code, body.position)
    }
  }
  if (!response.ok) throw new Error('Calculation API returned ' + response.status)
  const body: unknown = await response.json()
  if (!isCalculation(body)) throw new Error('Unexpected calculation response')
  const received = body.precision.outputFormat
  if (received?.scale !== format?.scale || received?.rounding !== format?.rounding) {
    throw new Error('Unexpected output precision')
  }
  return { result: body.result, steps: body.steps, elapsedMicros: body.elapsedMicros, traceId: response.headers.get('X-Trace-Id') }
}
