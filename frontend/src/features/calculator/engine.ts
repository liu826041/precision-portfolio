import Decimal from 'decimal.js'

export const significantDigits = 34
const maxLength = 256
const maxNumberLength = 64
const maxAdjustedExponent = 200
const maxPower = 32
const maxDepth = 32
const Dec = Decimal.clone({ precision: significantDigits, rounding: Decimal.ROUND_HALF_EVEN, modulo: Decimal.ROUND_DOWN })
// Integral powers are evaluated exactly within the expression bounds, then rounded once.
const Wide = Decimal.clone({ precision: significantDigits * maxPower + 2, rounding: Decimal.ROUND_HALF_EVEN })
const constants = {
  pi: '3.1415926535897932384626433832795028841971',
  e: '2.7182818284590452353602874713526624977572',
}
const arity = { sqrt: 1, abs: 1, pct: 1, round: 2, min: 2, max: 2 }

export type Rounding = 'HALF_EVEN' | 'HALF_UP'
export type ResultFormat = { scale: number; rounding: Rounding }
export type Step = { operation: string; result: string; operator: string; operands: string[] }
export type Evaluation = { result: string; steps: Step[] }
type SymbolToken = '+' | '-' | '*' | '/' | '%' | '^' | '(' | ')' | ','
type Binary = Exclude<SymbolToken, '(' | ')' | ','>
type Token = { kind: 'number' | 'name' | SymbolToken | 'end'; text: string; offset: number }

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
  '+': '+', '-': '-', '*': '*', '/': '/', '%': '%', '^': '^', '(': '(', ')': ')', ',': ',',
  '×': '*', '÷': '/', '−': '-',
}
const DISPLAY = { '+': '+', '-': '−', '*': '×', '/': '÷', '%': '%', '^': '^' }

function lex(source: string): Token[] {
  if (source.length > maxLength) throw new ExpressionError('EXPRESSION_LIMIT', maxLength)
  const literal = /(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)|[a-z]+/y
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
      literal.lastIndex = offset
      const match = literal.exec(source)
      if (!match) throw new ExpressionError('INVALID_CHARACTER', offset)
      const text = match[0]
      const name = /^[a-z]/.test(text)
      if (name && !Object.hasOwn(constants, text) && !Object.hasOwn(arity, text)) {
        throw new ExpressionError('INVALID_CHARACTER', offset)
      }
      if (!name && text.length > maxNumberLength) throw new ExpressionError('NUMBER_LIMIT', offset)
      tokens.push({ kind: name ? 'name' : 'number', text, offset })
      offset = literal.lastIndex
    }
  }
  tokens.push({ kind: 'end', text: '', offset: source.length })
  return tokens
}

function plain(value: Decimal): string {
  return value.isZero() ? '0' : value.toFixed()
}

function fixed(value: Decimal, format: ResultFormat): string {
  const mode = format.rounding === 'HALF_UP' ? Decimal.ROUND_HALF_UP : Decimal.ROUND_HALF_EVEN
  const rounded = value.toDecimalPlaces(format.scale, mode)
  return (rounded.isZero() ? new Dec(0) : rounded).toFixed(format.scale)
}

class Parser {
  private cursor = 0
  private depth = 0
  private readonly steps: Step[] = []
  private readonly tokens: Token[]

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  parse(format?: ResultFormat): Evaluation {
    const value = this.sum()
    if (this.current().kind !== 'end') throw new ExpressionError('UNEXPECTED_TOKEN', this.current().offset)
    return { result: format ? fixed(value, format) : plain(value), steps: this.steps }
  }

  private current() { return this.tokens[this.cursor] }

  private consume() { return this.tokens[this.cursor++] }

  private sum(): Decimal {
    let value = this.product()
    while (this.current().kind === '+' || this.current().kind === '-') {
      const token = this.consume()
      value = this.calculate(token, value, this.product())
    }
    return value
  }

  private product(): Decimal {
    let value = this.signed()
    while (this.current().kind === '*' || this.current().kind === '/' || this.current().kind === '%') {
      const token = this.consume()
      value = this.calculate(token, value, this.signed())
    }
    return value
  }

  private signed(): Decimal {
    if (this.current().kind === '+' || this.current().kind === '-') {
      const token = this.consume()
      const original = this.signed()
      if (token.kind === '+') return original
      const result = original.negated()
      this.record('negate', [original], result, '−(' + plain(original) + ')')
      return result
    }
    const base = this.atom()
    if (this.current().kind !== '^') return base
    return this.calculate(this.consume(), base, this.signed())
  }

  private atom(): Decimal {
    const token = this.consume()
    if (token.kind === 'number') return this.bound(new Dec(token.text).toSignificantDigits(significantDigits), token)
    if (token.kind === 'name') {
      if (Object.hasOwn(constants, token.text)) {
        return new Dec(constants[token.text as keyof typeof constants]).toSignificantDigits(significantDigits)
      }
      return this.call(token)
    }
    if (token.kind === '(') {
      this.enterGroup(token)
      const value = this.sum()
      this.closeGroup()
      return value
    }
    throw new ExpressionError('EXPECTED_NUMBER', token.offset)
  }

  private enterGroup(token: Token) {
    this.depth++
    if (this.depth > maxDepth) throw new ExpressionError('DEPTH_LIMIT', token.offset)
  }

  private closeGroup() {
    if (this.current().kind !== ')') throw new ExpressionError('MISSING_PAREN', this.current().offset)
    this.consume()
    this.depth--
  }

  private call(token: Token): Decimal {
    if (this.current().kind !== '(') throw new ExpressionError('EXPECTED_PAREN', this.current().offset)
    this.enterGroup(this.consume())
    const count = arity[token.text as keyof typeof arity]
    const args: Decimal[] = []
    for (let index = 0; index < count; index++) {
      if (index > 0) {
        if (this.current().kind !== ',') throw new ExpressionError('FUNCTION_ARITY', this.current().offset)
        this.consume()
      }
      if (this.current().kind === ')') throw new ExpressionError('FUNCTION_ARITY', this.current().offset)
      args.push(this.sum())
    }
    if (this.current().kind === ',') throw new ExpressionError('FUNCTION_ARITY', this.current().offset)
    this.closeGroup()

    const [value, other] = args
    let result: Decimal
    switch (token.text) {
      case 'sqrt':
        if (value.lessThan(0)) throw new ExpressionError('FUNCTION_DOMAIN', token.offset)
        result = value.sqrt()
        break
      case 'abs': result = value.abs(); break
      case 'pct': result = value.div(100); break
      case 'min': result = Dec.min(value, other); break
      case 'max': result = Dec.max(value, other); break
      case 'round':
        if (!other.isInteger() || other.lessThan(0) || other.greaterThan(significantDigits)) {
          throw new ExpressionError('SCALE_LIMIT', token.offset)
        }
        result = value.toDecimalPlaces(other.toNumber(), Decimal.ROUND_HALF_EVEN)
        break
      default: throw new Error('Unexpected function: ' + token.text)
    }
    this.bound(result, token)
    this.record(token.text, args, result, token.text + '(' + args.map(plain).join(', ') + ')')
    return result
  }

  private bound(value: Decimal, token: Token) {
    if (!value.isFinite() || (!value.isZero() && Math.abs(value.e) > maxAdjustedExponent)) {
      throw new ExpressionError('RESULT_LIMIT', token.offset)
    }
    return value
  }

  private record(operator: string, values: Decimal[], result: Decimal, operation: string) {
    this.steps.push({ operator, operands: values.map(plain), operation, result: plain(result) })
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
    this.record(op, [left, right], value, plain(left) + ' ' + DISPLAY[op] + ' ' + plain(right))
    return value
  }
}

export function evaluate(source: string, format?: ResultFormat): Evaluation {
  return new Parser(lex(source)).parse(format)
}
