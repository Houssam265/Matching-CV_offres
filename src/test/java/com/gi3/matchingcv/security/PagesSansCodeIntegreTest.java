package com.gi3.matchingcv.security;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * La politique de sécurité des contenus interdit tout script intégré : chaque page doit charger ses scripts
 * depuis /js et ne contenir ni gestionnaire d'événement en attribut, ni lien « javascript: ».
 */
class PagesSansCodeIntegreTest {

    private static final Path STATIC = Path.of("src", "main", "resources", "static");
    private static final Pattern SCRIPT_INTEGRE = Pattern.compile("<script(?![^>]*\\bsrc=)[^>]*>", Pattern.CASE_INSENSITIVE);
    private static final Pattern GESTIONNAIRE = Pattern.compile("\\son[a-z]+\\s*=\\s*[\"']", Pattern.CASE_INSENSITIVE);
    private static final Pattern LIEN_JAVASCRIPT = Pattern.compile("href\\s*=\\s*[\"']\\s*javascript:", Pattern.CASE_INSENSITIVE);
    /** Gestionnaires écrits dans des gabarits HTML produits par JavaScript (ex. `onclick="…"`). */
    private static final Pattern GESTIONNAIRE_DANS_JS = Pattern.compile("\\son(click|input|change|submit|load|error|key\\w+|mouse\\w+|focus|blur)=[\"'\\\\]");

    @Test
    void aucunePageNeContientDeScriptIntegre() throws IOException {
        List<String> problemes = new ArrayList<>();
        try (Stream<Path> fichiers = Files.walk(STATIC)) {
            for (Path page : fichiers.filter(p -> p.toString().endsWith(".html")).toList()) {
                String html = Files.readString(page, StandardCharsets.UTF_8);
                if (SCRIPT_INTEGRE.matcher(html).find()) problemes.add(page + " : script intégré");
                if (GESTIONNAIRE.matcher(html).find()) problemes.add(page + " : gestionnaire d'événement en attribut");
                if (LIEN_JAVASCRIPT.matcher(html).find()) problemes.add(page + " : lien javascript:");
            }
        }
        assertThat(problemes).isEmpty();
    }

    @Test
    void aucunScriptNeGenereDeGestionnaireEnAttribut() throws IOException {
        List<String> problemes = new ArrayList<>();
        try (Stream<Path> fichiers = Files.walk(STATIC.resolve("js"))) {
            for (Path script : fichiers.filter(p -> p.toString().endsWith(".js") && !p.toString().contains("vendor")).toList()) {
                String js = Files.readString(script, StandardCharsets.UTF_8);
                if (GESTIONNAIRE_DANS_JS.matcher(js).find()) problemes.add(script.toString());
            }
        }
        assertThat(problemes).isEmpty();
    }
}
