// Équivalent local (SQLite) du Store.gs réel (classeur Gateway_DB). Même contrat (table/utilisateur/maj/
// supprimer/journal) pour que les modules qui s'écrivent « Store.xxx(...) » gardent exactement la même forme
// d'appel, qu'ils lisent un vrai classeur Google Sheets (en ligne) ou SQLite (ici). BDDORGA (base RH externe,
// source habituelle des Utilisateurs en production) n'existe pas en local : les comptes se saisissent/s'importent
// directement dans la table utilisateurs (voir README).
'use strict';

function creerStore(db) {
  function table(nom) {
    const t = { Utilisateurs: 'utilisateurs', Modules: 'modules', DroitsRole: 'droits_role', Exceptions: 'exceptions', Applications: 'applications', Profils: 'profils', DemandesAcces: 'demandes_acces', Rotations: 'rotations', Modifications: 'modifications' }[nom];
    if (!t) return [];
    return db.prepare('SELECT * FROM ' + t).all().map(r => {
      const o = {}; for (const k in r) o[k] = r[k] === null ? '' : r[k]; return o;
    });
  }
  function utilisateur(email) {
    email = String(email || '').toLowerCase();
    const r = db.prepare('SELECT * FROM utilisateurs WHERE lower(email) = ?').get(email);
    if (!r) return null;
    const o = {}; for (const k in r) o[k] = r[k] === null ? '' : r[k]; return o;
  }
  function parUid(uid) {
    const r = db.prepare('SELECT * FROM utilisateurs WHERE uid = ?').get(String(uid || ''));
    if (!r) return null;
    const o = {}; for (const k in r) o[k] = r[k] === null ? '' : r[k]; return o;
  }
  function maj(nom, cles, valeurs) {
    const t = { Utilisateurs: 'utilisateurs', Modules: 'modules', DroitsRole: 'droits_role', Exceptions: 'exceptions', Applications: 'applications', Profils: 'profils', DemandesAcces: 'demandes_acces', Rotations: 'rotations', Modifications: 'modifications' }[nom];
    if (!t) throw new Error('Table inconnue : ' + nom);
    const tout = Object.assign({}, cles, valeurs);
    const colonnes = Object.keys(tout);
    const existe = Object.keys(cles).map(k => k + ' = ?').join(' AND ');
    const trouve = existe ? db.prepare('SELECT rowid FROM ' + t + ' WHERE ' + existe).get(...Object.values(cles)) : null;
    if (trouve) {
      const set = Object.keys(valeurs).map(k => k + ' = ?').join(', ');
      if (set) db.prepare('UPDATE ' + t + ' SET ' + set + ' WHERE rowid = ?').run(...Object.values(valeurs), trouve.rowid);
    } else {
      db.prepare('INSERT INTO ' + t + ' (' + colonnes.join(', ') + ') VALUES (' + colonnes.map(() => '?').join(', ') + ')').run(...Object.values(tout));
    }
  }
  function supprimer(nom, cles) {
    const t = { Utilisateurs: 'utilisateurs', Modules: 'modules', DroitsRole: 'droits_role', Exceptions: 'exceptions', Applications: 'applications', Profils: 'profils', DemandesAcces: 'demandes_acces', Rotations: 'rotations', Modifications: 'modifications' }[nom];
    if (!t) return;
    const ou = Object.keys(cles).map(k => k + ' = ?').join(' AND ');
    db.prepare('DELETE FROM ' + t + (ou ? ' WHERE ' + ou : '')).run(...Object.values(cles));
  }
  function journal(action, email, detail) {
    db.prepare('INSERT INTO journal (horodatage, action, email, detail) VALUES (?, ?, ?, ?)')
      .run(new Date().toISOString(), String(action || ''), String(email || ''), String(detail || '').slice(0, 200));
  }
  return { table, utilisateur, parUid, maj, supprimer, journal };
}

module.exports = { creerStore };
