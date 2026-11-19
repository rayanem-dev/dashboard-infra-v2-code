/**
 * Dotation (vivres, eau, entretien, division, repas), hébergée par la passerelle (derrière la connexion du portail)
 * — fusionnée depuis l'application séparée (apps-script/dotation/Code.js), comme Prise en charge, Requête de
 * transport, Bon de sortie et Fiche d'évaluation l'ont été avant elle. Le moteur est repris à l'identique dans
 * DotationMoteur.gs (généré par outils/generer-moteur-dotation.js, fonctions dtw_*) ; ce fichier n'ajoute que : les
 * droits et le journal.
 * Droits : module « logistique » (comme la carte du catalogue) ; niveau 1 suffit, niveau 2 pour « tout supprimer ».
 */
var DT_APPELS_ = {
  getServices: { moteur: 'dtw_getServices', niveau: 1 },
  getPersonnel: { moteur: 'dtw_getPersonnel', niveau: 1 },
  getAteliers: { moteur: 'dtw_getAteliers', niveau: 1 },
  getProduitsEntretien: { moteur: 'dtw_getProduitsEntretien', niveau: 1 },
  getImputationEntretien: { moteur: 'dtw_getImputationEntretien', niveau: 1 },
  verifierFenetreEntretien: { moteur: 'dtw_verifierFenetreEntretien', niveau: 1 },
  getStructuresLibre: { moteur: 'dtw_getStructuresLibre', niveau: 1 },
  getProduitsDivision: { moteur: 'dtw_getProduitsDivision', niveau: 1 },
  getPeriodeDivisionPreview: { moteur: 'dtw_getPeriodeDivisionPreview', niveau: 1 },
  genererDotation: { moteur: 'dtw_genererDotation', niveau: 1 },
  listerDotationsGenerees: { moteur: 'dtw_listerDotationsGenerees', niveau: 1 },
  lireDotationPourImpression: { moteur: 'dtw_lireDotationPourImpression', niveau: 1 },
  envoyerDotationParMail: { moteur: 'dtw_envoyerDotationParMail', niveau: 1 },
  supprimerDotation: { moteur: 'dtw_supprimerDotation', niveau: 1 },
  supprimerToutesLesDotations: { moteur: 'dtw_supprimerToutesLesDotations', niveau: 2 }
};
var DT_MODULE_ = 'logistique';
function dtGlobale_(nom) { var g = (typeof globalThis !== 'undefined') ? globalThis : this; return g[nom]; }

/** Point d'entrée unique : { fn, args: [...] } → résultat de la fonction d'origine (même forme que dans l'ancienne application séparée). */
function dtAppeler_(req) {
  var u = Auth.userFromToken(req.token), niveauModule = acces_(u)[DT_MODULE_] || 0, def = DT_APPELS_[String(req.fn)];
  if (!def) throw new Error('Action inconnue');
  if (niveauModule < def.niveau) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var args = Array.isArray(req.args) ? req.args : [];
  var f = dtGlobale_(def.moteur);
  if (typeof f !== 'function') throw new Error('Moteur de dotation indisponible');
  var r = f.apply(null, args);
  if (req.fn === 'genererDotation') Store.journal('dotation', u.email, r && r.success ? String(r.nom || '') : '(échec)');
  else if (req.fn === 'supprimerToutesLesDotations') Store.journal('dotation_admin', u.email, 'tout supprimer');
  if (req.fn === 'listerDotationsGenerees' && r) r.email_suspendu = typeof emailSuspendu_ === 'function' ? emailSuspendu_() : false;
  return r;
}
