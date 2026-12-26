package dev.precision.portfolio;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.json.JsonMapper;

import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

class ExpressionEngineTest {
    record Fixture(String input, String result, List<ExpressionEngine.Step> steps, ExpressionEngine.Format format, String code, Integer position) {}

    @TestFactory
    Stream<DynamicTest> sharedContract() {
        var fixtures = JsonMapper.builder().build()
                .readValue(Path.of("contracts/calculation-cases.json").toFile(), Fixture[].class);
        return Stream.of(fixtures).map(fixture -> DynamicTest.dynamicTest("Expression: [" + fixture.input() + "]", () -> {
            if (fixture.code() != null) {
                var failure = assertThrows(ExpressionEngine.Failure.class, () -> ExpressionEngine.evaluate(fixture.input(), fixture.format()));
                assertEquals(fixture.code(), failure.getMessage());
                assertEquals(fixture.position().intValue(), failure.position());
                return;
            }
            var actual = ExpressionEngine.evaluate(fixture.input(), fixture.format());
            assertEquals(fixture.result(), actual.result());
            if (fixture.steps() != null) assertEquals(fixture.steps(), actual.steps());
        }));
    }

    @Test
    void expressionLengthIsBounded() {
        var failure = assertThrows(ExpressionEngine.Failure.class, () -> ExpressionEngine.evaluate("1".repeat(257)));
        assertEquals("EXPRESSION_LIMIT", failure.getMessage());
        assertEquals(256, failure.position());
    }
}
