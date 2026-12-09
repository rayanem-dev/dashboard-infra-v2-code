-- O-Hub — schéma MySQL (MySQL 8 / MariaDB 10.6+), jeu de caractères utf8mb4.
-- Reprend fidèlement les onglets de la passerelle Apps Script (Gateway_DB) et l'onglet « Identifiants » (Gateway_Secrets).
-- Principe de l'import : les colonnes gardent le nom et le contenu des Sheets. Les dates stockées en TEXTE dans les Sheets
-- (date_integration, depuis, cree_le…) restent en VARCHAR : on ne les convertit pas à l'import, pour ne rien décaler.
-- Les identifiants d'e-mail sont comparés en minuscules (l'application met toujours l'adresse en minuscules).
-- Rien ici ne touche aux Sheets : ce fichier ne crée que des tables MySQL.

SET NAMES utf8mb4;

-- ───────────── Identité et droits ─────────────

CREATE TABLE IF NOT EXISTS utilisateurs (
  email            VARCHAR(190) NOT NULL,
  uid              VARCHAR(64)  COLLATE utf8mb4_bin NOT NULL,
  matricule        VARCHAR(40)  NOT NULL DEFAULT '',
  nom              VARCHAR(190) NOT NULL DEFAULT '',
  service          VARCHAR(120) NOT NULL DEFAULT '',
  fonction         VARCHAR(190) NOT NULL DEFAULT '',
  dependance       VARCHAR(120) NOT NULL DEFAULT '',
  role             VARCHAR(60)  NOT NULL DEFAULT '',
  actif            VARCHAR(10)  NOT NULL DEFAULT '',
  telephone        VARCHAR(60)  NOT NULL DEFAULT '',
  civilite         VARCHAR(20)  NOT NULL DEFAULT '',
  sona             VARCHAR(60)  NOT NULL DEFAULT '',
  date_integration VARCHAR(40)  NOT NULL DEFAULT '',
  wifi_user        VARCHAR(120) NOT NULL DEFAULT '',
  nin              VARCHAR(60)  NOT NULL DEFAULT '',
  sap              VARCHAR(60)  NOT NULL DEFAULT '',
  email_contact    VARCHAR(190) NOT NULL DEFAULT '',
  portee           VARCHAR(120) NOT NULL DEFAULT '',
  section          VARCHAR(120) NOT NULL DEFAULT '',
  chantiers_sup    TEXT NULL,
  PRIMARY KEY (email),
  UNIQUE KEY uq_utilisateurs_uid (uid),
  KEY idx_utilisateurs_service (service),
  KEY idx_utilisateurs_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS modules (
  id     VARCHAR(40)  NOT NULL,
  titre  VARCHAR(190) NOT NULL DEFAULT '',
  icone  VARCHAR(20)  NOT NULL DEFAULT '',
  ordre  INT          NOT NULL DEFAULT 0,
  actif  VARCHAR(10)  NOT NULL DEFAULT '',
  pos    INT          NOT NULL DEFAULT 0,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS roles (
  id         VARCHAR(60)  NOT NULL,
  libelle    VARCHAR(190) NOT NULL DEFAULT '',
  niveau_max INT          NOT NULL DEFAULT 0,
  interdits  VARCHAR(255) NOT NULL DEFAULT '',
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS droits_role (
  role    VARCHAR(60) NOT NULL,
  module  VARCHAR(40) NOT NULL,
  niveau  INT         NOT NULL DEFAULT 0,
  PRIMARY KEY (role, module)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS exceptions (
  email   VARCHAR(190) NOT NULL,
  module  VARCHAR(40)  NOT NULL,
  niveau  INT          NOT NULL DEFAULT 0,   -- 0 = retrait explicite
  PRIMARY KEY (email, module)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS applications (
  id           INT NOT NULL AUTO_INCREMENT,
  module       VARCHAR(40)  NOT NULL DEFAULT '',
  titre        VARCHAR(255) NOT NULL DEFAULT '',
  description  TEXT NULL,
  emoji        VARCHAR(20)  NOT NULL DEFAULT '',
  url          TEXT NULL,
  niveau_min   INT          NOT NULL DEFAULT 1,
  roles        VARCHAR(255) NOT NULL DEFAULT '',
  rubrique     VARCHAR(120) NOT NULL DEFAULT '',
  ordre        VARCHAR(20)  NOT NULL DEFAULT '',
  actif        VARCHAR(10)  NOT NULL DEFAULT '',
  vision       VARCHAR(40)  NOT NULL DEFAULT '',
  nom          VARCHAR(255) NOT NULL DEFAULT '',
  PRIMARY KEY (id),
  KEY idx_applications_module (module)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rubriques (
  id     VARCHAR(60)  NOT NULL,
  titre  VARCHAR(190) NOT NULL DEFAULT '',
  icone  VARCHAR(20)  NOT NULL DEFAULT '',
  ordre  INT          NOT NULL DEFAULT 0,
  pos    INT          NOT NULL DEFAULT 0,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Réglages du portail (onglet « Parametres ») : cle = identifiant du réglage, valeur = texte. Les valeurs d'origine sont dans le code.
CREATE TABLE IF NOT EXISTS parametres (
  cle      VARCHAR(190) NOT NULL,
  valeur   MEDIUMTEXT NULL,
  maj_par  VARCHAR(190) NOT NULL DEFAULT '',
  maj_le   VARCHAR(40)  NOT NULL DEFAULT '',
  PRIMARY KEY (cle)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS demandes_acces (
  numero     VARCHAR(40)  NOT NULL,
  email      VARCHAR(190) NOT NULL DEFAULT '',
  titre      VARCHAR(255) NOT NULL DEFAULT '',
  motif      TEXT NULL,
  statut     VARCHAR(40)  NOT NULL DEFAULT '',
  cree_le    VARCHAR(40)  NOT NULL DEFAULT '',
  traite_par VARCHAR(190) NOT NULL DEFAULT '',
  traite_le  VARCHAR(40)  NOT NULL DEFAULT '',
  PRIMARY KEY (numero),
  KEY idx_demandes_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ───────────── Mots de passe (équivalent de Gateway_Secrets › Identifiants) ─────────────
-- Les empreintes sont recopiées telles quelles (sel + SHA-256 itéré, même algorithme et même poivre que la passerelle)
-- pour que les mots de passe existants continuent de fonctionner. Aucun mot de passe n'est jamais stocké en clair.

CREATE TABLE IF NOT EXISTS identifiants (
  email          VARCHAR(190) NOT NULL,
  sel            VARCHAR(255) NOT NULL DEFAULT '',
  empreinte      VARCHAR(255) NOT NULL DEFAULT '',
  sel_code       VARCHAR(255) NOT NULL DEFAULT '',
  empreinte_code VARCHAR(255) NOT NULL DEFAULT '',
  code_expire    VARCHAR(40)  NOT NULL DEFAULT '',
  doit_changer   VARCHAR(10)  NOT NULL DEFAULT '',
  PRIMARY KEY (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sessions (la passerelle les gardait dans le cache Apps Script, 6 h) et jetons « Rester connecté » (30 jours).
-- Seule l'empreinte du jeton est stockée.
CREATE TABLE IF NOT EXISTS sessions (
  jeton_hash  CHAR(64)     NOT NULL,
  email       VARCHAR(190) NOT NULL,
  type        ENUM('session','memorise') NOT NULL DEFAULT 'session',
  cree_le     DATETIME     NOT NULL,
  expire_le   DATETIME     NOT NULL,
  PRIMARY KEY (jeton_hash),
  KEY idx_sessions_email (email),
  KEY idx_sessions_expire (expire_le)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tentatives de connexion (limite : 5 par adresse sur 15 minutes) et envois de codes (3 par heure).
CREATE TABLE IF NOT EXISTS tentatives (
  id       BIGINT NOT NULL AUTO_INCREMENT,
  cle      VARCHAR(190) NOT NULL,
  genre    ENUM('connexion','code') NOT NULL,
  cree_le  DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_tentatives (cle, genre, cree_le)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ───────────── Données de la passerelle ─────────────

CREATE TABLE IF NOT EXISTS rotations (
  email         VARCHAR(190) NOT NULL,
  statut        VARCHAR(40)  NOT NULL DEFAULT '',
  depuis        VARCHAR(40)  NOT NULL DEFAULT '',
  jours_travail VARCHAR(20)  NOT NULL DEFAULT '',
  jours_repos   VARCHAR(20)  NOT NULL DEFAULT '',
  maj_par       VARCHAR(190) NOT NULL DEFAULT '',
  maj_le        VARCHAR(40)  NOT NULL DEFAULT '',
  reliquat      VARCHAR(40)  NOT NULL DEFAULT '',
  PRIMARY KEY (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chantiers (
  id          VARCHAR(60)  NOT NULL,
  nom         VARCHAR(255) NOT NULL DEFAULT '',
  service     VARCHAR(120) NOT NULL DEFAULT '',
  actif       VARCHAR(10)  NOT NULL DEFAULT '',
  contrat     VARCHAR(190) NOT NULL DEFAULT '',
  entreprise  VARCHAR(190) NOT NULL DEFAULT '',
  source      VARCHAR(120) NOT NULL DEFAULT '',
  fiche       TEXT NULL,
  suivi       TEXT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rapports (
  id           VARCHAR(80)  NOT NULL,
  date         VARCHAR(20)  NOT NULL DEFAULT '',
  chantier     VARCHAR(60)  NOT NULL DEFAULT '',
  auteur_email VARCHAR(190) NOT NULL DEFAULT '',
  auteur_nom   VARCHAR(190) NOT NULL DEFAULT '',
  service      VARCHAR(120) NOT NULL DEFAULT '',
  effectif     VARCHAR(20)  NOT NULL DEFAULT '',
  travaux      MEDIUMTEXT NULL,
  difficultes  MEDIUMTEXT NULL,
  commentaire  MEDIUMTEXT NULL,
  avancement   VARCHAR(20)  NOT NULL DEFAULT '',
  cree_le      VARCHAR(40)  NOT NULL DEFAULT '',
  modifie_le   VARCHAR(40)  NOT NULL DEFAULT '',
  visa_par     VARCHAR(190) NOT NULL DEFAULT '',
  visa_note    TEXT NULL,
  visa_le      VARCHAR(40)  NOT NULL DEFAULT '',
  lignes       MEDIUMTEXT NULL,
  corrige_par  VARCHAR(190) NOT NULL DEFAULT '',
  corrige_le   VARCHAR(40)  NOT NULL DEFAULT '',
  PRIMARY KEY (id),
  KEY idx_rapports_jour (date, chantier),
  KEY idx_rapports_auteur (auteur_email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS modifications (
  numero        VARCHAR(40)  NOT NULL,
  cree_le       VARCHAR(40)  NOT NULL DEFAULT '',
  email         VARCHAR(190) NOT NULL DEFAULT '',
  emetteur      VARCHAR(190) NOT NULL DEFAULT '',
  motif         TEXT NULL,
  debut         VARCHAR(40)  NOT NULL DEFAULT '',
  periodes      TEXT NULL,
  reprise       VARCHAR(40)  NOT NULL DEFAULT '',
  partenaire    VARCHAR(190) NOT NULL DEFAULT '',
  actuel        TEXT NULL,
  modifie       TEXT NULL,
  statut        VARCHAR(40)  NOT NULL DEFAULT '',
  decide_par    VARCHAR(190) NOT NULL DEFAULT '',
  decide_le     VARCHAR(40)  NOT NULL DEFAULT '',
  commentaire   TEXT NULL,
  reliquat      VARCHAR(40)  NOT NULL DEFAULT '',
  reliquat_net  VARCHAR(40)  NOT NULL DEFAULT '',
  PRIMARY KEY (numero),
  KEY idx_modifications_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS affectations (
  id          VARCHAR(80)  NOT NULL,
  date        VARCHAR(40)  NOT NULL DEFAULT '',
  email       VARCHAR(190) NOT NULL DEFAULT '',
  ancien      VARCHAR(255) NOT NULL DEFAULT '',
  nouveau     VARCHAR(255) NOT NULL DEFAULT '',
  par         VARCHAR(190) NOT NULL DEFAULT '',
  motif       TEXT NULL,
  date_effet  VARCHAR(40)  NOT NULL DEFAULT '',
  PRIMARY KEY (id),
  KEY idx_affectations_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vis_a_vis (
  uid              VARCHAR(64)  COLLATE utf8mb4_bin NOT NULL,
  vis_travail      VARCHAR(64)  COLLATE utf8mb4_bin NOT NULL DEFAULT '',
  vis_chambre      VARCHAR(64)  COLLATE utf8mb4_bin NOT NULL DEFAULT '',
  maj_par          VARCHAR(190) NOT NULL DEFAULT '',
  maj_le           VARCHAR(40)  NOT NULL DEFAULT '',
  prop_vis_travail VARCHAR(64)  COLLATE utf8mb4_bin NOT NULL DEFAULT '',
  prop_vis_chambre VARCHAR(64)  COLLATE utf8mb4_bin NOT NULL DEFAULT '',
  PRIMARY KEY (uid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tailles_epi (
  email        VARCHAR(190) NOT NULL,
  haut         VARCHAR(20) NOT NULL DEFAULT '',
  pantalon     VARCHAR(20) NOT NULL DEFAULT '',
  jambe        VARCHAR(20) NOT NULL DEFAULT '',
  chaussures   VARCHAR(20) NOT NULL DEFAULT '',
  gants        VARCHAR(20) NOT NULL DEFAULT '',
  bonnet       VARCHAR(20) NOT NULL DEFAULT '',
  tete         VARCHAR(20) NOT NULL DEFAULT '',
  veste_cuir   VARCHAR(20) NOT NULL DEFAULT '',
  remarque     TEXT NULL,
  maj_le       VARCHAR(40)  NOT NULL DEFAULT '',
  maj_par      VARCHAR(190) NOT NULL DEFAULT '',
  genre        VARCHAR(20)  NOT NULL DEFAULT '',
  modele       VARCHAR(60)  NOT NULL DEFAULT '',
  div_ref      VARCHAR(60)  NOT NULL DEFAULT '',
  service_ref  VARCHAR(60)  NOT NULL DEFAULT '',
  obs_ref      TEXT NULL,
  ref1_eu      VARCHAR(20) NOT NULL DEFAULT '',
  ref1_lettre  VARCHAR(20) NOT NULL DEFAULT '',
  ref1_parka   VARCHAR(20) NOT NULL DEFAULT '',
  ref2_eu      VARCHAR(20) NOT NULL DEFAULT '',
  ref2_lettre  VARCHAR(20) NOT NULL DEFAULT '',
  ref2_parka   VARCHAR(20) NOT NULL DEFAULT '',
  choix        VARCHAR(60) NOT NULL DEFAULT '',
  PRIMARY KEY (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS profils (
  email            VARCHAR(190) NOT NULL,
  nom_affiche      VARCHAR(190) NOT NULL DEFAULT '',
  civilite         VARCHAR(20)  NOT NULL DEFAULT '',
  telephone        VARCHAR(60)  NOT NULL DEFAULT '',
  date_integration VARCHAR(40)  NOT NULL DEFAULT '',
  wifi_user        VARCHAR(120) NOT NULL DEFAULT '',
  photo_mini       MEDIUMTEXT NULL,     -- image encodée (data URL) : peut être volumineuse
  photo            MEDIUMTEXT NULL,
  maj_le           VARCHAR(40)  NOT NULL DEFAULT '',
  chambre          VARCHAR(60)  NOT NULL DEFAULT '',
  coord_orga       TEXT NULL,
  PRIMARY KEY (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS journal (
  id      BIGINT NOT NULL AUTO_INCREMENT,
  date    DATETIME NOT NULL,
  action  VARCHAR(80)  NOT NULL DEFAULT '',
  email   VARCHAR(190) NOT NULL DEFAULT '',
  detail  TEXT NULL,
  PRIMARY KEY (id),
  KEY idx_journal_date (date),
  KEY idx_journal_email (email),
  KEY idx_journal_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Changement d'adresse de contact : code à usage unique en attente (30 min), seule son empreinte est gardée.
CREATE TABLE IF NOT EXISTS codes_contact (
  email      VARCHAR(190) NOT NULL,
  adresse    VARCHAR(190) NOT NULL,
  sel        VARCHAR(64)  NOT NULL,
  empreinte  VARCHAR(120) NOT NULL,
  expire_le  DATETIME     NOT NULL,
  PRIMARY KEY (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
