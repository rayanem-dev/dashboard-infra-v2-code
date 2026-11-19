/**
 * DOCUMENTS GÉNÉRÉS (page sortie.html, module administration, secrétariat) : liste UNIQUE de tout ce que le portail
 * ET les cinq applications séparées (requête de transport, dotation, bon de sortie, fiche d'évaluation, prise en
 * charge) déposent dans le dossier de sortie commun (Paramètres → « Dossier de sortie »). Chaque application garde
 * son propre rangement habituel ; ce dossier reçoit en plus une COPIE de chaque document généré.
 *
 * Port de la brique _output (lib/_output) : ouvrir, imprimer en un clic (lecture du PDF côté serveur puis fenêtre
 * d'impression du navigateur, jamais « ouvrir puis imprimer à la main »), envoyer par e-mail (au clic SEULEMENT —
 * jamais automatique — et soumis au bouton rouge « Suspendre tout envoi d'e-mail », comme tout le reste), supprimer
 * un document, tout supprimer.
 *
 * Objectif (consigne du 19/11/2026) : pouvoir imprimer un document généré sans jamais passer par e-mail, pour
 * réduire la dépendance à l'envoi de pièces jointes par e-mail évoquée avec la cellule IT.
 */
var Sortie = (function () {
  /** Préfixe de nom de fichier → étiquette affichée (même principe que SORTIE_TYPES de la brique _output). */
  var TYPES = [
    ['Bon_de_sortie_', 'Bon de sortie'], ['DOTATION_', 'Dotation'], ['Fiche_evaluation_', 'Fiche d\'évaluation'],
    ['Requête_', 'Requête de transport'], ['PEC_', 'Prise en charge'], ['Autorisation_', 'Autorisation d\'accès'], ['Macaron_', 'Macaron']
  ];
  function type(nom) {
    var n = String(nom || '').toLowerCase();
    for (var i = 0; i < TYPES.length; i += 1) if (n.indexOf(TYPES[i][0].toLowerCase()) === 0) return TYPES[i][1];
    return 'Document';
  }
  return { TYPES: TYPES, type: type };
})();
if (typeof module !== 'undefined') module.exports = Sortie;

/** Dossier de sortie commun (Paramètres → « Dossier de sortie »), ou null s'il n'est pas réglé ou introuvable. */
function sortieDossier_() {
  var id = String(parametre_('sortie.dossier_id') || '').trim();
  if (!id) return null;
  try { return DriveApp.getFolderById(id); } catch (e) { return null; }
}
/** Dépose une COPIE d'un document généré PAR LA PASSERELLE elle-même (ex. Note d'intérim) dans le dossier de sortie commun, en
 *  plus de l'endroit où il est déjà rangé. Jamais bloquant. Pour une application SÉPARÉE (déploiement distinct), voir plutôt
 *  l'action « envoi_externe_sortie » (EnvoiExterne.gs) : la passerelle, elle, a déjà sortieDossier_() sous la main. */
function sortieDeposer_(fichier) {
  try { var d = sortieDossier_(); if (d) d.createFile(fichier.getBlob()).setName(fichier.getName()); } catch (e) { /* amélioration facultative : ne doit jamais faire échouer la génération */ }
}
/** Fichier du dossier de sortie commun uniquement (jamais un autre fichier du Drive). */
function sortieFichier_(fileId) {
  var dossier = sortieDossier_(); if (!dossier) throw new Error('Aucun dossier de sortie réglé (Paramètres → « Dossier de sortie »).');
  var f = DriveApp.getFileById(String(fileId || ''));
  var ps = f.getParents(), ok = false;
  while (ps.hasNext()) if (ps.next().getId() === dossier.getId()) ok = true;
  if (!ok) throw new Error('Ce fichier n\'appartient pas aux documents générés.');
  return f;
}
/** Liste des PDF du dossier commun, du plus récent au plus ancien. */
function sortieListe_(req) {
  admin_(req);
  var suspendu = typeof emailSuspendu_ === 'function' ? emailSuspendu_() : false;
  var dossier = sortieDossier_();
  if (!dossier) return { fichiers: [], regle: false, email_suspendu: suspendu };
  var it = dossier.getFiles(), l = [];
  while (it.hasNext()) {
    var f = it.next(); if (f.getMimeType() !== MimeType.PDF) continue;
    l.push({ id: f.getId(), nom: f.getName().replace(/\.pdf$/i, ''), type: Sortie.type(f.getName()), t: f.getDateCreated().getTime(), date: Utilities.formatDate(f.getDateCreated(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') });
  }
  l.sort(function (a, b) { return b.t - a.t; });
  return { fichiers: l.slice(0, 300).map(function (x) { return { id: x.id, nom: x.nom, type: x.type, date: x.date }; }), regle: true, email_suspendu: suspendu };
}
/** Contenu du PDF (base64) pour l'impression directe depuis le navigateur : la page ouvre la fenêtre d'impression sur l'imprimante par défaut. */
function sortieImprimer_(req) {
  admin_(req);
  var f = sortieFichier_(req.id);
  return { nom: f.getName(), base64: Utilities.base64Encode(f.getBlob().getBytes()) };
}
/** Envoi du PDF par e-mail au secrétariat (bouton « Envoyer par email », au clic SEULEMENT) ; respecte le bouton rouge « Suspendre tout envoi d'e-mail ». */
function sortieEnvoyer_(req) {
  var u = admin_(req), f = sortieFichier_(req.id), lib = Sortie.type(f.getName());
  var dest = parametreAdresses_('diffusion.secretariat').map(function (b) { return b.email; });
  if (!dest.length) throw new Error('Aucune boîte du secrétariat réglée (Paramètres → « Boîtes du secrétariat »).');
  Mail.envoyer({ to: dest.join(','), name: 'Division Infrastructure RNS', subject: lib + ' - ' + f.getName(), body: 'Veuillez trouver ci-joint le document généré automatiquement (' + lib.toLowerCase() + ').', attachments: [f.getBlob()] });
  Store.journal('sortie_envoi', u.email, f.getName());
  return {};
}
/** Met à la corbeille un document du dossier commun. */
function sortieSupprimer_(req) {
  var u = admin_(req), f = sortieFichier_(req.id);
  f.setTrashed(true);
  Store.journal('sortie_suppr', u.email, f.getName());
  return {};
}
/** « Tout supprimer » : met à la corbeille tous les PDF du dossier commun (jamais les dossiers habituels de chaque application). */
function sortieToutSupprimer_(req) {
  var u = admin_(req), dossier = sortieDossier_();
  if (!dossier) return { message: '0 fichier supprimé.' };
  var it = dossier.getFiles(), n = 0;
  while (it.hasNext()) { try { it.next().setTrashed(true); n += 1; } catch (e) { /* fichier déjà supprimé entre-temps */ } }
  Store.journal('sortie_tout_suppr', u.email, n + ' fichier(s)');
  return { message: n + ' fichier(s) supprimé(s).' };
}
