/**
 * Prise en charge et autorisation d'accès, hébergée par la passerelle (derrière la connexion du portail).
 * Le moteur (génération des PDF, lecture du Suivi CPM, Enquêtes…) est celui de apps-script/prise-en-charge/Code.js, repris à l'identique dans
 * PecMoteur.gs (généré, fonctions pecw_*) ; ce fichier n'ajoute que : l'identité de la personne, ses droits, la limite « prestataire = ses contrats »,
 * un verrou (une génération à la fois, car le moteur écrit dans la feuille « PEC ») et le journal.
 * Droits : module « logistique » (comme la carte du catalogue) ; niveau 2 pour les actions d'administration.
 * Un prestataire ne voit et ne génère que pour ses entreprises (colonne « portee » de son compte) ; les fichiers qu'il génère sont les seuls qu'il voit.
 */
// fonction appelée par la page → { moteur: nom dans PecMoteur.gs ou null si définie dans Enquetes.gs / ici, niveau, admin: réservé (niveau 2, jamais un prestataire) }
var PEC_APPELS_ = {
  obtenirOptionsFormulaire: { moteur: 'pecw_obtenirOptionsFormulaire', niveau: 1 },
  apercuMacaron: { moteur: 'pecw_pecApercuMacaron_', niveau: 1 },
  soumettreFormulairePEC: { moteur: 'pecw_soumettreFormulairePEC', niveau: 1, verrou: true },
  traiterPDFUploadPECWeb: { moteur: 'pecw_traiterPDFUploadPECWeb', niveau: 1 },
  rechercherPersonnes: { global: 'rechercherPersonnes', niveau: 1 },
  verifierEnquetes: { global: 'verifierEnquetes', niveau: 1 },
  historiquePEC: { global: 'historiquePEC', niveau: 1 },
  memoirePEC: { global: 'pecMemoireBrute_', niveau: 1 },
  listerFichiersGeneres: { moteur: 'pecw_listerFichiersGeneres', niveau: 1 },
  lireFichierPourImpression: { moteur: 'pecw_lireFichierPourImpression', niveau: 1, fichier: true },
  envoyerFichierParMail: { moteur: 'pecw_envoyerFichierParMail', niveau: 1, fichier: true },
  supprimerFichierGenere: { moteur: 'pecw_supprimerFichierGenere', niveau: 1, fichier: true },
  ouvrirDocPourModification: { moteur: 'pecw_ouvrirDocPourModification', niveau: 1, fichier: true },
  actualiserPdfDepuisDoc: { moteur: 'pecw_actualiserPdfDepuisDoc', niveau: 1, fichier: true },
  lireSitesContrat: { moteur: 'pecw_lireSitesContrat', niveau: 2, admin: true },
  definirSitesContrat: { moteur: 'pecw_definirSitesContrat', niveau: 2, admin: true },
  verifierAutorisationsVehicules: { global: 'pecVerifierVehicules_', niveau: 1 },
  lireSitesFichier: { moteur: 'pecw_lireSitesFichier', niveau: 2, admin: true, fichier: true },
  definirSitesFichier: { moteur: 'pecw_definirSitesFichier', niveau: 2, admin: true, fichier: true, verrou: true },
  ajouterOrganisme: { moteur: 'pecw_ajouterOrganisme', niveau: 2, admin: true },
  actualiserPrestatairesWeb: { moteur: 'pecw_actualiserPrestatairesWeb', niveau: 2, admin: true, verrou: true },
  effacerToutWeb: { moteur: 'pecw_effacerToutWeb', niveau: 2, admin: true },
  ouvrirDossierPDFWeb: { moteur: 'pecw_ouvrirDossierPDFWeb', niveau: 2, admin: true }
};
var PEC_MODULE_ = 'logistique';

/** Pur : entreprise d'une option « N° contrat - Entreprise - Intitulé » (les organismes hors CPM n'ont pas ce format et ne correspondent à aucun prestataire). */
function pecEntrepriseOption_(option) {
  var p = String(option == null ? '' : option).split(' - ');
  return p.length >= 2 ? p[1].trim() : '';
}
/** Pur : l'option appartient-elle aux entreprises autorisées ? portee = null (aucune limite) ou liste normalisée. */
function pecOptionAutorisee_(portee, option) { return portee === null || (typeof badgesDansPortee_ === 'function' ? badgesDansPortee_(portee, pecEntrepriseOption_(option)) : false); }
/** Pur : options du formulaire limitées aux entreprises autorisées. */
function pecOptionsPourPortee_(options, portee) {
  if (portee === null || !options) return options;
  var ok = function (o) { return pecOptionAutorisee_(portee, o); }, filtre = function (m) { var r = {}; Object.keys(m || {}).forEach(function (k) { if (ok(k)) r[k] = m[k]; }); return r; };
  var r = {}; Object.keys(options).forEach(function (k) { r[k] = options[k]; });
  r.prestataires = (options.prestataires || []).filter(ok);
  r.servicesParPrestataire = filtre(options.servicesParPrestataire); r.basesParPrestataire = filtre(options.basesParPrestataire);
  return r;
}
/** Pur : pour un prestataire, l'émputation (imputation) n'est pas un choix : elle est celle du service du contrat dans le Suivi CPM. Retourne la demande avec cette émputation (inchangée si le contrat n'a pas de service connu). */
function pecImputationFixee_(portee, demande, options) {
  if (portee === null || !demande) return demande;
  var emp = options && options.servicesParPrestataire && options.servicesParPrestataire[demande.prestataire];
  if (!emp) return demande;
  var r = {}; Object.keys(demande).forEach(function (k) { r[k] = demande[k]; }); r.emputation = emp; return r;
}
/** Données brutes de la mémoire de saisie : le Journal_PEC (une ligne par personne et par demande) et les véhicules connus du tableau des véhicules. */
function pecMemoireBrute_() {
  var sh = SpreadsheetApp.openById(PEC_SS_ID).getSheetByName('Journal_PEC'), vehicules = [];
  try { if (typeof vhLireOnglet_ === 'function') vehicules = vhLireOnglet_().lignes.map(function (l) { return { immat: l.immat, modele: l.modele, chauffeur: l.chauffeur }; }); } catch (e) { /* tableau des véhicules indisponible */ }
  return { valeurs: sh && sh.getLastRow() > 1 ? sh.getDataRange().getDisplayValues() : [], vehicules: vehicules };
}
/**
 * Pur : mémoire de saisie pour auto-remplir le formulaire depuis les anciens enregistrements. brut = { valeurs: Journal_PEC (en-tête comprise : date, prestataire, base, documents, nom, prenom, fonction, vehicule, immatriculation, …), vehicules: [{ immat, modele }] }.
 * Retourne { personnes: [{ nom, prenom, fonction, typeVehicule, immatriculation }], vehicules: [{ immat, modele }], fonctions: [..], types: [..] } : la saisie la plus récente de chaque personne ;
 * un prestataire (portee non nulle) ne reçoit que les enregistrements de ses contrats et aucun véhicule du tableau.
 */
function pecMemoireDepuis_(brut, portee) {
  var cle = function (t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }, immatCle = function (t) { return String(t || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); };
  var v = (brut && brut.valeurs) || [], pers = {}, ordre = [], veh = {}, fonctions = {}, types = {};
  for (var i = v.length - 1; i >= 1; i -= 1) {   // du plus récent au plus ancien
    var r = v[i]; if (!r || !r[4] && !r[5]) continue;
    if (portee !== null && !pecOptionAutorisee_(portee, r[1])) continue;
    var k = cle(r[4]) + '|' + cle(r[5]), f = String(r[6] || '').trim(), t = String(r[7] || '').trim(), im = String(r[8] || '').trim();
    var p = pers[k]; if (!p) { p = pers[k] = { nom: String(r[4] || '').trim(), prenom: String(r[5] || '').trim(), fonction: '', typeVehicule: '', immatriculation: '' }; ordre.push(k); }
    if (!p.fonction && f) p.fonction = f; if (!p.typeVehicule && t) p.typeVehicule = t; if (!p.immatriculation && im) p.immatriculation = im;
    if (f) fonctions[f] = true; if (t) types[t.toUpperCase()] = true;
    var ic = immatCle(im); if (ic.length >= 5 && !veh[ic]) veh[ic] = { immat: im.toUpperCase(), modele: t.toUpperCase(), conducteur: { nom: String(r[4] || '').trim(), prenom: String(r[5] || '').trim(), fonction: f } };   // le plus récent : le chauffeur déjà saisi avec ce véhicule
  }
  if (portee === null) ((brut && brut.vehicules) || []).forEach(function (x) {   // tableau des véhicules (jamais pour un prestataire) : modèle et chauffeur(s) déjà notés
    var ic = immatCle(x.immat), ch = /^vehicule\s/i.test(String(x.chauffeur || '')) ? '' : String(x.chauffeur || '').trim();
    if (ic.length >= 5 && (x.modele || ch)) { if (!veh[ic]) veh[ic] = { immat: String(x.immat).toUpperCase(), modele: String(x.modele || '').toUpperCase() }; if (ch) veh[ic].chauffeur = ch; if (!veh[ic].modele && x.modele) veh[ic].modele = String(x.modele).toUpperCase(); }
    if (x.modele) types[String(x.modele).toUpperCase()] = true;
  });
  return { personnes: ordre.slice(0, 3000).map(function (k) { return pers[k]; }), vehicules: Object.keys(veh).slice(0, 3000).map(function (k) { return veh[k]; }), fonctions: Object.keys(fonctions).sort().slice(0, 500), types: Object.keys(types).sort().slice(0, 300) };
}
/** Pur : identifiants Drive contenus dans des liens « …/d/ID/… » ou « …?id=ID ». */
function pecIdsDeLiens_(liens) {
  var ids = [];
  (liens || []).forEach(function (l) { var m = /\/d\/([A-Za-z0-9_\-]{10,})/.exec(String(l && l.url)) || /[?&]id=([A-Za-z0-9_\-]{10,})/.exec(String(l && l.url)); if (m && ids.indexOf(m[1]) === -1) ids.push(m[1]); });
  return ids;
}
/** Pur : identifiants (les plus récents d'abord retenus, `max` au plus, sans doublon) des fichiers que cette personne a générés ; lignes = [{ email, id }] dans l'ordre d'écriture. */
function pecIdsDe_(lignes, email, max) {
  var m = String(email || '').toLowerCase(), ids = [];
  (lignes || []).forEach(function (l) { if (String(l.email || '').toLowerCase() === m && l.id && ids.indexOf(String(l.id)) < 0) ids.push(String(l.id)); });
  return ids.slice(-(max || 200));
}
var PEC_FICHIERS_ENTETES_ = ['email', 'id', 'le'];
function pecFichiersLignes_() {
  var v = cpmFeuille_('PecFichiers', PEC_FICHIERS_ENTETES_).getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i += 1) if (v[i][1]) out.push({ ligne: i + 1, email: String(v[i][0]), id: String(v[i][1]), le: String(v[i][2] || '') });
  return out;
}
/** Documents générés par cette personne (gardés dans l'onglet « PecFichiers » : ils restent à sa disposition d'une session à l'autre, pour les ouvrir, les envoyer au secrétariat ou les supprimer). */
function pecMesFichiers_(u) { try { return pecIdsDe_(pecFichiersLignes_(), u.email, 200); } catch (e) { return []; } }
function pecRetenirFichiers_(u, ids) {
  if (!ids.length) return;
  try {
    var sh = cpmFeuille_('PecFichiers', PEC_FICHIERS_ENTETES_), deja = pecMesFichiers_(u), neufs = ids.filter(function (x, i, t) { return deja.indexOf(x) < 0 && t.indexOf(x) === i; });
    if (!neufs.length) return;
    var maintenant = new Date().toISOString(), rng = sh.getRange(sh.getLastRow() + 1, 1, neufs.length, 3); rng.setNumberFormat('@');
    rng.setValues(neufs.map(function (id) { return [String(u.email).toLowerCase(), id, maintenant]; }));
  } catch (e) { /* tant pis : les liens restent affichés */ }
}
/** « Tout supprimer » d'un prestataire : seulement ses propres documents (jamais ceux des autres). */
function pecEffacerMesFichiers_(u) {
  var ids = pecMesFichiers_(u), n = 0, f = pecGlobale_('pecw_supprimerFichierGenere');
  if (typeof f !== 'function') throw new Error('Moteur de prise en charge indisponible');
  ids.forEach(function (id) { try { var r = f(id); if (r && r.success) n += 1; } catch (e) { /* déjà supprimé */ } });
  try { var sh = cpmFeuille_('PecFichiers', PEC_FICHIERS_ENTETES_), m = String(u.email).toLowerCase(), v = sh.getDataRange().getValues(); for (var i = v.length - 1; i >= 1; i -= 1) if (String(v[i][0]).toLowerCase() === m) sh.deleteRow(i + 1); } catch (e) { /* sans effet */ }
  Store.journal('pec_efface_mes_fichiers', u.email, n + ' document(s)');
  return { success: true, message: n + ' document(s) supprimé(s) (les vôtres seulement).' };
}
/** Pur : adresses (sans doublon, minuscules) des créateurs de ces documents ; lignes = [{ email, id }]. */
function pecCreateursDe_(lignes, ids) {
  var out = []; (lignes || []).forEach(function (l) { var e = String(l.email || '').toLowerCase(); if (e && ids.indexOf(String(l.id)) >= 0 && out.indexOf(e) < 0) out.push(e); });
  return out;
}
/** Pur : indices (numéros de ligne du tableau) des lignes portant cet identifiant. */
function pecLignesDe_(lignes, id) { return (lignes || []).filter(function (l) { return String(l.id) === String(id); }).map(function (l) { return l.ligne; }); }
/** Pur : faut-il lancer la suppression automatique maintenant ? cfg = { actif, heure }, heureLocale 0-23, aujourdhui 'AAAA-MM-JJ', dernier = dernier jour traité. Une seule fois par jour, à partir de l'heure réglée. */
function pecSuppressionDue_(cfg, heureLocale, aujourdhui, dernier) { return !!(cfg && cfg.actif) && heureLocale >= cfg.heure && String(dernier || '') !== aujourdhui; }
var PEC_COPIE_MAX_ = 8;
/** Envoie une copie des PDF au créateur (et à la personne qui vient de les modifier), seulement si l'option « pec.copie_createur » est active. Ne bloque jamais. */
function pecCopieCreateur_(u, ids, motif) {
  try {
    if (!optionActive_('pec.copie_createur') || !ids.length) return 0;
    var dest = pecCreateursDe_(pecFichiersLignes_(), ids); parametreAdresses_('pec.copie_boites').forEach(function (b) { var e = String(b.email || '').toLowerCase(); if (e && dest.indexOf(e) < 0) dest.push(e); }); var moi = String(u.email || '').toLowerCase(); if (moi && dest.indexOf(moi) < 0) dest.push(moi);
    dest = dest.filter(function (e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); });
    if (!dest.length) return 0;
    var pieces = ids.slice(0, PEC_COPIE_MAX_).map(function (id) { return DriveApp.getFileById(id).getBlob(); });
    Mail.envoyer({ to: dest.join(','), subject: motif + ' — copie pour vous', htmlBody: '<p>Bonjour,</p><p>Voici une copie du ou des document(s) (' + pieces.length + ') : ' + String(motif).replace(/</g, '&lt;') + '.</p><p style="color:#666;font-size:12px">Copie automatique de la Division Infrastructure RNS (réglable dans Paramètres).</p>', attachments: pieces, name: 'Division Infrastructure RNS' });
    return dest.length;
  } catch (e) { try { Store.journal('pec_copie_echec', u.email, String(e && e.message || e).slice(0, 150)); } catch (e2) { /* rien */ } return 0; }
}
/** Avant de générer une autorisation : les véhicules de la demande qui ont déjà une autorisation valable aujourd'hui (tableau SUIVI VH, colonne « Valable jusqu'au »). Jamais bloquant : sans tableau, liste vide. */
function pecVerifierVehicules_(d) {
  try {
    var immats = ((d && d.personnes) || []).map(function (x) { return x && x.immatriculation; }).filter(Boolean); if (!immats.length) return { success: true, vehicules: [] };
    var t = vhLireOnglet_(); return { success: true, vehicules: VH.autorisationsValides(t.lignes, immats, Dates.today()) };
  } catch (e) { return { success: true, vehicules: [], indisponible: true }; }
}
function pecGlobale_(nom) { var g = (typeof globalThis !== 'undefined') ? globalThis : this; return g[nom]; }

/** Point d'entrée unique : { fn, args: [...] } → résultat de la fonction d'origine (même forme que dans l'ancienne application). */
function pecAppeler_(req) {
  var u = Auth.userFromToken(req.token), niveauModule = acces_(u)[PEC_MODULE_] || 0, def = PEC_APPELS_[String(req.fn)];
  if (!def) throw new Error('Action inconnue');
  if (String(req.fn) === 'effacerToutWeb' && niveauModule >= 1 && badgesPortee_(u) !== null) { if (!optionActive_('pec.prestataire_suppression')) throw Object.assign(new Error('La suppression de documents n\'est pas activée pour les prestataires (réglage « Paramètres » du secrétariat)'), { code: 'DROITS' }); return pecEffacerMesFichiers_(u); }   // un prestataire supprime tous SES documents, pas ceux des autres
  if (niveauModule < def.niveau) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var portee = badgesPortee_(u), args = Array.isArray(req.args) ? req.args : [];
  if (portee !== null && def.admin) throw Object.assign(new Error('Réservé au personnel de la division'), { code: 'DROITS' });
  if (portee !== null && req.fn === 'envoyerFichierParMail' && !optionActive_('pec.prestataire_envoi')) throw Object.assign(new Error('L\'envoi au secrétariat n\'est pas activé pour les prestataires (réglage « Paramètres » du secrétariat)'), { code: 'DROITS' });
  if (portee !== null && req.fn === 'supprimerFichierGenere' && !optionActive_('pec.prestataire_suppression')) throw Object.assign(new Error('La suppression de documents n\'est pas activée pour les prestataires (réglage « Paramètres » du secrétariat)'), { code: 'DROITS' });
  if ((req.fn === 'ouvrirDocPourModification' || req.fn === 'actualiserPdfDepuisDoc') && !optionPermise_(u, 'pec.doc_modifiable')) throw Object.assign(new Error('La modification des documents n\'est pas ouverte à votre profil (réglage « Paramètres » du secrétariat)'), { code: 'DROITS' });
  if (req.fn === 'ouvrirDocPourModification') args = [args[0], { email: u.email, acces: parametre_('pec.doc_acces') }];
  var f = def.moteur ? pecGlobale_(def.moteur) : pecGlobale_(def.global);
  if (typeof f !== 'function') throw new Error('Moteur de prise en charge indisponible');
  // limite « prestataire = ses contrats »
  if (portee !== null) {
    if (req.fn === 'soumettreFormulairePEC' || req.fn === 'verifierEnquetes') { if (!pecOptionAutorisee_(portee, args[0] && args[0].prestataire)) throw Object.assign(new Error('Ce contrat ne fait pas partie de vos contrats'), { code: 'DROITS' }); }
    if (def.fichier && pecMesFichiers_(u).indexOf(String(args[0] || '')) === -1) throw Object.assign(new Error('Ce document ne fait pas partie de vos documents'), { code: 'DROITS' });
    if (req.fn === 'historiquePEC') return { ok: true, demandes: [] };
    if (req.fn === 'soumettreFormulairePEC' && args[0]) args[0] = pecImputationFixee_(portee, args[0], pecGlobale_('pecw_obtenirOptionsFormulaire')());   // le prestataire ne choisit pas l'imputation
  }
  if (req.fn === 'envoyerFichierParMail') {   // envoi au clic : secrétariat (par défaut) et/ou service de l'agent ; le PDF est relu par le moteur (il vérifie qu'il s'agit bien d'un document généré)
    var lu = pecGlobale_('pecw_lireFichierPourImpression')(args[0]), opts = portee !== null ? { secretariat: true } : (args[1] || { secretariat: true });   // un prestataire n'écrit qu'au secrétariat
    if (!lu || !lu.success) return { success: false, error: (lu && lu.error) || 'Document introuvable' };
    try { var env = diffusionEnvoyer_(u, { sujet: 'Prise en charge — ' + lu.nom, nom: lu.nom, octets: Utilities.base64Decode(lu.base64) }, opts); return { success: true, destinataires: env.destinataires }; }
    catch (e) { return { success: false, error: String(e && e.message || e) }; }
  }
  var lock = def.verrou ? LockService.getScriptLock() : null;
  if (lock) lock.waitLock(100000);
  var r;
  try { r = f.apply(null, args); }
  catch (e) {
    if (/permission|authori[sz]ation|autoris/i.test(String(e && e.message))) throw new Error('La prise en charge n\'a pas encore l\'autorisation de créer des documents : l\'administrateur doit activer les autorisations de la passerelle (docs/PRISE-EN-CHARGE-PASSERELLE.md).');
    throw e;
  } finally { if (lock) lock.releaseLock(); }
  if (req.fn === 'memoirePEC') r = pecMemoireDepuis_(r, portee);   // saisie automatique depuis les anciens enregistrements (limitée aux contrats d'un prestataire)
  if (req.fn === 'obtenirOptionsFormulaire' && r) r.peut_doc = optionPermise_(u, 'pec.doc_modifiable') && Droits.roleCanon(u.role) !== 'guest';
  if (req.fn === 'obtenirOptionsFormulaire' && r && Droits.roleCanon(u.role) === 'guest') r.sans_organisme = true;   // invité (lecture seule) : pas d'ajout d'organisme
  // filtres de sortie pour un prestataire
  if (portee !== null && r) {
    if (req.fn === 'obtenirOptionsFormulaire') { r = pecOptionsPourPortee_(r, portee); r.imputation_fixe = true; r.sans_organisme = true; r.peut_envoi = optionActive_('pec.prestataire_envoi'); r.peut_suppression = optionActive_('pec.prestataire_suppression'); }
    else if (req.fn === 'verifierAutorisationsVehicules' && r.vehicules) r.vehicules = r.vehicules.map(function (x) { return { immat: x.immat, modele: x.modele, valide: x.valide }; });   // un prestataire ne voit ni le nom ni le contrat d'un autre
    else if (req.fn === 'rechercherPersonnes' && r.personnes) r.personnes = r.personnes.filter(function (p) { return badgesDansPortee_(portee, p.entreprise); });
    else if (req.fn === 'listerFichiersGeneres' && r.fichiers) { var mes = pecMesFichiers_(u); r.fichiers = r.fichiers.filter(function (x) { return mes.indexOf(x.id) !== -1; }); }
  }
  if (req.fn === 'listerFichiersGeneres' && r) r.email_suspendu = typeof emailSuspendu_ === 'function' ? emailSuspendu_() : false;   // pour griser « Envoyer par email » tant que le bouton rouge est activé
  if (req.fn === 'soumettreFormulairePEC' && r && r.success && r.liens) {   // tous les profils : le créateur est noté (copie, retrouver ses documents, suppression par personne)
    var idsNeufs = pecIdsDeLiens_(r.liens); pecRetenirFichiers_(u, idsNeufs);
    var nbCopie = pecCopieCreateur_(u, idsNeufs, 'Prise en charge / autorisation — ' + String(args[0] && args[0].prestataire || '').slice(0, 80)); if (nbCopie) r.copie_envoyee = nbCopie;
  }
  if (req.fn === 'definirSitesFichier' && r && r.success) {   // l'autorisation et le macaron ont de nouveaux PDF : les propriétaires (prestataires) suivent le nouvel identifiant
    (r.maj || []).forEach(function (m) { try { var shS = cpmFeuille_('PecFichiers', PEC_FICHIERS_ENTETES_), nl = pecLignesDe_(pecFichiersLignes_(), m.ancienId); nl.forEach(function (n) { var cS = shS.getRange(n, 2); cS.setNumberFormat('@'); cS.setValue(m.id); }); } catch (e4) { /* l'identifiant reste dans la réponse */ } });
    r.id = r.maj && r.maj[0] ? r.maj[0].id : ''; Store.journal('pec_sites', u.email, String(r.contrat || '').slice(0, 60) + ' → ' + (Array.isArray(args[1]) ? args[1].join(', ') : '').slice(0, 150));
  }
  if (req.fn === 'actualiserPdfDepuisDoc' && r && r.success && r.id) {
    try {
      var sh2 = cpmFeuille_('PecFichiers', PEC_FICHIERS_ENTETES_), idsL = pecLignesDe_(pecFichiersLignes_(), r.ancienId);
      idsL.forEach(function (n) { var c = sh2.getRange(n, 2); c.setNumberFormat('@'); c.setValue(r.id); });
      if (!idsL.length) { var rg = sh2.getRange(sh2.getLastRow() + 1, 1, 1, 3); rg.setNumberFormat('@'); rg.setValues([[String(u.email).toLowerCase(), r.id, new Date().toISOString()]]); }
    } catch (e3) { /* l'identifiant reste dans la réponse */ }
    var nb2 = pecCopieCreateur_(u, [r.id], 'Document modifié — ' + r.nom); if (nb2) r.copie_envoyee = nb2;
    Store.journal('pec_doc_maj', u.email, r.nom);
  }
  if (req.fn === 'ouvrirDocPourModification' && r && r.success) Store.journal('pec_doc_ouvert', u.email, String(r.nom || '').slice(0, 120));
  // chaque Autorisation d'accès générée renseigne le tableau des véhicules (classeur « SUIVI VH ») ; jamais bloquant
  if (req.fn === 'soumettreFormulairePEC' && r && r.success && args[0] && args[0].genererAuto && typeof vhEnregistrerDepuisPec_ === 'function') {
    try { var vr = vhEnregistrerDepuisPec_(args[0]); Store.journal('vh_pec', u.email, String(args[0].prestataire || '').slice(0, 100) + ' : ' + vr.ajoutes + ' véhicule(s) ajouté(s), ' + vr.maj + ' mis à jour'); }
    catch (ev) { Store.journal('vh_echec', u.email, String(ev && ev.message || ev).slice(0, 200)); }
  }
  if (req.fn === 'soumettreFormulairePEC') Store.journal('pec', u.email, String(args[0] && args[0].prestataire || '').slice(0, 150) + (r && r.success ? '' : ' (échec)'));
  else if (def.admin) Store.journal('pec_admin', u.email, req.fn);
  return r;
}
/** Entreprises présentes dans l'onglet « Config » du classeur PEC (liste telle que le moteur la voit) : pour choisir les entreprises d'un prestataire. */
function pecEntreprisesConfig_() {
  try {
    var sh = SpreadsheetApp.openById(PEC_SS_ID).getSheetByName('Config'), noms = {};
    if (sh && sh.getLastRow() > 1) sh.getRange(2, 2, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { var n = String(r[0] || '').trim(); if (n) noms[n] = 1; });
    return Object.keys(noms);
  } catch (e) { return []; }
}
/** Suppression automatique de tous les documents générés, une fois par jour à l'heure réglée dans Paramètres (déclencheur toutes les heures, créé quand le réglage est activé). */
function pecSuppressionConfig_() { return { actif: parametre_('pec.suppression_auto') === 'oui', heure: Math.max(0, Math.min(23, Math.floor(parametreNombre_('pec.suppression_heure', 23)))) }; }
function pecSuppressionTick() {
  if (typeof pauseActive_ === 'function' && pauseActive_()) return;
  var cfg = pecSuppressionConfig_(), props = PropertiesService.getScriptProperties(), auj = Utilities.formatDate(new Date(), 'Africa/Algiers', 'yyyy-MM-dd'), h = Number(Utilities.formatDate(new Date(), 'Africa/Algiers', 'H'));
  if (!pecSuppressionDue_(cfg, h, auj, props.getProperty('PEC_SUPPR_DERNIER'))) return;
  var f = pecGlobale_('pecw_effacerToutWeb'); if (typeof f !== 'function') return;
  var r = f(); props.setProperty('PEC_SUPPR_DERNIER', auj);
  try { var sh = cpmFeuille_('PecFichiers', PEC_FICHIERS_ENTETES_); if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1); } catch (e) { /* liste déjà vide */ }
  Store.journal('pec_suppression_auto', 'auto', String(r && r.message || '').slice(0, 150));
}
/** Crée (ou retire) le déclencheur horaire selon le réglage ; appelée à l'enregistrement du réglage. */
function pecSuppressionAssurerDeclencheur_() {
  var cfg = pecSuppressionConfig_(), presents = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'pecSuppressionTick'; });
  if (!cfg.actif) { presents.forEach(function (t) { ScriptApp.deleteTrigger(t); }); return false; }
  if (presents.length === 1) return false;
  presents.forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('pecSuppressionTick').timeBased().everyHours(1).create(); return true;
}
if (typeof module !== 'undefined') module.exports = { pecCreateursDe_: pecCreateursDe_, pecLignesDe_: pecLignesDe_, pecSuppressionDue_: pecSuppressionDue_, pecIdsDe_: pecIdsDe_, pecEntrepriseOption_: pecEntrepriseOption_, pecOptionsPourPortee_: pecOptionsPourPortee_, pecIdsDeLiens_: pecIdsDeLiens_, PEC_APPELS_: PEC_APPELS_ };

/** À lancer UNE FOIS dans l'éditeur Apps Script (▶ Exécuter) après activation de GATEWAY_SCOPES_PEC : fait demander les autorisations Docs et Drive. */
function autoriserPriseEnCharge() {
  DriveApp.getFileById(PEC_SS_ID).getName();
  DocumentApp.openById(PECW_TEMPLATE_PEC_ID).getName();
  PropertiesService.getScriptProperties().setProperty('PEC_PORTAIL_PRET', '1');   // à partir de maintenant la carte du catalogue ouvre la page du portail
  Logger.log('Autorisations Docs et Drive accordées. Quota d\'e-mails restant : ' + MailApp.getRemainingDailyQuota());
}
