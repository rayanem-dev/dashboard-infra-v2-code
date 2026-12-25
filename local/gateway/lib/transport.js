// Requête de transport de personnel (apps-script/gateway/Transport.gs) : partie pure (nettoyerTel/cle)
// réutilisée telle quelle. Écrit directement dans la table utilisateurs (pas de BDDORGA en local — même
// principe que partout ailleurs dans la passerelle). Pas de CacheService local à invalider.
'use strict';
const path = require('path');
const Transport = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Transport.gs'));

function erreur(msg, code) { return Object.assign(new Error(msg), { code: code || 'ERR' }); }

function creerTransport(db, Store, Auth, Annuaire) {
  function telephone(req) {
    const u = Auth.userFromToken(req.token), tel = Transport.nettoyerTel(req.tel), nom = Transport.cle(req.nom);
    if (!nom) throw erreur('Nom manquant');
    if (!tel) throw erreur('Numéro de téléphone invalide');
    const cand = Store.table('Utilisateurs').filter(x => String(x.actif) !== '0' && Transport.cle(Annuaire.nomAffichable(x.nom, x.email)) === nom);
    if (cand.length !== 1) throw erreur(cand.length ? 'Plusieurs personnes portent ce nom dans BDDORGA : le numéro n\'a pas été enregistré' : 'Personne introuvable dans BDDORGA : le numéro n\'a pas été enregistré');
    const c = cand[0];
    if (String(c.telephone || '').trim()) return { ecrit: false, raison: 'deja', tel: String(c.telephone) };
    Store.maj('Utilisateurs', { email: c.email }, { telephone: tel });
    Store.journal('telephone_bddorga', u.email, c.email + ' → ' + tel);
    return { ecrit: true, tel };
  }
  return { telephone };
}

module.exports = { creerTransport };
