// Base SQLite de la passerelle locale (local/gateway) : remplace le classeur Google Sheets de la passerelle
// (apps-script/gateway/, onglets Utilisateurs/Modules/DroitsRole/Exceptions/Journal + classeur « Identifiants »
// séparé) et le CacheService/PropertiesService d'Apps Script. Un seul fichier (data/gateway.db).
'use strict';
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, '..', 'data', 'gateway.db');

const SCHEMA = `
-- Onglet « Utilisateurs » du classeur Gateway_DB (copie nettoyée de BDDORGA en production ; ici saisie/import local).
CREATE TABLE IF NOT EXISTS utilisateurs (
  email TEXT PRIMARY KEY,
  uid TEXT UNIQUE,
  nom TEXT, civilite TEXT, matricule TEXT, role TEXT, service TEXT, fonction TEXT, dependance TEXT,
  telephone TEXT, email_contact TEXT, sona TEXT, date_integration TEXT, wifi_user TEXT, sap TEXT, nin TEXT,
  section TEXT, actif INTEGER NOT NULL DEFAULT 1
);
-- Classeur « Identifiants » (séparé en production, par prudence) : [email, sel, empreinte, sel_code, empreinte_code, expire_code, doit_changer]
-- doit_changer : 0 = mot de passe choisi · 2 = défaut (« 0000 ») sans expiration · > 2 = défaut, expire à cette date (ms epoch)
CREATE TABLE IF NOT EXISTS secrets (
  email TEXT PRIMARY KEY,
  sel TEXT, empreinte TEXT, sel_code TEXT, empreinte_code TEXT, expire_code INTEGER, doit_changer INTEGER DEFAULT 0
);
-- CacheService.getScriptCache() côté session ('S_' + token -> email) : ici une vraie table, pas un cache mémoire
-- (le serveur local peut redémarrer sans déconnecter tout le monde, contrairement à une Map en mémoire).
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, email TEXT NOT NULL, expire_at INTEGER NOT NULL, usurpateur TEXT
);
-- PropertiesService : jetons « rester connecté » (30 jours, à usage unique).
CREATE TABLE IF NOT EXISTS remember (
  cle TEXT PRIMARY KEY, email TEXT NOT NULL, expire_at INTEGER NOT NULL
);
-- Limitation des tentatives de connexion (5 / 15 min) et des demandes de code (3 / heure) : remplace les compteurs CacheService.
CREATE TABLE IF NOT EXISTS limites (
  cle TEXT PRIMARY KEY, compteur INTEGER NOT NULL DEFAULT 0, expire_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS journal (
  id INTEGER PRIMARY KEY AUTOINCREMENT, horodatage TEXT NOT NULL, action TEXT, email TEXT, detail TEXT
);
-- Droits : mêmes colonnes que l'onglet « DroitsRole » / « Exceptions » (Droits.resolve, Droits.gs, réutilisé tel quel).
CREATE TABLE IF NOT EXISTS droits_role (
  role TEXT NOT NULL, module TEXT NOT NULL, niveau INTEGER NOT NULL, PRIMARY KEY (role, module)
);
CREATE TABLE IF NOT EXISTS exceptions (
  email TEXT NOT NULL, module TEXT NOT NULL, niveau INTEGER NOT NULL, PRIMARY KEY (email, module)
);
-- Catalogue des applications (onglet « Applications ») : mêmes colonnes que Droits.menu() attend (Droits.gs, réutilisé
-- tel quel) — une ligne par page .html de la soixantaine d'applications du portail.
-- Mêmes colonnes que l'onglet réel (Setup.gs/SCHEMA_.Applications) : module, titre, description, emoji, url,
-- niveau_min, roles, rubrique (+ vision, ordre, actif, propres à la passerelle).
CREATE TABLE IF NOT EXISTS applications (
  titre TEXT, url TEXT NOT NULL, module TEXT NOT NULL, roles TEXT, niveau_min INTEGER DEFAULT 1,
  vision TEXT, description TEXT, emoji TEXT, rubrique TEXT, ordre INTEGER DEFAULT 0, actif INTEGER DEFAULT 1
);
-- Catalogue des modules (onglet « Modules ») : mêmes colonnes que Droits.menu() attend pour le « catalogue ».
CREATE TABLE IF NOT EXISTS modules (
  id TEXT PRIMARY KEY, titre TEXT, icone TEXT, ordre INTEGER DEFAULT 0, actif INTEGER DEFAULT 1
);

-- Réglages (onglet « Parametres » en ligne, Parametres.gs) : clé/valeur générique, utilisé par plusieurs modules
-- (ex. signalements.service, signalements.conducteurs...).
CREATE TABLE IF NOT EXISTS parametres (
  cle TEXT PRIMARY KEY, valeur TEXT
);

-- Signalements terrain (apps-script/gateway/Signalements.gs, onglet « Signalements »).
CREATE TABLE IF NOT EXISTS signalements (
  id TEXT PRIMARY KEY, cree_le TEXT, par_email TEXT, par_nom TEXT, categorie TEXT, sous_type TEXT, urgence TEXT,
  puits TEXT, lieu TEXT, lat REAL, lon REAL, precision INTEGER, description TEXT,
  statut TEXT DEFAULT 'ouvert', statut_par TEXT, statut_le TEXT, note TEXT, alerte TEXT, transmis_le TEXT
);

-- Dotation EPI (apps-script/gateway/Epi.gs, onglet « TaillesEPI »).
CREATE TABLE IF NOT EXISTS tailles_epi (
  email TEXT PRIMARY KEY, haut TEXT, pantalon TEXT, chaussures TEXT, veste_cuir TEXT, remarque TEXT,
  genre TEXT, modele TEXT, div_ref TEXT, service_ref TEXT, obs_ref TEXT, ref1_eu TEXT, maj_le TEXT, maj_par TEXT
);

-- Vivier des entreprises (apps-script/gateway/Vivier.gs, onglet « Vivier »).
CREATE TABLE IF NOT EXISTS vivier (
  id TEXT PRIMARY KEY, nom TEXT, activite TEXT, telephone TEXT, telephone2 TEXT, email TEXT, email2 TEXT,
  fax TEXT, adresse TEXT, commentaire TEXT, source TEXT, cree_par TEXT, cree_le TEXT, maj_par TEXT, maj_le TEXT
);

-- Usage des applications (apps-script/gateway/UsageApps.gs, onglet « UsageApps »).
CREATE TABLE IF NOT EXISTS usage_apps (
  uid TEXT NOT NULL, titre TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, maj_le TEXT, PRIMARY KEY (uid, titre)
);

-- Profil personnel (apps-script/gateway/Profil.gs, onglets « Profils » et « DemandesAcces »).
CREATE TABLE IF NOT EXISTS profils (
  email TEXT PRIMARY KEY, nom_affiche TEXT, civilite TEXT, telephone TEXT, date_integration TEXT,
  wifi_user TEXT, photo_mini TEXT, photo TEXT, maj_le TEXT
);
CREATE TABLE IF NOT EXISTS demandes_acces (
  numero TEXT PRIMARY KEY, email TEXT, titre TEXT, motif TEXT, statut TEXT, cree_le TEXT, traite_par TEXT, traite_le TEXT
);

-- Premier module métier branché sur la passerelle locale (apps-script/gateway/TitresConge.gs, onglet « TitresConge »).
CREATE TABLE IF NOT EXISTS titres_conge (
  id TEXT PRIMARY KEY, numero TEXT, cree_le TEXT, cree_par_email TEXT, cree_par TEXT,
  agent TEXT, agent_email TEXT, fonction TEXT, structure TEXT, depart TEXT, retour TEXT, jours INTEGER,
  destination TEXT, date_doc TEXT, statut TEXT, demande_le TEXT, decide_par TEXT, decide_le TEXT,
  commentaire TEXT, valeurs TEXT
);

-- Planning / rotations (Main.gs, onglet « Rotations ») et demandes de modification + planning de départ
-- (Modifications.gs, onglet « Modifications »).
CREATE TABLE IF NOT EXISTS rotations (
  email TEXT PRIMARY KEY, statut TEXT, depuis TEXT, jours_travail INTEGER, jours_repos INTEGER,
  reliquat TEXT, maj_par TEXT, maj_le TEXT
);
CREATE TABLE IF NOT EXISTS modifications (
  numero TEXT PRIMARY KEY, cree_le TEXT, email TEXT, emetteur TEXT, motif TEXT, debut TEXT, periodes TEXT,
  reprise TEXT, partenaire TEXT, actuel TEXT, modifie TEXT, statut TEXT, decide_par TEXT, decide_le TEXT,
  commentaire TEXT, reliquat REAL, reliquat_net REAL
);

-- Benchmark des prix (Benchmark.gs, onglet « Benchmarks »).
CREATE TABLE IF NOT EXISTS benchmarks (
  id TEXT PRIMARY KEY, titre TEXT, reference TEXT, nb_articles INTEGER, nb_sources INTEGER,
  maj_par TEXT, maj_le TEXT, json TEXT
);

-- Inventaire par exercice (Inventaire.gs, onglets InvExercices/InvArticles/InvPositions/InvHisto/InvPhotos).
-- Le fichier global amortissable (injection, chargement Excel) n'est pas repris en local : dépendance externe
-- (un vrai classeur Google Sheets chargé dans les Paramètres de production), comme BDDORGA ailleurs.
CREATE TABLE IF NOT EXISTS inv_exercices (
  annee TEXT PRIMARY KEY, statut TEXT NOT NULL DEFAULT 'ouvert', cree_par TEXT, cree_le TEXT,
  cloture_le TEXT, injecte_le TEXT, injecte_par TEXT, note TEXT
);
CREATE TABLE IF NOT EXISTS inv_articles (annee TEXT NOT NULL, cle TEXT NOT NULL, json TEXT, maj_le TEXT, PRIMARY KEY (annee, cle));
CREATE TABLE IF NOT EXISTS inv_positions (annee TEXT NOT NULL, cle TEXT NOT NULL, json TEXT, maj_le TEXT, PRIMARY KEY (annee, cle));
CREATE TABLE IF NOT EXISTS inv_histo (annee TEXT NOT NULL, cle TEXT NOT NULL, json TEXT, maj_le TEXT, PRIMARY KEY (annee, cle));
-- data : photo JPEG en base64, directement en SQLite (pas de Drive local) — même principe que Profil.gs/photo.
CREATE TABLE IF NOT EXISTS inv_photos (annee TEXT NOT NULL, cle TEXT NOT NULL, data TEXT, par TEXT, le TEXT, PRIMARY KEY (annee, cle));

-- Badges prestataires (Badges.gs, onglets BadgesPersonnes/BadgesEntreprises/BadgesHistorique — les corrections
-- manuelles, jamais la source). Les « Enquêtes administratives » (classeur externe, un onglet par prestataire)
-- et le Suivi CPM (entreprises/contrats) ne sont pas repris en local : en passerelle locale, la saisie manuelle
-- (BadgesPersonnes/BadgesEntreprises) EST la seule source — même limite que BDDORGA ailleurs.
CREATE TABLE IF NOT EXISTS badges_personnes (
  id TEXT PRIMARY KEY, nom TEXT, prenom TEXT, fonction TEXT, entreprise TEXT, contrat TEXT, structure TEXT,
  nom_ar TEXT, prenom_ar TEXT, photo TEXT, maj_le TEXT
);
CREATE TABLE IF NOT EXISTS badges_entreprises (nom TEXT PRIMARY KEY, contrats TEXT, alias TEXT, maj_le TEXT);
CREATE TABLE IF NOT EXISTS badges_historique (
  id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, ref TEXT, n INTEGER, annee INTEGER, cle TEXT,
  nom TEXT, prenom TEXT, fonction TEXT, entreprise TEXT, structure TEXT, contrat TEXT, imprime_par TEXT
);
`;

function ouvrir() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  return db;
}

module.exports = { ouvrir, DB_PATH };
