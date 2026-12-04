package com.gi3.matchingcv.controller;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.sql.DataSource;
import java.sql.Connection;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * État du service, pour la supervision et le tunnel Cloudflare.
 * GET /api/health → 200 {"status":"OK","database":"OK"}, ou 503 si la base de données ne répond pas.
 * Aucune information interne (version, adresse de la base) n'est exposée.
 */
@RestController
@RequestMapping("/api")
public class HealthController {

    private static final Logger log = LoggerFactory.getLogger(HealthController.class);

    private final DataSource dataSource;

    public HealthController(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, String>> health() {
        boolean baseOk = baseDisponible();
        Map<String, String> body = new LinkedHashMap<>();
        body.put("status", baseOk ? "OK" : "DEGRADED");
        body.put("database", baseOk ? "OK" : "UNAVAILABLE");
        return ResponseEntity.status(baseOk ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
                .cacheControl(CacheControl.noStore())
                .body(body);
    }

    private boolean baseDisponible() {
        try (Connection c = dataSource.getConnection()) {
            return c.isValid(2);
        } catch (Exception e) {
            log.warn("Base de données indisponible : {}", e.getMessage());
            return false;
        }
    }
}
