/**
 * Envois faits par les applications SÉPARÉES (requête de transport, dotation, bon de sortie, fiche d'évaluation, prise en charge) : elles préviennent la passerelle, qui note l'envoi
 * dans son journal pour que l'encadré « Activité du secrétariat » du rapport journalier compte aussi ces documents. Rien n'est envoyé ici : c'est seulement un compteur.
 * Ces mêmes applications demandent AUSSI ici, avant chaque envoi, l'adresse du secrétariat à utiliser (action « envoi_externe_destinataire ») : paramétrable une seule fois,
 * au même endroit que tout le reste du portail (Paramètres › Envoi des documents › « Boîtes du secrétariat »), jamais codée en dur dans chaque application séparée.
 * Sécurité : une clé partagée (Paramètres › Réglages › « Clé de notification des applications séparées ») ; sans clé configurée, ou clé fausse, la demande est refusée.
 * Partie PURE testée en Node (test/envoiexterne.test.js).
 */
var EnvoiExterne = (function () {
  /** Applications connues (identifiant → libellé affiché dans le rapport). */
  var APPS = { 'requete-transport': 'Requête de transport', 'dotation': 'Dotation', 'bon-sortie': 'Bon de sortie', 'fiche-evaluation': 'Fiche d\'évaluation', 'commande-pieces': 'Commande de pièces', 'prise-en-charge': 'Prise en charge' };
  /** Comparaison en temps constant (pas de fuite par le temps de réponse). */
  function memeCle(a, b) {
    a = String(a == null ? '' : a); b = String(b == null ? '' : b); if (!a || a.length !== b.length) return false;
    var r = 0; for (var i = 0; i < a.length; i += 1) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0;
  }
  function propre(s, n) { return String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); }
  /** Contrôle la demande ; retourne { app, sujet, dest, evenement ('envoyee' | 'generee'), par } ou { erreur }. */
  function valider(req, cleConfiguree) {
    if (!cleConfiguree) return { erreur: 'Notification non configurée' };
    if (!memeCle(cleConfiguree, req && req.cle)) return { erreur: 'Clé refusée' };
    var app = String(req.app || ''); if (!APPS[app]) return { erreur: 'Application inconnue' };
    var sujet = propre(req.sujet, 150); if (!sujet) return { erreur: 'Sujet manquant' };
    var evenement = String(req.evenement || '') === 'generee' ? 'generee' : 'envoyee', par = propre(req.par, 80); if (/^[=+@<>]/.test(par)) par = '';
    if (evenement === 'generee') return { app: app, sujet: sujet, dest: [], evenement: evenement, par: par };   // document GÉNÉRÉ (pas encore envoyé) : on note qui l'a fait, sans destinataire
    var dest = (Array.isArray(req.dest) ? req.dest : String(req.dest || '').split(/[,;\s]+/)).map(function (x) { return propre(x, 120).toLowerCase(); }).filter(function (x) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x); }).slice(0, 20);
    if (!dest.length) return { erreur: 'Destinataire manquant' };
    return { app: app, sujet: sujet, dest: dest, evenement: evenement, par: par };
  }
  /** Demande de l'adresse du secrétariat par une application séparée : même contrôle de clé, et une application connue. */
  function validerDestinataire(req, cleConfiguree) {
    if (!cleConfiguree) return { erreur: 'Notification non configurée' };
    if (!memeCle(cleConfiguree, req && req.cle)) return { erreur: 'Clé refusée' };
    var app = String(req.app || ''); if (!APPS[app]) return { erreur: 'Application inconnue' };
    return { app: app };
  }
  return { APPS: APPS, memeCle: memeCle, valider: valider, validerDestinataire: validerDestinataire };
})();
if (typeof module !== 'undefined') module.exports = EnvoiExterne;

/** Action « envoi_externe » (sans session : la clé partagée fait foi). */
function envoiExterne_(req) {
  var v = EnvoiExterne.valider(req, parametre_('envoi_externe.cle'));
  if (v.erreur) throw Object.assign(new Error(v.erreur), { code: 'DROITS' });
  if (v.evenement === 'generee') Store.journal('document_genere', v.app, v.sujet + ' | par: ' + (v.par || '?'));   // « Requête de transport générée par … » : compté dans les statistiques et le rapport journalier
  else Store.journal('diffusion_externe', v.app, v.sujet + ' → ' + v.dest.join(', '));
  return { ok: true };
}

/** Action « envoi_externe_destinataire » (sans session : la clé partagée fait foi) : l'adresse du secrétariat RÉGLÉE DANS PARAMÈTRES, pour une application séparée. */
function envoiExterneDestinataire_(req) {
  var v = EnvoiExterne.validerDestinataire(req, parametre_('envoi_externe.cle'));
  if (v.erreur) throw Object.assign(new Error(v.erreur), { code: 'DROITS' });
  return { destinataires: parametreAdresses_('diffusion.secretariat').map(function (b) { return b.email; }) };
}
