package com.gi3.matchingcv.dto;

import com.gi3.matchingcv.model.Competence;
import com.gi3.matchingcv.model.Offre;
import com.gi3.matchingcv.model.OffreCompetence;
import com.gi3.matchingcv.model.Recruteur;
import com.gi3.matchingcv.model.enums.StatutCompetence;
import com.gi3.matchingcv.model.enums.StatutOffre;
import com.gi3.matchingcv.model.enums.TypeExigence;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;

import static org.assertj.core.api.Assertions.assertThat;

class OffreDtoTest {

    private static OffreCompetence oc(Offre o, long id, String nom, StatutCompetence statut) {
        Competence c = new Competence();
        c.setId(id); c.setNom(nom); c.setStatut(statut);
        OffreCompetence x = new OffreCompetence();
        x.setOffre(o); x.setCompetence(c); x.setTypeExigence(TypeExigence.REQUISE);
        return x;
    }

    @Test
    @DisplayName("Vue candidat : une compétence en attente de validation n'apparaît pas dans l'offre")
    void competencesNonValideesMasqueesAuxCandidats() {
        Offre o = new Offre();
        o.setId(1L); o.setTitre("Dev"); o.setStatut(StatutOffre.ACTIVE);
        Recruteur r = new Recruteur(); r.setId(2L); r.setNomEntreprise("Acme"); o.setRecruteur(r);
        o.setOffreCompetences(new ArrayList<>());
        o.getOffreCompetences().add(oc(o, 10L, "Java", StatutCompetence.VALIDEE));
        o.getOffreCompetences().add(oc(o, 11L, "NouveauFramework", StatutCompetence.EN_ATTENTE));
        o.getOffreCompetences().add(oc(o, 12L, "Refusée", StatutCompetence.REJETEE));

        assertThat(OffreDto.publique(o).competences()).extracting(OffreDto.CompetenceDto::nom).containsExactly("Java");
        // Le recruteur propriétaire voit toujours toutes ses compétences (avec leur statut).
        assertThat(OffreDto.from(o).competences()).hasSize(3);
    }
}
