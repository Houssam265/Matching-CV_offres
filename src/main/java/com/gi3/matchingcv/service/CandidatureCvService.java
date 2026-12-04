package com.gi3.matchingcv.service;

import com.gi3.matchingcv.dto.CvDto;
import com.gi3.matchingcv.model.AccountDocument;
import com.gi3.matchingcv.model.Candidature;
import com.gi3.matchingcv.model.CandidatureCv;
import com.gi3.matchingcv.repository.AccountDocumentRepository;
import com.gi3.matchingcv.repository.CandidatureCvRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Optional;

/**
 * Copie du CV jointe à chaque candidature : le PDF importé par le candidat,
 * ou le CV généré depuis son profil (sans email ni téléphone, comme pour tout recruteur).
 */
@Service
@Transactional
public class CandidatureCvService {

    public static final String IMPORTE = "IMPORTE";
    public static final String GENERE = "GENERE";

    private static final Logger log = LoggerFactory.getLogger(CandidatureCvService.class);

    private final CandidatureCvRepository copies;
    private final AccountDocumentRepository documents;
    private final CvService cvService;
    private final CvPdfService pdfService;

    public CandidatureCvService(CandidatureCvRepository copies, AccountDocumentRepository documents,
                                CvService cvService, CvPdfService pdfService) {
        this.copies = copies;
        this.documents = documents;
        this.cvService = cvService;
        this.pdfService = pdfService;
    }

    /** Normalise le choix du candidat ; refuse un CV importé qui n'existe pas. */
    public String verifierChoix(Long etudiantId, String choix) {
        String c = choix == null || choix.isBlank() ? GENERE : choix.strip().toUpperCase(Locale.ROOT);
        if (!c.equals(IMPORTE) && !c.equals(GENERE)) throw new IllegalArgumentException("Choix de CV inconnu.");
        if (c.equals(IMPORTE) && !documents.existsById(etudiantId))
            throw new IllegalArgumentException("Aucun CV importé : choisissez le CV généré depuis votre profil ou importez un PDF.");
        return c;
    }

    /**
     * Fige le CV envoyé. Un CV généré qui ne peut pas être produit n'empêche pas la candidature :
     * le recruteur consulte alors le profil en ligne.
     */
    public void copier(Candidature candidature, String choix) {
        Long etudiantId = candidature.getEtudiant().getId();
        CandidatureCv copie = new CandidatureCv();
        copie.setCandidatureId(candidature.getId());
        copie.setDateEnvoi(LocalDateTime.now());
        try {
            if (IMPORTE.equals(choix)) {
                AccountDocument doc = documents.findById(etudiantId).orElseThrow();
                copie.setContenu(doc.getContent());
                copie.setSource(IMPORTE);
                copie.setNomFichier(doc.getFilename() == null ? "cv.pdf" : doc.getFilename());
            } else {
                CvDto cv = cvService.sansCoordonnees(etudiantId);
                copie.setContenu(pdfService.generer(cv, true));
                copie.setSource(GENERE);
                copie.setNomFichier(CvPdfService.nomFichier(cv));
            }
            copies.save(copie);
        } catch (RuntimeException e) {
            if (IMPORTE.equals(choix)) throw e;
            log.warn("CV généré non joint à la candidature {} : {}", candidature.getId(), e.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public Optional<CandidatureCv> lire(Long candidatureId) {
        return copies.findById(candidatureId);
    }
}
