// Passerelle locale du portail Infra RNS (réseau LAN, aucun service Google) : même contrat que la vraie passerelle
// (apps-script/gateway/Main.gs) : POST /api/gw avec { action, token?, ...params } -> { ok: true, ... } ou
// { ok: false, erreur, code }. Les ~60 pages .html du portail (copiées telles quelles dans public/, seul
// js/config.js est local — js/api.js et js/garde.js sont les VRAIS fichiers, inchangés) les appellent sans le
// savoir : elles parlent à /api/gw exactement comme elles parleraient à la vraie passerelle Apps Script.
// Démarrage : node server.js (port 3900 par défaut, ou PORT=xxxx node server.js).
'use strict';
const express = require('express');
const path = require('path');
const { ouvrir } = require('./db/init.js');
const { creerStore } = require('./lib/store.js');
const { creerAuth } = require('./lib/auth.js');
const { creerTitresConge } = require('./lib/titres-conge.js');
const { creerSortie } = require('./lib/sortie.js');
const { creerParametres } = require('./lib/parametres.js');
const { creerSignalements } = require('./lib/signalements.js');
const { creerEpi } = require('./lib/epi.js');
const { creerVivier } = require('./lib/vivier.js');
const { creerReservation } = require('./lib/reservation.js');
const { creerReservationBus } = require('./lib/reservation-bus.js');
const { creerPause } = require('./lib/pause.js');
const { creerCourriel } = require('./lib/courriel.js');
const { creerUsageApps } = require('./lib/usage-apps.js');
const { creerConnexions } = require('./lib/connexions.js');
const { creerProfil } = require('./lib/profil.js');
const { creerPlanning } = require('./lib/planning.js');
const { creerBenchmark } = require('./lib/benchmark.js');
const { creerTransport } = require('./lib/transport.js');
const { creerOrganigramme } = require('./lib/organigramme.js');
const { creerInventaire } = require('./lib/inventaire.js');
const { creerBadges } = require('./lib/badges.js');
const Droits = require(path.join(__dirname, '..', '..', 'apps-script', 'gateway', 'Droits.gs'));
const Annuaire = require(path.join(__dirname, '..', '..', 'apps-script', 'gateway', 'Annuaire.gs'));
const ProfilPur = require(path.join(__dirname, '..', '..', 'apps-script', 'gateway', 'Profil.gs'));

const db = ouvrir();
const Store = creerStore(db);
const Auth = creerAuth(db, Store);
const TitresConge = creerTitresConge(db, Store, Auth);
const Sortie = creerSortie(db, Store, Auth, path.join(__dirname, 'data', 'sortie'));
const Parametres = creerParametres(db);
const Signalements = creerSignalements(db, Store, Auth, Droits, Parametres);
const Epi = creerEpi(db, Store, Auth, Droits, Annuaire);
const Vivier = creerVivier(db, Store, Auth, Droits);
const Reservation = creerReservation(db, Store, Auth, Droits, Annuaire, Parametres);
const ReservationBus = creerReservationBus(db, Store, Auth, Droits, Annuaire, Parametres, Reservation);
const Pause = creerPause(db, Store, Auth, Droits, Parametres);
const Courriel = creerCourriel(db, Store, Auth, Droits);
const UsageApps = creerUsageApps(db, Store, Auth, Droits);
const Connexions = creerConnexions(db, Store, Auth, Droits, Annuaire);
const Profil = creerProfil(db, Store, Auth, Droits, Annuaire, pubUser);
const Planning = creerPlanning(db, Store, Auth, Droits, Annuaire, Parametres, TitresConge);
const Benchmark = creerBenchmark(db, Store, Auth, Droits, Annuaire, Parametres);
const Transport = creerTransport(db, Store, Auth, Annuaire);
const Organigramme = creerOrganigramme(db, Store, Auth, Droits, Annuaire);
const Inventaire = creerInventaire(db, Store, Auth, Droits, Annuaire, Parametres);
const Badges = creerBadges(db, Store, Auth, Droits, Annuaire);

const app = express();
app.use(express.text({ type: '*/*', limit: '2mb' }));   // le vrai client (js/api.js) envoie du text/plain (pour éviter la pré-requête CORS)
app.get('/', (req, res) => res.redirect('/portail.html'));
// public/ ne contient QUE les quelques fichiers locaux (pour l'instant : js/config.js) ; les vrais dossiers
// d'actifs (css/, js/, img/) et les vraies pages .html sont servis directement depuis la racine du dépôt, SANS
// COPIE — un seul exemplaire des vrais fichiers, jamais deux versions à tenir à jour. On ne sert QUE ces
// dossiers précis (jamais toute la racine : pas question d'exposer .git, apps-script/, portail-php/, les bases
// SQLite locales... sur le réseau, même local).
const RACINE = path.join(__dirname, '..', '..');
app.use(express.static(path.join(__dirname, 'public')));
['css', 'js', 'img'].forEach(d => app.use('/' + d, express.static(path.join(RACINE, d))));
['manifest.json', 'icon-192.png', 'icon-512.png', 'connexion.html', 'portail.html'].forEach(f => {
  app.get('/' + f, (req, res) => res.sendFile(path.join(RACINE, f)));
});

function acces(u) { return Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')); }
function pubUser(u) {
  const p = Auth.publique(u);
  p.uid = String(u.uid || '');
  p.role_libelle = (Droits.LIBELLES_RANGS && Droits.LIBELLES_RANGS[Droits.roleCanon(u.role)]) || u.role;
  try {
    const o = db.prepare('SELECT * FROM profils WHERE lower(email) = ?').get(String(u.email || '').toLowerCase());
    if (o) return ProfilPur.profilFusion_(p, o);
  } catch (e) { /* pas de corrections de profil */ }
  return p;
}

const ACTIONS_SANS_TOKEN = new Set(['liste', 'demanderCode', 'login', 'activer', 'reprendre', 'logout', 'pause_etat']);

// ================== route_() : même découpage que Main.gs (switch par action), étendu module par module ==================
function route(req) {
  Pause.controler(req);   // portail en pause : refus (code PAUSE) sauf pour les administrateurs
  switch (req.action) {
    case 'liste': return Auth.liste(req.q);
    case 'demanderCode': return Auth.demanderCode(req.ident);
    case 'login': return Pause.apresConnexion(Auth.login(req.ident, req.mdp, req.remember));
    case 'activer': return Pause.apresConnexion(Auth.activer(req.ident, req.code, req.mdp, req.remember));
    case 'reprendre': return Pause.apresConnexion(Auth.reprendre(req.rt));
    case 'pause_etat': return Pause.etatPublic();
    case 'pause_changer': return Pause.changer(req);
    case 'pause_details': return Pause.details(req);
    case 'admin_email_changer': return Courriel.changer(req);
    // ----- Journal de connexion et aide au dépannage (apps-script/gateway/Connexions.gs) -----
    case 'admin_connexions': return Connexions.listeConnexions(req);
    case 'admin_diagnostic': return Connexions.diagnostic(req);
    case 'admin_mdp': return Connexions.definirMdp(req);
    case 'admin_test_mail': return Connexions.testMail(req);
    case 'admin_emails': return Connexions.emailsControle(req);
    case 'admin_email_contact': return Connexions.emailContact(req);
    // ----- Profil personnel (apps-script/gateway/Profil.gs) -----
    case 'profil_enregistrer': return Profil.enregistrer(req);
    case 'profil_moi': return Profil.moi(req);
    case 'profil_maj': return Profil.maj(req);
    case 'profil_photo': return Profil.photo(req);
    case 'photos_mini': return Profil.photosMini(req);
    case 'acces_demander': return Profil.demander(req);
    case 'profil_correction': return Profil.correction(req);
    case 'acces_demandes': return Profil.demandes(req);
    case 'acces_traiter': return Profil.traiter(req);
    // ----- Planning (Main.gs) et simulation / demandes de modification (apps-script/gateway/Modifications.gs) -----
    case 'situation': return Planning.situation(req);
    case 'rotation_enregistrer': return Planning.rotationEnregistrer(req);
    case 'reliquat_enregistrer': return Planning.reliquatEnregistrer(req);
    case 'planning': return Planning.planning(req);
    case 'planning_initial': return Planning.planningInitial(req);
    case 'planning_effacer': return Planning.planningEffacer(req);
    case 'simu_agents': return Planning.simuAgents(req);
    case 'simu_donnees': return Planning.simuDonnees(req);
    case 'simu_valider': return Planning.simuValider(req);
    case 'simu_liste': return Planning.simuListe(req);
    case 'simu_demande': return Planning.simuDemande(req);
    case 'simu_decider': return Planning.simuDecider(req);
    case 'simu_annuler': return Planning.simuAnnuler(req);
    case 'simu_supprimer': return Planning.simuSupprimer(req);
    case 'simu_envoyer': return Planning.simuEnvoyer(req);
    case 'modif_moi_donnees': return Planning.modifMoiDonnees(req);
    case 'modif_moi': return Planning.modifMoi(req);
    case 'modif_agent_donnees': return Planning.modifAgentDonnees(req);
    case 'modif_moi_annuler': return Planning.modifMoiAnnuler(req);
    case 'modif_alertes': return Planning.modifAlertes(req);
    // ----- Benchmark des prix (apps-script/gateway/Benchmark.gs) -----
    case 'benchmark_liste': return Benchmark.liste(req);
    case 'benchmark_lire': return Benchmark.lire(req);
    case 'benchmark_enregistrer': return Benchmark.enregistrer(req);
    case 'benchmark_supprimer': return Benchmark.supprimer(req);
    // ----- Requête de transport de personnel (apps-script/gateway/Transport.gs) -----
    case 'transport_telephone': return Transport.telephone(req);
    // ----- Organigramme dynamique (apps-script/gateway/Organigramme.gs) -----
    case 'organigramme': return Organigramme.organigramme(req);
    // ----- Inventaire par exercice (apps-script/gateway/Inventaire.gs) -----
    case 'inv_exercices': return Inventaire.exercicesLire(req);
    case 'inv_lire': return Inventaire.lire(req);
    case 'inv_creer': return Inventaire.creer(req);
    case 'inv_photo': return Inventaire.photoEnvoyer(req);
    case 'inv_photo_lire': return Inventaire.photoLire(req);
    case 'inv_photo_suppr': return Inventaire.photoSuppr(req);
    case 'inv_ecrire': return Inventaire.ecrire(req);
    case 'inv_supprimer': return Inventaire.supprimer(req);
    case 'inv_cloturer': return Inventaire.cloturer(req);
    // ----- Badges prestataires (apps-script/gateway/Badges.gs) -----
    case 'badges_donnees': return Badges.donnees(req);
    case 'badges_personnes_sauver': return Badges.personnesSauver(req);
    case 'badges_entreprises_sauver': return Badges.entreprisesSauver(req);
    case 'badges_numeroter': return Badges.numeroter(req);
    case 'logout': Auth.logout(req.token, req.rt); return {};
    case 'changer_mdp': return Auth.changerMdp(req.token, req.ancien, req.nouveau);
    case 'me': { const u = Auth.userFromToken(req.token); return { user: pubUser(u), acces: acces(u) }; }
    case 'menu': {
      const u = Auth.userFromToken(req.token), usage = UsageApps.pourMenu(u);
      return { user: pubUser(u), mdp_par_defaut: Auth.estParDefaut(u.email), epi_manquants: [], accueil_message: '',
               tc_attente: 0, inventaire: null, vis_propositions: 0,
               menu: Droits.menu(acces(u), Store.table('Modules'), Store.table('Applications'), u.role),
               rubriques: [], organiser: false, usages: usage.usages, populaires: usage.populaires };
    }
    case 'usage_app': return UsageApps.enregistrer(req);
    // ----- Titre de congé (apps-script/gateway/TitresConge.gs) -----
    case 'tc_liste': return TitresConge.liste(req);
    case 'tc_enregistrer': return TitresConge.enregistrer(req);
    case 'tc_demander': return TitresConge.demander(req);
    case 'tc_decider': return TitresConge.decider(req);
    case 'tc_supprimer': return TitresConge.supprimer(req);
    // ----- Dossier de sortie commun (apps-script/gateway/Sortie.gs) -----
    case 'sortie_liste': return Sortie.liste(req);
    case 'sortie_imprimer': return Sortie.imprimer(req);
    case 'sortie_envoyer': return Sortie.envoyer(req);
    case 'sortie_supprimer': return Sortie.supprimer(req);
    case 'sortie_tout_supprimer': return Sortie.toutSupprimer(req);
    // ----- Signalements terrain (apps-script/gateway/Signalements.gs) -----
    case 'signal_creer': return Signalements.creer(req);
    case 'signal_liste': return Signalements.liste(req);
    case 'signal_statut': return Signalements.statut(req);
    case 'signal_prestataire': return Signalements.prestataire(req);
    // ----- Dotation EPI (apps-script/gateway/Epi.gs) -----
    case 'epi_moi': return Epi.moi(req);
    case 'epi_enregistrer': return Epi.enregistrer(req);
    case 'epi_liste': return Epi.liste(req);
    case 'epi_envoyer_lien': return Epi.envoyerLien(req);
    // ----- Vivier des entreprises (apps-script/gateway/Vivier.gs) -----
    case 'vivier_liste': return Vivier.liste(req);
    case 'vivier_enregistrer': return Vivier.enregistrer(req);
    case 'vivier_supprimer': return Vivier.supprimer(req);
    // ----- Réservation de vol et de bus (apps-script/gateway/Reservation.gs, ReservationBus.gs) -----
    case 'reservation_orga': return Reservation.orga(req);
    case 'reservation_envoyer': return Reservation.envoyer(req);
    case 'reservation_trajet_supprimer': return Reservation.trajetSupprimer(req);
    case 'reservation_bus_orga': return ReservationBus.orga(req);
    case 'reservation_bus_envoyer': return ReservationBus.envoyer(req);
    case 'reservation_bus_trajet_supprimer': return ReservationBus.trajetSupprimer(req);
    default: {
      const e = new Error("Fonction non disponible dans la passerelle locale pour l'instant : « " + req.action + " ».");
      e.code = 'ACTION_INCONNUE'; throw e;
    }
  }
}

app.post('/api/gw', (req, res) => {
  let out;
  try {
    const corps = JSON.parse(req.body || '{}');
    if (corps.token === undefined) corps.token = '';
    if (!ACTIONS_SANS_TOKEN.has(String(corps.action)) && !corps.token) { out = { ok: false, erreur: 'Session expirée', code: 'SESSION' }; }
    else { const r = route(corps); out = Object.assign({ ok: true }, r); }
  } catch (err) {
    out = { ok: false, erreur: err.message, code: err.code || 'ERR' };
  }
  res.json(out);
});

const PORT = process.env.PORT || 3900;
app.listen(PORT, () => console.log('Passerelle locale Infra RNS : http://localhost:' + PORT + '  (et http://<ip-du-poste>:' + PORT + ' depuis le réseau local)'));

module.exports = { db, Store, Auth, acces, pubUser };
