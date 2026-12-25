// Organigramme dynamique (apps-script/gateway/Organigramme.gs) : logique entièrement impure (pas de
// module.exports dans le fichier source), reprise à la main — même principe que lib/planning.js.
'use strict';

const RANG = { chef_division: 0, chef_service: 1, interim_chef_service: 2, cadre_sup: 3, ordonnateur: 4 };

function creerOrganigramme(db, Store, Auth, Droits, Annuaire) {
  function acces(u) { return Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')); }
  function organigramme(req) {
    const u = Auth.userFromToken(req.token);
    const a = acces(u); let restreint = null;
    if ((a.rh || 0) < 1 && (a.simulation || 0) < 2) {
      if ((a.simulation || 0) >= 1) restreint = {};   // sans le module Vis-à-vis : lui-même seulement (restriction la plus prudente)
      else throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
    }
    const profils = {};
    db.prepare('SELECT email, telephone FROM profils').all().forEach(r => { profils[String(r.email).toLowerCase()] = r; });
    const groupes = {}, ordre = [];
    Store.table('Utilisateurs').forEach(x => {
      if (String(x.actif) === '0' || !x.email) return;
      if (restreint && !restreint[String(x.uid)]) return;
      const nomService = String(x.service || '').replace(/\s+/g, ' ').trim() || 'Sans service', cle = nomService.toLowerCase();
      if (!groupes[cle]) { groupes[cle] = { nom: nomService, racine: false, membres: [] }; ordre.push(cle); }
      const role = Droits.roleCanon(x.role), rang = RANG[role] === undefined ? 9 : RANG[role];
      if (role === 'chef_division') groupes[cle].racine = true;
      groupes[cle].membres.push({ uid: String(x.uid || ''), nom: Annuaire.nomAffichable(x.nom, x.email), fonction: x.fonction || '', dependance: x.dependance || '', section: String(x.section || '').trim(), prestataire: role === 'prestataire', role, chef: rang <= 2, rang, telephone: String((profils[String(x.email || '').toLowerCase()] || {}).telephone || '').trim() || x.telephone || '' });
    });
    const services = ordre.map(k => groupes[k]);
    services.forEach(s => { s.membres.sort((a2, b2) => a2.rang - b2.rang || (a2.nom < b2.nom ? -1 : 1)); s.membres.forEach(m => { delete m.rang; }); });
    services.sort((a2, b2) => (b2.racine ? 1 : 0) - (a2.racine ? 1 : 0) || (a2.nom < b2.nom ? -1 : 1));
    return { services, total: services.reduce((n, s) => n + s.membres.length, 0) };
  }
  return { organigramme };
}

module.exports = { creerOrganigramme };
