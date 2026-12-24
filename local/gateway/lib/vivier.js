// Vivier des entreprises (apps-script/gateway/Vivier.gs) : même logique pure (vivierTexte_, vivierCle_,
// vivierValider_, réutilisées telles quelles), table SQLite au lieu de l'onglet « Vivier ». Pas de reprise de
// l'ancienne feuille Google (vivierReprendreAncienne_) : sans objet en local, sans accès Google.
'use strict';
const path = require('path');
const crypto = require('crypto');
const V = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Vivier.gs'));
const CHAMPS = ['nom', 'activite', 'telephone', 'telephone2', 'email', 'email2', 'fax', 'adresse', 'commentaire'];

function erreur(msg, code) { const e = new Error(msg); e.code = code || 'ERR'; return e; }

function creerVivier(db, Store, Auth, Droits) {
  function droit(req, min) {
    const u = Auth.userFromToken(req.token);
    if ((Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')).cpm || 0) < min) throw erreur('Droits insuffisants', 'DROITS');
    return u;
  }
  function lire() { return db.prepare('SELECT * FROM vivier').all(); }

  function liste(req) {
    const u = droit(req, 1), niveau = Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')).cpm || 0;
    const l = lire().map(r => { const o = { id: r.id }; CHAMPS.forEach(k => { o[k] = r[k] || ''; }); o.maj_le = r.maj_le; return o; });
    l.sort((a, b) => V.vivierCle_(a.nom) < V.vivierCle_(b.nom) ? -1 : 1);
    return { entreprises: l, niveau, peut_modifier: niveau >= 2, avertissement: '' };
  }

  function enregistrer(req) {
    const u = droit(req, 2), f = V.vivierValider_(req.fiche || {});
    const l = lire(), cle = V.vivierCle_(f.nom), id = String(req.id || '');
    if (l.some(r => r.id !== id && V.vivierCle_(r.nom) === cle)) throw erreur('Cette entreprise existe déjà dans le vivier');
    const maintenant = new Date().toISOString();
    if (!id) {
      const nid = 'V' + crypto.randomUUID().replace(/-/g, '').slice(0, 10);
      db.prepare(`INSERT INTO vivier (id, ${CHAMPS.join(', ')}, source, cree_par, cree_le, maj_par, maj_le)
                  VALUES (?, ${CHAMPS.map(() => '?').join(', ')}, 'portail', ?, ?, ?, ?)`)
        .run(nid, ...CHAMPS.map(c => f[c]), u.email, maintenant, u.email, maintenant);
      Store.journal('vivier_ajout', u.email, f.nom);
      return { id: nid };
    }
    const existe = db.prepare('SELECT id FROM vivier WHERE id = ?').get(id);
    if (!existe) throw erreur('Fiche introuvable');
    db.prepare(`UPDATE vivier SET ${CHAMPS.map(c => c + ' = ?').join(', ')}, maj_par = ?, maj_le = ? WHERE id = ?`)
      .run(...CHAMPS.map(c => f[c]), u.email, maintenant, id);
    Store.journal('vivier_modif', u.email, f.nom);
    return { id };
  }

  function supprimer(req) {
    const u = droit(req, 2), id = String(req.id || '');
    const l = db.prepare('SELECT * FROM vivier WHERE id = ?').get(id);
    if (!l) throw erreur('Fiche introuvable');
    db.prepare('DELETE FROM vivier WHERE id = ?').run(id);
    Store.journal('vivier_suppr', u.email, l.nom);
    return {};
  }

  return { liste, enregistrer, supprimer };
}

module.exports = { creerVivier };
