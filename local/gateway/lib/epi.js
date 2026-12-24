// Dotation EPI (apps-script/gateway/Epi.gs) : même logique pure (Epi, réutilisée telle quelle : validation,
// tailles manquantes, récapitulatif à commander, portée), table SQLite (tailles_epi) au lieu de l'onglet
// « TaillesEPI ». Pas d'import depuis une liste Drive (epi_remplacer_base) ni d'envoi d'e-mail (epi_envoyer_lien
// journalise seulement) : aucun service Google/SMTP en local, voir README.
'use strict';
const path = require('path');
const Epi = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Epi.gs'));

function erreur(msg, code) { const e = new Error(msg); e.code = code || 'ERR'; return e; }
const CHAMPS = ['haut', 'pantalon', 'chaussures', 'veste_cuir', 'remarque'].concat(Epi.REFS);

function creerEpi(db, Store, Auth, Droits, Annuaire) {
  function niveau(u) {
    const n = Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')).epi || 0;
    if (n < 1) throw erreur('Droits insuffisants', 'DROITS');
    return n;
  }
  function ligne(email) {
    const l = db.prepare('SELECT * FROM tailles_epi WHERE lower(email) = ?').get(String(email || '').toLowerCase()) || {};
    const o = {}; CHAMPS.forEach(c => { o[c] = String(l[c] || ''); });
    o.maj_le = String(l.maj_le || ''); o.maj_par = String(l.maj_par || '');
    return o;
  }

  function moi(req) {
    const u = Auth.userFromToken(req.token), niv = niveau(u);
    const l = ligne(u.email);
    return { niveau: niv, nom: Annuaire.nomAffichable(u.nom, u.email), tailles: l, manquants: Epi.manquants(l), table: Epi.TABLE };
  }

  function enregistrer(req) {
    const u = Auth.userFromToken(req.token), niv = niveau(u);
    const email = String(req.email || u.email).toLowerCase(), cible = Store.utilisateur(email);
    if (!cible || String(cible.actif) === '0') throw erreur('Agent inconnu');
    if (!Epi.portee(niv, u, cible)) throw erreur('Droits insuffisants', 'DROITS');
    const r = Epi.valider(req);
    if (r.erreur) throw erreur(r.erreur);
    if (!Object.keys(r.champs).length) throw erreur('Rien à enregistrer.');
    const maintenant = new Date().toISOString();
    const cols = Object.keys(r.champs);
    db.prepare(`INSERT INTO tailles_epi (email, ${cols.join(', ')}, maj_le, maj_par) VALUES (?, ${cols.map(() => '?').join(', ')}, ?, ?)
                ON CONFLICT(email) DO UPDATE SET ${cols.map(c => c + ' = excluded.' + c).join(', ')}, maj_le = excluded.maj_le, maj_par = excluded.maj_par`)
      .run(email, ...cols.map(c => r.champs[c]), maintenant, u.email);
    Store.journal('epi', u.email, email + ' : ' + cols.join(', '));
    const l = ligne(email);
    return { tailles: l, manquants: Epi.manquants(l) };
  }

  function liste(req) {
    const u = Auth.userFromToken(req.token), niv = niveau(u);
    if (niv < 2) throw erreur('Droits insuffisants', 'DROITS');
    const parMail = {}; db.prepare('SELECT * FROM tailles_epi').all().forEach(r => { parMail[String(r.email).toLowerCase()] = r; });
    const agents = Store.table('Utilisateurs')
      .filter(x => x.email && String(x.actif) !== '0' && Droits.roleCanon(x.role) !== 'guest' && Epi.portee(niv, u, x))
      .map(x => {
        const l = parMail[String(x.email).toLowerCase()] || {};
        const o = { email: x.email, nom: Annuaire.nomAffichable(x.nom, x.email), matricule: x.matricule || '', organisme: String(x.dependance || '').replace(/\s+/g, ' ').trim() || 'SONATRACH', prestataire: Droits.roleCanon(x.role) === 'prestataire', service: String(x.service || '').replace(/\s+/g, ' ').trim(), fonction: x.fonction || '' };
        CHAMPS.forEach(c => { o[c] = String(l[c] || ''); });
        o.maj_le = String(l.maj_le || ''); o.manquants = Epi.manquants(o);
        return o;
      }).sort((a, b) => a.nom < b.nom ? -1 : 1);
    return { niveau: niv, agents, recap: Epi.recap(agents), table: Epi.TABLE };
  }

  // Pas d'envoi d'e-mail local : journalise qui AURAIT reçu le lien (utile pour vérifier la portée/le filtre sans SMTP).
  function envoyerLien(req) {
    const u = Auth.userFromToken(req.token), niv = niveau(u);
    if (niv < 2) throw erreur('Droits insuffisants', 'DROITS');
    const parMail = {}; db.prepare('SELECT * FROM tailles_epi').all().forEach(r => { parMail[String(r.email).toLowerCase()] = r; });
    let voulus = null; if (req.emails && req.emails.length) { voulus = {}; req.emails.forEach(e => { voulus[String(e).toLowerCase()] = 1; }); }
    const service = String(req.service || '').replace(/\s+/g, ' ').trim().toLowerCase(), maj = req.mode === 'maj';
    const organisme = String(req.organisme || '').replace(/\s+/g, ' ').trim().toUpperCase();
    const cibles = Store.table('Utilisateurs').filter(x => {
      if (!x.email || String(x.actif) === '0' || Droits.roleCanon(x.role) === 'guest' || Droits.roleCanon(x.role) === 'prestataire' || !Epi.portee(niv, u, x)) return false;
      if (service && String(x.service || '').replace(/\s+/g, ' ').trim().toLowerCase() !== service) return false;
      if (organisme && (String(x.dependance || '').replace(/\s+/g, ' ').trim().toUpperCase() || 'SONATRACH') !== organisme) return false;
      const m = String(x.email).toLowerCase();
      if (maj) return true;
      return voulus ? !!voulus[m] : Epi.manquants(parMail[m] || {}).length > 0;
    });
    console.log('[passerelle locale] Lien EPI non envoyé (pas de SMTP local) : ' + cibles.length + ' destinataire(s) : ' + cibles.map(x => x.email).join(', '));
    Store.journal('epi_lien', u.email, (maj ? '[mise à jour] ' : '') + cibles.length + ' destinataire(s) (non envoyé : pas de SMTP local)');
    return { envoyes: cibles.length, sans_adresse: 0, restant: 999 };
  }

  return { moi, enregistrer, liste, envoyerLien };
}

module.exports = { creerEpi };
