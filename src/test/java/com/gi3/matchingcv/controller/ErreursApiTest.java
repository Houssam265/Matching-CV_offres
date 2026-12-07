package com.gi3.matchingcv.controller;

import com.gi3.matchingcv.exception.CompetenceDejaExistanteException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThat;

/** Les erreurs techniques ne divulguent aucun détail interne ; les messages métier restent lisibles. */
class ErreursApiTest {

    @Test
    void uneErreurTechniqueDonneUnMessageGenerique() {
        var r = ErreursApi.reponse(new NullPointerException("Cannot invoke \"Offre.getTitre()\" because \"o\" is null"), "La création a échoué.");
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(r.getBody().get("message")).isEqualTo("La création a échoué. Réessayez dans un instant.");
    }

    @Test
    void uneErreurDeBaseDeDonneesNeMontrePasLaRequete() {
        var r = ErreursApi.reponse(new DataIntegrityViolationException("Duplicate entry 'x' for key 'UK_email'"), "La création a échoué.");
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(r.getBody().get("message")).doesNotContain("Duplicate").doesNotContain("UK_");
    }

    @Test
    void lesMessagesMetierSontTransmis() {
        assertThat(ErreursApi.reponse(new IllegalArgumentException("Le titre est obligatoire."), "x").getBody().get("message"))
                .isEqualTo("Le titre est obligatoire.");
        assertThat(ErreursApi.reponse(new CompetenceDejaExistanteException("Cette compétence existe déjà : Java"), "x").getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        var r = ErreursApi.reponse(new ResponseStatusException(HttpStatus.FORBIDDEN, "Cette offre appartient à un autre recruteur."), "x");
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(r.getBody().get("message")).isEqualTo("Cette offre appartient à un autre recruteur.");
    }
}
