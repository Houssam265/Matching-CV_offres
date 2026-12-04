package com.gi3.matchingcv.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Anciennes adresses conservées pour les favoris et les liens déjà envoyés (redirections permanentes). */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        // Une seule page de connexion pour tous les rôles : l'ancienne adresse admin y renvoie.
        registry.addRedirectViewController("/admin-login.html", "/login.html").setStatusCode(HttpStatus.MOVED_PERMANENTLY);
        // Entretiens retirés : les rendez-vous se fixent via la messagerie.
        registry.addRedirectViewController("/entretiens.html", "/messages.html").setStatusCode(HttpStatus.MOVED_PERMANENTLY);
        registry.addRedirectViewController("/mes-entretiens.html", "/messages.html").setStatusCode(HttpStatus.MOVED_PERMANENTLY);
        // Ancien profil étudiant : remplacé par « Mon compte ».
        registry.addRedirectViewController("/profil-etudiant.html", "/mon-compte.html").setStatusCode(HttpStatus.MOVED_PERMANENTLY);
        // Ancienne vue des candidats : même page, paramètres (offre, candidature) conservés.
        registry.addRedirectViewController("/recruteur-candidats.html", "/candidats-offre.html")
                .setKeepQueryParams(true).setStatusCode(HttpStatus.MOVED_PERMANENTLY);
    }
}
