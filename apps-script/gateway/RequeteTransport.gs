/**
 * Requête de transport, hébergée par la passerelle (derrière la connexion du portail) — fusionnée depuis l'application
 * séparée (apps-script/requete-transport/Code.js), comme Prise en charge l'a été avant elle (voir Pec.gs). Le moteur
 * (génération du PDF depuis le modèle Google Docs) est repris à l'identique dans RequeteTransportMoteur.gs (généré par
 * outils/generer-moteur-requete-transport.js, fonctions rtw_*) ; ce fichier n'ajoute que : les droits et le journal.
 * Droits : module « logistique » (comme la carte du catalogue) ; niveau 1 suffit, niveau 2 pour « tout supprimer ».
 */
var RT_APPELS_ = {
  genererDocument: { moteur: 'rtw_genererDocument', niveau: 1 },
  supprimerDocument: { moteur: 'rtw_supprimerDocument', niveau: 1 },
  envoyerImpression: { moteur: 'rtw_envoyerImpression', niveau: 1 },
  envoyerVersSecretariat: { moteur: 'rtw_envoyerVersSecretariat', niveau: 1 },
  listerRequetesGenerees: { moteur: 'rtw_listerRequetesGenerees', niveau: 1 },
  supprimerToutesLesRequetes: { moteur: 'rtw_supprimerToutesLesRequetes', niveau: 2 }
};
var RT_MODULE_ = 'logistique';
function rtGlobale_(nom) { var g = (typeof globalThis !== 'undefined') ? globalThis : this; return g[nom]; }

/** Point d'entrée unique : { fn, args: [...] } → résultat de la fonction d'origine (même forme que dans l'ancienne application séparée). */
function rtAppeler_(req) {
  var u = Auth.userFromToken(req.token), niveauModule = acces_(u)[RT_MODULE_] || 0, def = RT_APPELS_[String(req.fn)];
  if (!def) throw new Error('Action inconnue');
  if (niveauModule < def.niveau) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var args = Array.isArray(req.args) ? req.args : [];
  var f = rtGlobale_(def.moteur);
  if (typeof f !== 'function') throw new Error('Moteur de requête de transport indisponible');
  var r = f.apply(null, args);
  if (req.fn === 'genererDocument') Store.journal('requete_transport', u.email, r && r.success ? String(r.fileName || '') : '(échec)');
  else if (req.fn === 'supprimerToutesLesRequetes') Store.journal('requete_transport_admin', u.email, 'tout supprimer');
  if (req.fn === 'listerRequetesGenerees' && r) r.email_suspendu = typeof emailSuspendu_ === 'function' ? emailSuspendu_() : false;
  return r;
}
