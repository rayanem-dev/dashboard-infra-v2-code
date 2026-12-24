// Usage des applications (apps-script/gateway/UsageApps.gs) : même logique pure (deUid, incrementer,
// fusionner, populaires, réutilisées telles quelles), table SQLite (usage_apps) au lieu de l'onglet du même
// nom ; pas de CacheService local (SQLite est déjà rapide, inutile de mettre en cache 2 minutes).
'use strict';
const path = require('path');
const UsageApps = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'UsageApps.gs'));

function creerUsageApps(db, Store, Auth, Droits) {
  function lignes() { return db.prepare('SELECT uid, titre, n FROM usage_apps').all(); }

  /** Compteurs de la personne et applications populaires de son rôle, pour la réponse « menu » ; jamais bloquant. */
  function pourMenu(u) {
    try {
      const l = lignes(), role = Droits.roleCanon(u.role);
      const memes = Store.table('Utilisateurs').filter(x => x.uid && String(x.actif) !== '0' && Droits.roleCanon(x.role) === role).map(x => String(x.uid));
      return { usages: UsageApps.deUid(l, u.uid), populaires: UsageApps.populaires(l, memes, 40) };
    } catch (e) { return { usages: {}, populaires: {} }; }
  }

  function enregistrer(req) {
    const u = Auth.userFromToken(req.token);
    if (!u.uid) throw new Error('Compte sans identifiant');
    const permis = {};
    Droits.menu(Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')), Store.table('Modules'), Store.table('Applications'), u.role)
      .forEach(m => (m.apps || []).forEach(a => { permis[UsageApps.titre(a.titre)] = 1; }));
    const venu = {};
    Object.keys(req.sync || {}).forEach(k => { if (permis[UsageApps.titre(k)]) venu[UsageApps.titre(k)] = req.sync[k]; });
    let titreDemande = req.titre && permis[UsageApps.titre(req.titre)] ? req.titre : '';

    const mes = {}; db.prepare('SELECT titre, n FROM usage_apps WHERE uid = ?').all(String(u.uid)).forEach(r => { mes[r.titre] = r.n; });
    let apres = Object.keys(venu).length ? UsageApps.fusionner(mes, venu) : mes;
    if (titreDemande) apres = UsageApps.incrementer(apres, titreDemande);

    const maintenant = new Date().toISOString();
    Object.keys(apres).forEach(t => {
      if (apres[t] !== mes[t]) {
        db.prepare('INSERT INTO usage_apps (uid, titre, n, maj_le) VALUES (?, ?, ?, ?) ON CONFLICT(uid, titre) DO UPDATE SET n = excluded.n, maj_le = excluded.maj_le')
          .run(String(u.uid), t, apres[t], maintenant);
      }
    });
    Object.keys(mes).forEach(t => { if (!(t in apres)) db.prepare('UPDATE usage_apps SET n = 0, maj_le = ? WHERE uid = ? AND titre = ?').run(maintenant, String(u.uid), t); });
    return { usages: apres };
  }

  return { pourMenu, enregistrer };
}

module.exports = { creerUsageApps };
