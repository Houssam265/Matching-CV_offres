package com.gi3.matchingcv.service;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayOutputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CvImportServiceTest {

    private static boolean present(String nom, String texte) {
        return CvImportService.present(nom, texte, CvImportService.normaliser(texte));
    }

    @Test
    @DisplayName("Une compétence est reconnue comme mot entier, sans confondre Java et JavaScript")
    void competenceReconnueCommeMotEntier() {
        assertThat(present("Java", "Développement JavaScript et TypeScript")).isFalse();
        assertThat(present("Java", "Langages : Java, Python")).isTrue();
        assertThat(present("Spring Boot", "API REST avec Spring  Boot 3")).isTrue();
        assertThat(present("C++", "Algorithmique en C++ et C")).isTrue();
        assertThat(present("C#", "Projet Unity (C#)")).isTrue();
        assertThat(present("Node.js", "Back-end Node.js")).isTrue();
        assertThat(present("Gestion de projet", "gestion de projet agile")).isTrue();
        assertThat(present("R", "Statistiques avec R et Excel")).isTrue();
        assertThat(present("R", "Recherche et développement")).isFalse();
    }

    @Test
    @DisplayName("Langues et niveaux, téléphone : extraits du texte du CV")
    void languesEtTelephone() {
        String texte = "LANGUES\nArabe : langue maternelle\nFrançais — courant\nAnglais B2 (TOEIC 850)\nContact : +212 6 12 34 56 78";
        assertThat(CvImportService.langues(texte)).containsExactly("Arabe — maternelle", "Français — courant", "Anglais — B2");
        assertThat(CvImportService.telephone(texte)).isEqualTo("+212 6 12 34 56 78");
        assertThat(CvImportService.telephone("Formation 2022 - 2027")).isNull();
    }

    @Test
    @DisplayName("Le texte d'un vrai PDF est extrait ; un fichier qui n'est pas un PDF est refusé")
    void extractionPdf() throws Exception {
        byte[] pdf;
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                cs.newLineAtOffset(50, 700);
                cs.showText("Competences : Java, Spring Boot, Docker");
                cs.endText();
            }
            doc.save(out);
            pdf = out.toByteArray();
        }
        String texte = CvImportService.extraireTexte(pdf);
        assertThat(texte).contains("Spring Boot");
        assertThat(present("Docker", texte)).isTrue();

        assertThatThrownBy(() -> CvImportService.extraireTexte("bonjour".getBytes()))
                .isInstanceOf(ResponseStatusException.class);
    }
}
