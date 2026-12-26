package dev.precision.portfolio;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class ExpressionEngine {
    private static final int MAX_LENGTH = 256;
    private static final int MAX_NUMBER_LENGTH = 64;
    private static final int MAX_ADJUSTED_EXPONENT = 200;
    private static final int MAX_POWER = 32;
    private static final int MAX_DEPTH = 32;
    private static final MathContext PRECISION = MathContext.DECIMAL128;
    private static final Map<String, BigDecimal> CONSTANTS = Map.of(
            "pi", new BigDecimal("3.1415926535897932384626433832795028841971", PRECISION),
            "e", new BigDecimal("2.7182818284590452353602874713526624977572", PRECISION)
    );
    private static final Map<String, Integer> ARITY = Map.of(
            "sqrt", 1, "abs", 1, "pct", 1, "round", 2, "min", 2, "max", 2
    );
    private static final Pattern NUMBER = Pattern.compile("(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)|[a-z]+");

    static final int SIGNIFICANT_DIGITS = PRECISION.getPrecision();

    record Format(int scale, RoundingMode rounding) {}
    record Step(String operation, String result, String operator, List<String> operands) {}
    record Evaluation(String result, List<Step> steps) {}
    private record Token(char kind, String text, int offset) {}

    static final class Failure extends RuntimeException {
        private final int position;

        Failure(String code, int position) {
            super(code);
            this.position = position;
        }

        int position() {
            return position;
        }
    }

    static Evaluation evaluate(String expression) {
        return evaluate(expression, null);
    }

    static Evaluation evaluate(String expression, Format format) {
        return new Parser(lex(expression)).parse(format);
    }

    private static List<Token> lex(String expression) {
        if (expression.length() > MAX_LENGTH) {
            throw new Failure("EXPRESSION_LIMIT", MAX_LENGTH);
        }
        var tokens = new ArrayList<Token>();
        Matcher number = NUMBER.matcher(expression);
        int offset = 0;
        while (offset < expression.length()) {
            char symbol = switch (expression.charAt(offset)) {
                case '×' -> '*';
                case '÷' -> '/';
                case '−' -> '-';
                default -> expression.charAt(offset);
            };
            if (" \t\r\n".indexOf(symbol) >= 0) {
                offset++;
            } else if ("+-*/%^(),".indexOf(symbol) >= 0) {
                tokens.add(new Token(symbol, String.valueOf(symbol), offset++));
            } else {
                number.region(offset, expression.length());
                if (!number.lookingAt()) throw new Failure("INVALID_CHARACTER", offset);
                String literal = number.group();
                boolean name = literal.charAt(0) >= 'a' && literal.charAt(0) <= 'z';
                if (name && !CONSTANTS.containsKey(literal) && !ARITY.containsKey(literal)) {
                    throw new Failure("INVALID_CHARACTER", offset);
                }
                if (!name && literal.length() > MAX_NUMBER_LENGTH) throw new Failure("NUMBER_LIMIT", offset);
                tokens.add(new Token(name ? 'i' : 'n', literal, offset));
                offset = number.end();
            }
        }
        tokens.add(new Token('e', "", offset));
        return tokens;
    }

    private static String plain(BigDecimal value) {
        return value.stripTrailingZeros().toPlainString();
    }

    private static final class Parser {
        private final List<Token> tokens;
        private final List<Step> steps = new ArrayList<>();
        private int cursor;
        private int depth;

        Parser(List<Token> tokens) {
            this.tokens = tokens;
        }

        Evaluation parse(Format format) {
            BigDecimal value = sum();
            if (current().kind() != 'e') throw new Failure("UNEXPECTED_TOKEN", current().offset());
            String result = format == null ? plain(value) : value.setScale(format.scale(), format.rounding()).toPlainString();
            return new Evaluation(result, List.copyOf(steps));
        }

        private Token current() {
            return tokens.get(cursor);
        }

        private Token consume() {
            return tokens.get(cursor++);
        }

        private BigDecimal sum() {
            BigDecimal value = product();
            while (current().kind() == '+' || current().kind() == '-') {
                Token token = consume();
                value = calculate(token, value, product());
            }
            return value;
        }

        private BigDecimal product() {
            BigDecimal value = signed();
            while ("*/%".indexOf(current().kind()) >= 0) {
                Token token = consume();
                value = calculate(token, value, signed());
            }
            return value;
        }

        private BigDecimal signed() {
            if (current().kind() == '+' || current().kind() == '-') {
                Token token = consume();
                BigDecimal original = signed();
                if (token.kind() == '+') return original;
                BigDecimal value = original.negate();
                recordStep("negate", List.of(original), value, "−(" + plain(original) + ")");
                return value;
            }
            BigDecimal base = atom();
            if (current().kind() != '^') return base;
            return calculate(consume(), base, signed());
        }

        private BigDecimal atom() {
            Token token = consume();
            if (token.kind() == 'n') return bound(new BigDecimal(token.text(), PRECISION), token);
            if (token.kind() == 'i') {
                BigDecimal constant = CONSTANTS.get(token.text());
                return constant == null ? call(token) : constant;
            }
            if (token.kind() == '(') {
                enterGroup(token);
                BigDecimal value = sum();
                closeGroup();
                return value;
            }
            throw new Failure("EXPECTED_NUMBER", token.offset());
        }

        private void enterGroup(Token token) {
            if (++depth > MAX_DEPTH) throw new Failure("DEPTH_LIMIT", token.offset());
        }

        private void closeGroup() {
            if (current().kind() != ')') throw new Failure("MISSING_PAREN", current().offset());
            consume();
            depth--;
        }

        private BigDecimal call(Token token) {
            if (current().kind() != '(') throw new Failure("EXPECTED_PAREN", current().offset());
            enterGroup(consume());
            int count = ARITY.get(token.text());
            var arguments = new ArrayList<BigDecimal>(count);
            for (int index = 0; index < count; index++) {
                if (index > 0) {
                    if (current().kind() != ',') throw new Failure("FUNCTION_ARITY", current().offset());
                    consume();
                }
                if (current().kind() == ')') throw new Failure("FUNCTION_ARITY", current().offset());
                arguments.add(sum());
            }
            if (current().kind() == ',') throw new Failure("FUNCTION_ARITY", current().offset());
            closeGroup();

            BigDecimal value = arguments.getFirst();
            BigDecimal result = switch (token.text()) {
                case "sqrt" -> {
                    if (value.signum() < 0) throw new Failure("FUNCTION_DOMAIN", token.offset());
                    yield value.sqrt(PRECISION);
                }
                case "abs" -> value.abs();
                case "pct" -> value.movePointLeft(2);
                case "min" -> value.min(arguments.get(1));
                case "max" -> value.max(arguments.get(1));
                case "round" -> {
                    BigDecimal scale = arguments.get(1);
                    if (scale.stripTrailingZeros().scale() > 0 || scale.signum() < 0
                            || scale.compareTo(BigDecimal.valueOf(SIGNIFICANT_DIGITS)) > 0) {
                        throw new Failure("SCALE_LIMIT", token.offset());
                    }
                    yield value.setScale(scale.intValueExact(), RoundingMode.HALF_EVEN);
                }
                default -> throw new IllegalStateException("Unexpected function: " + token.text());
            };
            bound(result, token);
            String expression = token.text() + "(" + String.join(", ", arguments.stream().map(ExpressionEngine::plain).toList()) + ")";
            recordStep(token.text(), arguments, result, expression);
            return result;
        }

        private void recordStep(String operator, List<BigDecimal> operands, BigDecimal result, String operation) {
            steps.add(new Step(operation, plain(result), operator, operands.stream().map(ExpressionEngine::plain).toList()));
        }

        private BigDecimal calculate(Token token, BigDecimal left, BigDecimal right) {
            char operator = token.kind();
            if ((operator == '/' || operator == '%') && right.signum() == 0) {
                throw new Failure("DIVIDE_BY_ZERO", token.offset());
            }
            BigDecimal value = switch (operator) {
                case '+' -> left.add(right, PRECISION);
                case '-' -> left.subtract(right, PRECISION);
                case '*' -> left.multiply(right, PRECISION);
                case '/' -> left.divide(right, PRECISION);
                case '%' -> left.remainder(right).round(PRECISION);
                case '^' -> power(token, left, right);
                default -> throw new IllegalStateException("Unknown binary operator");
            };
            bound(value, token);
            String display = switch (operator) {
                case '-' -> "−";
                case '*' -> "×";
                case '/' -> "÷";
                default -> String.valueOf(operator);
            };
            recordStep(String.valueOf(operator), List.of(left, right), value, plain(left) + " " + display + " " + plain(right));
            return value;
        }

        private static BigDecimal power(Token token, BigDecimal base, BigDecimal exponent) {
            if (exponent.stripTrailingZeros().scale() > 0 || exponent.abs().compareTo(BigDecimal.valueOf(MAX_POWER)) > 0) {
                throw new Failure("POWER_LIMIT", token.offset());
            }
            int power = exponent.intValueExact();
            if (power < 0 && base.signum() == 0) throw new Failure("DIVIDE_BY_ZERO", token.offset());
            BigDecimal exact = base.pow(Math.abs(power));
            return power < 0 ? BigDecimal.ONE.divide(exact, PRECISION) : exact.round(PRECISION);
        }

        private static BigDecimal bound(BigDecimal value, Token token) {
            int adjustedExponent = value.precision() - value.scale() - 1;
            if (value.signum() != 0 && Math.abs(adjustedExponent) > MAX_ADJUSTED_EXPONENT) {
                throw new Failure("RESULT_LIMIT", token.offset());
            }
            return value;
        }
    }
}
