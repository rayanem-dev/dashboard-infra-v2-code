// Titre de congé (apps-script/gateway/TitresConge.gs) : même logique pure (TitreConge, réutilisée telle quelle),
// même enchaînement d'états (enregistre -> demande -> injecte/refuse, "retirer" ramène à enregistre), mais lu/écrit
// dans la table SQLite titres_conge au lieu de l'onglet « TitresConge » (plus de verrou de script nécessaire :
// SQLite sérialise déjà les écritures d'un même processus Node).
'use strict';
const path = require('path');
const crypto = require('crypto');
const Droits = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Droits.gs'));
const Annuaire = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Annuaire.gs'));
// TitresConge.gs référence directement la variable globale « Dates » (comme en Apps Script, où tous les .gs
// partagent le même espace global) : il faut la poser sur global AVANT de charger TitresConge.gs, chaque fichier
// require()'d ayant sinon sa propre portée de module en Node.
global.Dates = global.Dates || require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Dates.gs'));
const TitreConge = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'TitresConge.gs'));

function erreur(msg, code) { const e = new Error(msg); e.code = code || 'ERR'; return e; }
function aujourdhui() { return new Date().toISOString().slice(0, 10); }

function creerTitresConge(db, Store, Auth) {
  function admin(u) { const r = Droits.roleCanon(u.role); return r === 'secretariat' || r === 'chef_division' || (Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')).planning || 0) >= 3; }
  function contexte(req) {
    const u = Auth.userFromToken(req.token);
    if (Droits.roleCanon(u.role) === 'prestataire') throw erreur("Le titre de congé n'est pas ouvert aux comptes prestataires", 'DROITS');
    return { u, admin: admin(u), email: String(u.email).toLowerCase(), nom: Annuaire.nomAffichable(u.nom, u.email) };
  }
  function visible(c, t) { return c.admin || String(t.cree_par_email).toLowerCase() === c.email || String(t.agent_email).toLowerCase() === c.email; }
  function public_(t) {
    let v = {}; try { v = JSON.parse(t.valeurs || '{}'); } catch (e) { v = {}; }
    return { id: String(t.id), numero: String(t.numero), agent: String(t.agent), agent_email: String(t.agent_email), fonction: String(t.fonction), structure: String(t.structure), depart: String(t.depart), retour: String(t.retour), jours: Number(t.jours) || 0, destination: String(t.destination), statut: String(t.statut), cree_par: String(t.cree_par), cree_le: String(t.cree_le), demande_le: String(t.demande_le || ''), decide_par: String(t.decide_par || ''), decide_le: String(t.decide_le || ''), commentaire: String(t.commentaire || ''), valeurs: v };
  }
  function lignes() { return db.prepare('SELECT * FROM titres_conge').all(); }
  function attente(u) { if (!admin(u)) return 0; return lignes().filter(t => String(t.statut) === 'demande').length; }
  function trouver(c, id) {
    const t = db.prepare('SELECT * FROM titres_conge WHERE id = ?').get(String(id || ''));
    if (!t) throw erreur('Titre introuvable');
    if (!visible(c, t)) throw erreur('Ce titre ne fait pas partie de vos titres', 'DROITS');
    return t;
  }

  function liste(req) {
    const c = contexte(req);
    const l = lignes().filter(t => visible(c, t)).sort((a, b) => String(b.cree_le).localeCompare(String(a.cree_le))).slice(0, 300);
    return { admin: c.admin, titres: l.map(public_), attente: attente(c.u) };
  }

  function enregistrer(req) {
    const c = contexte(req), v = TitreConge.valider(req.valeurs, aujourdhui());
    if (v.erreur) throw erreur(v.erreur);
    const t = v.titre;
    const compte = TitreConge.trouverCompte(t.agent, Store.table('Utilisateurs'), u => Annuaire.nomAffichable(u.nom, u.email));
    const valeurs = JSON.stringify(req.valeurs || {}).slice(0, 4000);
    if (req.id) {
      const ex = trouver(c, req.id);
      if (String(ex.statut) === 'injecte') throw erreur("Ce titre est déjà dans le planning : l'administrateur doit d'abord le retirer pour le modifier");
      if (!c.admin && String(ex.cree_par_email).toLowerCase() !== c.email) throw erreur('Seul son auteur modifie ce titre', 'DROITS');
      const statut = String(ex.statut) === 'refuse' ? 'enregistre' : ex.statut;
      db.prepare('UPDATE titres_conge SET agent=?, agent_email=?, fonction=?, structure=?, depart=?, retour=?, jours=?, destination=?, date_doc=?, statut=?, valeurs=? WHERE id=?')
        .run(t.agent, compte.email, t.fonction, t.structure, t.depart, t.retour, t.jours, t.destination, t.date_doc, statut, valeurs, ex.id);
      Store.journal('titre_conge_modifie', c.email, ex.numero + ' ' + t.agent);
      return { titre: public_(db.prepare('SELECT * FROM titres_conge WHERE id = ?').get(ex.id)), compte };
    }
    const an = t.depart.slice(0, 4);
    const n = lignes().filter(x => String(x.numero).indexOf('TC-' + an + '-') === 0).length + 1;
    const id = crypto.randomUUID().slice(0, 12), numero = 'TC-' + an + '-' + ('000' + n).slice(-4), creeLe = new Date().toISOString();
    db.prepare(`INSERT INTO titres_conge (id, numero, cree_le, cree_par_email, cree_par, agent, agent_email, fonction, structure, depart, retour, jours, destination, date_doc, statut, demande_le, decide_par, decide_le, commentaire, valeurs)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'enregistre', '', '', '', '', ?)`)
      .run(id, numero, creeLe, c.email, c.nom, t.agent, compte.email, t.fonction, t.structure, t.depart, t.retour, t.jours, t.destination, t.date_doc, valeurs);
    Store.journal('titre_conge', c.email, numero + ' ' + t.agent + ' ' + t.depart + '→' + t.retour);
    return { titre: { id, numero, agent: t.agent, agent_email: compte.email, fonction: t.fonction, structure: t.structure, depart: t.depart, retour: t.retour, jours: t.jours, destination: t.destination, statut: 'enregistre', cree_par: c.nom, cree_le: creeLe, valeurs: req.valeurs || {} }, compte };
  }

  function demander(req) {
    const c = contexte(req), t = trouver(c, req.id);
    if (!['enregistre', 'refuse'].includes(String(t.statut))) throw erreur(String(t.statut) === 'injecte' ? 'Ce titre est déjà dans le planning' : 'Une demande est déjà en attente');
    if (!t.agent_email) throw erreur("Cet agent n'est pas rattaché à un compte du portail (nom introuvable ou en double) : choisissez-le dans la liste, puis enregistrez de nouveau.");
    db.prepare("UPDATE titres_conge SET statut='demande', demande_le=?, decide_par='', decide_le='', commentaire='' WHERE id=?").run(new Date().toISOString(), t.id);
    Store.journal('titre_conge_demande', c.email, t.numero + ' ' + t.agent);
    return { ok: true };
  }

  function decider(req) {
    const c = contexte(req);
    if (!c.admin) throw erreur('Réservé à l\'administrateur du planning (secrétariat, chef de division)', 'DROITS');
    const t = trouver(c, req.id), d = String(req.decision || ''), maintenant = new Date().toISOString();
    const com = String(req.commentaire || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (/^[=+@<>]/.test(com)) throw erreur('Commentaire invalide');
    if (d === 'valider') {
      if (!['demande', 'enregistre'].includes(String(t.statut))) throw erreur('Ce titre ne peut pas être validé dans son état actuel');
      if (!t.agent_email) throw erreur('Agent non rattaché à un compte du portail : impossible de l\'injecter dans son planning');
      const autre = lignes().find(x => String(x.statut) === 'injecte' && String(x.agent_email).toLowerCase() === String(t.agent_email).toLowerCase() && String(x.id) !== String(t.id)
        && TitreConge.chevauche({ depart: String(x.depart), retour: String(x.retour) }, { depart: String(t.depart), retour: String(t.retour) }));
      if (autre) throw erreur('Ces dates chevauchent un autre congé déjà dans son planning (' + autre.numero + ' : du ' + autre.depart + ' au ' + autre.retour + ')');
      db.prepare("UPDATE titres_conge SET statut='injecte', decide_par=?, decide_le=?, commentaire=? WHERE id=?").run(c.nom, maintenant, com, t.id);
      Store.journal('titre_conge_injecte', c.email, t.numero + ' ' + t.agent + ' ' + t.depart + '→' + t.retour);
    } else if (d === 'refuser') {
      if (!['demande', 'enregistre'].includes(String(t.statut))) throw erreur('Ce titre ne peut pas être refusé dans son état actuel');
      db.prepare("UPDATE titres_conge SET statut='refuse', decide_par=?, decide_le=?, commentaire=? WHERE id=?").run(c.nom, maintenant, com, t.id);
      Store.journal('titre_conge_refuse', c.email, t.numero + ' ' + t.agent);
    } else if (d === 'retirer') {
      if (String(t.statut) !== 'injecte') throw erreur("Ce titre n'est pas dans le planning");
      db.prepare("UPDATE titres_conge SET statut='enregistre', decide_par=?, decide_le=?, commentaire=? WHERE id=?").run(c.nom, maintenant, com || 'Retiré du planning', t.id);
      Store.journal('titre_conge_retire', c.email, t.numero + ' ' + t.agent);
    } else throw erreur('Décision inconnue');
    return { ok: true, attente: attente(c.u) };
  }

  function supprimer(req) {
    const c = contexte(req), t = trouver(c, req.id);
    if (String(t.statut) === 'injecte') throw erreur("Ce titre est dans le planning : l'administrateur doit d'abord le retirer");
    if (!c.admin && String(t.cree_par_email).toLowerCase() !== c.email) throw erreur('Seul son auteur le supprime', 'DROITS');
    db.prepare('DELETE FROM titres_conge WHERE id = ?').run(t.id);
    Store.journal('titre_conge_suppr', c.email, t.numero + ' ' + t.agent);
    return { ok: true };
  }

  /** Absences à injecter dans le planning d'un agent (titres injectés) : réutilisé par le module Planning. */
  function corrections(email) {
    return TitreConge.corrections(lignes().filter(t => String(t.statut) === 'injecte'), email);
  }
  /** Équivalent local de tcFusionnerCorrections_ (TitresConge.gs) : fusionne dans `out` (par e-mail) les absences de
      tous les titres injectés, en un seul passage (appelé par correctionsParEmail_ du module Planning). */
  function fusionnerCorrections(out) {
    const l = lignes().filter(t => String(t.statut) === 'injecte' && t.agent_email);
    const vus = {};
    l.forEach(t => { vus[String(t.agent_email).toLowerCase()] = 1; });
    Object.keys(vus).forEach(e => { out[e] = (out[e] || []).concat(TitreConge.corrections(l, e)); });
    return out;
  }

  return { liste, enregistrer, demander, decider, supprimer, attente, corrections, fusionnerCorrections };
}

module.exports = { creerTitresConge };
