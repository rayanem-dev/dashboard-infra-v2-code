// Profil personnel (apps-script/gateway/Profil.gs) : même logique pure (profilValider_/profilFusion_,
// réutilisées telles quelles), tables SQLite (profils, demandes_acces) au lieu des onglets du même nom. Pas de
// MailApp local (une demande d'accès journalise seulement, au lieu de Mail.envoyerDemandeAcces) ; pas d'écriture
// BDDORGA (profil_enregistrer : la valeur reste dans la passerelle, comme le fait déjà la version en ligne en
// cas d'échec d'écriture BDDORGA — même trace dans le journal, sans bloquer l'agent).
'use strict';
const path = require('path');
const Profil = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Profil.gs'));

function erreur(msg, code) { const e = new Error(msg); e.code = code || 'ERR'; return e; }
const REGLES = { matricule: /^[A-Za-z0-9-]{3,15}$/, sap: /^[A-Za-z0-9-]{3,15}$/, nin: /^\d{18}$/ };
const NOMS_CHAMPS = { matricule: 'Matricule', sap: 'Matricule SAP', nin: 'NIN (18 chiffres)' };
const CORRIGEABLES = { fonction: 'Fonction', service: 'Service', dependance: 'Employeur', matricule: 'Matricule', sona: 'Identifiant SONA', nom: 'Nom officiel', sap: 'Matricule SAP', nin: 'NIN' };

function creerProfil(db, Store, Auth, Droits, Annuaire, pubUser) {
  function profilDe(email) { const r = db.prepare('SELECT * FROM profils WHERE lower(email) = ?').get(String(email || '').toLowerCase()); return r || null; }
  function acces(u) {
    const menu = Droits.menu(Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')), Store.table('Modules'), Store.table('Applications'), u.role);
    const ok = {}, accessibles = [];
    menu.forEach(m => (m.apps || []).forEach(a => { ok[String(a.url)] = true; accessibles.push({ titre: a.titre, emoji: a.emoji || '', url: a.url, module: m.titre, rubrique: a.rubrique || '' }); }));
    const vus = {}, non = [];
    Store.table('Applications').forEach(a => {
      const cle = String(a.url || a.titre); if (ok[cle] || vus[cle] || !a.titre) return; vus[cle] = true;
      non.push({ titre: a.titre, emoji: a.emoji || '', url: String(a.url || ''), description: String(a.description || '').slice(0, 200), module: a.module, rubrique: String(a.rubrique || '') });
    });
    return { accessibles, non_accessibles: non };
  }

  function moi(req) {
    const u = Auth.userFromToken(req.token);
    const dem = db.prepare('SELECT numero, titre, statut, cree_le FROM demandes_acces WHERE lower(email) = ? ORDER BY cree_le DESC LIMIT 30').all(String(u.email).toLowerCase());
    const o = profilDe(u.email);
    return { user: pubUser(u), photo: o && o.photo ? String(o.photo) : '', acces: acces(u), demandes: dem.map(r => ({ numero: String(r.numero), titre: String(r.titre), statut: String(r.statut), cree_le: String(r.cree_le) })) };
  }

  function maj(req) {
    const u = Auth.userFromToken(req.token), r = Profil.profilValider_(req);
    if (r.erreur) throw erreur(r.erreur);
    if (!Object.keys(r.champs).length) throw erreur('Rien à enregistrer.');
    const champs = r.champs, maintenant = new Date().toISOString();
    const cols = Object.keys(champs);
    db.prepare(`INSERT INTO profils (email, ${cols.join(', ')}, maj_le) VALUES (?, ${cols.map(() => '?').join(', ')}, ?)
                ON CONFLICT(email) DO UPDATE SET ${cols.map(c => c + ' = excluded.' + c).join(', ')}, maj_le = excluded.maj_le`)
      .run(String(u.email).toLowerCase(), ...cols.map(c => champs[c]), maintenant);
    Store.journal('profil_maj', u.email, cols.join(', '));
    return { user: pubUser(u) };
  }

  function photo(req) {
    const u = Auth.userFromToken(req.token), mini = String(req.mini || ''), grand = String(req.grand || '');
    if (mini || grand) {
      const ok = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
      if (!ok.test(mini) || !ok.test(grand)) throw erreur('Image non valable (JPEG attendu).');
      if (mini.length > 14000 || grand.length > 45000) throw erreur('Image trop lourde : choisissez-en une plus petite.');
    }
    const maintenant = new Date().toISOString();
    db.prepare(`INSERT INTO profils (email, photo_mini, photo, maj_le) VALUES (?, ?, ?, ?)
                ON CONFLICT(email) DO UPDATE SET photo_mini = excluded.photo_mini, photo = excluded.photo, maj_le = excluded.maj_le`)
      .run(String(u.email).toLowerCase(), mini, grand, maintenant);
    Store.journal('profil_photo', u.email, mini ? 'photo mise à jour' : 'photo retirée');
    return { photo: grand };
  }

  function photosMini(req) {
    Auth.userFromToken(req.token);
    const out = {};
    db.prepare("SELECT email, photo_mini FROM profils WHERE photo_mini != ''").all().forEach(r => {
      const x = Store.utilisateur(r.email); if (x && x.uid) out[String(x.uid)] = String(r.photo_mini);
    });
    return { photos: out };
  }

  function numeroDemande() {
    const annee = new Date().toISOString().slice(0, 4);
    const n = db.prepare('SELECT COUNT(*) AS n FROM demandes_acces').get().n + 1;
    return 'ACC-' + annee + '-' + ('000' + n).slice(-4);
  }
  function demandeSecretariat(u, titre, motif) {
    const numero = numeroDemande(), maintenant = new Date().toISOString();
    db.prepare('INSERT INTO demandes_acces (numero, email, titre, motif, statut, cree_le, traite_par, traite_le) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(numero, String(u.email).toLowerCase(), titre, motif, 'en_attente', maintenant, '', '');
    const dest = Store.table('Utilisateurs').filter(x => String(x.actif) !== '0' && Droits.roleCanon(x.role) === 'secretariat' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(x.email || ''))).map(x => String(x.email).toLowerCase());
    if (dest.length) console.log('[passerelle locale] Demande d\'accès non envoyée par e-mail (pas de SMTP local) : ' + numero + ' -> ' + dest.join(', '));
    Store.journal('acces_demande', u.email, numero + ' ' + titre);
    return { numero, emails: dest.length };
  }

  function demander(req) {
    const u = Auth.userFromToken(req.token), titre = String(req.titre || '').trim(), motif = String(req.motif || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const acc = acces(u);
    if (!acc.non_accessibles.some(a => a.titre === titre)) throw erreur('Cette application est déjà accessible ou n\'existe pas.');
    const deja = db.prepare("SELECT 1 FROM demandes_acces WHERE lower(email) = ? AND titre = ? AND statut = 'en_attente'").get(String(u.email).toLowerCase(), titre);
    if (deja) throw erreur('Vous avez déjà une demande en attente pour cette application.');
    return demandeSecretariat(u, titre, motif);
  }

  function correction(req) {
    const u = Auth.userFromToken(req.token), champ = String(req.champ || ''), lib = CORRIGEABLES[champ], valeur = String(req.valeur || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!lib) throw erreur('Ce champ ne se corrige pas par une demande.');
    if (!valeur) throw erreur('Indiquez la valeur correcte.');
    const titre = 'Correction de fiche : ' + lib + ' → ' + valeur;
    const deja = db.prepare("SELECT 1 FROM demandes_acces WHERE lower(email) = ? AND titre = ? AND statut = 'en_attente'").get(String(u.email).toLowerCase(), titre);
    if (deja) throw erreur('Cette demande de correction est déjà en attente.');
    return demandeSecretariat(u, titre, String(req.motif || '').replace(/\s+/g, ' ').trim().slice(0, 300));
  }

  function demandes(req) {
    const u = Auth.userFromToken(req.token);
    if ((Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')).securite || 0) < 3) throw erreur('Droits insuffisants', 'DROITS');
    const noms = {}; Store.table('Utilisateurs').forEach(x => { noms[String(x.email).toLowerCase()] = { nom: Annuaire.nomAffichable(x.nom, x.email), service: x.service || '', role: x.role || '' }; });
    const l = db.prepare('SELECT * FROM demandes_acces ORDER BY cree_le DESC LIMIT 100').all().map(r => {
      const n = noms[String(r.email).toLowerCase()] || {};
      return { numero: String(r.numero), email: String(r.email), agent: n.nom || String(r.email), service: n.service || '', role: n.role || '', titre: String(r.titre), motif: String(r.motif || ''), statut: String(r.statut), cree_le: String(r.cree_le), traite_par: String(r.traite_par || '') };
    });
    return { demandes: l };
  }

  function traiter(req) {
    const u = Auth.userFromToken(req.token);
    if ((Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')).securite || 0) < 3) throw erreur('Droits insuffisants', 'DROITS');
    const statut = String(req.statut) === 'refusee' ? 'refusee' : 'accordee';
    const r = db.prepare('SELECT numero FROM demandes_acces WHERE numero = ?').get(String(req.numero));
    if (!r) throw erreur('Demande introuvable');
    db.prepare('UPDATE demandes_acces SET statut = ?, traite_par = ?, traite_le = ? WHERE numero = ?').run(statut, u.email, new Date().toISOString(), r.numero);
    Store.journal('acces_traite', u.email, String(r.numero) + ' ' + statut);
    return { numero: String(r.numero), statut };
  }

  function enregistrer(req) {
    const u = Auth.userFromToken(req.token), champs = {}, faits = [];
    Object.keys(REGLES).forEach(k => {
      const v = String(req[k] == null ? '' : req[k]).replace(/\s+/g, '');
      if (!v) return;
      if (String(u[k] || '').trim()) return;
      if (!REGLES[k].test(v)) throw erreur(NOMS_CHAMPS[k] + ' : format invalide.');
      champs[k] = v; faits.push(k);
    });
    if (!faits.length) throw erreur('Rien à enregistrer : ces champs sont déjà renseignés (pour les corriger, contactez le secrétariat).');
    Store.maj('Utilisateurs', { email: u.email }, champs);
    Store.journal('profil', u.email, 'champs renseignés : ' + faits.join(', '));
    return { user: pubUser(Store.utilisateur(u.email)) };
  }

  return { moi, maj, photo, photosMini, demander, correction, demandes, traiter, enregistrer };
}

module.exports = { creerProfil };
