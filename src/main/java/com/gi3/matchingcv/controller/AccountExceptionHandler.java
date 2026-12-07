package com.gi3.matchingcv.controller;

import jakarta.validation.ConstraintViolation;
import org.springframework.http.ResponseEntity;
import org.springframework.mail.MailException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

/** Erreurs des contrôleurs du compte et de la récupération d'accès, en {"message": …}. */
@RestControllerAdvice(assignableTypes = {AccountController.class, RecoveryController.class,
        SavedOfferController.class, ApplicationWorkflowController.class})
public class AccountExceptionHandler {

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> status(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode())
                .body(Map.of("message", e.getReason() == null ? "Opération impossible." : e.getReason()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, String>> invalid(MethodArgumentNotValidException e) {
        String message = e.getBindingResult().getFieldErrors().stream().findFirst()
                .map(AccountExceptionHandler::message)
                .orElse("Vérifiez les champs du formulaire.");
        return ResponseEntity.badRequest().body(Map.of("message", message));
    }

    /** Message rédigé dans l'annotation s'il existe, sinon le nom du champ à corriger. */
    private static String message(FieldError f) {
        try {
            var violation = f.unwrap(ConstraintViolation.class);
            if (!violation.getMessageTemplate().startsWith("{")) return violation.getMessage();
        } catch (IllegalArgumentException ignored) {
            // erreur de liaison (type invalide) : pas de contrainte associée
        }
        return "Vérifiez les champs du formulaire : " + f.getField();
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<Map<String, String>> conflict(IllegalStateException e) {
        return ResponseEntity.status(409)
                .body(Map.of("message", e.getMessage() == null ? "Opération impossible dans l'état actuel." : e.getMessage()));
    }

    @ExceptionHandler(MailException.class)
    public ResponseEntity<Map<String, String>> email(MailException e) {
        return ResponseEntity.status(503).body(Map.of("message", "Le serveur d'emails ne répond pas : l'email n'a pas pu être envoyé. Réessayez dans quelques minutes."));
    }
}
