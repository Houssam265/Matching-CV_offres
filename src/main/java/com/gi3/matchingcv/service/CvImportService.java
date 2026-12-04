package com.gi3.matchingcv.service;

import com.gi3.matchingcv.model.AccountProfile;
import com.gi3.matchingcv.model.Competence;
import com.gi3.matchingcv.model.Etudiant;
import com.gi3.matchingcv.model.enums.StatutCompetence;
import com.gi3.matchingcv.repository.AccountProfileRepository;
import com.gi3.matchingcv.repository.CompetenceRepository;
import com.gi3.matchingcv.repository.EtudiantRepository;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Import d'un CV PDF : le texte est analysé pour proposer coordonnées, liens, langues et
 * compétences du catalogue. Rien n'est enregistré à l'analyse : l'étudiant vérifie puis confirme.
 */
@Service
@Transactional
public class CvImportService {

    private static final int TEXTE_MAX = 60_000;
    private static final Pattern EMAIL = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    private static final Pattern TELEPHONE = Pattern.compile("(?<![\\d])(\\+?\\d{1,3}[ .-]?)?(\\(?0?\\d\\)?[ .-]?)(\\d{2}[ .-]?){3,4}\\d{1,2}(?![\\d])");
    private static final Pattern URL = Pattern.compile("(?i)\\b((?:https?://)?(?:www\\.)?(?:linkedin\\.com/in|github\\.com|gitlab\\.com)/[A-Za-z0-9_./-]+|https?://[^\\s)>\\]]+)");
    private static final Map<String, String> LANGUES = new LinkedHashMap<>();
    static {
        LANGUES.put("arabe", "Arabe");
        LANGUES.put("francais", "Français");
        LANGUES.put("anglais", "Anglais");
        LANGUES.put("espagnol", "Espagnol");
        LANGUES.put("allemand", "Allemand");
        LANGUES.put("italien", "Italien");
        LANGUES.put("amazigh", "Amazigh");
        LANGUES.put("tamazight", "Tamazight");
        LANGUES.put("chinois", "Chinois");
        LANGUES.put("portugais", "Portugais");
        LANGUES.put("japonais", "Japonais");
        LANGUES.put("russe", "Russe");
        LANGUES.put("turc", "Turc");
        LANGUES.put("english", "Anglais");
        LANGUES.put("french", "Français");
        LANGUES.put("arabic", "Arabe");
        LANGUES.put("spanish", "Espagnol");
        LANGUES.put("german", "Allemand");
    }
    private static final Pattern NIVEAU = Pattern.compile("(?i)\\b(A1|A2|B1|B2|C1|C2|natif|native|maternelle|courant|bilingue|fluent|interm[ée]diaire|d[ée]butant|notions|professionnel|scolaire|toeic\\s*\\d{3}|toefl\\s*\\d{2,3}|ielts\\s*[\\d.]+|delf\\s*[abc]\\d|dalf\\s*c\\d)\\b");

    public record CompetenceTrouvee(Long id, String nom, String categorie, boolean dejaDansProfil) {}

    public record Analyse(boolean texteLisible, String email, String telephone, String linkedin, String github,
                          String portfolio, List<String> langues, List<CompetenceTrouvee> competences,
                          Map<String, String> profilActuel) {}

    public record Confirmation(String telephone, String linkedin, String github, String portfolio,
                               List<String> langues, List<Long> competenceIds) {}

    private final EtudiantRepository etudiants;
    private final CompetenceRepository competences;
    private final AccountProfileRepository profils;

    public CvImportService(EtudiantRepository etudiants, CompetenceRepository competences, AccountProfileRepository profils) {
        this.etudiants = etudiants;
        this.competences = competences;
        this.profils = profils;
    }

    @Transactional(readOnly = true)
    public Analyse analyser(Long etudiantId, byte[] pdf) {
        Etudiant e = etudiant(etudiantId);
        String texte = extraireTexte(pdf);
        AccountProfile p = profils.findById(etudiantId).orElseGet(AccountProfile::new);
        Map<String, String> actuel = new LinkedHashMap<>();
        actuel.put("telephone", vide(p.getTelephone()));
        actuel.put("linkedin", vide(p.getProfessionalUrl()));
        actuel.put("github", vide(p.getGithubUrl()));
        actuel.put("portfolio", vide(p.getPortfolioUrl()));
        actuel.put("langues", vide(p.getLangues()));
        if (texte.isBlank()) {
            return new Analyse(false, null, null, null, null, null, List.of(), List.of(), actuel);
        }

        String email = premier(EMAIL, texte);
        String telephone = telephone(texte);
        String linkedin = null, github = null, portfolio = null;
        Matcher m = URL.matcher(texte);
        while (m.find()) {
            String url = m.group(1).replaceAll("[.,;]+$", "");
            String lower = url.toLowerCase(Locale.ROOT);
            if (!lower.startsWith("http")) url = "https://" + url;
            if (lower.contains("linkedin.com/in") && linkedin == null) linkedin = url;
            else if ((lower.contains("github.com/") || lower.contains("gitlab.com/")) && github == null) github = url;
            else if (portfolio == null && !lower.contains("linkedin.") && !lower.contains("github.") && !lower.contains("gitlab.")) portfolio = url;
        }

        Set<Long> dejaDansProfil = new HashSet<>();
        e.getCompetences().forEach(c -> dejaDansProfil.add(c.getId()));
        String normalise = normaliser(texte);
        List<CompetenceTrouvee> trouvees = new ArrayList<>();
        for (Competence c : competences.findByStatut(StatutCompetence.VALIDEE)) {
            if (present(c.getNom(), texte, normalise)) {
                trouvees.add(new CompetenceTrouvee(c.getId(), c.getNom(), c.getCategorie(), dejaDansProfil.contains(c.getId())));
            }
        }
        trouvees.sort(Comparator.comparing(CompetenceTrouvee::dejaDansProfil).thenComparing(CompetenceTrouvee::nom, String.CASE_INSENSITIVE_ORDER));

        return new Analyse(true, email, telephone, linkedin, github, portfolio, langues(texte), trouvees, actuel);
    }

    /** Applique uniquement ce que l'étudiant a coché ; les compétences rejoignent sa liste personnelle. */
    public Map<String, Object> confirmer(Long etudiantId, Confirmation c) {
        Etudiant e = etudiant(etudiantId);
        AccountProfile p = profils.findById(etudiantId).orElseGet(() -> { var n = new AccountProfile(); n.setUserId(etudiantId); return n; });
        if (nonVide(c.telephone())) {
            if (!c.telephone().strip().matches("^[+0-9 ().-]{6,25}$")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Numéro de téléphone invalide.");
            p.setTelephone(c.telephone().strip());
        }
        if (nonVide(c.linkedin())) p.setProfessionalUrl(lien(c.linkedin()));
        if (nonVide(c.github())) p.setGithubUrl(lien(c.github()));
        if (nonVide(c.portfolio())) p.setPortfolioUrl(lien(c.portfolio()));
        if (c.langues() != null && !c.langues().isEmpty()) {
            LinkedHashSet<String> fusion = new LinkedHashSet<>();
            if (nonVide(p.getLangues())) Arrays.stream(p.getLangues().split("[\r\n;]+")).map(String::strip).filter(s -> !s.isEmpty()).forEach(fusion::add);
            c.langues().stream().filter(Objects::nonNull).map(String::strip).filter(s -> !s.isEmpty() && s.length() <= 80)
                    .filter(s -> fusion.stream().noneMatch(x -> x.equalsIgnoreCase(s))).forEach(fusion::add);
            String joined = String.join("\n", fusion);
            p.setLangues(joined.length() > 500 ? joined.substring(0, 500) : joined);
        }
        profils.save(p);

        int ajoutees = 0;
        Set<Long> deja = new HashSet<>();
        e.getCompetences().forEach(x -> deja.add(x.getId()));
        for (Long id : c.competenceIds() == null ? List.<Long>of() : new LinkedHashSet<>(c.competenceIds())) {
            if (deja.contains(id)) continue;
            Competence comp = competences.findById(id).orElse(null);
            if (comp == null || comp.getStatut() != StatutCompetence.VALIDEE) continue;
            e.getCompetences().add(comp);
            deja.add(id);
            ajoutees++;
        }
        etudiants.save(e);
        return Map.of("competencesAjoutees", ajoutees, "message",
                ajoutees == 0 ? "Profil mis à jour." : "Profil mis à jour : " + ajoutees + " compétence" + (ajoutees > 1 ? "s" : "") + " ajoutée" + (ajoutees > 1 ? "s" : "") + ".");
    }

    // ------------------------------------------------------------------

    private Etudiant etudiant(Long id) {
        return etudiants.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "L'import de CV est réservé aux comptes candidats."));
    }

    static String extraireTexte(byte[] pdf) {
        if (pdf == null || pdf.length < 5 || !new String(pdf, 0, 5, java.nio.charset.StandardCharsets.US_ASCII).equals("%PDF-"))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Sélectionnez un PDF de 5 Mo maximum.");
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            if (doc.isEncrypted()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ce PDF est protégé : exportez-le sans mot de passe.");
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setEndPage(Math.min(doc.getNumberOfPages(), 6));
            String t = stripper.getText(doc);
            return t.length() > TEXTE_MAX ? t.substring(0, TEXTE_MAX) : t;
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ce PDF n'a pas pu être lu. Essayez un autre export.");
        }
    }

    static String normaliser(String s) {
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
    }

    /** Nom de compétence présent comme mot entier (« Java » ne correspond pas à « JavaScript »). */
    static boolean present(String nom, String texte, String normalise) {
        if (nom == null || nom.isBlank()) return false;
        String n = nom.strip();
        // Noms très courts (C, R, Go) : correspondance exacte, sensible à la casse.
        boolean court = n.length() <= 2;
        String cible = court ? n : normaliser(n);
        String source = court ? texte : normalise;
        Pattern p = Pattern.compile("(?<![\\p{L}\\p{N}+#.])" + Pattern.quote(cible).replace(" ", "\\E\\s+\\Q") + "(?![\\p{L}\\p{N}+#])");
        return p.matcher(source).find();
    }

    static String telephone(String texte) {
        Matcher m = TELEPHONE.matcher(texte);
        while (m.find()) {
            String brut = m.group().strip();
            long chiffres = brut.chars().filter(Character::isDigit).count();
            if (chiffres >= 9 && chiffres <= 15 && !brut.matches("\\d{4}\\s*-\\s*\\d{4}")) return brut;
        }
        return null;
    }

    static List<String> langues(String texte) {
        List<String> resultat = new ArrayList<>();
        Set<String> vues = new HashSet<>();
        for (String ligne : texte.split("\\R")) {
            String norm = normaliser(ligne);
            for (var entry : LANGUES.entrySet()) {
                if (vues.contains(entry.getValue())) continue;
                if (!Pattern.compile("\\b" + entry.getKey() + "\\b").matcher(norm).find()) continue;
                vues.add(entry.getValue());
                // Le niveau est cherché juste après le nom de la langue, sur la même ligne.
                int idx = norm.indexOf(entry.getKey());
                String suite = ligne.substring(Math.min(ligne.length(), idx + entry.getKey().length()));
                Matcher niveau = NIVEAU.matcher(suite.length() > 40 ? suite.substring(0, 40) : suite);
                resultat.add(niveau.find() ? entry.getValue() + " — " + niveau.group(1) : entry.getValue());
            }
        }
        return resultat;
    }

    private static String premier(Pattern p, String texte) {
        Matcher m = p.matcher(texte);
        return m.find() ? m.group() : null;
    }

    private static String lien(String url) {
        String u = url.strip();
        if (!u.matches("^https://[^\\s]+$") || u.length() > 500)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Les liens doivent commencer par https://");
        return u;
    }

    private static boolean nonVide(String s) { return s != null && !s.isBlank(); }

    private static String vide(String s) { return s == null ? "" : s; }
}
