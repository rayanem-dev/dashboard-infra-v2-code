/**
 * Dotation EPI et vestes en cuir : les tailles de chaque agent (haut, pantalon, chaussures, gants, tour de tête si bonnet, veste en cuir).
 * Module « epi » : 1 = renseigner ses propres tailles · 2 = voir et renseigner celles des agents de son service, avec le récapitulatif à commander · 3 = toute la division, import de l'ancienne liste « Veste en cuir ».
 * Onglet « TaillesEPI » (email, haut, pantalon, jambe, chaussures, gants, bonnet, tete, veste_cuir, remarque, maj_le, maj_par). Une valeur déjà saisie n'est jamais écrasée par un import.
 */
var Epi = (function () {
  var HAUTS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];
  /** Table de correspondance des vestes : taille UK → { lettre, poitrine (cm) }. */
  var TABLE = [{ lettre: 'XS', poitrine: '85–90', uk: 36 }, { lettre: 'S', poitrine: '90–96', uk: 38 }, { lettre: 'M', poitrine: '96–102', uk: 40 }, { lettre: 'L', poitrine: '102–108', uk: 42 },
    { lettre: 'XL', poitrine: '108–114', uk: 44 }, { lettre: 'XXL', poitrine: '114–120', uk: 46 }, { lettre: '3XL', poitrine: '120–126', uk: 48 }];
  var ARTICLES = [['haut', 'T-shirt, veste, combinaison (haut)'], ['pantalon', 'Pantalon'], ['chaussures', 'Chaussures de sécurité'], ['tete', 'Bonnet / sous-casque'], ['veste_cuir', 'Veste en cuir (UK)']];

  function t(x) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); }
  function entier(x) { var s = t(x); return /^\d+$/.test(s) ? Number(s) : NaN; }
  /** Validation PURE : { champs } (seulement les valeurs fournies, normalisées) ou { erreur }. Une valeur vide efface la taille. */
  function valider(req) {
    var c = {}, v;
    if (req.haut !== undefined) { v = t(req.haut).toUpperCase().replace(/^XXXL$/, '3XL'); if (v && HAUTS.indexOf(v) < 0 && !(entier(v) >= 34 && entier(v) <= 64)) return { erreur: 'Taille du haut : XS, S, M, L, XL, XXL, 3XL, 4XL ou une taille numérique (34 à 64).' }; c.haut = v; }
    if (req.pantalon !== undefined) { v = t(req.pantalon); if (v && !(entier(v) >= 34 && entier(v) <= 140)) return { erreur: 'Pantalon : une taille numérique (34 à 66) ou un tour de taille en cm (60 à 140).' }; c.pantalon = v; }
    if (req.chaussures !== undefined) { v = t(req.chaussures); if (v && !(entier(v) >= 30 && entier(v) <= 52)) return { erreur: 'Pointure : un nombre entre 30 et 52.' }; c.chaussures = v; }
    if (req.bonnet !== undefined) c.bonnet = (req.bonnet === true || req.bonnet === '1' || req.bonnet === 1 || req.bonnet === 'oui') ? '1' : '';
    if (req.tete !== undefined) { v = t(req.tete); if (v && !(entier(v) >= 50 && entier(v) <= 66)) return { erreur: 'Tour de tête : en cm, entre 50 et 66.' }; c.tete = v; }
    if (req.veste_cuir !== undefined) { v = t(req.veste_cuir); if (v && !TABLE.some(function (x) { return String(x.uk) === v; })) return { erreur: 'Veste en cuir : une taille UK de 36 à 48 (36, 38, 40, 42, 44, 46 ou 48).' }; c.veste_cuir = v; }
    if (req.remarque !== undefined) { v = t(req.remarque); if (v.length > 200) return { erreur: 'Remarque : 200 caractères au plus.' }; c.remarque = v; }
    if (c.bonnet === '' && req.tete === undefined) c.tete = '';   // plus de bonnet demandé : pas de tour de tête
    if (c.tete && req.bonnet !== undefined && c.bonnet !== '1') return { erreur: 'Le tour de tête ne se renseigne que pour un bonnet ou un sous-casque (le casque de sécurité est réglable).' };
    return { champs: c };
  }
  /** Taille UK correspondant à une lettre (et inversement) : aide à remplir la veste en cuir. */
  function ukDe(lettre) { var x = TABLE.filter(function (r) { return r.lettre === t(lettre).toUpperCase(); })[0]; return x ? x.uk : null; }
  function lettreDe(uk) { var x = TABLE.filter(function (r) { return String(r.uk) === t(uk); })[0]; return x ? x.lettre : null; }
  /** Les tailles indispensables sont-elles toutes données ? (le tour de tête n'est exigé que pour un bonnet ; la veste en cuir est facultative). */
  function manquants(l) {
    var m = []; l = l || {};
    if (!t(l.haut)) m.push('haut'); if (!t(l.pantalon)) m.push('pantalon'); if (!t(l.chaussures)) m.push('chaussures');
    if (String(l.bonnet) === '1' && !t(l.tete)) m.push('tête');
    return m;
  }
  /** Récapitulatif à commander : pour chaque article, le nombre de pièces par taille. lignes = tailles des agents. */
  function recap(lignes) {
    var out = {}, complets = 0;
    ['haut', 'pantalon', 'chaussures', 'tete', 'veste_cuir'].forEach(function (a) { out[a] = {}; });
    (lignes || []).forEach(function (l) {
      if (!manquants(l).length) complets += 1;
      ['haut', 'pantalon', 'chaussures', 'veste_cuir'].forEach(function (a) { var v = t(l[a]); if (v) out[a][v] = (out[a][v] || 0) + 1; });
      if (String(l.bonnet) === '1' && t(l.tete)) out.tete[t(l.tete)] = (out.tete[t(l.tete)] || 0) + 1;
    });
    return { articles: out, agents: (lignes || []).length, complets: complets, incomplets: (lignes || []).length - complets };
  }
  /** Qui voit / modifie qui : niveau 3 = tout le monde ; niveau 2 = même service ; niveau 1 = soi-même. */
  function portee(niv, moi, x) {
    if (String(moi.email).toLowerCase() === String(x.email).toLowerCase()) return niv >= 1;
    if (niv >= 3) return true;
    var s = function (v) { return t(v).toLowerCase(); };
    return niv >= 2 && !!s(moi.service) && s(moi.service) === s(x.service);
  }
  /** Rapproche les lignes de l'ancienne liste (matricule, nom, taille) des comptes : { associes: [{ email, nom, taille }], inconnus: [ligne] } ; matricule d'abord, puis nom (mots dans le désordre). */
  function rapprocher(lignes, utilisateurs) {
    var cle = function (s) { return t(s).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/g, ''); };
    var nomCle = function (s) { return t(s).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z ]/g, ' ').split(' ').filter(Boolean).sort().join(' '); };
    var parMat = {}, parNom = {};
    (utilisateurs || []).forEach(function (u) { if (!u.email || String(u.actif) === '0') return; if (cle(u.matricule)) parMat[cle(u.matricule)] = u; if (nomCle(u.nom)) parNom[nomCle(u.nom)] = u; });
    var res = { associes: [], inconnus: [] }, vus = {};
    (lignes || []).forEach(function (l) {
      var taille = t(l.taille).replace(/\.0$/, ''), u = parMat[cle(l.matricule)] || parNom[nomCle(l.nom)];
      if (!u || !TABLE.some(function (r) { return String(r.uk) === taille; })) { res.inconnus.push({ matricule: t(l.matricule), nom: t(l.nom), taille: taille, raison: !u ? 'Aucun compte correspondant' : 'Taille non reconnue (36 à 48 attendu)' }); return; }
      if (vus[u.email]) return; vus[u.email] = 1; res.associes.push({ email: u.email, nom: u.nom, taille: taille });
    });
    return res;
  }

  // ---------- deux références de taille : la liste du service (« finale ») et la mesure Parka ----------
  /** Champs de références (en plus des tailles) : genre, modèle de distribution, division / service / observation de la liste, puis 2 groupes « chiffre · lettre · parka » et le choix de l'agent (1 ou 2). */
  var REFS = ['genre', 'modele', 'div_ref', 'service_ref', 'obs_ref', 'ref1_eu', 'ref1_lettre', 'ref1_parka', 'ref2_eu', 'ref2_lettre', 'ref2_parka', 'choix'];
  /** Taille UK de la table correspondant à une mesure : la taille supérieure (« entre deux tailles, prenez la plus grande ») ; null hors de 30 à 48. */
  function ukArrondi(n) { n = Number(String(n == null ? '' : n).replace(',', '.')); if (!isFinite(n) || n < 30 || n > 48) return null; var r = TABLE.filter(function (x) { return x.uk >= n; })[0]; return r ? r.uk : null; }
  /** Lettre de taille normalisée : « 2XL » → XXL, « xl » → XL ; '' si inconnue. */
  function lettreRef(x) { var v = t(x).toUpperCase().replace(/^2XL$/, 'XXL').replace(/^XXXL$/, '3XL'); return HAUTS.indexOf(v) >= 0 ? v : ''; }
  /** Les deux références diffèrent-elles (lettres) et l'agent n'a pas encore choisi ? */
  function ecart(l) { l = l || {}; return !!(lettreRef(l.ref1_lettre) && lettreRef(l.ref2_lettre) && lettreRef(l.ref1_lettre) !== lettreRef(l.ref2_lettre) && !t(l.choix)); }
  /**
   * Rapproche les lignes { matricule, nom, genre, division, service, modele, observation, pointure, eu1, l1, p1, eu2 } des comptes (matricule puis nom) et prépare les champs à écrire :
   * ref1 = la liste du service (chiffre EU, lettre USA, taille parka), ref2 = la mesure Parka (taille UK arrondie à la supérieure, lettre déduite de la table). Retourne { associes: [{ email, nom, champs, pointure, haut }], inconnus }.
   */
  function preparerRefs(lignes, utilisateurs, mode) {
    var cle = function (s) { return t(s).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, ''); };
    var nomCle = function (s) { return t(s).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z ]/g, ' ').split(' ').filter(Boolean).sort().join(' '); };
    var parMat = {}, parNom = {};
    (utilisateurs || []).forEach(function (u) { if (!u.email || String(u.actif) === '0') return; if (cle(u.matricule)) parMat[cle(u.matricule)] = u; if (nomCle(u.nom)) parNom[nomCle(u.nom)] = u; });
    var res = { associes: [], inconnus: [] }, vus = {};
    (lignes || []).forEach(function (l) {
      var u = parMat[cle(l.matricule)] || parNom[nomCle(l.nom)];
      if (!u) { res.inconnus.push({ matricule: t(l.matricule), nom: t(l.nom), raison: 'Aucun compte correspondant' }); return; }
      if (vus[u.email]) return; vus[u.email] = 1;
      var uk = ukArrondi(l.eu2), brut = t(l.eu2).replace(/\.0$/, ''), obs = t(l.observation), l1 = lettreRef(l.l1), p1 = lettreRef(l.p1);
      var c = { genre: t(l.genre).toUpperCase().slice(0, 2), modele: t(l.modele).slice(0, 40), div_ref: t(l.division).slice(0, 60), service_ref: t(l.service).slice(0, 60),
        ref1_eu: t(l.eu1).replace(/\.0$/, ''), ref1_lettre: l1, ref1_parka: p1, ref2_eu: uk ? String(uk) : '', ref2_lettre: uk ? lettreDe(uk) : '', ref2_parka: uk ? lettreDe(uk) : '' };
      var note = []; if (obs) note.push(obs); if (brut && uk && String(uk) !== brut) note.push('Parka : ' + brut + ' arrondi à ' + uk); if (brut && !uk) note.push('Parka : ' + brut + ' hors table (36 à 48)');
      c.obs_ref = note.join(' — ').slice(0, 200);
      if (mode === 'finale') {   // la liste finale est la SEULE référence : une seule série (EU · lettre · parka UK), tout autre référence ou choix est effacé, et les tailles du dossier s'alignent dessus
        var pk = ukArrondi(l.parka), pkBrut = t(l.parka).replace(/\.0$/, '');
        c.ref1_lettre = l1; c.ref1_parka = pk ? String(pk) : ''; c.ref2_eu = ''; c.ref2_lettre = ''; c.ref2_parka = ''; c.choix = '';
        var n2 = []; if (obs) n2.push(obs); if (pkBrut && pk && String(pk) !== pkBrut) n2.push('Parka : ' + pkBrut + ' arrondi à ' + pk); if (pkBrut && !pk) n2.push('Parka : ' + pkBrut + ' hors table (36 à 48)'); c.obs_ref = n2.join(' — ').slice(0, 200);
        var ap = {}; if (t(l.pointure)) ap.chaussures = t(l.pointure).replace(/\.0$/, ''); if (pk) ap.veste_cuir = String(pk);
        res.associes.push({ email: u.email, nom: u.nom, champs: c, appliquer: ap }); return;
      }
      res.associes.push({ email: u.email, nom: u.nom, champs: c, pointure: t(l.pointure).replace(/\.0$/, ''), haut: l1 });
    });
    return res;
  }
  /** Choix de l'agent entre les deux références : { champs } à écrire (haut en lettre, veste en cuir UK, choix) ou { erreur }. */
  function choisirRef(l, n) {
    n = String(n); l = l || {}; if (n !== '1' && n !== '2') return { erreur: 'Choix inconnu.' };
    var lettre = lettreRef(l['ref' + n + '_lettre']); if (!lettre) return { erreur: 'Cette référence n\'est pas renseignée.' };
    return { champs: { choix: n, haut: lettre, veste_cuir: String(ukDe(lettre) || '') } };
  }
  return { valider: valider, manquants: manquants, recap: recap, portee: portee, rapprocher: rapprocher, ukDe: ukDe, lettreDe: lettreDe, TABLE: TABLE, HAUTS: HAUTS, ARTICLES: ARTICLES, ukArrondi: ukArrondi, lettreRef: lettreRef, ecart: ecart, preparerRefs: preparerRefs, choisirRef: choisirRef, REFS: REFS };
})();
if (typeof module !== 'undefined') module.exports = Epi;

// ---------- serveur ----------
var EPI_CHAMPS_ = ['haut', 'pantalon', 'chaussures', 'bonnet', 'tete', 'veste_cuir', 'remarque'].concat(Epi.REFS);
function epiPrets_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('EPI_PRET2') === '1') return;
  try {
    var db = SpreadsheetApp.openById(prop_('DB_ID')), sh = db.getSheetByName('TaillesEPI');
    if (!sh) { sh = db.insertSheet('TaillesEPI'); sh.appendRow(SCHEMA_.TaillesEPI); sh.setFrozenRows(1); sh.getRange('A:Z').setNumberFormat('@'); }
    // colonnes ajoutées plus tard (références de taille) : posées à droite de celles qui existent, sans toucher aux données
    var ent = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
    SCHEMA_.TaillesEPI.forEach(function (c) { if (ent.indexOf(c) < 0) { ent.push(c); sh.getRange(1, ent.length).setValue(c); sh.getRange(1, ent.length, Math.max(sh.getMaxRows(), 2), 1).setNumberFormat('@'); } });
    props.setProperty('EPI_PRET2', '1'); try { CacheService.getScriptCache().remove('TBL_TaillesEPI'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}
function epiNiveau_(u) { var n = acces_(u).epi || 0; if (n < 1) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' }); return n; }
function epiLigne_(email) { var m = String(email || '').toLowerCase(), l = Store.table('TaillesEPI').filter(function (r) { return String(r.email).toLowerCase() === m; })[0] || {}; var o = {}; EPI_CHAMPS_.forEach(function (c) { o[c] = String(l[c] || ''); }); o.maj_le = String(l.maj_le || ''); o.maj_par = String(l.maj_par || ''); return o; }
/** Mes tailles + la table de correspondance et ce que je peux faire (niveau). */
function epiMoi_(req) {
  var u = Auth.userFromToken(req.token), niv = epiNiveau_(u); epiPrets_();
  var l = epiLigne_(u.email); return { niveau: niv, nom: Annuaire.nomAffichable(u.nom, u.email), tailles: l, manquants: Epi.manquants(l), ecart: Epi.ecart(l), table: Epi.TABLE };
}
/** Enregistre des tailles : les siennes, ou celles d'un agent de sa portée (niveau 2 : son service ; niveau 3 : tous). */
function epiEnregistrer_(req) {
  var u = Auth.userFromToken(req.token), niv = epiNiveau_(u); epiPrets_();
  var email = String(req.email || u.email).toLowerCase(), cible = Store.utilisateur(email);
  if (!cible || String(cible.actif) === '0') throw new Error('Agent inconnu');
  if (!Epi.portee(niv, u, cible)) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var r = Epi.valider(req); if (r.erreur) throw new Error(r.erreur);
  if (req.choix !== undefined && req.choix !== '') {   // choix entre les deux références de taille : la lettre du haut et la veste en cuir (UK) en découlent
    var ch = Epi.choisirRef(epiLigne_(email), req.choix); if (ch.erreur) throw new Error(ch.erreur);
    Object.keys(ch.champs).forEach(function (k) { r.champs[k] = ch.champs[k]; });
  }
  if (!Object.keys(r.champs).length) throw new Error('Rien à enregistrer.');
  r.champs.maj_le = new Date().toISOString(); r.champs.maj_par = u.email;
  Store.maj('TaillesEPI', { email: email }, r.champs);
  Store.journal('epi', u.email, email + ' : ' + Object.keys(r.champs).filter(function (k) { return k !== 'maj_le' && k !== 'maj_par'; }).join(', '));
  var l = epiLigne_(email); return { tailles: l, manquants: Epi.manquants(l), ecart: Epi.ecart(l) };
}
/** Liste des agents de la portée avec leurs tailles, et le récapitulatif à commander (niveau 2 ou 3). */
function epiListe_(req) {
  var u = Auth.userFromToken(req.token), niv = epiNiveau_(u); epiPrets_();
  if (niv < 2) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var parMail = {}; Store.table('TaillesEPI').forEach(function (r) { parMail[String(r.email).toLowerCase()] = r; });
  var agents = Store.table('Utilisateurs').filter(function (x) {
    return x.email && String(x.actif) !== '0' && Droits.roleCanon(x.role) !== 'guest' && Epi.portee(niv, u, x);   /* prestataires et organismes compris : les responsables saisissent leurs tailles */
  }).map(function (x) {
    var l = parMail[String(x.email).toLowerCase()] || {}, o = { email: x.email, nom: Annuaire.nomAffichable(x.nom, x.email), matricule: x.matricule || '', organisme: String(x.dependance || '').replace(/\s+/g, ' ').trim() || 'SONATRACH', prestataire: Droits.roleCanon(x.role) === 'prestataire', service: String(x.service || '').replace(/\s+/g, ' ').trim(), fonction: x.fonction || '' };
    EPI_CHAMPS_.forEach(function (c) { o[c] = String(l[c] || ''); }); o.maj_le = String(l.maj_le || ''); o.manquants = Epi.manquants(o); o.ecart = Epi.ecart(o); return o;
  }).sort(function (a, b) { return a.nom < b.nom ? -1 : 1; });
  return { niveau: niv, agents: agents, recap: Epi.recap(agents), table: Epi.TABLE };
}
/**
 * Import de l'ancienne liste « Veste en cuir » (niveau 3) : lignes { matricule, nom, taille } lues dans le fichier Excel par la page ; rapprochées des comptes par matricule puis par nom.
 * Une taille de veste déjà saisie n'est jamais écrasée. Réponse : { importes, deja, inconnus: [...] }.
 */
function epiImporterVestes_(req) {
  var u = Auth.userFromToken(req.token), niv = epiNiveau_(u); epiPrets_();
  if (niv < 3) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var lignes = (req.lignes || []).slice(0, 2000), rap = Epi.rapprocher(lignes, Store.table('Utilisateurs')), importes = 0, deja = 0;
  rap.associes.forEach(function (a) {
    var l = epiLigne_(a.email); if (l.veste_cuir) { deja += 1; return; }
    Store.maj('TaillesEPI', { email: String(a.email).toLowerCase() }, { veste_cuir: a.taille, maj_le: new Date().toISOString(), maj_par: u.email }); importes += 1;
  });
  Store.journal('epi_import_vestes', u.email, importes + ' taille(s) de veste importée(s), ' + deja + ' déjà renseignée(s), ' + rap.inconnus.length + ' non rapprochée(s)');
  return { importes: importes, deja: deja, inconnus: rap.inconnus };
}

/**
 * Import des deux références de taille (niveau 3) : lignes { matricule, nom, genre, division, service, modele, observation, pointure, eu1, l1, p1, eu2 } lues par la page dans la liste finale (ref 1)
 * et dans le fichier Parka (ref 2 : mesure UK). Les références sont toujours remplacées ; la pointure et la lettre du haut ne remplissent que les cases encore vides (jamais d'écrasement d'une taille saisie).
 * Réponse : { importes, ecarts (références différentes), inconnus: [...] }.
 */
function epiImporterRefs_(req) {
  var u = Auth.userFromToken(req.token), niv = epiNiveau_(u); epiPrets_();
  if (niv < 3) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var finale = req.mode === 'finale', rap = Epi.preparerRefs((req.lignes || []).slice(0, 2000), Store.table('Utilisateurs'), finale ? 'finale' : ''), importes = 0, ecarts = 0, remplisHaut = 0, remplisPointure = 0, refsChangees = 0, ecrasees = 0, exemples = [];
  rap.associes.forEach(function (a) {
    var l = epiLigne_(a.email), champs = a.champs;
    if (finale) {
      // la liste finale fait foi pour la POINTURE et la VESTE (parka) : ses valeurs REMPLACENT celles du dossier ; le reste (haut, pantalon, bonnet, remarque) est conservé
      Object.keys(a.appliquer || {}).forEach(function (k) { if (l[k] && l[k] !== a.appliquer[k]) { ecrasees += 1; if (exemples.length < 6) exemples.push(a.nom + ' — ' + k + ' : ' + l[k] + ' → ' + a.appliquer[k]); } champs[k] = a.appliquer[k]; });
      if (l.ref2_eu || l.ref2_lettre || l.choix) refsChangees += 1;
    } else {
      // Aucune taille déjà saisie n'est écrasée : la pointure et la lettre du haut ne remplissent que les cases vides ; seules les colonnes « références » (nouvelles) sont écrites
      if (!l.chaussures && a.pointure) { champs.chaussures = a.pointure; remplisPointure += 1; }
      if (!l.haut && a.haut) { champs.haut = a.haut; remplisHaut += 1; }
      if (['ref1_eu', 'ref1_lettre', 'ref2_eu', 'ref2_lettre'].some(function (k) { return l[k] && l[k] !== champs[k]; })) refsChangees += 1;
    }
    var apres = {}; Object.keys(l).forEach(function (k) { apres[k] = l[k]; }); Object.keys(champs).forEach(function (k) { apres[k] = champs[k]; }); if (Epi.ecart(apres)) ecarts += 1;
    importes += 1;
    if (req.apercu === true) return;   // aperçu : rien n'est écrit
    champs.maj_le = new Date().toISOString(); champs.maj_par = u.email;
    Store.maj('TaillesEPI', { email: String(a.email).toLowerCase() }, champs);
  });
  if (req.apercu !== true) Store.journal('epi_import_refs', u.email, (finale ? '[liste finale = référence unique] ' : '') + importes + ' agent(s), ' + (finale ? ecrasees + ' valeur(s) remplacée(s), ' : ecarts + ' écart(s) entre les deux références, ') + rap.inconnus.length + ' non rapproché(s)');
  return { apercu: req.apercu === true, finale: finale, importes: importes, ecarts: ecarts, ecrasees: ecrasees, exemples: exemples, remplis_haut: remplisHaut, remplis_pointure: remplisPointure, refs_remplacees: refsChangees, inconnus: rap.inconnus };
}

/**
 * Envoie le lien de la page « Dotation EPI » par e-mail (AU CLIC SEULEMENT) aux agents de la portée de l'appelant (niveau 2 : son service ; niveau 3 : tous) :
 * par défaut ceux dont le dossier est incomplet, sinon la liste `emails` demandée (toujours limitée à la portée). Un e-mail par personne, à son adresse de contact.
 * Réponse : { envoyes, sans_adresse, restant (quota du jour) }.
 */
function epiEnvoyerLien_(req) {
  var u = Auth.userFromToken(req.token), niv = epiNiveau_(u); epiPrets_();
  if (niv < 2) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var parMail = {}; Store.table('TaillesEPI').forEach(function (r) { parMail[String(r.email).toLowerCase()] = r; });
  var voulus = null; if (req.emails && req.emails.length) { voulus = {}; req.emails.forEach(function (e) { voulus[String(e).toLowerCase()] = 1; }); }
  var ecartSeul = req.mode === 'ecart', service = String(req.service || '').replace(/\s+/g, ' ').trim().toLowerCase();
  var cibles = Store.table('Utilisateurs').filter(function (x) {
    if (!x.email || String(x.actif) === '0' || Droits.roleCanon(x.role) === 'guest' || Droits.roleCanon(x.role) === 'prestataire' || !Epi.portee(niv, u, x)) return false;
    if (service && String(x.service || '').replace(/\s+/g, ' ').trim().toLowerCase() !== service) return false;
    var m = String(x.email).toLowerCase(); if (ecartSeul) return Epi.ecart(parMail[m] || {});
    return voulus ? !!voulus[m] : Epi.manquants(parMail[m] || {}).length > 0;
  });
  if (!cibles.length) return { envoyes: 0, sans_adresse: 0, restant: MailApp.getRemainingDailyQuota() };
  var site = parametre_('portail.site_url') || '', lien = site + 'epi.html', envoyes = 0, sans = 0, quota = MailApp.getRemainingDailyQuota();
  if (cibles.length > quota) throw new Error('Quota d\'e-mails du jour insuffisant : ' + quota + ' restant(s) pour ' + cibles.length + ' personne(s). Réessayez demain ou réduisez la liste.');
  var par = Annuaire.nomAffichable(u.nom, u.email), esc = function (t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  cibles.forEach(function (x) {
    var a = Annuaire.analyserEmail(x.email_contact || x.email); if (!a.valide) { sans += 1; return; }
    var l0 = parMail[String(x.email).toLowerCase()] || {}, deux = ecartSeul ? esc((l0.ref1_eu || '') + '-' + (l0.ref1_lettre || '')) + '</b> (liste du service) et <b>' + esc((l0.ref2_eu || '') + '-' + (l0.ref2_lettre || '')) + '</b> (mesure Parka)' : '';
    var html = ecartSeul ? '<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:600px"><p>Bonjour ' + esc(Annuaire.nomAffichable(x.nom, x.email)) + ',</p>' +
      '<p>Pour la <b>dotation en équipements de protection individuelle (EPI)</b> et en vestes en cuir, deux tailles différentes ont été relevées pour vous : <b>' + deux + '.</p>' +
      '<p>Merci d\'ouvrir la page et de <b>choisir celle qui vous va</b> (vous pouvez aussi corriger les autres tailles).</p>' +
      '<p style="margin:18px 0"><a href="' + esc(lien) + '" style="background:#E85D04;color:#fff;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Choisir ma taille</a></p>' +
      '<p>Connectez-vous avec votre compte du portail (« Première connexion ou mot de passe oublié ? » si besoin).</p>' +
      '<p style="color:#666;font-size:12px">Message envoyé par ' + esc(par) + ' — Division Infrastructure RNS.</p></div>' :
      '<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:600px"><p>Bonjour ' + esc(Annuaire.nomAffichable(x.nom, x.email)) + ',</p>' +
      '<p>Pour la <b>dotation en équipements de protection individuelle (EPI)</b> et en vestes en cuir, merci de renseigner vos tailles : haut (T-shirt, veste, combinaison), pantalon, pointure et, si vous la souhaitez, veste en cuir.</p>' +
      '<p style="margin:18px 0"><a href="' + esc(lien) + '" style="background:#E85D04;color:#fff;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Renseigner mes tailles</a></p>' +
      '<p>Connectez-vous avec votre compte du portail (« Première connexion ou mot de passe oublié ? » si besoin). Vous pouvez modifier vos tailles plus tard, depuis « Mon profil » ou la même page.</p>' +
      '<p style="color:#666;font-size:12px">Message envoyé par ' + esc(par) + ' — Division Infrastructure RNS.</p></div>';
    MailApp.sendEmail({ to: a.propre, subject: ecartSeul ? 'Dotation EPI : choisissez votre taille' : 'Dotation EPI : renseignez vos tailles', htmlBody: html, replyTo: u.email, name: 'Division Infrastructure RNS' }); envoyes += 1;
  });
  Store.journal('epi_lien', u.email, (ecartSeul ? '[écarts' + (service ? ' · ' + service : '') + '] ' : '') + envoyes + ' e-mail(s) envoyé(s), ' + sans + ' sans adresse valide');
  return { envoyes: envoyes, sans_adresse: sans, restant: MailApp.getRemainingDailyQuota() };
}
/** Nombre de tailles manquantes de l'utilisateur (rappel sur l'accueil), 0 si le rappel est coupé dans Paramètres ou sans droit. */
function epiRappel_(u) {
  try { if ((acces_(u).epi || 0) < 1 || !optionActive_('epi.rappel_accueil')) return 0; epiPrets_(); return Epi.manquants(epiLigne_(u.email)).length; } catch (e) { return 0; }
}
