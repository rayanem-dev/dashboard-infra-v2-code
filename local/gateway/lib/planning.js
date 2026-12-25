// Planning (rotations, Main.gs) et simulation / demandes de modification (apps-script/gateway/Modifications.gs) :
// ces deux fichiers n'ont pas de module.exports (logique entièrement impure, Store/Auth/Annuaire/Droits en
// variables globales côté Apps Script) — contrairement aux autres modules, il n'y a donc rien à `require()` ici
// à part les moteurs PURS déjà testés en Node (Planning.gs, Dates.gs, js/simulation.js, VisAVis.gs pour
// planningPortee_) : le reste de ce fichier reproduit fidèlement, à la main, la même logique que Main.gs/
// Modifications.gs, avec Store (SQLite) à la place des onglets Google Sheets.
//
// Non reproduit ici (mêmes limites que partout ailleurs dans la passerelle locale) :
//  - visavisCarte_ (module Vis-à-vis non encore porté) : simuVisibles_ se rabat donc toujours sur « tout le
//    monde » pour les niveaux 1/2 (comme le vrai code quand l'onglet VisAVis n'existe pas encore) ;
//  - LockService (verrou d'écriture concurrente) : inutile ici, les requêtes SQLite sont déjà synchrones ;
//  - Mail.envoyerDemande (e-mail de la demande) : journalisé seulement, comme toutes les autres actions d'e-mail
//    de la passerelle locale (pas de SMTP local).
'use strict';
const path = require('path');
const DIR = path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway');
// Dates.gs/today() appelle Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd') (Apps
// Script) : même résultat en UTC avec ces deux globales minimales (reprises telles quelles par les autres
// modules qui chargent Dates.gs, pas de logique propre à la passerelle locale ici).
global.Utilities = global.Utilities || { formatDate: d => d.toISOString().slice(0, 10) };
global.Session = global.Session || { getScriptTimeZone: () => 'UTC' };
global.Cycle = global.Cycle || require(path.join(DIR, 'Cycle.gs'));
const Planning = require(path.join(DIR, 'Planning.gs'));
const Dates = global.Dates || require(path.join(DIR, 'Dates.gs'));
const VisAVis = require(path.join(DIR, 'VisAVis.gs'));
const Simulation = require(path.join(__dirname, '..', '..', '..', 'js', 'simulation.js'));

const VILLE = 'Rhourde Nouss';
const SIMU_SUPPRIMABLES = ['refusee', 'annulee', 'remplacee'];
const SIMU_ANNULABLES = ['en_attente', 'appliquee', 'approuvee'];
const SIMU_OBJETS = {
  creation: { agent: 'Modification de votre planning enregistrée', secretariat: 'Modification de planning (pour traitement)', chef_service: 'Modification de planning (pour information)', chef_division: 'Demande de modification de planning (demande d\'accord)' },
  approbation: { agent: 'Votre demande de modification de planning est approuvée', secretariat: 'Demande de modification de planning approuvée (pour traitement)', chef_service: 'Demande de modification de planning approuvée (pour information)', chef_division: 'Demande de modification de planning approuvée (pour information et signature)' },
  refus: { agent: 'Votre demande de modification de planning est rejetée', secretariat: 'Demande de modification de planning rejetée (pour information)', chef_service: 'Demande de modification de planning rejetée (pour information)', chef_division: 'Demande de modification de planning rejetée (pour information)' }
};

function erreur(msg, code) { return Object.assign(new Error(msg), { code: code || 'ERR' }); }
function droits() { return erreur('Droits insuffisants', 'DROITS'); }
function jour(v) {
  const s = String(v == null ? '' : v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(v); return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}
function json(v, defaut) { try { return JSON.parse(String(v)); } catch (e) { return defaut; } }

function creerPlanning(db, Store, Auth, Droits, Annuaire, Parametres, TitresConge) {
  function acces(u) { return Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')); }
  function cible(email) { if (!Store.utilisateur(email)) throw erreur('Utilisateur inconnu'); }

  function rotationDe(email) {
    const r = db.prepare('SELECT * FROM rotations WHERE lower(email) = ?').get(String(email).toLowerCase());
    if (!r) return null;
    const rq = r.reliquat;
    return { statut: String(r.statut), depuis: jour(r.depuis), jours_travail: Number(r.jours_travail), jours_repos: Number(r.jours_repos), reliquat: (rq === '' || rq == null || isNaN(Number(rq))) ? null : Number(rq) };
  }

  // ---------- Simulation / modification (Modifications.gs) ----------
  function simuNiveau(u) { return acces(u).simulation || 0; }
  function simuNorm(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function simuDansPortee(u, c) {
    const niv = simuNiveau(u);
    if (niv >= 3) return true;
    if (niv >= 2) return !!simuNorm(u.service) && simuNorm(u.service) === simuNorm(c.service);
    return false;
  }
  function simuCible(u, uid) {
    const c = Store.parUid(uid);
    if (!c || String(c.actif) === '0') throw erreur('Agent inconnu');
    if (!simuDansPortee(u, c)) throw droits();
    return c;
  }
  /** `null` = tout le monde (niveau 2/3) ; sans le module Vis-à-vis, un niveau 1 voit aussi tout le monde. */
  function simuVisibles(u) { return simuNiveau(u) >= 1 ? null : {}; }

  function correctionsParEmail(approuveesSeulement) {
    const out = {}, ok = approuveesSeulement ? ['approuvee', 'initial'] : ['approuvee', 'appliquee', 'initial'];
    let l = []; try { l = Store.table('Modifications'); } catch (e) { l = []; }
    l.filter(r => ok.indexOf(String(r.statut)) >= 0)
      .sort((a, b) => {
        const ia = String(a.statut) === 'initial' ? 0 : 1, ib = String(b.statut) === 'initial' ? 0 : 1;
        return ia - ib || (String(a.cree_le) < String(b.cree_le) ? -1 : String(a.cree_le) > String(b.cree_le) ? 1 : 0);
      })
      .forEach(r => {
        const m = { debut: jour(r.debut), periodes: json(r.periodes, []), reprise: String(r.reprise) };
        if (!Simulation.estDate(m.debut) || !m.periodes.length) return;
        const k = String(r.email).toLowerCase();
        out[k] = (out[k] || []).filter(c => c.date < m.debut).concat(Simulation.corrections(m));
      });
    TitresConge.fusionnerCorrections(out);
    return out;
  }
  function soldeDe(email) {
    const rot = rotationDe(email); let solde = rot && rot.reliquat !== null ? rot.reliquat : 0, l = [];
    try { l = Store.table('Modifications'); } catch (e) { l = []; }
    l.forEach(r => { if (String(r.statut) === 'approuvee' && String(r.email).toLowerCase() === String(email).toLowerCase()) solde += Number(r.reliquat_net) || 0; });
    return { initial: rot && rot.reliquat !== null ? rot.reliquat : null, solde };
  }
  function correctionsDe(email) { return correctionsParEmail()[String(email).toLowerCase()] || []; }
  function correctionsValideesDe(email) { return correctionsParEmail(true)[String(email).toLowerCase()] || []; }

  function situationDe(u) {
    if ((acces(u).planning || 0) < 1) return { acces: false };
    const rot = rotationDe(u.email);
    if (!rot) return { acces: true, configuree: false, nom: u.nom };
    return { acces: true, configuree: true, nom: u.nom, rotation: rot, reliquat: rot.reliquat, solde: soldeDe(u.email).solde, reliquat_renseigne: rot.reliquat !== null, situation: Planning.situation(rot, correctionsDe(u.email), Dates.today()) };
  }
  function situation(req) { return situationDe(Auth.userFromToken(req.token)); }
  function reliquatValide(x) {
    const n = Number(x);
    if (x === '' || x === null || x === undefined || !isFinite(n) || Math.floor(n) !== n || Math.abs(n) > 365) throw erreur('Reliquat : un nombre entier de jours entre −365 et 365 (0 si vous n\'en avez pas)');
    return n;
  }
  function rotationEnregistrer(req) {
    const u = Auth.userFromToken(req.token), niv = acces(u).planning || 0;
    const email = String(req.email || u.email).toLowerCase();
    if (email !== String(u.email).toLowerCase()) { if (niv < 3) throw droits(); cible(email); } else if (niv < 1) throw droits();
    const rot = { statut: String(req.statut), depuis: String(req.depuis), jours_travail: Number(req.jours_travail), jours_repos: Number(req.jours_repos) };
    let err = Planning.valider(rot, Dates.today()); if (err) throw erreur(err);
    const maintenant = new Date().toISOString();
    let rel;
    if (req.reliquat !== undefined && req.reliquat !== null && req.reliquat !== '') rel = reliquatValide(req.reliquat);
    const existant = db.prepare('SELECT reliquat FROM rotations WHERE lower(email) = ?').get(email);
    if (rel === undefined) rel = existant ? existant.reliquat : null;
    db.prepare(`INSERT INTO rotations (email, statut, depuis, jours_travail, jours_repos, reliquat, maj_par, maj_le) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(email) DO UPDATE SET statut = excluded.statut, depuis = excluded.depuis, jours_travail = excluded.jours_travail, jours_repos = excluded.jours_repos, reliquat = excluded.reliquat, maj_par = excluded.maj_par, maj_le = excluded.maj_le`)
      .run(email, rot.statut, rot.depuis, rot.jours_travail, rot.jours_repos, rel, u.email, maintenant);
    Store.journal('rotation', u.email, email + ' ' + rot.statut + ' depuis ' + rot.depuis + ' (' + rot.jours_travail + '/' + rot.jours_repos + ')');
    return situationDe(Store.utilisateur(email));
  }
  function reliquatEnregistrer(req) {
    const u = Auth.userFromToken(req.token), niv = acces(u).planning || 0;
    const email = String(req.email || u.email).toLowerCase();
    if (email !== String(u.email).toLowerCase()) { if (niv < 3) throw droits(); cible(email); } else if (niv < 1) throw droits();
    if (!rotationDe(email)) throw erreur(email === String(u.email).toLowerCase() ? 'Renseignez d\'abord votre rotation' : 'Cet agent n\'a pas encore de rotation');
    const v = reliquatValide(req.reliquat);
    db.prepare('UPDATE rotations SET reliquat = ?, maj_par = ?, maj_le = ? WHERE lower(email) = ?').run(v, u.email, new Date().toISOString(), email);
    Store.journal('reliquat', u.email, email + ' reliquat initial : ' + v);
    return email === String(u.email).toLowerCase() ? situation(req) : { reliquat: v };
  }
  function planning(req) {
    const u = Auth.userFromToken(req.token), niv = acces(u).planning || 0;
    if (niv < 1) throw droits();
    const auj = Dates.today();
    const debut = Dates.isDate(req.debut) ? req.debut : Dates.addDays(auj, -7);
    const n = Math.max(7, Math.min(370, Number(req.jours) || 35));
    const tous = niv >= 3, moi = String(u.email).toLowerCase();
    const mods = correctionsParEmail();
    const vis = tous ? null : simuVisibles(u);
    const lignes = Store.table('Utilisateurs').filter(x => String(x.actif) !== '0' && x.email && (tous || String(x.email).toLowerCase() === moi || (vis && vis[String(x.uid)]) || (niv >= 2 && VisAVis.planningPortee_(u, x))))
      .map(x => {
        const l = { uid: String(x.uid || ''), nom: Annuaire.nomAffichable(x.nom, x.email), service: x.service, fonction: x.fonction, dependance: x.dependance || '', configuree: false, moi: String(x.email).toLowerCase() === moi };
        if (niv >= 3) l.email = x.email;
        const rot = rotationDe(x.email);
        if (!rot) return l;
        const corr = mods[String(x.email).toLowerCase()] || [];
        const s = Planning.situation(rot, corr, auj);
        l.configuree = true; l.rotation = { jours_travail: rot.jours_travail, jours_repos: rot.jours_repos, statut: rot.statut, depuis: rot.depuis, reliquat: rot.reliquat };
        l.situation = s; l.grille = Planning.grille(rot, corr, debut, n);
        return l;
      });
    return { aujourdhui: auj, debut, jours: n, peutVoirTous: niv >= 2, portee: niv >= 3 ? 'division' : niv >= 2 ? 'equipe' : 'moi', peutModifier: niv >= 3, lignes };
  }

  function simuAgents(req) {
    const u = Auth.userFromToken(req.token);
    if (simuNiveau(u) < 1) throw droits();
    const vis = simuVisibles(u), rots = {}; Store.table('Rotations').forEach(r => { rots[String(r.email).toLowerCase()] = true; });
    const agents = Store.table('Utilisateurs').filter(x => String(x.actif) !== '0' && x.uid && x.email && (!vis || vis[String(x.uid)]))
      .map(x => ({ uid: String(x.uid), nom: Annuaire.nomAffichable(x.nom, x.email), service: x.service || '', fonction: x.fonction || '', dependance: x.dependance || '', modifiable: simuDansPortee(u, x), configuree: !!rots[String(x.email).toLowerCase()], vis_travail: '', vis_chambre: '' }))
      .sort((a, b) => (a.nom < b.nom ? -1 : 1));
    return { agents, niveau: simuNiveau(u), moi: String(u.uid || '') };
  }
  function simuDonnees(req) {
    const u = Auth.userFromToken(req.token);
    if (simuNiveau(u) < 1) throw droits();
    const c = Store.parUid(req.uid), vis = simuVisibles(u);
    if (!c || String(c.actif) === '0') throw erreur('Agent inconnu');
    if (vis && !vis[String(c.uid)]) throw droits();
    const rot = rotationDe(c.email); if (!rot) throw erreur('Cet agent n\'a pas encore renseigné sa rotation');
    const auj = Dates.today();
    const debut = Dates.isDate(req.debut) ? req.debut : Dates.addDays(auj, -35);
    const n = Math.max(30, Math.min(400, Number(req.jours) || 240));
    return { uid: String(c.uid), nom: Annuaire.nomAffichable(c.nom, c.email), service: c.service || '', fonction: c.fonction || '', rotation: rot,
             aujourdhui: auj, debut, jours: n, grille: Planning.grille(rot, correctionsDe(c.email), debut, n), reliquat_initial: soldeDe(c.email).initial, solde: soldeDe(c.email).solde };
  }
  function simuModif(req) { return { debut: String(req.debut || ''), periodes: (Array.isArray(req.periodes) ? req.periodes : []).map(p => ({ type: String(p && p.type), jours: Number(p && p.jours) })), reprise: String(req.reprise || '') }; }
  function simuLignes(l, fin) { return l.filter(x => x.du <= fin).slice(0, 14); }
  function simuTableaux(rot, corr, m) {
    const jt = Number(rot.jours_travail), jr = Number(rot.jours_repos), cy = jt + jr;
    let F = Dates.addDays(m.debut, -(cy + 30)); if (F < rot.depuis) F = rot.depuis;
    const rep = Simulation.dateReprise(m), fin = Dates.addDays(rep, 2 * cy - 1);
    const n = Simulation.diff(F, fin) + cy + 1;
    const off = Planning.grille(rot, corr, F, n), mod = Simulation.appliquer(off, F, m, rot);
    let du = m.debut;
    if (du > F) { const c = off.charAt(Simulation.diff(F, du) - 1); let i = Simulation.diff(F, du) - 1; while (i > 0 && off.charAt(i - 1) === c) i -= 1; du = Dates.addDays(F, i); }
    const rq = Simulation.reliquatDetail(off, mod, F, m), retour = Simulation.retour(Planning.grille(rot, [], F, n), mod, F, cy);
    return { retour, actuel: simuLignes(Simulation.tableau(off, F, du, Dates.addDays(fin, cy)), fin), modifie: simuLignes(Simulation.tableau(mod, F, du, Dates.addDays(fin, cy)), fin), reprise: rep, reliquat: rq.pic, reliquat_net: rq.net };
  }
  function simuNumero() {
    const an = String(new Date().getFullYear()), pref = 'MOD-' + an + '-'; let max = 0;
    Store.table('Modifications').forEach(r => { const s = String(r.numero); if (s.indexOf(pref) === 0) max = Math.max(max, Number(s.slice(pref.length)) || 0); });
    return pref + ('000' + (max + 1)).slice(-4);
  }
  function simuLigne(numero) {
    const l = Store.table('Modifications');
    for (let i = 0; i < l.length; i += 1) if (String(l[i].numero) === String(numero)) return l[i];
    return null;
  }
  function majModification(numero, champs) {
    const cols = Object.keys(champs);
    const existe = db.prepare('SELECT 1 FROM modifications WHERE numero = ?').get(numero);
    if (existe) db.prepare('UPDATE modifications SET ' + cols.map(c => c + ' = ?').join(', ') + ' WHERE numero = ?').run(...cols.map(c => champs[c]), numero);
    else db.prepare('INSERT INTO modifications (numero, ' + cols.join(', ') + ') VALUES (?, ' + cols.map(() => '?').join(', ') + ')').run(numero, ...cols.map(c => champs[c]));
  }

  function simuValider(req) {
    const u = Auth.userFromToken(req.token);
    if (simuNiveau(u) < 2) throw droits();
    const lot = Array.isArray(req.lot) && req.lot.length ? req.lot : [req];
    if (lot.length > 2) throw erreur('Deux agents au maximum par simulation');
    const motif = String(req.motif || 'Raison de service').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (motif.length < 3) throw erreur('Indiquez le motif de la demande');
    const auj = Dates.today(), vus = {};
    const prets = lot.map(it => {
      const c = simuCible(u, it.uid);
      if (vus[c.uid]) throw erreur('Le même agent ne peut pas être modifié deux fois');
      vus[c.uid] = true;
      const rot = rotationDe(c.email); if (!rot) throw erreur(Annuaire.nomAffichable(c.nom, c.email) + ' n\'a pas encore renseigné sa rotation');
      const m = simuModif(it), err = Simulation.valider(m, rot, auj);
      if (err) throw erreur(Annuaire.nomAffichable(c.nom, c.email) + ' : ' + err);
      return { c, m, t: simuTableaux(rot, correctionsDe(c.email), m) };
    });
    const numeros = [];
    prets.forEach((p, i) => {
      const numero = simuNumero(), autre = prets[1 - i];
      majModification(numero, {
        cree_le: new Date().toISOString(), email: p.c.email, emetteur: u.email, motif, debut: p.m.debut, periodes: JSON.stringify(p.m.periodes), reprise: p.m.reprise,
        partenaire: autre ? String(autre.c.uid) : String(req.partenaire || '').slice(0, 40), actuel: JSON.stringify(p.t.actuel), modifie: JSON.stringify(p.t.modifie), statut: 'en_attente', decide_par: '', decide_le: '', commentaire: '', reliquat: p.t.reliquat, reliquat_net: p.t.reliquat_net
      });
      numeros.push(numero);
    });
    const demandes = [];
    numeros.forEach((numero, i) => { Store.journal('modification_demandee', u.email, numero + ' ' + prets[i].c.email + ' du ' + prets[i].m.debut); demandes.push(simuDemandeDe(simuLigne(numero))); });
    return { numero: numeros[0], numeros, emails: 0, demande: demandes[0], demandes };
  }

  function simuResume(r, u) {
    const cible2 = Store.utilisateur(r.email) || {}, emet = Store.utilisateur(r.emetteur) || {};
    const m = { debut: jour(r.debut), periodes: json(r.periodes, []), reprise: String(r.reprise) };
    return { numero: String(r.numero), cree_le: String(r.cree_le), agent: Annuaire.nomAffichable(cible2.nom, r.email), service: cible2.service || '', debut: m.debut,
             reprise_le: m.periodes.length ? Simulation.dateReprise(m) : '', motif: String(r.motif || ''), statut: String(r.statut), emetteur: Annuaire.nomAffichable(emet.nom, r.emetteur),
             decide_par: r.decide_par ? Annuaire.nomAffichable((Store.utilisateur(r.decide_par) || {}).nom, r.decide_par) : '', decide_le: String(r.decide_le || ''), commentaire: String(r.commentaire || ''),
             peut_decider: simuAttend(r) && simuNiveau(u) >= 2 && simuDansPortee(u, cible2) && String(r.email).toLowerCase() !== String(u.email).toLowerCase(),
             peut_informer: (String(r.statut) === 'approuvee' || String(r.statut) === 'refusee') && simuNiveau(u) >= 2 && simuDansPortee(u, cible2),
             peut_annuler: SIMU_ANNULABLES.indexOf(String(r.statut)) !== -1 && simuNiveau(u) >= 2 && (simuDansPortee(u, cible2) || String(r.emetteur).toLowerCase() === String(u.email).toLowerCase()),
             peut_supprimer: SIMU_SUPPRIMABLES.indexOf(String(r.statut)) !== -1 && simuNiveau(u) >= 2 && (simuDansPortee(u, cible2) || String(r.emetteur).toLowerCase() === String(u.email).toLowerCase()),
             hors_rotation: simuAttend(r) ? simuHorsRotation(r) : false, par_agent: String(r.email).toLowerCase() === String(r.emetteur).toLowerCase() };
  }
  function simuAttend(r) { return String(r.statut) === 'en_attente' || String(r.statut) === 'appliquee'; }
  function simuHorsRotation(r) {
    try {
      const rot = rotationDe(r.email), m = { debut: jour(r.debut), periodes: json(r.periodes, []), reprise: String(r.reprise) };
      if (!rot || !m.periodes.length) return false;
      return !simuTableaux(rot, correctionsValideesDe(r.email), m).retour.ok;
    } catch (e) { return false; }
  }
  function simuListe(req) {
    const u = Auth.userFromToken(req.token), niv = simuNiveau(u), moi = String(u.email).toLowerCase();
    const l = Store.table('Modifications').filter(r => {
      if (String(r.statut) === 'initial') return false;
      const cible2 = Store.utilisateur(r.email) || {};
      return String(r.email).toLowerCase() === moi || (niv >= 2 && (String(r.emetteur).toLowerCase() === moi || simuDansPortee(u, cible2)));
    }).sort((a, b) => (String(a.cree_le) < String(b.cree_le) ? 1 : -1)).slice(0, 200);
    return { demandes: l.map(r => simuResume(r, u)), niveau: niv };
  }
  function simuDemandeDe(r) {
    const c = Store.utilisateur(r.email) || {}, emet = Store.utilisateur(r.emetteur) || {};
    const nom = Annuaire.nomAffichable(c.nom, r.email), p = nom.split(/\s+/);
    return { numero: String(r.numero), ville: VILLE, date: String(r.cree_le).slice(0, 10), statut: String(r.statut),
             agent: { nom: p[0] || '', prenom: p.slice(1).join(' '), matricule: String(c.matricule || '').trim() + (c.sap && String(c.sap).trim() && String(c.sap).trim() !== String(c.matricule || '').trim() ? ' (' + String(c.sap).trim() + ')' : ''), fonction: c.fonction || '', service: c.service || '', division: 'INFRA', dependance: String(c.dependance || '').trim() || 'SONATRACH' },
             motif: String(r.motif || ''), actuel: json(r.actuel, []), modifie: json(r.modifie, []), emetteur: Annuaire.nomAffichable(emet.nom, r.emetteur),
             decide_par: r.decide_par ? Annuaire.nomAffichable((Store.utilisateur(r.decide_par) || {}).nom, r.decide_par) : '', decide_le: String(r.decide_le || ''), commentaire: String(r.commentaire || '') };
  }
  function simuDemande(req) {
    const u = Auth.userFromToken(req.token);
    const r = simuLigne(req.numero); if (!r) throw erreur('Demande introuvable');
    const cible2 = Store.utilisateur(r.email) || {};
    const ok = String(r.email).toLowerCase() === String(u.email).toLowerCase() || String(r.emetteur).toLowerCase() === String(u.email).toLowerCase() || (simuNiveau(u) >= 2 && simuDansPortee(u, cible2));
    if (!ok) throw droits();
    return { demande: simuDemandeDe(r) };
  }
  function simuSupprimer(req) {
    const u = Auth.userFromToken(req.token);
    if (simuNiveau(u) < 2) throw droits();
    const numeros = (Array.isArray(req.numeros) ? req.numeros : [req.numero]).map(String).filter(n => n && n !== 'undefined').slice(0, 200);
    if (!numeros.length) throw erreur('Aucune demande indiquée');
    const faites = [], refusees = [];
    numeros.forEach(numero => {
      const r = simuLigne(numero); if (!r) return;
      const cible2 = Store.utilisateur(r.email) || {};
      if (SIMU_SUPPRIMABLES.indexOf(String(r.statut)) === -1) { refusees.push(numero); return; }
      if (!simuDansPortee(u, cible2) && String(r.emetteur).toLowerCase() !== String(u.email).toLowerCase()) { refusees.push(numero); return; }
      db.prepare('DELETE FROM modifications WHERE numero = ?').run(String(r.numero));
      Store.journal('modification_supprimee', u.email, String(r.numero) + ' ' + r.email + ' (' + r.statut + ')'); faites.push(numero);
    });
    if (!faites.length && refusees.length) throw erreur('Seules les demandes refusées, annulées ou remplacées peuvent être supprimées (' + refusees.join(', ') + ').');
    return { supprimees: faites, ignorees: refusees };
  }
  function simuAnnuler(req) {
    const u = Auth.userFromToken(req.token);
    if (simuNiveau(u) < 2) throw droits();
    const r = simuLigne(req.numero); if (!r) throw erreur('Demande introuvable');
    const cible2 = Store.utilisateur(r.email) || {};
    if (SIMU_ANNULABLES.indexOf(String(r.statut)) === -1) throw erreur('Seules les demandes en attente, appliquées ou approuvées peuvent être annulées.');
    if (!simuDansPortee(u, cible2) && String(r.emetteur).toLowerCase() !== String(u.email).toLowerCase()) throw droits();
    majModification(String(r.numero), { statut: 'annulee', decide_par: u.email, decide_le: new Date().toISOString(), commentaire: 'Annulée par erreur de saisie' });
    Store.journal('modification_annulee_responsable', u.email, String(r.numero) + ' ' + r.email + ' (' + r.statut + ')');
    return { demande: { numero: String(r.numero), statut: 'annulee' } };
  }
  function simuDecider(req) {
    const u = Auth.userFromToken(req.token);
    if (simuNiveau(u) < 2) throw droits();
    const r = simuLigne(req.numero); if (!r) throw erreur('Demande introuvable');
    const cible2 = Store.utilisateur(r.email) || {};
    if (!simuDansPortee(u, cible2)) throw droits();
    if (!simuAttend(r)) throw erreur('Cette demande a déjà été traitée');
    if (String(r.email).toLowerCase() === String(u.email).toLowerCase()) throw erreur('Vous ne pouvez pas décider de votre propre demande');
    const decision = String(req.decision);
    if (decision !== 'approuvee' && decision !== 'refusee') throw erreur('Décision invalide');
    const com = String(req.commentaire || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    const rot = rotationDe(r.email);
    if (decision === 'approuvee' && !rot) throw erreur('L\'agent n\'a plus de rotation renseignée');
    const vals = { statut: decision, decide_par: u.email, decide_le: new Date().toISOString(), commentaire: com };
    if (decision === 'approuvee' && req.modif && Array.isArray(req.modif.periodes) && req.modif.periodes.length) {
      const m = simuModif(req.modif), err = Simulation.valider(m, rot, Dates.today()); if (err) throw erreur(err);
      const t = simuTableaux(rot, correctionsValideesDe(r.email), m);
      vals.debut = m.debut; vals.periodes = JSON.stringify(m.periodes); vals.reprise = m.reprise; vals.actuel = JSON.stringify(t.actuel); vals.modifie = JSON.stringify(t.modifie); vals.reliquat = t.reliquat; vals.reliquat_net = t.reliquat_net;
      vals.commentaire = (com ? com + ' — ' : '') + 'Modifiée par ' + Annuaire.nomAffichable(u.nom, u.email);
    }
    majModification(String(r.numero), vals);
    Store.journal(decision === 'approuvee' ? 'modification_approuvee' : 'modification_refusee', u.email, String(r.numero) + ' ' + r.email);
    const row = simuLigne(r.numero);
    return { demande: simuResume(row, u), emails: 0 };
  }

  function modifEnCours(email) {
    const l = Store.table('Modifications').filter(r => String(r.email).toLowerCase() === String(email).toLowerCase() && String(r.statut) === 'appliquee');
    l.sort((a, b) => (String(a.cree_le) < String(b.cree_le) ? 1 : -1));
    return l[0] || null;
  }
  function modifDonnees(email, u) {
    const rot = rotationDe(email); if (!rot) throw erreur('Renseignez d\'abord votre rotation');
    const auj = Dates.today(); let F = Dates.addDays(auj, -60); if (F < rot.depuis) F = rot.depuis;
    const n = 420, en = modifEnCours(email);
    const der = Store.table('Modifications').filter(r => String(r.email).toLowerCase() === String(email).toLowerCase()).sort((a, b) => (String(a.cree_le) < String(b.cree_le) ? 1 : -1))[0] || null;
    return { rotation: rot, aujourdhui: auj, debut: F, jours: n,
             grille_actuelle: Planning.grille(rot, correctionsValideesDe(email), F, n), grille_demande: Planning.grille(rot, correctionsDe(email), F, n), grille_normale: Planning.grille(rot, [], F, n),
             solde: soldeDe(email).solde, en_cours: en ? simuResume(en, u) : null, en_cours_modif: en ? { debut: jour(en.debut), periodes: json(en.periodes, []), reprise: String(en.reprise) } : null,
             derniere: der ? simuResume(der, u) : null };
  }
  function modifMoiDonnees(req) {
    const u = Auth.userFromToken(req.token);
    if ((acces(u).planning || 0) < 1) throw droits();
    return modifDonnees(u.email, u);
  }
  function modifAgentDonnees(req) {
    const u = Auth.userFromToken(req.token);
    if (simuNiveau(u) < 2) throw droits();
    let r = null, email = String(req.email || '').toLowerCase();
    if (req.numero) {
      r = simuLigne(req.numero); if (!r) throw erreur('Demande introuvable');
      if (!simuAttend(r)) throw erreur('Cette demande a déjà été traitée');
      email = String(r.email).toLowerCase();
    }
    const c = Store.utilisateur(email); if (!c) throw erreur('Agent inconnu');
    if (!simuDansPortee(u, c)) throw droits();
    const d = modifDonnees(email, u);
    d.agent = Annuaire.nomAffichable(c.nom, email); d.uid = String(c.uid || ''); d.email = email;
    if (r) { d.numero = String(r.numero); d.en_cours_modif = { debut: jour(r.debut), periodes: json(r.periodes, []), reprise: String(r.reprise) }; }
    return d;
  }
  function modifMoi(req) {
    const u = Auth.userFromToken(req.token);
    if ((acces(u).planning || 0) < 1) throw droits();
    const rot = rotationDe(u.email); if (!rot) throw erreur('Renseignez d\'abord votre rotation');
    const auj = Dates.today(), m = simuModif(req); let err = Simulation.valider(m, rot, auj); if (err) throw erreur(err);
    const motif = String(req.motif || 'Demande de l\'agent').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (motif.length < 3) throw erreur('Indiquez le motif de la demande');
    const cy = Number(rot.jours_travail) + Number(rot.jours_repos);
    let F = Dates.addDays(m.debut, -(cy + 30)); if (F < rot.depuis) F = rot.depuis;
    const n = Simulation.diff(F, Dates.addDays(Simulation.dateReprise(m), 2 * cy)) + 1;
    const off = Planning.grille(rot, correctionsValideesDe(u.email), F, n), mod = Simulation.appliquer(off, F, m, rot), vigueur = Planning.grille(rot, correctionsDe(u.email), F, n);
    for (let i = 0; i < n; i += 1) { if (Dates.addDays(F, i) <= auj && mod.charAt(i) !== vigueur.charAt(i)) throw erreur('Les jours déjà passés ne peuvent pas être modifiés : commencez à la prochaine rotation'); }
    if (mod === off) throw erreur('Aucune modification par rapport à votre planning');
    const t = simuTableaux(rot, correctionsValideesDe(u.email), m);
    const numero = simuNumero();
    const en = modifEnCours(u.email);
    if (en) majModification(String(en.numero), { statut: 'remplacee', decide_le: new Date().toISOString(), commentaire: 'Remplacée par ' + numero });
    majModification(numero, {
      cree_le: new Date().toISOString(), email: u.email, emetteur: u.email, motif, debut: m.debut, periodes: JSON.stringify(m.periodes), reprise: m.reprise, partenaire: '',
      actuel: JSON.stringify(t.actuel), modifie: JSON.stringify(t.modifie), statut: 'appliquee', decide_par: '', decide_le: '', commentaire: '', reliquat: t.reliquat, reliquat_net: t.reliquat_net
    });
    Store.journal('modification_appliquee', u.email, numero + ' du ' + m.debut + (t.retour.ok ? '' : ' (hors rotation)'));
    const row = simuLigne(numero);
    return { numero, statut: 'appliquee', demande: simuDemandeDe(row), retour: t.retour, hors_rotation: !t.retour.ok, reliquat: t.reliquat, reliquat_net: t.reliquat_net };
  }
  function planningInitial(req) {
    const u = Auth.userFromToken(req.token), niv = acces(u).planning || 0;
    const email = String(req.email || u.email).toLowerCase(), soi = email === String(u.email).toLowerCase();
    if (!soi) { if (niv < 3) throw droits(); cible(email); } else if (niv < 1) throw droits();
    const auj = Dates.today();
    const rot = { statut: String(req.statut), depuis: String(req.depuis), jours_travail: Number(req.jours_travail), jours_repos: Number(req.jours_repos) };
    let err = Planning.valider(rot, auj); if (err) throw erreur(err);
    const ps = (Array.isArray(req.periodes) ? req.periodes : []).map(p => ({ type: String(p && p.type), jours: Number(p && p.jours) }));
    const longueur1 = ps.length ? ps[0].jours : (rot.statut === 'T' ? rot.jours_travail : rot.jours_repos);
    if (ps.length) {
      if (ps[0].type !== rot.statut) throw erreur('La première période doit être celle de la rotation en cours');
      const m = { debut: rot.depuis, periodes: ps, reprise: Simulation.autre(ps[ps.length - 1].type) };
      err = Simulation.valider(m, rot, null); if (err) throw erreur(err);
    }
    const longueur2 = ps.length > 1 ? ps[1].jours : (rot.statut === 'T' ? rot.jours_repos : rot.jours_travail);
    if (Dates.addDays(rot.depuis, longueur1 + longueur2 - 1) < auj) throw erreur('Date de début trop ancienne : indiquez le début de la rotation en cours (ou de la précédente)');
    const rel = reliquatValide(req.reliquat === undefined || req.reliquat === null || req.reliquat === '' ? 0 : req.reliquat);
    const now = new Date().toISOString();
    Store.table('Modifications').forEach(r => {
      if (String(r.email).toLowerCase() !== email) return;
      if (String(r.statut) === 'initial') majModification(String(r.numero), { statut: 'remplacee', decide_le: now, commentaire: 'Remplacé par un nouveau planning de départ' });
      else if (String(r.statut) === 'appliquee') majModification(String(r.numero), { statut: 'annulee', decide_le: now, commentaire: 'Annulée : planning de départ corrigé' });
    });
    db.prepare(`INSERT INTO rotations (email, statut, depuis, jours_travail, jours_repos, reliquat, maj_par, maj_le) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(email) DO UPDATE SET statut = excluded.statut, depuis = excluded.depuis, jours_travail = excluded.jours_travail, jours_repos = excluded.jours_repos, reliquat = excluded.reliquat, maj_par = excluded.maj_par, maj_le = excluded.maj_le`)
      .run(email, rot.statut, rot.depuis, rot.jours_travail, rot.jours_repos, rel, u.email, now);
    if (ps.length) {
      const numero = simuNumero();
      majModification(numero, { cree_le: now, email, emetteur: u.email, motif: 'Planning de départ', debut: rot.depuis, periodes: JSON.stringify(ps), reprise: Simulation.autre(ps[ps.length - 1].type),
        partenaire: '', actuel: '[]', modifie: '[]', statut: 'initial', decide_par: u.email, decide_le: now, commentaire: '', reliquat: 0, reliquat_net: 0 });
    }
    Store.journal('planning_initial', u.email, email + ' ' + rot.statut + ' depuis ' + rot.depuis + ' (' + rot.jours_travail + '/' + rot.jours_repos + ')' + (ps.length ? ' + ' + ps.length + ' période(s) ajustée(s)' : '') + ', reliquat ' + rel);
    return soi ? situation(req) : { ok: true };
  }
  function planningEffacer(req) {
    const u = Auth.userFromToken(req.token), niv = acces(u).planning || 0;
    const email = String(req.email || u.email).toLowerCase(), soi = email === String(u.email).toLowerCase();
    if (!soi) { if (niv < 3) throw droits(); cible(email); } else if (niv < 1) throw droits();
    if (!rotationDe(email)) throw erreur('Aucun planning à effacer');
    const now = new Date().toISOString();
    Store.table('Modifications').forEach(r => {
      if (String(r.email).toLowerCase() === email && ['initial', 'appliquee', 'en_attente', 'approuvee'].indexOf(String(r.statut)) >= 0)
        majModification(String(r.numero), { statut: 'annulee', decide_le: now, commentaire: 'Annulée : planning effacé par ' + u.email });
    });
    db.prepare('DELETE FROM rotations WHERE lower(email) = ?').run(email);
    Store.journal('planning_efface', u.email, email);
    return { ok: true };
  }
  function modifMoiAnnuler(req) {
    const u = Auth.userFromToken(req.token);
    const en = modifEnCours(u.email); if (!en) throw erreur('Aucune demande en cours');
    majModification(String(en.numero), { statut: 'annulee', decide_le: new Date().toISOString(), commentaire: 'Annulée par l\'agent' });
    Store.journal('modification_annulee', u.email, String(en.numero));
    return { numero: String(en.numero) };
  }
  function modifAlertes(req) {
    const u = Auth.userFromToken(req.token), niv = simuNiveau(u), moi = String(u.email).toLowerCase();
    let l = []; try { l = Store.table('Modifications'); } catch (e) { l = []; }
    const mes = l.filter(r => simuAttend(r) && String(r.email).toLowerCase() === moi).sort((a, b) => (String(a.cree_le) < String(b.cree_le) ? 1 : -1)).slice(0, 10).map(r => simuResume(r, u));
    if (niv < 2) return { niveau: niv, alertes: [], mes };
    const alertes = l.filter(r => simuAttend(r) && String(r.email).toLowerCase() !== String(u.email).toLowerCase() && simuDansPortee(u, Store.utilisateur(r.email) || {}))
      .sort((a, b) => (String(a.cree_le) < String(b.cree_le) ? 1 : -1)).slice(0, 50).map(r => simuResume(r, u));
    alertes.sort((a, b) => (b.hors_rotation ? 1 : 0) - (a.hors_rotation ? 1 : 0));
    return { niveau: niv, alertes, mes };
  }
  function simuEnvoyer(req) {
    const u = Auth.userFromToken(req.token);
    const r = simuLigne(req.numero); if (!r) throw erreur('Demande introuvable');
    const cible2 = Store.utilisateur(r.email) || {}, moi = String(u.email).toLowerCase();
    const ok = String(r.email).toLowerCase() === moi || String(r.emetteur).toLowerCase() === moi || (simuNiveau(u) >= 2 && simuDansPortee(u, cible2));
    if (!ok) throw droits();
    let cases = req.destinataires || {}; const publics = { agent: {}, secretariat: {}, chef_service: {}, chef_division: {} };
    if (simuNiveau(u) < 2) {
      if (cases.chef_division) throw erreur('Un agent ne peut pas envoyer directement au chef de division : écrivez à votre chef de service et/ou au secrétariat.');
      cases = { chef_service: cases.chef_service, secretariat: cases.secretariat };
    }
    Store.table('Utilisateurs').forEach(x => {
      if (String(x.actif) === '0' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(x.email || ''))) return;
      const role = Droits.roleCanon(x.role), mail = String(x.email).toLowerCase();
      if (cases.secretariat && role === 'secretariat') publics.secretariat[mail] = true;
      if (cases.chef_division && role === 'chef_division') publics.chef_division[mail] = true;
      if (cases.chef_service && role === 'chef_service' && !!simuNorm(x.service) && simuNorm(x.service) === simuNorm(cible2.service)) publics.chef_service[mail] = true;
    });
    if (cases.agent) {
      const ac = Annuaire.analyserEmail(cible2.email_contact), ad = Annuaire.analyserEmail(cible2.email);
      const adr = ac.valide ? ac.propre : ad.valide ? ad.propre : ''; if (adr) publics.agent[adr.toLowerCase()] = true;
    }
    const d = simuDemandeDe(r), site = Parametres.parametre('portail.site_url'), lien = site + 'demande.html?n=' + encodeURIComponent(d.numero), par = Annuaire.nomAffichable(u.nom, u.email);
    let total = 0; const objets = SIMU_OBJETS[String(req.evenement)];
    function envoyerLocal(destinataires, sujet) { console.log('[passerelle locale] Demande de modification non envoyée par e-mail (pas de SMTP local) : ' + sujet + ' -> ' + destinataires.join(', ') + ' (' + lien + ', par ' + par + ')'); }
    if (objets) {
      const vus = {};
      ['agent', 'secretariat', 'chef_service', 'chef_division'].forEach(pub => {
        const l = Object.keys(publics[pub]).filter(m => !vus[m]); if (!l.length) return;
        l.forEach(m => { vus[m] = true; }); envoyerLocal(l, objets[pub]); total += l.length;
      });
    } else {
      const dest = {}; ['agent', 'secretariat', 'chef_service', 'chef_division'].forEach(pub => { Object.keys(publics[pub]).forEach(m => { dest[m] = true; }); });
      const liste = Object.keys(dest);
      if (liste.length) { envoyerLocal(liste, cases.agent && !cases.secretariat && !cases.chef_division && !cases.chef_service ? 'Votre demande de modification de planning' : req.pour_information ? 'Demande de modification de planning (pour information)' : 'Demande de modification de planning (pour décision)'); total = liste.length; }
    }
    if (!total) throw erreur('Cochez au moins un destinataire (ou aucune adresse trouvée)');
    Store.journal('modification_envoyee', u.email, String(r.numero) + ' → ' + total + ' destinataire(s)' + (req.evenement ? ' (' + req.evenement + ')' : ''));
    return { emails: total };
  }

  return {
    situation, rotationEnregistrer, reliquatEnregistrer, planning, planningInitial, planningEffacer,
    simuAgents, simuDonnees, simuValider, simuListe, simuDemande, simuSupprimer, simuAnnuler, simuDecider,
    modifMoiDonnees, modifMoi, modifAgentDonnees, modifMoiAnnuler, modifAlertes, simuEnvoyer
  };
}

module.exports = { creerPlanning };
