package com.gi3.matchingcv.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Événements d'interface poussés en temps réel (file /user/queue/events) :
 * les pages ouvertes actualisent statuts, compteurs et messages sans rechargement.
 * Indépendant des notifications : un utilisateur qui les a désactivées voit quand même sa page se mettre à jour.
 */
@Service
public class TempsReelService {

    private static final Logger log = LoggerFactory.getLogger(TempsReelService.class);

    private final SimpMessagingTemplate messaging;

    public TempsReelService(SimpMessagingTemplate messaging) {
        this.messaging = messaging;
    }

    /** Changement d'une candidature (création, statut, retrait), poussé à ses deux participants. */
    public void candidature(Long candidatureId, Long offreId, String statut, Long... destinataires) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "CANDIDATURE");
        payload.put("candidatureId", candidatureId);
        payload.put("offreId", offreId);
        payload.put("statut", statut);
        for (Long id : destinataires) pousser(id, payload);
    }

    /** Nouveau message dans une conversation. */
    public void message(Long candidatureId, Long destinataireId) {
        pousser(destinataireId, Map.of("type", "MESSAGE", "candidatureId", candidatureId));
    }

    private void pousser(Long userId, Map<String, Object> payload) {
        if (userId == null) return;
        Runnable envoi = () -> {
            try {
                messaging.convertAndSendToUser(String.valueOf(userId), "/queue/events", payload);
            } catch (Exception e) {
                log.debug("Événement temps réel non diffusé à {} : {}", userId, e.getMessage());
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { envoi.run(); }
            });
        } else {
            envoi.run();
        }
    }
}
