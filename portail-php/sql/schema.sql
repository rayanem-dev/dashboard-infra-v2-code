-- ============================================================================
-- PORTAIL INFRASTRUCTURE RNS — Schéma MySQL (version PHP / MySQL, en parallèle du portail Google existant).
-- Regroupe TOUTES les données aujourd'hui éparpillées entre le classeur de la passerelle (Gateway_DB), le classeur
-- des identifiants (Identifiants), l'organigramme (BDDORGA) et les fichiers de chaque application séparée.
-- Chaque table indique en commentaire l'onglet / le fichier Google Sheets d'où elle vient, pour guider l'import
-- (voir scripts/import/) et pour qu'on puisse vérifier qu'aucune colonne n'a été oubliée.
--
-- État au 18/11/2026 : socle (comptes, droits, menu, journal, paramètres) + 3 applications complètes
-- (Carte des puits, Signaler route barrée, Vivier des entreprises) portées de bout en bout. Le reste du
-- catalogue (CPM, inventaire, rapports journaliers, badges, EPI, planning…) est esquissé ici par leurs tables
-- mais PAS ENCORE servi par le PHP : voir portail-php/MIGRATION.md pour la liste précise et l'ordre proposé.
--
-- Convention : toutes les tables en InnoDB / utf8mb4, les horodatages en DATETIME (UTC), les e-mails en
-- varchar(190) (index-safe sous utf8mb4), les identifiants techniques en varchar(64) sauf précision contraire.
-- ============================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- ---------------------------------------------------------------------------
-- IDENTITÉ ET ACCÈS
-- ---------------------------------------------------------------------------

-- Onglet « Utilisateurs » de Gateway_DB (lui-même une copie nettoyée de BDDORGA, l'organigramme).
-- Dans cette version PHP, BDDORGA n'existe plus séparément : cette table EST la source (plus de double source).
CREATE TABLE utilisateurs (
  uid               VARCHAR(40)  NOT NULL PRIMARY KEY,
  email             VARCHAR(190) NOT NULL UNIQUE,
  matricule         VARCHAR(40)  NOT NULL DEFAULT '',
  nom               VARCHAR(190) NOT NULL DEFAULT '',
  service           VARCHAR(190) NOT NULL DEFAULT '',
  fonction          VARCHAR(190) NOT NULL DEFAULT '',
  dependance        VARCHAR(190) NOT NULL DEFAULT '',   -- employeur (SONATRACH, ou le prestataire)
  role              VARCHAR(60)  NOT NULL DEFAULT 'agent',
  actif             TINYINT(1)   NOT NULL DEFAULT 1,
  telephone         VARCHAR(40)  NOT NULL DEFAULT '',
  civilite          VARCHAR(10)  NOT NULL DEFAULT '',
  sona              VARCHAR(60)  NOT NULL DEFAULT '',   -- identifiant SONATRACH
  date_integration  DATE         NULL,
  wifi_user         VARCHAR(190) NOT NULL DEFAULT '',
  nin               VARCHAR(30)  NOT NULL DEFAULT '',   -- donnée sensible : jamais affichée en entier (voir Auth::masquerNin)
  sap               VARCHAR(40)  NOT NULL DEFAULT '',
  email_contact     VARCHAR(190) NOT NULL DEFAULT '',   -- adresse de secours pour les codes, corrigible par l'agent
  portee            VARCHAR(190) NOT NULL DEFAULT '',
  section            VARCHAR(190) NOT NULL DEFAULT '',
  chantiers_sup     VARCHAR(190) NOT NULL DEFAULT '',
  cree_le           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  maj_le            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_utilisateurs_role (role),
  INDEX idx_utilisateurs_service (service)
) ENGINE=InnoDB;

-- Classeur « Identifiants » (séparé de Gateway_DB à dessein côté Google : on garde cette séparation logique ici
-- aussi — une table à part, qu'on peut mettre sur une base ou un utilisateur MySQL distinct si on veut la cloisonner).
-- 1 ligne par compte. mdp_* = mot de passe choisi ; code_* = code à usage unique (connexion ou confirmation d'adresse).
CREATE TABLE secrets (
  email         VARCHAR(190) NOT NULL PRIMARY KEY,
  mdp_sel       VARCHAR(64)  NOT NULL DEFAULT '',
  mdp_hash      VARCHAR(255) NOT NULL DEFAULT '',
  code_sel      VARCHAR(64)  NOT NULL DEFAULT '',
  code_hash     VARCHAR(255) NOT NULL DEFAULT '',
  code_expire   BIGINT       NOT NULL DEFAULT 0,        -- epoch ms, comme côté Apps Script
  doit_changer  BIGINT       NOT NULL DEFAULT 0,        -- 0 = mot de passe choisi · 2 = provisoire sans expiration · >2 = provisoire jusqu'à cet epoch ms
  maj_le        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_secrets_utilisateur FOREIGN KEY (email) REFERENCES utilisateurs(email) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Sessions actives (remplace CacheService : S_<jeton> → email, durée limitée). usurpe_par = mode support (admin connecté au nom d'un autre compte).
CREATE TABLE sessions (
  token         CHAR(64)     NOT NULL PRIMARY KEY,
  email         VARCHAR(190) NOT NULL,
  usurpe_par    VARCHAR(190) NULL,
  cree_le       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expire_le     DATETIME     NOT NULL,
  INDEX idx_sessions_expire (expire_le)
) ENGINE=InnoDB;

-- « Rester connecté » (remplace les propriétés de script RM_<empreinte>). On stocke l'EMPREINTE du jeton, jamais le jeton.
CREATE TABLE remember_tokens (
  token_hash    CHAR(64)     NOT NULL PRIMARY KEY,
  email         VARCHAR(190) NOT NULL,
  expire_le     DATETIME     NOT NULL,
  INDEX idx_remember_expire (expire_le)
) ENGINE=InnoDB;

-- Compteurs anti-abus (remplace les clés T_/C_/ECN_ du cache). Une ligne par (email, type), remise à zéro après la fenêtre.
CREATE TABLE compteurs_abus (
  email   VARCHAR(190) NOT NULL,
  type    VARCHAR(30)  NOT NULL,            -- 'tentatives' | 'demandes_code' | 'changement_adresse'
  valeur  INT          NOT NULL DEFAULT 0,
  expire_le DATETIME   NOT NULL,
  PRIMARY KEY (email, type)
) ENGINE=InnoDB;

-- Cache temporaire générique à durée de vie courte (remplace les clés CacheService restantes : EC_<email> pour le
-- code de confirmation d'une nouvelle adresse de contact, et toute autre valeur éphémère qu'un module ajoutera).
CREATE TABLE cache_temporaire (
  cle       VARCHAR(190) NOT NULL PRIMARY KEY,
  valeur    TEXT         NOT NULL,
  expire_le DATETIME     NOT NULL,
  INDEX idx_cache_expire (expire_le)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- RÔLES, MODULES, DROITS (onglets Roles, Modules, DroitsRole, Exceptions)
-- ---------------------------------------------------------------------------

-- Onglet « Roles » : définitions modifiables par l'administrateur (niveau maximum, modules interdits).
-- Vide = on retombe sur les valeurs d'origine codées dans Droits.php (DEFAUT), exactement comme côté Apps Script.
CREATE TABLE roles (
  id          VARCHAR(40)  NOT NULL PRIMARY KEY,
  libelle     VARCHAR(100) NOT NULL,
  niveau_max  TINYINT      NOT NULL DEFAULT 0,          -- 0 = pas de plafond
  interdits   VARCHAR(255) NOT NULL DEFAULT ''          -- modules interdits, séparés par des virgules
) ENGINE=InnoDB;

-- Onglet « Modules » : catégories de droits (ex. « puits », « signalement », « admin »...).
CREATE TABLE modules (
  id      VARCHAR(40)  NOT NULL PRIMARY KEY,
  titre   VARCHAR(100) NOT NULL,
  icone   VARCHAR(10)  NOT NULL DEFAULT '',
  ordre   INT          NOT NULL DEFAULT 0,
  actif   TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- Onglet « DroitsRole » : niveau donné à un rôle sur un module (0 aucun, 1 lecture, 2 saisie, 3 administration).
CREATE TABLE droits_role (
  id      INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  role    VARCHAR(40)  NOT NULL,
  module  VARCHAR(40)  NOT NULL,
  niveau  TINYINT      NOT NULL,
  UNIQUE KEY uk_droits_role (role, module)
) ENGINE=InnoDB;

-- Onglet « Exceptions » : niveau individuel qui s'ajoute (ou retire, niveau 0) à celui du rôle.
CREATE TABLE exceptions (
  id      INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email   VARCHAR(190) NOT NULL,
  module  VARCHAR(40)  NOT NULL,
  niveau  TINYINT      NOT NULL,
  UNIQUE KEY uk_exceptions (email, module)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- CATALOGUE DES APPLICATIONS (onglet « Applications ») ET USAGE
-- ---------------------------------------------------------------------------

CREATE TABLE applications (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  module        VARCHAR(40)  NOT NULL,
  titre         VARCHAR(190) NOT NULL,
  description   TEXT         NOT NULL,
  emoji         VARCHAR(10)  NOT NULL DEFAULT '',
  url           VARCHAR(255) NOT NULL,
  niveau_min    TINYINT      NOT NULL DEFAULT 1,
  roles         VARCHAR(255) NOT NULL DEFAULT '',      -- rôles autorisés (vide = tous ceux qui ont le niveau), séparés par virgule
  rubrique      VARCHAR(40)  NOT NULL DEFAULT '',       -- regroupement visuel (acces, marches, pilotage, personnel, logistique, admin, it)
  ordre         INT          NULL,
  actif         TINYINT(1)   NOT NULL DEFAULT 1,
  vision        VARCHAR(40)  NOT NULL DEFAULT '',       -- rôle-seuil minimal pour voir la carte (vide = tous)
  nom           VARCHAR(190) NOT NULL DEFAULT '',       -- titre affiché, s'il diffère de « titre »
  INDEX idx_applications_module (module)
) ENGINE=InnoDB;

-- « Mes applications » de l'accueil : compteur d'ouvertures par compte et par application (titre).
CREATE TABLE usage_applications (
  email   VARCHAR(190) NOT NULL,
  titre   VARCHAR(190) NOT NULL,
  compte  INT UNSIGNED NOT NULL DEFAULT 0,
  maj_le  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (email, titre)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- RÉGLAGES ET JOURNAL (onglets Parametres, Journal)
-- ---------------------------------------------------------------------------

CREATE TABLE parametres (
  cle     VARCHAR(100) NOT NULL PRIMARY KEY,
  valeur  TEXT         NOT NULL,
  maj_par VARCHAR(190) NOT NULL DEFAULT '',
  maj_le  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE journal (
  id      BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  date    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  action  VARCHAR(60)  NOT NULL,
  email   VARCHAR(190) NOT NULL DEFAULT '',
  detail  VARCHAR(500) NOT NULL DEFAULT '',
  INDEX idx_journal_date (date),
  INDEX idx_journal_action (action)
) ENGINE=InnoDB;

-- Portail en pause (remplace la propriété de script PORTAIL_PAUSE) : au plus une ligne.
CREATE TABLE portail_pause (
  id      TINYINT      NOT NULL PRIMARY KEY DEFAULT 1,
  actif   TINYINT(1)   NOT NULL DEFAULT 0,
  par     VARCHAR(190) NOT NULL DEFAULT '',
  le      DATETIME     NULL,
  CONSTRAINT chk_pause_id CHECK (id = 1)
) ENGINE=InnoDB;
INSERT INTO portail_pause (id, actif) VALUES (1, 0);

-- ---------------------------------------------------------------------------
-- CARTE DES PUITS (onglet « Puits » du classeur de la passerelle)
-- ---------------------------------------------------------------------------

CREATE TABLE puits (
  uwi         VARCHAR(40)  NOT NULL PRIMARY KEY,
  famille     VARCHAR(20)  NOT NULL DEFAULT '?',
  lat         DECIMAL(10,7) NOT NULL,
  lon         DECIMAL(10,7) NOT NULL,
  x           DECIMAL(14,3) NULL,          -- coordonnée UTM, facultative
  y           DECIMAL(14,3) NULL,
  td          INT          NOT NULL DEFAULT 0,   -- profondeur finale (m) ; 0 = inconnue
  type        VARCHAR(30)  NOT NULL DEFAULT '',  -- Puits, Base, Campement, Poste, Autre…
  commentaire VARCHAR(300) NOT NULL DEFAULT '',
  maj_par     VARCHAR(190) NOT NULL DEFAULT '',
  maj_le      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Cache commun du relief (remplace le dossier Drive « Carte des puits — fond de carte ») : une tuile par ligne.
CREATE TABLE puits_tuiles (
  cle       VARCHAR(40) NOT NULL PRIMARY KEY,   -- "z/x/y"
  z         TINYINT UNSIGNED NOT NULL,
  x         INT UNSIGNED NOT NULL,
  y         INT UNSIGNED NOT NULL,
  donnees   LONGBLOB    NOT NULL,
  cree_le   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- SIGNALER ROUTE BARRÉE (onglet « Signalements »)
-- ---------------------------------------------------------------------------

CREATE TABLE signalements (
  id             VARCHAR(10)  NOT NULL PRIMARY KEY,   -- "S-123"
  cree_le        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  par_email      VARCHAR(190) NOT NULL,
  par_nom        VARCHAR(190) NOT NULL DEFAULT '',
  categorie      VARCHAR(20)  NOT NULL,               -- dessablage | route | autre
  sous_type      VARCHAR(60)  NOT NULL DEFAULT '',
  urgence        VARCHAR(10)  NOT NULL DEFAULT 'normal',
  puits          VARCHAR(40)  NOT NULL DEFAULT '',
  lieu           VARCHAR(120) NOT NULL DEFAULT '',
  lat            DECIMAL(10,7) NULL,
  lon            DECIMAL(10,7) NULL,
  precision_m    INT          NOT NULL DEFAULT 0,
  description    VARCHAR(500) NOT NULL DEFAULT '',
  statut         VARCHAR(10)  NOT NULL DEFAULT 'ouvert',  -- ouvert | pris | realise | annule
  statut_par     VARCHAR(190) NOT NULL DEFAULT '',
  statut_le      DATETIME     NULL,
  note           VARCHAR(300) NOT NULL DEFAULT '',
  alerte         VARCHAR(300) NOT NULL DEFAULT '',
  transmis_le    DATETIME     NULL,
  INDEX idx_signalements_statut (statut),
  INDEX idx_signalements_par (par_email)
) ENGINE=InnoDB;

CREATE TABLE signalements_compteur (
  id      TINYINT      NOT NULL PRIMARY KEY DEFAULT 1,
  dernier INT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB;
INSERT INTO signalements_compteur (id, dernier) VALUES (1, 0);

-- ---------------------------------------------------------------------------
-- VIVIER DES ENTREPRISES (onglet « Vivier »)
-- ---------------------------------------------------------------------------

CREATE TABLE vivier (
  id          VARCHAR(40)  NOT NULL PRIMARY KEY,
  nom         VARCHAR(190) NOT NULL,
  activite    VARCHAR(190) NOT NULL DEFAULT '',
  telephone   VARCHAR(40)  NOT NULL DEFAULT '',
  telephone2  VARCHAR(40)  NOT NULL DEFAULT '',
  email       VARCHAR(190) NOT NULL DEFAULT '',
  email2      VARCHAR(190) NOT NULL DEFAULT '',
  fax         VARCHAR(40)  NOT NULL DEFAULT '',
  adresse     VARCHAR(255) NOT NULL DEFAULT '',
  commentaire VARCHAR(500) NOT NULL DEFAULT '',
  source      VARCHAR(20)  NOT NULL DEFAULT 'portail',
  cree_par    VARCHAR(190) NOT NULL DEFAULT '',
  cree_le     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  maj_par     VARCHAR(190) NOT NULL DEFAULT '',
  maj_le      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ============================================================================
-- Le reste du catalogue (voir portail-php/MIGRATION.md pour le détail et l'ordre proposé) : tables ESQUISSÉES
-- ci-dessous d'après les colonnes connues des fichiers actuels, mais AUCUN code PHP ne les sert encore.
-- ============================================================================

-- Suivi CPM (fichier « Suivi CPM V5/V6 », onglet « suivi ») : CPM_CHAMPS_ de CpmJournal.gs + colonnes arrêts/prolongations.
CREATE TABLE cpm_dossiers (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  cle              VARCHAR(190) NOT NULL UNIQUE,     -- N: ou T: + intitulé/numéro normalisé (comme CpmJournal.gs)
  n_dossier        VARCHAR(60)  NOT NULL DEFAULT '',
  categorie        VARCHAR(60)  NOT NULL DEFAULT '', -- type de dossier (colonne B)
  intitule         VARCHAR(255) NOT NULL DEFAULT '',
  etape            VARCHAR(190) NOT NULL DEFAULT '',
  date_limite      DATE NULL,
  echeance_g       DATE NULL,                        -- échéance de la passation
  pourcent         DECIMAL(5,2) NOT NULL DEFAULT 0,
  statut           VARCHAR(40)  NOT NULL DEFAULT '',
  commentaire      VARCHAR(500) NOT NULL DEFAULT '',
  attribution_finale DATE NULL,
  attribue_a       VARCHAR(190) NOT NULL DEFAULT '',
  n_contrat        VARCHAR(60)  NOT NULL DEFAULT '',
  montant          DECIMAL(16,2) NULL,
  date_signature   DATE NULL,
  date_ods         DATE NULL,
  duree_contrat    DECIMAL(6,2) NULL,                -- en mois, sauf si > 60 (alors en jours, cf. delai-cpm.js)
  echeance         DATE NULL,
  service          VARCHAR(190) NOT NULL DEFAULT '',
  nature           VARCHAR(190) NOT NULL DEFAULT '',
  unite_duree      VARCHAR(10)  NOT NULL DEFAULT '',
  arret1           DATE NULL, reprise1 DATE NULL, prolongation1 VARCHAR(20) NOT NULL DEFAULT '', fin_prolongation1 DATE NULL,
  arret2           DATE NULL, reprise2 DATE NULL, prolongation2 VARCHAR(20) NOT NULL DEFAULT '', fin_prolongation2 DATE NULL,
  maj_le           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB COMMENT='Esquissée seulement — logique de délai à porter depuis js/arrets-cpm.js (déjà pure, donc mécanique à traduire).';

-- Chantiers (onglet « Chantiers ») et rapports journaliers (saisie quotidienne par chantier).
CREATE TABLE chantiers (
  id         VARCHAR(60)  NOT NULL PRIMARY KEY,
  nom        VARCHAR(190) NOT NULL,
  service    VARCHAR(190) NOT NULL DEFAULT '',
  contrat    VARCHAR(60)  NOT NULL DEFAULT '',
  entreprise VARCHAR(190) NOT NULL DEFAULT '',
  actif      TINYINT(1)   NOT NULL DEFAULT 1,
  phase      VARCHAR(60)  NOT NULL DEFAULT ''
) ENGINE=InnoDB COMMENT='Esquissée seulement.';

CREATE TABLE rapports_journaliers (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  date         DATE         NOT NULL,
  chantier_id  VARCHAR(60)  NOT NULL,
  auteur_email VARCHAR(190) NOT NULL,
  auteur_nom   VARCHAR(190) NOT NULL DEFAULT '',
  effectif     INT          NOT NULL DEFAULT 0,
  avancement   DECIMAL(5,2) NULL,
  travaux      TEXT         NOT NULL DEFAULT '',
  difficultes  TEXT         NOT NULL DEFAULT '',
  commentaire  TEXT         NOT NULL DEFAULT '',
  cree_le      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_rapport_jour (date, chantier_id, auteur_email),
  INDEX idx_rapports_date (date)
) ENGINE=InnoDB COMMENT='Esquissée seulement — les lignes par zone (rapports_lignes) et les médias restent à modéliser.';

CREATE TABLE rapports_lignes (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  rapport_id   INT UNSIGNED NOT NULL,
  zone         VARCHAR(190) NOT NULL DEFAULT '',
  texte        VARCHAR(500) NOT NULL DEFAULT '',
  avancement   DECIMAL(5,2) NULL,
  routine      TINYINT(1)   NOT NULL DEFAULT 0,
  CONSTRAINT fk_ligne_rapport FOREIGN KEY (rapport_id) REFERENCES rapports_journaliers(id) ON DELETE CASCADE
) ENGINE=InnoDB COMMENT='Esquissée seulement.';

-- Documents générés par les applications séparées (remplace « lister les PDF du dossier Drive »).
CREATE TABLE documents_generes (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  application   VARCHAR(40)  NOT NULL,            -- bon-sortie | dotation | fiche-evaluation | prise-en-charge | requete-transport
  type          VARCHAR(40)  NOT NULL DEFAULT '',
  nom           VARCHAR(255) NOT NULL,
  chemin        VARCHAR(500) NOT NULL,            -- chemin de stockage (voir Config::storagePath)
  cree_par      VARCHAR(190) NOT NULL DEFAULT '',
  cree_le       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  envoye_a      VARCHAR(500) NOT NULL DEFAULT '',
  INDEX idx_documents_app (application)
) ENGINE=InnoDB COMMENT='Esquissée seulement — remplace le stockage Drive ; le moteur PDF (actuellement Google Docs) reste à remplacer (mPDF proposé, voir MIGRATION.md).';

-- Inventaire (articles amortissables + mouvements de pointage).
CREATE TABLE inventaire_articles (
  id          VARCHAR(40)  NOT NULL PRIMARY KEY,
  designation VARCHAR(255) NOT NULL DEFAULT '',
  position    VARCHAR(190) NOT NULL DEFAULT '',
  etat        VARCHAR(40)  NOT NULL DEFAULT '',
  valeur_da   DECIMAL(14,2) NULL
) ENGINE=InnoDB COMMENT='Esquissée seulement — colonnes complètes dans js/inventaire-moteur.js (versTableaux).';

CREATE TABLE inventaire_mouvements (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  exercice     VARCHAR(10)  NOT NULL,
  article_id   VARCHAR(40)  NOT NULL,
  statut       VARCHAR(20)  NOT NULL,   -- trouve | deplace | non_trouve …
  par_email    VARCHAR(190) NOT NULL DEFAULT '',
  le           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  photo_chemin VARCHAR(500) NOT NULL DEFAULT ''
) ENGINE=InnoDB COMMENT='Esquissée seulement.';
