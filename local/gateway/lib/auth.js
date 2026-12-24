// Authentification locale : même algorithme que apps-script/gateway/Auth.gs (hachage sel + poivre SHA-256 itéré,
// mêmes constantes CFG, même rôle de Droits.gs/Annuaire.gs, réutilisés tels quels), mais sessions et jetons
// « rester connecté » dans SQLite au lieu de CacheService/PropertiesService, et code à usage unique affiché dans
// le journal/la console au lieu d'un envoi par e-mail (aucun serveur SMTP en local) — seule vraie différence avec
// la version en ligne, documentée ici et dans le README.
'use strict';
const path = require('path');
const crypto = require('crypto');
const { CFG } = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Config.gs'));
const Droits = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Droits.gs'));
const Annuaire = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Annuaire.gs'));

const PEPPER = process.env.GATEWAY_PEPPER || 'poivre-local-de-developpement-a-changer-en-production';

function erreur(msg, code) { const e = new Error(msg); e.code = code || 'ERR'; return e; }
function tok() { return crypto.randomUUID() + crypto.randomUUID().replace(/-/g, ''); }
function hash(mdp, sel) {
  let d = PEPPER + sel + mdp;
  for (let i = 0; i < CFG.HASH_ITER; i++) d = crypto.createHash('sha256').update(d, 'utf8').digest('base64');
  return d;
}
function rmCle(t) { return 'RM_' + crypto.createHash('sha256').update(String(t)).digest('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 40); }

function creerAuth(db, Store) {
  function nettoyerExpires() {
    const maintenant = Date.now();
    db.prepare('DELETE FROM sessions WHERE expire_at < ?').run(maintenant);
    db.prepare('DELETE FROM remember WHERE expire_at < ?').run(maintenant);
    db.prepare('DELETE FROM limites WHERE expire_at < ?').run(maintenant);
  }
  function limiter(cle, max, fenetreSecondes) {
    nettoyerExpires();
    const l = db.prepare('SELECT * FROM limites WHERE cle = ?').get(cle);
    const n = l ? l.compteur : 0;
    if (n >= max) throw erreur('Trop de tentatives. Réessayez dans quelques minutes.', 'LIMITE');
    return function echec() {
      if (l) db.prepare('UPDATE limites SET compteur = compteur + 1 WHERE cle = ?').run(cle);
      else db.prepare('INSERT INTO limites (cle, compteur, expire_at) VALUES (?, 1, ?)').run(cle, Date.now() + fenetreSecondes * 1000);
    };
  }
  function resoudre(ident) {
    const u = Store.parUid(ident) || Store.utilisateur(ident);
    return u && String(u.actif) !== '0' ? u : null;
  }
  function publique(u) {
    return {
      email: u.email, nom: Annuaire.nomAffichable(u.nom, u.email), civilite: u.civilite || '', matricule: u.matricule || '',
      role: u.role, service: u.service, fonction: u.fonction, dependance: u.dependance || '', telephone: u.telephone || '',
      email_contact: u.email_contact || '', sona: u.sona || '', wifi_user: u.wifi_user || '', sap: u.sap || ''
    };
  }
  function ouvrirSession(u) {
    const t = tok();
    db.prepare('INSERT INTO sessions (token, email, expire_at) VALUES (?, ?, ?)').run(t, u.email, Date.now() + CFG.SESSION_SECONDS * 1000);
    return t;
  }
  function emettreRemember(email) {
    nettoyerExpires();
    const t = tok() + tok();
    db.prepare('INSERT INTO remember (cle, email, expire_at) VALUES (?, ?, ?)').run(rmCle(t), email, Date.now() + CFG.REMEMBER_DAYS * 86400000);
    return t;
  }
  function connecter(email, remember) {
    const u = Store.utilisateur(email);
    if (!u || String(u.actif) === '0') throw erreur('Compte désactivé');
    const token = ouvrirSession(u);
    Store.journal('connexion', email, remember ? 'rester connecté' : '');
    const out = { token, user: publique(u) };
    if (remember) out.remember = emettreRemember(email);
    return out;
  }

  function liste(q) {
    const mots = Annuaire.norm(q).split(' ').filter(Boolean);
    if (Annuaire.norm(q).replace(/ /g, '').length < 3) return { utilisateurs: [], plus: false, court: true };
    const trouves = Store.table('Utilisateurs')
      .filter(u => String(u.actif) !== '0' && u.uid)
      .map(u => ({ uid: u.uid, nom: Annuaire.nomAffichable(u.nom, u.email), service: u.service }))
      .filter(u => { const h = Annuaire.norm(u.nom); return mots.every(m => h.indexOf(m) !== -1); })
      .sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr'));
    return { utilisateurs: trouves.slice(0, 8), plus: trouves.length > 8, court: false };
  }

  // Autorisé par défaut, sauf pour les rôles qui en production exigent toujours un mot de passe choisi
  // (secretariat, chef_division, chef_service, interim_chef_service) — simplification locale : pas d'interrupteur
  // « securite.mdp_defaut_auto » (pas de Parametres.gs ici), toujours actif pour les autres rôles.
  function mdpDefautAutorise(u) {
    const role = Droits.roleCanon(u.role);
    return ['secretariat', 'chef_division', 'chef_service', 'interim_chef_service'].indexOf(role) === -1;
  }

  function login(ident, mdp, remember) {
    const u0 = resoudre(ident);
    if (!u0) { Store.journal('connexion_echec', '', 'identifiant inconnu ou compte désactivé'); throw erreur('Identifiant ou mot de passe incorrect'); }
    const email = String(u0.email).toLowerCase();
    const echec = limiter('T_' + email, CFG.MAX_TENTATIVES, CFG.FENETRE_SECONDES);
    let s = db.prepare('SELECT * FROM secrets WHERE email = ?').get(email);
    if ((!s || !s.sel) && String(mdp || '') === CFG.MDP_DEFAUT && mdpDefautAutorise(u0)) {
      const e = empreinteDe(CFG.MDP_DEFAUT);
      db.prepare('INSERT INTO secrets (email, sel, empreinte, doit_changer) VALUES (?, ?, ?, 2) ON CONFLICT(email) DO UPDATE SET sel = excluded.sel, empreinte = excluded.empreinte, doit_changer = 2').run(email, e.sel, e.empreinte);
      Store.journal('mdp_defaut_auto', email, 'mot de passe par défaut installé à la première connexion');
      s = db.prepare('SELECT * FROM secrets WHERE email = ?').get(email);
    }
    if (!s || !s.sel || hash(String(mdp || ''), s.sel) !== s.empreinte) { echec(); Store.journal('connexion_echec', email, !s || !s.sel ? 'aucun mot de passe défini' : 'mot de passe incorrect'); throw erreur('Identifiant ou mot de passe incorrect'); }
    const exp = Number(s.doit_changer) || 0;
    if (exp > 2 && Date.now() > exp) { Store.journal('connexion_echec', email, 'mot de passe par défaut expiré'); throw erreur('Le mot de passe par défaut a expiré : utilisez « Première connexion ou mot de passe oublié ? ».', 'DEFAUT_EXPIRE'); }
    return connecter(email, remember);
  }

  function empreinteDe(mdp) { const sel = crypto.randomUUID().replace(/-/g, ''); return { sel, empreinte: hash(String(mdp), sel) }; }

  // Pas de serveur SMTP en local : le code à usage unique est journalisé (Store.journal) et renvoyé au secrétariat/
  // administrateur par la console du serveur, jamais par e-mail — voir README « Authentification locale ».
  function demanderCode(ident) {
    const u = resoudre(ident);
    if (!u) { Store.journal('code_echec', '', 'identifiant inconnu'); throw erreur('Utilisateur inconnu'); }
    const email = String(u.email).toLowerCase();
    const echec = limiter('C_' + email, 3, 3600);
    echec();
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const sel = crypto.randomUUID().replace(/-/g, '');
    db.prepare(`INSERT INTO secrets (email, sel_code, empreinte_code, expire_code) VALUES (?, ?, ?, ?)
                ON CONFLICT(email) DO UPDATE SET sel_code = excluded.sel_code, empreinte_code = excluded.empreinte_code, expire_code = excluded.expire_code`)
      .run(email, sel, hash(code, sel), Date.now() + CFG.CODE_EMAIL_MINUTES * 60000);
    Store.journal('code_envoye', email, 'code local (pas d\'e-mail) : ' + code);
    console.log('[passerelle locale] Code de connexion pour ' + email + ' : ' + code + ' (valable ' + CFG.CODE_EMAIL_MINUTES + ' min)');
    return { masque: email.replace(/^(.{2}).*(@.*)$/, '$1••••$2'), minutes: CFG.CODE_EMAIL_MINUTES, local: true };
  }

  function controleMdp(mdp) {
    mdp = String(mdp == null ? '' : mdp);
    if (mdp.length < CFG.MDP_MIN) throw erreur('Mot de passe : ' + CFG.MDP_MIN + ' caractères minimum');
  }

  function activer(ident, code, mdp, remember) {
    const u0 = resoudre(ident); if (!u0) { Store.journal('activation_echec', '', 'identifiant inconnu'); throw erreur('Code invalide ou expiré'); }
    const email = String(u0.email).toLowerCase();
    const echec = limiter('T_' + email, CFG.MAX_TENTATIVES, CFG.FENETRE_SECONDES);
    const s = db.prepare('SELECT * FROM secrets WHERE email = ?').get(email);
    if (!s || !s.sel_code || Number(s.expire_code) < Date.now() || hash(String(code || ''), s.sel_code) !== s.empreinte_code) {
      echec(); Store.journal('activation_echec', email, !s || !s.sel_code ? 'aucun code en attente' : Number(s.expire_code) < Date.now() ? 'code expiré' : 'code incorrect'); throw erreur('Code invalide ou expiré');
    }
    controleMdp(mdp);
    const e = empreinteDe(mdp);
    db.prepare('UPDATE secrets SET sel = ?, empreinte = ?, doit_changer = 0, sel_code = NULL, empreinte_code = NULL, expire_code = NULL WHERE email = ?').run(e.sel, e.empreinte, email);
    Store.journal('activation', email, 'mot de passe défini avec le code');
    return connecter(email, remember);
  }

  function reprendre(rt) {
    nettoyerExpires();
    const k = rmCle(rt || '');
    const v = db.prepare('SELECT * FROM remember WHERE cle = ?').get(k);
    if (!rt || !v) throw erreur('Session expirée', 'SESSION');
    db.prepare('DELETE FROM remember WHERE cle = ?').run(k);
    const u = Store.utilisateur(v.email);
    if (!u || String(u.actif) === '0') throw erreur('Compte désactivé', 'SESSION');
    return { token: ouvrirSession(u), user: publique(u), remember: emettreRemember(u.email) };
  }

  function logout(token, rt) {
    if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    if (rt) db.prepare('DELETE FROM remember WHERE cle = ?').run(rmCle(rt));
    return {};
  }

  function userFromToken(token) {
    nettoyerExpires();
    const s = token ? db.prepare('SELECT * FROM sessions WHERE token = ?').get(token) : null;
    if (!s) throw erreur('Session expirée', 'SESSION');
    const u = Store.utilisateur(s.email);
    if (!u || String(u.actif) === '0') throw erreur('Compte désactivé', 'SESSION');
    return u;
  }

  function estUsurpation(token) {
    const s = db.prepare('SELECT usurpateur FROM sessions WHERE token = ?').get(token);
    return !!(s && s.usurpateur);
  }

  function changerMdp(token, ancien, nouveau) {
    const u = userFromToken(token); const email = String(u.email).toLowerCase();
    const echec = limiter('T_' + email, CFG.MAX_TENTATIVES, CFG.FENETRE_SECONDES);
    const s = db.prepare('SELECT * FROM secrets WHERE email = ?').get(email);
    if (!s || !s.sel || hash(String(ancien || ''), s.sel) !== s.empreinte) { echec(); throw erreur('Ancien mot de passe incorrect'); }
    controleMdp(nouveau);
    if (String(nouveau) === CFG.MDP_DEFAUT) throw erreur('Choisissez un autre mot de passe que celui par défaut');
    const e = empreinteDe(nouveau);
    db.prepare('UPDATE secrets SET sel = ?, empreinte = ?, doit_changer = 0 WHERE email = ?').run(e.sel, e.empreinte, email);
    Store.journal('mdp_change', email, '');
    return {};
  }

  function estParDefaut(email) {
    const s = db.prepare('SELECT doit_changer FROM secrets WHERE email = ?').get(String(email || '').toLowerCase());
    const v = s ? Number(s.doit_changer) || 0 : 0;
    return v === 2 || v > Date.now();
  }

  function emettreCode(email) {
    email = String(email || '').trim().toLowerCase();
    if (!Store.utilisateur(email)) throw erreur('Utilisateur inconnu');
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const sel = crypto.randomUUID().replace(/-/g, '');
    db.prepare(`INSERT INTO secrets (email, sel_code, empreinte_code, expire_code) VALUES (?, ?, ?, ?)
                ON CONFLICT(email) DO UPDATE SET sel_code = excluded.sel_code, empreinte_code = excluded.empreinte_code, expire_code = excluded.expire_code`)
      .run(email, sel, hash(code, sel), Date.now() + CFG.CODE_ACTIVATION_HEURES * 3600000);
    return code;
  }

  // ---------- administration (Connexions.gs) ----------
  function compteurs(email) {
    email = String(email || '').trim().toLowerCase();
    const t = db.prepare('SELECT compteur FROM limites WHERE cle = ?').get('T_' + email);
    const c = db.prepare('SELECT compteur FROM limites WHERE cle = ?').get('C_' + email);
    return { essais: t ? t.compteur : 0, demandes_code: c ? c.compteur : 0 };
  }
  function etatSecret(email) {
    const s = db.prepare('SELECT * FROM secrets WHERE email = ?').get(String(email || '').trim().toLowerCase());
    if (!s) return 'aucun';
    const exp = Number(s.doit_changer) || 0;
    const codeValide = s.sel_code && Number(s.expire_code) > Date.now();
    if (!s.sel) return codeValide ? 'code_en_attente' : 'aucun';
    if (exp > 2 && Date.now() > exp) return 'provisoire_expire';
    if (exp === 2 || exp > Date.now()) return 'provisoire';
    return codeValide ? 'code_en_attente' : 'choisi';
  }
  /** Administrateur : définit un mot de passe PROVISOIRE (sans expiration ; la personne devra en choisir un autre dès sa connexion) et lève les blocages. */
  function definirMdpAdmin(email, mdp) {
    email = String(email || '').trim().toLowerCase();
    if (!Store.utilisateur(email)) throw erreur('Utilisateur inconnu');
    controleMdp(mdp);
    const e = empreinteDe(mdp);
    db.prepare(`INSERT INTO secrets (email, sel, empreinte, sel_code, empreinte_code, expire_code, doit_changer) VALUES (?, ?, ?, '', '', NULL, 2)
                ON CONFLICT(email) DO UPDATE SET sel = excluded.sel, empreinte = excluded.empreinte, sel_code = '', empreinte_code = '', expire_code = NULL, doit_changer = 2`)
      .run(email, e.sel, e.empreinte);
    db.prepare('DELETE FROM limites WHERE cle = ? OR cle = ?').run('T_' + email, 'C_' + email);
    return true;
  }
  /** Administrateur : fixe l'adresse de contact d'un compte (nettoyée et vérifiée). */
  function definirEmailContact(email, adresse) {
    if (!Store.utilisateur(email)) throw erreur('Utilisateur inconnu');
    const a = Annuaire.analyserEmail(adresse);
    if (adresse && !a.valide) throw erreur('Adresse e-mail invalide' + (a.problemes.length ? ' : ' + a.problemes[0] : ''), 'ADRESSE');
    Store.maj('Utilisateurs', { email }, { email_contact: adresse ? a.propre : '' });
    return a.propre;
  }

  return { liste, demanderCode, login, activer, reprendre, logout, userFromToken, estUsurpation, changerMdp, estParDefaut, emettreCode, publique,
           compteurs, etatSecret, definirMdpAdmin, definirEmailContact };
}

module.exports = { creerAuth, hash, PEPPER };
