package com.gi3.matchingcv.controller;

import com.gi3.matchingcv.security.OAuthProviders;
import com.gi3.matchingcv.security.TurnstileFilter;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

/** Options publiques des pages de connexion : fournisseurs externes actifs et clé Turnstile. */
@RestController
public class PublicConfigController {

    private final OAuthProviders providers;
    private final TurnstileFilter turnstile;

    public PublicConfigController(OAuthProviders providers, TurnstileFilter turnstile) {
        this.providers = providers;
        this.turnstile = turnstile;
    }

    @GetMapping("/api/auth/config")
    public Map<String, Object> config() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("google", providers.has("google"));
        m.put("github", providers.has("github"));
        m.put("turnstileSiteKey", turnstile.siteKey());
        return m;
    }
}
