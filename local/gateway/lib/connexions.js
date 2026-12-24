// Journal de connexion et aide au dépannage (apps-script/gateway/Connexions.gs) : même logique pure (Connexions
// .evenements/.conseils/.LIBELLES, réutilisées telles quelles), journal lu depuis la table SQLite « journal »
// au lieu de l'onglet « Journal ». Pas de MailApp local (admin_test_mail journalise seulement) ; admin_emails
// n'a pas de reprise BDDORGA (ignores_bddorga toujours vide : pas de BDDORGA en local).
'use strict';
const path = require('path');
const Connexions = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Connexions.gs'));
const { CFG } = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Config.gs'));

function erreur(msg, code) { const e = new Error(msg); e.code = code || 'ERR'; return e; }

function creerConnexions(db, Store, Auth, Droits, Annuaire) {
  function admin(req) {
    const u = Auth.userFromToken(req.token);
    if ((Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')).securite || 0) < 3) throw erreur('Droits insuffisants', 'DROITS');
    return u;
  }
  /** [date, action, email, detail] du plus ancien au plus récent, comme la lecture d'une plage de l'onglet « Journal ». */
  function lignes(n) {
    return db.prepare('SELECT horodatage, action, email, detail FROM journal ORDER BY id ASC LIMIT ?').all(n)
      .map(r => [r.horodatage, r.action, r.email, r.detail]);
  }

  function listeConnexions(req) {
    admin(req);
    const noms = {}; Store.table('Utilisateurs').forEach(x => { noms[String(x.email).toLowerCase()] = Annuaire.nomAffichable(x.nom, x.email); });
    return { evenements: Connexions.evenements(lignes(4000), req.q, Math.min(Number(req.limite) || 200, 500), noms) };
  }

  function diagnostic(req) {
    admin(req);
    const email = String(req.email || '').trim().toLowerCase(), u = Store.utilisateur(email);
    if (!u) throw erreur('Utilisateur inconnu');
    const cpt = Auth.compteurs(email), ev = Connexions.evenements(lignes(4000), email, 100, {});
    const vu = a => ev.find(e => e.action === a);
    const codeEchec = vu('code_echec'), codeOk = vu('code_envoye') || vu('code_email'), cnx = vu('connexion'), refus = vu('connexion_echec');
    const d = {
      email, nom: Annuaire.nomAffichable(u.nom, u.email), actif: String(u.actif) !== '0', etat: Auth.etatSecret(email),
      bloque: cpt.essais >= CFG.MAX_TENTATIVES,
      essais: cpt.essais, demandes_code: cpt.demandes_code,
      dernier_login: cnx ? cnx.date : '', dernier_refus: refus ? refus.date + ' — ' + refus.detail : '',
      dernier_code_envoye: codeOk ? codeOk.date : '', dernier_code_echec: codeEchec ? codeEchec.date + ' — ' + codeEchec.detail : '', quota_mail: ''
    };
    d.conseils = Connexions.conseils(d);
    return d;
  }

  function definirMdp(req) {
    const a = admin(req);
    let mdp = String(req.mdp || '').trim();
    if (!mdp) {
      const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'; mdp = '';
      for (let i = 0; i < 8; i += 1) mdp += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
    }
    Auth.definirMdpAdmin(req.email, mdp);
    Store.journal('mdp_admin', String(req.email).toLowerCase(), 'défini par ' + a.email + ' (provisoire : à changer à la prochaine connexion)');
    return { mdp };
  }

  function testMail(req) {
    const a = admin(req), email = String(req.email || '').trim().toLowerCase();
    if (!Store.utilisateur(email)) throw erreur('Utilisateur inconnu');
    console.log('[passerelle locale] E-mail de test non envoyé (pas de SMTP local) : ' + email);
    Store.journal('test_mail', email, 'envoyé par ' + a.email);
    return { envoye: true };
  }

  function emailVisible(s) { return String(s == null ? '' : s).replace(/[\u200B-\u200F\u2060\u2028\u2029\uFEFF\u00AD\u00A0\u202F\u3000]/g, c => '⟦U+' + ('0000' + c.charCodeAt(0).toString(16).toUpperCase()).slice(-4) + '⟧'); }

  /** Contrôle de toutes les adresses e-mail des comptes du portail. Ne modifie rien. Pas de reprise BDDORGA en local. */
  function emailsControle(req) {
    admin(req);
    const us = Store.table('Utilisateurs'), probleme = [], vus = {};
    us.forEach(u => { const p = Annuaire.analyserEmail(u.email_contact || u.email).propre; if (p) (vus[p] = vus[p] || []).push(Annuaire.nomAffichable(u.nom, u.email)); });
    us.forEach(u => {
      const a = Annuaire.analyserEmail(u.email), c = u.email_contact ? Annuaire.analyserEmail(u.email_contact) : null;
      const pb = a.problemes.slice(), utile = c && c.valide ? c : a;
      if (c && !c.valide) pb.push('adresse de contact invalide : ' + c.problemes.join(', '));
      const dup = vus[utile.propre] && vus[utile.propre].length > 1 ? vus[utile.propre] : null;
      if (dup) pb.push('même adresse que : ' + dup.filter(n => n !== Annuaire.nomAffichable(u.nom, u.email)).join(', '));
      if (!pb.length || (pb.length === 1 && /^majuscules/.test(pb[0]))) return;
      probleme.push({
        email: u.email, nom: Annuaire.nomAffichable(u.nom, u.email), brut: emailVisible(u.email), contact: u.email_contact || '', propre: utile.propre, valide: utile.valide, problemes: pb,
        suggestion: utile.valide && (u.email_contact ? false : a.propre !== String(u.email).toLowerCase()) ? a.suggestion : (!utile.valide ? utile.suggestion : '')
      });
    });
    return { total: us.length, problemes: probleme, ignores_bddorga: [] };
  }

  function emailContact(req) {
    const a = admin(req), propre = Auth.definirEmailContact(String(req.email || '').toLowerCase(), String(req.contact || ''));
    Store.journal('email_contact', String(req.email).toLowerCase(), 'adresse de contact ' + (propre ? 'définie' : 'effacée') + ' par ' + a.email);
    return { contact: propre };
  }

  return { listeConnexions, diagnostic, definirMdp, testMail, emailsControle, emailContact };
}

module.exports = { creerConnexions };
