/**
 * Badges prestataires (module « badges ») : liste des personnes, entreprises et contrats, historique des badges imprimés.
 *  - entreprises + n° de contrat : lus dans le Suivi CPM (colonnes « Attribué à » et « N° de contrat »), comme pour les autorisations d'accès ;
 *  - noms + fonctions : lus dans « Enquêtes administratives » (un onglet par prestataire) — le fichier doit être un VRAI Google Sheets
 *    (un .xlsx n'est pas lisible : Fichier ▸ Enregistrer en Google Sheets, puis propriété de script BADGES_ENQUETES_ID = nouvel identifiant) ;
 *  - corrections et ajouts manuels : onglets « BadgesPersonnes » et « BadgesEntreprises » (la source n'est jamais modifiée) ;
 *  - numéros et historique : onglet « BadgesHistorique » (un badge = un numéro par an, réimpression = même numéro).
 * Droits (module badges) : 1 = voir, 2 = modifier et imprimer, 3 = tout.
 * Le moteur (numérotation, lecture des Enquêtes) est partagé avec le site : badges/badges.js, copié en BadgesMoteur.gs au déploiement.
 */
var BADGES_ENQUETES_DEFAUT_ = '1EQMsT8IeOF9ky9eOx7S3jXoq7jmcikjyVVuwryf0Npo'; // « التحقيقات الادارية » (Google Sheets converti ; la propriété BADGES_ENQUETES_ID, si elle existe, passe avant)
var BADGES_ENT_P_ = ['id', 'nom', 'prenom', 'fonction', 'entreprise', 'contrat', 'structure', 'nomAr', 'prenomAr', 'supprime', 'photo', 'maj'];
var BADGES_ENT_E_ = ['nom', 'contrats', 'supprime', 'maj', 'alias'];
var BADGES_ENT_H_ = ['date', 'ref', 'n', 'annee', 'cle', 'nom', 'prenom', 'fonction', 'entreprise', 'structure', 'contrat', 'imprime_par'];
var BADGES_MOTS_VIDES_ = { sarl: 1, eurl: 1, spa: 1, sas: 1, snc: 1, ets: 1, etb: 1, etbe: 1, unite: 1, groupe: 1, cie: 1, de: 1, du: 1, des: 1, et: 1, la: 1, le: 1, location: 1, entreprise: 1, societe: 1, corp: 1, algerie: 1, algeria: 1 };

// ---------- logique pure (testée en Node) ----------
function badgesJetons_(s) { return Badges.norm(s).split(' ').filter(function (t) { return t && !BADGES_MOTS_VIDES_[t]; }); }
/** Entreprise de la liste CPM qui correspond le mieux au nom lu dans les Enquêtes (au moins la moitié des mots, un mot significatif commun), sinon ''. */
function badgesAppariement_(nom, noms) {
  var a = badgesJetons_(nom), meilleur = '', score = 0;
  if (!a.length) return '';
  noms.forEach(function (n) {
    var b = badgesJetons_(n); if (!b.length) return;
    var commun = a.filter(function (t) { return b.indexOf(t) >= 0 || b.some(function (u) { return badgesProche_(t, u) || (t.length >= 4 && u.length >= 4 && (u.indexOf(t) === 0 || t.indexOf(u) === 0)); }); }).length;
    var s = commun / Math.max(a.length, b.length);
    if (commun >= Math.min(a.length, b.length) && s > score) { score = s; meilleur = n; } // l'un des deux noms est inclus dans l'autre (ZATOUT TAYEB ≠ ZATOUT ABDENCER)
  });
  return meilleur;
}
/** Deux mots de 5 lettres ou plus qui ne diffèrent que d'une lettre (MHENNI / MEHENNI) sont considérés comme le même. */
function badgesProche_(a, b) {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  var i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  var c = a.length > b.length ? a : b, d = a.length > b.length ? b : a;
  return c.slice(i + 1) === d.slice(i);
}
function badgesHash_(s) { var h = 5381, i; s = String(s); for (i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }

/** Entreprises et contrats depuis les enregistrements CPM (cpmEnregistrements_). */
function badgesEntreprisesCpm_(enr) {
  var par = {}, ordre = [];
  enr.ordre.forEach(function (k) {
    var d = enr.dossiers[k], nom = Badges.vide(d.attribue_a); if (!nom) return;
    var cle = Badges.norm(nom); if (!par[cle]) { par[cle] = { nom: nom, contrats: [] }; ordre.push(cle); }
    var num = Badges.vide(d.n_contrat), actif = Badges.norm(d.statut).indexOf('execution') >= 0; // « Contrat en exécution »
    var deja = par[cle].contrats.filter(function (c) { return c.numero === num; })[0];
    if (num && !deja) par[cle].contrats.push({ numero: num, intitule: Badges.vide(d.intitule), actif: actif });
    else if (deja && actif) deja.actif = true;
  });
  return ordre.map(function (c) { return par[c]; });
}
/** Contrat porté par un onglet normalisé « ENTREPRISE · 60.INFRA.26 » (repris tel que dans le CPM si connu) ; '' pour un ancien nom d'onglet. */
function badgesContratOnglet_(onglet, contrats) {
  var p = String(onglet || '').split(' · '); if (p.length < 2) return '';
  var c = p.slice(1).join(' · ').trim(), k = Badges.norm(c).replace(/ /g, '');
  var connu = (contrats || []).filter(function (x) { return Badges.norm(x.numero).replace(/ /g, '') === k; })[0];
  return connu ? connu.numero : c;
}
/** Assemble : Enquêtes (un résultat par onglet) + entreprises CPM + corrections manuelles. */
function badgesFusion_(onglets, entCpm, surP, surE) {
  var entreprises = entCpm.map(function (e) { return { nom: e.nom, contrats: e.contrats.slice(), source: 'cpm' }; });
  var cpmNoms = entreprises.map(function (e) { return e.nom; });
  var aliasDe = {}; (surE || []).forEach(function (r) { if (r.alias && String(r.supprime) !== '1') aliasDe[Badges.norm(r.nom)] = String(r.alias); });
  var personnes = [], i;
  onglets.forEach(function (o) {
    if (!o.personnes.length) return;
    var nom = badgesAppariement_(o.entreprise, cpmNoms) || badgesAppariement_(o.onglet, cpmNoms) || o.entreprise;
    var al = aliasDe[Badges.norm(nom)] || aliasDe[Badges.norm(o.entreprise)]; if (al) nom = al; // rattachement décidé à la main
    if (!entreprises.some(function (e) { return Badges.norm(e.nom) === Badges.norm(nom); })) entreprises.push({ nom: nom, contrats: [], source: 'enquetes' });
    var contratOnglet = badgesContratOnglet_(o.onglet, (entreprises.filter(function (e) { return Badges.norm(e.nom) === Badges.norm(nom); })[0] || { contrats: [] }).contrats);
    o.personnes.forEach(function (p) {
      personnes.push({ id: 'e' + badgesHash_(o.onglet + '|' + Badges.cle({ nom: p.nom, prenom: p.prenom, entreprise: '' })), nom: p.nom, prenom: p.prenom, fonction: p.fonction, entreprise: nom, contrat: contratOnglet, structure: p.structure || '', nomAr: p.nomAr, prenomAr: p.prenomAr, verifier: !!p.verifier, source: 'enquetes', onglet: o.onglet });
    });
  });
  // corrections d'entreprises
  var sE = {}; (surE || []).forEach(function (r) { if (!r.alias) sE[Badges.norm(r.nom)] = r; });
  entreprises = entreprises.filter(function (e) { var r = sE[Badges.norm(e.nom)]; return !(r && String(r.supprime) === '1'); }).map(function (e) { var r = sE[Badges.norm(e.nom)]; if (r) { try { e.contrats = JSON.parse(r.contrats || '[]'); } catch (x) { /* ligne illisible : ignorée */ } } return e; });
  (surE || []).forEach(function (r) { if (!r.alias && String(r.supprime) !== '1' && !entreprises.some(function (e) { return Badges.norm(e.nom) === Badges.norm(r.nom); })) { var c = []; try { c = JSON.parse(r.contrats || '[]'); } catch (x) { /* ignoré */ } entreprises.push({ nom: r.nom, contrats: c, source: 'manuel' }); } });
  // un seul contrat connu : repris d'office
  personnes.forEach(function (p) { var e = entreprises.filter(function (x) { return Badges.norm(x.nom) === Badges.norm(p.entreprise); })[0]; if (e && e.contrats.length === 1) p.contrat = e.contrats[0].numero; });
  // corrections de personnes
  var parId = {}; personnes.forEach(function (p, k) { parId[p.id] = k; });
  var cache = []; (surP || []).forEach(function (r) {
    var o = { id: String(r.id), nom: r.nom, prenom: r.prenom, fonction: r.fonction, entreprise: r.entreprise, contrat: r.contrat, structure: r.structure, nomAr: r.nomAr, prenomAr: r.prenomAr, photo: r.photo || '', verifier: false };
    if (parId[o.id] !== undefined) { if (String(r.supprime) === '1') cache.push(o.id); else { var b = personnes[parId[o.id]]; o.source = b.source; o.onglet = b.onglet; personnes[parId[o.id]] = o; } }
    else if (String(r.supprime) !== '1') { o.source = 'manuel'; personnes.push(o); }
  });
  personnes = personnes.filter(function (p) { return cache.indexOf(p.id) < 0; });
  return { personnes: personnes, entreprises: entreprises };
}
function badgesLignes_(rows, entetes) { return rows.slice(1).filter(function (r) { return String(r[0]) !== ''; }).map(function (r) { var o = {}; entetes.forEach(function (c, i) { o[c] = r[i] == null ? '' : String(r[i]); }); return o; }); }

/** Pur : numéros + lignes d'historique à ajouter (nouvelles attributions, et une ligne par réimpression). */
function badgesAttribuerEtNoter_(hist, items, annee, cfg, par, jour) {
  var r = Badges.attribuer(hist, items, annee, cfg), lignes = [], vus = {};
  r.items.forEach(function (it) {
    var k = it.n + '|' + Badges.cle(it); if (vus[k]) return; vus[k] = 1;
    lignes.push({ date: jour, ref: it.ref, n: it.n, annee: it.annee, cle: Badges.cle(it), nom: it.nom, prenom: it.prenom, fonction: it.fonction, entreprise: it.entreprise, structure: it.structure || cfg.structure, contrat: it.contrat, imprime_par: par });
  });
  return { items: r.items, lignes: lignes };
}

// ---------- accès aux feuilles ----------
function badgesEnquetes_() {
  var id = PropertiesService.getScriptProperties().getProperty('BADGES_ENQUETES_ID') || BADGES_ENQUETES_DEFAUT_, ss;
  try { ss = SpreadsheetApp.openById(id); }
  catch (e) { throw new Error('Le fichier « Enquêtes administratives » n\'est pas lisible par la passerelle : il doit être un Google Sheets (Fichier ▸ Enregistrer en Google Sheets si c\'est un .xlsx) appartenant ou partagé au compte du secrétariat, puis son identifiant va dans la propriété de script BADGES_ENQUETES_ID.'); }
  return ss.getSheets().map(function (sh) { return Badges.analyserEnquetes(sh.getDataRange().getDisplayValues(), sh.getName()); });
}
function badgesCharger_() {
  var avert = [], onglets = [], entCpm = [];
  var cache = CacheService.getScriptCache(), vu = cache.get('BADGES_SRC');
  if (vu) { try { var o = JSON.parse(vu); onglets = o.onglets; entCpm = o.entCpm; avert = o.avert; } catch (e) { vu = null; } }
  if (!vu) {
    try { entCpm = badgesEntreprisesCpm_(cpmEnregistrements_(lignesSource_('cpm'))); } catch (e) { avert.push('Suivi CPM : ' + e.message); }
    try { onglets = badgesEnquetes_(); } catch (e) { avert.push(e.message); }
    try { var txt = JSON.stringify({ onglets: onglets, entCpm: entCpm, avert: avert }); if (txt.length < 95000) cache.put('BADGES_SRC', txt, 300); } catch (e) { /* trop gros : pas de cache */ }
  }
  var surP = badgesLignes_(cpmFeuille_('BadgesPersonnes', BADGES_ENT_P_).getDataRange().getValues(), BADGES_ENT_P_);
  var surE = badgesLignes_(cpmFeuille_('BadgesEntreprises', BADGES_ENT_E_).getDataRange().getValues(), BADGES_ENT_E_);
  var f = badgesFusion_(onglets, entCpm, surP, surE); f.avertissements = avert; return f;
}
function badgesHistorique_() {
  return badgesLignes_(cpmFeuille_('BadgesHistorique', BADGES_ENT_H_).getDataRange().getValues(), BADGES_ENT_H_).map(function (h) { h.n = Number(h.n); h.annee = Number(h.annee); return h; });
}
/** Entreprises d'un compte prestataire (liste de noms) ; null = aucune restriction (tout autre rôle). Pur : testé en Node. */
function badgesPortee_(u) {
  if (!u || Droits.roleCanon(u.role) !== 'prestataire') return null;
  return String(u.portee || '').split(/[;\n]+/).map(function (x) { return Badges.norm(x); }).filter(Boolean);
}
function badgesDansPortee_(portee, entreprise) { return portee === null || portee.indexOf(Badges.norm(entreprise)) !== -1; }
function badgesExigerPortee_(portee, entreprise) { if (!badgesDansPortee_(portee, entreprise)) throw Object.assign(new Error('Cette entreprise ne fait pas partie de vos contrats'), { code: 'DROITS' }); }
function badgesDroit_(req, min) {
  var u = Auth.userFromToken(req.token);
  if ((acces_(u).badges || 0) < min) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  return u;
}
function badgesCfg_(c) {
  c = c || {};
  return Badges.config({ base: String(c.base || '').slice(0, 80) || undefined, formatNumero: String(c.formatNumero || '').slice(0, 80) || undefined, chiffres: Number(c.chiffres) > 0 && Number(c.chiffres) < 8 ? Number(c.chiffres) : undefined, numeroDepart: Number(c.numeroDepart) > 0 ? Number(c.numeroDepart) : undefined, structure: String(c.structure || '').slice(0, 60) || undefined });
}

function badgesSaisieCharge_(req) {
  var ent = Badges.vide(req.entreprise), ctr = Badges.vide(req.contrat), tit = Badges.vide(req.intitule);
  if (!ent) throw new Error('Indiquez l\'entreprise.');
  var gens = (Array.isArray(req.personnes) ? req.personnes : []).slice(0, 60).map(function (p) { var o = { nom: Badges.majNom(p.nom).slice(0, 200), prenom: Badges.capPrenom(p.prenom).slice(0, 200), fonction: Badges.vide(p.fonction).slice(0, 200) }; ['structure', 'nomAr', 'prenomAr', 'naissance', 'lieu', 'pere', 'mere', 'adresse', 'embauche', 'nin', 'acte', 'tel'].forEach(function (k) { o[k] = Badges.vide(p[k]).slice(0, 200); }); return o; }).filter(function (p) { return p.nom; });
  return { prestataire: [ctr, ent, tit].join(' - '), personnes: gens, ignorerEnquetes: Array.isArray(req.ignorer) ? req.ignorer.map(String) : [], entreprise: ent, wilaya: Badges.vide(req.wilaya).slice(0, 60) };
}
/** Fonctions déjà inscrites dans les Enquêtes (toutes entreprises), de la plus fréquente à la moins fréquente ; la graphie la plus courante est gardée. Pur : testé en Node. */
function badgesFonctions_(index) {
  var par = {};
  (index || []).forEach(function (p) {
    var f = Badges.vide(p.fonction); if (!f || f === '—' || f === '-') return;
    var k = Badges.norm(f); if (!k) return;
    var e = par[k] || (par[k] = { n: 0, graphies: {} }); e.n += 1; e.graphies[f] = (e.graphies[f] || 0) + 1;
  });
  return Object.keys(par).map(function (k) {
    var g = par[k].graphies, best = Object.keys(g).sort(function (a, b) { return g[b] - g[a] || a.localeCompare(b); })[0];
    return { f: best, n: par[k].n };
  }).sort(function (a, b) { return b.n - a.n || a.f.localeCompare(b.f, 'fr'); }).slice(0, 500).map(function (x) { return x.f; });
}
// Pas de module.exports global sur ce fichier (comme Modifications.gs/Organigramme.gs) : le reste (accès aux
// feuilles, actions) est entièrement impure côté Apps Script. Export additif de la seule logique pure
// ci-dessus, pour la passerelle locale (local/gateway/lib/badges.js), qui réécrit le reste à la main.
if (typeof module !== 'undefined' && module.exports) module.exports = {
  badgesFusion_: badgesFusion_, badgesLignes_: badgesLignes_, badgesAttribuerEtNoter_: badgesAttribuerEtNoter_,
  badgesEntreprisesCpm_: badgesEntreprisesCpm_, badgesContratOnglet_: badgesContratOnglet_, badgesAppariement_: badgesAppariement_,
  badgesPortee_: badgesPortee_, badgesDansPortee_: badgesDansPortee_, badgesExigerPortee_: badgesExigerPortee_,
  badgesCfg_: badgesCfg_, badgesSaisieCharge_: badgesSaisieCharge_, badgesFonctions_: badgesFonctions_, badgesVider_: badgesVider_
};
// ---------- actions ----------
function badgesDonnees_(req) {
  var u = badgesDroit_(req, 1);
  if (req.force) CacheService.getScriptCache().remove('BADGES_SRC'); // « Actualiser les sources » : relire tout de suite les Enquêtes et le suivi CPM
  var f = badgesCharger_(), portee = badgesPortee_(u);
  if (portee) { // prestataire : seulement ses entreprises
    f.personnes = f.personnes.filter(function (p) { return badgesDansPortee_(portee, p.entreprise); });
    f.entreprises = f.entreprises.filter(function (e) { return badgesDansPortee_(portee, e.nom); });
  }
  return { personnes: f.personnes, entreprises: f.entreprises, historique: badgesHistorique_().filter(function (h) { return badgesDansPortee_(portee, h.entreprise); }), portee: portee ? true : false, utilisateur: u.nom || u.email, avertissements: f.avertissements, niveau: acces_(u).badges || 0 };
}
/**
 * Saisie d'entreprises hors suivi CPM (ex. chef DSP sécurité) : les personnes sont ajoutées aux Enquêtes administratives (onglet « ENTREPRISE · contrat »).
 * Le code d'injection est celui de Prises en charge : apps-script/prise-en-charge/Enquetes.gs, copié ici au déploiement (EnquetesPartage.gs).
 */
/** Recherche pendant la frappe : personnes des Enquêtes dont le nom commence par le texte (même moteur que Prises en charge). */
function badgesEnquetesChercher_(req) {
  badgesDroit_(req, 2);
  var r = rechercherPersonnes(String(req.texte || '').slice(0, 80));
  if (!r.ok) throw new Error(r.message || 'Recherche impossible');
  return { personnes: r.personnes };
}
function badgesEnquetesFonctions_(req) {
  badgesDroit_(req, 2);
  return { fonctions: badgesFonctions_(enqIndexCache_()) };
}
function badgesEnquetesVerifier_(req) {
  badgesDroit_(req, 2);
  var f = badgesSaisieCharge_(req), r = verifierEnquetes(f);
  if (!r.ok) throw new Error(r.message || 'Vérification impossible');
  return { deja: r.deja };
}
function badgesEnquetesSaisir_(req) {
  var u = badgesDroit_(req, 2), f = badgesSaisieCharge_(req);
  badgesExigerPortee_(badgesPortee_(u), f.entreprise);
  if (!f.personnes.length) throw new Error('Aucune personne à ajouter.');
  var r = injecterEnquetes_(f);
  CacheService.getScriptCache().remove('BADGES_SRC');
  return { ajoutes: r.ajoutes, existants: r.existants, crees: r.crees, resume: enqResume_(r), par: u.email || u.nom || '' };
}
/** Fiche complète d'une personne des Enquêtes (lue à la demande, jamais dans la liste) : { ligne, champs: { naissance, lieu, pere, mere, adresse, embauche, nin, acte, tel, nomAr, prenomAr, fonction, structure } }. */
var BADGES_FICHE_ = [['naissance', 'naiss'], ['lieu', 'lieu'], ['pere', 'pere'], ['mere', 'mere'], ['adresse', 'adresse'], ['embauche', 'embauche'], ['nin', 'nin'], ['acte', 'acte'], ['tel', 'tel'], ['nomAr', 'nomAr'], ['prenomAr', 'prenomAr'], ['fonction', 'fonction'], ['structure', 'structure']];
function badgesLigneEnquete_(req) {
  var sh = enqClasseur_().getSheetByName(String(req.onglet || ''));
  if (!sh) throw new Error('Onglet introuvable dans les Enquêtes : ' + req.onglet);
  var lignes = sh.getDataRange().getDisplayValues(), col = Badges.colonnesEnquetes(lignes);
  if (!col || col.fr < 0) throw new Error('Onglet illisible : ' + req.onglet);
  var voulu = badgesVider_(req.nom) + ' ' + badgesVider_(req.prenom);
  for (var i = col.h + 1; i < lignes.length; i += 1) { var fr = Badges.vide((lignes[i] || [])[col.fr]); if (fr && enqMemePersonne_(voulu, fr)) return { sh: sh, lignes: lignes, col: col, i: i }; }
  throw new Error('Personne introuvable dans l\'onglet « ' + req.onglet + ' »');
}
/** Export : le contenu d'un onglet des Enquêtes tel qu'il est affiché (titres, en-têtes, personnes), pour en faire un fichier Excel. Lecture seule. */
function badgesEnquetesExport_(req) {
  badgesDroit_(req, 2);
  var sh = enqClasseur_().getSheetByName(String(req.onglet || ''));
  if (!sh) throw new Error('Onglet introuvable dans les Enquêtes : ' + req.onglet);
  var l = sh.getDataRange().getDisplayValues(), col = Badges.colonnesEnquetes(l), fin = l.length;
  if (col) { while (fin > col.h + 1 && !Badges.vide((l[fin - 1] || [])[col.fr])) fin -= 1; } // sans les lignes vides du bas
  return { onglet: sh.getName(), lignes: l.slice(0, Math.min(fin, 1500)) };
}
function badgesFiche_(req) {
  badgesDroit_(req, 2);
  var f = badgesLigneEnquete_(req), champs = {};
  BADGES_FICHE_.forEach(function (c) { var x = f.col[c[1]]; champs[c[0]] = x >= 0 ? Badges.vide((f.lignes[f.i] || [])[x]) : ''; });
  return { ligne: f.i + 1, champs: champs, colonnes: BADGES_FICHE_.filter(function (c) { return f.col[c[1]] >= 0; }).map(function (c) { return c[0]; }) };
}
/** Renseigne les informations manquantes d'une personne dans les Enquêtes : jamais d'effacement (une valeur vide est ignorée). */
function badgesFicheMaj_(req) {
  badgesDroit_(req, 2);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var f = badgesLigneEnquete_(req), ch = req.champs || {}, ecrits = [];
    BADGES_FICHE_.forEach(function (c) {
      var v = badgesVider_(ch[c[0]]); if (!v) return;
      var x = f.col[c[1]];
      if (x < 0 && c[0] === 'structure') x = enqColonne_(f.sh, f.lignes, f.col.h, /^الهيكل|structure/i, 'الهيكل — Structure');
      if (x < 0) return; // colonne absente de cet onglet : rien n'est inventé
      var cell = f.sh.getRange(f.i + 1, x + 1); if (Badges.vide(cell.getDisplayValue()) === v) return;
      cell.setNumberFormat('@').setValue(v); ecrits.push(c[0]);
    });
    CacheService.getScriptCache().remove('BADGES_SRC');
    return { ecrits: ecrits, ligne: f.i + 1 };
  } finally { lock.releaseLock(); }
}
/** Classement des photos : dossier « Photos badges » à côté du fichier Enquêtes, un sous-dossier par entreprise. Facultatif : sans droit sur Drive, la photo reste simplement dans Badges. */
function badgesPhotoArchiver_(req) {
  badgesDroit_(req, 2);
  try {
    var m = /^data:image\/jpeg;base64,(.+)$/.exec(String(req.photo || '')); if (!m) return { ok: false, message: 'photo invalide' };
    var parent = DriveApp.getFileById(enqClasseur_().getId()).getParents().next();
    var it = parent.getFoldersByName('Photos badges'), racine = it.hasNext() ? it.next() : parent.createFolder('Photos badges');
    var ent = badgesVider_(req.entreprise).replace(/[\\/:*?"<>|]+/g, '-') || 'Sans entreprise';
    var it2 = racine.getFoldersByName(ent), dossier = it2.hasNext() ? it2.next() : racine.createFolder(ent);
    var nom = (badgesVider_(req.nom).toUpperCase() + ' ' + badgesVider_(req.prenom)).trim().replace(/[\\/:*?"<>|]+/g, '-') + '.jpg';
    var ex = dossier.getFilesByName(nom); while (ex.hasNext()) ex.next().setTrashed(true);
    dossier.createFile(Utilities.newBlob(Utilities.base64Decode(m[1]), 'image/jpeg', nom));
    return { ok: true, dossier: 'Photos badges/' + ent };
  } catch (e) { return { ok: false, message: e.message }; }
}
function badgesVider_(s) { return Badges.vide(s).slice(0, 200); }
function badgesPersonnesSauver_(req) {
  var up = badgesDroit_(req, 2), portee = badgesPortee_(up);
  if (portee) {
    var connus = {}; badgesCharger_().personnes.forEach(function (p) { connus[p.id] = p.entreprise; });
    (req.personnes || []).forEach(function (p) { if (p) { badgesExigerPortee_(portee, p.entreprise); if (p.id && connus[p.id] !== undefined) badgesExigerPortee_(portee, connus[p.id]); } });
    (req.supprimer || []).forEach(function (id) { if (connus[id] === undefined || !badgesDansPortee_(portee, connus[id])) throw Object.assign(new Error('Cette personne ne fait pas partie de vos contrats'), { code: 'DROITS' }); });
  }
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = cpmFeuille_('BadgesPersonnes', BADGES_ENT_P_), rows = sh.getDataRange().getValues(), pos = {};
    rows.forEach(function (r, i) { if (i) pos[String(r[0])] = i + 1; });
    var maj = new Date().toISOString(), ajout = [];
    function ligne(p, suppr) { return BADGES_ENT_P_.map(function (c) { if (c === 'supprime') return suppr ? '1' : ''; if (c === 'maj') return maj; if (c === 'id') return String(p.id).slice(0, 40); if (c === 'photo') { var ph = String(p.photo || ''); return ph.length < 45000 && /^data:image\//.test(ph) ? ph : ''; } return badgesVider_(p[c]); }); }
    (req.personnes || []).slice(0, 800).forEach(function (p) { if (!p || !p.id) return; var l = ligne(p, false); if (pos[p.id]) sh.getRange(pos[p.id], 1, 1, l.length).setValues([l]); else { ajout.push(l); pos[p.id] = -1; } });
    (req.supprimer || []).slice(0, 800).forEach(function (id) { var l = ligne({ id: id }, true); if (pos[id] > 0) sh.getRange(pos[id], 1, 1, l.length).setValues([l]); else ajout.push(l); });
    if (ajout.length) sh.getRange(sh.getLastRow() + 1, 1, ajout.length, BADGES_ENT_P_.length).setValues(ajout);
    return { ok: true };
  } finally { lock.releaseLock(); }
}
function badgesEntreprisesSauver_(req) {
  var ue = badgesDroit_(req, 2), portee = badgesPortee_(ue);
  if (portee) {
    (req.entreprises || []).forEach(function (e) { if (e) badgesExigerPortee_(portee, e.nom); });
    (req.supprimer || []).forEach(function (n) { badgesExigerPortee_(portee, n); });
    (req.alias || []).forEach(function (a) { if (a) { badgesExigerPortee_(portee, a.de); badgesExigerPortee_(portee, a.vers); } });
  }
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = cpmFeuille_('BadgesEntreprises', BADGES_ENT_E_), rows = sh.getDataRange().getValues(), pos = {};
    rows.forEach(function (r, i) { if (i) pos[Badges.norm(r[0])] = i + 1; });
    var maj = new Date().toISOString(), ajout = [];
    function ecrire(nom, contrats, suppr, alias) {
      var l = [badgesVider_(nom), JSON.stringify((contrats || []).slice(0, 40).map(function (c) { return { numero: badgesVider_(c.numero), intitule: badgesVider_(c.intitule) }; })), suppr ? '1' : '', maj, alias ? badgesVider_(alias) : ''], k = Badges.norm(nom);
      if (pos[k] > 0) sh.getRange(pos[k], 1, 1, l.length).setValues([l]); else { ajout.push(l); pos[k] = -1; }
    }
    (req.entreprises || []).slice(0, 300).forEach(function (e) { if (e && e.nom) ecrire(e.nom, e.contrats, false); });
    (req.supprimer || []).slice(0, 300).forEach(function (n) { ecrire(n, [], true); });
    (req.alias || []).slice(0, 100).forEach(function (a) { if (a && a.de && a.vers) { ecrire(a.de, [], false, a.vers); } });
    if (ajout.length) sh.getRange(sh.getLastRow() + 1, 1, ajout.length, BADGES_ENT_E_.length).setValues(ajout);
    CacheService.getScriptCache().remove('BADGES_SRC');
    return { ok: true };
  } finally { lock.releaseLock(); }
}
/** Attribue les numéros (même personne + même entreprise = même numéro dans l'année) et enregistre CHAQUE impression dans l'historique. */
function badgesNumeroter_(req) {
  var u = badgesDroit_(req, 2), cfg = badgesCfg_(req.cfg), portee = badgesPortee_(u), annee = Number(req.annee) || new Date().getFullYear();
  var items = (req.items || []).slice(0, 500).map(function (p) { return { nom: badgesVider_(p.nom), prenom: badgesVider_(p.prenom), fonction: badgesVider_(p.fonction), entreprise: badgesVider_(p.entreprise), contrat: badgesVider_(p.contrat), structure: badgesVider_(p.structure), n: p.n && req.reimpression ? Number(p.n) : undefined, id: p.id, nomAr: badgesVider_(p.nomAr), prenomAr: badgesVider_(p.prenomAr) }; });
  items.forEach(function (it) { badgesExigerPortee_(portee, it.entreprise); });
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = cpmFeuille_('BadgesHistorique', BADGES_ENT_H_), hist = badgesHistorique_(), r = badgesAttribuerEtNoter_(hist, items, annee, cfg, u.nom || u.email, Utilities.formatDate(new Date(), 'Africa/Algiers', 'yyyy-MM-dd'));
    if (r.lignes.length) sh.getRange(sh.getLastRow() + 1, 1, r.lignes.length, BADGES_ENT_H_.length).setValues(r.lignes.map(function (l) { return BADGES_ENT_H_.map(function (c) { return l[c] == null ? '' : l[c]; }); }));
    return { items: r.items, historique: hist.concat(r.lignes) };
  } finally { lock.releaseLock(); }
}
/** À lancer depuis l'éditeur : vérifie que les deux sources sont lisibles (journal d'exécution). */
function badgesVerifierSources() {
  var f = badgesCharger_();
  Logger.log('Entreprises : ' + f.entreprises.length + ' — personnes : ' + f.personnes.length);
  (f.avertissements || []).forEach(function (a) { Logger.log('ATTENTION : ' + a); });
}
