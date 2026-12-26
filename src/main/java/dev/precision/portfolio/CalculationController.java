package dev.precision.portfolio;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;

@RestController
class CalculationController {
    private static final int MAX_BODY_BYTES = 4096;
    private final JsonMapper mapper;

    CalculationController(JsonMapper mapper) {
        this.mapper = mapper;
    }

    record Problem(String code, Integer position) {}

    @PostMapping(path = "/api/calc/evaluate", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<?> evaluate(HttpServletRequest request) throws IOException {
        byte[] body = request.getInputStream().readNBytes(MAX_BODY_BYTES + 1);
        if (body.length > MAX_BODY_BYTES) {
            return ResponseEntity.status(HttpStatus.CONTENT_TOO_LARGE).body(new Problem("BODY_LIMIT", null));
        }
        JsonNode payload = mapper.reader()
                .with(tools.jackson.databind.DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                .readTree(body);
        if (payload == null || !payload.isObject() || !payload.path("expression").isString()) {
            return ResponseEntity.badRequest().body(new Problem("INVALID_REQUEST", null));
        }
        return ResponseEntity.ok(ExpressionEngine.evaluate(payload.path("expression").asString()));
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
