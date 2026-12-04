package com.gi3.matchingcv.controller;

import com.gi3.matchingcv.model.AccountProfile;
import com.gi3.matchingcv.repository.AccountProfileRepository;
import com.gi3.matchingcv.security.Sessions;
import com.gi3.matchingcv.service.EmailNotificationService;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

/** Préférences des notifications par email de l'utilisateur connecté. */
@RestController
@RequestMapping("/api/account/email-preferences")
@Transactional
public class EmailPreferencesController {

    private final AccountProfileRepository profils;
    private final EmailNotificationService emails;

    public EmailPreferencesController(AccountProfileRepository profils, EmailNotificationService emails) {
        this.profils = profils;
        this.emails = emails;
    }

    public record Preferences(Boolean candidatures, Boolean decisions, Boolean messages) {}

    @GetMapping
    @Transactional(readOnly = true)
    public Map<String, Object> lire() {
        return vue(profils.findById(Sessions.current().id()).orElse(null));
    }

    @PutMapping
    public Map<String, Object> modifier(@RequestBody Preferences r) {
        Long id = Sessions.current().id();
        AccountProfile p = profils.findById(id).orElseGet(() -> { var n = new AccountProfile(); n.setUserId(id); return n; });
        if (r.candidatures() != null) p.setEmailCandidatures(r.candidatures());
        if (r.decisions() != null) p.setEmailDecisions(r.decisions());
        if (r.messages() != null) p.setEmailMessages(r.messages());
        return vue(profils.save(p));
    }

    private Map<String, Object> vue(AccountProfile p) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("candidatures", EmailNotificationService.active(p, EmailNotificationService.Categorie.CANDIDATURES));
        m.put("decisions", EmailNotificationService.active(p, EmailNotificationService.Categorie.DECISIONS));
        m.put("messages", EmailNotificationService.active(p, EmailNotificationService.Categorie.MESSAGES));
        m.put("serviceDisponible", emails.disponible());
        return m;
    }
}
