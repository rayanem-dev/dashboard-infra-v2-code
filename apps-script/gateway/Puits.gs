/**
 * CARTE DES PUITS (page puits.html) : liste des puits (nom UWI, position, profondeur) gardée dans l'onglet « Puits » du classeur de la passerelle.
 * La position des puits est une donnée sensible : elle n'est JAMAIS dans le dépôt du site (public), seulement ici, servie après connexion.
 *  - puits_liste       : lecture (module « puits », niveau 1 : conducteurs des travaux, chefs de service…) ;
 *  - puits_importer    : ajout et mise à jour d'un fichier entier (niveau 2 : secrétariat, chefs de service) ; ne supprime jamais un lieu (option `retirer` explicite), sans `confirme` = simulation ;
 *  - puits_enregistrer : ajoute ou modifie UN lieu (puits, base, campement…) depuis la carte (niveau 2) ;
 *  - puits_supprimer   : supprime UN lieu (niveau 2), tracé dans le journal.
 * Partie PURE testée en Node (test/puits.test.js).
 */
var PUITS_COLONNES_ = ['uwi', 'famille', 'lat', 'lon', 'x', 'y', 'td', 'maj_par', 'maj_le', 'type', 'commentaire'];

function puitsCle_(s) { return String(s == null ? '' : s).trim().toUpperCase().replace(/\s+/g, ''); }
function puitsNombre_(v) { var t = String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.'); if (!t) return null; var n = Number(t); return isNaN(n) ? null : n; }
/** Valide un puits venant du navigateur → objet propre ou null. */
function puitsValider_(p) {
  p = p || {}; var uwi = String(p.uwi == null ? '' : p.uwi).trim().slice(0, 40), lat = puitsNombre_(p.lat), lon = puitsNombre_(p.lon);
  if (!uwi || lat == null || lon == null || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  var m = /^[A-Za-z]+/.exec(uwi);
  return { uwi: uwi, famille: m ? m[0].toUpperCase() : '?', lat: Math.round(lat * 1e7) / 1e7, lon: Math.round(lon * 1e7) / 1e7, x: puitsNombre_(p.x), y: puitsNombre_(p.y), td: Math.round(puitsNombre_(p.td) || 0),
           type: String(p.type == null ? '' : p.type).trim().slice(0, 30), commentaire: String(p.commentaire == null ? '' : p.commentaire).trim().slice(0, 300) };
}
function puitsEgal_(a, b) { return a.lat === b.lat && a.lon === b.lon && (a.x || 0) === (b.x || 0) && (a.y || 0) === (b.y || 0) && (a.td || 0) === (b.td || 0) && (!b.type || b.type === a.type) && (!b.commentaire || b.commentaire === a.commentaire); }   // un fichier sans type ni commentaire ne les efface pas
/**
 * existants = puits déjà enregistrés ; importes = puits du fichier (déjà validés). Retourne { ajoutes, modifies, inchanges, retires, doublons, resultat }.
 * Les puits absents du fichier sont conservés, sauf si retirer = true. Deux fois le même nom dans le fichier : le premier est gardé, le doublon est signalé.
 */
function puitsFusionner_(existants, importes, retirer) {
  var index = {}, res = [], ajoutes = [], modifies = [], inchanges = [], doublons = [], vus = {};
  (existants || []).forEach(function (p) { index[puitsCle_(p.uwi)] = p; });
  (importes || []).forEach(function (p) {
    var k = puitsCle_(p.uwi); if (vus[k]) { doublons.push(p.uwi); return; } vus[k] = true;
    var ex = index[k];
    if (!ex) { ajoutes.push(p); res.push(p); }
    else if (puitsEgal_(ex, p)) { inchanges.push(ex); res.push(ex); }
    else { modifies.push({ avant: ex, apres: p }); res.push(Object.assign({}, ex, p, { uwi: ex.uwi, type: p.type || ex.type || '', commentaire: p.commentaire || ex.commentaire || '' })); }
  });
  var retires = [];
  (existants || []).forEach(function (p) { if (!vus[puitsCle_(p.uwi)]) { if (retirer) retires.push(p); else res.push(p); } });
  res.sort(function (a, b) { return a.uwi < b.uwi ? -1 : a.uwi > b.uwi ? 1 : 0; });
  return { ajoutes: ajoutes, modifies: modifies, inchanges: inchanges, retires: retires, doublons: doublons, resultat: res };
}

function puitsEnregistrer_(req) {
  var u = puitsDroit_(req, 2), lieu = puitsValider_(req.lieu);
  if (!lieu) throw new Error('Nom, latitude et longitude sont obligatoires (latitude entre -90 et 90, longitude entre -180 et 180)');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = puitsFeuille_(), v = sh.getDataRange().getValues(), h = v[0].map(String), iU = h.indexOf('uwi'), ancienCle = puitsCle_(req.ancien_uwi), ligne = 0, existants = [];
    for (var i = 1; i < v.length; i += 1) { var o = {}; h.forEach(function (c, k) { o[c] = v[i][k]; }); var p = puitsValider_(o); if (p) existants.push(p); if (ancienCle && puitsCle_(v[i][iU]) === ancienCle) ligne = i + 1; }
    var r = puitsRemplacer_(existants, req.ancien_uwi, lieu), maintenant = new Date().toISOString(), cells = puitsLigne_(Object.assign({}, r.ajout ? lieu : Object.assign({}, r.ancien, lieu)), u.email, maintenant);
    if (r.ajout) sh.getRange(sh.getLastRow() + 1, 1, 1, cells.length).setValues([cells]); else sh.getRange(ligne, 1, 1, cells.length).setValues([cells]);
    Store.journal(r.ajout ? 'puits_ajout' : 'puits_modif', u.email, lieu.uwi + (r.ajout ? '' : ' (avant : ' + r.ancien.uwi + ')'));
    return { ajout: r.ajout, uwi: lieu.uwi };
  } finally { lock.releaseLock(); }
}
function puitsSupprimer_(req) {
  var u = puitsDroit_(req, 2), cle = puitsCle_(req.uwi), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = puitsFeuille_(), v = sh.getDataRange().getValues(), iU = v[0].map(String).indexOf('uwi');
    for (var i = 1; i < v.length; i += 1) if (puitsCle_(v[i][iU]) === cle) { sh.deleteRow(i + 1); Store.journal('puits_suppr', u.email, String(v[i][iU])); return { uwi: String(v[i][iU]) }; }
    throw new Error('Lieu introuvable : rechargez la carte');
  } finally { lock.releaseLock(); }
}

// ---------- fond de carte (relief) : cache COMMUN dans Drive ----------
// Le navigateur ne contacte jamais le fournisseur de cartes : il demande les tuiles à la passerelle, qui les lit dans le dossier Drive « Carte des puits — fond de carte »
// rangé dans le répertoire Drive du portail (à côté de Gateway_DB), privé : seul le compte de la passerelle y accède, les agents passent par le portail après connexion ou, la première fois seulement, les télécharge et les y range pour tous.
var PUITS_TUILES_MODELE_ = 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png';   // relief (courbes de niveau, ombrage) — CC-BY-SA ; remplaçable par la propriété de script PUITS_TUILES_URL
var PUITS_ATTRIBUTION_ = 'Données © contributeurs OpenStreetMap, SRTM · Rendu © OpenTopoMap (CC-BY-SA)';
var PUITS_ZOOM_MAX_ = 17, PUITS_LOT_ = 16, PUITS_LOT_PREPARER_ = 40;

function puitsTuileNom_(z, x, y) { return z + '_' + x + '_' + y + '.png'; }
function puitsTuileUrl_(modele, z, x, y) { return String(modele).replace('{z}', z).replace('{x}', x).replace('{y}', y); }
/** Valide une liste { z, x, y } (entiers dans la grille du niveau de zoom) ; retire les doublons ; erreur si plus de `max` tuiles. */
function puitsTuilesValides_(liste, max) {
  if (!Array.isArray(liste) || !liste.length) throw new Error('Aucune tuile demandée');
  if (liste.length > max) throw new Error('Trop de tuiles à la fois (' + max + ' au plus)');
  var vu = {}, out = [];
  liste.forEach(function (t) {
    var z = Number(t && t.z), x = Number(t && t.x), y = Number(t && t.y);
    if (!(z % 1 === 0 && x % 1 === 0 && y % 1 === 0) || z < 0 || z > PUITS_ZOOM_MAX_ || x < 0 || y < 0 || x >= Math.pow(2, z) || y >= Math.pow(2, z)) throw new Error('Tuile invalide');
    var k = puitsTuileNom_(z, x, y); if (!vu[k]) { vu[k] = 1; out.push({ z: z, x: x, y: y, nom: k }); }
  });
  return out;
}
/** Dossier du cache : DANS le répertoire Drive du portail (celui qui contient le classeur Gateway_DB), sinon à la racine de Drive. */
function puitsRepertoirePortail_() {
  try { var ps = DriveApp.getFileById(prop_('DB_ID')).getParents(); if (ps.hasNext()) return ps.next(); } catch (e) { /* classeur sans dossier parent lisible */ }
  return DriveApp.getRootFolder();
}
function puitsDossierTuiles_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('PUITS_TUILES_ID'), nom = 'Carte des puits — fond de carte';
  if (id) { try { var d = DriveApp.getFolderById(id); if (!d.isTrashed()) return d; } catch (e) { /* supprimé : on le retrouve ou on le recrée */ } }
  var parent = puitsRepertoirePortail_(), it = parent.getFoldersByName(nom), d2 = it.hasNext() ? it.next() : parent.createFolder(nom);
  p.setProperty('PUITS_TUILES_ID', d2.getId()); return d2;
}
/**
 * puits_tuiles { tuiles: [{z,x,y}], preparer }  →  { tuiles: [{ z, x, y, d (PNG en base64, absent si preparer ou si introuvable), etat: 'cache' | 'telecharge' | 'echec' }] }
 * Lecture : niveau 1 (16 tuiles au plus par appel). « preparer » (remplir le cache pour tous, sans renvoyer les images) : niveau 2, 40 tuiles par appel.
 */
function puitsTuiles_(req) {
  var preparer = !!req.preparer, u = puitsDroit_(req, preparer ? 2 : 1), liste = puitsTuilesValides_(req.tuiles, preparer ? PUITS_LOT_PREPARER_ : PUITS_LOT_);
  var dossier = puitsDossierTuiles_(), props = PropertiesService.getScriptProperties(), modele = props.getProperty('PUITS_TUILES_URL') || PUITS_TUILES_MODELE_;
  var q = "'" + dossier.getId() + "' in parents and trashed = false and (" + liste.map(function (t) { return "title = '" + t.nom + "'"; }).join(' or ') + ')';
  var trouves = {}, it = DriveApp.searchFiles(q);
  while (it.hasNext()) { var f = it.next(); if (!trouves[f.getName()]) trouves[f.getName()] = f; }
  var manquantes = liste.filter(function (t) { return !trouves[t.nom]; }), etats = {}, octets = {};
  if (manquantes.length) {
    var reps = [];
    try { reps = UrlFetchApp.fetchAll(manquantes.map(function (t) { return { url: puitsTuileUrl_(modele, t.z, t.x, t.y), muteHttpExceptions: true, headers: { 'User-Agent': 'PortailInfraRNS-CartePuits/1.0 (cache Drive partage)' } }; })); }
    catch (e) { reps = []; }
    manquantes.forEach(function (t, i) {
      var r = reps[i];
      if (r && r.getResponseCode() === 200 && /image/i.test(String((r.getHeaders() || {})['Content-Type'] || 'image/png'))) {
        var blob = r.getBlob().setName(t.nom); try { dossier.createFile(blob); } catch (e) { /* stockage plein : la tuile est quand même servie */ }
        etats[t.nom] = 'telecharge'; octets[t.nom] = blob.getBytes();
      } else etats[t.nom] = 'echec';
    });
  }
  var out = liste.map(function (t) {
    var o = { z: t.z, x: t.x, y: t.y }, dejaLa = trouves[t.nom];
    o.etat = dejaLa ? 'cache' : etats[t.nom];
    if (!preparer && o.etat !== 'echec') { try { o.d = Utilities.base64Encode(dejaLa ? dejaLa.getBlob().getBytes() : octets[t.nom]); } catch (e) { o.etat = 'echec'; } }
    return o;
  });
  return { tuiles: out, attribution: props.getProperty('PUITS_ATTRIBUTION') || PUITS_ATTRIBUTION_ };
}

/** Ligne du classeur (dans l'ordre de PUITS_COLONNES_) pour un lieu. */
function puitsLigne_(p, email, quand) { return [p.uwi, p.famille, p.lat, p.lon, p.x == null ? '' : p.x, p.y == null ? '' : p.y, p.td || 0, email, quand, p.type || '', p.commentaire || '']; }
/**
 * Ajoute ou modifie UN lieu dans la liste : ancienCle = nom actuel (vide = ajout). Refuse un nom déjà pris par un AUTRE lieu.
 * Retourne { liste, ajout, ancien }.
 */
function puitsRemplacer_(liste, ancienCle, lieu) {
  var cle = puitsCle_(lieu.uwi), ac = puitsCle_(ancienCle), pos = -1, i;
  for (i = 0; i < liste.length; i += 1) if (puitsCle_(liste[i].uwi) === ac && ac) pos = i;
  for (i = 0; i < liste.length; i += 1) if (puitsCle_(liste[i].uwi) === cle && i !== pos) throw new Error('Un lieu porte déjà le nom « ' + liste[i].uwi + ' »');
  var out = liste.slice();
  if (ac && pos < 0) throw new Error('Lieu introuvable : rechargez la carte');
  if (pos >= 0) { var ancien = out[pos]; out[pos] = Object.assign({}, ancien, lieu); return { liste: out, ajout: false, ancien: ancien }; }
  out.push(lieu); return { liste: out, ajout: true, ancien: null };
}

function puitsDroit_(req, min) {
  var u = Auth.userFromToken(req.token);
  if ((acces_(u).puits || 0) < min) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  return u;
}
function puitsFeuille_() {
  var db = SpreadsheetApp.openById(prop_('DB_ID')), sh = db.getSheetByName('Puits');
  if (!sh) { sh = db.insertSheet('Puits'); sh.appendRow(PUITS_COLONNES_); sh.setFrozenRows(1); sh.getRange('A:A').setNumberFormat('@'); }
  var h = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(String);   // classeurs créés avant l'ajout du type et du commentaire
  PUITS_COLONNES_.forEach(function (c) { if (h.indexOf(c) < 0) { h.push(c); sh.getRange(1, h.length).setValue(c); } });
  return sh;
}
function puitsLire_() {
  var sh = puitsFeuille_(), v = sh.getDataRange().getValues(), h = v[0].map(String), out = [];
  for (var i = 1; i < v.length; i += 1) {
    var o = {}; h.forEach(function (c, k) { o[c] = v[i][k]; });
    var p = puitsValider_(o); if (p) { p.maj = o.maj_le ? String(o.maj_le) : ''; out.push(p); }
  }
  return out;
}
function puitsListe_(req) {
  var u = puitsDroit_(req, 1), l = puitsLire_(), maj = '';
  l.forEach(function (p) { if (p.maj > maj) maj = p.maj; });
  return { puits: l.map(function (p) { return { uwi: p.uwi, famille: p.famille, lat: p.lat, lon: p.lon, x: p.x, y: p.y, td: p.td, type: p.type || '', commentaire: p.commentaire || '' }; }), peut_importer: (acces_(u).puits || 0) >= 2, maj: maj, genere: new Date().toISOString(), attribution: PropertiesService.getScriptProperties().getProperty('PUITS_ATTRIBUTION') || PUITS_ATTRIBUTION_ };
}
function puitsImporter_(req) {
  var u = puitsDroit_(req, 2), brut = req.puits || [];
  if (!Array.isArray(brut) || brut.length > 2000) throw new Error('Fichier trop gros (2000 puits au plus)');
  var valides = [], rejetes = 0;
  brut.forEach(function (p) { var v = puitsValider_(p); if (v) valides.push(v); else rejetes += 1; });
  if (!valides.length) throw new Error('Aucun puits valide dans le fichier (nom, latitude et longitude sont obligatoires)');
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var f = puitsFusionner_(puitsLire_(), valides, !!req.retirer), simulation = !req.confirme;
    if (!simulation) {
      var sh = puitsFeuille_(), maintenant = new Date().toISOString(), lignes = f.resultat.map(function (p) { return puitsLigne_(p, u.email, maintenant); });
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, PUITS_COLONNES_.length).clearContent();
      if (lignes.length) { sh.getRange(2, 1, lignes.length, PUITS_COLONNES_.length).setValues(lignes); }
      Store.journal('puits_import', u.email, f.ajoutes.length + ' ajouté(s), ' + f.modifies.length + ' modifié(s), ' + f.retires.length + ' retiré(s)');
    }
    return { simulation: simulation, ajoutes: f.ajoutes.length, modifies: f.modifies.length, inchanges: f.inchanges.length, retires: f.retires.length, doublons: f.doublons, rejetes: rejetes,
             exemples: { ajoutes: f.ajoutes.slice(0, 8).map(function (p) { return p.uwi; }), modifies: f.modifies.slice(0, 8).map(function (m) { return m.apres.uwi; }), retires: f.retires.slice(0, 8).map(function (p) { return p.uwi; }) } };
  } finally { lock.releaseLock(); }
}

if (typeof module !== 'undefined') module.exports = { puitsValider_: puitsValider_, puitsFusionner_: puitsFusionner_, puitsCle_: puitsCle_, puitsTuileNom_: puitsTuileNom_, puitsTuileUrl_: puitsTuileUrl_, puitsTuilesValides_: puitsTuilesValides_, puitsTuiles_: puitsTuiles_, puitsRemplacer_: puitsRemplacer_, puitsLigne_: puitsLigne_, PUITS_TUILES_MODELE_: PUITS_TUILES_MODELE_ };
