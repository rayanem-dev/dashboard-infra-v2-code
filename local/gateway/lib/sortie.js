// Dossier de sortie commun (apps-script/gateway/Sortie.gs, page sortie.html) : liste, impression en un clic,
// suppression des PDF générés par le portail. En ligne c'est un dossier Drive ; en local, un simple dossier
// (local/gateway/data/sortie/) — même principe que lib/pec/server.js (DOSSIER_PDF), même idée que la brique
// _output documentée dans le dépôt lib. Pas de MailApp local : « envoyer par e-mail » journalise seulement
// (voir local/pec/README.md pour la même limitation déjà documentée côté Prise en charge).
'use strict';
const path = require('path');
const fs = require('fs');
const Droits = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Droits.gs'));
const Sortie = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Sortie.gs'));

function erreur(msg, code) { const e = new Error(msg); e.code = code || 'ERR'; return e; }
function fmtDate(d) { const p = n => String(n).padStart(2, '0'); return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }

function creerSortie(db, Store, Auth, dossier) {
  fs.mkdirSync(dossier, { recursive: true });
  function admin(req) {
    const u = Auth.userFromToken(req.token);
    if ((Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')).securite || 0) < 3) throw erreur('Droits insuffisants', 'DROITS');
    return u;
  }
  function fichiers() {
    return fs.readdirSync(dossier)
      .filter(n => n.toLowerCase().endsWith('.pdf'))
      .map(n => { const st = fs.statSync(path.join(dossier, n)); return { nom: n, t: st.mtimeMs, date: fmtDate(st.mtime) }; })
      .sort((a, b) => b.t - a.t);
  }
  function fichier(nom) {
    const n = String(nom || '').replace(/[\\/]/g, '');   // jamais un chemin : seulement un nom de fichier de ce dossier
    const p = path.join(dossier, n);
    if (!n || !fs.existsSync(p)) throw erreur("Ce fichier n'appartient pas aux documents générés.");
    return p;
  }

  function liste(req) {
    admin(req);
    const l = fichiers().slice(0, 300).map(x => ({ id: x.nom, nom: x.nom.replace(/\.pdf$/i, ''), type: Sortie.type(x.nom), date: x.date }));
    return { fichiers: l, regle: true, email_suspendu: false };
  }
  function imprimer(req) {
    admin(req);
    const p = fichier(req.id);
    return { nom: path.basename(p), base64: fs.readFileSync(p).toString('base64') };
  }
  function envoyer(req) {
    const u = admin(req), p = fichier(req.id), lib = Sortie.type(path.basename(p));
    console.log('[passerelle locale] Envoi par e-mail non disponible (pas de serveur SMTP) : ' + lib + ' - ' + path.basename(p) + ' aurait été envoyé au secrétariat.');
    Store.journal('sortie_envoi', u.email, path.basename(p) + ' (non envoyé : pas de SMTP local)');
    return {};
  }
  function supprimer(req) {
    const u = admin(req), p = fichier(req.id);
    fs.unlinkSync(p);
    Store.journal('sortie_suppr', u.email, path.basename(p));
    return {};
  }
  function toutSupprimer(req) {
    const u = admin(req);
    let n = 0;
    fichiers().forEach(x => { try { fs.unlinkSync(path.join(dossier, x.nom)); n += 1; } catch (e) { /* déjà supprimé entre-temps */ } });
    Store.journal('sortie_tout_suppr', u.email, n + ' fichier(s)');
    return { message: n + ' fichier(s) supprimé(s).' };
  }

  return { liste, imprimer, envoyer, supprimer, toutSupprimer };
}

module.exports = { creerSortie };
