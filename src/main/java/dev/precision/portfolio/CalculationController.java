package dev.precision.portfolio;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.math.RoundingMode;
import java.util.List;
import java.util.concurrent.TimeUnit;

@RestController
class CalculationController {
    static final String PATH = "/api/calc/evaluate";
    private static final int MAX_BODY_BYTES = 4096;
    private final JsonMapper mapper;

    CalculationController(JsonMapper mapper) {
        this.mapper = mapper;
    }

    record Problem(String code, Integer position) {}
    record Precision(int significantDigits, String arithmeticRounding, ExpressionEngine.Format outputFormat) {}
    record Calculation(String result, List<ExpressionEngine.Step> steps, Precision precision, long elapsedMicros) {}

    @PostMapping(path = PATH, consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<?> evaluate(HttpServletRequest request) throws IOException {
        byte[] body = request.getInputStream().readNBytes(MAX_BODY_BYTES + 1);
        if (body.length > MAX_BODY_BYTES) {
            return ResponseEntity.status(HttpStatus.CONTENT_TOO_LARGE).body(new Problem("BODY_LIMIT", null));
        }
        JsonNode payload = mapper.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).readTree(body);
        if (payload == null || !payload.isObject() || !payload.path("expression").isString()) {
            return ResponseEntity.badRequest().body(new Problem("INVALID_REQUEST", null));
        }
        ExpressionEngine.Format format = null;
        JsonNode formatNode = payload.path("format");
        if (!formatNode.isMissingNode() && !formatNode.isNull()) {
            JsonNode scale = formatNode.path("scale");
            JsonNode rounding = formatNode.path("rounding");
            if (!scale.isIntegralNumber() || !scale.canConvertToInt() || scale.asInt() < 0
                    || scale.asInt() > ExpressionEngine.SIGNIFICANT_DIGITS || !rounding.isString()
                    || !List.of("HALF_EVEN", "HALF_UP").contains(rounding.asString())) {
                return ResponseEntity.badRequest().body(new Problem("INVALID_FORMAT", null));
            }
            format = new ExpressionEngine.Format(scale.asInt(), RoundingMode.valueOf(rounding.asString()));
        }

        long started = System.nanoTime();
        var evaluation = ExpressionEngine.evaluate(payload.path("expression").asString(), format);
        long elapsed = TimeUnit.NANOSECONDS.toMicros(System.nanoTime() - started);
        var precision = new Precision(ExpressionEngine.SIGNIFICANT_DIGITS, "HALF_EVEN", format);
        return ResponseEntity.ok(new Calculation(evaluation.result(), evaluation.steps(), precision, elapsed));
    }

    @ExceptionHandler(ExpressionEngine.Failure.class)
    ResponseEntity<Problem> invalidExpression(ExpressionEngine.Failure failure) {
        return ResponseEntity.unprocessableContent().body(new Problem(failure.getMessage(), failure.position()));
    }

    @ExceptionHandler(JacksonException.class)
    ResponseEntity<Problem> invalidJson() {
        return ResponseEntity.badRequest().body(new Problem("INVALID_REQUEST", null));
    }
}
