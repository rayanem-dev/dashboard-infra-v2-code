/**
 * Bon de sortie matériel, hébergé par la passerelle (derrière la connexion du portail) — fusionné depuis l'application
 * séparée (apps-script/bon-sortie/Code.js), comme Prise en charge et Requête de transport l'ont été avant lui. Le
 * moteur est repris à l'identique dans BonSortieMoteur.gs (généré par outils/generer-moteur-bon-sortie.js, fonctions
 * bsw_*) ; ce fichier n'ajoute que : les droits et le journal.
 * Droits : module « logistique » (comme la carte du catalogue) ; niveau 1 suffit, niveau 2 pour « tout supprimer ».
 */
var BS_APPELS_ = {
  getSignataires: { moteur: 'bsw_getSignataires', niveau: 1 },
  getPreneurs: { moteur: 'bsw_getPreneurs', niveau: 1 },
  genererBon: { moteur: 'bsw_genererBon', niveau: 1 },
  envoyerBon: { moteur: 'bsw_envoyerBon', niveau: 1 },
  envoyerImpression: { moteur: 'bsw_envoyerImpression', niveau: 1 },
  listerBons: { moteur: 'bsw_listerBons', niveau: 1 },
  lireBonPourImpression: { moteur: 'bsw_lireBonPourImpression', niveau: 1 },
  supprimerBon: { moteur: 'bsw_supprimerBon', niveau: 1 },
  supprimerTousLesBons: { moteur: 'bsw_supprimerTousLesBons', niveau: 2 }
};
var BS_MODULE_ = 'logistique';
function bsGlobale_(nom) { var g = (typeof globalThis !== 'undefined') ? globalThis : this; return g[nom]; }

/** Point d'entrée unique : { fn, args: [...] } → résultat de la fonction d'origine (même forme que dans l'ancienne application séparée). */
function bsAppeler_(req) {
  var u = Auth.userFromToken(req.token), niveauModule = acces_(u)[BS_MODULE_] || 0, def = BS_APPELS_[String(req.fn)];
  if (!def) throw new Error('Action inconnue');
  if (niveauModule < def.niveau) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var args = Array.isArray(req.args) ? req.args : [];
  var f = bsGlobale_(def.moteur);
  if (typeof f !== 'function') throw new Error('Moteur de bon de sortie indisponible');
  var r = f.apply(null, args);
  if (req.fn === 'genererBon') Store.journal('bon_sortie', u.email, r && r.fileName ? String(r.fileName) : '(échec)');
  else if (req.fn === 'supprimerTousLesBons') Store.journal('bon_sortie_admin', u.email, 'tout supprimer');
  if (req.fn === 'listerBons' && r) r.email_suspendu = typeof emailSuspendu_ === 'function' ? emailSuspendu_() : false;
  return r;
}
