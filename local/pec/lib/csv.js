// Lecteur CSV minimal (pas de dépendance npm risquée de type "lit un .xlsx/zip") : le Suivi CPM s'exporte depuis
// Google Sheets en CSV (Fichier > Télécharger > Valeurs séparées par une virgule), ce qui suffit à cette colonne
// fixe (mêmes positions que SUIVI_CPM_TAB lu par Code.js : C/D/I/M/N/Q/R/S/AQ/AR). Détecte virgule ou point-virgule.
'use strict';

function detecterSeparateur(texte) {
  const premiere = texte.split(/\r?\n/, 1)[0] || '';
  return (premiere.match(/;/g) || []).length > (premiere.match(/,/g) || []).length ? ';' : ',';
}

/** CSV (texte) -> tableau de lignes (tableau de cellules texte), en gérant les champs entre guillemets ("a, b"). */
function analyserCsv(texte) {
  const sep = detecterSeparateur(texte);
  const lignes = [];
  let ligne = [], champ = '', dansGuillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (dansGuillemets) {
      if (c === '"') { if (texte[i + 1] === '"') { champ += '"'; i++; } else dansGuillemets = false; }
      else champ += c;
    } else if (c === '"') dansGuillemets = true;
    else if (c === sep) { ligne.push(champ); champ = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texte[i + 1] === '\n') i++;
      ligne.push(champ); champ = ''; lignes.push(ligne); ligne = [];
    } else champ += c;
  }
  if (champ !== '' || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  // Seules les lignes vides en toute fin de fichier sont retirées (une ligne vide au milieu du tableau, p. ex. un
  // contrat sans numéro, ne doit PAS décaler les lignes suivantes : lignesSuiviCpm() compte sur une position fixe,
  // « 3e ligne = 1re ligne de données », comme getRange(3, ...) côté Code.js).
  while (lignes.length && lignes[lignes.length - 1].every(c => String(c || '').trim() === '')) lignes.pop();
  return lignes;
}

/** Lettre de colonne (A, B, ..., AQ, AR...) -> index 0-based. */
function indexColonne(lettre) {
  let n = 0;
  for (const c of lettre.toUpperCase()) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

/**
 * Lignes CSV du Suivi CPM (export complet de l'onglet "suivi", en-têtes compris) -> lignes prêtes pour la table
 * suivi_cpm locale : { numero_contrat, entreprise, intitule, date_ods, duree_jours, echeance,
 * fin_apres_prolongation_1, fin_apres_prolongation_2 }. Mêmes colonnes que lireFinContratCpm_ / synchroniserPrestataires
 * (Code.js) : C=N°Dossier, D=Intitulé, M=Entreprise, N=N°Contrat, Q=date ODS, R=durée, S=Échéance, AQ/AR=prolongations.
 * Données à partir de la 3e ligne (les 2 premières sont des titres/en-têtes, comme dans le vrai classeur).
 */
function lignesSuiviCpm(lignesCsv) {
  const [D, M, N, Q, R, S, AQ, AR] = ['D', 'M', 'N', 'Q', 'R', 'S', 'AQ', 'AR'].map(indexColonne);
  return lignesCsv.slice(2)
    .map(l => ({
      numero_contrat: String(l[N] || '').trim(),
      entreprise: String(l[M] || '').trim(),
      intitule: String(l[D] || '').trim(),
      date_ods: String(l[Q] || '').trim(),
      duree_jours: String(l[R] || '').trim(),
      echeance: String(l[S] || '').trim(),
      fin_apres_prolongation_1: String(l[AQ] || '').trim(),
      fin_apres_prolongation_2: String(l[AR] || '').trim()
    }))
    .filter(r => r.numero_contrat && r.entreprise);
}

module.exports = { analyserCsv, lignesSuiviCpm, indexColonne };
