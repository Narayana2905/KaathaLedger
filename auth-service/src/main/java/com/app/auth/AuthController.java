package com.app.auth;

import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import com.nimbusds.jose.jwk.source.ImmutableSecret;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    record Credential(String credential) {}
    record Login(String username, String password) {}
    @Value("${APP_USERNAME:}") private String username;
    @Value("${APP_PASSWORD:}") private String password;
    private int failures;
    private Instant lockedUntil = Instant.EPOCH;

    private final JwtDecoder google = NimbusJwtDecoder.withJwkSetUri("https://www.googleapis.com/oauth2/v3/certs").build();
    private final String clientId;
    private final List<String> admins;
    private final JwtEncoder encoder;
    private final JwtDecoder sessions;

    AuthController(@Value("${GOOGLE_CLIENT_ID}") String clientId, @Value("${ADMIN_EMAILS}") String admins,
                   @Value("${JWT_SECRET}") String secret) {
        this.clientId = clientId;
        this.admins = Arrays.stream(admins.toLowerCase().split(",")).map(String::trim).toList();
        var key = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        this.encoder = new NimbusJwtEncoder(new ImmutableSecret<>(key));
        this.sessions = NimbusJwtDecoder.withSecretKey(key).build();
    }

    @PostMapping("/google")
    public ResponseEntity<Map<String, String>> login(@RequestBody Credential in) {
        Jwt g;
        try { g = google.decode(in.credential()); }
        catch (Exception e) { throw new ResponseStatusException(HttpStatus.UNAUTHORIZED); }
        String iss = String.valueOf(g.getClaims().get("iss"));
        String email = String.valueOf(g.getClaimAsString("email")).toLowerCase();
        if (!g.getAudience().contains(clientId) || !iss.endsWith("accounts.google.com")
                || !Boolean.TRUE.equals(g.getClaimAsBoolean("email_verified")))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        if (!admins.contains("*") && !admins.contains(email)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return issue(g.getSubject(), email);
    }

    @PostMapping("/login")
    public synchronized ResponseEntity<Map<String, String>> passwordLogin(@RequestBody Login in) {
        if (Instant.now().isBefore(lockedUntil)) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        boolean ok = password.length() >= 10 && username.equals(in.username()) && java.security.MessageDigest.isEqual(
            password.getBytes(StandardCharsets.UTF_8), String.valueOf(in.password()).getBytes(StandardCharsets.UTF_8));
        if (!ok) {
            if (++failures >= 5) { lockedUntil = Instant.now().plusSeconds(300); failures = 0; }
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        failures = 0;
        return issue(username, username);
    }

    private ResponseEntity<Map<String, String>> issue(String subject, String email) {
        Instant now = Instant.now();
        var claims = JwtClaimsSet.builder().subject(subject).claim("email", email).claim("role", "ADMIN")
            .issuedAt(now).expiresAt(now.plus(Duration.ofHours(8))).build();
        String token = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, cookie(token, Duration.ofHours(8)))
            .body(Map.of("email", email, "role", "ADMIN"));
    }

    @GetMapping("/me")
    public Map<String, String> me(@CookieValue("session") String token) {
        Jwt j = sessions.decode(token);
        return Map.of("id", j.getSubject(), "email", j.getClaimAsString("email"), "role", j.getClaimAsString("role"));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout() {
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO)).build();
    }

    private static String cookie(String value, Duration age) {
        return ResponseCookie.from("session", value).httpOnly(true).secure(true).sameSite("Strict")
            .path("/").maxAge(age).build().toString();
    }
}
