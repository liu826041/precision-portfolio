package dev.precision.portfolio;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.Arrays;

@Configuration
class ApiCors implements WebMvcConfigurer {
    private final String[] origins;

    ApiCors(@Value("${portfolio.api.allowed-origins:}") String allowedOrigins) {
        origins = Arrays.stream(allowedOrigins.split(",")).map(String::strip).filter(origin -> !origin.isEmpty())
                .toArray(String[]::new);
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        if (origins.length == 0) return;
        registry.addMapping(CalculationController.PATH)
                .allowedOrigins(origins)
                .allowedMethods("POST")
                .allowedHeaders("Content-Type")
                .exposedHeaders(CalculationTrace.HEADER)
                .maxAge(600);
    }
}
