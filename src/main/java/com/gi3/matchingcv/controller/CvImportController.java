package com.gi3.matchingcv.controller;

import com.gi3.matchingcv.security.Sessions;
import com.gi3.matchingcv.service.CvImportService;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Map;

/** Import d'un CV PDF : analyse (sans rien enregistrer) puis confirmation des éléments cochés. */
@RestController
@RequestMapping("/api/account/cv-import")
public class CvImportController {

    private final CvImportService service;

    public CvImportController(CvImportService service) {
        this.service = service;
    }

    @PostMapping(value = "/analyse", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public CvImportService.Analyse analyser(@RequestParam MultipartFile file) throws IOException {
        return service.analyser(Sessions.current().id(), file.getBytes());
    }

    @PostMapping("/confirmer")
    public Map<String, Object> confirmer(@RequestBody CvImportService.Confirmation confirmation) {
        return service.confirmer(Sessions.current().id(), confirmation);
    }
}
