// node --test apps-script/gateway/test/rapports.test.js
const test = require('node:test');
const assert = require('node:assert');
global.Dates = require('../Dates.gs');
global.Arrets = require('../ArretsCpm.gs');
const Rapports = require('../Rapports.gs');

const AUJ = '2026-10-13', IDS = ['forage_rns', 'terrassement_rns'];
const ok = { date: '2026-10-13', chantier: 'Forage_RNS', effectif: '12', travaux: 'Forage du puits P2 jusqu\'à 85 m', avancement: '42.34' };

test('rapport valide : champs nettoyés, avancement arrondi, chantier normalisé', () => {
  const r = Rapports.valider(ok, AUJ, 2, IDS);
  assert.strictEqual(r.erreur, undefined);
  assert.deepStrictEqual(r.rapport, { date: AUJ, chantier: 'forage_rns', effectif: 12, travaux: ok.travaux, lignes: [], difficultes: '', commentaire: '', avancement: 42.3 });
});

test('refus : date future, trop ancienne, chantier inconnu, effectif, travaux, avancement', () => {
  const err = (patch, niv = 2) => Rapports.valider({ ...ok, ...patch }, AUJ, niv, IDS).erreur;
  assert.match(err({ date: '2026-10-14' }), /futur/);
  assert.match(err({ date: '2026-10-12' }), /jour même/);        // la veille : refusé
  assert.match(err({ date: '2026-10-05' }, 3), /jour même/);     // même pour le niveau 3
  assert.match(err({ date: '2026-02-30' }), /Date invalide/);
  assert.match(err({ chantier: 'xxx' }), /Chantier inconnu/);
  assert.match(err({ effectif: '' }), /Effectif/); assert.match(err({ effectif: '-1' }), /Effectif/); assert.match(err({ effectif: '2.5' }), /Effectif/);
  assert.match(err({ travaux: ' a ' }), /travaux réalisés/);
  assert.match(err({ avancement: '101' }), /entre 0 et 100/);
  assert.strictEqual(err({ avancement: '' }), undefined);
});

test('texte : caractères de contrôle retirés, longueur bornée', () => {
  const r = Rapports.valider({ ...ok, travaux: 'ok\u0000\u0007 suite', commentaire: 'x'.repeat(5000) }, AUJ, 2, IDS).rapport;
  assert.strictEqual(r.travaux, 'ok suite'); assert.strictEqual(r.commentaire.length, 1000);
});

const L = [
  { id: 'a', date: '2026-10-13', chantier: 'forage_rns', auteur_email: 'c1@x.dz', service: 'Travaux Entretien', effectif: 10, avancement: 40 },
  { id: 'b', date: '2026-10-13', chantier: 'forage_rns', auteur_email: 'c2@x.dz', service: 'Travaux Entretien', effectif: 5, avancement: 45 },
  { id: 'c', date: '2026-10-12', chantier: 'terrassement_rns', auteur_email: 'c3@x.dz', service: 'Électromécanique', effectif: 8, avancement: '' },
];
const c1 = { email: 'C1@x.dz', service: 'Travaux Entretien' };

test('portée : niveau 1 = les siens ; niveau 2 = son service ; niveau 3 = tout', () => {
  assert.deepStrictEqual(Rapports.filtrer(L, c1, 1).map(r => r.id), ['a']);
  assert.deepStrictEqual(Rapports.filtrer(L, c1, 2).map(r => r.id), ['a', 'b']);
  assert.deepStrictEqual(Rapports.filtrer(L, c1, 3).map(r => r.id), ['a', 'b', 'c']);
  assert.deepStrictEqual(Rapports.filtrer(L, { email: 'z@x.dz', service: '' }, 2).map(r => r.id), []); // sans service : pas de fuite
});

test('filtres : période, chantier, auteur', () => {
  assert.deepStrictEqual(Rapports.filtrer(L, c1, 3, { du: '2026-10-13' }).map(r => r.id), ['a', 'b']);
  assert.deepStrictEqual(Rapports.filtrer(L, c1, 3, { chantier: 'Terrassement_RNS' }).map(r => r.id), ['c']);
  assert.deepStrictEqual(Rapports.filtrer(L, c1, 3, { auteur: 'C2@x.dz' }).map(r => r.id), ['b']);
});

test('visa : jamais sur son propre rapport, niveau 2 limité au service', () => {
  assert.strictEqual(Rapports.peutViser(c1, 2, L[0]), false);
  assert.strictEqual(Rapports.peutViser(c1, 2, L[1]), true);
  assert.strictEqual(Rapports.peutViser(c1, 2, L[2]), false);
  assert.strictEqual(Rapports.peutViser(c1, 3, L[2]), true);
  assert.strictEqual(Rapports.peutViser(c1, 1, L[1]), false);
});

test('synthèse du jour : rapports par chantier, effectif cumulé, manquants', () => {
  const ch = [{ id: 'forage_rns', nom: 'Forage', actif: 1 }, { id: 'terrassement_rns', nom: 'Terrassement', actif: 1 }, { id: 'ancien', nom: 'Ancien', actif: 0 }];
  const s = Rapports.synthese(ch, L, '2026-10-13');
  assert.strictEqual(s.chantiers.length, 2);
  assert.strictEqual(s.chantiers[0].effectif, 15); assert.strictEqual(s.chantiers[0].avancement, 45);
  assert.strictEqual(s.chantiers[1].rapports.length, 0); assert.strictEqual(s.manquants, 1);
});

test('clé d\'unicité : date | chantier | auteur', () => {
  assert.strictEqual(Rapports.cle('2026-10-13', 'Forage_RNS', 'C1@X.dz'), '2026-10-13|forage_rns|c1@x.dz');
});

test('rapport en lignes : zone, texte, avancement ; le texte et l\'avancement global se déduisent des lignes', () => {
  const lignes = [{ zone: 'Base de vie (BVC)', texte: 'Finitions', avancement: '99' }, { zone: 'Région', texte: 'Peinture', avancement: '96.46' }, { zone: '', texte: '', avancement: '' }];
  const r = Rapports.valider({ date: AUJ, chantier: 'forage_rns', effectif: '5', lignes }, AUJ, 2, IDS);
  assert.strictEqual(r.erreur, undefined);
  assert.deepStrictEqual(r.rapport.lignes, [{ zone: 'Base de vie (BVC)', texte: 'Finitions', avancement: 99 }, { zone: 'Région', texte: 'Peinture', avancement: 96.5 }]);
  assert.strictEqual(r.rapport.avancement, 97.8);   // moyenne des ouvrages (99 et 96,5) quand rien n'est saisi
  assert.strictEqual(Rapports.valider({ date: AUJ, chantier: 'forage_rns', effectif: '5', avancement: '60', lignes }, AUJ, 2, IDS).rapport.avancement, 60);   // la valeur saisie l'emporte
  assert.strictEqual(r.rapport.travaux, '• Base de vie (BVC) : Finitions — 99 %\n• Région : Peinture — 96.5 %');
  assert.match(Rapports.valider({ date: AUJ, chantier: 'forage_rns', effectif: '5', lignes: [{ texte: 'ok ok', avancement: '150' }] }, AUJ, 2, IDS).erreur, /entre 0 et 100/);
  assert.match(Rapports.valider({ date: AUJ, chantier: 'forage_rns', effectif: '5', lignes: [{ zone: 'x', texte: '', avancement: '' }] }, AUJ, 2, IDS).erreur, /travaux/);
});

test('services : « Service Construction (Génie Civil) » = « Construction » ; les chantiers sans service restent visibles', () => {
  assert.ok(Rapports.servicePareil('Service Construction (Génie Civil)', 'Construction'));
  assert.ok(Rapports.servicePareil('Service Electromécanique', 'Électromécanique'));
  assert.ok(!Rapports.servicePareil('Travaux Entretien', 'Construction'));
  const ch = [{ id: 'a', service: 'Construction' }, { id: 'b', service: 'Électromécanique' }, { id: 'c', service: '' }];
  const u = { service: 'Service Construction (Génie Civil)' };
  assert.deepStrictEqual(Rapports.chantiersVisibles(ch, u, 2).map(c => c.id), ['a', 'c']);
  assert.deepStrictEqual(Rapports.chantiersVisibles(ch, u, 3).map(c => c.id), ['a', 'b', 'c']);
});

test('chantiers depuis le CPM : seuls les contrats en exécution ; rien de manuel n\'est touché', () => {
  const enr = { ordre: ['a', 'b', 'c', 'd'], dossiers: {
    a: { statut: 'Contrat en exécution', n_contrat: '72.INFRA.25', intitule: 'Forage trois puits', attribue_a: 'ENAGEO' },
    b: { statut: 'Contrat échu', n_contrat: '10.INFRA.24', intitule: 'Ancien', attribue_a: 'X' },
    c: { statut: 'Contrat en exécution', n_contrat: '', intitule: 'Sans numéro', attribue_a: 'Y' },
    d: { statut: 'Contrat en exécution', n_contrat: '43.INFRA.25', intitule: 'Abris', attribue_a: 'ENCC' } } };
  const existants = [
    { id: '43-infra-25', nom: 'ancien nom', service: 'Construction', source: 'cpm', actif: '1' },
    { id: '99-infra-20', nom: 'Fini', service: '', source: 'cpm', actif: '1' },
    { id: 'routine-entretien', nom: 'Routine', service: 'Entretien', source: 'manuel', actif: '1' }];
  const p = Rapports.chantiersDepuisCpm(enr, existants, '2026-10-26');
  assert.deepStrictEqual(p.ajouter.map(c => [c.id, c.nom, c.service]), [['72-infra-25', 'Forage trois puits — ENAGEO', '']]);
  assert.deepStrictEqual(p.maj, [{ id: '43-infra-25', nom: 'Abris — ENCC' }]);
  assert.deepStrictEqual(p.reserves, [{ id: '99-infra-20', jusqu: '2027-04-26' }]); // contrat sorti de l'exécution : levée des réserves pendant 6 mois ; la routine manuelle reste
  assert.deepStrictEqual(p.reactiver, []);
});

test('ligne de travaux de routine (prestation) : repérée, texte préfixé', () => {
  const r = Rapports.valider({ date: AUJ, chantier: 'forage_rns', effectif: '3', lignes: [{ zone: 'Climatiseurs', texte: 'Réparation sur sites', routine: true }, { zone: 'GC', texte: 'Dépose', avancement: '5' }] }, AUJ, 2, IDS);
  assert.strictEqual(r.erreur, undefined);
  assert.deepStrictEqual(r.rapport.lignes, [{ zone: 'Climatiseurs', texte: 'Réparation sur sites', avancement: '', routine: true }, { zone: 'GC', texte: 'Dépose', avancement: 5 }]);
  assert.match(r.rapport.travaux, /\[Routine\] Climatiseurs/);
});

test('tableau : un élément par chantier actif avec contrat, délai écoulé et dernier rapport', () => {
  const enr = { ordre: ['a', 'b'], dossiers: {
    a: { statut: 'En exécution', n_contrat: '72.INFRA.25', intitule: 'Forage RNS', attribue_a: 'ENTP', montant: '1 000', date_ods: '01/01/2026', duree_contrat: '', echeance: '31/12/2026' },
    b: { statut: 'Clôturé', n_contrat: '99.X', intitule: 'Vieux', date_ods: '', echeance: '' } } };
  const chantiers = [
    { id: '72-infra-25', nom: 'x', service: 'Travaux Entretien', actif: 1, contrat: '72.INFRA.25', entreprise: '', fiche: 'https://f', suivi: 'forage' },
    { id: 'routine-entretien', nom: 'Routine', service: 'Travaux Entretien', actif: 1, contrat: '' },
    { id: '99-x', nom: 'Vieux', service: '', actif: 0, contrat: '99.X' },
    { id: '11-z', nom: 'Sans CPM', service: '', actif: 1, contrat: '11.Z' }];
  const rap = [
    { chantier: '72-infra-25', date: '2026-10-12', auteur_nom: 'A', effectif: 5, avancement: 30, lignes: [], difficultes: '' },
    { chantier: '72-infra-25', date: '2026-10-13', auteur_nom: 'B', effectif: 7, avancement: '', difficultes: 'pluie', lignes: [{ zone: 'P1', texte: 'foration', avancement: 40 }, { zone: 'P2', texte: 'tubage', avancement: 60 }] }];
  const t = Rapports.tableau(chantiers, enr, rap, '2026-10-13');
  assert.deepStrictEqual(t.map(x => x.id), ['72-infra-25', '11-z']);
  const f = t[0];
  assert.strictEqual(f.nom, 'Forage RNS'); assert.strictEqual(f.entreprise, 'ENTP'); assert.strictEqual(f.fiche, 'https://f');
  assert.strictEqual(f.delai_pct, Math.round((Date.UTC(2026, 9, 13) - Date.UTC(2026, 0, 1)) / (Date.UTC(2026, 11, 31) - Date.UTC(2026, 0, 1)) * 100));
  assert.strictEqual(f.avancement, 50);                       // moyenne des lignes du dernier jour
  assert.strictEqual(f.dernier.date, '2026-10-13'); assert.strictEqual(f.dernier.effectif, 7); assert.strictEqual(f.dernier.lignes.length, 2);
  assert.strictEqual(f.rapports_7j, 2);
  assert.strictEqual(t[1].avancement, null); assert.strictEqual(t[1].dernier, null); assert.strictEqual(t[1].delai_pct, null);
});

test('destinataires : groupes cochés, comptes actifs avec e-mail, sans doublon', () => {
  const us = [
    { email: 'a@x.dz', role: 'secretariat', actif: 1 }, { email: 'b@x.dz', role: 'chef_service', actif: 1 }, { email: 'c@x.dz', role: 'interim_chef_service', actif: 1 },
    { email: 'd@x.dz', role: 'chef_division', actif: 1 }, { email: 'e@x.dz', role: 'chef_service', actif: 0 }, { email: 'A@x.dz', role: 'chef_division', actif: 1, email_contact: 'a@x.dz' }, { email: 'f@x.dz', role: 'agent', actif: 1 }];
  assert.deepStrictEqual(Rapports.destinataires(us, { secretariat: true }), ['a@x.dz']);
  assert.deepStrictEqual(Rapports.destinataires(us, { chef_service: true }), ['b@x.dz', 'c@x.dz']);
  assert.deepStrictEqual(Rapports.destinataires(us, { secretariat: true, chef_division: true }), ['a@x.dz', 'd@x.dz']);
  assert.deepStrictEqual(Rapports.destinataires(us, {}), []);
});

test('consolideMail : échappe le texte et signale les chantiers sans rapport', () => {
  const s = { date: '2026-10-24', chantiers: [
    { id: 'a', nom: 'Chantier <A>', service: 'Construction', effectif: 5, avancement: 40, rapports: [{ auteur_nom: 'X', lignes: [{ zone: 'Z', texte: 'dalle', avancement: 40 }], difficultes: 'pluie' }] },
    { id: 'b', nom: 'Chantier B', service: '', effectif: 0, avancement: null, rapports: [] }] };
  const m = Rapports.consolideMail(s, 2);
  assert.match(m.sujet, /samedi 24\/10\/2026/); assert.match(m.html, /Chantier &lt;A&gt;/); assert.match(m.html, /Chantiers sans rapport ce jour/); assert.match(m.html, /Chantier B/); assert.match(m.html, /version 2/);
});

test('chantiersVisibles : projets d\'autres services ouverts à l\'agent (chantiers_sup)', () => {
  const ch = [{ id: 'a', service: 'Construction' }, { id: 'b', service: 'Électromécanique' }, { id: 'c', service: 'Travaux Entretien' }];
  const u = { service: 'Service Construction', chantiers_sup: 'c ; X' };
  assert.deepStrictEqual(Rapports.chantiersVisibles(ch, u, 2).map(c => c.id), ['a', 'c']);
  assert.deepStrictEqual(Rapports.idsSup({ chantiers_sup: ' B ;c, d' }), ['b', 'c', 'd']);
  assert.deepStrictEqual(Rapports.idsSup({}), []);
});

test('correction d\'un rapport passé : rôles autorisés et validation sans règle « jour même »', () => {
  const r = { id: 'x', date: '2026-10-24', chantier: 'forage_rns', service: 'Service Travaux Entretien' };
  assert.strictEqual(Rapports.peutCorriger({ service: 'Direction' }, 'chef_division', r), true);
  assert.strictEqual(Rapports.peutCorriger({ service: 'Direction' }, 'secretariat', r), true);
  assert.strictEqual(Rapports.peutCorriger({ service: 'Électromécanique' }, 'chef_service', r), true);   // tous les services
  assert.strictEqual(Rapports.peutCorriger({ service: 'Travaux Entretien' }, 'interim_chef_service', r), true);
  assert.strictEqual(Rapports.peutCorriger({ service: 'Travaux Entretien' }, 'conducteur', r), false);
  const v = Rapports.corriger({ effectif: '12', avancement: '48', travaux: 'Forage P2', lignes: [] }, r);
  assert.strictEqual(v.erreur, undefined); assert.strictEqual(v.rapport.date, '2026-10-24'); assert.strictEqual(v.rapport.avancement, 48); assert.strictEqual(v.rapport.chantier, 'forage_rns');
  assert.match(Rapports.corriger({ effectif: '12', avancement: '148', travaux: 'Forage P2' }, r).erreur, /entre 0 et 100/);
});

test('destinatairesDetail : nom, e-mail, rôle', () => {
  const d = Rapports.destinatairesDetail([{ nom: 'A B', email: 'a@x.dz', role: 'secretariat', actif: 1, service: 'Direction' }, { nom: 'C', email: 'c@x.dz', role: 'agent', actif: 1 }], { secretariat: true });
  assert.deepStrictEqual(d, [{ nom: 'A B', email: 'a@x.dz', role: 'secretariat', service: 'Direction' }]);
});

test('avancement automatique : moyenne des ouvrages (Dessablage 30, 40, 8, 60 → 34,5)', () => {
  const lignes = [30, 40, 8, 60].map((a, i) => ({ zone: 'RA' + i, texte: 'Dessablage', avancement: String(a) })).concat([{ zone: 'LAVALIN', texte: 'Travaux génie civil', avancement: '' }]);
  const r = Rapports.valider({ date: AUJ, chantier: 'forage_rns', effectif: '20', lignes }, AUJ, 2, IDS);
  assert.strictEqual(r.rapport.avancement, 34.5);
});

test('chantiers hors contrat : ouverture par les chefs, 6 mois par défaut, fermeture à la date de fin', () => {
  const ex = [{ id: '99-infra-20', nom: 'Fini', service: 'Construction', actif: 0, contrat: '99.INFRA.20' }];
  assert.ok(Rapports.ouvrirChantier({ phase: 'preparation', nom: 'Aménagement zone' }, {}, 'agent', AUJ, ex).erreur);
  const n = Rapports.ouvrirChantier({ phase: 'preparation', nom: 'Aménagement zone base vie', service: 'Construction', contrat: '12.INFRA.26' }, { service: 'Électromécanique' }, 'chef_division', '2026-10-26', ex);
  assert.deepStrictEqual([n.neuf, n.id, n.valeurs.service, n.valeurs.ouvert_jusqu, n.valeurs.phase, n.valeurs.actif], [true, 'hc-amenagement-zone-base-vie', 'Construction', '2027-04-26', 'preparation', 1]);
  const cs = Rapports.ouvrirChantier({ phase: 'preparation', nom: 'Essai', service: 'Construction' }, { service: 'Électromécanique' }, 'chef_service', '2026-10-26', ex);
  assert.strictEqual(cs.valeurs.service, 'Électromécanique');   // un chef de service ouvre pour son service
  assert.ok(Rapports.ouvrirChantier({ phase: 'reserves', id: '99-infra-20' }, { service: 'Électromécanique' }, 'chef_service', '2026-10-26', ex).erreur);
  const re = Rapports.ouvrirChantier({ phase: 'reserves', id: '99-infra-20', jusqu: '2026-12-31' }, {}, 'secretariat', '2026-10-26', ex);
  assert.deepStrictEqual([re.neuf, re.valeurs.phase, re.valeurs.ouvert_jusqu], [false, 'reserves', '2026-12-31']);
  assert.ok(Rapports.ouvrirChantier({ phase: 'reserves', id: '99-infra-20', jusqu: '2026-01-01' }, {}, 'secretariat', '2026-10-26', ex).erreur);
  assert.strictEqual(Rapports.ouvert({ actif: 1, phase: 'reserves', ouvert_jusqu: '2026-12-31' }, '2026-12-31'), true);
  assert.strictEqual(Rapports.ouvert({ actif: 1, phase: 'reserves', ouvert_jusqu: '2026-12-31' }, '2027-01-01'), false);
  assert.strictEqual(Rapports.ouvert({ actif: 1 }, '2030-01-01'), true);
  assert.strictEqual(Rapports.jusquA('2026-08-31', 6), '2027-02-28');
  assert.strictEqual(Rapports.etiquette({ nom: 'X', phase: 'reserves' }), 'X — Levée des réserves');
});
test('synthèse : les chantiers hors contrat ne comptent pas comme « rapport manquant »', () => {
  const s = Rapports.synthese([{ id: 'a', nom: 'A', actif: 1 }, { id: 'b', nom: 'B', actif: 1, phase: 'preparation' }], [], '2026-10-26');
  assert.deepStrictEqual([s.manquants, s.chantiers[1].nom], [1, 'B — Préparation']);
});

test('contrats ouvrables hors contrat : tous ceux du Suivi CPM sauf en exécution et infructueux', () => {
  const enr = { ordre: ['a', 'b', 'c', 'd', 'e', 'f'], dossiers: {
    a: { statut: 'Contrat en exécution', n_contrat: '72.INFRA.25', intitule: 'Forage', attribue_a: 'ENAGEO' },
    b: { statut: 'Contrat échu', n_contrat: '10.INFRA.24', intitule: 'Ancien', attribue_a: 'X' },
    c: { statut: 'infructueux', n_contrat: '', intitule: 'Raté', attribue_a: '' },
    d: { statut: 'Dossier en cours', n_contrat: '', intitule: 'Futur éclairage', attribue_a: '' },
    e: { statut: 'Attribué', n_contrat: '12.INFRA.26', intitule: 'Abris', attribue_a: 'ENCC' },
    f: { statut: 'Bloqué', n_contrat: '13.INFRA.26', intitule: 'Piste', attribue_a: 'Y' } } };
  assert.deepStrictEqual(Rapports.horsExecution(enr).map(h => [h.id, h.phase]), [['10-infra-24', 'reserves'], ['hc-futur-eclairage', 'preparation'], ['12-infra-26', 'preparation'], ['13-infra-26', 'preparation']]);
});

test('destinataires du consolidé : boîtes de service, chef de division et secrétariat, pas les comptes personnels', () => {
  const e = g => Rapports.boitesDestinataires(g).map(b => b.email);
  assert.deepStrictEqual(e({ chef_division: true }), ['cdd_infra.rns@sonatrach.dz']);
  assert.deepStrictEqual(e({ chef_service: true }), ['service_travaux_entretien_infra.rns@sonatrach.dz', 'infra_constr.rns@sonatrach.dz', 'infra_electromec.rns@sonatrach.dz', 'rns.cpm_infra@sonatrach.dz']);
  assert.deepStrictEqual(e({ secretariat: true }), ['sec-infra.rns@sonatrach.dz', 'sec.infra.rns@gmail.com', 'rayanem@gmail.com']);
  assert.strictEqual(e({ secretariat: true, chef_service: true, chef_division: true }).length, 8);
  assert.deepStrictEqual(e({}), []);
});

test('consolideMail : mêmes détails que le consolidé imprimé (commentaire, difficultés, visa, pied, signatures)', () => {
  const s = { date: '2026-10-27', chantiers: [{ id: 'a', nom: 'Piscines', service: 'Construction', effectif: 7, avancement: 34.3, rapports: [{ auteur_nom: 'CHAREF KAMEL', effectif: 7, lignes: [{ zone: 'Piscine DSP', texte: 'Travaux en arrêt', avancement: 45 }], difficultes: 'Arrêt', commentaire: 'Il a été demandé d\'accélérer', visa_par: 'Chef', visa_note: 'ok' }] }, { id: 'p', nom: 'Prép', phase: 'preparation', rapports: [] }] };
  const m = Rapports.consolideMail(s, 1, { genere_par: 'Envoi automatique', genere_le: '27/10/2026 21:10' });
  ['SONATRACH', 'RAPPORT JOURNALIER CONSOLIDÉ DES CHANTIERS', 'Commentaire :</b> Il a été demandé', 'Difficultés :</b> Arrêt', 'Vu par Chef — ok', 'Établi par : <b>CHAREF KAMEL', 'Consolidé par <b>Envoi automatique', 'version 1', 'Le Chef de Division Infrastructures'].forEach(t => assert.ok(m.html.includes(t), t));
  assert.ok(!m.html.includes('Prép'));   // un chantier hors contrat sans rapport n'est pas « manquant »
});

test('texte libre : retour à la ligne conservé, * ouvre un nouveau point (même collé sur une ligne)', () => {
  const t = Rapports.texteLibreHtml;
  assert.strictEqual(t('Décoffrage du regard\nRemise en état du pavé', 'm:0'), '<p style="m:0">Décoffrage du regard<br>Remise en état du pavé</p>');
  assert.strictEqual(t('* Décoffrage du regard\n* Remise en état <b>', ''), '<ul style="margin:3px 0 3px 18px;padding:0"><li>Décoffrage du regard</li><li>Remise en état &lt;b&gt;</li></ul>');
  assert.ok(t('Décoffrage * Remise en état * Nettoyage', '').includes('<li>Nettoyage</li>'));
});

test('toute la division : tous les comptes actifs avec e-mail (SH, ACOSCO, GTP), sans doublon ni compte inactif', () => {
  const l = Rapports.tousLesComptes([
    { nom: 'A', email: 'a@sh.dz', role: 'conducteur', actif: '1' }, { nom: 'B', email: 'B@acosco.dz', role: 'prestataire', service: 'ACOSCO' },
    { nom: 'C', email: 'a@sh.dz', role: 'x' }, { nom: 'D', email: 'd@gtp.dz', actif: '0' }, { nom: 'E', email: '' }, { nom: 'F', email: 'pas-une-adresse' }]);
  assert.deepStrictEqual(l.map(x => x.email), ['a@sh.dz', 'b@acosco.dz']);
});

test('statistiques des rapports : remise, effectif, avancement, silences, difficultés', () => {
  const ch = [{ id: 'a', nom: 'Chantier A', service: 'S1' }, { id: 'b', nom: 'Chantier B', service: 'S1' }, { id: 'c', nom: 'Chantier C', service: 'S2' }];
  const rp = (date, chantier, effectif, av, extra) => Object.assign({ date, chantier, effectif, avancement: av, auteur_email: 'x@y.dz', auteur_nom: 'X' }, extra || {});
  const s = Rapports.statistiques([
    rp('2026-10-01', 'a', 10, 10), rp('2026-10-02', 'a', 12, 14, { difficultes: 'Retard béton', visa_par: 'Chef' }), rp('2026-10-03', 'a', 8, 20),
    rp('2026-10-01', 'b', 4, ''), rp('2026-10-03', 'b', 6, 5), rp('2026-10-09', 'a', 99, 99)], ch, '2026-10-01', '2026-10-31', '2026-10-03');
  assert.strictEqual(s.au, '2026-10-03'); assert.strictEqual(s.kpi.rapports, 5);          // le rapport du 9 est dans le futur : écarté
  assert.strictEqual(s.kpi.joursActifs, 3);
  const A = s.chantiers.find(x => x.id === 'a'), B = s.chantiers.find(x => x.id === 'b'), C = s.chantiers.find(x => x.id === 'c');
  assert.strictEqual(A.jours, 3); assert.strictEqual(A.taux, 1); assert.strictEqual(A.effectifMoyen, 10);
  assert.strictEqual(A.avDebut, 10); assert.strictEqual(A.avFin, 20); assert.strictEqual(A.progression, 10);
  assert.strictEqual(B.jours, 2); assert.ok(Math.abs(B.taux - 2 / 3) < 1e-9); assert.strictEqual(B.avDebut, 5); assert.strictEqual(B.progression, null);
  assert.strictEqual(C.rapports, 0); assert.deepStrictEqual(s.sansRapport, ['Chantier C']);
  assert.ok(Math.abs(s.kpi.tauxRemise - 5 / 9) < 1e-9);
  assert.strictEqual(s.kpi.effectifMoyenJour, 13.3);                                       // (14 + 12 + 14) / 3
  assert.strictEqual(s.kpi.avancementMoyen, 12.5);                                         // derniers avancements : A 20, B 5
  assert.strictEqual(s.kpi.difficultes, 1); assert.strictEqual(s.difficultes[0].texte, 'Retard béton');
  assert.strictEqual(s.kpi.tauxVisa, 0.2);
  assert.strictEqual(Rapports.statistiques([], ch, '2026-10-01', '2026-10-31', '2026-10-03').kpi.tauxRemise, null);
});

test('copies du soir : chaque inscrit (hors DSP, prestataire, invité) reçoit le rapport de SON service ; l\'auteur reçoit aussi ce qu\'il a écrit ailleurs ; pas de mail sans rapport', () => {
  const U = (uid, email, role, service, extra) => Object.assign({ uid, email, role, service, actif: 1 }, extra || {});
  const us = [U('u1', 'cond.constr@x.dz', 'conducteur', 'Service Construction'), U('u2', 'agent.constr@x.dz', 'agent', 'Construction'), U('u3', 'aide.elec@x.dz', 'agent', 'Service Électromécanique'), U('u4', 'dsp@x.dz', 'dsp', 'Service Construction'),
    U('u5', 'presta@x.dz', 'prestataire', 'Service Construction'), U('u6', 'inv@x.dz', 'guest', 'Service Construction'), U('u7', 'stag@x.dz', 'stagiaire', 'Service Construction'), U('u8', 'ent.agent@x.dz', 'agent', 'Service Travaux Entretien'),
    U('u9', 'inactif@x.dz', 'agent', 'Service Construction', { actif: 0 }), U('u10', 'atelier@x.dz', 'chef_atelier', 'Service Construction'), U('u11', 'perso@x.dz', 'ingenieur', 'Service Construction', { email_contact: 'Perso.Contact@x.dz' })];
  const d = { chantiers: [{ id: 'c1', nom: 'Piscine', service: 'Construction', rapports: [{ auteur_email: 'aide.elec@x.dz', auteur_nom: 'Aide' }] }, { id: 'c2', nom: 'Route', service: 'Service Construction', rapports: [] }, { id: 'c3', nom: 'Clim', service: 'Électromécanique', rapports: [] }] };
  const l = Rapports.copiesListe(d, us, {}, []), de = e => (l.find(x => x.email === e) || {}).chantiers;
  assert.deepStrictEqual(de('cond.constr@x.dz'), ['Piscine', 'Route']); assert.deepStrictEqual(de('agent.constr@x.dz'), ['Piscine', 'Route']); assert.deepStrictEqual(de('stag@x.dz'), ['Piscine', 'Route']); assert.deepStrictEqual(de('perso.contact@x.dz'), ['Piscine', 'Route']);
  assert.deepStrictEqual(de('aide.elec@x.dz'), ['Piscine']);               // l'aidant d'un autre service : seulement ce qu'il a écrit, pas son service (aucun rapport dans son service)
  ['dsp@x.dz', 'presta@x.dz', 'inv@x.dz', 'inactif@x.dz', 'atelier@x.dz'].forEach(e => assert.strictEqual(de(e), undefined, e));
  assert.deepStrictEqual(de('ent.agent@x.dz'), []);   // aucun rapport dans son service : ni chantier, mais l'activité du secrétariat et l'inventaire (ajoutés à l'envoi)
  assert.deepStrictEqual(Rapports.copiesAgents(d, us, {}, ['cond.constr@x.dz', 'agent.constr@x.dz', 'stag@x.dz', 'perso.contact@x.dz']), [{ chantiers: [], emails: ['ent.agent@x.dz'] }, { chantiers: ['c1'], emails: ['aide.elec@x.dz'] }]);   // déjà au consolidé complet : écartés ; l'agent sans rapport dans son service reçoit seulement secrétariat + inventaire
  assert.deepStrictEqual(Rapports.copiesAgents({ chantiers: [] }, us, {}, []), []);
});

test('service normalisé : variantes d\'écriture d\'un même service', () => {
  const f = Rapports.cleService || (() => null); if (!Rapports.cleService) return;
  assert.strictEqual(f('Service Électromécanique'), 'electromecanique'); assert.strictEqual(f('CHEF SCE ELECTROMECAN N3'), 'electromecanique'); assert.strictEqual(f('Service Travaux entretien /PI'), 'entretien');
});

test('aperçu des copies du soir : personne par personne, avec la raison et les chantiers', () => {
  const us = [{ uid: 'u1', nom: 'Amine K', email: 'a@x.dz', role: 'agent', service: 'Forage', actif: 1 }];
  const d = { chantiers: [{ id: 'ch1', nom: 'Forage 1', service: 'Forage', rapports: [{ auteur_email: 'a@x.dz', auteur_nom: 'Amine K' }] }, { id: 'ch2', nom: 'Forage 2', service: 'Forage', rapports: [] }] };
  assert.deepStrictEqual(Rapports.copiesListe(d, us, {}, []), [{ email: 'a@x.dz', nom: 'Amine K', roles: ['a établi un rapport', 'rapport de son service (Forage)'], chantiers: ['Forage 1', 'Forage 2'] }]);
});

test('chefs d\'atelier : nouveau groupe de destinataires du consolidé complet (comptes actifs avec e-mail)', () => {
  const us = [{ email: 'a@x.dz', role: 'chef_atelier', actif: 1, nom: 'A' }, { email: 'b@x.dz', role: 'chef_atelier', actif: 0 }, { email: 'c@x.dz', role: 'agent', actif: 1 }, { email: 'd@x.dz', role: 'chef_service', actif: 1 }];
  assert.deepStrictEqual(Rapports.destinatairesDetail(us, { chef_atelier: true }).map(x => x.email), ['a@x.dz']);
  assert.deepStrictEqual(Rapports.destinatairesDetail(us, { chef_atelier: true, chef_service: true }).map(x => x.email), ['a@x.dz', 'd@x.dz']);
});

test('cadres supérieurs, CPM, ordonnateurs et chefs de service par intérim : destinataires du consolidé complet (groupe « cadres »)', () => {
  const us = ['cadre_sup', 'cpm', 'ordonnateur', 'interim_chef_service', 'agent', 'chef_atelier'].map((r, i) => ({ email: r + '@x.dz', role: r, actif: 1, nom: r }));
  assert.deepStrictEqual(Rapports.destinatairesDetail(us, { cadres: true }).map(x => x.role), ['cadre_sup', 'cpm', 'ordonnateur', 'interim_chef_service']);
  assert.deepStrictEqual(Rapports.destinatairesDetail(us, { cadres: false, chef_atelier: true }).map(x => x.role), ['chef_atelier']);
});

test('tableau « qui reçoit quoi » : rôles boîtes, comptes en consolidé complet, rôles qui reçoivent le rapport de leur service', () => {
  const r = Rapports.groupesDepuisMatrice({ secretariat: 'complet', chef_division: 'rien', chef_service: 'complet', cadre_sup: 'complet', chef_atelier: 'complet', ingenieur: 'service', agent: 'service', dsp: 'rien', prestataire: 'rien' });
  assert.deepStrictEqual(r.groupes, { secretariat: true, chef_division: false, chef_service: true, comptes: ['cadre_sup', 'chef_atelier'] });
  assert.deepStrictEqual(r.service, ['agent', 'ingenieur']);
});
test('destinataires par rôles (tableau) et copies par service pour les seuls rôles réglés « service »', () => {
  const us = [{ uid: 'a', email: 'cadre@x.dz', role: 'cadre_sup', actif: 1, nom: 'C', service: 'X' }, { uid: 'b', email: 'agent@x.dz', role: 'agent', actif: 1, nom: 'A', service: 'Construction' }, { uid: 'c', email: 'ing@x.dz', role: 'ingenieur', actif: 1, nom: 'I', service: 'Construction' }];
  assert.deepStrictEqual(Rapports.destinatairesDetail(us, { roles: ['cadre_sup', 'ingenieur'] }).map(x => x.email), ['cadre@x.dz', 'ing@x.dz']);
  const d = { chantiers: [{ id: 'c1', nom: 'Piscine', service: 'Construction', rapports: [{ auteur_email: 'zz@x.dz' }] }] };
  assert.deepStrictEqual(Rapports.copiesListe(d, us, {}, [], ['agent']).map(x => x.email), ['agent@x.dz']);      // seuls les agents : l'ingénieur est réglé autrement
  assert.deepStrictEqual(Rapports.copiesListe(d, us, {}, [], []).map(x => x.email), []);
});

test('rôles saisis de travers (Ordonateur, Cadre_Sup…) reconnus comme le rôle canonique ; envoi par paquets sans perdre les autres ; exclus expliqués', () => {
  global.Droits = require('../Droits.gs');
  const us = [{ email: 'a@x.dz', nom: 'A', role: 'Agent', service: 'Service Construction', actif: 1 }, { email: 'b@x.dz', nom: 'B', role: 'AGENT', service: '', actif: 1 }, { email: 'c@x.dz', nom: 'C', role: 'ordonateur', service: 'Service Construction', actif: 1 }, { email: 'd@x.dz', nom: 'D', role: 'agent', service: 'Service Travaux Entretien', actif: 1 }];
  const donnees = { date: '2026-11-04', chantiers: [{ id: 'c1', nom: 'Ch1', service: 'Construction', rapports: [{ auteur_email: 'z@x.dz' }] }] };
  const l = Rapports.copiesListe(donnees, us, null, [], ['agent']);
  assert.deepStrictEqual(l.map(x => x.email), ['a@x.dz', 'b@x.dz', 'd@x.dz']);   // b (sans service) et d (service sans rapport) sont servis (secrétariat + inventaire, sans chantier)
  assert.deepStrictEqual(l.find(x => x.email === 'b@x.dz').chantiers, []);
  assert.deepStrictEqual(Rapports.copiesExclus(donnees, us, [], ['agent']), []);
  assert.strictEqual(Rapports.copiesExclus({ date: 'x', chantiers: [] }, us, [], ['agent']).length, 3);   // aucun rapport du tout : personne ne reçoit rien (et la liste le dit)
  assert.deepStrictEqual(Rapports.destinatairesDetail(us, { roles: ['ordonnateur'] }).map(x => x.email), ['c@x.dz']);
  const envoyes = [];
  const r = Rapports.envoyerParPaquets(['ok1@x.dz', 'mauvaise', 'ko@x.dz', 'ok2@x.dz', 'OK1@x.dz'], 4, lot => { if (lot.indexOf('ko@x.dz') >= 0) throw new Error('refusée'); envoyes.push(lot.join(',')); });
  assert.strictEqual(r.ok, 2); assert.deepStrictEqual(envoyes, ['ok1@x.dz', 'ok2@x.dz']); assert.deepStrictEqual(r.echecs.map(x => x.email).sort(), ['ko@x.dz', 'mauvaise']);
});

test('consolideMail sans chantier : message explicite, encadrés secrétariat et inventaire présents', () => {
  const h = Rapports.consolideMail({ date: '2026-11-05', chantiers: [], inventaire: { annee: '2026', total: 155, trouves: 68, restants: 87, pct: 43.9, ce_jour: 33, responsable: 'F A' }, secretariat: { pec: { total: 11, personnes: 22, entreprises: [] }, autorisations: { demandes: 2, vehicules: 2 } } }, 1, { genere_par: 'x', genere_le: 'y' }, {}).html;
  assert.ok(/Aucun rapport de chantier dans votre service/.test(h)); assert.ok(/Inventaire 2026/.test(h)); assert.ok(/Activité du secrétariat/.test(h));
});

test('recherche dans l\'historique : tous les mots, accents et majuscules indifférents, sur travaux, difficultés, auteur, ouvrage', () => {
  const L = [{ id: 'a', date: '2026-10-01', chantier: 'forage_rns', auteur_email: 'z@x.dz', auteur_nom: 'ZERROUKI Arezki', effectif: 5, travaux: 'Foration du puits P2 à 85 m', difficultes: 'Panne de la sondeuse', commentaire: '', lignes: [{ zone: 'Puits P2', texte: 'Cimentation' }] },
    { id: 'b', date: '2026-10-02', chantier: 'terrassement_rns', auteur_email: 'k@x.dz', auteur_nom: 'KHELIFI Amine', effectif: 8, travaux: 'Remblai', difficultes: '', commentaire: 'Réception provisoire', lignes: [] }];
  const f = q => Rapports.filtrer(L, { email: 'x@x.dz', service: '' }, 3, { q }).map(r => r.id);
  assert.deepStrictEqual(f('SONDEUSE panne'), ['a']); assert.deepStrictEqual(f('reception'), ['b']); assert.deepStrictEqual(f('zerrouki puits'), ['a']); assert.deepStrictEqual(f('cimentation remblai'), []); assert.deepStrictEqual(f(''), ['b', 'a']);
});

test('rapport journalier : extrait « Documents établis aujourd\'hui » (qui, combien, quoi) et requêtes de transport générées dans l\'activité du secrétariat', () => {
  const sec = { pec: { total: 11, personnes: 22, entreprises: [] }, autorisations: { demandes: 2, vehicules: 2 }, documents: { total: 9, personnes: [{ nom: 'TAHRI Yacine', total: 5, types: { 'Prise en charge / autorisation d\'accès': 4, 'Titre de congé': 1 } }, { nom: 'KHELIFI Amine', total: 3, types: { 'Requête de transport générée': 3 } }, { nom: 'MEZIANE Sofia', total: 1, types: { 'Document administratif imprimé': 1 } }] } };
  const h = Rapports.consolideMail({ date: '2026-11-05', chantiers: [], secretariat: sec }, 1, { genere_par: 'x', genere_le: 'y' }, {}).html;
  assert.ok(/Documents établis aujourd'hui/.test(h) && /TAHRI Yacine/.test(h) && /3 × Requête de transport générée/.test(h) && !/Requêtes de transport générées/.test(h));
});
