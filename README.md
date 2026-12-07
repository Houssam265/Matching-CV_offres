
# Matching CV-Offres

Application web de mise en relation entre des utilisateurs et des offres de stage ou d'emploi. Le projet comprend une interface web statique, une API REST Java avec Spring Boot et une base MySQL.

## Technologies

- Java 17 et Spring Boot 3.5.16
- Spring Web pour les pages et l'API REST
- Spring Data JPA et Hibernate pour l'accès aux données
- MySQL pour la base de données
- HTML, CSS et JavaScript pour l'interface
- Maven pour la compilation et la gestion des dépendances

## Démarrer le projet

1. Installer Java 17 (ou plus récent) et MySQL / MariaDB. Maven est fourni (`mvnw`).
2. Copier `.env.example` en `.env` à la racine du projet, puis renseigner au minimum `DB_PASSWORD` et `ADMIN_PASSWORDS`.
3. Démarrer MySQL, puis lancer `./mvnw spring-boot:run` (Windows : `mvnw.cmd spring-boot:run`).
4. Ouvrir `http://localhost:8080/` dans un navigateur.

Pour exécuter les tests automatisés : `./mvnw test`. Les tests utilisent une base H2 en mémoire et ignorent le `.env`.

## Mise en service (fichier .env)

Le fichier `.env` (jamais commité) est lu au démarrage. Chaque fonctionnalité optionnelle s'active dès que ses valeurs sont renseignées ; sinon elle reste masquée, sans erreur. Une variable d'environnement du système reste prioritaire.

| Fonction | Variables | Remarques |
|---|---|---|
| Base de données | `DB_URL`, `DB_USER`, `DB_PASSWORD` | MySQL / MariaDB, base créée si absente. |
| Administrateur | `ADMIN_PASSWORDS` | Compte `admin@matchingcv.fr`, 10 caractères minimum. |
| Emails | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Port 587 (STARTTLS) ou 465 (SSL). Gmail : mot de passe d'application. Sert à la vérification d'email, au mot de passe oublié et aux emails de notification. |
| Adresse publique | `PUBLIC_URL` | Liens des emails ; doit être l'adresse https publique derrière Cloudflare. |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | URI de redirection à déclarer : `{PUBLIC_URL}/login/oauth2/code/google`. |
| GitHub | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Callback : `{PUBLIC_URL}/login/oauth2/code/github`. Scopes `read:user`, `user:email`. |
| Cloudflare Turnstile | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Case anti-robot sur connexion, inscription et mot de passe oublié. |
| Cloudflare Tunnel | `CLOUDFLARE_TUNNEL_TOKEN` | Utilisé par `deploy/cloudflare/tunnel.ps1`. |

**Connexion avec Google / GitHub.**
- **Depuis « Se connecter »** : la connexion ouvre le compte qui a la même adresse email, vérifiée par le fournisseur.
- **Depuis « Créer un compte »** : un compte candidat ou recruteur est créé, selon le choix fait sur la page. Il arrive sur « Mon compte » ou « Mon entreprise » avec un message de bienvenue qui l'invite à compléter son profil.
- **Administrateurs** : ils se connectent toujours avec leur mot de passe.
- **Sans fournisseur configuré** : les boutons Google et GitHub sont masqués.

**Cloudflare.**
1. Installer `cloudflared` : `winget install --id Cloudflare.cloudflared`.
2. Démarrer l'application, puis lancer `powershell -ExecutionPolicy Bypass -File deploy\cloudflare\tunnel.ps1`.
   - Sans jeton, le script ouvre un tunnel temporaire `https://….trycloudflare.com`, pratique pour une démonstration.
   - Avec `CLOUDFLARE_TUNNEL_TOKEN`, il publie le site sur votre domaine.
   - Pour un tunnel configuré en local, partir de `deploy/cloudflare/config.yml.example`.
3. Mettre l'adresse obtenue dans `PUBLIC_URL`, et chez Google et GitHub (URL de retour), puis redémarrer.

L'application lit les en-têtes du proxy (`server.forward-headers-strategy=native`) : adresse IP réelle pour la limitation des tentatives, https pour les cookies et les redirections OAuth.

**Production** (`--spring.profiles.active=prod`) :
- cookie de session sécurisé ;
- aucune trace technique dans les réponses ;
- schéma mis à jour au démarrage (`DDL_AUTO=update`, à passer à `validate` une fois le schéma figé).

Construire le livrable avec `./mvnw -DskipTests package`, puis lancer `java -jar target/matching-cv-offres-*.jar` depuis le dossier qui contient `.env`.

## Organisation des dossiers et fichiers

Les chemins ci-dessous sont relatifs à la racine du dépôt.

```text
Matching-CV_offres/
├── .git/                                      Métadonnées et historique Git du dépôt
├── .gitignore                                 Fichiers locaux et générés que Git doit ignorer
├── DiagrammeClasses_MatchingCV.puml           Diagramme UML des classes métier
├── pom.xml                                     Dépendances, version Java et configuration Maven
├── README.md                                   Présentation et guide de lecture du projet
├── docs/
│   └── diagrams/                              Dossier des diagrammes de documentation
│       └── DiagrammeClasses_MatchingCV.puml   Diagramme UML rangé dans la documentation
├── src/
│   ├── main/                                   Code et ressources de l'application
│   │   ├── java/com/gi3/matchingcv/             Code Java du serveur Spring Boot
│   │   │   ├── MatchingCvOffresApplication.java Point d'entrée : démarre Spring Boot
│   │   │   ├── config/                          Configuration et initialisation des données
│   │   │   ├── controller/                      Routes HTTP de l'API REST
│   │   │   ├── dto/                             Objets d'entrée et de réponse de l'API
│   │   │   ├── exception/                       Exceptions métier dédiées
│   │   │   ├── model/                           Entités métier enregistrées en base
│   │   │   │   └── enums/                       Valeurs fixes utilisées par le modèle
│   │   │   ├── repository/                      Accès aux entités avec Spring Data JPA
│   │   │   └── service/                          Règles métier et opérations applicatives
│   │   └── resources/
│   │       ├── application.properties           Port, base de données, Hibernate et journaux
│   │       └── static/                           Pages et ressources web servies par Spring
│   │           ├── css/                          Feuilles de style
│   │           ├── js/                           Scripts exécutés dans le navigateur
│   │           └── *.html                        Pages de l'application
│   └── test/java/com/gi3/matchingcv/             Tests automatisés Java
│       ├── controller/                          Tests des routes REST
│       └── service/                             Tests des services métier
└── target/                                      Résultats temporaires produits par Maven (ignorés par Git)
```

## Détail des fichiers Java

### Démarrage, configuration et API

- `MatchingCvOffresApplication.java` : lance l'application Spring Boot.
- `config/CompetenceDataMigrationRunner.java` : initialise ou met à jour le référentiel de compétences au démarrage.
- `controller/AuthController.java` : expose l'inscription, la connexion et la vérification de disponibilité d'une adresse e-mail (`/api/auth`).
- `controller/CompetenceController.java` : expose la consultation, la création, la suppression et la proposition de compétences (`/api/competences`).
- `controller/EtudiantController.java` : expose les opérations sur les étudiants, leurs compétences, projets et expériences (`/api/etudiants`).
- `controller/HealthController.java` : état du service pour la supervision (`/api/health`) : 200 si la base répond, 503 sinon.

### Objets échangés avec l'API (`dto/`)

- `AuthResponse.java` : informations publiques retournées après une opération d'authentification.
- `ConnexionRequest.java` : données attendues pour la connexion.
- `InscriptionRequest.java` : données attendues pour créer un compte étudiant ou recruteur, avec validation des champs.
- `CompetenceAttachRequest.java` : données pour rattacher une compétence existante ou en proposer une nouvelle.

### Règles métier (`service/`)

Les interfaces décrivent les opérations disponibles ; les classes `Impl` en fournissent l'implémentation.

- `AuthService.java` et `AuthServiceImpl.java` : contrat et traitement de l'inscription et de la connexion.
- `CompetenceService.java` et `CompetenceServiceImpl.java` : contrat et règles du référentiel de compétences, notamment recherche de doublons et normalisation.
- `EtudiantService.java` et `EtudiantServiceImpl.java` : contrat et opérations de création, consultation et mise à jour des étudiants.
- `ExperienceProfessionnelleService.java` et `ExperienceProfessionnelleServiceImpl.java` : contrat et opérations sur les expériences professionnelles.
- `ProjetService.java` et `ProjetServiceImpl.java` : contrat et opérations sur les projets d'étudiants.

### Entités métier (`model/`)

- `Administrateur.java` : compte administrateur, spécialisé à partir d'un utilisateur.
- `Candidature.java` : candidature d'un étudiant à une offre, avec son statut et son score.
- `Competence.java` : compétence du référentiel, sa catégorie, son statut et ses synonymes ; contient aussi la normalisation de son nom.
- `Etudiant.java` : profil étudiant et relations avec ses compétences, projets, expériences, candidatures et notifications.
- `ExperienceProfessionnelle.java` : expérience d'un étudiant et compétences associées.
- `Notification.java` : notification destinée à un étudiant, notamment en lien avec une offre et un score.
- `Offre.java` : offre de stage ou d'emploi publiée par un recruteur.
- `OffreCompetence.java` : lien entre une offre et une compétence, avec le type d'exigence.
- `ProfilCompetence.java` : compétence du profil d'un étudiant, avec sa provenance et sa durée d'expérience.
- `Projet.java` : projet réalisé par un étudiant et compétences associées.
- `Recruteur.java` : compte recruteur, entreprise et offres publiées.
- `Utilisateur.java` : données communes aux comptes et classe de base des rôles spécialisés.

### Valeurs contrôlées (`model/enums/`)

- `Provenance.java` : origine d'une compétence dans le profil (déclarée, projet ou expérience).
- `Role.java` : rôle d'un compte (étudiant, recruteur ou administrateur).
- `StatutCandidature.java` : état d'une candidature.
- `StatutCompetence.java` : état de validation d'une compétence.
- `StatutOffre.java` : état de publication d'une offre.
- `TypeContrat.java` : catégorie de contrat (stage, CDI, CDD ou alternance).
- `TypeExigence.java` : indique si une compétence est requise ou constitue un atout pour une offre.

### Accès aux données (`repository/`)

Chaque interface étend Spring Data JPA pour lire et enregistrer son type d'entité. Les méthodes de recherche particulières sont définies dans l'interface concernée.

- `AdministrateurRepository.java` : accès aux administrateurs.
- `CandidatureRepository.java` : accès aux candidatures.
- `CompetenceRepository.java` : accès au référentiel des compétences.
- `EtudiantRepository.java` : accès aux étudiants.
- `ExperienceProfessionnelleRepository.java` : accès aux expériences professionnelles.
- `NotificationRepository.java` : accès aux notifications.
- `OffreCompetenceRepository.java` : accès aux associations entre offres et compétences.
- `OffreRepository.java` : accès aux offres.
- `ProfilCompetenceRepository.java` : accès aux compétences des profils étudiants.
- `ProjetRepository.java` : accès aux projets.
- `RecruteurRepository.java` : accès aux recruteurs.
- `UtilisateurRepository.java` : accès aux comptes utilisateurs.

### Exceptions métier (`exception/`)

- `CompetenceDejaExistanteException.java` : signale qu'une compétence existe déjà.
- `EmailDejaUtiliseException.java` : signale qu'une adresse e-mail est déjà liée à un compte.

## Pages et ressources web (`src/main/resources/static/`)

### Pages HTML

- `index.html` : page d'accueil et présentation de la plateforme.
- `register.html` : formulaire de création de compte étudiant ou recruteur.
- `login.html` : formulaire de connexion.
- `competences.html` : consultation, recherche et gestion du référentiel des compétences.
- `dashboard-etudiant.html` : tableau de bord de l'étudiant.
- `dashboard-recruteur.html` : espace du recruteur.

### Styles (`css/`)

- `style.css` : styles généraux, navigation et composants communs.
- `public.css` : pages publiques (accueil, connexion, inscription, récupération, pages d'erreur).
- `theme.css` : thème commun des espaces connectés, barres de filtres et paramètres du compte.

### Scripts navigateur (`js/`)

- `api-client.js` : chargé en premier ; ajoute le jeton CSRF, le renouvelle après un changement de session et renvoie vers la connexion quand la session a réellement expiré.
- `auth.js` : formulaires de connexion et d'inscription, validation côté navigateur et indicateur de force du mot de passe.
- `auth-page.js` : redirection d'une session encore valide et initialisation des pages de connexion et d'inscription.
- `session.js` : contrôle la session et le rôle avant l'accès aux pages privées (`<script src="/js/session.js" data-protect="ETUDIANT">`) ; gère la déconnexion, le retour arrière et les changements de session dans un autre onglet.
- `shell-boot.js` : état de la barre latérale appliqué avant le premier affichage ; `admin-shell.js` : en-tête commun des pages d'administration.
- `pages/` : scripts propres à une page (administration, Coach CV, Mes compétences). Aucune page ne contient de script intégré.
- `competences.js` : chargement, recherche, création et affichage du référentiel de compétences.
- `dashboard-etudiant.js` : chargement et interactions du tableau de bord étudiant.

## Tests (`src/test/java/`)

`./mvnw test` exécute environ 260 tests sur une base H2 en mémoire (jamais la base MySQL) :

- `service/` : règles métier (matching, candidatures, compétences, messagerie, notifications, import et PDF du CV…).
- `controller/` : contrôleurs HTTP et réponses d'erreur sans détail interne (`ErreursApiTest`).
- `security/` : contrôles d'accès (`SecurityBoundaryTest`), parcours complets du compte (`AccountIntegrationTest`,
  `AccountLifecycleIntegrationTest` : sessions, mot de passe, export, suppression, limites d'emails),
  connexion Google / GitHub (`OAuth…Test`) et absence de script intégré dans les pages (`PagesSansCodeIntegreTest`).
- `config/` : migrations de démarrage et abonnements temps réel autorisés (`WebSocketConfigTest`).

## Module recruteur — phase 1

Le parcours existant `register.html` / `login.html` conserve le rôle `RECRUTEUR`
dans `matchingcv_user`. L'inscription recruteur utilise `POST /api/recruteurs`
et la connexion réutilise `POST /api/auth/connexion`. L'entreprise et le secteur
sont obligatoires. La branche étudiante du formulaire partagé est inchangée.

Pages : `dashboard-recruteur.html`, `mes-offres.html`, `publier-offre.html`
(ajouter `?id=…` pour modifier), `offre-recruteur.html?id=…`.

Le corps de création/modification d'une offre est :

```json
{
  "recruteurId": 1,
  "titre": "Développeur Java",
  "description": "Description du poste",
  "domaine": "Informatique",
  "localisation": "Rabat",
  "typeContrat": "STAGE",
  "competences": [{"competenceId": 10, "typeExigence": "REQUISE"}]
}
```

| Action | Endpoint |
| --- | --- |
| Publier / modifier | `POST /api/offres`, `PUT /api/offres/{id}` |
| Clôturer | `PATCH /api/offres/{id}/cloturer?recruteurId=…` |
| Supprimer sans candidatures | `DELETE /api/offres/{id}?recruteurId=…` |
| Toutes les offres du recruteur | `GET /api/recruteurs/{id}/offres` |
| Profil recruteur | `GET /api/recruteurs/{id}` |
| Suggestions (8 maximum) | `GET /api/recruteurs/{id}/competences/suggestions?q=…` |
| Proposer/réutiliser une compétence | `POST /api/recruteurs/{id}/competences/propositions` avec `{"nom":"…"}` |

Une suppression avec candidatures renvoie **409**, sans suppression des
candidatures ; le recruteur utilise alors l'action Clôturer. La clôture est
idempotente. Une compétence rejetée après publication reste visible et peut être
conservée lors d'une modification ou remplacée ; aucun nouveau rattachement
d'une compétence rejetée n'est accepté.

**Contrat étudiant inchangé :** `GET /api/offres` liste les offres actives avec les
filtres optionnels `domaine`, `localisation` (recherche partielle, sans distinction
de casse) et `typeContrat` (`STAGE`, `CDI`, `CDD`, `ALTERNANCE`).
`GET /api/offres/{id}` renvoie une offre active. Son propriétaire peut également
consulter une offre clôturée en ajoutant `?recruteurId=…`.
Chaque `OffreDto` contient exclusivement `id`, `titre`, `description`, `domaine`,
`localisation`, `typeContrat`, `statut`, `datePublication`, `entreprise` et
`competences[{competenceId,nom,statut,typeExigence}]`.

Le moteur de matching (`MatchingServiceImpl`) ignore toute compétence non `VALIDEE`,
ne pénalise jamais un atout absent et laisse le score indisponible sans compétence
requise validée. Pour chaque compétence de l'offre, le niveau N vaut
0,8 + 0,2 × min(1, mois / 60) si elle provient d'une expérience, 0,7 d'un projet,
0,4 de la liste personnelle et 0 sinon. Score = moyenne des N requises × 80 (× 100 sans atout)
+ somme des N atouts possédés / nombre d'atouts × 20. Deux compétences correspondent par
identifiant, nom normalisé ou synonyme.

**Sécurité :** l'identité vient de la session serveur. `ResourceAccess` vérifie le rôle et la
propriété (un `recruteurId` fourni doit être celui du recruteur connecté et propriétaire de
l'offre), et `/api/admin/**` est réservé au rôle ADMIN. L'administrateur enregistré dans le
journal d'audit est lu depuis la session, jamais depuis la requête.

Tests ciblés (sans base de données) :

```sh
mvn -Dtest=OffreServiceTest,RecruteurServiceTest,RecruteurOffreControllerTest test
```

Le test existant `MatchingCvOffresApplicationTests` nécessite le MySQL configuré
dans `application.properties`.

## Documentation et fichiers générés

- `DiagrammeClasses_MatchingCV.puml` et `docs/diagrams/DiagrammeClasses_MatchingCV.puml` : diagrammes PlantUML des classes et de leurs relations.
- `.gitignore` : empêche notamment l'ajout de `target/`, des fichiers d'IDE et de fichiers système dans Git.
- `src/main/java/com/gi3/matchingcv/config/.gitkeep`, `dto/.gitkeep`, `model/.gitkeep`, `repository/.gitkeep` et `service/.gitkeep` : marqueurs conservés par Git pour suivre ces dossiers même s'ils deviennent vides. Ils ne contiennent pas de code.
- `.git/` : données internes utilisées par Git pour l'historique et les branches ; ne pas modifier manuellement.
- `target/` : fichiers compilés, ressources copiées et résultats de tests générés par Maven. Ce dossier peut être recréé et n'est pas versionné.


## Portails et compte

L’accueil propose les espaces utilisateur et recruteur. Les API utilisent une session serveur, un contrôle du rôle et de la propriété des ressources, ainsi qu’un jeton CSRF. Le stockage local sert uniquement à l’affichage. Les mots de passe sont hachés avec BCrypt ; les anciens mots de passe sont migrés au démarrage. Sauvegarder la base avant la première mise à jour.

Les pages « Mon compte », « Mon CV », « Messages » et « Notifications » complètent les portails. Il n’y a plus de module d’entretiens : les rendez-vous se fixent dans la messagerie (les anciennes adresses `entretiens.html` et `mes-entretiens.html` redirigent vers `messages.html`, et la table `interview` est supprimée au démarrage). Le CV PDF est privé, limité à 5 Mo. La désactivation anonymise les coordonnées du compte et conserve l’historique, comme indiqué dans l’interface. Les identifiants techniques ETUDIANT et les anciennes URL restent compatibles.

## Messagerie, CV et photo de profil

- **Messagerie** (`messages.html`, `/api/messages/**`) : une conversation par candidature, entre l’étudiant et le recruteur propriétaire de l’offre uniquement. Le recruteur écrit en premier, puis le candidat peut répondre. Le premier message fait passer une candidature `ENVOYEE` à `VUE`. Une candidature refusée ou retirée passe la conversation en lecture seule. Le destinataire reçoit une seule notification `NOUVEAU_MESSAGE` tant qu’il ne l’a pas lue.
- **Coordonnées privées** : l’email du candidat n’est jamais transmis au recruteur, ni dans les listes, ni dans le détail, ni dans l’export CSV. Le contact passe par la messagerie.
- **CV** (`cv.html`) : CV A4 à une colonne, généré depuis le profil. Ordre des rubriques : profil, formation, expériences, projets, compétences validées, langues, centres d’intérêt. Les coordonnées sont affichées une par ligne : email de contact, téléphone, ville, LinkedIn, GitHub, portfolio.
- **Téléchargement du CV** : le PDF est généré par le serveur (openhtmltopdf, police Inter embarquée). Le texte est sélectionnable et les liens sont cliquables. Le fichier se nomme `CV-Prenom-Nom.pdf`.
  - `GET /api/account/cv-pdf?photo=true|false` : CV de l’étudiant connecté.
  - `GET /api/candidatures/{id}/cv-pdf` : CV d’un candidat, pour le recruteur de l’offre. L’email et le téléphone n’y figurent jamais.
- **Photo de profil** (tous les rôles) : JPEG, PNG ou WebP de 2 Mo maximum, avec contrôle des octets de signature. `/api/account/photo/{id}` renvoie toujours une image : la photo, sinon un avatar SVG à partir des initiales. Le cache est revalidé par ETag.

## Offres, candidatures et notifications

- **Offres pour vous** (`offres-recommandees.html`) : recherche par mot-clé, ville et contrat, filtres par domaine, tri par score ou date, offres enregistrées. Le panneau de détail affiche le score, les compétences acquises et manquantes, et permet de postuler avec un message facultatif (2 000 caractères maximum).
- **Compétences en attente** : une compétence ajoutée par un recruteur et pas encore validée par un administrateur n’apparaît pas aux candidats. Elle n’est montrée ni dans les offres, ni dans les recommandations, ni dans le détail du score. Le recruteur la voit dans son offre, avec son statut.
- **Mes candidatures** : onglets En cours, Acceptées, Non retenues, Retirées et Toutes, suivi en trois étapes, accès aux messages et retrait de la candidature avant la décision.
- **Candidats d’une offre** : après une décision (accepter ou refuser), la fiche et la confirmation se ferment et un message confirme l’envoi au candidat. Les notes privées sont repliables.
- **Notifications** (`notifications.html`, tous les rôles) : regroupement par jour, filtre par catégorie, chargement progressif et marquage comme lu.
- **Postuler en deux étapes** : le candidat choisit le CV transmis (CV généré depuis le profil, ou PDF importé), puis vérifie un récapitulatif avant l'envoi. Une copie figée du CV est conservée avec la candidature (`candidature_cvs`, `GET /api/candidatures/{id}/cv-envoye`), consultable par le candidat et par le recruteur.
- **Historique daté** (`candidature_evenements`, `GET /api/candidatures/{id}/historique`) : envoi, consultation, décision (avec le message du recruteur) et retrait. Les candidatures plus anciennes sont reconstituées à partir de leurs dates. Un retrait est définitif : il n'est pas possible de postuler une seconde fois à la même offre, et l'interface le dit avant et après le retrait.
- **Message du recruteur** : le message joint à une décision est enregistré à part (`messageRecruteur`) et n'écrase plus le message du candidat.
- **Temps réel** : chaque changement de candidature ou nouveau message est poussé sur `/user/queue/events`. « Mes candidatures », la liste des offres, la liste des candidats d'une offre et la messagerie se mettent à jour sans rechargement (repli toutes les 30 s si le WebSocket est coupé).
- **Explication du score** : synthèse en une phrase, compétences reconnues avec leur preuve, compétences requises manquantes et atouts à acquérir (`js/score-explication.js`).
- **Chargement progressif** : offres et candidatures par blocs de 20 (« Afficher plus »), candidats d'une offre par blocs de 20, notifications par pages.

## Compétences, certifications et import de CV

- **Déclarée, utilisée, certifiée** : « Mes compétences » distingue l'approbation du catalogue (le nom est validé par l'administration) de la preuve de maîtrise (déclarée seulement, utilisée en projet ou en entreprise, certifiée).
- **Poids dans le matching** : expérience (0,8 à 1) > certification valide (0,75) > projet (0,7) > compétence simplement déclarée (0,4). Une certification expirée ne compte plus.
- **Certifications** (« Mon compte », `/api/account/certifications`) : nom, organisme, dates d'obtention et d'expiration, identifiant, lien de vérification, justificatif (PDF, JPEG ou PNG, 5 Mo) et compétences associées. Elles figurent sur le CV et dans le PDF.
- **Import de CV** (« Mon CV », `/api/account/cv-import/analyse` puis `/confirmer`) : le texte du PDF est lu avec PDFBox. Le site propose ensuite le téléphone, les liens, les langues et les compétences du catalogue. Rien n'est enregistré avant que l'étudiant coche ce qu'il garde. Le PDF peut être conservé pour postuler avec.

## Préférences d'emails

- Dans les paramètres du compte, chaque utilisateur choisit les emails qu'il reçoit. Un recruteur peut recevoir les nouvelles candidatures, les retraits et les messages. Un candidat peut recevoir les décisions et les messages (`/api/account/email-preferences`).
- Les emails partent en asynchrone après l'enregistrement, uniquement si SMTP est configuré (`SMTP_HOST`, `MAIL_FROM`, …). Sans configuration, l'interface l'indique et les notifications restent dans l'application.

## Administration

- Le menu latéral est le même sur toutes les pages admin : Notifications, Mon compte (`admin-compte.html`) et Site public.
- Un administrateur peut créer d’autres administrateurs (mot de passe d’au moins 10 caractères, action journalisée).
- Un administrateur ne peut pas suspendre son propre compte, ni suspendre le dernier administrateur actif.
- **Signalements** (`admin-signalements.html`, `/api/admin/signalements`) : liste à traiter et traités, lecture de la conversation signalée, lien vers le compte concerné, marquage comme traité (journalisé). Un compteur apparaît dans le menu.

## Messagerie : actions sur une conversation

- Chaque participant peut **épingler**, **mettre en sourdine** (plus de notification), **archiver** (la conversation revient si un nouveau message arrive), **bloquer** (plus aucun message dans les deux sens) ou **signaler** la conversation. Les réglages sont personnels (`conversation_preferences`, `PATCH /api/messages/conversations/{id}/reglages`).
- Un signalement (spam, harcèlement, arnaque, contenu inapproprié, autre) prévient les administrateurs ; l'autre participant n'en est pas informé (`POST /api/messages/conversations/{id}/signalement`).

## Connexion et sécurité

- **Une seule page de connexion** (`login.html`) pour les candidats, les recruteurs et les administrateurs. L'espace s'ouvre selon le rôle du compte, et l'ancienne adresse `admin-login.html` redirige vers cette page.
- **Verrouillage temporaire** : après 5 échecs de connexion, le compte est bloqué pendant 15 minutes. Cette limite s'ajoute à celle par adresse IP. Le temps de réponse est le même que l'email existe ou non.
- **En-têtes HTTP** : CSP limitée au site lui-même (`frame-ancestors 'none'`), `X-Frame-Options: DENY`, `Referrer-Policy` et `Permissions-Policy`.
- **Ressources locales** : la police Inter (licence OFL, dossier `static/fonts/`) et SockJS/STOMP (`static/js/vendor/`) sont servies par le site. Aucune requête n'est envoyée à un CDN.
- **Erreurs** : toute erreur d'API renvoie `{"message": …}` avec le bon code HTTP. Une erreur technique est journalisée côté serveur et l'utilisateur reçoit un message générique, sans détail SQL ni nom de classe (`ErreursApi`).
- **Scripts** : la CSP n'autorise que les scripts servis par le site (et Cloudflare Turnstile) : ni script intégré, ni gestionnaire `onclick=`, ni lien `javascript:`. Le test `PagesSansCodeIntegreTest` le vérifie sur toutes les pages.
- **Liens et redirections** : le retour de Google / GitHub et les liens de notification n'acceptent que des chemins internes au site ; les erreurs de connexion externe passent par un code, jamais par un texte reçu dans l'adresse.
- **Emails** : un lien de récupération ou de vérification au plus par minute et par compte ; le jeton est à usage unique, valable 30 minutes, et seule son empreinte est stockée.
- **Temps réel** : un client ne peut s'abonner qu'à ses deux files personnelles (`/user/queue/notifications`, `/user/queue/events`) et ne peut rien publier.

## Compte et données personnelles

- **Comptes Google / GitHub** : un compte créé par un fournisseur n'a pas de mot de passe connu. « Mon compte » propose alors « Définir un mot de passe », sans demander d'ancien mot de passe ; la suppression du compte ne le demande pas non plus.
- **Appareils connectés** : « Déconnecter les autres appareils » ferme toutes les autres sessions ; l'appareil courant reste connecté (`POST /api/account/sessions/revoke`).
- **Mes données** : téléchargement d'une copie complète du compte au format JSON : profil, formation, compétences, projets, expériences, certifications, candidatures et leur historique, messages envoyés, notifications (`GET /api/account/export`).
- **Suppression du compte** : coordonnées anonymisées ; profil, CV déposé, photo, certifications et justificatifs, copies du CV envoyées aux recruteurs, offres enregistrées et réglages de conversation sont effacés. L'historique des candidatures reste visible des recruteurs, sans le nom du candidat. Un administrateur ne peut pas supprimer son compte depuis cet écran.

## Configuration et validation

- `mvn verify` : tests métier, contrôles d’accès et intégration H2, sans utiliser la base MySQL de développement. La CI exécute également la vérification syntaxique JavaScript.
- Comptes admin : `app.admin.emails` liste les comptes créés au démarrage. Leurs mots de passe se
  définissent par la variable d'environnement `ADMIN_PASSWORDS` (séparés par des virgules, même ordre).
  Sans elle, un compte existant garde son mot de passe et un nouveau compte reçoit un mot de passe
  aléatoire affiché une seule fois dans les journaux de démarrage.
- Emails : renseigner les variables SMTP du `.env` (voir « Mise en service »). Sans SMTP, la récupération et la vérification d’email signalent leur indisponibilité, et les préférences d’emails l’indiquent.
- Profil `prod` : définir DB_URL, DB_USER, DB_PASSWORD et PUBLIC_URL ; HTTPS est nécessaire pour le cookie sécurisé. Sauvegarder la base avant chaque mise à jour.
- Pages d’erreur : une adresse inconnue affiche `error/404.html` (l’API garde ses réponses JSON) ; `robots.txt` n’autorise que les pages publiques.
- Performances : réponses compressées (gzip), fichiers statiques mis en cache puis revalidés (réponse 304 s’ils n’ont pas changé), arrêt progressif du serveur (les requêtes en cours se terminent).
- Journal : `LOG_FILE=logs/matchingcv.log` dans `.env` écrit aussi le journal dans un fichier, avec rotation automatique.
- Anciennes adresses : `profil-etudiant.html` → `mon-compte.html`, `recruteur-candidats.html` → `candidats-offre.html` (paramètres conservés), redirections permanentes.
- Compléter l’identité de l’exploitant, son contact et les durées de conservation dans la page de confidentialité avant publication.

Les fonctions d’équipe multi-recruteurs et les champs structurés de rémunération restent des évolutions à réaliser.

## Filtres des listes

- **Offres d’emploi** : quoi, où, contrat, domaine, date, enregistrées, masquer mes candidatures, tri.
- **Mes candidatures** : statut (onglets), recherche, contrat, période, messages non lus, tri.
- **Mes compétences** : recherche, preuve, statut au catalogue, catégorie.
- **Messages** : recherche ; boîte de réception, non lues, archivées.
- **Notifications** : toutes ou non lues, catégorie, recherche.
- **Mes offres** (recruteur) : statut, recherche, contrat, candidatures, tri.
- **Candidats d’une offre** : statut, favoris, score minimum, recherche, tri.
- **Administration** :
  - utilisateurs, offres, référentiel et journal : filtres existants ;
  - modération : recherche et rôle ;
  - signalements : à traiter ou traités, motif, recherche.
