// Inventaire par exercice (apps-script/gateway/Inventaire.gs) : partie pure (estAdmin/verifierSaisie/situation/
// stats/invCle/planInjection) réutilisée telle quelle ; tables SQLite à la place des onglets InvExercices/
// InvArticles/InvPositions/InvHisto/InvPhotos. Le fichier global amortissable (inv_injecter/inv_global_*,
// un vrai classeur Google Sheets chargé dans les Paramètres de production) n'est pas repris : dépendance
// externe non reproductible en local, comme BDDORGA ailleurs dans la passerelle.
'use strict';
const path = require('path');
const Inventaire = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Inventaire.gs'));

function erreur(msg, code) { return Object.assign(new Error(msg), { code: code || 'ERR' }); }
const PHOTO_MAX = 900000;

function creerInventaire(db, Store, Auth, Droits, Annuaire, Parametres) {
  function utilisateur(req) {
    const u = Auth.userFromToken(req.token);
    if (Droits.roleCanon(u.role) === 'prestataire') throw erreur('L\'inventaire n\'est pas ouvert aux comptes prestataires', 'DROITS');
    return { u, admin: Inventaire.estAdmin(u.email, Droits.roleCanon(u.role), Parametres.adresses('inventaire.administrateurs')) };
  }
  function admin(req) { const c = utilisateur(req); if (!c.admin) throw erreur('Réservé à l\'administrateur de l\'inventaire et au secrétariat', 'DROITS'); return c; }
  function anneeValide(v) { const a = String(v == null ? '' : v).trim(); if (!/^20\d\d$/.test(a)) throw erreur('Exercice : une année (ex. 2026)'); return a; }

  function exercices() { return db.prepare('SELECT * FROM inv_exercices').all(); }
  function exercice(annee) { const e = exercices().find(x => x.annee === annee); if (!e) throw erreur('Exercice ' + annee + ' introuvable'); return e; }
  function docs(t, annee) {
    return db.prepare(`SELECT cle, json FROM inv_${t} WHERE annee = ?`).all(annee).map(r => { try { return { cle: r.cle, obj: JSON.parse(r.json) }; } catch (e) { return null; } }).filter(Boolean);
  }
  function etat(annee) {
    const e = { v: 1, articles: {}, positions: {}, historique: [] };
    docs('articles', annee).forEach(d => { e.articles[d.cle] = d.obj; });
    docs('positions', annee).forEach(d => { e.positions[d.cle] = d.obj; });
    docs('histo', annee).forEach(d => { e.historique.push(d.obj); });
    return e;
  }
  function appliquerDocs(t, annee, ups, sup) {
    const cles = Object.keys(ups || {}), supprimer = sup || [], maintenant = new Date().toISOString();
    if (!cles.length && !supprimer.length) return 0;
    supprimer.forEach(k => db.prepare(`DELETE FROM inv_${t} WHERE annee = ? AND cle = ?`).run(annee, k));
    cles.forEach(k => {
      const j = JSON.stringify(ups[k]);
      if (j.length > 45000) throw erreur('Document trop volumineux : ' + k);
      db.prepare(`INSERT INTO inv_${t} (annee, cle, json, maj_le) VALUES (?, ?, ?, ?) ON CONFLICT(annee, cle) DO UPDATE SET json = excluded.json, maj_le = excluded.maj_le`).run(annee, k, j, maintenant);
    });
    return cles.length + supprimer.length;
  }

  function exercicesLire(req) {
    const c = utilisateur(req), ex = exercices(), cnt = {};
    db.prepare('SELECT annee, COUNT(*) AS n FROM inv_articles GROUP BY annee').all().forEach(r => { cnt[r.annee] = r.n; });
    return { admin: c.admin, exercices: ex.map(e => ({ annee: e.annee, statut: e.statut, cree_par: e.cree_par, cree_le: e.cree_le, cloture_le: e.cloture_le, injecte_le: e.injecte_le, injecte_par: e.injecte_par, articles: cnt[e.annee] || 0 })).sort((a, b) => b.annee.localeCompare(a.annee)) };
  }
  function lire(req) {
    const c = utilisateur(req), annee = anneeValide(req.annee), e = exercice(annee);
    const ph = photos(annee), photosPub = {}; Object.keys(ph).forEach(k => { photosPub[k] = { par: ph[k].par, le: ph[k].le }; });
    return { admin: c.admin, exercice: { annee: e.annee, statut: e.statut, injecte_le: e.injecte_le }, etat: etat(annee), photos: photosPub };
  }
  function creer(req) {
    const c = admin(req), annee = anneeValide(req.annee);
    if (exercices().some(x => x.annee === annee)) throw erreur('L\'exercice ' + annee + ' existe déjà : supprimez-le d\'abord ou rechargez-le.');
    db.prepare('INSERT INTO inv_exercices (annee, statut, cree_par, cree_le, cloture_le, injecte_le, injecte_par, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(annee, 'ouvert', Annuaire.nomAffichable(c.u.nom, c.u.email), new Date().toISOString(), '', '', '', '');
    Store.journal('inv_creer', c.u.email, annee);
    return exercicesLire(req);
  }
  function ecrire(req) {
    const c = utilisateur(req), annee = anneeValide(req.annee);
    const e = exercice(annee), arts = req.articles || {}, pos = req.positions || {}, histo = Array.isArray(req.histo) ? req.histo : [];
    if (!c.admin) {
      if (e.statut !== 'ouvert') throw erreur('Cet exercice est clôturé : seule la correction par l\'administrateur est possible.');
      const actuel = { articles: {} };
      Object.keys(arts).forEach(k => { const d = docs('articles', annee).find(x => x.cle === k); if (d) actuel.articles[k] = d.obj; });
      const motif = Inventaire.verifierSaisie(actuel, { articles: arts, positions: pos, histo });
      if (motif) throw erreur(motif, 'DROITS');
      if (histo.some(h => h.annule)) throw erreur('Annuler un changement est réservé à l\'administrateur', 'DROITS');
      if (Object.keys(arts).length > 50) throw erreur('Saisie trop volumineuse');
    }
    if (req.vider === true) {
      if (!c.admin) throw erreur('Réservé à l\'administrateur', 'DROITS');
      ['articles', 'positions', 'histo'].forEach(t => appliquerDocs(t, annee, {}, docs(t, annee).map(d => d.cle)));
    }
    const supA = [], upA = {}; Object.keys(arts).forEach(k => { if (arts[k] === null) supA.push(k); else upA[k] = arts[k]; });
    const supP = [], upP = {}; Object.keys(pos).forEach(k => { if (pos[k] === null) supP.push(k); else upP[k] = pos[k]; });
    const qui = Annuaire.nomAffichable(c.u.nom, c.u.email), connus = {}; docs('histo', annee).forEach(d => { connus[d.cle] = 1; });
    const upH = {}; histo.forEach(h => { if (h && h.id) { if (!connus[String(h.id)]) h.par = qui; upH[String(h.id)] = h; } });
    const n = appliquerDocs('articles', annee, upA, supA) + appliquerDocs('positions', annee, upP, supP) + appliquerDocs('histo', annee, upH, []);
    if (c.admin && (supA.length || req.vider)) Store.journal('inv_admin', c.u.email, annee + ' : ' + (req.vider ? 'exercice vidé, ' : '') + supA.length + ' article(s) retiré(s), ' + Object.keys(upA).length + ' écrit(s)');
    else Store.journal('inv_saisie', c.u.email, annee + ' : ' + Object.keys(upA).length + ' article(s)');
    return { ok: true, ecrits: n };
  }
  function supprimer(req) {
    const c = admin(req), annee = anneeValide(req.annee), e = exercice(annee);
    if (String(req.confirmer) !== annee) throw erreur('Confirmation : retapez l\'année de l\'exercice');
    ['articles', 'positions', 'histo'].forEach(t => appliquerDocs(t, annee, {}, docs(t, annee).map(d => d.cle)));
    db.prepare('DELETE FROM inv_photos WHERE annee = ?').run(annee);
    db.prepare('DELETE FROM inv_exercices WHERE annee = ?').run(annee);
    Store.journal('inv_supprimer', c.u.email, annee);
    return exercicesLire(req);
  }
  function cloturer(req) {
    const c = admin(req), annee = anneeValide(req.annee); exercice(annee);
    const rouvrir = req.rouvrir === true;
    db.prepare('UPDATE inv_exercices SET statut = ?, cloture_le = ? WHERE annee = ?').run(rouvrir ? 'ouvert' : 'cloture', rouvrir ? '' : new Date().toISOString(), annee);
    Store.journal(rouvrir ? 'inv_rouvrir' : 'inv_cloturer', c.u.email, annee);
    return exercicesLire(req);
  }

  function situationAccueil(u, detail) {
    try {
      if (Droits.roleCanon(u.role) === 'prestataire') return null;
      const ouverts = exercices().filter(e => e.statut === 'ouvert').sort((a, b) => b.annee.localeCompare(a.annee));
      if (!ouverts.length) return null;
      const annee = ouverts[0].annee, et = etat(annee), r = Inventaire.situation(et.articles, et.historique, annee, new Date().toISOString().slice(0, 10));
      if (!r.total) return null;
      r.responsable = Parametres.parametre('inventaire.responsable');
      if (detail) r.stats = Inventaire.stats(et.historique, new Date().toISOString().slice(0, 10), r.restants, 60, 15);
      return r;
    } catch (e) { return null; }
  }

  function photos(annee) {
    const out = {};
    db.prepare('SELECT cle, par, le FROM inv_photos WHERE annee = ?').all(annee).forEach(r => { out[r.cle] = r; });
    return out;
  }
  function photoEnvoyer(req) {
    const c = utilisateur(req), annee = anneeValide(req.annee), e = exercice(annee);
    if (!c.admin && e.statut !== 'ouvert') throw erreur('Cet exercice est clôturé : plus de photo possible.');
    const cle = Inventaire.invCle(req.inv), art = docs('articles', annee).find(d => d.cle === cle);
    if (!art) throw erreur('Article inconnu');
    const data = String(req.data || '');
    if (!/^[A-Za-z0-9+/=]+$/.test(data) || data.length > PHOTO_MAX) throw erreur('Photo invalide ou trop lourde (réduisez-la)');
    const octets = Buffer.from(data, 'base64');
    if (octets.length < 100 || octets[0] !== 0xFF || octets[1] !== 0xD8) throw erreur('Seules les photos JPEG sont acceptées');
    const par = Annuaire.nomAffichable(c.u.nom, c.u.email), now = new Date().toISOString();
    db.prepare(`INSERT INTO inv_photos (annee, cle, data, par, le) VALUES (?, ?, ?, ?, ?) ON CONFLICT(annee, cle) DO UPDATE SET data = excluded.data, par = excluded.par, le = excluded.le`).run(annee, cle, data, par, now);
    Store.journal('inv_photo', c.u.email, annee + ' ' + cle);
    return { ok: true, par, le: now };
  }
  function photoLire(req) {
    utilisateur(req);
    const annee = anneeValide(req.annee), p = db.prepare('SELECT * FROM inv_photos WHERE annee = ? AND cle = ?').get(annee, Inventaire.invCle(req.inv));
    if (!p) return { photo: false };
    return { photo: true, data: p.data, par: p.par, le: p.le };
  }
  function photoSuppr(req) {
    const c = admin(req), annee = anneeValide(req.annee), cle = Inventaire.invCle(req.inv);
    const p = db.prepare('SELECT 1 FROM inv_photos WHERE annee = ? AND cle = ?').get(annee, cle);
    if (!p) return { ok: true };
    db.prepare('DELETE FROM inv_photos WHERE annee = ? AND cle = ?').run(annee, cle);
    Store.journal('inv_photo_suppr', c.u.email, annee + ' ' + cle);
    return { ok: true };
  }

  return { exercicesLire, lire, creer, ecrire, supprimer, cloturer, photoEnvoyer, photoLire, photoSuppr, situationAccueil };
}

module.exports = { creerInventaire };
