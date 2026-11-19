/**
 * Commande de pièces, hébergée par la passerelle (derrière la connexion du portail) — fusionnée depuis l'application
 * séparée (apps-script/commande-pieces/Code.js), comme Prise en charge, Requête de transport, Bon de sortie,
 * Fiche d'évaluation et Dotation l'ont été avant elle. Le moteur est repris à l'identique dans
 * CommandePiecesMoteur.gs (généré par outils/generer-moteur-commande-pieces.js, fonctions cpw_*) ; ce fichier
 * n'ajoute que : les droits et le journal. Cette application n'envoie aucun e-mail.
 * Droits : module « logistique » (comme la carte du catalogue), niveau 1.
 */
var CP_APPELS_ = {
  getArticles: { moteur: 'cpw_getArticles', niveau: 1 },
  processCommande: { moteur: 'cpw_processCommande', niveau: 1 }
};
var CP_MODULE_ = 'logistique';
function cpGlobale_(nom) { var g = (typeof globalThis !== 'undefined') ? globalThis : this; return g[nom]; }

/** Point d'entrée unique : { fn, args: [...] } → résultat de la fonction d'origine (même forme que dans l'ancienne application séparée). */
function cpAppeler_(req) {
  var u = Auth.userFromToken(req.token), niveauModule = acces_(u)[CP_MODULE_] || 0, def = CP_APPELS_[String(req.fn)];
  if (!def) throw new Error('Action inconnue');
  if (niveauModule < def.niveau) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var args = Array.isArray(req.args) ? req.args : [];
  var f = cpGlobale_(def.moteur);
  if (typeof f !== 'function') throw new Error('Moteur de commande de pièces indisponible');
  var r = f.apply(null, args);
  if (req.fn === 'processCommande') Store.journal('commande_pieces', u.email, r && r.status === 'success' ? String(r.numCommande || '') : '(échec)');
  return r;
}
