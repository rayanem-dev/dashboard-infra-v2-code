// Badges prestataires (apps-script/gateway/Badges.gs) : logique pure réutilisée telle quelle (fusion,
// numérotation/historique, portée prestataire — export additif ajouté dans Badges.gs pour la passerelle locale,
// même principe que Modifications.gs/Organigramme.gs qui n'ont pas de module.exports du tout) ; tables SQLite
// (badges_personnes, badges_entreprises, badges_historique) à la place des onglets de corrections manuelles.
//
// Non repris ici (dépendance externe non reproductible en local, comme BDDORGA ailleurs dans la passerelle) :
//  - les « Enquêtes administratives » (classeur Google Sheets externe, un onglet par prestataire) : en
//    passerelle locale, badges_personnes/badges_entreprises (saisie manuelle) SONT la seule source, pas
//    seulement des corrections sur les Enquêtes ;
//  - les entreprises/contrats lus dans le Suivi CPM : à saisir à la main dans badges_entreprises ;
//  - le classement des photos dans un dossier Drive par entreprise (badgesPhotoArchiver_) : la photo est
//    stockée directement en base64 dans badges_personnes.photo (même principe que Profil.gs/photo).
'use strict';
const path = require('path');
const BadgesMoteur = require(path.join(__dirname, '..', '..', '..', 'badges', 'badges.js'));
const DroitsGs = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Droits.gs'));
global.Badges = global.Badges || BadgesMoteur;
global.Droits = global.Droits || DroitsGs;
const BadgesPur = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Badges.gs'));

function erreur(msg, code) { return Object.assign(new Error(msg), { code: code || 'ERR' }); }

function creerBadges(db, Store, Auth, Droits, Annuaire) {
  function acces(u) { return Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')); }
  function droit(req, min) {
    const u = Auth.userFromToken(req.token);
    if ((acces(u).badges || 0) < min) throw erreur('Droits insuffisants', 'DROITS');
    return u;
  }

  function surP() {
    return db.prepare('SELECT * FROM badges_personnes').all().map(r => ({
      id: r.id, nom: r.nom || '', prenom: r.prenom || '', fonction: r.fonction || '', entreprise: r.entreprise || '',
      contrat: r.contrat || '', structure: r.structure || '', nomAr: r.nom_ar || '', prenomAr: r.prenom_ar || '',
      photo: r.photo || '', supprime: ''
    }));
  }
  function surE() {
    return db.prepare('SELECT * FROM badges_entreprises').all().map(r => ({ nom: r.nom, contrats: r.contrats || '[]', alias: r.alias || '', supprime: '' }));
  }
  function historique() {
    return db.prepare('SELECT * FROM badges_historique ORDER BY id').all();
  }
  function charger() { return BadgesPur.badgesFusion_([], [], surP(), surE()); }

  function donnees(req) {
    const u = droit(req, 1), portee = BadgesPur.badgesPortee_(u);
    const f = charger();
    let personnes = f.personnes, entreprises = f.entreprises;
    if (portee) {
      personnes = personnes.filter(p => BadgesPur.badgesDansPortee_(portee, p.entreprise));
      entreprises = entreprises.filter(e => BadgesPur.badgesDansPortee_(portee, e.nom));
    }
    const hist = historique().filter(h => BadgesPur.badgesDansPortee_(portee, h.entreprise));
    return { personnes, entreprises, historique: hist, portee: portee ? true : false, utilisateur: u.nom || u.email, avertissements: [], niveau: acces(u).badges || 0 };
  }

  function personnesSauver(req) {
    const u = droit(req, 2), portee = BadgesPur.badgesPortee_(u);
    const connus = {}; surP().forEach(p => { connus[p.id] = p.entreprise; });
    if (portee) {
      (req.personnes || []).forEach(p => { if (p) { BadgesPur.badgesExigerPortee_(portee, p.entreprise); if (p.id && connus[p.id] !== undefined) BadgesPur.badgesExigerPortee_(portee, connus[p.id]); } });
      (req.supprimer || []).forEach(id => { if (connus[id] === undefined || !BadgesPur.badgesDansPortee_(portee, connus[id])) throw erreur('Cette personne ne fait pas partie de vos contrats', 'DROITS'); });
    }
    const vider = s => BadgesPur.badgesVider_(s), maintenant = new Date().toISOString();
    (req.personnes || []).slice(0, 800).forEach(p => {
      if (!p || !p.id) return;
      const photo = String(p.photo || ''); const ph = photo.length < 45000 && /^data:image\//.test(photo) ? photo : '';
      db.prepare(`INSERT INTO badges_personnes (id, nom, prenom, fonction, entreprise, contrat, structure, nom_ar, prenom_ar, photo, maj_le)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT(id) DO UPDATE SET nom = excluded.nom, prenom = excluded.prenom, fonction = excluded.fonction,
                    entreprise = excluded.entreprise, contrat = excluded.contrat, structure = excluded.structure,
                    nom_ar = excluded.nom_ar, prenom_ar = excluded.prenom_ar, photo = excluded.photo, maj_le = excluded.maj_le`)
        .run(String(p.id).slice(0, 40), vider(p.nom), vider(p.prenom), vider(p.fonction), vider(p.entreprise), vider(p.contrat), vider(p.structure), vider(p.nomAr), vider(p.prenomAr), ph, maintenant);
    });
    (req.supprimer || []).slice(0, 800).forEach(id => db.prepare('DELETE FROM badges_personnes WHERE id = ?').run(String(id)));
    Store.journal('badges_personnes', u.email, (req.personnes || []).length + ' maj, ' + (req.supprimer || []).length + ' suppr.');
    return { ok: true };
  }

  function entreprisesSauver(req) {
    const u = droit(req, 2), portee = BadgesPur.badgesPortee_(u);
    if (portee) {
      (req.entreprises || []).forEach(e => { if (e) BadgesPur.badgesExigerPortee_(portee, e.nom); });
      (req.supprimer || []).forEach(n => BadgesPur.badgesExigerPortee_(portee, n));
      (req.alias || []).forEach(a => { if (a) { BadgesPur.badgesExigerPortee_(portee, a.de); BadgesPur.badgesExigerPortee_(portee, a.vers); } });
    }
    const vider = s => BadgesPur.badgesVider_(s), maintenant = new Date().toISOString();
    function ecrire(nom, contrats, alias) {
      const c = JSON.stringify((contrats || []).slice(0, 40).map(x => ({ numero: vider(x.numero), intitule: vider(x.intitule) })));
      db.prepare(`INSERT INTO badges_entreprises (nom, contrats, alias, maj_le) VALUES (?, ?, ?, ?)
                  ON CONFLICT(nom) DO UPDATE SET contrats = excluded.contrats, alias = excluded.alias, maj_le = excluded.maj_le`)
        .run(vider(nom), c, alias ? vider(alias) : '', maintenant);
    }
    (req.entreprises || []).slice(0, 300).forEach(e => { if (e && e.nom) ecrire(e.nom, e.contrats, ''); });
    (req.supprimer || []).slice(0, 300).forEach(n => db.prepare('DELETE FROM badges_entreprises WHERE nom = ?').run(vider(n)));
    (req.alias || []).slice(0, 100).forEach(a => { if (a && a.de && a.vers) ecrire(a.de, [], a.vers); });
    Store.journal('badges_entreprises', u.email, (req.entreprises || []).length + ' maj, ' + (req.supprimer || []).length + ' suppr.');
    return { ok: true };
  }

  function numeroter(req) {
    const u = droit(req, 2), cfg = BadgesPur.badgesCfg_(req.cfg), portee = BadgesPur.badgesPortee_(u), annee = Number(req.annee) || new Date().getFullYear();
    const vider = s => BadgesPur.badgesVider_(s);
    const items = (req.items || []).slice(0, 500).map(p => ({
      nom: vider(p.nom), prenom: vider(p.prenom), fonction: vider(p.fonction), entreprise: vider(p.entreprise),
      contrat: vider(p.contrat), structure: vider(p.structure), n: p.n && req.reimpression ? Number(p.n) : undefined,
      id: p.id, nomAr: vider(p.nomAr), prenomAr: vider(p.prenomAr)
    }));
    items.forEach(it => BadgesPur.badgesExigerPortee_(portee, it.entreprise));
    const hist = historique(), jour = new Date().toISOString().slice(0, 10);
    const r = BadgesPur.badgesAttribuerEtNoter_(hist, items, annee, cfg, u.nom || u.email, jour);
    r.lignes.forEach(l => db.prepare(`INSERT INTO badges_historique (date, ref, n, annee, cle, nom, prenom, fonction, entreprise, structure, contrat, imprime_par)
                                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(l.date, l.ref, l.n, l.annee, l.cle, l.nom, l.prenom, l.fonction, l.entreprise, l.structure, l.contrat, l.imprime_par));
    Store.journal('badges_numeroter', u.email, annee + ' : ' + r.lignes.length + ' ligne(s)');
    return { items: r.items, historique: historique() };
  }

  return { donnees, personnesSauver, entreprisesSauver, numeroter };
}

module.exports = { creerBadges };
