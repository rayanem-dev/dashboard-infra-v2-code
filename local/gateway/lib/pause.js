// Pause du portail (apps-script/gateway/Pause.gs) : même logique pure (Pause.decider/lire/nettoyerMessage,
// réutilisées telles quelles), état stocké dans la table « parametres » (JSON) au lieu de
// PropertiesService+CacheService (pas besoin du cache de 15 s : SQLite local est déjà rapide).
'use strict';
const path = require('path');
const Pause = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Pause.gs'));
const CLE = 'pause.etat';

function erreurPause() { return Object.assign(new Error('Indisponible'), { code: 'PAUSE' }); }

function creerPause(db, Store, Auth, Droits, Parametres) {
  function lire() { return Pause.lire(Parametres.parametre(CLE)); }
  function estAdministrateur(u) { return (Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')).securite || 0) >= 3; }

  /** Appelée avant chaque requête : lève PAUSE si refusée. Retourne true si une connexion doit être contrôlée après coup. */
  function controler(req) {
    const etat = lire();
    if (!etat.actif) return false;
    let admin = false;
    const aJeton = !!req.token;
    if (aJeton && !Pause.AUTH_TEST_(req.action)) {
      try { admin = estAdministrateur(Auth.userFromToken(req.token)); } catch (e) { admin = false; }
    }
    const d = Pause.decider(etat, req.action, aJeton, admin);
    if (d === 'pause') throw erreurPause();
    return d === 'verifier_apres';
  }

  /** Connexion pendant la pause : seuls les administrateurs gardent le jeton obtenu. */
  function apresConnexion(r) {
    const etat = lire();
    if (!etat.actif || !r || !r.token) return r;
    let admin = false;
    try { admin = estAdministrateur(Auth.userFromToken(r.token)); } catch (e) { admin = false; }
    if (admin) return r;
    try { Auth.logout(r.token, r.remember || r.rt || ''); } catch (e) { /* ignoré */ }
    throw erreurPause();
  }

  function etatPublic() { return { pause: lire().actif }; }

  function changer(req) {
    const u = Auth.userFromToken(req.token);
    if (!estAdministrateur(u)) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
    const actif = req.actif === true;
    if (actif) Parametres.definir(CLE, JSON.stringify({ actif: true, message: '', par: u.email, le: new Date().toISOString() }));
    else Parametres.definir(CLE, '');
    Store.journal(actif ? 'portail_pause' : 'portail_reprise', u.email, '');
    const e2 = lire();
    return { pause: e2.actif, par: e2.par, le: e2.le };
  }

  function details(req) {
    const u = Auth.userFromToken(req.token);
    if (!estAdministrateur(u)) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
    const e = lire();
    return { pause: e.actif, par: e.par, le: e.le };
  }

  return { controler, apresConnexion, etatPublic, changer, details };
}

module.exports = { creerPause };
