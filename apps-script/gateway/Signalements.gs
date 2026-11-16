/**
 * SIGNALER ROUTE BARRÉE (page signalements.html, carte des puits) — alertes terrain : n'importe quel compte du portail signale un dessablage à faire (mécanique ou manuel),
 * une route barrée ou ensablée, ou un autre travail ; les responsables sont alertés par e-mail, suivent le traitement et rendent compte.
 *  - signal_creer     : tout compte connecté (module « signalement » niveau 1) ; 30 signalements par jour et par personne au plus ;
 *  - signal_liste     : niveau 1 = SES signalements ; avec accès à la carte des puits (module « puits ») = tous les signalements en cours (position comprise) ;
 *  - signal_statut    : niveau 2 (conducteurs, chefs de service, secrétariat) : pris en charge / réalisé / annulé / rouvert, avec une note ;
 *  - signal_prestataire : niveau 2 : transmet le signalement au prestataire de dessablage (jamais automatique, sauf réglage explicite).
 * QUI EST ALERTÉ (réglages de la page Paramètres, groupe « Signalements terrain ») : les conducteurs responsables du contrat de dessablage (sinon le service),
 * le service Travaux Entretien en copie, une adresse supplémentaire pour une route barrée ou une urgence, le prestataire seulement si on l'a demandé.
 * Partie PURE testée en Node (test/signalements.test.js).
 */
var Signal = (function () {
  var CATEGORIES = { dessablage: 'Dessablage', route: 'Route barrée ou ensablée', autre: 'Autres travaux' };
  var SOUS_TYPES = { mecanique: 'mécanique', manuel: 'manuel', inconnu: 'à préciser' };
  var STATUTS = { ouvert: 'Signalée', pris: 'Prise en charge', realise: 'Réalisée', annule: 'Annulée' };
  var TRANSITIONS = { ouvert: ['pris', 'realise', 'annule'], pris: ['ouvert', 'realise', 'annule'], realise: ['ouvert'], annule: ['ouvert'] };
  var PAR_JOUR = 30;
  function txt(s, n) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n); }
  function nombre(v) { var t = String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.'); if (!t) return null; var n = Number(t); return isNaN(n) ? null : n; }
  /** Signalement du navigateur → objet propre, ou lève une erreur lisible. */
  function valider(r) {
    r = r || {}; var cat = String(r.categorie || '');
    if (!CATEGORIES[cat]) throw new Error('Choisissez ce que vous signalez (dessablage, route barrée ou autre travaux)');
    var sous = cat === 'dessablage' ? (SOUS_TYPES[r.sous_type] ? r.sous_type : 'inconnu') : cat === 'autre' ? txt(r.sous_type, 60) : '';   // « autre » : la nature des travaux (liste réglable) ou un texte libre
    var lat = nombre(r.lat), lon = nombre(r.lon);
    if ((lat != null || lon != null) && (lat == null || lon == null || lat < -90 || lat > 90 || lon < -180 || lon > 180)) throw new Error('Position invalide');
    var puits = txt(r.puits, 40), lieu = txt(r.lieu, 120), desc = txt(r.description, 500);
    if (lat == null && !puits && !lieu) throw new Error('Indiquez où : votre position GPS, le nom du puits ou un repère');
    if (cat === 'autre' && !desc && !sous) throw new Error('Choisissez ou décrivez les travaux à faire');
    return { categorie: cat, sous_type: sous, urgence: r.urgence === 'urgent' ? 'urgent' : 'normal', puits: puits, lieu: lieu, lat: lat == null ? null : Math.round(lat * 1e6) / 1e6, lon: lon == null ? null : Math.round(lon * 1e6) / 1e6,
             precision: Math.max(0, Math.round(nombre(r.precision) || 0)), description: desc };
  }
  function titre(s) {
    var base = s.categorie === 'autre' && s.sous_type ? 'Travaux : ' + s.sous_type : CATEGORIES[s.categorie] + (s.categorie === 'dessablage' && s.sous_type && s.sous_type !== 'inconnu' ? ' ' + SOUS_TYPES[s.sous_type] : '');
    return base + (s.puits ? ' — ' + s.puits : '');
  }
  function emailOk(e) { return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(e || '').trim()); }
  function liste(adresses) { return (adresses || []).map(function (a) { return String(a && a.email || a || '').trim(); }).filter(emailOk); }
  function unique(l) { var vu = {}, out = []; l.forEach(function (e) { var k = e.toLowerCase(); if (!vu[k]) { vu[k] = 1; out.push(e); } }); return out; }
  /**
   * Qui prévenir : cfg = { service: [adresses], conducteurs: [...], urgence: [...], prestataire: adresse, prestataire_auto: bool }.
   * À : les conducteurs responsables du dessablage (pour un dessablage) sinon le service ; en copie : le service, l'adresse d'urgence (route barrée ou urgent), le prestataire seulement en mode automatique pour un dessablage.
   */
  function destinataires(s, cfg) {
    var service = liste(cfg.service), cond = liste(cfg.conducteurs), urg = liste(cfg.urgence), presta = cfg.prestataire_auto && s.categorie === 'dessablage' && emailOk(cfg.prestataire) ? [String(cfg.prestataire).trim()] : [];
    var a = unique(s.categorie === 'dessablage' && cond.length ? cond : service), cc = unique(service.concat((s.categorie === 'route' || s.urgence === 'urgent') ? urg : [], presta));
    var dejaA = {}; a.forEach(function (e) { dejaA[e.toLowerCase()] = 1; });
    cc = cc.filter(function (e) { return !dejaA[e.toLowerCase()]; });
    return { to: a, cc: cc };
  }
  function lienCarte(s) { return s.lat != null ? 'https://www.google.com/maps?q=' + s.lat + ',' + s.lon : ''; }
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  /** { sujet, texte, html } de l'alerte ; url = adresse de la page des signalements. */
  function message(s, par, url) {
    var lignes = [['Quoi', titre(s)], ['Urgence', s.urgence === 'urgent' ? 'URGENT' : 'normale'], ['Où', [s.puits, s.lieu].filter(Boolean).join(' — ') || 'voir la position'], ['Description', s.description || '—'], ['Signalé par', par]];
    if (s.lat != null) lignes.push(['Position', s.lat + ', ' + s.lon + (s.precision ? ' (±' + s.precision + ' m)' : '')]);
    var sujet = (s.urgence === 'urgent' || s.categorie === 'route' ? '⚠ ' : '') + 'Alerte terrain : ' + titre(s);
    var texte = lignes.map(function (l) { return l[0] + ' : ' + l[1]; }).join('\n') + (lienCarte(s) ? '\nCarte : ' + lienCarte(s) : '') + (url ? '\nSuivre et traiter : ' + url : '');
    var html = '<table style="font-family:Arial,sans-serif;font-size:14px;border-collapse:collapse">' + lignes.map(function (l) { return '<tr><td style="padding:3px 12px 3px 0;color:#6B7280">' + esc(l[0]) + '</td><td style="padding:3px 0"><b>' + esc(l[1]) + '</b></td></tr>'; }).join('') + '</table>'
      + (lienCarte(s) ? '<p><a href="' + esc(lienCarte(s)) + '">🗺️ Voir sur la carte</a></p>' : '') + (url ? '<p><a href="' + esc(url) + '">Suivre et traiter ce signalement dans le portail</a></p>' : '');
    return { sujet: sujet, texte: texte, html: html };
  }
  function transitionOk(de, vers) { return (TRANSITIONS[de] || []).indexOf(vers) >= 0; }
  return { CATEGORIES: CATEGORIES, SOUS_TYPES: SOUS_TYPES, STATUTS: STATUTS, PAR_JOUR: PAR_JOUR, valider: valider, titre: titre, destinataires: destinataires, message: message, transitionOk: transitionOk, emailOk: emailOk };
})();

// ---------- accès au classeur ----------
var SIGNAL_COLONNES_ = ['id', 'cree_le', 'par_email', 'par_nom', 'categorie', 'sous_type', 'urgence', 'puits', 'lieu', 'lat', 'lon', 'precision', 'description', 'statut', 'statut_par', 'statut_le', 'note', 'alerte', 'transmis_le'];
var SIGNAL_URL_ = 'https://rayanem-dev.github.io/DashBoard-Infra-v2/signalements.html';

function signalFeuille_() {
  var db = SpreadsheetApp.openById(prop_('DB_ID')), sh = db.getSheetByName('Signalements');
  if (!sh) { sh = db.insertSheet('Signalements'); sh.appendRow(SIGNAL_COLONNES_); sh.setFrozenRows(1); sh.getRange('A:A').setNumberFormat('@'); }
  return sh;
}
function signalLire_() {
  var v = signalFeuille_().getDataRange().getValues(), h = v[0].map(String), out = [];
  for (var i = 1; i < v.length; i += 1) { var o = { _ligne: i + 1 }; h.forEach(function (c, k) { o[c] = v[i][k]; }); if (o.id) out.push(o); }
  return out;
}
function signalPublic_(o, complet) {
  var r = { id: String(o.id), cree_le: String(o.cree_le), par_nom: String(o.par_nom || ''), categorie: String(o.categorie), sous_type: String(o.sous_type || ''), urgence: String(o.urgence || 'normal'), description: String(o.description || ''),
            statut: String(o.statut || 'ouvert'), statut_par: String(o.statut_par || ''), statut_le: String(o.statut_le || ''), note: String(o.note || ''), transmis_le: String(o.transmis_le || ''), titre: Signal.titre({ categorie: o.categorie, sous_type: o.sous_type, puits: o.puits }),
            lieu: String(o.lieu || ''), puits: String(o.puits || ''), lat: o.lat === '' || o.lat == null ? null : Number(o.lat), lon: o.lon === '' || o.lon == null ? null : Number(o.lon) };
  if (!complet) { r.par_email = String(o.par_email || ''); }
  return r;
}
function signalDroit_(req, min) {
  var u = Auth.userFromToken(req.token); if ((acces_(u).signalement || 0) < min) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  return u;
}
function signalConfig_() {
  var presta = String(parametre_('signalements.prestataire') || '').trim();
  return { travaux: String(parametre_('signalements.travaux') || '').split(',').map(function (t) { return t.trim(); }).filter(Boolean).slice(0, 20), service: parametreAdresses_('signalements.service'), conducteurs: parametreAdresses_('signalements.conducteurs'), urgence: parametreAdresses_('signalements.urgence'),
           prestataire: presta, prestataire_nom: String(parametre_('signalements.prestataire_nom') || '').trim(), prestataire_auto: Number(parametre_('signalements.prestataire_auto')) === 1 };
}
function signalEnvoyer_(opts) { MailApp.sendEmail(Object.assign({ name: 'Division Infrastructure RNS' }, opts)); }

function signalCreer_(req) {
  var u = signalDroit_(req, 1), s = Signal.valider(req.signalement), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var tout = signalLire_(), debut = new Date(); debut.setHours(0, 0, 0, 0);
    var aujourdhui = tout.filter(function (o) { return String(o.par_email).toLowerCase() === String(u.email).toLowerCase() && new Date(o.cree_le) >= debut; }).length;
    if (aujourdhui >= Signal.PAR_JOUR) throw new Error('Limite atteinte : ' + Signal.PAR_JOUR + ' alertes par jour');
    var recent = tout.filter(function (o) { return String(o.par_email).toLowerCase() === String(u.email).toLowerCase() && o.categorie === s.categorie && String(o.puits) === s.puits && String(o.lieu) === s.lieu && String(o.description) === s.description && Date.now() - new Date(o.cree_le).getTime() < 10 * 60000; })[0];
    if (recent) return { id: String(recent.id), alertes: 0, alerte: 'déjà enregistré', doublon: true };   // renvoi d'un envoi hors réseau déjà arrivé : pas de second e-mail
    var n = 0; tout.forEach(function (o) { var m = /^S-(\d+)$/.exec(String(o.id)); if (m) n = Math.max(n, Number(m[1])); });
    var id = 'S-' + (n + 1), maintenant = new Date().toISOString(), cfg = signalConfig_(), dest = Signal.destinataires(s, cfg), msg = Signal.message(s, u.nom || u.email, SIGNAL_URL_ + '?id=' + id), alerte = '';
    if (dest.to.length || dest.cc.length) {
      try { signalEnvoyer_({ to: (dest.to.length ? dest.to : dest.cc).join(','), cc: dest.to.length ? dest.cc.join(',') : '', subject: msg.sujet, body: msg.texte, htmlBody: msg.html, replyTo: u.email }); alerte = dest.to.concat(dest.cc).length + ' adresse(s)'; }
      catch (e) { alerte = 'échec : ' + e.message; }
    } else alerte = 'aucun destinataire configuré';
    var sh = signalFeuille_(), ligne = SIGNAL_COLONNES_.map(function (c) {
      var m2 = { id: id, cree_le: maintenant, par_email: u.email, par_nom: u.nom || '', categorie: s.categorie, sous_type: s.sous_type, urgence: s.urgence, puits: s.puits, lieu: s.lieu, lat: s.lat == null ? '' : s.lat, lon: s.lon == null ? '' : s.lon, precision: s.precision || '',
                 description: s.description, statut: 'ouvert', statut_par: '', statut_le: '', note: '', alerte: alerte, transmis_le: '' }; return m2[c] == null ? '' : m2[c]; });
    sh.getRange(sh.getLastRow() + 1, 1, 1, ligne.length).setValues([ligne]);
    Store.journal('alerte_terrain_creee', u.email, id + ' ' + Signal.titre(s));
    return { id: id, alertes: dest.to.length + dest.cc.length, alerte: alerte };
  } finally { lock.releaseLock(); }
}
function signalListe_(req) {
  var u = signalDroit_(req, 1), a = acces_(u), tout = signalLire_(), complet = (a.puits || 0) >= 1 || (a.signalement || 0) >= 2, limite = new Date(Date.now() - 30 * 864e5), moi = String(u.email).toLowerCase();
  var l = tout.filter(function (o) { return complet || String(o.par_email).toLowerCase() === moi; }).filter(function (o) { return String(o.statut) === 'ouvert' || String(o.statut) === 'pris' || new Date(o.statut_le || o.cree_le) >= limite; });
  var cfg = signalConfig_();
  return { signalements: l.map(function (o) { var r = signalPublic_(o, false); r.mien = String(o.par_email).toLowerCase() === moi; delete r.par_email; return r; }).sort(function (x, y) { return x.cree_le < y.cree_le ? 1 : -1; }),
           peut_traiter: (a.signalement || 0) >= 2, prestataire_configure: Signal.emailOk(cfg.prestataire), prestataire_nom: cfg.prestataire_nom, travaux: cfg.travaux, categories: Signal.CATEGORIES, statuts: Signal.STATUTS, voit_tout: complet };
}
function signalStatut_(req) {
  var u = signalDroit_(req, 2), vers = String(req.statut || ''), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = signalFeuille_(), l = signalLire_().filter(function (o) { return String(o.id) === String(req.id); })[0];
    if (!l) throw new Error('Alerte introuvable : actualisez la liste');
    if (!Signal.STATUTS[vers] || !Signal.transitionOk(String(l.statut || 'ouvert'), vers)) throw new Error('Ce changement de statut n\'est pas possible');
    var h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), maintenant = new Date().toISOString(), note = String(req.note || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    function poser(c, v) { sh.getRange(l._ligne, h.indexOf(c) + 1).setValue(v); }
    poser('statut', vers); poser('statut_par', u.nom || u.email); poser('statut_le', maintenant); if (note || vers === 'ouvert') poser('note', note);
    Store.journal('signalement_statut', u.email, l.id + ' → ' + vers);
    if ((vers === 'realise' || vers === 'annule') && Signal.emailOk(l.par_email) && String(l.par_email).toLowerCase() !== String(u.email).toLowerCase()) {   // retour au signaleur
      try { signalEnvoyer_({ to: l.par_email, subject: 'Votre alerte ' + l.id + ' : ' + Signal.STATUTS[vers].toLowerCase(), body: Signal.titre({ categorie: l.categorie, sous_type: l.sous_type, puits: l.puits }) + '\nStatut : ' + Signal.STATUTS[vers] + (note ? '\nNote : ' + note : '') + '\nPar : ' + (u.nom || u.email), replyTo: u.email }); } catch (e) { /* le statut est enregistré quand même */ }
    }
    return { id: l.id, statut: vers };
  } finally { lock.releaseLock(); }
}
function signalPrestataire_(req) {
  var u = signalDroit_(req, 2), cfg = signalConfig_(), l = signalLire_().filter(function (o) { return String(o.id) === String(req.id); })[0];
  if (!l) throw new Error('Alerte introuvable : actualisez la liste');
  if (!Signal.emailOk(cfg.prestataire)) throw new Error('Aucun prestataire de dessablage configuré : renseignez son adresse dans Paramètres (Signalements terrain)');
  var s = { categorie: l.categorie, sous_type: l.sous_type, urgence: l.urgence, puits: l.puits, lieu: l.lieu, lat: l.lat === '' ? null : Number(l.lat), lon: l.lon === '' ? null : Number(l.lon), precision: l.precision, description: l.description };
  var msg = Signal.message(s, l.par_nom || l.par_email, ''), service = Signal.destinataires(s, { service: cfg.service, conducteurs: [], urgence: [] }).to;
  signalEnvoyer_({ to: cfg.prestataire, cc: service.join(','), subject: msg.sujet + ' (' + l.id + ')', body: 'Bonjour,\n\nMerci d\'intervenir pour l\'alerte suivante.\n\n' + msg.texte + '\n\nCordialement,\n' + (u.nom || 'Division Infrastructure RNS'), replyTo: u.email });
  var sh = signalFeuille_(), h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), maintenant = new Date().toISOString();
  sh.getRange(l._ligne, h.indexOf('transmis_le') + 1).setValue(maintenant);
  Store.journal('signalement_prestataire', u.email, l.id + ' → ' + cfg.prestataire);
  return { id: l.id, transmis_le: maintenant };
}
if (typeof module !== 'undefined') module.exports = Signal;
