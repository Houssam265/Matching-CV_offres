package com.gi3.matchingcv.controller;
import com.gi3.matchingcv.dto.CandidatureDto;
import com.gi3.matchingcv.model.enums.*;
import com.gi3.matchingcv.repository.*;
import com.gi3.matchingcv.security.Sessions;
import com.gi3.matchingcv.service.CandidatureService;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * Actions du candidat sur sa candidature.
 * Les entretiens ne sont plus planifiés dans l'application : recruteur et candidat
 * fixent leurs rendez-vous via la messagerie.
 */
@RestController @Transactional
public class ApplicationWorkflowController {
    private final CandidatureRepository applications;private final CandidatureService service;
    private final com.gi3.matchingcv.service.NotificationService notifications;
    public ApplicationWorkflowController(CandidatureRepository applications,CandidatureService service,com.gi3.matchingcv.service.NotificationService notifications){this.applications=applications;this.service=service;this.notifications=notifications;}

    @PatchMapping("/api/candidatures/{id}/retirer") @PreAuthorize("hasRole('ETUDIANT')")
    public CandidatureDto withdraw(@PathVariable Long id){
        var c=applications.findById(id).orElseThrow();
        if(!c.getEtudiant().getId().equals(Sessions.current().id()))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if(c.getStatut()==StatutCandidature.RETIREE)return CandidatureDto.from(c);
        CandidatureDto result=service.changerStatut(id,StatutCandidature.RETIREE);
        // Le recruteur est prévenu : il n'attend plus de réponse de ce candidat.
        var recruteur=c.getOffre().getRecruteur();
        if(recruteur!=null){
            String candidat=((c.getEtudiant().getPrenom()==null?"":c.getEtudiant().getPrenom())+" "+(c.getEtudiant().getNom()==null?"":c.getEtudiant().getNom())).trim();
            notifications.notifier(recruteur.getId(),TypeNotification.CANDIDATURE_RETIREE,"Candidature retirée",
                (candidat.isEmpty()?"Un candidat":candidat)+" a retiré sa candidature à l'offre « "+c.getOffre().getTitre()+" ».",
                "/candidats-offre.html?offre="+c.getOffre().getId(),c.getOffre().getId(),id,null,null,Sessions.current().id());
        }
        return result;
    }
}
