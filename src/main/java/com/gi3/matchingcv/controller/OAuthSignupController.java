package com.gi3.matchingcv.controller;

import com.gi3.matchingcv.model.Utilisateur;
import com.gi3.matchingcv.model.enums.Role;
import com.gi3.matchingcv.security.OAuthLoginHandler;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Finalisation d'une première connexion Google / GitHub lancée depuis « Se connecter » :
 * l'utilisateur choisit s'il est candidat ou recruteur avant la création du compte.
 */
@RestController
@RequestMapping("/api/auth/oauth")
public class OAuthSignupController {

    private final OAuthLoginHandler handler;

    public OAuthSignupController(OAuthLoginHandler handler) {
        this.handler = handler;
    }

    public record CompleteRequest(
            @NotNull(message = "Choisissez un type de compte.") Role role,
            @Size(max = 150, message = "Le nom de l'entreprise ne peut pas dépasser 150 caractères.") String nomEntreprise,
            @Size(max = 150, message = "Le secteur d'activité ne peut pas dépasser 150 caractères.") String secteurActivite
    ) {}

    @GetMapping("/pending")
    public Map<String, Object> pending(HttpServletRequest request) {
        return handler.pending(request)
                .<Map<String, Object>>map(p -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("pending", true);
                    m.put("email", p.email());
                    m.put("provider", p.provider());
                    m.put("prenom", p.prenom());
                    m.put("nom", p.nom());
                    return m;
                })
                .orElseGet(() -> Map.of("pending", false));
    }

    @PostMapping("/complete")
    public Map<String, Object> complete(@Valid @RequestBody CompleteRequest body,
                                        HttpServletRequest request,
                                        HttpServletResponse response) {
        Utilisateur u = handler.completePendingSignup(
                request, response, body.role(), body.nomEntreprise(), body.secteurActivite());
        String next = u.getRole() == Role.RECRUTEUR
                ? "/dashboard-recruteur.html"
                : "/mon-compte.html?bienvenue=1";
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", u.getId());
        m.put("prenom", u.getPrenom());
        m.put("nom", u.getNom());
        m.put("email", u.getEmail());
        m.put("role", u.getRole());
        m.put("next", next);
        return m;
    }

    @PostMapping("/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel(HttpServletRequest request) {
        handler.clearPending(request);
    }
}

