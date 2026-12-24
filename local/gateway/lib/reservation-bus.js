// Réservation de bus (apps-script/gateway/ReservationBus.gs) : même logique pure (resaBusMail_, resaBusDate_,
// resaBusEmailOk_, resaBusLigne_, réutilisées telles quelles), trajets appris dans « parametres » (JSON) au
// lieu de PropertiesService. ReservationBus.gs référence directement les globales de Reservation.gs
// (resaEsc_, RESERVATION_SIGNATURE_, resaTrajet_, resaLigne_) : injectées en global avant le require, même
// pattern que Dates/TitresConge.
'use strict';
const path = require('path');
const DIR = path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway');
const Reservation = require(path.join(DIR, 'Reservation.gs'));
global.resaEsc_ = global.resaEsc_ || Reservation.resaEsc_;
global.RESERVATION_SIGNATURE_ = global.RESERVATION_SIGNATURE_ || Reservation.RESERVATION_SIGNATURE_;
global.resaTrajet_ = global.resaTrajet_ || Reservation.resaTrajet_;
global.resaLigne_ = global.resaLigne_ || Reservation.resaLigne_;
global.resaApprendre_ = global.resaApprendre_ || Reservation.resaApprendre_;
const RB = require(path.join(DIR, 'ReservationBus.gs'));

const DEFAUT = {
  'RNS → OUARGLA': { n: 0, jours: {}, dernier: '' }, 'OUARGLA → RNS': { n: 0, jours: {}, dernier: '' },
  'HASSI MESSAOUD → RNS': { n: 0, jours: {}, dernier: '' }, 'RNS → HASSI MESSAOUD': { n: 0, jours: {}, dernier: '' }
};
const COPIE_DEFAUT = 'Sec-INFRA.RNS@Sonatrach.dz';

function erreur(msg, code) { const e = new Error(msg); e.code = code || 'ERR'; return e; }

function creerReservationBus(db, Store, Auth, Droits, Annuaire, Parametres, Reservation2) {
  function droit(req, min) {
    const u = Auth.userFromToken(req.token);
    if ((Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')).logistique || 0) < (min || 1)) throw erreur('Droits insuffisants', 'DROITS');
    return u;
  }
  function trajetsLire() {
    try { const o = JSON.parse(Parametres.parametre('reservation_bus.trajets') || 'null'); if (o && typeof o === 'object' && Object.keys(o).length) return o; } catch (e) { /* illisible */ }
    return DEFAUT;
  }
  function trajetsEcrire(t) { Parametres.definir('reservation_bus.trajets', JSON.stringify(t)); }
  function prestataire() {
    const mail = Parametres.parametre('reservation_bus.destinataire').trim();
    return { nom: Parametres.parametre('reservation_bus.prestataire').trim(), mail: RB.resaBusEmailOk_(mail) ? mail : COPIE_DEFAUT, configure: RB.resaBusEmailOk_(mail) };
  }

  function orga(req) {
    droit(req);
    const o = Reservation2.orga(req), p = prestataire();
    return { personnes: o.personnes, trajets_table: trajetsLire(), prestataire: p.nom, destinataire: p.mail, configure: p.configure, copie: COPIE_DEFAUT, mention: o.mention };
  }

  function envoyer(req) {
    const u = droit(req), dm = req.demande || {}, m = RB.resaBusMail_(dm), p = prestataire();
    const dest = String(dm.destinataire || '').trim() || p.mail;
    if (!RB.resaBusEmailOk_(dest)) throw erreur('Adresse du prestataire invalide.');
    console.log('[passerelle locale] E-mail non envoyé (pas de SMTP local) : ' + m.sujet + ' -> ' + dest + (dest.toLowerCase() !== COPIE_DEFAUT.toLowerCase() ? ' (cc: ' + COPIE_DEFAUT + ')' : ''));
    let t = trajetsLire();
    m.blocs.forEach(b => { t = global.resaApprendre_(t, b.trajet, b.iso); });
    trajetsEcrire(t);
    Store.journal('reservation_bus', u.email, m.sujet + ' · ' + m.nb + ' pers. · ' + dest);
    return { ok: true, count: m.nb, trajets: m.trajets.length, to: dest };
  }

  function trajetSupprimer(req) {
    const u = droit(req, 2), t = trajetsLire(), cle = String(req.trajet || ''), n = {};
    Object.keys(t).forEach(k => { if (k !== cle) n[k] = t[k]; });
    trajetsEcrire(n);
    Store.journal('reservation_bus_trajet_suppr', u.email, cle);
    return { trajets_table: trajetsLire() };
  }

  return { orga, envoyer, trajetSupprimer };
}

module.exports = { creerReservationBus };
