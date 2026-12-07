package com.gi3.matchingcv;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Point d'entrée principal de l'application Matching CV-Offres.
 * GI3 — ENSA Tétouan
 */
@EnableAsync
@EnableScheduling
@SpringBootApplication
public class MatchingCvOffresApplication {

    public static void main(String[] args) {
        // Adresses IPv4 d'abord : sur un réseau sans IPv6 fonctionnel, la connexion SMTP (Gmail)
        // tentait l'adresse IPv6 et échouait au bout du délai.
        if (System.getProperty("java.net.preferIPv4Addresses") == null)
            System.setProperty("java.net.preferIPv4Addresses", "true");
        SpringApplication.run(MatchingCvOffresApplication.class, args);
    }

}
