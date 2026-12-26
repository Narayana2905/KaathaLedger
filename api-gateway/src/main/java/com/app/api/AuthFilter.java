package com.app.api;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class AuthFilter extends OncePerRequestFilter {
    private static final Set<String> OPEN = Set.of("/api/v1/auth/google", "/api/v1/auth/login", "/api/v1/auth/logout");
    private final JwtDecoder sessions;

    AuthFilter(@Value("${JWT_SECRET}") String secret) {
        sessions = NimbusJwtDecoder.withSecretKey(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256")).build();
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        if (OPEN.contains(req.getRequestURI()) || isAdmin(req)) chain.doFilter(req, res);
        else res.setStatus(401);
    }

    private boolean isAdmin(HttpServletRequest req) {
        if (req.getCookies() == null) return false;
        for (Cookie c : req.getCookies()) {
            if (!c.getName().equals("session")) continue;
            try { return "ADMIN".equals(sessions.decode(c.getValue()).getClaimAsString("role")); }
            catch (JwtException e) { return false; }
        }
        return false;
    }
}
