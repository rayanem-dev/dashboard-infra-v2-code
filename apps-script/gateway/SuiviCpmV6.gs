/**
 * SUIVI CPM V6 — saisie et correction des dossiers du fichier « Suivi CPM » directement dans le portail.
 *  - cpm_v6_lire       : toutes les lignes du fichier (dates en AAAA-MM-JJ), la liste des colonnes, les listes déroulantes et la table Type → Étape → % (feuille « config ») ;
 *  - cpm_v6_enregistrer : modifie une ligne (ou en crée une) ; les colonnes calculées (statut à 100 %, échéance, dead line, durée de passation, commentaire, couleurs, classement) sont
 *    recalculées ICI avec les mêmes règles que le script du fichier (ReglesCpm = copie testée de SuiviCPM-complet.gs), car une écriture faite par un script ne déclenche pas onEdit.
 * Droits : module « cpm » niveau 1 pour lire, niveau 2 pour modifier. Une seule écriture à la fois (verrou), et refus si la ligne a changé entre-temps (contrôle des valeurs « avant »).
 * Les pages Dossiers CPM / Avancement lisent le même fichier : le cache de lecture est vidé après chaque enregistrement.
 */
var CPMV6_ENTETE_ = 2, CPMV6_DEBUT_ = 3;
var CPMV6_NOMS_ = {   // nom d'en-tête normalisé de chaque colonne utilisée par les règles
  debut: 'date debut cahier des charges', type: 'type', etape: 'etape', lim: 'date limite', pct: '% realise', statut: 'statut', attr: 'attribution', ech: 'echeance', af: 'date attribution finale',
  pass: 'duree passation (jours)', ods: 'date ods', dur: 'duree du contrat (mois)', unite: 'unite duree', a1: 'date arret 1', r1: 'date reprise 1', a2: 'date arret 2', r2: 'date reprise 2',
  j1: 'prolongation 1 (jours)', j2: 'prolongation 2 (jours)', p1: 'fin apres prolongation 1', p2: 'fin apres prolongation 2', com: 'commentaire', ordre: 'ordre statut', signature: 'date signature de contrat'
};
var CPMV6_DATES_ = ['debut', 'lim', 'af', 'ods', 'signature', 'ech', 'a1', 'r1', 'a2', 'r2', 'p1', 'p2'];

// ---------- logique pure (testée en Node) ----------
function cpmV6Pad_(n) { return ('0' + n).slice(-2); }
function cpmV6DateVersIso_(d) { return d.getFullYear() + '-' + cpmV6Pad_(d.getMonth() + 1) + '-' + cpmV6Pad_(d.getDate()); }
function cpmV6IsoVersDate_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim()); if (!m) return null;
  var y = +m[1], mo = +m[2], d = +m[3], x = new Date(y, mo - 1, d);
  return (y < 1990 || x.getMonth() !== mo - 1 || x.getDate() !== d) ? null : x;
}
/** Indices (0-based) des colonnes à partir de la ligne d'en-tête ; absentes = -1. */
function cpmV6Indices_(entetes) {
  var carte = {}, idx = {};
  entetes.forEach(function (h, i) { var k = ReglesCpm.normalize(h); if (k && carte[k] === undefined) carte[k] = i; });
  Object.keys(CPMV6_NOMS_).forEach(function (k) { idx[k] = carte[CPMV6_NOMS_[k]] === undefined ? -1 : carte[CPMV6_NOMS_[k]]; });
  idx.dead = idx.lim >= 0 ? idx.lim + 1 : -1;
  ['debut', 'statut', 'pct', 'lim', 'attr', 'ech', 'af', 'ods', 'dur', 'pass', 'etape', 'type'].forEach(function (k) {
    if (idx[k] < 0) throw new Error('Colonne introuvable dans le fichier Suivi CPM : « ' + CPMV6_NOMS_[k] + ' » (ligne ' + CPMV6_ENTETE_ + ')');
  });
  return idx;
}
/** Clé d'une ligne : N° de dossier, sinon intitulé (comme le journal du CPM). */
function cpmV6Cle_(v) {
  var n = String(v[2] == null ? '' : v[2]).trim(), t = String(v[3] == null ? '' : v[3]).trim();
  return n ? 'N:' + ReglesCpm.normalize(n) : 'T:' + ReglesCpm.normalize(t);
}
/** Cellule brute → valeur JSON : dates en AAAA-MM-JJ, nombres et textes tels quels. */
function cpmV6Brut_(x) { return ReglesCpm.estDate(x) ? cpmV6DateVersIso_(x) : (x == null ? '' : x); }
/** Colonnes calculées (jamais saisies à la main) pour la ligne ; l'échéance l'est seulement une fois attribué / exécution / échu. */
function cpmV6Calculees_(idx, statutNorm) {
  var c = [idx.dead, idx.pct, idx.pass, idx.ordre];
  if (/attribue|execution|echu|termine/.test(statutNorm)) c.push(idx.ech);
  return c.filter(function (x) { return x >= 0; });
}
/** Valeur envoyée par le navigateur → valeur à écrire (Date pour les colonnes date) ; lève une erreur lisible si invalide. */
function cpmV6Valeur_(idx, col, entetes, val) {
  var k = null; CPMV6_DATES_.forEach(function (n) { if (idx[n] === col) k = n; });
  if (k) {
    if (val === '' || val == null) return '';
    var d = cpmV6IsoVersDate_(val); if (!d) throw new Error('Date invalide pour « ' + entetes[col] + ' » (attendu : jour/mois/année)');
    return d;
  }
  if (col === idx.dur && val !== '' && val != null) { var n = Number(String(val).replace(',', '.')); if (isNaN(n) || n <= 0) throw new Error('La durée du contrat doit être un nombre positif'); return n; }
  if (col === idx.unite && val !== '' && !/^(mois|jours)$/i.test(String(val).trim())) throw new Error('Unité de durée : « mois » ou « jours »');
  return val == null ? '' : (typeof val === 'string' ? val.trim() : val);
}
/** Pourcentage de la feuille « config » pour (type, étape) : lignes = valeurs de la feuille, colonne du type = TYPE_CONFIG[type], pourcentage en 6e colonne ; null si introuvable. */
function cpmV6Pourcent_(lignesConfig, type, etape) {
  var c = ReglesCpm.TYPE_CONFIG[type]; if (c === undefined || etape === '' || etape == null) return null;
  for (var i = 0; i < lignesConfig.length; i += 1) if (ReglesCpm.normalize(lignesConfig[i][c]) === ReglesCpm.normalize(etape)) return lignesConfig[i][5];
  return null;
}
/**
 * Applique les changements demandés à une ligne (tableau de valeurs brutes) : verrous de saisie, type → étape → %, puis règles du fichier.
 * ch = { indice_colonne: valeur du navigateur } ; retourne { v (ligne finale), ecrire: [indices à écrire], fonds, polices } ; lève une erreur si une règle est violée.
 */
function cpmV6Appliquer_(v, ch, idx, entetes, lignesConfig, auj, creation) {
  var nv = v.slice(), ecrire = {}, cols = Object.keys(ch).map(Number);
  var statutNorm = ReglesCpm.normalize(nv[idx.statut]);
  if (cols.length === 0 && !creation) throw new Error('Aucune modification');
  var interdites = cpmV6Calculees_(idx, statutNorm);
  cols.forEach(function (c) {
    if (c < 0 || c >= entetes.length) throw new Error('Colonne inconnue');
    if (c === idx.ordre || interdites.indexOf(c) >= 0) throw new Error('« ' + entetes[c] + ' » est calculée automatiquement : saisie interdite');
    nv[c] = cpmV6Valeur_(idx, c, entetes, ch[c]); ecrire[c] = 1;
  });
  if (!ReglesCpm.estDate(nv[idx.debut])) {
    if (cols.length && (cols.length > 1 || cols[0] !== idx.debut)) throw new Error('Renseigner d\'abord la « Date début cahier des charges » : tant qu\'elle est vide, aucune autre case de la ligne ne peut être remplie');
    if (creation) throw new Error('La « Date début cahier des charges » est obligatoire pour créer un dossier');
  }
  // type → étape et % remis à zéro ; étape → % depuis la feuille « config »
  if (ch[idx.type] !== undefined && ch[idx.etape] === undefined) { nv[idx.etape] = ''; ecrire[idx.etape] = 1; nv[idx.pct] = ''; ecrire[idx.pct] = 1; }
  if (ch[idx.etape] !== undefined) {
    var p = cpmV6Pourcent_(lignesConfig, nv[idx.type], nv[idx.etape]);
    if (nv[idx.etape] !== '' && p === null) throw new Error('Étape inconnue pour ce type de dossier');
    nv[idx.pct] = p === null ? '' : p; ecrire[idx.pct] = 1;
  }
  var r = ReglesCpm.traiterLigne(nv, idx, entetes.length, auj);
  if (r) {
    [idx.statut, idx.dead, idx.ech, idx.pass, idx.com].forEach(function (c) { if (c >= 0 && String(r.v[c]) !== String(nv[c])) ecrire[c] = 1; });
    nv = r.v;
  }
  return { v: nv, ecrire: Object.keys(ecrire).map(Number).sort(function (a, b) { return a - b; }), fonds: r ? r.fonds : null, polices: r ? r.polices : null, statutChange: String(nv[idx.statut]) !== String(v[idx.statut]) };
}

// ---------- accès à la feuille ----------
function cpmV6Droit_(req, min) {
  var u = Auth.userFromToken(req.token);
  if ((acces_(u).cpm || 0) < min) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  return u;
}
function cpmV6Feuille_() {
  var src = SOURCES_.cpm, ss;
  try { ss = SpreadsheetApp.openById(src.fichier); } catch (e) { throw new Error('Le fichier Suivi CPM n\'est pas accessible à la passerelle.'); }
  var f = ss.getSheets().filter(function (s) { return s.getSheetId() === src.gid; })[0] || ss.getSheetByName(src.onglet);
  if (!f) throw new Error('Onglet « suivi » introuvable dans le fichier Suivi CPM');
  return f;
}
function cpmV6Config_(sheet) {
  var cfg = sheet.getParent().getSheetByName('config'); if (!cfg || cfg.getLastRow() < 1) return [];
  return cfg.getRange(1, 1, cfg.getLastRow(), 6).getValues();
}
function cpmV6Aujourdhui_() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }

function cpmV6Lire_(req) {
  var u = cpmV6Droit_(req, 1), sheet = cpmV6Feuille_(), nbCol = sheet.getLastColumn(), dernier = sheet.getLastRow();
  var entetes = sheet.getRange(CPMV6_ENTETE_, 1, 1, nbCol).getValues()[0].map(function (h) { return String(h == null ? '' : h).replace(/\s+/g, ' ').trim(); });
  var idx = cpmV6Indices_(entetes), nb = Math.max(0, dernier - CPMV6_DEBUT_ + 1);
  var vals = nb ? sheet.getRange(CPMV6_DEBUT_, 1, nb, nbCol).getValues() : [];
  var valids = nb ? sheet.getRange(CPMV6_DEBUT_, 1, 1, nbCol).getDataValidations()[0] : [];
  var cfg = cpmV6Config_(sheet), types = {};
  Object.keys(ReglesCpm.TYPE_CONFIG).forEach(function (t) {
    var c = ReglesCpm.TYPE_CONFIG[t]; types[t] = [];
    cfg.forEach(function (l) { if (String(l[c] || '').trim()) types[t].push({ etape: String(l[c]).trim(), pct: l[5] }); });
  });
  var colonnes = [];
  entetes.forEach(function (h, i) {
    if (i === idx.ordre) return;
    var liste = null, r = valids[i];
    try { if (r && r.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) liste = r.getCriteriaValues()[0]; } catch (e) { liste = null; }
    var date = CPMV6_DATES_.some(function (n) { return idx[n] === i; });
    colonnes.push({ i: i, titre: h || (i === idx.dead ? 'Dead line' : ''), date: date, liste: liste, calcule: i === idx.dead || i === idx.pct || i === idx.pass });
  });
  var lignes = vals.map(function (v, k) { return { n: CPMV6_DEBUT_ + k, cle: cpmV6Cle_(v), r: v.map(cpmV6Brut_) }; })
    .filter(function (l) { return l.r.some(function (x) { return x !== ''; }); });
  return { colonnes: colonnes, idx: idx, lignes: lignes, types: types, statuts: ReglesCpm.STATUTS, peut_modifier: (acces_(u).cpm || 0) >= 2, maj: new Date().toISOString() };
}

function cpmV6Trier_(sheet, idx, cfgFeuille) {
  var dernier = sheet.getLastRow(), nb = dernier - CPMV6_DEBUT_ + 1; if (nb < 2) return;
  var ordre = idx.ordre >= 0 ? idx.ordre + 1 : 0;
  if (!ordre) { ordre = sheet.getLastColumn() + 1; sheet.getRange(CPMV6_ENTETE_, ordre).setValue('Ordre statut'); sheet.hideColumns(ordre); }
  var rangs = sheet.getRange(CPMV6_DEBUT_, idx.statut + 1, nb, 1).getValues().map(function (r) { return [ReglesCpm.rangStatut(r[0])]; });
  sheet.getRange(CPMV6_DEBUT_, ordre, nb, 1).setValues(rangs);
  SpreadsheetApp.flush();
  sheet.getRange(CPMV6_DEBUT_, 1, nb, sheet.getLastColumn()).sort({ column: ordre, ascending: true });
  if (cfgFeuille) {   // la liste déroulante « Étape » dépend du Type de chaque ligne : remise d'aplomb après le tri
    var last = Math.max(cfgFeuille.getLastRow(), 1), regles = {};
    var regs = sheet.getRange(CPMV6_DEBUT_, idx.type + 1, nb, 1).getValues().map(function (r) {
      var i = ReglesCpm.TYPE_CONFIG[r[0]]; if (i === undefined) return [null];
      if (!regles[i]) regles[i] = SpreadsheetApp.newDataValidation().requireValueInRange(cfgFeuille.getRange(1, i + 1, last, 1)).setAllowInvalid(false).build();
      return [regles[i]];
    });
    sheet.getRange(CPMV6_DEBUT_, idx.etape + 1, nb, 1).setDataValidations(regs);
  }
}

function cpmV6Enregistrer_(req) {
  var u = cpmV6Droit_(req, 2), lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var sheet = cpmV6Feuille_(), nbCol = sheet.getLastColumn(), dernier = sheet.getLastRow();
    var entetes = sheet.getRange(CPMV6_ENTETE_, 1, 1, nbCol).getValues()[0].map(function (h) { return String(h == null ? '' : h).replace(/\s+/g, ' ').trim(); });
    var idx = cpmV6Indices_(entetes), creation = !!req.nouveau, ch = req.changements || {}, avant = req.avant || {}, ligne = Number(req.ligne) || 0, v, ancienne = '';
    if (creation) { ligne = Math.max(dernier + 1, CPMV6_DEBUT_); v = new Array(nbCol).fill(''); }
    else {
      if (ligne < CPMV6_DEBUT_ || ligne > dernier) throw new Error('Ligne introuvable : rechargez la page');
      v = sheet.getRange(ligne, 1, 1, nbCol).getValues()[0];
      if (cpmV6Cle_(v) !== String(req.cle || '')) {   // le fichier a été classé ou modifié depuis le chargement : on retrouve la ligne par sa clé
        var tout = sheet.getRange(CPMV6_DEBUT_, 1, dernier - CPMV6_DEBUT_ + 1, nbCol).getValues(), k;
        for (k = 0; k < tout.length; k += 1) if (cpmV6Cle_(tout[k]) === String(req.cle || '')) break;
        if (k === tout.length) throw new Error('Ce dossier n\'existe plus dans le fichier : rechargez la page');
        ligne = CPMV6_DEBUT_ + k; v = tout[k];
      }
      Object.keys(avant).forEach(function (c) {
        var actuel = String(cpmV6Brut_(v[Number(c)])), attendu = String(avant[c] == null ? '' : avant[c]);
        if (actuel !== attendu) throw new Error('« ' + entetes[Number(c)] + ' » a été modifiée par quelqu\'un d\'autre (' + (actuel || 'vide') + ') : rechargez la page avant de réessayer');
      });
      ancienne = ReglesCpm.normalize(v[idx.statut]);
    }
    var res = cpmV6Appliquer_(v, ch, idx, entetes, cpmV6Config_(sheet), cpmV6Aujourdhui_(), creation);
    res.ecrire.forEach(function (c) { sheet.getRange(ligne, c + 1).setValue(res.v[c]); });
    if (res.fonds) {
      var f = sheet.getRange(ligne, 1, 1, nbCol); f.setBackgrounds([res.fonds]);
      if (idx.dead >= 0 && res.polices[idx.dead]) sheet.getRange(ligne, idx.dead + 1).setFontColor(res.polices[idx.dead]);
    }
    var touche = [idx.statut, idx.etape, idx.pct, idx.type, idx.j1, idx.j2, idx.p1, idx.p2, idx.a1, idx.r1, idx.a2, idx.r2].some(function (c) { return c >= 0 && res.ecrire.indexOf(c) >= 0; });
    if (creation || touche || res.statutChange) cpmV6Trier_(sheet, idx, sheet.getParent().getSheetByName('config'));
    // nouvelle position de la ligne après le classement
    var cle = cpmV6Cle_(res.v), apres = sheet.getRange(CPMV6_DEBUT_, 1, sheet.getLastRow() - CPMV6_DEBUT_ + 1, nbCol).getValues(), pos = ligne;
    for (var i = 0; i < apres.length; i += 1) if (cpmV6Cle_(apres[i]) === cle) { pos = CPMV6_DEBUT_ + i; break; }
    try { CacheService.getScriptCache().remove('CSV_cpm'); } catch (e) { /* cache indisponible */ }
    Store.journal(creation ? 'cpm_v6_creation' : 'cpm_v6_modif', u.email, cle + ' : ' + res.ecrire.map(function (c) { return entetes[c]; }).join(', '));
    return { ligne: pos, cle: cle, r: res.v.map(cpmV6Brut_), modifiees: res.ecrire };
  } finally { lock.releaseLock(); }
}

if (typeof module !== 'undefined') module.exports = { cpmV6DateVersIso_: cpmV6DateVersIso_, cpmV6IsoVersDate_: cpmV6IsoVersDate_, cpmV6Indices_: cpmV6Indices_, cpmV6Cle_: cpmV6Cle_, cpmV6Appliquer_: cpmV6Appliquer_, cpmV6Pourcent_: cpmV6Pourcent_, cpmV6Brut_: cpmV6Brut_ };
