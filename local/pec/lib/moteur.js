// Moteur local : réutilise TELLES QUELLES les fonctions pures du vrai module (apps-script/prise-en-charge/Code.js) —
// dates (datesFin_), tolérance du numéro de contrat (cleContratCpm_), calcul « ODS + durée » (finContrat_), colonnes
// de la prise en charge (pecColonneEntreprise_), ligne CONTRAT de l'autorisation/du macaron (pecRemplacementContrat_).
// Un correctif dans Code.js (comme ceux du 23-24/12/2026) profite donc AUSSI à cette version locale, sans rien dupliquer.
// Seul ce qui dépend des services Google (Sheets/Drive/Docs) est réécrit ici, pour SQLite + des gabarits HTML locaux.
'use strict';
const path = require('path');
const CodeJs = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'prise-en-charge', 'Code.js'));
const LecturePEC = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'prise-en-charge', 'LecturePEC.gs'));
const {
  datesFin_, dateLue_, finContrat_, cleContratCpm_, pecColonneEntreprise_, pecRemplacementContrat_, pecChoixCases_, pecEstSh_,
  repartirParBase_, EMPUTATIONS, BASES, PEC_LOGO_B64_, SITES_AUTORISATION
} = CodeJs;
const { pecSansContrat_, pecDedoublonner_, PEC_ORGANISME } = LecturePEC;

// cleSitesPrestataire_ (Code.js) appelle pecSansContrat_ : en Apps Script, Code.js et LecturePEC.gs partagent le même
// espace global, donc ça marche telle quelle ; en Node (deux module.exports séparés), ce n'est pas le cas — reprise
// ici à l'identique (une ligne), avec le pecSansContrat_ déjà importé de LecturePEC.gs.
function cleSitesPrestataire_(prestataire) {
  const t = String(prestataire || '').trim(), p = t.split(' - ');
  return pecSansContrat_(t) ? p.slice(0, 2).join(' - ').trim() : (p[0] || '').trim();
}

/** Fin de contrat lue dans la table suivi_cpm (SQLite) — même ordre de priorité et même tolérance aux espaces/casse
 *  que le Suivi CPM réel (lireFinContratCpm_ de Code.js) : fin après prolongation 2 / 1, sinon échéance, sinon ODS + durée. */
function lireFinContratLocal_(db, numContrat) {
  const cle = cleContratCpm_(numContrat);
  if (!cle || /^visite sur site/i.test(cle)) return null;
  const lignes = db.prepare('SELECT * FROM suivi_cpm').all();
  for (const l of lignes) {
    if (cleContratCpm_(l.numero_contrat) === cle) {
      for (const v of [l.fin_apres_prolongation_2, l.fin_apres_prolongation_1, l.echeance]) {
        const d = dateLue_(v);
        if (d) return d;
      }
      return finContrat_(l.date_ods, l.duree_jours);
    }
  }
  return null;
}

/** Aperçu de la date de fin du macaron (et sa source), SANS RIEN GÉNÉRER — exactement pecApercuMacaron_ de Code.js,
 *  mais avec le Suivi CPM local (SQLite) à la place de la vraie feuille Google Sheets. */
function apercuMacaron(db, { prestataire, dateDepart, valable2Mois }) {
  const p = String(prestataire || '');
  const numContrat = (p.split(' - ')[0] || '').trim();
  const estVisite = pecSansContrat_(p);
  const depart = dateLue_(dateDepart || '');
  const df = datesFin_({
    aujourdhui: new Date(), depart, visite: estVisite && !!depart,
    deuxMois: !!valable2Mois, finContrat: estVisite ? null : lireFinContratLocal_(db, numContrat)
  });
  const fmt = d => { const p2 = n => String(n).padStart(2, '0'); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear(); };
  return { numContrat, date: fmt(df.macaron), source: df.source };
}

module.exports = {
  CodeJs, pecSansContrat_, pecDedoublonner_, lireFinContratLocal_, apercuMacaron, datesFin_, dateLue_, cleContratCpm_,
  pecColonneEntreprise_, pecRemplacementContrat_, pecChoixCases_, pecEstSh_, repartirParBase_, EMPUTATIONS, BASES, PEC_LOGO_B64_, PEC_ORGANISME,
  cleSitesPrestataire_, SITES_AUTORISATION
};
