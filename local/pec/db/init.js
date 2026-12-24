// Base SQLite du prototype local « Prise en charge ». Un seul fichier (data/pec.db), aucun service externe.
'use strict';
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, '..', 'data', 'pec.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS suivi_cpm (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  numero_contrat TEXT NOT NULL,
  entreprise TEXT,
  intitule TEXT,
  date_ods TEXT,                    -- jj/mm/aaaa
  duree_jours TEXT,
  echeance TEXT,                    -- jj/mm/aaaa (colonne « Échéance » du vrai Suivi CPM)
  fin_apres_prolongation_1 TEXT,
  fin_apres_prolongation_2 TEXT
);

CREATE TABLE IF NOT EXISTS sites_memo (
  cle TEXT PRIMARY KEY,              -- cleSitesPrestataire_(prestataire) : numéro de contrat, ou « Visite sur site - Organisme »
  coches_json TEXT NOT NULL          -- JSON : liste des sites cochés (SITES_AUTORISATION), comme SITES_PAR_CONTRAT (PropertiesService) en ligne
);

CREATE TABLE IF NOT EXISTS organismes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT NOT NULL,
  detail TEXT,
  emputation TEXT,
  base TEXT
);

CREATE TABLE IF NOT EXISTS pec_demandes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cree_le TEXT NOT NULL DEFAULT (datetime('now')),
  prestataire TEXT NOT NULL,
  numero_contrat TEXT,
  entreprise TEXT,
  intitule_contrat TEXT,
  emputation TEXT,
  base TEXT,
  date_arrivee TEXT,                -- aaaa-mm-jj
  date_depart TEXT,                 -- aaaa-mm-jj
  valable_2_mois INTEGER NOT NULL DEFAULT 0,
  travail_nuit INTEGER NOT NULL DEFAULT 0,
  hebergement INTEGER NOT NULL DEFAULT 0,
  restauration INTEGER NOT NULL DEFAULT 0,
  numero_chambre TEXT,
  remplacement INTEGER NOT NULL DEFAULT 0,
  renouvellement INTEGER NOT NULL DEFAULT 0,
  fonction_observation INTEGER NOT NULL DEFAULT 0,
  personnes_json TEXT NOT NULL,
  vehicules_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fichiers_generes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  demande_id INTEGER REFERENCES pec_demandes(id),
  type TEXT NOT NULL,               -- 'autorisation' | 'macaron'
  nom_fichier TEXT NOT NULL,
  chemin TEXT NOT NULL,
  source_macaron TEXT,              -- datesFin_().source — seulement pour les macarons
  cree_le TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

function ouvrir() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');   // écritures concurrentes (4 à 10 personnes) sans bloquer les lectures
  db.exec(SCHEMA);
  return db;
}

module.exports = { ouvrir, DB_PATH };
