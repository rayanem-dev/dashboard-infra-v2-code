/**
 * CARTE DES PUITS (page puits.html) : liste des puits (nom UWI, position, profondeur) gardée dans l'onglet « Puits » du classeur de la passerelle.
 * La position des puits est une donnée sensible : elle n'est JAMAIS dans le dépôt du site (public), seulement ici, servie après connexion.
 *  - puits_liste     : lecture (module « pilotage », niveau 1 : conducteurs des travaux, chefs de service…) ;
 *  - puits_importer  : ajout et mise à jour par nom (module « pilotage », niveau 2) ; ne supprime jamais un puits (option `retirer` explicite), « Voir avant d'importer » = simulation.
 * Partie PURE testée en Node (test/puits.test.js).
 */
var PUITS_COLONNES_ = ['uwi', 'famille', 'lat', 'lon', 'x', 'y', 'td', 'maj_par', 'maj_le'];

function puitsCle_(s) { return String(s == null ? '' : s).trim().toUpperCase().replace(/\s+/g, ''); }
function puitsNombre_(v) { var t = String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.'); if (!t) return null; var n = Number(t); return isNaN(n) ? null : n; }
/** Valide un puits venant du navigateur → objet propre ou null. */
function puitsValider_(p) {
  p = p || {}; var uwi = String(p.uwi == null ? '' : p.uwi).trim().slice(0, 40), lat = puitsNombre_(p.lat), lon = puitsNombre_(p.lon);
  if (!uwi || lat == null || lon == null || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  var m = /^[A-Za-z]+/.exec(uwi);
  return { uwi: uwi, famille: m ? m[0].toUpperCase() : '?', lat: Math.round(lat * 1e7) / 1e7, lon: Math.round(lon * 1e7) / 1e7, x: puitsNombre_(p.x), y: puitsNombre_(p.y), td: Math.round(puitsNombre_(p.td) || 0) };
}
function puitsEgal_(a, b) { return a.lat === b.lat && a.lon === b.lon && (a.x || 0) === (b.x || 0) && (a.y || 0) === (b.y || 0) && (a.td || 0) === (b.td || 0); }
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
    else { modifies.push({ avant: ex, apres: p }); res.push(Object.assign({}, ex, p, { uwi: ex.uwi })); }
  });
  var retires = [];
  (existants || []).forEach(function (p) { if (!vus[puitsCle_(p.uwi)]) { if (retirer) retires.push(p); else res.push(p); } });
  res.sort(function (a, b) { return a.uwi < b.uwi ? -1 : a.uwi > b.uwi ? 1 : 0; });
  return { ajoutes: ajoutes, modifies: modifies, inchanges: inchanges, retires: retires, doublons: doublons, resultat: res };
}

function puitsDroit_(req, min) {
  var u = Auth.userFromToken(req.token);
  if ((acces_(u).pilotage || 0) < min) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  return u;
}
function puitsFeuille_() {
  var db = SpreadsheetApp.openById(prop_('DB_ID')), sh = db.getSheetByName('Puits');
  if (!sh) { sh = db.insertSheet('Puits'); sh.appendRow(PUITS_COLONNES_); sh.setFrozenRows(1); sh.getRange('A:A').setNumberFormat('@'); }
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
  return { puits: l.map(function (p) { return { uwi: p.uwi, famille: p.famille, lat: p.lat, lon: p.lon, x: p.x, y: p.y, td: p.td }; }), peut_importer: (acces_(u).pilotage || 0) >= 2, maj: maj, genere: new Date().toISOString() };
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
      var sh = puitsFeuille_(), maintenant = new Date().toISOString(), lignes = f.resultat.map(function (p) { return [p.uwi, p.famille, p.lat, p.lon, p.x == null ? '' : p.x, p.y == null ? '' : p.y, p.td || 0, u.email, maintenant]; });
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, PUITS_COLONNES_.length).clearContent();
      if (lignes.length) { sh.getRange(2, 1, lignes.length, PUITS_COLONNES_.length).setValues(lignes); }
      Store.journal('puits_import', u.email, f.ajoutes.length + ' ajouté(s), ' + f.modifies.length + ' modifié(s), ' + f.retires.length + ' retiré(s)');
    }
    return { simulation: simulation, ajoutes: f.ajoutes.length, modifies: f.modifies.length, inchanges: f.inchanges.length, retires: f.retires.length, doublons: f.doublons, rejetes: rejetes,
             exemples: { ajoutes: f.ajoutes.slice(0, 8).map(function (p) { return p.uwi; }), modifies: f.modifies.slice(0, 8).map(function (m) { return m.apres.uwi; }), retires: f.retires.slice(0, 8).map(function (p) { return p.uwi; }) } };
  } finally { lock.releaseLock(); }
}

if (typeof module !== 'undefined') module.exports = { puitsValider_: puitsValider_, puitsFusionner_: puitsFusionner_, puitsCle_: puitsCle_ };
