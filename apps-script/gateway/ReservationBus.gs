/**
 * Demande de réservation de bus : même principe que « Réservation Vol », mais un seul mail peut contenir PLUSIEURS trajets
 * (chacun avec sa date et ses personnes). Le mail est adressé au prestataire de transport par défaut (réglage
 * « reservation_bus.destinataire », modifiable dans la page), le secrétariat est mis en copie et reçoit les réponses.
 * Les noms se choisissent dans l'organigramme ; chaque trajet envoyé est appris (propriété RESERVATION_BUS_TRAJETS) et proposé ensuite.
 * Droits : module « logistique », niveau 1 (les comptes prestataires n'y ont pas accès). Jamais d'envoi automatique.
 * S'appuie sur les fonctions pures de Reservation.gs (resaTrajet_, resaApprendre_, resaLigne_, resaEsc_, RESERVATION_SIGNATURE_…).
 */
var RESERVATION_BUS_DEST_DEFAUT_ = 'Sec-INFRA.RNS@Sonatrach.dz';   // tant que le prestataire n'est pas renseigné dans les Paramètres
var RESERVATION_BUS_TRAJETS_DEFAUT_ = {
  'RNS → OUARGLA': { n: 0, jours: {}, dernier: '' }, 'OUARGLA → RNS': { n: 0, jours: {}, dernier: '' },
  'HASSI MESSAOUD → RNS': { n: 0, jours: {}, dernier: '' }, 'RNS → HASSI MESSAOUD': { n: 0, jours: {}, dernier: '' }
};

/** Pur : « 2026-11-10 » → « 10/11/2026 ». */
function resaBusDate_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); if (!m) throw new Error('Date invalide.');
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1) throw new Error('Date invalide.');
  return m[3] + '/' + m[2] + '/' + m[1];
}
/** Pur : adresse e-mail plausible (une seule). */
function resaBusEmailOk_(s) { return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(String(s || '').trim()); }
/** Pur : « Nom . Fonction . Société . Rattaché… » (séparateur « . » comme dans le modèle du secrétariat). */
function resaBusLigne_(p) {
  var l = resaLigne_(p), reste = l.reste ? l.reste.split(/ {2,}/).join(' . ') : '';
  return { nom: l.nom, reste: reste };
}
/**
 * Pur : demande { trajets: [{ depart, destination, date, personnes: [{ civ, nom, fonction, societe, rattache }] }] }
 * → { sujet, trajets, texte, html, nb, blocs } ; lève une erreur claire si la demande est incomplète.
 */
function resaBusMail_(d) {
  var tr = (d && d.trajets || []).filter(function (t) { return t; });
  if (!tr.length) throw new Error('Ajoutez au moins un trajet.');
  if (tr.length > 10) throw new Error('10 trajets au plus par demande.');
  var total = 0, blocs = tr.map(function (t, i) {
    var n = ' (trajet ' + (i + 1) + ')';
    if (!t.date) throw new Error('Date manquante' + n + '.');
    var trajet = resaTrajet_(t.depart, t.destination), date = resaBusDate_(t.date);
    var tous = (t.personnes || []).filter(function (p) { return p; }), ps = tous.filter(function (p) { return String(p.nom || '').trim(); });
    if (!ps.length) throw new Error('Ajoutez au moins une personne' + n + '.');
    if (ps.length !== tous.length) throw new Error('Un nom est vide' + n + ' : complétez ou réduisez le nombre de personnes.');
    if (ps.length > 30) throw new Error('30 personnes au plus par trajet.');
    total += ps.length;
    return { trajet: trajet, date: date, iso: String(t.date), lignes: ps.map(resaBusLigne_) };
  });
  var intro = 'Nous vous demandons de bien vouloir réserver ' + (total > 1 ? total + ' places' : 'une place') + ' de bus sur ' + (blocs.length > 1 ? 'les trajets suivants :' : 'le trajet suivant :');
  var tete = function (b) { return b.trajet + '  le ' + b.date + ' au profit de :'; };
  var ligne = function (l) { return l.nom + (l.reste ? ' . ' + l.reste : ''); };
  var html = '<div style="font-family:Calibri,Arial,sans-serif;font-size:14px;color:#000"><p>Bonjour ;</p><p>' + resaEsc_(intro) + '</p>' +
    blocs.map(function (b) { return '<p style="margin-bottom:2px"><b>' + resaEsc_(b.trajet).replace(/ → /g, ' → ') + '&nbsp;&nbsp;le ' + resaEsc_(b.date) + ' au profit de :</b></p><ul style="margin-top:2px">' +
      b.lignes.map(function (l) { return '<li>' + resaEsc_(ligne(l)) + '</li>'; }).join('') + '</ul>'; }).join('') +
    '<p>Salutations .</p><br><div style="font-size:12px"><b>' + RESERVATION_SIGNATURE_.map(resaEsc_).join('<br>') + '</b></div></div>';
  var texte = 'Bonjour ;\n\n' + intro + '\n\n' + blocs.map(function (b) { return tete(b) + '\n' + b.lignes.map(function (l) { return ' - ' + ligne(l); }).join('\n'); }).join('\n\n') + '\n\nSalutations .\n\n' + RESERVATION_SIGNATURE_.join('\n');
  var trajets = blocs.map(function (b) { return b.trajet; });
  return { sujet: 'Reservation bus ' + trajets.filter(function (x, i) { return trajets.indexOf(x) === i; }).join(' / '), trajets: trajets, texte: texte, html: html, nb: total, blocs: blocs };
}

function resaBusTrajetsLire_() {
  try { var o = JSON.parse(PropertiesService.getScriptProperties().getProperty('RESERVATION_BUS_TRAJETS') || 'null'); if (o && typeof o === 'object' && Object.keys(o).length) return o; } catch (e) { /* illisible : trajets d'origine */ }
  return RESERVATION_BUS_TRAJETS_DEFAUT_;
}
function resaBusTrajetsEcrire_(t) { PropertiesService.getScriptProperties().setProperty('RESERVATION_BUS_TRAJETS', JSON.stringify(t)); }
function resaBusPrestataire_() {
  var mail = String(parametre_('reservation_bus.destinataire') || '').trim();
  return { nom: String(parametre_('reservation_bus.prestataire') || '').trim(), mail: resaBusEmailOk_(mail) ? mail : RESERVATION_BUS_DEST_DEFAUT_, configure: resaBusEmailOk_(mail) };
}

function reservationBusOrga_(req) {
  resaDroit_(req);
  var o = reservationOrga_(req), p = resaBusPrestataire_();
  return { personnes: o.personnes, trajets_table: resaBusTrajetsLire_(), prestataire: p.nom, destinataire: p.mail, configure: p.configure, copie: RESERVATION_BUS_DEST_DEFAUT_, mention: o.mention };
}
function reservationBusEnvoyer_(req) {
  var u = resaDroit_(req), dm = req.demande || {}, m = resaBusMail_(dm), p = resaBusPrestataire_();
  var dest = String(dm.destinataire || '').trim() || p.mail;
  if (!resaBusEmailOk_(dest)) throw new Error('Adresse du prestataire invalide.');
  var opts = { to: dest, subject: m.sujet, body: m.texte, htmlBody: m.html, replyTo: u.email, name: 'Division Infrastructure RNS' };
  if (dest.toLowerCase() !== RESERVATION_BUS_DEST_DEFAUT_.toLowerCase()) opts.cc = RESERVATION_BUS_DEST_DEFAUT_;
  MailApp.sendEmail(opts);
  try {
    var lock = LockService.getScriptLock(); lock.waitLock(10000);
    try { var t = resaBusTrajetsLire_(); m.blocs.forEach(function (b) { t = resaApprendre_(t, b.trajet, b.iso); }); resaBusTrajetsEcrire_(t); } finally { lock.releaseLock(); }
  } catch (e) { /* les trajets seront appris la prochaine fois */ }
  Store.journal('reservation_bus', u.email, m.sujet + ' · ' + m.nb + ' pers. · ' + dest);
  return { ok: true, count: m.nb, trajets: m.trajets.length, to: dest };
}
/** Retire un trajet de bus appris par erreur (niveau 2 sur Logistique). */
function reservationBusTrajetSupprimer_(req) {
  var u = Auth.userFromToken(req.token);
  if ((acces_(u).logistique || 0) < 2) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var t = resaBusTrajetsLire_(), cle = String(req.trajet || ''), n = {}; Object.keys(t).forEach(function (k) { if (k !== cle) n[k] = t[k]; });
  resaBusTrajetsEcrire_(n); Store.journal('reservation_bus_trajet_suppr', u.email, cle);
  return { trajets_table: resaBusTrajetsLire_() };
}
if (typeof module !== 'undefined') module.exports = { resaBusMail_: resaBusMail_, resaBusDate_: resaBusDate_, resaBusEmailOk_: resaBusEmailOk_, resaBusLigne_: resaBusLigne_ };
