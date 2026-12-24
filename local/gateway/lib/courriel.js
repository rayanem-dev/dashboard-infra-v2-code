// Changement d'adresse e-mail de connexion (apps-script/gateway/CourrielChange.gs + Store.gs/renommerEmail) :
// même logique pure (Courriel.valide, réutilisée telle quelle), tables SQLite directement (pas de BDDORGA en
// local : cette branche de Store.gs/renommerEmail est sans objet ici, comme déjà pour les autres imports BDDORGA).
'use strict';
const path = require('path');
const Courriel = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'CourrielChange.gs'));

// Tables locales où l'adresse sert de clé ou de référence (équivalent local de Courriel.REFERENCES).
const TABLES = [
  { nom: 'utilisateurs', cles: ['email'] },
  { nom: 'secrets', cles: ['email'] },
  { nom: 'exceptions', cles: ['email'] },
  { nom: 'tailles_epi', cles: ['email'] },
  { nom: 'titres_conge', cles: ['cree_par_email', 'agent_email'] },
  { nom: 'signalements', cles: ['par_email'] }
];

function erreur(msg, code) { const e = new Error(msg); e.code = code || 'ERR'; return e; }

function creerCourriel(db, Store, Auth, Droits) {
  function admin(req) {
    const u = Auth.userFromToken(req.token);
    if ((Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')).securite || 0) < 3) throw erreur('Droits insuffisants', 'DROITS');
    return u;
  }

  function changer(req) {
    const a = admin(req), ancien = String(req.email || '').trim().toLowerCase(), nouveau = String(req.nouveau || '').trim().toLowerCase();
    if (!Courriel.valide(nouveau)) throw erreur('Adresse e-mail invalide');
    if (!Store.utilisateur(ancien)) throw erreur('Compte inconnu');
    if (nouveau === ancien) throw erreur("C'est déjà cette adresse");
    if (Store.utilisateur(nouveau)) throw erreur('Cette adresse est déjà utilisée par un autre compte');
    if (ancien === String(a.email).toLowerCase()) throw erreur('Vous ne pouvez pas changer votre propre adresse ici : demandez à un autre administrateur');
    let total = 0;
    TABLES.forEach(t => {
      t.cles.forEach(c => {
        const r = db.prepare(`UPDATE ${t.nom} SET ${c} = ? WHERE lower(${c}) = ?`).run(nouveau, ancien);
        total += r.changes;
      });
    });
    Store.journal('email_change', a.email, ancien + ' → ' + nouveau + ' (' + total + ' cellule(s))');
    return { cellules: total, email: nouveau };
  }

  return { changer };
}

module.exports = { creerCourriel };
