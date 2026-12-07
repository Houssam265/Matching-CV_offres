package com.gi3.matchingcv.service;

import com.gi3.matchingcv.model.AccountToken;
import com.gi3.matchingcv.model.Utilisateur;
import com.gi3.matchingcv.repository.AccountTokenRepository;
import com.gi3.matchingcv.repository.UtilisateurRepository;
import com.gi3.matchingcv.security.Passwords;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;

/**
 * Liens envoyés par email : réinitialisation du mot de passe (RESET) et vérification de l'adresse (VERIFY).
 * Le lien contient un jeton aléatoire à usage unique, valable 30 minutes ; seule son empreinte est stockée.
 */
@Service
@Transactional
public class AccountRecoveryService {

    static final Duration VALIDITE = Duration.ofMinutes(30);
    /** Délai minimal entre deux emails du même type pour un même compte (anti-bombardement). */
    static final Duration INTERVALLE = Duration.ofSeconds(60);
    static final Duration VALIDITE_CODE = Duration.ofMinutes(15);
    static final int ESSAIS_CODE = 5;

    private static final SecureRandom RANDOM = new SecureRandom();

    private final AccountTokenRepository tokens;
    private final UtilisateurRepository users;
    private final ObjectProvider<JavaMailSender> mail;
    private final String origin;
    private final String from;

    public AccountRecoveryService(AccountTokenRepository tokens, UtilisateurRepository users, ObjectProvider<JavaMailSender> mail,
                                  @Value("${app.public-url:http://localhost:8080}") String origin,
                                  @Value("${app.mail.from:noreply@localhost}") String from) {
        this.tokens = tokens;
        this.users = users;
        this.mail = mail;
        this.origin = origin.endsWith("/") ? origin.substring(0, origin.length() - 1) : origin;
        this.from = from;
    }

    public void send(String email, String purpose) {
        var sender = mail.getIfAvailable();
        if (sender == null) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Le service email n'est pas configuré.");
        var u = users.findByEmail(email.trim().toLowerCase(Locale.ROOT)).orElse(null);
        if (u == null || !u.isActive()) return;
        if (purpose.equals("RESET")) {
            envoyerCodeReinitialisation(u, sender);
            return;
        }
        if (envoiRecent(u.getId(), purpose)) {
            // Réinitialisation : même réponse qu'un envoi, sans rien révéler. Vérification : l'utilisateur connecté est prévenu.
            if (purpose.equals("VERIFY"))
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Un email vient d'être envoyé. Patientez une minute avant d'en demander un autre.");
            return;
        }

        byte[] random = new byte[32];
        RANDOM.nextBytes(random);
        String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(random);
        tokens.deleteByUserIdAndPurpose(u.getId(), purpose);
        AccountToken t = new AccountToken();
        t.setHash(hash(raw));
        t.setUserId(u.getId());
        t.setPurpose(purpose);
        t.setExpiresAt(Instant.now().plus(VALIDITE));
        tokens.save(t);

        SimpleMailMessage message = new SimpleMailMessage();
        message.setTo(u.getEmail());
        message.setFrom(from);
        String lien = origin + "/recuperation.html#token=" + raw + "&action=" + purpose;
        if (purpose.equals("RESET")) {
            message.setSubject("Réinitialiser votre mot de passe MatchingCV");
            message.setText(salutation(u)
                    + "Vous avez demandé à réinitialiser le mot de passe de votre compte MatchingCV.\n"
                    + "Choisissez un nouveau mot de passe en ouvrant ce lien (valable 30 minutes, utilisable une seule fois) :\n\n"
                    + lien + "\n\n"
                    + "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe reste inchangé.\n\n"
                    + "L'équipe MatchingCV\n");
        } else {
            message.setSubject("Vérifiez votre adresse email MatchingCV");
            message.setText(salutation(u)
                    + "Confirmez votre adresse email en ouvrant ce lien (valable 30 minutes) :\n\n"
                    + lien + "\n\n"
                    + "Si vous n'avez pas demandé cette vérification, ignorez ce message.\n\n"
                    + "L'équipe MatchingCV\n");
        }
        sender.send(message);
    }

    public void consume(String raw, String purpose, String password) {
        var t = tokens.findByHash(hash(raw)).orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Lien invalide ou expiré."));
        if (!purpose.equals(t.getPurpose()) || !t.getExpiresAt().isAfter(Instant.now()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Lien invalide ou expiré.");
        var u = users.findById(t.getUserId()).orElseThrow();
        if (!u.isActive()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Lien invalide ou expiré.");
        if (purpose.equals("RESET")) {
            validatePassword(password);
            u.setMotDePasse(Passwords.hash(password));
            u.setMotDePasseDefini(true);
            // Toutes les sessions ouvertes deviennent invalides.
            u.setSecurityVersion(u.getSecurityVersion() + 1);
        } else {
            u.setEmailVerified(true);
        }
        users.save(u);
        tokens.delete(t);
    }

    // ------------------------------------------------------------------ Vérification de l'email par code

    /** Envoie un code à 6 chiffres à l'adresse du compte (valable 15 minutes, 5 essais). Renvoie l'adresse masquée. */
    public String envoyerCode(Long userId) {
        var sender = mail.getIfAvailable();
        if (sender == null) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Le service email n'est pas configuré.");
        var u = users.findById(userId).orElseThrow();
        if (Boolean.TRUE.equals(u.getEmailVerified()))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Votre adresse email est déjà vérifiée.");
        if (envoiRecent(userId, "CODE"))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Un code vient d'être envoyé. Patientez une minute avant d'en demander un autre.");

        String code = nouveauCode(userId, "CODE");

        SimpleMailMessage message = new SimpleMailMessage();
        message.setTo(u.getEmail());
        message.setFrom(from);
        message.setSubject(code + " est votre code de vérification MatchingCV");
        message.setText(salutation(u)
                + "Voici votre code pour vérifier votre adresse email :\n\n"
                + "    " + code + "\n\n"
                + "Saisissez-le dans MatchingCV. Il est valable 15 minutes.\n"
                + "Si vous n'avez pas créé de compte MatchingCV, ignorez ce message.\n\n"
                + "L'équipe MatchingCV\n");
        sender.send(message);
        return masquer(u.getEmail());
    }

    /** Vérifie le code saisi ; après 5 erreurs, le code est annulé. */
    public void verifierCode(Long userId, String code) {
        var u = users.findById(userId).orElseThrow();
        if (Boolean.TRUE.equals(u.getEmailVerified())) return;
        controlerCode(userId, "CODE", code);
        u.setEmailVerified(true);
        users.save(u);
    }

    // ------------------------------------------------------------------ Mot de passe oublié par code

    private void envoyerCodeReinitialisation(Utilisateur u, JavaMailSender sender) {
        // Même réponse qu'un envoi : rien n'est révélé sur l'existence du compte.
        if (envoiRecent(u.getId(), "RESET_CODE")) return;
        String code = nouveauCode(u.getId(), "RESET_CODE");
        SimpleMailMessage message = new SimpleMailMessage();
        message.setTo(u.getEmail());
        message.setFrom(from);
        message.setSubject(code + " est votre code pour réinitialiser votre mot de passe MatchingCV");
        message.setText(salutation(u)
                + "Vous avez demandé à réinitialiser le mot de passe de votre compte MatchingCV.\n"
                + "Saisissez ce code sur la page « Retrouvez votre accès » :\n\n"
                + "    " + code + "\n\n"
                + "Il est valable 15 minutes et ne sert qu'une fois.\n"
                + "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe reste inchangé.\n\n"
                + "L'équipe MatchingCV\n");
        sender.send(message);
    }

    /** Nouveau mot de passe avec le code reçu par email ; toutes les sessions ouvertes sont fermées. */
    public void reinitialiserAvecCode(String email, String code, String motDePasse) {
        validatePassword(motDePasse);
        var u = users.findByEmail(email == null ? "" : email.trim().toLowerCase(Locale.ROOT))
                .filter(Utilisateur::isActive)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Code incorrect ou expiré. Demandez un nouveau code."));
        controlerCode(u.getId(), "RESET_CODE", code);
        u.setMotDePasse(Passwords.hash(motDePasse));
        u.setMotDePasseDefini(true);
        u.setSecurityVersion(u.getSecurityVersion() + 1);
        users.save(u);
    }

    // ------------------------------------------------------------------ Codes à 6 chiffres

    private String nouveauCode(Long userId, String purpose) {
        String code = String.format("%06d", RANDOM.nextInt(1_000_000));
        tokens.deleteByUserIdAndPurpose(userId, purpose);
        AccountToken t = new AccountToken();
        t.setHash(hashCode(userId, purpose, code));
        t.setUserId(userId);
        t.setPurpose(purpose);
        t.setTentatives(0);
        t.setExpiresAt(Instant.now().plus(VALIDITE_CODE));
        tokens.save(t);
        return code;
    }

    /** Contrôle un code ; supprimé s'il est juste, annulé après 5 erreurs. */
    private void controlerCode(Long userId, String purpose, String code) {
        var t = tokens.findByUserIdAndPurpose(userId, purpose).stream().findFirst()
                .filter(x -> x.getExpiresAt().isAfter(Instant.now()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Code expiré. Demandez un nouveau code."));
        String saisi = code == null ? "" : code.replaceAll("\\s", "");
        boolean ok = saisi.matches("\\d{6}") && MessageDigest.isEqual(
                hashCode(userId, purpose, saisi).getBytes(StandardCharsets.US_ASCII), t.getHash().getBytes(StandardCharsets.US_ASCII));
        if (!ok) {
            int essais = (t.getTentatives() == null ? 0 : t.getTentatives()) + 1;
            if (essais >= ESSAIS_CODE) {
                tokens.delete(t);
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Trop d'essais. Demandez un nouveau code.");
            }
            t.setTentatives(essais);
            tokens.save(t);
            int reste = ESSAIS_CODE - essais;
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Code incorrect. Encore " + reste + " essai" + (reste > 1 ? "s" : "") + ".");
        }
        tokens.delete(t);
    }

    private static String hashCode(Long userId, String purpose, String code) {
        return hash(purpose + ":" + userId + ":" + code);
    }

    /** a****z@domaine.fr : l'adresse est reconnaissable sans être affichée en entier. */
    static String masquer(String email) {
        int at = email.indexOf('@');
        if (at <= 1) return email;
        return email.charAt(0) + "*".repeat(Math.max(1, at - 2)) + email.charAt(at - 1) + email.substring(at);
    }

    public static void validatePassword(String value) {
        if (value == null || value.length() < 10 || value.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Utilisez au moins 10 caractères (72 octets maximum).");
    }

    /** Un jeton du même type a-t-il été créé il y a moins d'une minute ? */
    private boolean envoiRecent(Long userId, String purpose) {
        Instant limite = Instant.now().minus(INTERVALLE);
        Duration validite = purpose.endsWith("CODE") ? VALIDITE_CODE : VALIDITE;
        return tokens.findByUserIdAndPurpose(userId, purpose).stream()
                .anyMatch(t -> t.getExpiresAt() != null && t.getExpiresAt().minus(validite).isAfter(limite));
    }

    private static String salutation(Utilisateur u) {
        String prenom = u.getPrenom() == null ? "" : u.getPrenom().strip();
        return (prenom.isEmpty() ? "Bonjour," : "Bonjour " + prenom + ",") + "\n\n";
    }

    private static String hash(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
