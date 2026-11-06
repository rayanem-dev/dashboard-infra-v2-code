/**
 * Inventaire par exercice (page inventaire.html) : un exercice (2026…) est chargé par un administrateur, puis TOUT LE MONDE saisit « trouvé + nouvel emplacement » ;
 * l'administrateur (désigné dans Paramètres) et le secrétariat corrigent, sauvegardent, suppriment, rechargent l'exercice. À la clôture, une injection écrit les emplacements
 * retrouvés dans le fichier global amortissable de la division (Google Sheets chargé dans Paramètres).
 * Stockage : un document JSON par ligne (onglets InvArticles, InvPositions, InvHisto) + InvExercices. Le moteur de calcul (positions, fusions, historique) reste celui de js/inventaire-moteur.js, côté page.
 * Partie PURE (testée en Node : test/inventaire.test.js) puis les actions de la passerelle.
 */
var Inventaire = (function () {
  function sans(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function invCle(s) { return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function propre(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  var CHAMPS_SAISIE = { position: 1, nonTrouve: 1, maj: 1 };
  /** Administrateur de l'inventaire : le secrétariat, ou une adresse désignée dans Paramètres (liste d'e-mails). */
  function estAdmin(email, roleCanon, adresses) {
    if (roleCanon === 'secretariat') return true;
    var m = String(email || '').toLowerCase(); return !!m && (adresses || []).some(function (a) { return String(a.email || a).toLowerCase() === m; });
  }
  /**
   * Contrôle une saisie ordinaire (non administrateur) : seuls la position et le statut « non trouvé » d'articles déjà présents changent,
   * l'historique ne fait que s'allonger, les positions ne font que s'ajouter. etat = { articles: {k: obj} } actuel ; ch = { articles, positions, histo }. Retourne '' si correct, sinon le motif.
   */
  function verifierSaisie(etat, ch) {
    var arts = (etat && etat.articles) || {}, k;
    for (k in (ch.articles || {})) {
      var n = ch.articles[k], a = arts[k]; if (!a) return 'Article inconnu : ' + k; if (!n) return 'Suppression d\'article refusée';
      for (var c in n) if (!CHAMPS_SAISIE[c] && JSON.stringify(n[c]) !== JSON.stringify(a[c])) return 'Seules la position et le statut « trouvé » peuvent être saisis (champ « ' + c + ' »)';
      for (c in a) if (!CHAMPS_SAISIE[c] && !(c in n)) return 'Seules la position et le statut « trouvé » peuvent être saisis (champ « ' + c + ' »)';
    }
    for (k in (ch.positions || {})) if (!ch.positions[k]) return 'Suppression de position refusée';
    return '';
  }
  /** Colonnes du fichier global : ligne d'en-tête (12 premières lignes) contenant une colonne « inventaire » et une colonne position / emplacement. */
  function reperer(valeurs) {
    for (var i = 0; i < Math.min(12, valeurs.length); i += 1) {
      var inv = -1, pos = -1; (valeurs[i] || []).forEach(function (c, j) {
        var t = sans(c).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); if (!t) return;
        if (inv < 0 && /(^| )(n |no |numero )?inv(entaire)?( |$)|n inv/.test(t)) inv = j;
        if (pos < 0 && /position|emplacement|localisation/.test(t)) pos = j;
      });
      if (inv >= 0 && pos >= 0 && inv !== pos) return { entete: i, inv: inv, pos: pos };
    }
    return null;
  }
  function jjmmaaaa(iso) { var s = String(iso || '').slice(0, 10); return s.length === 10 ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : ''; }
  /**
   * Prépare l'injection : pour chaque article de l'exercice, retrouve sa ligne dans le fichier global (numéro d'inventaire).
   *  - trouvé (plus de « non trouvé AAAA ») : la position est écrite si elle diffère, la colonne « Inventaire AAAA » dit « Trouvé le … » ;
   *  - non trouvé : la position n'est pas touchée, la colonne dit « Non trouvé » ;
   *  - absent du fichier global : listé, jamais ajouté.
   * Retourne { colonnes, maj: [{ ligne (1-based), de, vers }], marques: [{ ligne, texte }], absents: [inv], trouves, nonTrouves, identiques } ou { erreur }.
   */
  function planInjection(valeurs, articles, annee) {
    var c = reperer(valeurs); if (!c) return { erreur: 'Fichier global : colonnes « N° Inv » et « Position » (ou Emplacement) introuvables dans les 12 premières lignes.' };
    var parInv = {}; for (var i = c.entete + 1; i < valeurs.length; i += 1) { var k = invCle((valeurs[i] || [])[c.inv]); if (k && !parInv[k]) parInv[k] = i; }
    var r = { colonnes: c, maj: [], marques: [], absents: [], trouves: 0, nonTrouves: 0, identiques: 0 };
    Object.keys(articles || {}).sort().forEach(function (key) {
      var a = articles[key], i = parInv[invCle(a.inv)];
      if (i === undefined) { r.absents.push(a.inv); return; }
      var nt = a.nonTrouve && a.nonTrouve[annee];
      if (nt) { r.nonTrouves += 1; r.marques.push({ ligne: i + 1, texte: 'Non trouvé' }); return; }
      r.trouves += 1;
      var avant = propre((valeurs[i] || [])[c.pos]), vers = propre(a.position);
      r.marques.push({ ligne: i + 1, texte: 'Trouvé' + (a.maj ? ' le ' + jjmmaaaa(a.maj) : '') });
      if (vers && vers !== avant) r.maj.push({ ligne: i + 1, de: avant, vers: vers }); else r.identiques += 1;
    });
    return r;
  }
  /** Point de situation d'un exercice : articles à retrouver (non trouvés + déjà retrouvés), retrouvés, restants, % et retrouvés ce jour (date AAAA-MM-JJ). */
  function situation(articles, histo, annee, date) {
    var ret = {}, global = {}, ceJour = 0;
    (histo || []).forEach(function (h) {
      if (!h) return;
      if (h.source === 'Article retrouvé' && !h.annule) { ret[invCle(h.inv)] = 1; if (String(h.date || '').slice(0, 10) === date) ceJour += 1; }
      else if (/^Import positions/i.test(String(h.source || '')) && h.motif === 'Article créé') global[invCle(h.inv)] = 1;   // article venu du fichier global, jamais dans la liste des écarts
    });
    // Un article de l'exercice est « à retrouver » tant qu'il porte « non trouvé AAAA » ; une fois ce statut levé (même à la MÊME position, sans ligne d'historique) il est trouvé.
    // Seuls les articles arrivés par un import du fichier global (jamais marqués non trouvés) restent en dehors du décompte.
    var total = 0, trouves = 0;
    Object.keys(articles || {}).forEach(function (k) {
      var a = articles[k], c = invCle(a.inv), nt = a.nonTrouve && a.nonTrouve[annee];
      if (nt) total += 1; else if (ret[c] || !global[c]) { total += 1; trouves += 1; }
    });
    return { annee: annee, total: total, trouves: trouves, restants: total - trouves, pct: total ? Math.round(1000 * trouves / total) / 10 : 0, ce_jour: ceJour };
  }
  /**
   * Stats d'animation de l'accueil (à partir de l'historique des « Article retrouvé » non annulés) : retrouvés par jour sur 14 jours, meilleur jour, rythme des 7 derniers jours,
   * fin estimée à ce rythme et podium des 3 personnes qui ont le plus retrouvé. date = AAAA-MM-JJ du jour ; restants = articles encore à retrouver.
   */
  function stats(histo, date, restants, nbJours, nbPodium) {
    var jours = {}, par = {}, ajouter = function (d, n) { var t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n)); return t.toISOString().slice(0, 10); };
    (histo || []).forEach(function (h) {
      if (!h || h.annule || h.source !== 'Article retrouvé') return;
      var d = String(h.date || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      jours[d] = (jours[d] || 0) + 1; var p = String(h.par || '').trim(); if (p) par[p] = (par[p] || 0) + 1;
    });
    var serie = [], i, somme7 = 0, meilleur = null;
    var NJ = nbJours || 14;
    for (i = NJ - 1; i >= 0; i -= 1) { var dj = ajouter(date, -i), n = jours[dj] || 0; serie.push(n); if (i <= 6) somme7 += n; }
    Object.keys(jours).forEach(function (d) { if (!meilleur || jours[d] > meilleur.n || (jours[d] === meilleur.n && d > meilleur.date)) meilleur = { date: d, n: jours[d] }; });
    var rythme = Math.round(somme7 / 7 * 10) / 10, fin = '';
    if (rythme > 0 && restants > 0) fin = ajouter(date, Math.ceil(restants / rythme));
    var podium = Object.keys(par).map(function (k) { return { nom: k, n: par[k] }; }).sort(function (a, b) { return b.n - a.n || a.nom.localeCompare(b.nom); }).slice(0, nbPodium || 3);
    return { serie: serie, meilleur: meilleur, rythme: rythme, fin: fin, podium: podium };
  }
  return { stats: stats, situation: situation, estAdmin: estAdmin, verifierSaisie: verifierSaisie, reperer: reperer, planInjection: planInjection, invCle: invCle };
})();
if (typeof module !== 'undefined') module.exports = Inventaire;

// ---------- passerelle ----------
var INV_ENT_ = { exercices: ['annee', 'statut', 'cree_par', 'cree_le', 'cloture_le', 'injecte_le', 'injecte_par', 'note'], articles: ['annee', 'cle', 'json', 'maj_le'], positions: ['annee', 'cle', 'json', 'maj_le'], histo: ['annee', 'cle', 'json', 'maj_le'], photos: ['annee', 'cle', 'file_id', 'par', 'le'] };
var INV_ONGLETS_ = { exercices: 'InvExercices', articles: 'InvArticles', positions: 'InvPositions', histo: 'InvHisto', photos: 'InvPhotos' };
function invFeuille_(t) { return cpmFeuille_(INV_ONGLETS_[t], INV_ENT_[t]); }
function invUtilisateur_(req) {
  var u = Auth.userFromToken(req.token); if (badgesPortee_(u) !== null) throw Object.assign(new Error('L\'inventaire n\'est pas ouvert aux comptes prestataires'), { code: 'DROITS' });
  return { u: u, admin: Inventaire.estAdmin(u.email, Droits.roleCanon(u.role), parametreAdresses_('inventaire.administrateurs')) };
}
function invAdmin_(req) { var c = invUtilisateur_(req); if (!c.admin) throw Object.assign(new Error('Réservé à l\'administrateur de l\'inventaire et au secrétariat'), { code: 'DROITS' }); return c; }
function invAnnee_(v) { var a = String(v == null ? '' : v).trim(); if (!/^20\d\d$/.test(a)) throw new Error('Exercice : une année (ex. 2026)'); return a; }
function invExercices_() {
  var v = invFeuille_('exercices').getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i += 1) if (v[i][0]) out.push({ ligne: i + 1, annee: String(v[i][0]), statut: String(v[i][1] || 'ouvert'), cree_par: String(v[i][2] || ''), cree_le: String(v[i][3] || ''), cloture_le: String(v[i][4] || ''), injecte_le: String(v[i][5] || ''), injecte_par: String(v[i][6] || ''), note: String(v[i][7] || '') });
  return out;
}
function invExercice_(annee) { var e = invExercices_().filter(function (x) { return x.annee === annee; })[0]; if (!e) throw new Error('Exercice ' + annee + ' introuvable'); return e; }
/** Documents d'un exercice : { cle: ligne JSON } dans l'ordre d'écriture. */
function invDocs_(t, annee) {
  var v = invFeuille_(t).getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i += 1) if (String(v[i][0]) === annee) { var o; try { o = JSON.parse(String(v[i][2])); } catch (e) { continue; } out.push({ cle: String(v[i][1]), obj: o }); }
  return out;
}
function invEtat_(annee) {
  var etat = { v: 1, articles: {}, positions: {}, historique: [] };
  invDocs_('articles', annee).forEach(function (d) { etat.articles[d.cle] = d.obj; });
  invDocs_('positions', annee).forEach(function (d) { etat.positions[d.cle] = d.obj; });
  invDocs_('histo', annee).forEach(function (d) { etat.historique.push(d.obj); });
  return etat;
}
/** Applique des créations / remplacements (`ups` = { cle: objet }) et des suppressions (`sup` = [cle]) à un type de documents d'un exercice. */
function invAppliquerDocs_(t, annee, ups, sup) {
  var cles = Object.keys(ups || {}), supprimer = sup || [];
  if (!cles.length && !supprimer.length) return 0;
  var sh = invFeuille_(t), v = sh.getDataRange().getValues(), maintenant = new Date().toISOString(), index = {};
  for (var i = 1; i < v.length; i += 1) if (String(v[i][0]) === annee) index[String(v[i][1])] = i;
  var ligne = function (k) { var j = JSON.stringify(ups[k]); if (j.length > 45000) throw new Error('Document trop volumineux : ' + k); return [annee, k, j, maintenant]; };
  if (supprimer.length || cles.length > 60) {   // réécriture complète de l'onglet (rare : import, restauration, suppression)
    var del = {}; supprimer.forEach(function (k) { del[k] = 1; });
    var garde = [v[0]].concat(v.slice(1).filter(function (r) { return !(String(r[0]) === annee && (del[String(r[1])] || ups[String(r[1])] !== undefined)); }));
    var anciens = v.slice(1).filter(function (r) { return String(r[0]) === annee && !del[String(r[1])] && ups[String(r[1])] === undefined; });
    var neufs = cles.map(ligne), tout = garde.concat(neufs); void anciens;
    sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 4).clearContent();
    if (tout.length > 1) { var rg = sh.getRange(2, 1, tout.length - 1, 4); rg.setNumberFormat('@'); rg.setValues(tout.slice(1).map(function (r) { return [r[0], r[1], r[2], r[3]]; })); }
    return cles.length + supprimer.length;
  }
  var ajout = [];
  cles.forEach(function (k) { var l = ligne(k); if (index[k] !== undefined) { var r = sh.getRange(index[k] + 1, 1, 1, 4); r.setNumberFormat('@'); r.setValues([l]); } else ajout.push(l); });
  if (ajout.length) { var r2 = sh.getRange(sh.getLastRow() + 1, 1, ajout.length, 4); r2.setNumberFormat('@'); r2.setValues(ajout); }
  return cles.length;
}
function invExercicesLire_(req) {
  var c = invUtilisateur_(req), ex = invExercices_(), cnt = {};
  var v = invFeuille_('articles').getDataRange().getDisplayValues(); for (var i = 1; i < v.length; i += 1) cnt[v[i][0]] = (cnt[v[i][0]] || 0) + 1;
  return { admin: c.admin, exercices: ex.map(function (e) { return { annee: e.annee, statut: e.statut, cree_par: e.cree_par, cree_le: e.cree_le, cloture_le: e.cloture_le, injecte_le: e.injecte_le, injecte_par: e.injecte_par, articles: cnt[e.annee] || 0 }; }).sort(function (a, b) { return b.annee.localeCompare(a.annee); }) };
}
function invLire_(req) {
  var c = invUtilisateur_(req), annee = invAnnee_(req.annee), e = invExercice_(annee);
  var ph = invPhotos_(annee), photos = {}; Object.keys(ph).forEach(function (k) { photos[k] = { par: ph[k].par, le: ph[k].le }; });
  return { admin: c.admin, exercice: { annee: e.annee, statut: e.statut, injecte_le: e.injecte_le }, etat: invEtat_(annee), photos: photos };
}
function invCreer_(req) {
  var c = invAdmin_(req), annee = invAnnee_(req.annee), lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    if (invExercices_().some(function (x) { return x.annee === annee; })) throw new Error('L\'exercice ' + annee + ' existe déjà : supprimez-le d\'abord ou rechargez-le.');
    var rg = invFeuille_('exercices'); var r = rg.getRange(rg.getLastRow() + 1, 1, 1, 8); r.setNumberFormat('@'); r.setValues([[annee, 'ouvert', Annuaire.nomAffichable(c.u.nom, c.u.email), new Date().toISOString(), '', '', '', '']]);
    Store.journal('inv_creer', c.u.email, annee);
  } finally { lock.releaseLock(); }
  return invExercicesLire_(req);
}
/** Écriture : toute personne connectée sur un exercice ouvert (saisie contrôlée), l'administrateur sans limite (et sur un exercice clos). req = { annee, articles: {cle: obj|null}, positions: {nom: obj|null}, histo: [entrées], vider?: true }. */
function invEcrire_(req) {
  var c = invUtilisateur_(req), annee = invAnnee_(req.annee), lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var e = invExercice_(annee), arts = req.articles || {}, pos = req.positions || {}, histo = Array.isArray(req.histo) ? req.histo : [];
    if (!c.admin) {
      if (e.statut !== 'ouvert') throw new Error('Cet exercice est clôturé : seule la correction par l\'administrateur est possible.');
      var actuel = { articles: {} }; Object.keys(arts).forEach(function (k) { var d = invDocs_('articles', annee).filter(function (x) { return x.cle === k; })[0]; if (d) actuel.articles[k] = d.obj; });
      var motif = Inventaire.verifierSaisie(actuel, { articles: arts, positions: pos, histo: histo }); if (motif) throw Object.assign(new Error(motif), { code: 'DROITS' });
      if (histo.some(function (h) { return h.annule; })) throw Object.assign(new Error('Annuler un changement est réservé à l\'administrateur'), { code: 'DROITS' });
      if (Object.keys(arts).length > 50) throw new Error('Saisie trop volumineuse');
    }
    if (req.vider === true) { if (!c.admin) throw Object.assign(new Error('Réservé à l\'administrateur'), { code: 'DROITS' }); ['articles', 'positions', 'histo'].forEach(function (t) { invAppliquerDocs_(t, annee, {}, invDocs_(t, annee).map(function (d) { return d.cle; })); }); }
    var supA = [], upA = {}; Object.keys(arts).forEach(function (k) { if (arts[k] === null) supA.push(k); else upA[k] = arts[k]; });
    var supP = [], upP = {}; Object.keys(pos).forEach(function (k) { if (pos[k] === null) supP.push(k); else upP[k] = pos[k]; });
    var qui = Annuaire.nomAffichable(c.u.nom, c.u.email), connus = {}; invDocs_('histo', annee).forEach(function (d) { connus[d.cle] = 1; });
    var upH = {}; histo.forEach(function (h) { if (h && h.id) { if (!connus[String(h.id)]) h.par = qui; upH[String(h.id)] = h; } });   // l'auteur est posé par le serveur, jamais par la page
    var n = invAppliquerDocs_('articles', annee, upA, supA) + invAppliquerDocs_('positions', annee, upP, supP) + invAppliquerDocs_('histo', annee, upH, []);
    if (c.admin && (supA.length || req.vider)) Store.journal('inv_admin', c.u.email, annee + ' : ' + (req.vider ? 'exercice vidé, ' : '') + supA.length + ' article(s) retiré(s), ' + Object.keys(upA).length + ' écrit(s)');
    else Store.journal('inv_saisie', c.u.email, annee + ' : ' + Object.keys(upA).length + ' article(s)');
    return { ok: true, ecrits: n };
  } finally { lock.releaseLock(); }
}
function invSupprimer_(req) {
  var c = invAdmin_(req), annee = invAnnee_(req.annee), lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var e = invExercice_(annee); if (String(req.confirmer) !== annee) throw new Error('Confirmation : retapez l\'année de l\'exercice');
    ['articles', 'positions', 'histo'].forEach(function (t) { invAppliquerDocs_(t, annee, {}, invDocs_(t, annee).map(function (d) { return d.cle; })); });
    invPhotosVider_(annee);
    invFeuille_('exercices').deleteRow(e.ligne); Store.journal('inv_supprimer', c.u.email, annee);
  } finally { lock.releaseLock(); }
  return invExercicesLire_(req);
}
function invCloturer_(req) {
  var c = invAdmin_(req), annee = invAnnee_(req.annee), e = invExercice_(annee), rouvrir = req.rouvrir === true, sh = invFeuille_('exercices');
  sh.getRange(e.ligne, 2).setNumberFormat('@').setValue(rouvrir ? 'ouvert' : 'cloture'); sh.getRange(e.ligne, 5).setNumberFormat('@').setValue(rouvrir ? '' : new Date().toISOString());
  Store.journal(rouvrir ? 'inv_rouvrir' : 'inv_cloturer', c.u.email, annee); return invExercicesLire_(req);
}
// ----- fichier global amortissable (chargé dans Paramètres, écrit à l'injection)
function invGlobalEtat_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('INV_GLOBAL_ID') || '';
  if (!id) return { charge: false };
  var url = ''; try { url = SpreadsheetApp.openById(id).getUrl(); } catch (e) { return { charge: false, erreur: 'Le fichier global n\'est plus accessible : rechargez-le.' }; }
  return { charge: true, url: url, nom: p.getProperty('INV_GLOBAL_NOM') || '', charge_le: p.getProperty('INV_GLOBAL_LE') || '', charge_par: p.getProperty('INV_GLOBAL_PAR') || '' };
}
function invGlobalLire_(req) { invAdmin_(req); return invGlobalEtat_(); }
/** Reçoit le contenu d'un Excel lu par la page ({ nom, feuilles: [{ nom, lignes }] }) et en fait un Google Sheets (le précédent reste dans le Drive). Chargement en une fois ou par morceaux (req.suite = id de la création en cours). */
function invGlobalCharger_(req) {
  var c = invAdmin_(req), f = Array.isArray(req.feuilles) ? req.feuilles : [];
  if (!f.length) throw new Error('Fichier vide');
  var p = PropertiesService.getScriptProperties(), ss;
  if (req.suite) { ss = SpreadsheetApp.openById(String(req.suite)); if (p.getProperty('INV_GLOBAL_ENCOURS') !== String(req.suite)) throw new Error('Chargement non reconnu'); }
  else { ss = SpreadsheetApp.create('Fichier global amortissable — ' + String(req.nom || '').slice(0, 60) + ' — chargé le ' + Utilities.formatDate(new Date(), 'Africa/Algiers', 'dd-MM-yyyy HH:mm')); p.setProperty('INV_GLOBAL_ENCOURS', ss.getId()); }
  f.forEach(function (feu) {
    var nom = String(feu.nom || 'Feuille').slice(0, 90).replace(/[\[\]*?:\/\\]/g, ' '), sh = ss.getSheetByName(nom) || (ss.getSheets().length === 1 && ss.getSheets()[0].getLastRow() === 0 && !req.suite ? ss.getSheets()[0].setName(nom) : ss.insertSheet(nom));
    var l = (feu.lignes || []).map(function (r) { return r.map(function (x) { return typeof x === 'string' && /^[=+@-]/.test(x) && !/^-?\d+([.,]\d+)?$/.test(x) ? "'" + x : x; }); });
    var larg = l.reduce(function (m, r) { return Math.max(m, r.length); }, 0); if (!l.length || !larg) return;
    l = l.map(function (r) { while (r.length < larg) r.push(''); return r; });
    var debut = Number(feu.debut) || 0; if (sh.getMaxColumns() < larg) sh.insertColumnsAfter(sh.getMaxColumns(), larg - sh.getMaxColumns()); if (sh.getMaxRows() < debut + l.length) sh.insertRowsAfter(sh.getMaxRows(), debut + l.length - sh.getMaxRows());
    sh.getRange(debut + 1, 1, l.length, larg).setValues(l);
  });
  if (req.fin === true) {
    p.setProperty('INV_GLOBAL_ID', ss.getId()); p.setProperty('INV_GLOBAL_NOM', String(req.nom || '').slice(0, 100)); p.setProperty('INV_GLOBAL_LE', new Date().toISOString()); p.setProperty('INV_GLOBAL_PAR', Annuaire.nomAffichable(c.u.nom, c.u.email)); p.deleteProperty('INV_GLOBAL_ENCOURS');
    Store.journal('inv_global_charge', c.u.email, String(req.nom || '').slice(0, 100));
  }
  return Object.assign({ suite: ss.getId() }, req.fin === true ? invGlobalEtat_() : {});
}
/** Injection : req.essai = true → seulement le plan (aucune écriture). Sinon sauvegarde du fichier global, puis écriture des positions et de la colonne « Inventaire AAAA ». */
function invInjecter_(req) {
  var c = invAdmin_(req), annee = invAnnee_(req.annee), e = invExercice_(annee), g = invGlobalEtat_();
  if (!g.charge) throw new Error('Aucun fichier global : chargez-le d\'abord dans Paramètres (onglet Fichiers).');
  var id = PropertiesService.getScriptProperties().getProperty('INV_GLOBAL_ID'), ss = SpreadsheetApp.openById(id), articles = invEtat_(annee).articles, bilan = [];
  var lock = LockService.getScriptLock(); lock.waitLock(60000);
  try {
    var feuille = null, plan = null;
    ss.getSheets().forEach(function (sh) { if (plan && !plan.erreur) return; var p = Inventaire.planInjection(sh.getDataRange().getValues(), articles, annee); if (!plan || !p.erreur) { plan = p; feuille = sh; } });
    if (!plan || plan.erreur) throw new Error(plan ? plan.erreur : 'Fichier global vide');
    var resume = { feuille: feuille.getName(), trouves: plan.trouves, nonTrouves: plan.nonTrouves, positions_a_mettre_a_jour: plan.maj.length, identiques: plan.identiques, absents: plan.absents.length, absents_liste: plan.absents.slice(0, 50), exemples: plan.maj.slice(0, 15) };
    if (req.essai === true) return { essai: true, resume: resume };
    if (e.statut === 'ouvert' && req.forcer !== true) throw new Error('Clôturez d\'abord l\'exercice (plus personne ne saisit) avant d\'injecter.');
    var copie = DriveApp.getFileById(id).makeCopy('Sauvegarde avant injection ' + annee + ' — ' + Utilities.formatDate(new Date(), 'Africa/Algiers', 'dd-MM-yyyy HH:mm'));
    var col = plan.colonnes, entete = 'Inventaire ' + annee, h = feuille.getRange(col.entete + 1, 1, 1, feuille.getLastColumn()).getValues()[0], cInv = -1;
    h.forEach(function (x, j) { if (String(x).trim() === entete) cInv = j; });
    if (cInv < 0) { cInv = feuille.getLastColumn(); feuille.getRange(col.entete + 1, cInv).copyTo(feuille.getRange(col.entete + 1, cInv + 1), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false); feuille.getRange(col.entete + 1, cInv + 1).setValue(entete); }
    plan.maj.forEach(function (m) { feuille.getRange(m.ligne, col.pos + 1).setValue(m.vers); });
    plan.marques.forEach(function (m) { feuille.getRange(m.ligne, cInv + 1).setValue(m.texte); });
    var sh = invFeuille_('exercices'); sh.getRange(e.ligne, 6, 1, 2).setNumberFormat('@').setValues([[new Date().toISOString(), Annuaire.nomAffichable(c.u.nom, c.u.email)]]);
    Store.journal('inv_injecter', c.u.email, annee + ' : ' + plan.maj.length + ' position(s), ' + plan.marques.length + ' marque(s), sauvegarde ' + copie.getUrl());
    return { essai: false, resume: resume, sauvegarde: copie.getUrl(), url: g.url };
  } finally { lock.releaseLock(); }
}

/** Point de situation de l'exercice en cours (le plus récent encore ouvert) pour le rapport journalier consolidé ; null si aucun exercice ouvert, sans article, ou option coupée. Ne bloque jamais le consolidé. */
function invSituation_(date, option, detail) {
  try {
    if (!optionActive_(option || 'inventaire.rapport')) return null;
    var ouverts = invExercices_().filter(function (e) { return e.statut === 'ouvert'; }).sort(function (a, b) { return b.annee.localeCompare(a.annee); }); if (!ouverts.length) return null;
    var annee = ouverts[0].annee, etat = invEtat_(annee), r = Inventaire.situation(etat.articles, etat.historique, annee, date);
    if (!r.total) return null; r.responsable = parametre_('inventaire.responsable');
    if (option === 'inventaire.accueil' && optionActive_('inventaire.accueil_stats')) r.stats = detail ? Inventaire.stats(etat.historique, date, r.restants, 60, 15) : Inventaire.stats(etat.historique, date, r.restants);
    return r;
  } catch (e) { return null; }
}

/** Point de situation affiché sur l'accueil du portail pour TOUS les comptes (hors prestataires) tant qu'un exercice est ouvert : apparaît tout seul à l'ouverture d'un exercice, disparaît à sa clôture. Option « inventaire.accueil » dans Paramètres. Gardé 90 s en cache. */
function invSituationAccueil_(u, detail) {
  try {
    if (badgesPortee_(u) !== null) return null;
    if (detail) return invSituation_(Dates.today(), 'inventaire.accueil', true);
    var cache = CacheService.getScriptCache(), j = Dates.today(), k = 'INV_SIT_ACC_' + j, c = cache.get(k);
    if (c !== null && c !== undefined) return c === '0' ? null : JSON.parse(c);
    var r = invSituation_(j, 'inventaire.accueil'); cache.put(k, r ? JSON.stringify(r) : '0', 90); return r;
  } catch (e) { return null; }
}

// ----- photos des articles trouvés (facultatives) : une photo JPEG réduite par article, dans le Drive du portail (dossier « Inventaire — photos / AAAA »)
var INV_PHOTO_MAX_ = 900000;
function invPhotos_(annee) {
  var v = invFeuille_('photos').getDataRange().getValues(), out = {};
  for (var i = 1; i < v.length; i += 1) if (String(v[i][0]) === annee) out[String(v[i][1])] = { ligne: i + 1, file_id: String(v[i][2]), par: String(v[i][3] || ''), le: String(v[i][4] || '') };
  return out;
}
function invDossierPhotos_(annee) {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('INV_PHOTOS_ID'), racine = null;
  if (id) { try { racine = DriveApp.getFolderById(id); } catch (e) { racine = null; } }
  if (!racine) { racine = DriveApp.createFolder('Inventaire — photos'); p.setProperty('INV_PHOTOS_ID', racine.getId()); }
  var it = racine.getFoldersByName(annee); return it.hasNext() ? it.next() : racine.createFolder(annee);
}
function invPhotoEnvoyer_(req) {
  var c = invUtilisateur_(req), annee = invAnnee_(req.annee), e = invExercice_(annee);
  if (!c.admin && e.statut !== 'ouvert') throw new Error('Cet exercice est clôturé : plus de photo possible.');
  var cle = Inventaire.invCle(req.inv), art = invDocs_('articles', annee).filter(function (d) { return d.cle === cle; })[0]; if (!art) throw new Error('Article inconnu');
  var data = String(req.data || ''); if (!/^[A-Za-z0-9+\/=]+$/.test(data) || data.length > INV_PHOTO_MAX_) throw new Error('Photo invalide ou trop lourde (réduisez-la)');
  var octets = Utilities.base64Decode(data); if (octets.length < 100 || octets[0] !== -1 || octets[1] !== -40) throw new Error('Seules les photos JPEG sont acceptées');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = invFeuille_('photos'), ex = invPhotos_(annee)[cle];
    if (ex) { try { DriveApp.getFileById(ex.file_id).setTrashed(true); } catch (x) { /* déjà supprimée */ } sh.deleteRow(ex.ligne); }
    var f = invDossierPhotos_(annee).createFile(Utilities.newBlob(octets, 'image/jpeg', annee + '_' + cle + '.jpg')), par = Annuaire.nomAffichable(c.u.nom, c.u.email), now = new Date().toISOString();
    var r = sh.getRange(sh.getLastRow() + 1, 1, 1, 5); r.setNumberFormat('@'); r.setValues([[annee, cle, f.getId(), par, now]]);
    Store.journal('inv_photo', c.u.email, annee + ' ' + cle);
    return { ok: true, par: par, le: now };
  } finally { lock.releaseLock(); }
}
function invPhotoLire_(req) {
  invUtilisateur_(req); var annee = invAnnee_(req.annee), p = invPhotos_(annee)[Inventaire.invCle(req.inv)];
  if (!p) return { photo: false };
  var f = DriveApp.getFileById(p.file_id); return { photo: true, data: Utilities.base64Encode(f.getBlob().getBytes()), par: p.par, le: p.le };
}
function invPhotoSuppr_(req) {
  var c = invAdmin_(req), annee = invAnnee_(req.annee), cle = Inventaire.invCle(req.inv), p = invPhotos_(annee)[cle]; if (!p) return { ok: true };
  try { DriveApp.getFileById(p.file_id).setTrashed(true); } catch (x) { /* déjà supprimée */ }
  invFeuille_('photos').deleteRow(p.ligne); Store.journal('inv_photo_suppr', c.u.email, annee + ' ' + cle); return { ok: true };
}
function invPhotosVider_(annee) {
  var ph = invPhotos_(annee), sh = invFeuille_('photos'), lignes = [];
  Object.keys(ph).forEach(function (k) { try { DriveApp.getFileById(ph[k].file_id).setTrashed(true); } catch (x) { /* déjà supprimée */ } lignes.push(ph[k].ligne); });
  lignes.sort(function (a, b) { return b - a; }).forEach(function (n) { sh.deleteRow(n); });
}
