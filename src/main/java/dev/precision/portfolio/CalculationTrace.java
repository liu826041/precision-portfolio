package dev.precision.portfolio;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

@Component
class CalculationTrace extends OncePerRequestFilter {
    static final String HEADER = "X-Trace-Id";
    private static final Logger LOG = LoggerFactory.getLogger(CalculationTrace.class);

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !"POST".equals(request.getMethod()) || !request.getServletPath().equals(CalculationController.PATH);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String traceId = UUID.randomUUID().toString();
        response.setHeader(HEADER, traceId);
        response.setHeader("Cache-Control", "no-store");
        long started = System.nanoTime();
        try {
            chain.doFilter(request, response);
        } finally {
            LOG.info("calculation traceId={} status={} elapsedMicros={}", traceId, response.getStatus(),
                    TimeUnit.NANOSECONDS.toMicros(System.nanoTime() - started));
        }
    }
}
