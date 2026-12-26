import Decimal from 'decimal.js'

const significantDigits = 34
const maxLength = 256
const maxNumberLength = 64
const maxAdjustedExponent = 200
const maxPower = 32
const Dec = Decimal.clone({ precision: significantDigits, rounding: Decimal.ROUND_HALF_EVEN, modulo: Decimal.ROUND_DOWN })
// Integral powers are evaluated exactly within the expression bounds, then rounded once.
const Wide = Decimal.clone({ precision: significantDigits * maxPower + 2, rounding: Decimal.ROUND_HALF_EVEN })

export type Step = { operation: string; result: string }
export type Evaluation = { result: string; steps: Step[] }
type SymbolToken = '+' | '-' | '*' | '/' | '%' | '^' | '(' | ')'
type Binary = Exclude<SymbolToken, '(' | ')'>
type Token = { kind: 'number' | SymbolToken | 'end'; text: string; offset: number }

export class ExpressionError extends Error {
  readonly code: string
  readonly position: number

  constructor(code: string, position: number) {
    super(code)
    this.code = code
    this.position = position
  }
}

const ASCII_SYMBOLS: Record<string, SymbolToken> = {
  '+': '+', '-': '-', '*': '*', '/': '/', '%': '%', '^': '^', '(': '(', ')': ')',
  '×': '*', '÷': '/', '−': '-',
}
const DISPLAY = { '+': '+', '-': '−', '*': '×', '/': '÷', '%': '%', '^': '^' }

function lex(source: string): Token[] {
  if (source.length > maxLength) throw new ExpressionError('EXPRESSION_LIMIT', maxLength)
  const number = /(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)/y
  const tokens: Token[] = []
  for (let offset = 0; offset < source.length;) {
    const character = source[offset]
    const symbol = ASCII_SYMBOLS[character]
    if (/[ \t\r\n]/.test(character)) {
      offset++
    } else if (symbol) {
      tokens.push({ kind: symbol, text: symbol, offset })
      offset++
    } else {
      number.lastIndex = offset
      const match = number.exec(source)
      if (!match) throw new ExpressionError('INVALID_CHARACTER', offset)
      if (match[0].length > maxNumberLength) throw new ExpressionError('NUMBER_LIMIT', offset)
      tokens.push({ kind: 'number', text: match[0], offset })
      offset = number.lastIndex
    }
  }
  tokens.push({ kind: 'end', text: '', offset: source.length })
  return tokens
}

function plain(value: Decimal): string {
  return value.isZero() ? '0' : value.toFixed()
}

class Parser {
  private cursor = 0
  readonly steps: Step[] = []

  private readonly tokens: Token[]

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  parse(): Evaluation {
    const value = this.sum()
    if (this.current.kind !== 'end') throw new ExpressionError('UNEXPECTED_TOKEN', this.current.offset)
    return { result: plain(value), steps: this.steps }
  }

  private get current() { return this.tokens[this.cursor] }

  private consume() { return this.tokens[this.cursor++] }

  private sum(): Decimal {
    let value = this.product()
    while (this.current.kind === '+' || this.current.kind === '-') {
      const token = this.consume()
      value = this.calculate(token, value, this.product())
    }
    return value
  }

  private product(): Decimal {
    let value = this.signed()
    while (this.current.kind === '*' || this.current.kind === '/' || this.current.kind === '%') {
      const token = this.consume()
      value = this.calculate(token, value, this.signed())
    }
    return value
  }

  private signed(): Decimal {
    if (this.current.kind === '+' || this.current.kind === '-') {
      const token = this.consume()
      const original = this.signed()
      if (token.kind === '+') return original
      const result = original.negated()
      this.steps.push({ operation: '−(' + plain(original) + ')', result: plain(result) })
      return result
    }
    const base = this.atom()
    if (this.current.kind !== '^') return base
    return this.calculate(this.consume(), base, this.signed())
  }

  private atom(): Decimal {
    const token = this.consume()
    if (token.kind === 'number') return this.bound(new Dec(token.text).toSignificantDigits(significantDigits), token)
    if (token.kind === '(') {
      const value = this.sum()
      if (this.current.kind !== ')') throw new ExpressionError('MISSING_PAREN', this.current.offset)
      this.consume()
      return value
    }
    throw new ExpressionError('EXPECTED_NUMBER', token.offset)
  }

  private bound(value: Decimal, token: Token) {
    if (!value.isFinite() || (!value.isZero() && Math.abs(value.e) > maxAdjustedExponent)) {
      throw new ExpressionError('RESULT_LIMIT', token.offset)
    }
    return value
  }

  private calculate(token: Token, left: Decimal, right: Decimal): Decimal {
    const op = token.kind as Binary
    let value: Decimal
    switch (op) {
      case '+': value = left.plus(right); break
      case '-': value = left.minus(right); break
      case '*': value = left.times(right); break
      case '/':
      case '%':
        if (right.isZero()) throw new ExpressionError('DIVIDE_BY_ZERO', token.offset)
        value = op === '/' ? left.dividedBy(right) : left.modulo(right)
        break
      case '^': {
        if (!right.isInteger() || right.abs().greaterThan(maxPower)) {
          throw new ExpressionError('POWER_LIMIT', token.offset)
        }
        const exponent = right.toNumber()
        if (left.isZero() && exponent < 0) throw new ExpressionError('DIVIDE_BY_ZERO', token.offset)
        const exact = new Wide(left).pow(Math.abs(exponent))
        value = exponent < 0 ? new Dec(1).div(exact) : new Dec(exact).toSignificantDigits(significantDigits)
        break
      }
    }
    this.bound(value, token)
    this.steps.push({
      operation: plain(left) + ' ' + DISPLAY[op] + ' ' + plain(right),
      result: plain(value),
    })
    return value
  }
}

export function evaluate(source: string): Evaluation {
  return new Parser(lex(source)).parse()
}
