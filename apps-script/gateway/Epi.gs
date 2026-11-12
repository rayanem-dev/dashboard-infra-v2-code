/**
 * Dotation EPI et vestes en cuir : les tailles de chaque agent (haut, pantalon, pointure, veste en cuir).
 * Module « epi » : 1 = renseigner ses propres tailles · 2 = voir et renseigner celles des agents de son service, avec le récapitulatif à commander · 3 = toute la division, import de l'ancienne liste « Veste en cuir ».
 * Onglet « TaillesEPI » (email, haut, pantalon, jambe, chaussures, gants, bonnet, tete, veste_cuir, remarque, maj_le, maj_par). Une valeur déjà saisie n'est jamais écrasée par un import.
 */
var Epi = (function () {
  var HAUTS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];
  /** Table de correspondance des vestes : taille UK → { lettre, poitrine (cm) }. */
  var TABLE = [{ lettre: 'XS', poitrine: '85–90', uk: 36 }, { lettre: 'S', poitrine: '90–96', uk: 38 }, { lettre: 'M', poitrine: '96–102', uk: 40 }, { lettre: 'L', poitrine: '102–108', uk: 42 },
    { lettre: 'XL', poitrine: '108–114', uk: 44 }, { lettre: 'XXL', poitrine: '114–120', uk: 46 }, { lettre: '3XL', poitrine: '120–126', uk: 48 }];
  var ARTICLES = [['haut', 'T-shirt, veste, combinaison (haut)'], ['pantalon', 'Pantalon'], ['chaussures', 'Chaussures de sécurité'], ['veste_cuir', 'Veste / Parka (UK)']];

  function t(x) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); }
  function entier(x) { var s = t(x); return /^\d+$/.test(s) ? Number(s) : NaN; }
  /** Validation PURE : { champs } (seulement les valeurs fournies, normalisées) ou { erreur }. Une valeur vide efface la taille. */
  function valider(req) {
    var c = {}, v;
    if (req.haut !== undefined) { v = t(req.haut).toUpperCase().replace(/^XXXL$/, '3XL'); if (v && HAUTS.indexOf(v) < 0 && !(entier(v) >= 34 && entier(v) <= 64)) return { erreur: 'Taille du haut : XS, S, M, L, XL, XXL, 3XL, 4XL ou une taille numérique (34 à 64).' }; c.haut = v; }
    if (req.pantalon !== undefined) { v = t(req.pantalon); if (v && !(entier(v) >= 34 && entier(v) <= 140)) return { erreur: 'Pantalon : une taille numérique (34 à 66) ou un tour de taille en cm (60 à 140).' }; c.pantalon = v; }
    if (req.chaussures !== undefined) { v = t(req.chaussures); if (v && !(entier(v) >= 30 && entier(v) <= 52)) return { erreur: 'Pointure : un nombre entre 30 et 52.' }; c.chaussures = v; }
    if (req.veste_cuir !== undefined) { v = t(req.veste_cuir); if (v && !TABLE.some(function (x) { return String(x.uk) === v; })) return { erreur: 'Veste en cuir : une taille UK de 36 à 48 (36, 38, 40, 42, 44, 46 ou 48).' }; c.veste_cuir = v; }
    if (req.remarque !== undefined) { v = t(req.remarque); if (v.length > 200) return { erreur: 'Remarque : 200 caractères au plus.' }; c.remarque = v; }
    return { champs: c };
  }
  /** Taille UK correspondant à une lettre (et inversement) : aide à remplir la veste en cuir. */
  function ukDe(lettre) { var x = TABLE.filter(function (r) { return r.lettre === t(lettre).toUpperCase(); })[0]; return x ? x.uk : null; }
  function lettreDe(uk) { var x = TABLE.filter(function (r) { return String(r.uk) === t(uk); })[0]; return x ? x.lettre : null; }
  /** Les tailles indispensables sont-elles toutes données ? (le tour de tête n'est exigé que pour un bonnet ; la veste en cuir est facultative). */
  function manquants(l) {
    var m = []; l = l || {};
    if (!t(l.haut)) m.push('haut'); if (!t(l.pantalon)) m.push('pantalon'); if (!t(l.chaussures)) m.push('chaussures');
    return m;
  }
  /** Récapitulatif à commander : pour chaque article, le nombre de pièces par taille. lignes = tailles des agents. */
  function recap(lignes) {
    var out = {}, complets = 0;
    ['haut', 'pantalon', 'chaussures', 'veste_cuir'].forEach(function (a) { out[a] = {}; });
    (lignes || []).forEach(function (l) {
      if (!manquants(l).length) complets += 1;
      ['haut', 'pantalon', 'chaussures', 'veste_cuir'].forEach(function (a) { var v = t(l[a]); if (v) out[a][v] = (out[a][v] || 0) + 1; });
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
  // ---------- la liste finale (fichier de référence du secrétariat) ----------
  /** Taille UK correspondant à une mesure (taille supérieure si entre deux tailles) ; null hors de 30 à 48. */
  function ukArrondi(n) { n = Number(String(n == null ? '' : n).replace(',', '.')); if (!isFinite(n) || n < 30 || n > 48) return null; var r = TABLE.filter(function (x) { return x.uk >= n; })[0]; return r ? r.uk : null; }
  /** Lettre normalisée : « 2XL » → XXL, « xl » → XL ; '' si inconnue. */
  function lettreRef(x) { var v = t(x).toUpperCase().replace(/^2XL$/, 'XXL').replace(/^XXXL$/, '3XL'); return HAUTS.indexOf(v) >= 0 ? v : ''; }
  /** Les champs « liste » conservés pour l'export (genre, modèle de distribution, division, service, observation, taille EU du haut). */
  var REFS = ['genre', 'modele', 'div_ref', 'service_ref', 'obs_ref', 'ref1_eu'];
  /** Anciennes colonnes vidées à chaque remplacement : plus de deuxième référence, de choix, de jambe ni de gants. */
  var ANCIENNES = ['jambe', 'gants', 'bonnet', 'tete', 'remarque', 'ref1_lettre', 'ref1_parka', 'ref2_eu', 'ref2_lettre', 'ref2_parka', 'choix'];
  /** Tableau lu dans un classeur (première ligne = en-têtes) → lignes { matricule, nom, genre, division, service, modele, observation, pointure, eu, lettre, parka } ; erreur si les colonnes manquent. */
  function tableVersLignes(rows) {
    var n = function (v) { return t(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }, h = ((rows && rows[0]) || []).map(n);
    var col = function (re, k) { var i = -1, c = 0; h.forEach(function (v, j) { if (re.test(v)) { if (c === (k || 0) && i < 0) i = j; c += 1; } }); return i; };
    var c = { gen: col(/^genre/), mle: col(/^mle|matricule/), nom: col(/^nom/), pre: col(/^prenom/), div: col(/^division/), ser: col(/^service/), obs: col(/^observ/), mod: col(/^model/), poi: col(/pointure/), eu: col(/chiffre eu/, 0), lt: col(/lettre/, 0), pk: col(/parka/, 0) };
    if (c.mle < 0) return { erreur: 'Colonne « Mle » (matricule) introuvable.' };
    if (c.eu < 0 || c.lt < 0) return { erreur: 'Colonnes « taille en chiffre EU » et « taille en lettre USA » introuvables.' };
    var g = function (r, k) { return k < 0 ? '' : r[k]; };
    var lignes = rows.slice(1).filter(function (r) { return t(g(r, c.mle)); }).map(function (r) { return { matricule: t(r[c.mle]), nom: (t(g(r, c.nom)) + ' ' + t(g(r, c.pre))).trim(), genre: g(r, c.gen), division: g(r, c.div), service: g(r, c.ser), observation: g(r, c.obs), modele: g(r, c.mod), pointure: g(r, c.poi), eu: g(r, c.eu), lettre: g(r, c.lt), parka: g(r, c.pk) }; });
    return { lignes: lignes };
  }
  /**
   * Lignes de la liste finale { matricule, nom, genre, division, service, modele, observation, pointure, eu, lettre, parka } → un dossier par agent :
   *  haut (T-shirt · veste · combinaison) = la lettre ; pantalon = la même taille en chiffre (EU) ; chaussures = la pointure ; veste en cuir / parka = la taille UK de la lettre « parka ».
   * Les agents sont rapprochés des comptes par matricule puis par nom. Retourne { associes: [{ email, nom, champs }], inconnus, anomalies }.
   */
  function preparerListe(lignes, utilisateurs) {
    var cle = function (s) { return t(s).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, ''); };
    var nomCle = function (s) { return t(s).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z ]/g, ' ').split(' ').filter(Boolean).sort().join(' '); };
    var parMat = {}, parNom = {};
    (utilisateurs || []).forEach(function (u) { if (!u.email || String(u.actif) === '0') return; if (cle(u.matricule)) parMat[cle(u.matricule)] = u; if (nomCle(u.nom)) parNom[nomCle(u.nom)] = u; });
    var res = { associes: [], inconnus: [], anomalies: [] }, vus = {};
    (lignes || []).forEach(function (l) {
      var u = parMat[cle(l.matricule)] || parNom[nomCle(l.nom)];
      if (!u) { res.inconnus.push({ matricule: t(l.matricule), nom: t(l.nom) }); return; }
      if (vus[u.email]) return; vus[u.email] = 1;
      var lettre = lettreRef(l.lettre), eu = t(l.eu).replace(/\.0$/, ''), poi = t(l.pointure).replace(/\.0$/, ''), pk = lettreRef(l.parka), anom = [];
      if (t(l.lettre) && !lettre) anom.push('lettre « ' + t(l.lettre) + ' » inconnue');
      if (eu && !(entier(eu) >= 34 && entier(eu) <= 64)) { anom.push('taille « ' + eu + ' » hors 34 à 64'); eu = ''; }
      if (poi && !(entier(poi) >= 30 && entier(poi) <= 52)) { anom.push('pointure « ' + poi + ' » hors 30 à 52'); poi = ''; }
      if (t(l.parka) && !pk) anom.push('parka « ' + t(l.parka) + ' » inconnue');
      var c = { haut: lettre, pantalon: eu, chaussures: poi, veste_cuir: pk ? String(ukDe(pk) || '') : '', ref1_eu: eu,
        genre: t(l.genre).toUpperCase().slice(0, 2), modele: t(l.modele).slice(0, 40), div_ref: t(l.division).slice(0, 60), service_ref: t(l.service).slice(0, 60), obs_ref: t(l.observation).slice(0, 200) };
      ANCIENNES.forEach(function (k) { c[k] = ''; });
      if (anom.length) res.anomalies.push({ nom: u.nom, anomalies: anom });
      res.associes.push({ email: u.email, nom: u.nom, champs: c });
    });
    return res;
  }
  return { valider: valider, manquants: manquants, recap: recap, portee: portee, ukDe: ukDe, lettreDe: lettreDe, TABLE: TABLE, HAUTS: HAUTS, ARTICLES: ARTICLES, ukArrondi: ukArrondi, lettreRef: lettreRef, preparerListe: preparerListe, tableVersLignes: tableVersLignes, REFS: REFS, ANCIENNES: ANCIENNES };
})();
if (typeof module !== 'undefined') module.exports = Epi;

// ---------- serveur ----------
/** Classeur de la liste finale (Drive : Logistique › « Dotation EPI — liste finale »), remplaçable par la propriété de script EPI_LISTE_ID. */
var EPI_LISTE_ID_DEFAUT_ = '1C1-FxQE_OS0o-9dAHhW7Mn7VYH9eh0zLqvMHHmaebR8';
var EPI_CHAMPS_ = ['haut', 'pantalon', 'chaussures', 'veste_cuir', 'remarque'].concat(Epi.REFS);
function epiPrets_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('EPI_PRET2') === '1') { epiImportAuto_(); return; }
  try {
    var db = SpreadsheetApp.openById(prop_('DB_ID')), sh = db.getSheetByName('TaillesEPI');
    if (!sh) { sh = db.insertSheet('TaillesEPI'); sh.appendRow(SCHEMA_.TaillesEPI); sh.setFrozenRows(1); sh.getRange('A:Z').setNumberFormat('@'); }
    // colonnes ajoutées plus tard (références de taille) : posées à droite de celles qui existent, sans toucher aux données
    var ent = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
    SCHEMA_.TaillesEPI.forEach(function (c) { if (ent.indexOf(c) < 0) { ent.push(c); sh.getRange(1, ent.length).setValue(c); sh.getRange(1, ent.length, Math.max(sh.getMaxRows(), 2), 1).setNumberFormat('@'); } });
    props.setProperty('EPI_PRET2', '1'); epiImportAuto_(); try { CacheService.getScriptCache().remove('TBL_TaillesEPI'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}
function epiNiveau_(u) { var n = acces_(u).epi || 0; if (n < 1) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' }); return n; }
function epiLigne_(email) { var m = String(email || '').toLowerCase(), l = Store.table('TaillesEPI').filter(function (r) { return String(r.email).toLowerCase() === m; })[0] || {}; var o = {}; EPI_CHAMPS_.forEach(function (c) { o[c] = String(l[c] || ''); }); o.maj_le = String(l.maj_le || ''); o.maj_par = String(l.maj_par || ''); return o; }
/** Mes tailles + la table de correspondance et ce que je peux faire (niveau). */
function epiMoi_(req) {
  var u = Auth.userFromToken(req.token), niv = epiNiveau_(u); epiPrets_();
  var l = epiLigne_(u.email); return { niveau: niv, nom: Annuaire.nomAffichable(u.nom, u.email), tailles: l, manquants: Epi.manquants(l), table: Epi.TABLE };
}
/** Enregistre des tailles : les siennes, ou celles d'un agent de sa portée (niveau 2 : son service ; niveau 3 : tous). */
function epiEnregistrer_(req) {
  var u = Auth.userFromToken(req.token), niv = epiNiveau_(u); epiPrets_();
  var email = String(req.email || u.email).toLowerCase(), cible = Store.utilisateur(email);
  if (!cible || String(cible.actif) === '0') throw new Error('Agent inconnu');
  if (!Epi.portee(niv, u, cible)) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var r = Epi.valider(req); if (r.erreur) throw new Error(r.erreur);
  if (!Object.keys(r.champs).length) throw new Error('Rien à enregistrer.');
  r.champs.maj_le = new Date().toISOString(); r.champs.maj_par = u.email;
  Store.maj('TaillesEPI', { email: email }, r.champs);
  Store.journal('epi', u.email, email + ' : ' + Object.keys(r.champs).filter(function (k) { return k !== 'maj_le' && k !== 'maj_par'; }).join(', '));
  var l = epiLigne_(email); return { tailles: l, manquants: Epi.manquants(l) };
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
    EPI_CHAMPS_.forEach(function (c) { o[c] = String(l[c] || ''); }); o.maj_le = String(l.maj_le || ''); o.manquants = Epi.manquants(o); return o;
  }).sort(function (a, b) { return a.nom < b.nom ? -1 : 1; });
  return { niveau: niv, agents: agents, recap: Epi.recap(agents), table: Epi.TABLE };
}
/**
 * Remplace TOUTE la base des tailles par la liste finale (niveau 3) : lignes { matricule, nom, genre, division, service, modele, observation, pointure, eu, lettre, parka } lues par la page.
 * { apercu: true } = rien n'est écrit (comptes, anomalies, lignes sans compte). Sinon : l'ancienne base est d'abord sauvegardée dans le journal, vidée, puis réécrite d'après la liste.
 * Réponse : { apercu, agents, supprimes, inconnus: [...], anomalies: [...] }.
 */
function epiRemplacerBase_(req) {
  var u = Auth.userFromToken(req.token), niv = epiNiveau_(u); epiPrets_();
  if (niv < 3) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var lignes = req.lignes || [];
  if (req.source === 'drive') lignes = epiLignesDrive_();
  return epiRemplacerCoeur_(lignes, u.email, req.apercu === true);
}
/** Lit la liste finale déposée dans le Drive (feuille Google, première feuille). */
function epiLignesDrive_() {
  var id = PropertiesService.getScriptProperties().getProperty('EPI_LISTE_ID') || EPI_LISTE_ID_DEFAUT_, sh;
  try { sh = SpreadsheetApp.openById(id).getSheets()[0]; } catch (e) { throw new Error('Liste finale illisible dans le Drive (' + id + ') : ' + e.message + ' — la feuille doit être partagée avec le compte de la passerelle.'); }
  var lu = Epi.tableVersLignes(sh.getDataRange().getDisplayValues()); if (lu.erreur) throw new Error(lu.erreur); return lu.lignes;
}
/** Le remplacement lui-même : sauvegarde de l'ancienne base dans le journal, base vidée, puis réécrite d'après la liste. apercu = rien n'est écrit. */
function epiRemplacerCoeur_(lignes, par, apercu) {
  var rap = Epi.preparerListe((lignes || []).slice(0, 2000), Store.table('Utilisateurs')), avant = Store.table('TaillesEPI').filter(function (r) { return String(r.email || ''); });
  if (!rap.associes.length) throw new Error('Aucun agent de la liste ne correspond à un compte du portail : rien n\'est modifié.');
  if (apercu) return { apercu: true, agents: rap.associes.length, supprimes: avant.length, inconnus: rap.inconnus, anomalies: rap.anomalies };
  try { Store.journal('epi_base_avant', par, JSON.stringify(avant).slice(0, 45000)); } catch (e) { /* sauvegarde du journal : au mieux */ }   // l'ancienne base reste lisible dans le journal
  Store.supprimerTout('TaillesEPI', {});
  var maintenant = new Date().toISOString();
  rap.associes.forEach(function (a) { var c = a.champs; c.maj_le = maintenant; c.maj_par = par; Store.maj('TaillesEPI', { email: String(a.email).toLowerCase() }, c); });
  Store.journal('epi_base_remplacee', par, rap.associes.length + ' agent(s) d\'après la liste finale, ' + avant.length + ' ancienne(s) ligne(s) supprimée(s), ' + rap.inconnus.length + ' sans compte' + (rap.inconnus.length ? ' (' + rap.inconnus.map(function (i) { return i.nom || i.matricule; }).slice(0, 8).join(' ; ') + ')' : ''));
  return { apercu: false, agents: rap.associes.length, supprimes: avant.length, inconnus: rap.inconnus, anomalies: rap.anomalies };
}
/**
 * Import AUTOMATIQUE, une seule fois par liste : à la première utilisation du module après le déploiement, la liste finale du Drive remplace la base des tailles (sans rien à cliquer).
 * Mémorisé par l'identifiant de la liste (propriété EPI_LISTE_AUTO) ; 3 essais au plus en cas d'échec ; ne bloque jamais le module ; trace dans le journal.
 */
function epiImportAuto_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('EPI_LISTE_ID') || EPI_LISTE_ID_DEFAUT_;
  if (props.getProperty('EPI_LISTE_AUTO') === id) return;
  var essais = Number(props.getProperty('EPI_LISTE_ESSAIS_' + id) || 0); if (essais >= 3) return;
  var lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) return;
  try {
    if (props.getProperty('EPI_LISTE_AUTO') === id) return;
    props.setProperty('EPI_LISTE_ESSAIS_' + id, String(essais + 1));
    var r = epiRemplacerCoeur_(epiLignesDrive_(), 'import automatique', false);
    props.setProperty('EPI_LISTE_AUTO', id);
    Store.journal('epi_import_auto', 'import automatique', r.agents + ' agent(s), ' + r.supprimes + ' ancienne(s) ligne(s) remplacée(s), ' + r.inconnus.length + ' sans compte');
  } catch (e) { try { Store.journal('epi_import_auto_echec', 'import automatique', String(e && e.message || e).slice(0, 400)); } catch (x) { /* rien */ } }
  finally { try { lock.releaseLock(); } catch (e) { /* rien */ } }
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
  var service = String(req.service || '').replace(/\s+/g, ' ').trim().toLowerCase(), maj = req.mode === 'maj', organisme = String(req.organisme || '').replace(/\s+/g, ' ').trim().toUpperCase();
  var cibles = Store.table('Utilisateurs').filter(function (x) {
    if (!x.email || String(x.actif) === '0' || Droits.roleCanon(x.role) === 'guest' || Droits.roleCanon(x.role) === 'prestataire' || !Epi.portee(niv, u, x)) return false;
    if (service && String(x.service || '').replace(/\s+/g, ' ').trim().toLowerCase() !== service) return false;
    if (organisme && (String(x.dependance || '').replace(/\s+/g, ' ').trim().toUpperCase() || 'SONATRACH') !== organisme) return false;
    var m = String(x.email).toLowerCase();
    if (maj) return true;   // relance de mise à jour : tout l'organisme (ou la structure), même les dossiers complets
    return voulus ? !!voulus[m] : Epi.manquants(parMail[m] || {}).length > 0;
  });
  if (!cibles.length) return { envoyes: 0, sans_adresse: 0, restant: MailApp.getRemainingDailyQuota() };
  var site = parametre_('portail.site_url') || '', lien = site + 'epi.html', envoyes = 0, sans = 0, quota = MailApp.getRemainingDailyQuota();
  if (cibles.length > quota) throw new Error('Quota d\'e-mails du jour insuffisant : ' + quota + ' restant(s) pour ' + cibles.length + ' personne(s). Réessayez demain ou réduisez la liste.');
  var par = Annuaire.nomAffichable(u.nom, u.email), esc = function (t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  cibles.forEach(function (x) {
    var a = Annuaire.analyserEmail(x.email_contact || x.email); if (!a.valide) { sans += 1; return; }
    var l0 = parMail[String(x.email).toLowerCase()] || {}, actuelles = [l0.haut ? 'T-shirt · veste · combinaison : <b>' + esc(l0.haut) + '</b>' : '', l0.pantalon ? 'pantalon : <b>' + esc(l0.pantalon) + '</b>' : '', l0.chaussures ? 'pointure : <b>' + esc(l0.chaussures) + '</b>' : '', l0.veste_cuir ? 'veste en cuir / parka : <b>UK ' + esc(l0.veste_cuir) + ' · ' + esc(Epi.lettreDe(l0.veste_cuir) || '') + '</b>' : ''].filter(Boolean).join(' · ');
    var html = maj ?
      '<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:600px"><p>Bonjour ' + esc(Annuaire.nomAffichable(x.nom, x.email)) + ',</p>' +
      '<p>Pour la <b>dotation en équipements de protection individuelle (EPI)</b> et en vestes en cuir, nous mettons à jour les tailles.</p>' +
      '<p>' + (actuelles ? 'Vos tailles actuellement enregistrées : ' + actuelles + '.' : 'Aucune taille n\'est encore enregistrée pour vous.') + ' Merci de les <b>vérifier et de les corriger si besoin</b>.</p>' +
      '<p style="margin:18px 0"><a href="' + esc(lien) + '" style="background:#E85D04;color:#fff;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Vérifier mes tailles</a></p>' +
      '<p>Connectez-vous avec votre compte du portail (« Première connexion ou mot de passe oublié ? » si besoin).</p>' +
      '<p style="color:#666;font-size:12px">Message envoyé par ' + esc(par) + ' — Division Infrastructure RNS.</p></div>' :
      '<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:600px"><p>Bonjour ' + esc(Annuaire.nomAffichable(x.nom, x.email)) + ',</p>' +
      '<p>Pour la <b>dotation en équipements de protection individuelle (EPI)</b> et en vestes en cuir, merci de renseigner vos tailles : haut (T-shirt, veste, combinaison), pantalon, pointure et, si vous la souhaitez, veste en cuir.</p>' +
      '<p style="margin:18px 0"><a href="' + esc(lien) + '" style="background:#E85D04;color:#fff;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Renseigner mes tailles</a></p>' +
      '<p>Connectez-vous avec votre compte du portail (« Première connexion ou mot de passe oublié ? » si besoin). Vous pouvez modifier vos tailles plus tard, depuis « Mon profil » ou la même page.</p>' +
      '<p style="color:#666;font-size:12px">Message envoyé par ' + esc(par) + ' — Division Infrastructure RNS.</p></div>';
    MailApp.sendEmail({ to: a.propre, subject: maj ? 'Dotation EPI : vérifiez vos tailles' : 'Dotation EPI : renseignez vos tailles', htmlBody: html, replyTo: u.email, name: 'Division Infrastructure RNS' }); envoyes += 1;
  });
  Store.journal('epi_lien', u.email, (maj ? '[mise à jour' + (organisme ? ' · ' + organisme : '') + '] ' : '') + (service ? '[' + service + '] ' : '') + envoyes + ' e-mail(s) envoyé(s), ' + sans + ' sans adresse valide');
  return { envoyes: envoyes, sans_adresse: sans, restant: MailApp.getRemainingDailyQuota() };
}
/** Nombre de tailles manquantes de l'utilisateur (rappel sur l'accueil), 0 si le rappel est coupé dans Paramètres ou sans droit. */
function epiRappel_(u) {
  try { if ((acces_(u).epi || 0) < 1 || !optionActive_('epi.rappel_accueil')) return 0; epiPrets_(); return Epi.manquants(epiLigne_(u.email)).length; } catch (e) { return 0; }
}
