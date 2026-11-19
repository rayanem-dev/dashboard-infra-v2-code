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
  /**
   * Contrôle la demande ; retourne { app, sujet, dest, evenement ('envoyee' | 'generee'), par } ou { erreur }.
   * `suspendu` = interrupteur général d'e-mail (Paramètres → « Envoi d'e-mail ») : un document seulement GÉNÉRÉ
   * (pas encore envoyé) reste noté même pendant la suspension (ce n'est pas un envoi) ; un envoi réel est refusé.
   */
  function valider(req, cleConfiguree, suspendu) {
    if (!cleConfiguree) return { erreur: 'Notification non configurée' };
    if (!memeCle(cleConfiguree, req && req.cle)) return { erreur: 'Clé refusée' };
    var app = String(req.app || ''); if (!APPS[app]) return { erreur: 'Application inconnue' };
    var sujet = propre(req.sujet, 150); if (!sujet) return { erreur: 'Sujet manquant' };
    var evenement = String(req.evenement || '') === 'generee' ? 'generee' : 'envoyee', par = propre(req.par, 80); if (/^[=+@<>]/.test(par)) par = '';
    if (evenement === 'generee') return { app: app, sujet: sujet, dest: [], evenement: evenement, par: par };   // document GÉNÉRÉ (pas encore envoyé) : on note qui l'a fait, sans destinataire
    if (suspendu) return { erreur: "Envoi d'e-mail suspendu (Paramètres → Envoi d'e-mail)" };
    var dest = (Array.isArray(req.dest) ? req.dest : String(req.dest || '').split(/[,;\s]+/)).map(function (x) { return propre(x, 120).toLowerCase(); }).filter(function (x) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x); }).slice(0, 20);
    if (!dest.length) return { erreur: 'Destinataire manquant' };
    return { app: app, sujet: sujet, dest: dest, evenement: evenement, par: par };
  }
  /**
   * Demande de l'adresse du secrétariat par une application séparée : même contrôle de clé, et une application connue.
   * Même interrupteur général : suspendu = true refuse la demande (sans adresse, l'application ne peut pas envoyer).
   */
  function validerDestinataire(req, cleConfiguree, suspendu) {
    if (!cleConfiguree) return { erreur: 'Notification non configurée' };
    if (!memeCle(cleConfiguree, req && req.cle)) return { erreur: 'Clé refusée' };
    var app = String(req.app || ''); if (!APPS[app]) return { erreur: 'Application inconnue' };
    if (suspendu) return { erreur: "Envoi d'e-mail suspendu (Paramètres → Envoi d'e-mail)" };
    return { app: app };
  }
  /**
   * Autorisation générique de pré-envoi, pour une application séparée qui envoie vers une adresse qui ne vient pas
   * de « Boîtes du secrétariat » (ex. une boîte de service). Même contrôle que validerDestinataire : clé, application
   * connue, interrupteur général. À appeler juste avant tout MailApp.sendEmail de ces applications.
   */
  function validerAutorise(req, cleConfiguree, suspendu) { return validerDestinataire(req, cleConfiguree, suspendu); }
  /**
   * Demande du dossier de sortie commun par une application séparée : même clé, même application connue — mais
   * PAS soumis à l'interrupteur d'e-mail (déposer un fichier dans un dossier n'est pas un envoi d'e-mail), seulement
   * à la clé et au portail en pause (voir pauseControler_ : l'action est dans la liste bloquée pendant la pause).
   */
  function validerSortie(req, cleConfiguree) {
    if (!cleConfiguree) return { erreur: 'Notification non configurée' };
    if (!memeCle(cleConfiguree, req && req.cle)) return { erreur: 'Clé refusée' };
    var app = String(req.app || ''); if (!APPS[app]) return { erreur: 'Application inconnue' };
    return { app: app };
  }
  return { APPS: APPS, memeCle: memeCle, valider: valider, validerDestinataire: validerDestinataire, validerAutorise: validerAutorise, validerSortie: validerSortie };
})();
if (typeof module !== 'undefined') module.exports = EnvoiExterne;

/** Interrupteur général d'e-mail (Paramètres → « Envoi d'e-mail » → bouton rouge). Vaut aussi pour les 5 applications séparées. */
function emailSuspendu_() { return String(parametre_('email.suspendu') || '').trim().toLowerCase() === 'oui'; }

/** Action « envoi_externe » (sans session : la clé partagée fait foi). */
function envoiExterne_(req) {
  var v = EnvoiExterne.valider(req, parametre_('envoi_externe.cle'), emailSuspendu_());
  if (v.erreur) throw Object.assign(new Error(v.erreur), { code: 'DROITS' });
  if (v.evenement === 'generee') Store.journal('document_genere', v.app, v.sujet + ' | par: ' + (v.par || '?'));   // « Requête de transport générée par … » : compté dans les statistiques et le rapport journalier
  else Store.journal('diffusion_externe', v.app, v.sujet + ' → ' + v.dest.join(', '));
  return { ok: true };
}

/** Action « envoi_externe_destinataire » (sans session : la clé partagée fait foi) : l'adresse du secrétariat RÉGLÉE DANS PARAMÈTRES, pour une application séparée. */
function envoiExterneDestinataire_(req) {
  var v = EnvoiExterne.validerDestinataire(req, parametre_('envoi_externe.cle'), emailSuspendu_());
  if (v.erreur) throw Object.assign(new Error(v.erreur), { code: 'DROITS' });
  return { destinataires: parametreAdresses_('diffusion.secretariat').map(function (b) { return b.email; }) };
}

/** Action « envoi_externe_autorise » (sans session : la clé partagée fait foi) : une application séparée demande, juste avant d'envoyer, si c'est autorisé (sert aux envois qui ne visent pas le secrétariat, ex. une boîte de service). */
function envoiExterneAutorise_(req) {
  var v = EnvoiExterne.validerAutorise(req, parametre_('envoi_externe.cle'), emailSuspendu_());
  if (v.erreur) throw Object.assign(new Error(v.erreur), { code: 'DROITS' });
  return { autorise: true };
}

/**
 * Équivalent NATIF de l'action « envoi_externe », pour une application FUSIONNÉE dans la passerelle (même script :
 * pas de clé à vérifier, pas d'aller-retour réseau). `extra.evenement === 'generee'` = document généré, pas encore
 * envoyé (on note qui l'a fait) ; sinon un envoi réel (on note à qui). Jamais bloquant.
 */
function notifierGenere_(app, sujet, destinataires, extra) {
  try {
    var e = extra || {};
    if (e.evenement === 'generee') Store.journal('document_genere', app, String(sujet || '') + ' | par: ' + (e.par || '?'));
    else Store.journal('diffusion_externe', app, String(sujet || '') + ' → ' + (destinataires || []).join(', '));
  } catch (err) { /* le journal ne doit jamais bloquer une génération */ }
}

/** Action « envoi_externe_sortie » (sans session : la clé partagée fait foi) : l'identifiant du dossier de sortie commun (Paramètres → « Dossier de sortie »), pour qu'une application séparée y dépose une copie de chaque document généré. */
function envoiExterneSortie_(req) {
  var v = EnvoiExterne.validerSortie(req, parametre_('envoi_externe.cle'));
  if (v.erreur) throw Object.assign(new Error(v.erreur), { code: 'DROITS' });
  var id = String(parametre_('sortie.dossier_id') || '').trim();
  if (!id) throw Object.assign(new Error('Dossier de sortie non réglé (Paramètres → « Dossier de sortie »).'), { code: 'SORTIE_NON_REGLEE' });
  return { dossier_id: id };
}
