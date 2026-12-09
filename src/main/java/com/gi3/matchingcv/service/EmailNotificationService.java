package com.gi3.matchingcv.service;

import com.gi3.matchingcv.model.AccountProfile;
import com.gi3.matchingcv.model.enums.TypeNotification;
import com.gi3.matchingcv.repository.AccountProfileRepository;
import com.gi3.matchingcv.repository.UtilisateurRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

/**
 * Doublure email des notifications importantes, selon les préférences de chaque utilisateur :
 * nouvelles candidatures (recruteur), décisions (candidat) et messages (les deux).
 * Sans serveur SMTP configuré, rien n'est envoyé : les notifications restent dans l'application.
 */
@Service
public class EmailNotificationService {

    public enum Categorie { CANDIDATURES, DECISIONS, MESSAGES }

    private static final Logger log = LoggerFactory.getLogger(EmailNotificationService.class);

    private final ObjectProvider<JavaMailSender> mail;
    private final UtilisateurRepository utilisateurs;
    private final AccountProfileRepository profils;
    private final String origine;
    private final String expediteur;

    public EmailNotificationService(ObjectProvider<JavaMailSender> mail, UtilisateurRepository utilisateurs,
                                    AccountProfileRepository profils,
                                    @Value("${app.public-url:http://localhost:8080}") String origine,
                                    @Value("${app.mail.from:}") String expediteur) {
        this.mail = mail;
        this.utilisateurs = utilisateurs;
        this.profils = profils;
        this.origine = origine;
        this.expediteur = expediteur;
    }

    public static Categorie categorie(TypeNotification type) {
        if (type == null) return null;
        return switch (type) {
            case NOUVELLE_CANDIDATURE, CANDIDATURE_RETIREE -> Categorie.CANDIDATURES;
            case CANDIDATURE_ACCEPTEE, CANDIDATURE_REFUSEE, ENTRETIEN_PLANIFIE, OFFRE_CLOTUREE -> Categorie.DECISIONS;
            case NOUVEAU_MESSAGE -> Categorie.MESSAGES;
            default -> null;
        };
    }

    public static boolean active(AccountProfile p, Categorie c) {
        if (p == null) return true;
        Boolean v = switch (c) {
            case CANDIDATURES -> p.getEmailCandidatures();
            case DECISIONS -> p.getEmailDecisions();
            case MESSAGES -> p.getEmailMessages();
        };
        return !Boolean.FALSE.equals(v);
    }

    /** Disponible si un serveur SMTP et une adresse d'expédition sont configurés. */
    public boolean disponible() {
        return mail.getIfAvailable() != null && expediteur != null && !expediteur.isBlank();
    }

    @Async
    public void envoyer(Long destinataireId, TypeNotification type, String titre, String message, String lien) {
        Categorie c = categorie(type);
        if (c == null || destinataireId == null) return;
        JavaMailSender sender = mail.getIfAvailable();
        if (sender == null || expediteur == null || expediteur.isBlank()) return;
        try {
            var u = utilisateurs.findById(destinataireId).orElse(null);
            if (u == null || !u.isActive() || u.getEmail() == null || u.getEmail().endsWith("@invalid.local")) return;
            if (!active(profils.findById(destinataireId).orElse(null), c)) return;
            SimpleMailMessage m = new SimpleMailMessage();
            m.setTo(u.getEmail());
            m.setFrom(expediteur);
            // Une ligne unique : aucun retour à la ligne venu d'un titre ne peut ajouter d'en-tête.
            m.setSubject(("MatchingCV — " + titre).replaceAll("[\r\n\t]+", " ").strip());
            StringBuilder corps = new StringBuilder("Bonjour")
                    .append(u.getPrenom() == null || u.getPrenom().isBlank() ? "" : " " + u.getPrenom()).append(",\n\n")
                    .append(message).append("\n");
            if (lien != null && lien.startsWith("/")) corps.append("\nOuvrir sur MatchingCV : ").append(origine).append(lien).append("\n");
            corps.append("\nVous recevez cet email selon vos préférences de notification. ")
                    .append("Modifiez-les dans les paramètres de votre compte : ").append(origine)
                    .append(u.getRole() == com.gi3.matchingcv.model.enums.Role.RECRUTEUR ? "/mon-entreprise.html" : "/mon-compte.html").append("\n");
            m.setText(corps.toString());
            sender.send(m);
        } catch (Exception e) {
            log.warn("Email de notification non envoyé à l'utilisateur {} : {}", destinataireId, e.getMessage());
        }
    }

    /**
     * Annonce de l'administration, envoyée à chaque destinataire actif. Elle ne dépend pas des
     * préférences de notification : c'est une information de la plateforme, envoyée volontairement.
     */
    @Async
    public void envoyerAnnonce(java.util.List<Long> destinataires, String titre, String message, String lien) {
        JavaMailSender sender = mail.getIfAvailable();
        if (sender == null || expediteur == null || expediteur.isBlank()) return;
        int envoyes = 0;
        for (Long id : destinataires) {
            try {
                var u = utilisateurs.findById(id).orElse(null);
                if (u == null || !u.isActive() || u.getEmail() == null || u.getEmail().endsWith("@invalid.local")) continue;
                SimpleMailMessage m = new SimpleMailMessage();
                m.setTo(u.getEmail());
                m.setFrom(expediteur);
                m.setSubject(("MatchingCV — " + titre).replaceAll("[\r\n\t]+", " ").strip());
                StringBuilder corps = new StringBuilder("Bonjour")
                        .append(u.getPrenom() == null || u.getPrenom().isBlank() ? "" : " " + u.getPrenom()).append(",\n\n")
                        .append(message).append("\n");
                if (lien != null && lien.startsWith("/")) corps.append("\nEn savoir plus : ").append(origine).append(lien).append("\n");
                corps.append("\nL'équipe MatchingCV\n");
                m.setText(corps.toString());
                sender.send(m);
                envoyes++;
            } catch (Exception e) {
                log.warn("Annonce non envoyée à l'utilisateur {} : {}", id, e.getMessage());
            }
        }
        log.info("Annonce « {} » envoyée par email à {} destinataire(s).", titre, envoyes);
    }
}
