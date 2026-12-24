// Réservation de vol (apps-script/gateway/Reservation.gs) : même logique pure (resaTrajet_, resaMail_,
// resaApprendre_, resaDateTexte_..., réutilisées telles quelles), trajets appris stockés dans la table
// « parametres » (JSON) au lieu de PropertiesService. Pas de MailApp local : l'e-mail est journalisé.
'use strict';
const path = require('path');
const R = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Reservation.gs'));
const DEFAUT = { 'ALGER → RNS': { n: 0, jours: {}, dernier: '' }, 'RNS → ALGER': { n: 0, jours: {}, dernier: '' } };

function erreur(msg, code) { const e = new Error(msg); e.code = code || 'ERR'; return e; }

function creerReservation(db, Store, Auth, Droits, Annuaire, Parametres) {
  function droit(req, min) {
    const u = Auth.userFromToken(req.token);
    if ((Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')).logistique || 0) < (min || 1)) throw erreur('Droits insuffisants', 'DROITS');
    return u;
  }
  function trajetsLire() {
    try { const o = JSON.parse(Parametres.parametre('reservation.trajets') || 'null'); if (o && typeof o === 'object' && Object.keys(o).length) return o; } catch (e) { /* illisible : on repart des trajets d'origine */ }
    return DEFAUT;
  }
  function trajetsEcrire(t) { Parametres.definir('reservation.trajets', JSON.stringify(t)); }

  function orga(req) {
    droit(req);
    const l = Store.table('Utilisateurs').filter(x => String(x.actif) !== '0' && x.nom).map(x => ({
      nom: Annuaire.nomAffichable(x.nom, x.email), fonction: String(x.fonction || ''), societe: String(x.dependance || 'SONATRACH') || 'SONATRACH', service: String(x.service || '')
    }));
    l.sort((a, b) => a.nom < b.nom ? -1 : a.nom > b.nom ? 1 : 0);
    return { personnes: l, trajets_table: trajetsLire(), destinataire: Parametres.parametre('reservation.destinataire') || 'Sec-INFRA.RNS@Sonatrach.dz', mention: 'Rattaché à la division Infra' };
  }

  function envoyer(req) {
    const u = droit(req), m = R.resaMail_(req.demande), dest = Parametres.parametre('reservation.destinataire') || 'Sec-INFRA.RNS@Sonatrach.dz';
    console.log('[passerelle locale] E-mail non envoyé (pas de SMTP local) : ' + m.sujet + ' -> ' + dest);
    trajetsEcrire(R.resaApprendre_(trajetsLire(), m.trajet, String(req.demande.date)));
    Store.journal('reservation', u.email, m.sujet + ' · ' + m.nb + ' pers. · ' + String(req.demande.date));
    return { ok: true, count: m.nb, to: dest };
  }

  function trajetSupprimer(req) {
    const u = droit(req, 2), t = trajetsLire(), cle = String(req.trajet || ''), n = {};
    Object.keys(t).forEach(k => { if (k !== cle) n[k] = t[k]; });
    trajetsEcrire(n);
    Store.journal('reservation_trajet_suppr', u.email, cle);
    return { trajets_table: trajetsLire() };
  }

  return { orga, envoyer, trajetSupprimer };
}

module.exports = { creerReservation };
