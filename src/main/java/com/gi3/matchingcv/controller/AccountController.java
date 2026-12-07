package com.gi3.matchingcv.controller;

import com.gi3.matchingcv.event.OffreClotureeEvent;
import com.gi3.matchingcv.model.AccountDocument;
import com.gi3.matchingcv.model.AccountPhoto;
import com.gi3.matchingcv.model.AccountProfile;
import com.gi3.matchingcv.model.Utilisateur;
import com.gi3.matchingcv.model.enums.Role;
import com.gi3.matchingcv.model.enums.StatutCandidature;
import com.gi3.matchingcv.model.enums.StatutOffre;
import com.gi3.matchingcv.repository.*;
import com.gi3.matchingcv.security.Passwords;
import com.gi3.matchingcv.security.Sessions;
import com.gi3.matchingcv.service.AccountRecoveryService;
import com.gi3.matchingcv.service.CvService;
import com.gi3.matchingcv.service.DonneesPersonnellesService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Compte de l'utilisateur connecté (tous rôles) : profil, sécurité, CV déposé, photo,
 * export des données personnelles et suppression du compte.
 */
@RestController
@RequestMapping("/api/account")
@Transactional
public class AccountController {

    private static final int CV_MAX = 5 * 1024 * 1024;
    private static final int PHOTO_MAX = 2 * 1024 * 1024;
    private static final String CONFIRMATION_SUPPRESSION = "SUPPRIMER";
    private static final Set<StatutCandidature> EN_COURS =
            EnumSet.of(StatutCandidature.ENVOYEE, StatutCandidature.VUE, StatutCandidature.ENTRETIEN);
    private static final String[] PALETTE_AVATAR = {"#22744b", "#1d5f8a", "#7a4fa3", "#b0582b", "#2b7a78", "#8a6d1d"};

    private final UtilisateurRepository users;
    private final AccountProfileRepository profiles;
    private final AccountDocumentRepository documents;
    private final AccountPhotoRepository photos;
    private final AccountRecoveryService recovery;
    private final CvService cvs;
    private final CandidatureRepository applications;
    private final OffreRepository offers;
    private final ApplicationEventPublisher events;
    private final DonneesPersonnellesService donnees;

    public AccountController(UtilisateurRepository users, AccountProfileRepository profiles, AccountDocumentRepository documents,
                             AccountRecoveryService recovery, AccountPhotoRepository photos, CvService cvs,
                             CandidatureRepository applications, OffreRepository offers, ApplicationEventPublisher events,
                             DonneesPersonnellesService donnees) {
        this.users = users;
        this.profiles = profiles;
        this.documents = documents;
        this.recovery = recovery;
        this.photos = photos;
        this.cvs = cvs;
        this.applications = applications;
        this.offers = offers;
        this.events = events;
        this.donnees = donnees;
    }

    private Utilisateur user() {
        return users.findById(Sessions.current().id()).orElseThrow();
    }

    private AccountProfile profile() {
        Long id = Sessions.current().id();
        return profiles.findById(id).orElseGet(() -> {
            var p = new AccountProfile();
            p.setUserId(id);
            return p;
        });
    }

    // ------------------------------------------------------------------ Profil

    @GetMapping
    public Map<String, Object> get() {
        var u = user();
        var result = new LinkedHashMap<String, Object>();
        result.put("id", u.getId());
        result.put("prenom", u.getPrenom());
        result.put("nom", u.getNom());
        result.put("email", u.getEmail());
        result.put("emailVerified", Boolean.TRUE.equals(u.getEmailVerified()));
        result.put("motDePasseDefini", u.aUnMotDePasse());
        result.put("role", u.getRole());
        result.put("profile", profile());
        result.put("hasCv", documents.existsById(u.getId()));
        result.put("hasPhoto", photos.existsById(u.getId()));
        return result;
    }

    public record ProfileRequest(
            @NotBlank @Size(max = 100) String prenom,
            @NotBlank @Size(max = 100) String nom,
            @Size(max = 150) String headline,
            @Size(max = 2000) String biography,
            @Size(max = 150) String availability,
            @Pattern(regexp = "^(https://[^\\s]+|)$") @Size(max = 500) String professionalUrl,
            @Pattern(regexp = "^(https://[^\\s]+|)$") @Size(max = 500) String portfolioUrl,
            boolean notificationsEnabled,
            // Champs du CV : null = inchangé (les écrans qui ne les connaissent pas ne les effacent pas)
            @Email(message = "Email de contact invalide.") @Size(max = 254) String contactEmail,
            @Pattern(regexp = "^[+0-9 ().-]{0,25}$", message = "Numéro de téléphone invalide.") String telephone,
            @Size(max = 100) String ville,
            @Pattern(regexp = "^(https://[^\\s]+|)$", message = "Le lien GitHub doit commencer par https://") @Size(max = 500) String githubUrl,
            @Size(max = 100) String formationPeriode,
            @Size(max = 500) String langues,
            @Size(max = 500) String interets) {}

    @PutMapping
    public Map<String, Object> update(@Valid @RequestBody ProfileRequest r) {
        var u = user();
        u.setPrenom(r.prenom().trim());
        u.setNom(r.nom().trim());
        u.setNotificationsEnabled(r.notificationsEnabled());
        users.save(u);

        var p = profile();
        p.setHeadline(r.headline());
        p.setBiography(r.biography());
        p.setAvailability(r.availability());
        p.setProfessionalUrl(r.professionalUrl());
        p.setPortfolioUrl(r.portfolioUrl());
        p.setNotificationsEnabled(r.notificationsEnabled());
        if (r.contactEmail() != null) p.setContactEmail(clean(r.contactEmail()));
        if (r.telephone() != null) p.setTelephone(clean(r.telephone()));
        if (r.ville() != null) p.setVille(clean(r.ville()));
        if (r.githubUrl() != null) p.setGithubUrl(clean(r.githubUrl()));
        if (r.formationPeriode() != null) p.setFormationPeriode(clean(r.formationPeriode()));
        if (r.langues() != null) p.setLangues(clean(r.langues()));
        if (r.interets() != null) p.setInterets(clean(r.interets()));
        profiles.save(p);
        return get();
    }

    private static String clean(String v) {
        return v == null ? null : v.strip();
    }

    // ------------------------------------------------------------------ Sécurité

    /** currentPassword est facultatif pour un compte Google / GitHub qui choisit son premier mot de passe. */
    public record PasswordRequest(@Size(max = 72) String currentPassword, @NotBlank @Size(max = 72) String newPassword) {}

    @PostMapping("/password")
    public Map<String, Object> password(@Valid @RequestBody PasswordRequest r, HttpServletRequest request, HttpServletResponse response) {
        var u = user();
        boolean premier = !u.aUnMotDePasse();
        if (!premier && !Passwords.matches(r.currentPassword(), u.getMotDePasse()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mot de passe actuel incorrect.");
        AccountRecoveryService.validatePassword(r.newPassword());
        u.setMotDePasse(Passwords.hash(r.newPassword()));
        u.setMotDePasseDefini(true);
        // Toutes les sessions ouvertes deviennent invalides.
        u.setSecurityVersion(u.getSecurityVersion() + 1);
        users.save(u);
        if (premier) {
            // Premier mot de passe : cet appareil reste connecté.
            Sessions.login(u, request, response);
            return Map.of("message", "Mot de passe enregistré. Vous pouvez aussi vous connecter avec votre adresse email.", "reconnexion", false);
        }
        return Map.of("message", "Mot de passe modifié. Reconnectez-vous.", "reconnexion", true);
    }

    /** Envoie un code de vérification à 6 chiffres à l'adresse du compte. */
    @PostMapping("/verify-email")
    public Map<String, String> verify() {
        String adresse = recovery.envoyerCode(Sessions.current().id());
        return Map.of("message", "Un code à 6 chiffres a été envoyé à " + adresse + ". Il est valable 15 minutes.",
                "email", adresse);
    }

    public record CodeRequest(@NotBlank(message = "Saisissez le code reçu par email.") @Size(max = 12) String code) {}

    @PostMapping("/verify-email/code")
    public Map<String, String> verifyCode(@Valid @RequestBody CodeRequest r) {
        recovery.verifierCode(Sessions.current().id(), r.code());
        return Map.of("message", "Adresse email vérifiée.");
    }

    /** Déconnecte tous les autres appareils ; la session en cours est renouvelée. */
    @PostMapping("/sessions/revoke")
    public Map<String, String> revokeOtherSessions(HttpServletRequest request, HttpServletResponse response) {
        var u = user();
        u.setSecurityVersion(u.getSecurityVersion() + 1);
        users.save(u);
        Sessions.login(u, request, response);
        return Map.of("message", "Vos autres appareils ont été déconnectés.");
    }

    // ------------------------------------------------------------------ Données personnelles

    /** Export de toutes les données du compte (fichier JSON). */
    @GetMapping("/export")
    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> export() {
        String fichier = "matchingcv-mes-donnees-" + LocalDate.now() + ".json";
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(fichier).build().toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(donnees.exporter(Sessions.current().id()));
    }

    /** motDePasse est facultatif pour un compte Google / GitHub sans mot de passe choisi. */
    public record DeleteRequest(@Size(max = 72) String motDePasse, @NotBlank String confirmation) {}

    @DeleteMapping
    public Map<String, String> delete(@Valid @RequestBody DeleteRequest r, HttpServletRequest request) {
        var u = user();
        if (u.getRole() == Role.ADMIN)
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Un compte administrateur ne peut pas être supprimé depuis cet écran.");
        boolean motDePasseValide = !u.aUnMotDePasse() || Passwords.matches(r.motDePasse(), u.getMotDePasse());
        if (!CONFIRMATION_SUPPRESSION.equals(r.confirmation()) || !motDePasseValide)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Confirmation ou mot de passe incorrect.");
        fermerActivite(u);
        donnees.effacer(u);
        u.setActive(false);
        u.setSecurityVersion(u.getSecurityVersion() + 1);
        u.setNom("Compte supprimé");
        u.setPrenom("");
        u.setEmail("deleted-" + UUID.randomUUID() + "@invalid.local");
        u.setMotDePasse(Passwords.hash(UUID.randomUUID().toString()));
        users.save(u);
        var session = request.getSession(false);
        if (session != null) session.invalidate();
        return Map.of("message", "Compte supprimé : vos coordonnées sont anonymisées et vos documents effacés. "
                + "L'historique des candidatures reste visible des recruteurs, sans votre nom.");
    }

    /**
     * Un compte supprimé ne laisse rien « en suspens » : les candidatures en cours d'un étudiant sont retirées,
     * les offres actives d'un recruteur sont clôturées et leurs candidats prévenus.
     */
    private void fermerActivite(Utilisateur u) {
        var now = LocalDateTime.now();
        if (u.getRole() == Role.ETUDIANT) {
            for (var c : applications.findByEtudiantIdAndStatutIn(u.getId(), EN_COURS)) {
                c.setStatut(StatutCandidature.RETIREE);
                if (c.getDateTraitement() == null) c.setDateTraitement(now);
            }
        } else if (u.getRole() == Role.RECRUTEUR) {
            for (var o : offers.findByRecruteurIdOrderByDatePublicationDesc(u.getId())) {
                if (o.getStatut() != StatutOffre.ACTIVE) continue;
                o.setStatut(StatutOffre.CLOTUREE);
                var ids = applications.findByOffreIdAndStatutIn(o.getId(), EN_COURS).stream()
                        .map(c -> c.getEtudiant().getId()).distinct().toList();
                if (!ids.isEmpty()) events.publishEvent(new OffreClotureeEvent(o.getId(), o.getTitre(), ids));
            }
        }
    }

    // ------------------------------------------------------------------ CV déposé (candidats)

    @PostMapping(value = "/cv", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, String> upload(@RequestParam MultipartFile file) throws IOException {
        if (user().getRole() != Role.ETUDIANT) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        byte[] bytes = file.getBytes();
        if (bytes.length < 5 || bytes.length > CV_MAX || !new String(bytes, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-"))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Sélectionnez un PDF de 5 Mo maximum.");
        var d = new AccountDocument();
        d.setUserId(Sessions.current().id());
        d.setContent(bytes);
        d.setFilename("cv.pdf");
        documents.save(d);
        return Map.of("message", "CV enregistré.");
    }

    @GetMapping("/cv")
    public ResponseEntity<byte[]> download() {
        var d = documents.findById(Sessions.current().id()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"cv.pdf\"")
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(d.getContent());
    }

    @DeleteMapping("/cv")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteCv() {
        documents.deleteById(Sessions.current().id());
    }

    /** Données structurées du CV de l'étudiant connecté (page d'export / impression). */
    @GetMapping("/cv-data")
    public com.gi3.matchingcv.dto.CvDto cvData() {
        return cvs.pourEtudiant(Sessions.current().id());
    }

    // ------------------------------------------------------------------ Photo de profil (tous rôles)

    @PostMapping(value = "/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, String> uploadPhoto(@RequestParam MultipartFile file) throws IOException {
        byte[] bytes = file.getBytes();
        String type = imageType(bytes);
        if (bytes.length > PHOTO_MAX || type == null)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choisissez une image JPEG, PNG ou WebP de 2 Mo maximum.");
        Long id = Sessions.current().id();
        var photo = photos.findById(id).orElseGet(AccountPhoto::new);
        photo.setUserId(id);
        photo.setContent(bytes);
        photo.setContentType(type);
        photo.setUpdatedAt(LocalDateTime.now());
        photos.save(photo);
        return Map.of("message", "Photo de profil mise à jour.");
    }

    @DeleteMapping("/photo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deletePhoto() {
        photos.deleteById(Sessions.current().id());
    }

    /**
     * Photo de profil d'un utilisateur, visible par tout compte connecté.
     * Sans photo, renvoie un avatar SVG à ses initiales : l'image est donc toujours valide.
     */
    @GetMapping("/photo/{userId}")
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> photo(@PathVariable Long userId,
                                        @RequestHeader(value = HttpHeaders.IF_NONE_MATCH, required = false) String ifNoneMatch) {
        var photo = photos.findById(userId).orElse(null);
        byte[] body;
        String type;
        String etag;
        if (photo != null) {
            body = photo.getContent();
            type = photo.getContentType();
            long version = photo.getUpdatedAt() == null ? 0 : photo.getUpdatedAt().toEpochSecond(ZoneOffset.UTC);
            etag = "\"p" + userId + "-" + version + "\"";
        } else {
            var u = users.findById(userId).orElse(null);
            String initials = u == null || !u.isActive() ? "?" : initiale(u.getPrenom()) + initiale(u.getNom());
            if (initials.isEmpty()) initials = "?";
            String bg = PALETTE_AVATAR[(int) (Math.abs(userId) % PALETTE_AVATAR.length)];
            body = ("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\"><rect width=\"96\" height=\"96\" fill=\"" + bg + "\"/>"
                    + "<text x=\"48\" y=\"50\" dy=\".35em\" text-anchor=\"middle\" font-family=\"Inter,Segoe UI,Arial,sans-serif\" font-size=\"38\" font-weight=\"600\" fill=\"#fff\">"
                    + initials + "</text></svg>").getBytes(StandardCharsets.UTF_8);
            type = "image/svg+xml";
            etag = "\"i" + userId + "-" + Integer.toHexString(initials.hashCode()) + "\"";
        }
        if (etag.equals(ifNoneMatch)) return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(etag).build();
        return ResponseEntity.ok()
                .eTag(etag)
                .header(HttpHeaders.CACHE_CONTROL, "private, no-cache")
                .header("X-Content-Type-Options", "nosniff")
                .header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")
                .contentType(MediaType.parseMediaType(type))
                .body(body);
    }

    /** Première lettre (lettre Unicode uniquement), en majuscule : jamais de caractère interprétable en SVG. */
    private static String initiale(String s) {
        if (s == null) return "";
        for (int i = 0; i < s.length(); ) {
            int cp = s.codePointAt(i);
            if (Character.isLetter(cp)) return new String(Character.toChars(Character.toUpperCase(cp)));
            i += Character.charCount(cp);
        }
        return "";
    }

    private static String imageType(byte[] b) {
        if (b.length > 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) return "image/jpeg";
        if (b.length > 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') return "image/png";
        if (b.length > 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        return null;
    }
}
