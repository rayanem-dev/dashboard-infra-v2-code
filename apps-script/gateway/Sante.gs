/**
 * SANTÉ du site (page sante.html, module Administration, niveau 3 « Sécurité & Accès ») : vue globale de ce qui tourne, de ce qui pèse, de ce qui a été oublié,
 * et un bouton d'optimisation de tout ce qui peut l'être sans risque.
 *  - sante_etat { section } : classeur | declencheurs | drive | drive_dossier | sources | quotas  (une section par appel : chacune reste rapide) ;
 *  - sante_optimiser { actions, simulation, jours_journal } : journal (purge des lignes anciennes), grille (lignes et colonnes vides du classeur), declencheurs (doublons et orphelins), cache ;
 *  - sante_drive_purger { dossier_id, jours, simulation, confirme } : met à la corbeille (récupérable 30 jours) les fichiers d'un dossier plus anciens que N jours.
 * Rien n'est supprimé sans simulation préalable côté page, jamais de document de l'utilisateur sans confirmation explicite, la corbeille Drive n'est jamais vidée.
 * Le contrôle du SITE (poids, scripts, appels sans route, collisions) est produit à la publication par outils/sante-site.js et lu par la page (sante-site.json).
 * Partie PURE (testée en Node : test/sante.test.js) puis les actions de la passerelle.
 */
var Sante = (function () {
  var LIMITE_CELLULES = 10000000, SEUIL_ONGLET = 500000, MARGE_LIGNES = 200, MARGE_COLONNES = 5, COLONNES_MIN = 26, JOURNAL_JOURS = 180, TOLERANCE_VIDE = 100;   // marges larges : le code écrit parfois dans une colonne ou des lignes pas encore utilisées, et certains onglets ont un format « texte » sur toute la grille
  function nombre(n) { return Number(n) || 0; }
  /** infos = [{ nom, lignes (utilisées), maxLignes, colonnes (utilisées), maxColonnes }] → onglets avec cellules, cellules vides inutiles, drapeaux. */
  function onglets(infos) {
    var total = 0, videsTotal = 0;
    var l = (infos || []).map(function (o) {
      var cel = nombre(o.maxLignes) * nombre(o.maxColonnes), utiles = Math.max(nombre(o.lignes), 1) * Math.max(nombre(o.colonnes), 1);
      var gardeL = Math.min(nombre(o.maxLignes), nombre(o.lignes) + MARGE_LIGNES), gardeC = Math.min(nombre(o.maxColonnes), Math.max(nombre(o.colonnes) + MARGE_COLONNES, COLONNES_MIN));
      var vides = Math.max(0, cel - gardeL * gardeC);
      total += cel; videsTotal += vides;
      return { nom: o.nom, lignes: nombre(o.lignes), colonnes: nombre(o.colonnes), cellules: cel, utiles: utiles, vides: vides, gros: cel >= SEUIL_ONGLET,
               optimisable: nombre(o.maxLignes) - nombre(o.lignes) > MARGE_LIGNES + TOLERANCE_VIDE || nombre(o.maxColonnes) > Math.max(nombre(o.colonnes) + MARGE_COLONNES, COLONNES_MIN) };
    }).sort(function (a, b) { return b.cellules - a.cellules; });
    return { onglets: l, cellules: total, part: total / LIMITE_CELLULES, vides: videsTotal, limite: LIMITE_CELLULES };
  }
  /** liste = [{ fn, type }], existe(fn) → bool. Doublons : même fonction et même type plus d'une fois ; orphelins : la fonction n'existe plus. */
  function declencheurs(liste, existe) {
    var vus = {}, doublons = [], orphelins = [];
    (liste || []).forEach(function (t, i) {
      var k = t.fn + '|' + t.type; t.i = i;
      if (!existe(t.fn)) orphelins.push(t); else if (vus[k]) doublons.push(t); else vus[k] = 1;
    });
    return { total: (liste || []).length, doublons: doublons, orphelins: orphelins, limite: 20 };
  }
  /** Nombre de lignes à supprimer en tête du journal : celles dont la date (1re colonne) est plus ancienne que `jours` ; s'arrête à la première ligne récente ou illisible (l'ordre n'est jamais supposé). */
  function planJournal(dates, jours, auj) {
    var limite = new Date(auj.getTime() - nombre(jours || JOURNAL_JOURS) * 864e5), n = 0;
    for (var i = 0; i < dates.length; i += 1) {
      var d = dates[i];
      if (!(Object.prototype.toString.call(d) === '[object Date]') || isNaN(d.getTime()) || d >= limite) break;
      n += 1;
    }
    return { aSupprimer: n, total: dates.length, limite: limite };
  }
  /** Note globale : 'ok' | 'attention' | 'probleme' à partir de compteurs { erreurs, avertissements }. */
  function niveau(c) { return c.erreurs > 0 ? 'probleme' : c.avertissements > 0 ? 'attention' : 'ok'; }
  return { onglets: onglets, declencheurs: declencheurs, planJournal: planJournal, niveau: niveau, JOURNAL_JOURS: JOURNAL_JOURS, MARGE_LIGNES: MARGE_LIGNES, MARGE_COLONNES: MARGE_COLONNES, COLONNES_MIN: COLONNES_MIN, TOLERANCE_VIDE: TOLERANCE_VIDE };
})();

// ---------- actions de la passerelle ----------
var SANTE_ONGLETS_JOURNAL_ = ['Journal', 'Journal_PEC'];

function santeAdmin_(req) { return admin_(req); }
function santeChrono_() { var t0 = Date.now(); return function (ms) { return Date.now() - t0 > ms; }; }

function santeOngletsDe_(ss) {
  return ss.getSheets().map(function (s) { return { nom: s.getName(), lignes: s.getLastRow(), maxLignes: s.getMaxRows(), colonnes: s.getLastColumn(), maxColonnes: s.getMaxColumns() }; });
}
function santeDossiersConnus_() {
  var p = PropertiesService.getScriptProperties(), out = [];
  function parId(libelle, cle) { var id = p.getProperty(cle); if (id) { try { var d = DriveApp.getFolderById(id); if (!d.isTrashed()) out.push({ libelle: libelle, id: id, nom: d.getName() }); } catch (e) { /* supprimé */ } } }
  function parNom(libelle, nom) { try { var it = DriveApp.getFoldersByName(nom); while (it.hasNext()) { var d = it.next(); if (!d.isTrashed()) { out.push({ libelle: libelle, id: d.getId(), nom: d.getName() }); break; } } } catch (e) { /* introuvable */ } }
  parId('Photos d\'inventaire', 'INV_PHOTOS_ID'); parId('Notes d\'intérim', 'NI_DOSSIER_ID'); parId('Fond de carte des puits (cache commun)', 'PUITS_TUILES_ID');
  parNom('Médias des rapports journaliers', typeof MEDIAS_RACINE_ !== 'undefined' ? MEDIAS_RACINE_ : 'Rapports journaliers – médias');
  parNom('Fiches d\'évaluation', typeof FICHES_DOSSIER_ !== 'undefined' ? FICHES_DOSSIER_ : 'Fiches d’évaluation');
  parNom('Bons de sortie matériel', 'Bons de sortie matériel'); parNom('Photos des badges', 'Photos badges');
  parNom('Commandes de pièces', 'Commandes de pièces'); parNom('Documents générés (prises en charge…)', 'output');
  var vus = {}; return out.filter(function (d) { if (vus[d.id]) return false; vus[d.id] = 1; return true; });
}

function santeEtat_(req) {
  santeAdmin_(req);
  var section = String(req.section || ''), db, i;
  if (section === 'classeur') {
    db = SpreadsheetApp.openById(prop_('DB_ID'));
    var o = Sante.onglets(santeOngletsDe_(db));
    var maj = ''; try { maj = DriveApp.getFileById(db.getId()).getLastUpdated().toISOString(); } catch (e) { /* ignoré */ }
    return { section: section, nom: db.getName(), onglets: o.onglets, cellules: o.cellules, part: o.part, vides: o.vides, limite: o.limite, maj: maj,
             journal: SANTE_ONGLETS_JOURNAL_.map(function (n) { var s = db.getSheetByName(n); return s ? { nom: n, lignes: Math.max(0, s.getLastRow() - 1) } : null; }).filter(Boolean) };
  }
  if (section === 'declencheurs') {
    var liste = ScriptApp.getProjectTriggers().map(function (t) { return { fn: t.getHandlerFunction(), type: String(t.getEventType()), source: String(t.getTriggerSource()) }; });
    var r = Sante.declencheurs(liste, function (fn) { try { return typeof this[fn] === 'function' || eval('typeof ' + fn) === 'function'; } catch (e) { return false; } });
    return { section: section, total: r.total, limite: r.limite, doublons: r.doublons, orphelins: r.orphelins, liste: liste };
  }
  if (section === 'drive') {
    var racine = DriveApp.getRootFolder(), connus = santeDossiersConnus_(), idsConnus = {}, inconnus = [], gros = [];
    connus.forEach(function (d) { idsConnus[d.id] = 1; });
    var it = racine.getFolders(), n = 0;
    while (it.hasNext() && n < 300) { var f = it.next(); n += 1; if (!idsConnus[f.getId()]) inconnus.push({ id: f.getId(), nom: f.getName(), maj: f.getLastUpdated().toISOString(), url: f.getUrl() }); }
    var fi = racine.getFiles(), m = 0;
    while (fi.hasNext() && m < 300) { var x = fi.next(); m += 1; if (x.getSize() >= 5 * 1048576) gros.push({ id: x.getId(), nom: x.getName(), taille: x.getSize(), maj: x.getLastUpdated().toISOString(), url: x.getUrl() }); }
    var corbeille = 0, tailleCorbeille = 0, tc = DriveApp.getTrashedFiles();
    while (tc.hasNext() && corbeille < 500) { tailleCorbeille += tc.next().getSize(); corbeille += 1; }
    return { section: section, connus: connus, inconnus: inconnus, gros: gros, utilise: DriveApp.getStorageUsed(), limite: DriveApp.getStorageLimit(), corbeille: { n: corbeille, taille: tailleCorbeille, partiel: corbeille >= 500 } };
  }
  if (section === 'drive_dossier') {
    var dossier; try { dossier = DriveApp.getFolderById(String(req.id || '')); } catch (e) { throw new Error('Dossier introuvable'); }
    var fin = santeChrono_(), pile = [dossier], nb = 0, taille = 0, plusAncien = null, top = [], partiel = false;
    while (pile.length && !partiel) {
      var cur = pile.pop(), sub = cur.getFolders(), fs = cur.getFiles();
      while (sub.hasNext()) pile.push(sub.next());
      while (fs.hasNext()) {
        var fic = fs.next(), t = fic.getSize(), c = fic.getDateCreated(); nb += 1; taille += t;
        if (!plusAncien || c < plusAncien) plusAncien = c;
        if (top.length < 5 || t > top[top.length - 1].taille) { top.push({ nom: fic.getName(), taille: t }); top.sort(function (a, b) { return b.taille - a.taille; }); top = top.slice(0, 5); }
        if (fin(22000)) { partiel = true; break; }
      }
    }
    return { section: section, id: req.id, nom: dossier.getName(), fichiers: nb, taille: taille, plusAncien: plusAncien ? plusAncien.toISOString() : '', plusGros: top, partiel: partiel };
  }
  if (section === 'sources') {
    var res = [], liste2 = Object.keys(SOURCES_).map(function (k) { return { cle: k, id: SOURCES_[k].fichier, libelle: SOURCES_[k].libelle }; });
    try { liste2.push({ cle: 'orga', id: PropertiesService.getScriptProperties().getProperty('ORGA_ID') || ORGA_ID_DEFAUT, libelle: 'Organigramme (BDDORGA)' }); } catch (e) { /* ignoré */ }
    liste2.forEach(function (s) {
      try {
        var ss = SpreadsheetApp.openById(s.id), o2 = Sante.onglets(santeOngletsDe_(ss)), maj2 = '';
        try { maj2 = DriveApp.getFileById(s.id).getLastUpdated().toISOString(); } catch (e) { /* ignoré */ }
        res.push({ cle: s.cle, libelle: s.libelle, ok: true, cellules: o2.cellules, vides: o2.vides, onglets: o2.onglets.slice(0, 4), maj: maj2 });
      } catch (e) { res.push({ cle: s.cle, libelle: s.libelle, ok: false, erreur: 'Illisible par la passerelle (fichier supprimé, non partagé ou .xlsx à convertir)' }); }
    });
    return { section: section, sources: res };
  }
  if (section === 'quotas') {
    var props = PropertiesService.getScriptProperties().getProperties(), longueur = 0;
    Object.keys(props).forEach(function (k) { longueur += k.length + String(props[k]).length; });
    var mail = null; try { mail = MailApp.getRemainingDailyQuota(); } catch (e) { /* ignoré */ }
    return { section: section, mail_restant: mail, proprietes: Object.keys(props).length, proprietes_octets: longueur, proprietes_limite: 500000, fuseau: Session.getScriptTimeZone() };
  }
  throw new Error('Section inconnue');
}

function santeOptimiser_(req) {
  var u = santeAdmin_(req), actions = (req.actions && req.actions.length) ? req.actions : ['journal', 'grille', 'declencheurs', 'cache'], simulation = !!req.simulation;
  var jours = Math.max(30, Number(req.jours_journal) || Sante.JOURNAL_JOURS), lock = LockService.getScriptLock(), res = [];
  lock.waitLock(25000);
  try {
    var db = SpreadsheetApp.openById(prop_('DB_ID')), auj = new Date();
    if (actions.indexOf('journal') >= 0) SANTE_ONGLETS_JOURNAL_.forEach(function (nom) {
      var s = db.getSheetByName(nom); if (!s || s.getLastRow() < 2) return;
      var dates = s.getRange(2, 1, s.getLastRow() - 1, 1).getValues().map(function (r) { return r[0]; }), p = Sante.planJournal(dates, jours, auj);
      if (p.aSupprimer > 0 && !simulation) s.deleteRows(2, p.aSupprimer);
      res.push({ id: 'journal', titre: 'Journal « ' + nom + ' » : lignes de plus de ' + jours + ' jours', n: p.aSupprimer, fait: !simulation && p.aSupprimer > 0, detail: p.aSupprimer ? p.aSupprimer + ' ligne(s) sur ' + p.total : 'rien à purger' });
    });
    if (actions.indexOf('grille') >= 0) santeOngletsDe_(db).forEach(function (o) {
      var s = db.getSheetByName(o.nom), gain = 0, garde = Math.max(o.lignes + Sante.MARGE_LIGNES, s.getFrozenRows() + 1), gardeC = Math.max(o.colonnes + Sante.MARGE_COLONNES, Sante.COLONNES_MIN, s.getFrozenColumns() + 1);
      // lignes : on garde une large réserve sous les données ; colonnes : on ne retire que celles au-delà de la grille standard (Z) et de 5 colonnes de réserve
      if (o.maxLignes - garde > Sante.TOLERANCE_VIDE) { gain += (o.maxLignes - garde) * Math.min(o.maxColonnes, gardeC); if (!simulation) s.deleteRows(garde + 1, o.maxLignes - garde); }
      if (o.maxColonnes > gardeC) { gain += (o.maxColonnes - gardeC) * Math.min(o.maxLignes, garde); if (!simulation) s.deleteColumns(gardeC + 1, o.maxColonnes - gardeC); }
      if (gain > 0) res.push({ id: 'grille', titre: 'Onglet « ' + o.nom + ' » : lignes et colonnes vides', n: gain, fait: !simulation, detail: gain.toLocaleString('fr-FR') + ' cellule(s) vide(s) libérée(s)' });
    });
    if (actions.indexOf('declencheurs') >= 0) {
      var liste = ScriptApp.getProjectTriggers(), vus = {}, supprimes = 0, details = [];
      liste.forEach(function (t) {
        var fn = t.getHandlerFunction(), k = fn + '|' + t.getEventType(), existe = false;
        try { existe = eval('typeof ' + fn) === 'function'; } catch (e) { existe = false; }
        if (!existe || vus[k]) { supprimes += 1; details.push(fn + (existe ? ' (doublon)' : ' (fonction absente)')); if (!simulation) ScriptApp.deleteTrigger(t); } else vus[k] = 1;
      });
      res.push({ id: 'declencheurs', titre: 'Déclencheurs en double ou sans fonction', n: supprimes, fait: !simulation && supprimes > 0, detail: supprimes ? details.join(', ') : 'tout est en ordre' });
    }
    if (actions.indexOf('cache') >= 0) {
      var cles = ['TBL_Applications', 'TBL_Utilisateurs', 'TBL_Modules', 'TBL_DroitsRole', 'TBL_Exceptions', 'TBL_Roles'].concat(Object.keys(SOURCES_).map(function (k) { return 'CSV_' + k; }));
      if (!simulation) { try { CacheService.getScriptCache().removeAll(cles); } catch (e) { /* ignoré */ } }
      res.push({ id: 'cache', titre: 'Mémoire temporaire (cache)', n: cles.length, fait: !simulation, detail: 'les listes se rechargent à la prochaine visite' });
    }
    if (!simulation) Store.journal('sante_optimiser', u.email, res.filter(function (r) { return r.fait; }).map(function (r) { return r.id + ':' + r.n; }).join(' '));
    return { simulation: simulation, resultats: res };
  } finally { lock.releaseLock(); }
}

function santeDrivePurger_(req) {
  var u = santeAdmin_(req), jours = Math.max(30, Number(req.jours) || 365), simulation = !req.confirme || !!req.simulation, dossier;
  try { dossier = DriveApp.getFolderById(String(req.dossier_id || '')); } catch (e) { throw new Error('Dossier introuvable'); }
  var autorises = {}; santeDossiersConnus_().forEach(function (d) { autorises[d.id] = 1; });
  var parent = false, ps = dossier.getParents(); while (ps.hasNext()) if (ps.next().getId() === DriveApp.getRootFolder().getId()) parent = true;
  if (!autorises[dossier.getId()] && !parent) throw new Error('Ce dossier n\'est pas un dossier de l\'application : suppression refusée');
  var limite = new Date(Date.now() - jours * 864e5), fin = santeChrono_(), pile = [dossier], n = 0, taille = 0, partiel = false;
  while (pile.length && !partiel) {
    var cur = pile.pop(), sub = cur.getFolders(), fs = cur.getFiles();
    while (sub.hasNext()) pile.push(sub.next());
    while (fs.hasNext()) {
      var f = fs.next();
      if (f.getDateCreated() < limite) { n += 1; taille += f.getSize(); if (!simulation) f.setTrashed(true); }
      if (fin(22000)) { partiel = true; break; }
    }
  }
  if (!simulation) Store.journal('sante_drive_purger', u.email, dossier.getName() + ' : ' + n + ' fichier(s) de plus de ' + jours + ' jours');
  return { simulation: simulation, dossier: dossier.getName(), jours: jours, fichiers: n, taille: taille, partiel: partiel };
}

if (typeof module !== 'undefined') module.exports = Sante;
