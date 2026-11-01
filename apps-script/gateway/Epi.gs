/**
 * Dotation EPI et vestes en cuir : les tailles de chaque agent (haut, pantalon, chaussures, gants, tour de tête si bonnet, veste en cuir).
 * Module « epi » : 1 = renseigner ses propres tailles · 2 = voir et renseigner celles des agents de son service, avec le récapitulatif à commander · 3 = toute la division, import de l'ancienne liste « Veste en cuir ».
 * Onglet « TaillesEPI » (email, haut, pantalon, jambe, chaussures, gants, bonnet, tete, veste_cuir, remarque, maj_le, maj_par). Une valeur déjà saisie n'est jamais écrasée par un import.
 */
var Epi = (function () {
  var HAUTS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'], GANTS = ['S', 'M', 'L', 'XL', 'XXL'];
  /** Table de correspondance des vestes : taille UK → { lettre, poitrine (cm) }. */
  var TABLE = [{ lettre: 'XS', poitrine: '85–90', uk: 36 }, { lettre: 'S', poitrine: '90–96', uk: 38 }, { lettre: 'M', poitrine: '96–102', uk: 40 }, { lettre: 'L', poitrine: '102–108', uk: 42 },
    { lettre: 'XL', poitrine: '108–114', uk: 44 }, { lettre: 'XXL', poitrine: '114–120', uk: 46 }, { lettre: '3XL', poitrine: '120–126', uk: 48 }];
  var ARTICLES = [['haut', 'T-shirt, veste, combinaison (haut)'], ['pantalon', 'Pantalon'], ['chaussures', 'Chaussures de sécurité'], ['gants', 'Gants'], ['tete', 'Bonnet / sous-casque'], ['veste_cuir', 'Veste en cuir (UK)']];

  function t(x) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); }
  function entier(x) { var s = t(x); return /^\d+$/.test(s) ? Number(s) : NaN; }
  /** Validation PURE : { champs } (seulement les valeurs fournies, normalisées) ou { erreur }. Une valeur vide efface la taille. */
  function valider(req) {
    var c = {}, v;
    if (req.haut !== undefined) { v = t(req.haut).toUpperCase().replace(/^XXXL$/, '3XL'); if (v && HAUTS.indexOf(v) < 0 && !(entier(v) >= 34 && entier(v) <= 64)) return { erreur: 'Taille du haut : XS, S, M, L, XL, XXL, 3XL, 4XL ou une taille numérique (34 à 64).' }; c.haut = v; }
    if (req.pantalon !== undefined) { v = t(req.pantalon); if (v && !(entier(v) >= 34 && entier(v) <= 140)) return { erreur: 'Pantalon : une taille numérique (34 à 66) ou un tour de taille en cm (60 à 140).' }; c.pantalon = v; }
    if (req.jambe !== undefined) { v = t(req.jambe); if (v && !(entier(v) >= 60 && entier(v) <= 120)) return { erreur: 'Longueur de jambe : en cm, entre 60 et 120.' }; c.jambe = v; }
    if (req.chaussures !== undefined) { v = t(req.chaussures); if (v && !(entier(v) >= 30 && entier(v) <= 52)) return { erreur: 'Pointure : un nombre entre 30 et 52.' }; c.chaussures = v; }
    if (req.gants !== undefined) { v = t(req.gants).toUpperCase(); if (v && GANTS.indexOf(v) < 0 && !(entier(v) >= 6 && entier(v) <= 12)) return { erreur: 'Gants : S, M, L, XL, XXL ou une taille numérique (6 à 12).' }; c.gants = v; }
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
    if (!t(l.haut)) m.push('haut'); if (!t(l.pantalon)) m.push('pantalon'); if (!t(l.chaussures)) m.push('chaussures'); if (!t(l.gants)) m.push('gants');
    if (String(l.bonnet) === '1' && !t(l.tete)) m.push('tête');
    return m;
  }
  /** Récapitulatif à commander : pour chaque article, le nombre de pièces par taille. lignes = tailles des agents. */
  function recap(lignes) {
    var out = {}, complets = 0;
    ['haut', 'pantalon', 'chaussures', 'gants', 'tete', 'veste_cuir'].forEach(function (a) { out[a] = {}; });
    (lignes || []).forEach(function (l) {
      if (!manquants(l).length) complets += 1;
      ['haut', 'pantalon', 'chaussures', 'gants', 'veste_cuir'].forEach(function (a) { var v = t(l[a]); if (v) out[a][v] = (out[a][v] || 0) + 1; });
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
  return { valider: valider, manquants: manquants, recap: recap, portee: portee, rapprocher: rapprocher, ukDe: ukDe, lettreDe: lettreDe, TABLE: TABLE, HAUTS: HAUTS, GANTS: GANTS, ARTICLES: ARTICLES };
})();
if (typeof module !== 'undefined') module.exports = Epi;

// ---------- serveur ----------
var EPI_CHAMPS_ = ['haut', 'pantalon', 'jambe', 'chaussures', 'gants', 'bonnet', 'tete', 'veste_cuir', 'remarque'];
function epiPrets_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('EPI_PRET') === '1') return;
  try {
    var db = SpreadsheetApp.openById(prop_('DB_ID'));
    if (!db.getSheetByName('TaillesEPI')) { var sh = db.insertSheet('TaillesEPI'); sh.appendRow(SCHEMA_.TaillesEPI); sh.setFrozenRows(1); sh.getRange('A:Z').setNumberFormat('@'); }
    props.setProperty('EPI_PRET', '1'); try { CacheService.getScriptCache().remove('TBL_TaillesEPI'); } catch (e) {}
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
 * Envoie le lien de la page « Dotation EPI » par e-mail (AU CLIC SEULEMENT) aux agents de la portée de l'appelant (niveau 2 : son service ; niveau 3 : tous) :
 * par défaut ceux dont le dossier est incomplet, sinon la liste `emails` demandée (toujours limitée à la portée). Un e-mail par personne, à son adresse de contact.
 * Réponse : { envoyes, sans_adresse, restant (quota du jour) }.
 */
function epiEnvoyerLien_(req) {
  var u = Auth.userFromToken(req.token), niv = epiNiveau_(u); epiPrets_();
  if (niv < 2) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var parMail = {}; Store.table('TaillesEPI').forEach(function (r) { parMail[String(r.email).toLowerCase()] = r; });
  var voulus = null; if (req.emails && req.emails.length) { voulus = {}; req.emails.forEach(function (e) { voulus[String(e).toLowerCase()] = 1; }); }
  var cibles = Store.table('Utilisateurs').filter(function (x) {
    if (!x.email || String(x.actif) === '0' || Droits.roleCanon(x.role) === 'guest' || Droits.roleCanon(x.role) === 'prestataire' || !Epi.portee(niv, u, x)) return false;
    var m = String(x.email).toLowerCase(); return voulus ? !!voulus[m] : Epi.manquants(parMail[m] || {}).length > 0;
  });
  if (!cibles.length) return { envoyes: 0, sans_adresse: 0, restant: MailApp.getRemainingDailyQuota() };
  var site = parametre_('portail.site_url') || '', lien = site + 'epi.html', envoyes = 0, sans = 0, quota = MailApp.getRemainingDailyQuota();
  if (cibles.length > quota) throw new Error('Quota d\'e-mails du jour insuffisant : ' + quota + ' restant(s) pour ' + cibles.length + ' personne(s). Réessayez demain ou réduisez la liste.');
  var par = Annuaire.nomAffichable(u.nom, u.email), esc = function (t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  cibles.forEach(function (x) {
    var a = Annuaire.analyserEmail(x.email_contact || x.email); if (!a.valide) { sans += 1; return; }
    var html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:600px"><p>Bonjour ' + esc(Annuaire.nomAffichable(x.nom, x.email)) + ',</p>' +
      '<p>Pour la <b>dotation en équipements de protection individuelle (EPI)</b> et en vestes en cuir, merci de renseigner vos tailles : haut (T-shirt, veste, combinaison), pantalon, pointure, gants et, si vous la souhaitez, veste en cuir.</p>' +
      '<p style="margin:18px 0"><a href="' + esc(lien) + '" style="background:#E85D04;color:#fff;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Renseigner mes tailles</a></p>' +
      '<p>Connectez-vous avec votre compte du portail (« Première connexion ou mot de passe oublié ? » si besoin). Vous pouvez modifier vos tailles plus tard, depuis « Mon profil » ou la même page.</p>' +
      '<p style="color:#666;font-size:12px">Message envoyé par ' + esc(par) + ' — Division Infrastructure RNS.</p></div>';
    MailApp.sendEmail({ to: a.propre, subject: 'Dotation EPI : renseignez vos tailles', htmlBody: html, replyTo: u.email, name: 'Division Infrastructure RNS' }); envoyes += 1;
  });
  Store.journal('epi_lien', u.email, envoyes + ' e-mail(s) envoyé(s), ' + sans + ' sans adresse valide');
  return { envoyes: envoyes, sans_adresse: sans, restant: MailApp.getRemainingDailyQuota() };
}
/** Nombre de tailles manquantes de l'utilisateur (rappel sur l'accueil), 0 si le rappel est coupé dans Paramètres ou sans droit. */
function epiRappel_(u) {
  try { if ((acces_(u).epi || 0) < 1 || !optionActive_('epi.rappel_accueil')) return 0; epiPrets_(); return Epi.manquants(epiLigne_(u.email)).length; } catch (e) { return 0; }
}
