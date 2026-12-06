package com.gi3.matchingcv.security;

import com.gi3.matchingcv.model.Etudiant;
import com.gi3.matchingcv.model.Recruteur;
import com.gi3.matchingcv.model.Utilisateur;
import com.gi3.matchingcv.model.enums.Role;
import com.gi3.matchingcv.repository.EtudiantRepository;
import com.gi3.matchingcv.repository.RecruteurRepository;
import com.gi3.matchingcv.repository.UtilisateurRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.client.userinfo.DefaultOAuth2UserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserRequest;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestClient;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

import java.io.IOException;
import java.io.Serializable;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

/**
 * Connexion et inscription avec Google ou GitHub.
 * <ul>
 *   <li>Si l'adresse email existe déjà : connexion directe (sauf administrateur ou compte suspendu) ;</li>
 *   <li>si l'adresse est nouvelle et provient de « Créer un compte » : création immédiate selon le rôle choisi ;</li>
 *   <li>si l'adresse est nouvelle et provient de « Se connecter » : étape de choix du rôle avant création ;</li>
 *   <li>les administrateurs se connectent uniquement avec leur mot de passe.</li>
 * </ul>
 * La session créée est exactement celle d'une connexion par mot de passe (voir {@link Sessions}).
 */
@Component
public class OAuthLoginHandler {

    private static final Logger log = LoggerFactory.getLogger(OAuthLoginHandler.class);
    static final String MODE = "oauth.mode";
    static final String ROLE = "oauth.role";
    static final String PENDING = "oauth.pending";
    private static final Duration DUREE_ATTENTE = Duration.ofMinutes(10);

    public record PendingSignup(String email, String prenom, String nom, String provider, Instant expiresAt)
            implements Serializable {}

    private final UtilisateurRepository users;
    private final EtudiantRepository etudiants;
    private final RecruteurRepository recruteurs;
    private final TransactionTemplate tx;

    public OAuthLoginHandler(UtilisateurRepository users, EtudiantRepository etudiants, RecruteurRepository recruteurs,
                             TransactionTemplate tx) {
        this.users = users;
        this.etudiants = etudiants;
        this.recruteurs = recruteurs;
        this.tx = tx;
    }

    /** Mémorise l'intention (connexion ou inscription, rôle choisi) avant la redirection vers le fournisseur. */
    public OncePerRequestFilter intentionFilter() {
        return new OncePerRequestFilter() {
            @Override
            protected boolean shouldNotFilter(HttpServletRequest request) {
                return !request.getRequestURI().startsWith(request.getContextPath() + "/oauth2/authorization/");
            }

            @Override
            protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                    throws ServletException, IOException {
                var session = request.getSession(true);
                String role = request.getParameter("role");
                session.setAttribute(MODE, "inscription".equals(request.getParameter("mode")) ? "inscription" : "connexion");
                session.setAttribute(ROLE, "RECRUTEUR".equals(role) ? Role.RECRUTEUR : Role.ETUDIANT);
                chain.doFilter(request, response);
            }
        };
    }

    /** Profil GitHub : l'email public peut être absent, on lit l'email principal vérifié. */
    public DefaultOAuth2UserService userService() {
        return new DefaultOAuth2UserService() {
            @Override
            public OAuth2User loadUser(OAuth2UserRequest request) throws OAuth2AuthenticationException {
                OAuth2User user = super.loadUser(request);
                if (!"github".equals(request.getClientRegistration().getRegistrationId())) return user;
                Map<String, Object> attrs = new LinkedHashMap<>(user.getAttributes());
                try {
                    List<Map<String, Object>> emails = RestClient.create().get().uri("https://api.github.com/user/emails")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + request.getAccessToken().getTokenValue())
                            .header(HttpHeaders.ACCEPT, "application/vnd.github+json")
                            .retrieve().body(new ParameterizedTypeReference<>() {});
                    String verified = emails == null ? null : emails.stream()
                            .filter(e -> Boolean.TRUE.equals(e.get("verified")))
                            .sorted(Comparator.comparing(e -> !Boolean.TRUE.equals(e.get("primary"))))
                            .map(e -> String.valueOf(e.get("email"))).findFirst().orElse(null);
                    attrs.put("email", verified);
                    attrs.put("email_verified", verified != null);
                } catch (Exception e) {
                    log.warn("Emails GitHub illisibles : {}", e.getMessage());
                    attrs.put("email_verified", false);
                }
                return new DefaultOAuth2User(user.getAuthorities(), attrs, "id");
            }
        };
    }

    public void onSuccess(HttpServletRequest request, HttpServletResponse response, Authentication authentication) throws IOException {
        var session = request.getSession(false);
        String mode = session == null ? "connexion" : String.valueOf(session.getAttribute(MODE));
        Role role = session == null || session.getAttribute(ROLE) == null ? Role.ETUDIANT : (Role) session.getAttribute(ROLE);
        OAuth2AuthenticationToken token = (OAuth2AuthenticationToken) authentication;
        String provider = token.getAuthorizedClientRegistrationId();
        Map<String, Object> a = token.getPrincipal().getAttributes();
        String email = a.get("email") == null ? null : String.valueOf(a.get("email")).strip().toLowerCase(Locale.ROOT);
        boolean verified = Boolean.TRUE.equals(a.get("email_verified")) || "true".equals(String.valueOf(a.get("email_verified")));
        String nomFournisseur = "google".equals(provider) ? "Google" : "GitHub";

        if (email == null || email.isBlank() || !verified) {
            echec(request, response, "email");
            return;
        }
        Optional<Utilisateur> existant = users.findByEmail(email);
        Utilisateur user;
        boolean nouveau = false;
        if (existant.isPresent()) {
            user = existant.get();
            if (user.getRole() == Role.ADMIN) {
                echec(request, response, "admin");
                return;
            }
            if (!user.isActive()) {
                echec(request, response, "inactif");
                return;
            }
        } else if (!"inscription".equals(mode)) {
            String[] identite = extraireIdentite(email, a);
            SecurityContextHolder.clearContext();
            var targetSession = request.getSession(true);
            targetSession.removeAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
            targetSession.removeAttribute(MODE);
            targetSession.removeAttribute(ROLE);
            request.changeSessionId();
            targetSession.setAttribute(PENDING, new PendingSignup(
                    email, identite[0], identite[1], provider, Instant.now().plus(DUREE_ATTENTE)));
            response.sendRedirect(request.getContextPath() + "/login.html?oauth=role");
            return;
        } else {
            String[] identite = extraireIdentite(email, a);
            user = tx.execute(s -> creer(email, identite[0], identite[1], role, null, null));
            nouveau = true;
            log.info("Compte {} créé via {} (id {}).", role, nomFournisseur, user.getId());
        }
        Sessions.login(user, request, response);
        String suite = nouveau
                ? (user.getRole() == Role.RECRUTEUR ? "/mon-entreprise.html?bienvenue=1" : "/mon-compte.html?bienvenue=1")
                : "";
        response.sendRedirect(request.getContextPath() + "/login.html?oauth=ok" + (suite.isEmpty() ? "" : "&next=" + URLEncoder.encode(suite, StandardCharsets.UTF_8)));
    }

    /** Retourne l'inscription OAuth en attente de choix de rôle si elle existe et n'a pas expiré. */
    public Optional<PendingSignup> pending(HttpServletRequest request) {
        var session = request.getSession(false);
        if (session == null) return Optional.empty();
        Object raw = session.getAttribute(PENDING);
        if (!(raw instanceof PendingSignup p)) return Optional.empty();
        if (Instant.now().isAfter(p.expiresAt())) {
            session.removeAttribute(PENDING);
            return Optional.empty();
        }
        return Optional.of(p);
    }

    /** Annule l'inscription OAuth en attente dans la session courante. */
    public void clearPending(HttpServletRequest request) {
        var session = request.getSession(false);
        if (session != null) session.removeAttribute(PENDING);
    }

    /** Finalise l'inscription OAuth après le choix du rôle (Candidat ou Recruteur) et ouvre la session. */
    public Utilisateur completePendingSignup(HttpServletRequest request, HttpServletResponse response,
                                             Role role, String nomEntreprise, String secteurActivite) {
        PendingSignup p = pending(request)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.GONE,
                        "Votre session Google/GitHub a expiré. Recommencez la connexion."));
        if (role != Role.ETUDIANT && role != Role.RECRUTEUR) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choisissez un compte candidat ou recruteur.");
        }
        String entrepriseNettoyee = texte(nomEntreprise);
        String secteurNettoye = texte(secteurActivite);
        if (role == Role.RECRUTEUR && entrepriseNettoyee == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le nom de l'entreprise est obligatoire.");
        }
        Optional<Utilisateur> existant = users.findByEmail(p.email());
        Utilisateur user;
        if (existant.isPresent()) {
            user = existant.get();
            if (user.getRole() == Role.ADMIN) {
                clearPending(request);
                throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                        "Les comptes administrateur se connectent avec leur mot de passe.");
            }
            if (!user.isActive()) {
                clearPending(request);
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Ce compte est suspendu ou désactivé.");
            }
        } else {
            user = tx.execute(s -> creer(p.email(), p.prenom(), p.nom(), role, entrepriseNettoyee, secteurNettoye));
            String nomFournisseur = "google".equals(p.provider()) ? "Google" : "GitHub";
            log.info("Compte {} créé via {} après choix de rôle (id {}).", role, nomFournisseur, user.getId());
        }
        clearPending(request);
        Sessions.login(user, request, response);
        return user;
    }

    public void onFailure(HttpServletRequest request, HttpServletResponse response, AuthenticationException e) throws IOException {
        log.info("Connexion externe refusée : {}", e.getMessage());
        echec(request, response, "echec");
    }

    /**
     * Retour vers la page d'origine avec un code d'erreur (email, admin, inactif, inconnu, echec) :
     * la page affiche le message correspondant, jamais un texte reçu dans l'adresse.
     */
    private void echec(HttpServletRequest request, HttpServletResponse response, String code) throws IOException {
        var session = request.getSession(false);
        String mode = session == null ? null : String.valueOf(session.getAttribute(MODE));
        if (session != null) session.invalidate();
        String page = "inscription".equals(mode) ? "/register.html" : "/login.html";
        response.sendRedirect(request.getContextPath() + page + "?oauthError=" + URLEncoder.encode(code, StandardCharsets.UTF_8));
    }

    private static String[] extraireIdentite(String email, Map<String, Object> a) {
        String prenom = texte(a.get("given_name"));
        String nom = texte(a.get("family_name"));
        if (prenom == null && nom == null) {
            String complet = texte(a.get("name"));
            if (complet == null) complet = texte(a.get("login"));
            if (complet == null) complet = email.substring(0, email.indexOf('@'));
            int i = complet.indexOf(' ');
            prenom = i > 0 ? complet.substring(0, i) : complet;
            nom = i > 0 ? complet.substring(i + 1) : "";
        }
        return new String[]{limite(prenom == null ? "" : prenom, 100), limite(nom == null ? "" : nom, 100)};
    }

    private Utilisateur creer(String email, String prenom, String nom, Role role,
                              String nomEntreprise, String secteurActivite) {
        byte[] random = new byte[24];
        new SecureRandom().nextBytes(random);
        Utilisateur u = role == Role.RECRUTEUR ? new Recruteur() : new Etudiant();
        u.setEmail(email);
        u.setPrenom(limite(prenom == null ? "" : prenom, 100));
        u.setNom(limite(nom == null ? "" : nom, 100));
        u.setRole(role);
        // Mot de passe aléatoire inconnu de tous : l'utilisateur choisira le sien depuis son compte.
        u.setMotDePasse(Passwords.hash(Base64.getUrlEncoder().encodeToString(random)));
        u.setMotDePasseDefini(false);
        u.setEmailVerified(true);
        u.setActif(true);
        if (u instanceof Recruteur r) {
            if (nomEntreprise != null) r.setNomEntreprise(limite(nomEntreprise, 150));
            if (secteurActivite != null) r.setSecteurActivite(limite(secteurActivite, 150));
            return recruteurs.save(r);
        }
        return etudiants.save((Etudiant) u);
    }

    private static String texte(Object o) {
        if (o == null) return null;
        String s = String.valueOf(o).strip();
        return s.isEmpty() || "null".equals(s) ? null : s;
    }

    private static String limite(String s, int max) {
        return s.length() > max ? s.substring(0, max) : s;
    }
}
