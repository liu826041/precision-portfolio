package dev.precision.portfolio;

import java.math.BigDecimal;
import java.math.MathContext;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class ExpressionEngine {
    private static final int MAX_LENGTH = 256;
    private static final int MAX_NUMBER_LENGTH = 64;
    private static final int MAX_ADJUSTED_EXPONENT = 200;
    private static final int MAX_POWER = 32;
    private static final MathContext PRECISION = MathContext.DECIMAL128;
    private static final Pattern NUMBER = Pattern.compile("(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)");

    record Step(String operation, String result) {}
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
        return new Parser(lex(expression)).parse();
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
            } else if ("+-*/%^()".indexOf(symbol) >= 0) {
                tokens.add(new Token(symbol, String.valueOf(symbol), offset++));
            } else {
                number.region(offset, expression.length());
                if (!number.lookingAt()) throw new Failure("INVALID_CHARACTER", offset);
                String literal = number.group();
                if (literal.length() > MAX_NUMBER_LENGTH) throw new Failure("NUMBER_LIMIT", offset);
                tokens.add(new Token('n', literal, offset));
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

        Parser(List<Token> tokens) {
            this.tokens = tokens;
        }

        Evaluation parse() {
            BigDecimal value = sum();
            if (current().kind() != 'e') throw new Failure("UNEXPECTED_TOKEN", current().offset());
            return new Evaluation(plain(value), List.copyOf(steps));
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
                steps.add(new Step("−(" + plain(original) + ")", plain(value)));
                return value;
            }
            BigDecimal base = atom();
            if (current().kind() != '^') return base;
            return calculate(consume(), base, signed());
        }

        private BigDecimal atom() {
            Token token = consume();
            if (token.kind() == 'n') return bound(new BigDecimal(token.text(), PRECISION), token);
            if (token.kind() == '(') {
                BigDecimal value = sum();
                if (current().kind() != ')') throw new Failure("MISSING_PAREN", current().offset());
                consume();
                return value;
            }
            throw new Failure("EXPECTED_NUMBER", token.offset());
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
            steps.add(new Step(plain(left) + " " + display + " " + plain(right), plain(value)));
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
