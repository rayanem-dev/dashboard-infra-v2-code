/**
 * Fiche d'évaluation, hébergée par la passerelle (derrière la connexion du portail) — fusionnée depuis l'application
 * séparée (apps-script/fiche-evaluation/Code.js), comme Prise en charge, Requête de transport et Bon de sortie l'ont
 * été avant elle. Le moteur est repris à l'identique dans FicheEvaluationMoteur.gs (généré par
 * outils/generer-moteur-fiche-evaluation.js, fonctions few_*) ; ce fichier n'ajoute que : les droits et le journal.
 * Droits : module « logistique » (comme la carte du catalogue), niveau 2.
 */
var FE_APPELS_ = {
  getCriteres: { moteur: 'few_getCriteres', niveau: 2 },
  getContrats: { moteur: 'few_getContrats', niveau: 2 },
  genererFiche: { moteur: 'few_genererFiche', niveau: 2 },
  lireFichierPourImpression: { moteur: 'few_lireFichierPourImpression', niveau: 2 },
  ouvrirFiche: { moteur: 'few_ouvrirFiche', niveau: 2 },
  supprimerFiche: { moteur: 'few_supprimerFiche', niveau: 2 },
  listerFiches: { moteur: 'few_listerFiches', niveau: 2 },
  listeServices: { moteur: 'few_listeServices', niveau: 2 },
  envoyerFicheAuSecretariat: { moteur: 'few_envoyerFicheAuSecretariat', niveau: 2 },
  envoyerFicheAuService: { moteur: 'few_envoyerFicheAuService', niveau: 2 }
};
var FE_MODULE_ = 'logistique';
function feGlobale_(nom) { var g = (typeof globalThis !== 'undefined') ? globalThis : this; return g[nom]; }

/** Point d'entrée unique : { fn, args: [...] } → résultat de la fonction d'origine (même forme que dans l'ancienne application séparée). */
function feAppeler_(req) {
  var u = Auth.userFromToken(req.token), niveauModule = acces_(u)[FE_MODULE_] || 0, def = FE_APPELS_[String(req.fn)];
  if (!def) throw new Error('Action inconnue');
  if (niveauModule < def.niveau) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var args = Array.isArray(req.args) ? req.args : [];
  var f = feGlobale_(def.moteur);
  if (typeof f !== 'function') throw new Error('Moteur de fiche d\'évaluation indisponible');
  var r = f.apply(null, args);
  if (req.fn === 'genererFiche') Store.journal('fiche_evaluation', u.email, r && r.success ? String(r.fileName || '') : '(échec)');
  if ((req.fn === 'listerFiches' || req.fn === 'listeServices' || req.fn === 'getCriteres') && r) r.email_suspendu = typeof emailSuspendu_ === 'function' ? emailSuspendu_() : false;
  return r;
}
