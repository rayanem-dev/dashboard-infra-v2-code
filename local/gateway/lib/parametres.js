// Réglages (apps-script/gateway/Parametres.gs, onglet « Parametres ») : version locale minimale — un simple
// clé/valeur SQLite, de quoi satisfaire parametre_()/parametreAdresses_() pour les modules qui en dépendent
// (ex. Signalements.gs). Le vrai Parametres.gs (interface de réglage complète) n'est pas encore porté.
'use strict';

function creerParametres(db) {
  function parametre(cle) {
    const r = db.prepare('SELECT valeur FROM parametres WHERE cle = ?').get(cle);
    return r ? r.valeur : '';
  }
  function definir(cle, valeur) {
    db.prepare('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur').run(cle, String(valeur == null ? '' : valeur));
  }
  /** « a@b.dz, c@d.dz » (ou JSON ["a@b.dz", ...]) -> [{ email: 'a@b.dz' }, ...], même forme que parametreAdresses_(). */
  function adresses(cle) {
    const v = parametre(cle);
    let l;
    try { l = JSON.parse(v); if (!Array.isArray(l)) l = null; } catch (e) { l = null; }
    if (!l) l = String(v || '').split(/[,;]/);
    return l.map(x => String((x && x.email) || x || '').trim()).filter(Boolean).map(email => ({ email }));
  }
  /** Équivalent de parametreNombre_ (Parametres.gs) : réglage numérique, ou `repli` si absent/illisible. */
  function parametreNombre(cle, repli) {
    const n = Number(String(parametre(cle)).replace(',', '.'));
    return isFinite(n) ? n : repli;
  }
  return { parametre, definir, adresses, parametreNombre };
}

module.exports = { creerParametres };
