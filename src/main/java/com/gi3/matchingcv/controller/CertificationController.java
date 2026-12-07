package com.gi3.matchingcv.controller;

import com.gi3.matchingcv.model.Certification;
import com.gi3.matchingcv.model.Competence;
import com.gi3.matchingcv.model.Etudiant;
import com.gi3.matchingcv.model.enums.StatutCompetence;
import com.gi3.matchingcv.repository.CertificationRepository;
import com.gi3.matchingcv.repository.CompetenceRepository;
import com.gi3.matchingcv.repository.EtudiantRepository;
import com.gi3.matchingcv.security.Sessions;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.time.LocalDate;
import java.util.*;

/**
 * Certifications de l'étudiant connecté (rubrique de « Mon compte »).
 * Une certification valide sur une compétence approuvée compte comme preuve dans le matching.
 */
@RestController
@RequestMapping("/api/account/certifications")
@Transactional
public class CertificationController {

    private static final int JUSTIFICATIF_MAX = 5 * 1024 * 1024;
    private static final int MAX_PAR_ETUDIANT = 30;

    private final CertificationRepository certifications;
    private final EtudiantRepository etudiants;
    private final CompetenceRepository competences;

    public CertificationController(CertificationRepository certifications, EtudiantRepository etudiants,
                                   CompetenceRepository competences) {
        this.certifications = certifications;
        this.etudiants = etudiants;
        this.competences = competences;
    }

    public record CompetenceRef(Long id, String nom, StatutCompetence statut) {}

    public record CertificationDto(Long id, String nom, String organisme, LocalDate dateObtention, LocalDate dateExpiration,
                                   String identifiant, String urlVerification, boolean justificatif, String justificatifNom,
                                   boolean valide, List<CompetenceRef> competences) {
        static CertificationDto from(Certification c) {
            return new CertificationDto(c.getId(), c.getNom(), c.getOrganisme(), c.getDateObtention(), c.getDateExpiration(),
                    c.getIdentifiant(), c.getUrlVerification(), c.getJustificatif() != null, c.getJustificatifNom(), c.estValide(),
                    c.getCompetences().stream().map(x -> new CompetenceRef(x.getId(), x.getNom(), x.getStatut())).toList());
        }
    }

    public record CertificationRequest(
            @NotBlank(message = "Indiquez le nom de la certification.") @Size(max = 150) String nom,
            @NotBlank(message = "Indiquez l'organisme qui l'a délivrée.") @Size(max = 150) String organisme,
            @NotNull(message = "Indiquez la date d'obtention.") LocalDate dateObtention,
            LocalDate dateExpiration,
            @Size(max = 100) String identifiant,
            @Pattern(regexp = "^(https://[^\\s]+|)$", message = "Le lien de vérification doit commencer par https://") @Size(max = 500) String urlVerification,
            @Size(max = 20, message = "20 compétences maximum par certification.") List<Long> competenceIds) {}

    private Etudiant etudiant() {
        return etudiants.findById(Sessions.current().id())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "Les certifications sont réservées aux comptes candidats."));
    }

    private Certification mienne(Long id) {
        Certification c = certifications.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Certification introuvable."));
        if (!c.getEtudiant().getId().equals(Sessions.current().id())) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Certification introuvable.");
        return c;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public List<CertificationDto> lister() {
        return certifications.findByEtudiantIdOrderByDateObtentionDesc(etudiant().getId()).stream().map(CertificationDto::from).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CertificationDto creer(@Valid @RequestBody CertificationRequest r) {
        Etudiant e = etudiant();
        if (certifications.findByEtudiantIdOrderByDateObtentionDesc(e.getId()).size() >= MAX_PAR_ETUDIANT)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vous avez atteint le nombre maximum de certifications.");
        Certification c = new Certification();
        c.setEtudiant(e);
        appliquer(c, r);
        return CertificationDto.from(certifications.save(c));
    }

    @PutMapping("/{id}")
    public CertificationDto modifier(@PathVariable Long id, @Valid @RequestBody CertificationRequest r) {
        Certification c = mienne(id);
        appliquer(c, r);
        return CertificationDto.from(certifications.save(c));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void supprimer(@PathVariable Long id) {
        certifications.delete(mienne(id));
    }

    @PostMapping(value = "/{id}/justificatif", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public CertificationDto deposerJustificatif(@PathVariable Long id, @RequestParam MultipartFile file) throws IOException {
        Certification c = mienne(id);
        byte[] bytes = file.getBytes();
        String type = typeJustificatif(bytes);
        if (bytes.length > JUSTIFICATIF_MAX || type == null)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Joignez un PDF, JPEG ou PNG de 5 Mo maximum.");
        c.setJustificatif(bytes);
        c.setJustificatifType(type);
        String nom = file.getOriginalFilename() == null ? "justificatif" : file.getOriginalFilename().replaceAll("[^A-Za-z0-9._ -]", "_");
        c.setJustificatifNom(nom.length() > 150 ? nom.substring(nom.length() - 150) : nom);
        return CertificationDto.from(certifications.save(c));
    }

    @GetMapping("/{id}/justificatif")
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> justificatif(@PathVariable Long id) {
        Certification c = mienne(id);
        if (c.getJustificatif() == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Aucun justificatif.");
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(c.getJustificatifType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().filename(
                        c.getJustificatifNom() == null ? "justificatif" : c.getJustificatifNom()).build().toString())
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(c.getJustificatif());
    }

    @DeleteMapping("/{id}/justificatif")
    public CertificationDto retirerJustificatif(@PathVariable Long id) {
        Certification c = mienne(id);
        c.setJustificatif(null);
        c.setJustificatifType(null);
        c.setJustificatifNom(null);
        return CertificationDto.from(certifications.save(c));
    }

    private void appliquer(Certification c, CertificationRequest r) {
        if (r.dateObtention().isAfter(LocalDate.now()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La date d'obtention ne peut pas être dans le futur.");
        if (r.dateExpiration() != null && r.dateExpiration().isBefore(r.dateObtention()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La date d'expiration doit suivre la date d'obtention.");
        c.setNom(r.nom().strip());
        c.setOrganisme(r.organisme().strip());
        c.setDateObtention(r.dateObtention());
        c.setDateExpiration(r.dateExpiration());
        c.setIdentifiant(r.identifiant() == null || r.identifiant().isBlank() ? null : r.identifiant().strip());
        c.setUrlVerification(r.urlVerification() == null || r.urlVerification().isBlank() ? null : r.urlVerification().strip());
        List<Competence> liees = new ArrayList<>();
        for (Long cid : new LinkedHashSet<>(r.competenceIds() == null ? List.<Long>of() : r.competenceIds())) {
            Competence comp = competences.findById(cid)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Compétence inconnue."));
            if (comp.getStatut() == StatutCompetence.REJETEE)
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La compétence « " + comp.getNom() + " » a été refusée au catalogue.");
            liees.add(comp);
        }
        c.getCompetences().clear();
        c.getCompetences().addAll(liees);
    }

    private static String typeJustificatif(byte[] b) {
        if (b.length > 4 && b[0] == '%' && b[1] == 'P' && b[2] == 'D' && b[3] == 'F') return "application/pdf";
        if (b.length > 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) return "image/jpeg";
        if (b.length > 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') return "image/png";
        return null;
    }
}
