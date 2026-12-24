// Signalements terrain (apps-script/gateway/Signalements.gs) : même logique pure (Signal, réutilisée telle quelle :
// validation, titre, destinataires, message, transitions de statut, limite quotidienne), mais table SQLite au lieu
// de l'onglet « Signalements », et pas de MailApp local (l'alerte est journalisée, jamais envoyée — voir README).
'use strict';
const path = require('path');
const crypto = require('crypto');
const Signal = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Signalements.gs'));

function erreur(msg, code) { const e = new Error(msg); e.code = code || 'ERR'; return e; }

function creerSignalements(db, Store, Auth, Droits, Parametres) {
  function acces(u) { return Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')); }
  function droit(req, min) {
    const u = Auth.userFromToken(req.token);
    if ((acces(u).signalement || 0) < min) throw erreur('Droits insuffisants', 'DROITS');
    return u;
  }
  function config() {
    const presta = Parametres.parametre('signalements.prestataire').trim();
    return {
      travaux: Parametres.parametre('signalements.travaux').split(',').map(t => t.trim()).filter(Boolean).slice(0, 20),
      service: Parametres.adresses('signalements.service'), conducteurs: Parametres.adresses('signalements.conducteurs'), urgence: Parametres.adresses('signalements.urgence'),
      prestataire: presta, prestataire_nom: Parametres.parametre('signalements.prestataire_nom').trim(), prestataire_auto: Number(Parametres.parametre('signalements.prestataire_auto')) === 1
    };
  }
  function envoyer(opts) {
    console.log('[passerelle locale] E-mail non envoyé (pas de SMTP local) : ' + opts.subject + ' -> ' + (opts.to || '') + (opts.cc ? ' (cc: ' + opts.cc + ')' : ''));
  }
  function public_(o, complet) {
    const r = { id: String(o.id), cree_le: String(o.cree_le), par_nom: String(o.par_nom || ''), categorie: String(o.categorie), sous_type: String(o.sous_type || ''), urgence: String(o.urgence || 'normal'), description: String(o.description || ''),
      statut: String(o.statut || 'ouvert'), statut_par: String(o.statut_par || ''), statut_le: String(o.statut_le || ''), note: String(o.note || ''), transmis_le: String(o.transmis_le || ''), titre: Signal.titre({ categorie: o.categorie, sous_type: o.sous_type, puits: o.puits }),
      lieu: String(o.lieu || ''), puits: String(o.puits || ''), lat: o.lat === '' || o.lat == null ? null : Number(o.lat), lon: o.lon === '' || o.lon == null ? null : Number(o.lon) };
    if (!complet) r.par_email = String(o.par_email || '');
    return r;
  }
  function lignes() { return db.prepare('SELECT * FROM signalements').all(); }

  function creer(req) {
    const u = droit(req, 1), s = Signal.valider(req.signalement);
    const tout = lignes(), debut = new Date(); debut.setHours(0, 0, 0, 0);
    const aujourdhui = tout.filter(o => String(o.par_email).toLowerCase() === String(u.email).toLowerCase() && new Date(o.cree_le) >= debut).length;
    if (aujourdhui >= Signal.PAR_JOUR) throw erreur('Limite atteinte : ' + Signal.PAR_JOUR + ' alertes par jour');
    const recent = tout.find(o => String(o.par_email).toLowerCase() === String(u.email).toLowerCase() && o.categorie === s.categorie && String(o.puits) === s.puits && String(o.lieu) === s.lieu && String(o.description) === s.description && Date.now() - new Date(o.cree_le).getTime() < 10 * 60000);
    if (recent) return { id: String(recent.id), alertes: 0, alerte: 'déjà enregistré', doublon: true };
    let n = 0; tout.forEach(o => { const m = /^S-(\d+)$/.exec(String(o.id)); if (m) n = Math.max(n, Number(m[1])); });
    const id = 'S-' + (n + 1), maintenant = new Date().toISOString(), cfg = config(), dest = Signal.destinataires(s, cfg), msg = Signal.message(s, u.nom || u.email, '');
    let alerte = '';
    if (dest.to.length || dest.cc.length) { envoyer({ to: (dest.to.length ? dest.to : dest.cc).join(','), cc: dest.to.length ? dest.cc.join(',') : '', subject: msg.sujet, body: msg.texte }); alerte = dest.to.concat(dest.cc).length + ' adresse(s) (non envoyé : pas de SMTP local)'; }
    else alerte = 'aucun destinataire configuré';
    db.prepare(`INSERT INTO signalements (id, cree_le, par_email, par_nom, categorie, sous_type, urgence, puits, lieu, lat, lon, precision, description, statut, alerte)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ouvert', ?)`)
      .run(id, maintenant, u.email, u.nom || '', s.categorie, s.sous_type, s.urgence, s.puits, s.lieu, s.lat, s.lon, s.precision || 0, s.description, alerte);
    Store.journal('alerte_terrain_creee', u.email, id + ' ' + Signal.titre(s));
    return { id, alertes: dest.to.length + dest.cc.length, alerte };
  }

  function liste(req) {
    const u = droit(req, 1), a = acces(u), tout = lignes(), complet = (a.puits || 0) >= 1 || (a.signalement || 0) >= 2;
    const limite = new Date(Date.now() - 30 * 864e5), moi = String(u.email).toLowerCase();
    const l = tout.filter(o => complet || String(o.par_email).toLowerCase() === moi).filter(o => String(o.statut) === 'ouvert' || String(o.statut) === 'pris' || new Date(o.statut_le || o.cree_le) >= limite);
    const cfg = config();
    return {
      signalements: l.map(o => { const r = public_(o, false); r.mien = String(o.par_email).toLowerCase() === moi; delete r.par_email; return r; }).sort((x, y) => x.cree_le < y.cree_le ? 1 : -1),
      peut_traiter: (a.signalement || 0) >= 2, prestataire_configure: Signal.emailOk(cfg.prestataire), prestataire_nom: cfg.prestataire_nom, travaux: cfg.travaux, categories: Signal.CATEGORIES, statuts: Signal.STATUTS, voit_tout: complet
    };
  }

  function statut(req) {
    const u = droit(req, 2), vers = String(req.statut || '');
    const l = db.prepare('SELECT * FROM signalements WHERE id = ?').get(String(req.id || ''));
    if (!l) throw erreur('Alerte introuvable : actualisez la liste');
    if (!Signal.STATUTS[vers] || !Signal.transitionOk(String(l.statut || 'ouvert'), vers)) throw erreur('Ce changement de statut n\'est pas possible');
    const maintenant = new Date().toISOString(), note = String(req.note || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    db.prepare('UPDATE signalements SET statut=?, statut_par=?, statut_le=?' + (note || vers === 'ouvert' ? ', note=?' : '') + ' WHERE id=?')
      .run(...(note || vers === 'ouvert' ? [vers, u.nom || u.email, maintenant, note, l.id] : [vers, u.nom || u.email, maintenant, l.id]));
    Store.journal('signalement_statut', u.email, l.id + ' → ' + vers);
    if ((vers === 'realise' || vers === 'annule') && Signal.emailOk(l.par_email) && String(l.par_email).toLowerCase() !== String(u.email).toLowerCase()) {
      envoyer({ to: l.par_email, subject: 'Votre alerte ' + l.id + ' : ' + Signal.STATUTS[vers].toLowerCase(), body: Signal.titre({ categorie: l.categorie, sous_type: l.sous_type, puits: l.puits }) + '\nStatut : ' + Signal.STATUTS[vers] + (note ? '\nNote : ' + note : '') });
    }
    return { id: l.id, statut: vers };
  }

  function prestataire(req) {
    const u = droit(req, 2), cfg = config(), l = db.prepare('SELECT * FROM signalements WHERE id = ?').get(String(req.id || ''));
    if (!l) throw erreur('Alerte introuvable : actualisez la liste');
    if (!Signal.emailOk(cfg.prestataire)) throw erreur("Aucun prestataire de dessablage configuré : renseignez son adresse dans Paramètres (Signalements terrain)");
    const s = { categorie: l.categorie, sous_type: l.sous_type, urgence: l.urgence, puits: l.puits, lieu: l.lieu, lat: l.lat, lon: l.lon, precision: l.precision, description: l.description };
    const msg = Signal.message(s, l.par_nom || l.par_email, ''), service = Signal.destinataires(s, { service: cfg.service, conducteurs: [], urgence: [] }).to;
    envoyer({ to: cfg.prestataire, cc: service.join(','), subject: msg.sujet + ' (' + l.id + ')', body: 'Merci d\'intervenir pour l\'alerte suivante.\n\n' + msg.texte });
    const maintenant = new Date().toISOString();
    db.prepare('UPDATE signalements SET transmis_le = ? WHERE id = ?').run(maintenant, l.id);
    Store.journal('signalement_prestataire', u.email, l.id + ' → ' + cfg.prestataire);
    return { id: l.id, transmis_le: maintenant };
  }

  return { creer, liste, statut, prestataire };
}

module.exports = { creerSignalements };
