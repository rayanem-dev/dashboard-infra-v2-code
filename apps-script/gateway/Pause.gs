/**
 * PAUSE DU PORTAIL (page pause.html, module Administration, secrétariat) : un interrupteur qui coupe l'accès de tout le monde, sauf des administrateurs
 * (niveau 3 sur « Sécurité & Accès », c'est-à-dire le secrétariat) qui doivent pouvoir le rallumer.
 *  - en pause : toute action de la passerelle répond « PAUSE » et chaque page du portail devient une PAGE BLANCHE (aucun texte, aucun titre, aucune icône : rien ne trahit le portail) ; connexion refusée aux non-administrateurs ;
 *    envois automatiques et synchronisations de la nuit suspendus ; appels des applications séparées (envoi_externe, envoi_externe_destinataire, envoi_externe_autorise, envoi_externe_sortie) refusés — ces applications (Bon de sortie, Dotation, Fiche d'évaluation,
 *    Prise en charge, Requête transport) lisent l'adresse du secrétariat ICI (Paramètres › Envoi des documents) à chaque envoi : sans réponse, elles refusent d'envoyer, donc la pause les arrête vraiment, pas seulement app.html ;
 *  - pause_etat (sans connexion) : { pause } pour que les pages se vident ; pause_changer (administrateur) : allume / éteint. Un administrateur se connecte par connexion.html?admin ;
 *    la recherche de nom de la page de connexion (liste) reste ouverte pendant la pause : sans elle un administrateur ne pourrait pas se connecter.
 * Reprise de secours si plus aucun administrateur ne peut se connecter : lancer reprendrePortail() depuis l'éditeur Apps Script.
 * Limite : si une application séparée garde encore une adresse réglée localement (ancienne propriété EMAIL_SECRETARIAT codée en dur avant le 18/11/2026), elle n'est plus lue ;
 * mais seule la désactivation de son déploiement empêche complètement de l'ouvrir et de générer un document (sans l'envoyer).
 * Partie PURE testée en Node (test/pause.test.js).
 */
var Pause = (function () {
  var MESSAGE = 'Le portail est temporairement suspendu. Pour toute urgence, contactez le secrétariat de la division.';
  var AUTH = /^(demanderCode|login|activer|reprendre|logout)$/;
  /** Décision pour une requête : 'ok' | 'pause' | 'verifier_apres' (connexion : le jeton obtenu est contrôlé ensuite). */
  function decider(etat, action, aJeton, estAdmin) {
    if (!etat || !etat.actif) return 'ok';
    if (action === 'pause_etat') return 'ok';
    if (AUTH.test(String(action)) || action === 'liste') return 'verifier_apres';
    if (action === 'envoi_externe' || action === 'envoi_externe_destinataire' || action === 'envoi_externe_autorise' || action === 'envoi_externe_sortie' || !aJeton) return 'pause';
    return estAdmin ? 'ok' : 'pause';
  }
  function nettoyerMessage(m) { var t = String(m == null ? '' : m).replace(/\s+/g, ' ').trim().slice(0, 300); return t || MESSAGE; }
  function lire(brut) { try { var o = JSON.parse(brut || 'null'); return o && o.actif ? { actif: true, message: nettoyerMessage(o.message), par: String(o.par || ''), le: String(o.le || '') } : { actif: false, message: '', par: '', le: '' }; } catch (e) { return { actif: false, message: '', par: '', le: '' }; } }
  function estAuth(a) { return AUTH.test(String(a)); }
  return { decider: decider, nettoyerMessage: nettoyerMessage, lire: lire, MESSAGE: MESSAGE, AUTH_TEST_: estAuth };
})();

var PAUSE_CLE_ = 'PORTAIL_PAUSE';
function pauseLire_() {
  var cache = CacheService.getScriptCache(), v = cache.get('PAUSE_ETAT');
  if (v === null) { v = PropertiesService.getScriptProperties().getProperty(PAUSE_CLE_) || ''; try { cache.put('PAUSE_ETAT', v || '-', 15); } catch (e) { /* ignoré */ } }
  return Pause.lire(v === '-' ? '' : v);
}
function pauseActive_() { try { return pauseLire_().actif; } catch (e) { return false; } }
function pauseErreur_(etat) { return Object.assign(new Error('Indisponible'), { code: 'PAUSE' }); }   // aucun texte exploitable : la page se vide

/** Appelée au début de chaque requête : laisse passer ou refuse (code PAUSE). Retourne true si l'action est une connexion à contrôler après coup. */
function pauseControler_(req) {
  var etat = pauseLire_(); if (!etat.actif) return false;
  var admin = false, aJeton = !!req.token;
  if (aJeton && !Pause.AUTH_TEST_(req.action)) { try { admin = (acces_(Auth.userFromToken(req.token)).securite || 0) >= 3; } catch (e) { admin = false; } }
  var d = Pause.decider(etat, req.action, aJeton, admin);
  if (d === 'pause') throw pauseErreur_(etat);
  return d === 'verifier_apres';
}
/** Connexion pendant la pause : seuls les administrateurs gardent le jeton obtenu. */
function pauseApresConnexion_(r) {
  var etat = pauseLire_(); if (!etat.actif || !r || !r.token) return r;
  var admin = false; try { admin = (acces_(Auth.userFromToken(r.token)).securite || 0) >= 3; } catch (e) { admin = false; }
  if (admin) return r;
  try { Auth.logout(r.token, r.remember || r.rt || ''); } catch (e) { /* ignoré */ }
  throw pauseErreur_(etat);
}
function pauseEtatPublic_() { return { pause: pauseLire_().actif }; }
function pauseChanger_(req) {
  var u = admin_(req), actif = req.actif === true, message = '', lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var props = PropertiesService.getScriptProperties();
    if (actif) props.setProperty(PAUSE_CLE_, JSON.stringify({ actif: true, message: message, par: u.email, le: new Date().toISOString() })); else props.deleteProperty(PAUSE_CLE_);
    try { CacheService.getScriptCache().remove('PAUSE_ETAT'); } catch (e) { /* ignoré */ }
    Store.journal(actif ? 'portail_pause' : 'portail_reprise', u.email, actif ? message : '');
  } finally { lock.releaseLock(); }
  var e2 = pauseLire_(); return { pause: e2.actif, par: e2.par, le: e2.le };
}
function pauseDetails_(req) {   // pour la page d'administration
  admin_(req); var e = pauseLire_(); return { pause: e.actif, par: e.par, le: e.le };
}
/** Secours : à lancer depuis l'éditeur Apps Script (Exécuter) si plus aucun administrateur ne peut rallumer le portail. */
function reprendrePortail() { PropertiesService.getScriptProperties().deleteProperty(PAUSE_CLE_); try { CacheService.getScriptCache().remove('PAUSE_ETAT'); } catch (e) { /* ignoré */ } Logger.log('Portail rallumé.'); }

if (typeof module !== 'undefined') module.exports = Pause;
