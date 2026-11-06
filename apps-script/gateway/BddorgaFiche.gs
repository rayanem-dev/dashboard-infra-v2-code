/**
 * Fiche BDDORGA complète : lire et écrire TOUTES les colonnes de BDDORGA pour une personne, ou ajouter une ligne.
 * Partie pure (BddFiche) : testable sans Google. Les colonnes sont désignées par leur numéro (1 = A), jamais par un nom figé.
 * Les colonnes sans titre (ex. celle des noms, du NIN) sont proposées sous un libellé déduit.
 */
var BddFiche = (function () {
  function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  /** Colonnes proposées : [{ col (1-based), titre, cle }] ; c = résultat d'Annuaire.colonnes, valeurs = feuille entière. */
  function colonnes(valeurs, c) {
    var h = valeurs[c.ligne] || [], n = h.length, inv = {};
    Object.keys(c.idx).forEach(function (k) { if (typeof c.idx[k] === 'number' && c.idx[k] >= 0 && k !== 'noms') inv[c.idx[k]] = k; });
    var sortie = [];
    for (var i = 0; i < n; i += 1) {
      var t = String(h[i] == null ? '' : h[i]).trim(), cle = inv[i] || '';
      if (!t) { if (cle === 'nom') t = 'Nom et prénom'; else if (cle === 'nin') t = 'NIN'; else continue; }
      sortie.push({ col: i + 1, titre: t, cle: cle });
    }
    return sortie;
  }
  /** Valeurs actuelles d'une personne : { numéroColonne: texte }. */
  function valeursDe(valeurs, ligne, cols) {
    var r = valeurs[ligne - 1] || [], o = {};
    cols.forEach(function (k) { var v = r[k.col - 1]; o[k.col] = v instanceof Date ? v.toISOString().slice(0, 10) : String(v == null ? '' : v); });
    return o;
  }
  /** Contrôle d'un lot { col: valeur } : retourne { ecritures:[{col,valeur}] } ou { erreur }. */
  function plan(lot, cols, nin) {
    var ok = {}; cols.forEach(function (k) { ok[k.col] = k; });
    var ecr = [];
    var cles = Object.keys(lot || {});
    for (var i = 0; i < cles.length; i += 1) {
      var k = ok[cles[i]]; if (!k) return { erreur: 'Colonne inconnue : ' + cles[i] };
      var v = String(lot[cles[i]] == null ? '' : lot[cles[i]]).replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
      if (/^[=+@<>]/.test(v) && !/^\+?\d[\d\s.\-]*$/.test(v)) return { erreur: 'Valeur invalide pour « ' + k.titre + ' »' };
      if (k.cle === 'nom' && !v) return { erreur: 'Le nom est obligatoire' };
      if (k.cle === 'email' && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(v)) return { erreur: 'Adresse e-mail invalide' };
      if (k.cle === 'nin') { v = v.replace(/\s+/g, ''); if (v && !/^\d{18}$/.test(v)) return { erreur: 'NIN : 18 chiffres' }; }
      if (k.cle === 'date_integration' && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return { erreur: 'Date d\'intégration : AAAA-MM-JJ' };
      ecr.push({ col: k.col, valeur: v });
    }
    return { ecritures: ecr };
  }
  return { colonnes: colonnes, valeursDe: valeursDe, plan: plan, norm: norm };
})();
if (typeof module !== 'undefined') module.exports = BddFiche;

// ---------- passerelle ----------
function bddFeuille_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('ORGA_ID') || ORGA_ID_DEFAUT;
  return SpreadsheetApp.openById(id).getSheetByName('BDDORGA');
}
function bddFicheLire_(req) {
  admin_(req);
  var sh = bddFeuille_(), v = sh.getDataRange().getValues(), c = Annuaire.colonnes(v); if (c.erreur) throw new Error(c.erreur);
  var cols = BddFiche.colonnes(v, c), r = { colonnes: cols };
  if (req.email) {
    var lu = Annuaire.lire(v), cible = String(req.email).toLowerCase(), p = null;
    lu.personnes.forEach(function (x) { if (x.email === cible) p = x; });
    r.presente = !!p;
    if (p) r.valeurs = BddFiche.valeursDe(v, p.ligne, cols);
  }
  return r;
}
function bddFicheEcrire_(req) {
  var a = admin_(req), sh = bddFeuille_(), v = sh.getDataRange().getValues(), c = Annuaire.colonnes(v); if (c.erreur) throw new Error(c.erreur);
  var cols = BddFiche.colonnes(v, c), lu = Annuaire.lire(v), cible = String(req.email || '').toLowerCase(), p = null;
  lu.personnes.forEach(function (x) { if (x.email === cible) p = x; });
  if (!p) throw new Error('Personne introuvable dans BDDORGA (' + cible + ') : utilisez « Inscrire dans BDDORGA »');
  var pl = BddFiche.plan(req.valeurs, cols); if (pl.erreur) throw new Error(pl.erreur);
  var nouvelEmail = null;
  pl.ecritures.forEach(function (e) { if (e.col - 1 === c.idx.email && e.valeur.toLowerCase() !== cible) nouvelEmail = e.valeur.toLowerCase(); });
  if (nouvelEmail && Store.utilisateur(nouvelEmail)) throw new Error('Un compte existe déjà avec cette adresse');
  pl.ecritures.forEach(function (e) { var cell = sh.getRange(p.ligne, e.col); cell.setNumberFormat('@'); cell.setValue(e.valeur); });
  if (nouvelEmail) Store.renommerEmail(cible, nouvelEmail);
  CacheService.getScriptCache().remove('TBL_Utilisateurs');
  Store.journal('bddorga_fiche', a.email, cible + ' : ' + pl.ecritures.length + ' champ(s)');
  return { ecrits: pl.ecritures.length };
}
function bddFicheAjouter_(req) {
  var a = admin_(req), sh = bddFeuille_(), v = sh.getDataRange().getValues(), c = Annuaire.colonnes(v); if (c.erreur) throw new Error(c.erreur);
  var cols = BddFiche.colonnes(v, c), pl = BddFiche.plan(req.valeurs, cols); if (pl.erreur) throw new Error(pl.erreur);
  var em = '', nom = '';
  pl.ecritures.forEach(function (e) { if (e.col - 1 === c.idx.email) em = e.valeur.toLowerCase(); if (e.col - 1 === c.idx.nom) nom = e.valeur; });
  if (!em) throw new Error('L\'e-mail est obligatoire'); if (!nom) throw new Error('Le nom est obligatoire');
  var lu = Annuaire.lire(v); lu.personnes.forEach(function (x) { if (x.email === em) throw new Error('Cette adresse est déjà dans BDDORGA'); });
  var ligne = sh.getLastRow() + 1;
  pl.ecritures.forEach(function (e) { var cell = sh.getRange(ligne, e.col); cell.setNumberFormat('@'); cell.setValue(e.valeur); });
  CacheService.getScriptCache().remove('TBL_Utilisateurs');
  Store.journal('bddorga_ajout', a.email, em);
  return { email: em, ligne: ligne };
}
