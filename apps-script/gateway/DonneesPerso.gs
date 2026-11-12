/**
 * Données personnelles de l'agent (référence RH), gardées dans BDDORGA (colonnes ajoutées à la fin, créées au premier usage) :
 * nom et prénom en arabe, date et lieu de naissance, père, mère, adresse, n° de sécurité sociale (CNAS), n° CCP / RIB, situation familiale, diplôme.
 *  - L'agent ne voit et ne modifie QUE les siennes (page « Mon profil ») : l'identité vient de la session, jamais d'un paramètre.
 *  - L'administrateur (Sécurité & Accès niveau 3) peut importer une fiche RH (Excel) — les valeurs déjà saisies ne sont jamais écrasées sauf demande — et extraire les données en Excel ;
 *    chaque import et chaque extraction est tracé au journal (sans les valeurs).
 * Partie pure (PERSO) testée en Node : champs, validation, rapprochement des personnes, plan d'import.
 */
var PERSO = (function () {
  var SITUATIONS = ['Célibataire', 'Marié(e)', 'Divorcé(e)', 'Veuf(ve)'];
  var CHAMPS = [
    { k: 'nom_ar', l: 'Nom (arabe)', max: 60 }, { k: 'prenom_ar', l: 'Prénom (arabe)', max: 60 },
    { k: 'naissance', l: 'Date de naissance', t: 'date' }, { k: 'lieu_naissance', l: 'Lieu de naissance', max: 80 },
    { k: 'pere', l: 'Père', max: 80 }, { k: 'mere', l: 'Mère', max: 80 }, { k: 'adresse', l: 'Adresse', max: 160 },
    { k: 'cnas', l: 'N° sécurité sociale (CNAS)', max: 30, t: 'num' }, { k: 'ccp', l: 'N° CCP / RIB', max: 40 },
    { k: 'situation', l: 'Situation familiale', t: 'choix', choix: SITUATIONS }, { k: 'diplome', l: 'Diplôme', max: 100 }
  ];
  function t(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function norm(s) { return t(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function champ(k) { return CHAMPS.filter(function (c) { return c.k === k; })[0] || null; }
  /** Une valeur lue dans une feuille Excel (date, nombre) → texte propre ; une date devient AAAA-MM-JJ. */
  function texteDe(v, c) {
    if (v == null || v === '') return '';
    if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2);
    var s = t(v);
    if (c && c.t === 'date') { var m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(s); if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2); }
    return s;
  }
  /** Validation : { champs } des seules clés fournies (valeur vide = effacer) ou { erreur }. */
  function valider(req) {
    var out = {};
    for (var i = 0; i < CHAMPS.length; i += 1) {
      var c = CHAMPS[i]; if (req[c.k] === undefined) continue;
      var v = texteDe(req[c.k], c);
      if (/^[=+@<>]/.test(v) && !(c.t === 'num')) return { erreur: c.l + ' : valeur non valable.' };
      if (v.length > (c.max || 40)) return { erreur: c.l + ' : ' + (c.max || 40) + ' caractères au plus.' };
      if (c.t === 'date' && v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v + 'T00:00:00Z')) || v > new Date().toISOString().slice(0, 10) || v < '1930-01-01')) return { erreur: c.l + ' : une date (jj/mm/aaaa) passée.' };
      if (c.t === 'num' && v && !/^[0-9 \/\-]{8,30}$/.test(v)) return { erreur: c.l + ' : chiffres, espaces, / ou - (8 à 30 caractères).' };
      if (c.t === 'choix' && v && c.choix.indexOf(v) < 0) return { erreur: c.l + ' : ' + c.choix.join(', ') + '.' };
      out[c.k] = v;
    }
    return { champs: out };
  }
  function signature(n) { return norm(n).replace(/[^a-z]/g, '').split('').sort().join(''); }
  function distance(a, b) {
    var p = [], i, j; for (j = 0; j <= b.length; j += 1) p[j] = j;
    for (i = 1; i <= a.length; i += 1) { var c = [i]; for (j = 1; j <= b.length; j += 1) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)); p = c; }
    return p[b.length];
  }
  /** Personne de BDDORGA correspondant à une ligne d'import : par e-mail (sûr), sinon par nom (lettres, ordre et espaces indifférents, une lettre d'écart) si UN SEUL candidat. { p } | { aucune } | { ambigu }. */
  function trouver(personnes, l) {
    var mail = t(l.email).toLowerCase();
    if (mail) { var m = personnes.filter(function (p) { return p.email === mail || p.email_contact === mail; }); if (m.length === 1) return { p: m[0] }; }
    var sg = signature(l.nom); if (sg.length < 8) return { aucune: true };
    var c = personnes.filter(function (p) { var s = signature(p.nom); return Math.abs(s.length - sg.length) <= 1 && distance(s, sg) <= 1; });
    return c.length === 1 ? { p: c[0] } : c.length ? { ambigu: c.map(function (p) { return p.nom; }) } : { aucune: true };
  }
  /**
   * Plan d'import : lignes [{ nom, email, valeurs: { cle: texte } }], personnes = Annuaire.lire().personnes, actuel(ligneBdd, cle) → valeur actuelle.
   * Retourne { ecritures: [{ ligne, cle, valeur, email }], deja: n (valeurs gardées car déjà saisies), non_trouvees: [nom], ambigues: [{ nom, candidats }], erreurs: [texte] }.
   */
  function planImport(personnes, lignes, actuel, ecraser) {
    var plan = { ecritures: [], deja: 0, non_trouvees: [], ambigues: [], erreurs: [], personnes: 0 };
    lignes.forEach(function (l) {
      var r = trouver(personnes, l);
      if (r.ambigu) { plan.ambigues.push({ nom: t(l.nom), candidats: r.ambigu }); return; }
      if (!r.p) { plan.non_trouvees.push(t(l.nom)); return; }
      var v = valider(l.valeurs || {}); if (v.erreur) { plan.erreurs.push(t(l.nom) + ' — ' + v.erreur); return; }
      var ecrit = false;
      Object.keys(v.champs).forEach(function (k) {
        var nv = v.champs[k]; if (!nv) return;
        var cur = t(actuel(r.p.ligne, k)); if (cur && !ecraser) { if (cur !== nv) plan.deja += 1; return; }
        if (cur === nv) return;
        plan.ecritures.push({ ligne: r.p.ligne, cle: k, valeur: nv, email: r.p.email }); ecrit = true;
      });
      if (ecrit) plan.personnes += 1;
    });
    return plan;
  }
  return { CHAMPS: CHAMPS, SITUATIONS: SITUATIONS, valider: valider, trouver: trouver, planImport: planImport, texteDe: texteDe, norm: norm };
})();
if (typeof module !== 'undefined') module.exports = PERSO;

// ---------- passerelle ----------
/** Colonnes des données personnelles dans BDDORGA : { cle: numéro de colonne (1 = A) } ; creer = ajoute à la fin les colonnes absentes (texte brut : aucun chiffre ni date n'est transformé). */
function persoColonnes_(sh, v, c, creer) {
  var ligneEntete = c.ligne, h = (v[ligneEntete] || []).map(function (x) { return PERSO.norm(x); }), out = {}, suivante = h.length, ajoutees = 0;
  PERSO.CHAMPS.forEach(function (ch) {
    var i = h.indexOf(PERSO.norm(ch.l));
    if (i >= 0) { out[ch.k] = i + 1; return; }
    if (!creer) return;
    suivante += 1; out[ch.k] = suivante; ajoutees += 1;
    sh.getRange(ligneEntete + 1, suivante).setValue(ch.l);
    sh.getRange(ligneEntete + 2, suivante, Math.max(sh.getMaxRows() - ligneEntete - 1, 1), 1).setNumberFormat('@');
  });
  if (ajoutees) SpreadsheetApp.flush();
  return out;
}
function persoPersonne_(v, email) {
  var lu = Annuaire.lire(v); if (lu.erreur) throw new Error(lu.erreur);
  var mail = String(email || '').toLowerCase(), p = null;
  lu.personnes.forEach(function (x) { if (!p && (x.email === mail || x.email_contact === mail)) p = x; });
  return { p: p, personnes: lu.personnes };
}
function persoValeur_(v, ligne, col) { if (!col) return ''; var x = (v[ligne - 1] || [])[col - 1]; return x instanceof Date ? PERSO.texteDe(x) : String(x == null ? '' : x); }
/** L'agent lit SES données (l'identité vient de la session). */
function persoMoi_(req) {
  var u = Auth.userFromToken(req.token), sh = bddFeuille_(), v = sh.getDataRange().getValues(), c = Annuaire.colonnes(v); if (c.erreur) throw new Error(c.erreur);
  var r = persoPersonne_(v, u.email), cols = persoColonnes_(sh, v, c, false), valeurs = {};
  PERSO.CHAMPS.forEach(function (ch) { valeurs[ch.k] = r.p ? persoValeur_(v, r.p.ligne, cols[ch.k]) : ''; });
  return { champs: PERSO.CHAMPS, valeurs: valeurs, presente: !!r.p };
}
/** L'agent corrige SES données ; elles s'écrivent dans sa ligne de BDDORGA. */
function persoMoiMaj_(req) {
  var u = Auth.userFromToken(req.token), val = PERSO.valider(req); if (val.erreur) throw new Error(val.erreur);
  var cles = Object.keys(val.champs); if (!cles.length) throw new Error('Rien à enregistrer.');
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = bddFeuille_(), v = sh.getDataRange().getValues(), c = Annuaire.colonnes(v); if (c.erreur) throw new Error(c.erreur);
    var r = persoPersonne_(v, u.email); if (!r.p) throw new Error('Votre fiche n\'est pas dans BDDORGA : demandez au secrétariat de vous y inscrire.');
    var cols = persoColonnes_(sh, v, c, true);
    cles.forEach(function (k) { sh.getRange(r.p.ligne, cols[k]).setNumberFormat('@').setValue(val.champs[k]); });
  } finally { lock.releaseLock(); }
  Store.journal('perso_maj', u.email, cles.join(', '));
  return { ok: true };
}
/** Administrateur : import d'une fiche RH (lignes lues dans l'Excel par la page). apercu !== false → rien n'est écrit ; ecraser === true → remplace aussi les valeurs déjà saisies. */
function persoImporter_(req) {
  var u = admin_(req), lignes = (Array.isArray(req.lignes) ? req.lignes : []).slice(0, 400), apercu = req.apercu !== false;
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = bddFeuille_(), v = sh.getDataRange().getValues(), c = Annuaire.colonnes(v); if (c.erreur) throw new Error(c.erreur);
    var lu = Annuaire.lire(v), cols = persoColonnes_(sh, v, c, false);
    var plan = PERSO.planImport(lu.personnes, lignes, function (ligne, k) { return persoValeur_(v, ligne, cols[k]); }, req.ecraser === true);
    var tel = [];
    if (c.idx && c.idx.telephone >= 0) lignes.forEach(function (l) {   // téléphone : seulement s'il manque dans BDDORGA
      var r = PERSO.trouver(lu.personnes, l), n = String(l.telephone == null ? '' : l.telephone).replace(/[^\d+]/g, '');
      if (r.p && n.length >= 9 && !String(r.p.telephone || '').trim()) tel.push({ ligne: r.p.ligne, valeur: n });
    });
    if (!apercu) {
      cols = persoColonnes_(sh, v, c, true);
      plan.ecritures.forEach(function (e) { sh.getRange(e.ligne, cols[e.cle]).setNumberFormat('@').setValue(e.valeur); });
      tel.forEach(function (e) { sh.getRange(e.ligne, c.idx.telephone + 1).setValue(e.valeur); });
      Store.journal('perso_import', u.email, plan.personnes + ' personne(s), ' + plan.ecritures.length + ' valeur(s), ' + tel.length + ' téléphone(s)');
    }
    return { apercu: apercu, personnes: plan.personnes, valeurs: plan.ecritures.length, telephones: tel.length, deja: plan.deja, non_trouvees: plan.non_trouvees, ambigues: plan.ambigues, erreurs: plan.erreurs };
  } finally { lock.releaseLock(); }
}
/** Administrateur : extraction des données personnelles (toutes les personnes de BDDORGA, ou celles dont l'e-mail est donné). Tracée au journal. */
function persoExporter_(req) {
  var u = admin_(req), sh = bddFeuille_(), v = sh.getDataRange().getValues(), c = Annuaire.colonnes(v); if (c.erreur) throw new Error(c.erreur);
  var lu = Annuaire.lire(v), cols = persoColonnes_(sh, v, c, false), voulus = Array.isArray(req.emails) && req.emails.length ? req.emails.map(function (e) { return String(e).toLowerCase(); }) : null;
  var lignes = lu.personnes.filter(function (p) { return !voulus || voulus.indexOf(p.email) >= 0; }).map(function (p) {
    var o = { nom: p.nom, email: p.email, service: p.section || p.service || '', fonction: p.fonction || '', employeur: p.dependance || '' };
    PERSO.CHAMPS.forEach(function (ch) { o[ch.k] = persoValeur_(v, p.ligne, cols[ch.k]); }); return o;
  });
  Store.journal('perso_export', u.email, lignes.length + ' personne(s)');
  return { champs: PERSO.CHAMPS, lignes: lignes };
}
