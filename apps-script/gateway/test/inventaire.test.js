// Application « Inventaire » : positions, historique, fusion, statistiques (js/inventaire-moteur.js).
const test = require('node:test'), assert = require('node:assert');
const M = require('../../../js/inventaire-moteur.js');
const L = (inv, des, pos, extra) => Object.assign({ inv, codeSh: '', designation: des, marque: '', type: '', serie: '', position: pos, structure: 'RR', imputation: '225579', etat: 'BON', indice: 'ACTIF', valeur: 100 }, extra || {});
const BASE = [L('RR1', 'POMPE', 'ATELIER TRAVAUX NEUFS BASE DE VIE CENTRALE'), L('RR2', 'MOTEUR', 'ATELIER N°1 TRAVAUX NEUFS BASE DE VIE'), L('RR3', 'BAC', 'PISCINE 1 - BASE VIE'), L('RR4', 'BAC', 'PISCINE 2 - BASE VIE'), L('RR5', 'FOSSE', 'FOSSE SEPTIQUE BASE VIE'), L('RR6', 'FOSSE', 'FAUSSE SEPTIQUE BASE VIE')];
const charge = () => M.appliquerImport(M.nouvelEtat(), BASE, {}, { mode: 'positions', date: '2026-10-31T10:00:00Z' }).etat;

test('ressemblance : mêmes lieux écrits autrement oui, lieux numérotés différents non', () => {
  assert.ok(M.ressemblance('ATELIER TRAVAUX NEUFS BASE DE VIE CENTRALE', 'ATELIER N°1 TRAVAUX NEUFS BASE DE VIE') >= 0.7);
  assert.ok(M.ressemblance('FOSSE SEPTIQUE BASE VIE', 'FAUSSE SEPTIQUE BASE VIE') >= 0.9);
  assert.equal(M.ressemblance('PISCINE 1 - BASE VIE', 'PISCINE 2 - BASE VIE'), 0);
  assert.equal(M.ressemblance('PUITS D\'EAU RNH 03', 'PUITS D\'EAU RNH 08'), 0);
  assert.equal(M.ressemblance('Parc transport AT', 'PARC  TRANSPORT  A.T.') >= 0.5, true);
  assert.equal(M.ressemblance('AÉROPORT RNS', 'aeroport rns'), 1);
});
test('import : articles créés avec une ligne d\'historique chacun ; les écritures strictement identiques ne créent qu\'une position', () => {
  const e = M.appliquerImport(M.nouvelEtat(), BASE.concat([L('RR7', 'X', 'piscine 1 - base vie')]), {}, { mode: 'positions' }).etat;
  assert.equal(Object.keys(e.articles).length, 7); assert.equal(e.historique.length, 7);
  assert.equal(e.articles.RR7.position, 'PISCINE 1 - BASE VIE');            // même lieu (casse) : pas de nouvelle position
  assert.equal(Object.keys(e.positions).length, 6);
});
test('mise à jour par import : la position change, l\'ancienne est gardée dans l\'historique ; le plan annonce les nouvelles écritures à confirmer', () => {
  const e = charge();
  const maj = [L('RR1', 'POMPE', 'MAGASIN CENTRAL'), L('RR2', 'MOTEUR', 'ATELIER N°1 TRAVAUX NEUFS BASE DE VIE')];
  const plan = M.analyserImport(e, maj);
  assert.deepEqual(plan.changements.map(c => [c.inv, c.vers]), [['RR1', 'MAGASIN CENTRAL']]);
  assert.equal(plan.identiques, 1); assert.equal(plan.positionsAConfirmer.length, 1); assert.equal(plan.positionsAConfirmer[0].texte, 'MAGASIN CENTRAL');
  const r = M.appliquerImport(e, maj, {}, { mode: 'positions', date: '2026-11-01T08:00:00Z' });
  assert.equal(r.etat.articles.RR1.position, 'MAGASIN CENTRAL'); assert.equal(r.resume.deplaces, 1);
  const h = r.etat.historique.filter(x => x.inv === 'RR1'); assert.equal(h.length, 2); assert.equal(h[1].de, 'ATELIER TRAVAUX NEUFS BASE DE VIE CENTRALE');
  assert.equal(e.articles.RR1.position, 'ATELIER TRAVAUX NEUFS BASE DE VIE CENTRALE');   // l'état d'origine n'est pas modifié
});
test('choix d\'une position proche à l\'import : le texte brut devient un alias, jamais perdu', () => {
  const e = charge();
  const maj = [L('RR3', 'BAC', 'Piscine n°1 base de vie')];
  const plan = M.analyserImport(e, maj); assert.equal(plan.positionsAConfirmer[0].proche.nom, 'PISCINE 1 - BASE VIE');
  const r = M.appliquerImport(e, maj, { [M.cle('Piscine n°1 base de vie')]: 'PISCINE 1 - BASE VIE' }, { mode: 'positions' });
  assert.equal(r.etat.articles.RR3.position, 'PISCINE 1 - BASE VIE'); assert.ok(r.etat.positions['PISCINE 1 - BASE VIE'].alias.includes('Piscine n°1 base de vie'));
  assert.equal(M.analyserImport(r.etat, maj).positionsAConfirmer.length, 0);   // appris : plus de question la prochaine fois
});
test('écarts : les articles sont marqués non trouvés, leur position n\'est pas touchée', () => {
  const e = charge(), r = M.appliquerImport(e, [L('RR1', 'POMPE', 'AILLEURS'), L('NEW9', 'AUTRE', 'DEPOT')], {}, { mode: 'ecarts', annee: 2026 });
  assert.equal(r.etat.articles.RR1.position, 'ATELIER TRAVAUX NEUFS BASE DE VIE CENTRALE'); assert.deepEqual(r.etat.articles.RR1.nonTrouve, { 2026: true });
  assert.equal(r.resume.marques, 2); assert.equal(M.resume(r.etat).nonTrouves, 2);
});
test('correction et annulation : rien ne se perd', () => {
  let e = charge();
  e = M.deplacer(e, 'RR2', 'HANGAR 4', 'trouvé au hangar', '2026-11-02T09:00:00Z');
  assert.equal(e.articles.RR2.position, 'HANGAR 4');
  const h = e.historique.filter(x => x.inv === 'RR2'); assert.equal(h.length, 2);
  e = M.annuler(e, h[1].id, '2026-11-02T09:05:00Z');
  assert.equal(e.articles.RR2.position, 'ATELIER N°1 TRAVAUX NEUFS BASE DE VIE');
  assert.equal(e.historique.filter(x => x.inv === 'RR2').length, 3); assert.ok(e.historique.find(x => x.id === h[1].id).annule);
  assert.throws(() => M.annuler(e, h[1].id), /Déjà annulé/);
});
test('annulation refusée si l\'article a bougé depuis', () => {
  let e = M.deplacer(charge(), 'RR2', 'A', '', '2026-11-02T09:00:00Z'); const premier = e.historique.filter(x => x.inv === 'RR2')[1].id;
  e = M.deplacer(e, 'RR2', 'B', '', '2026-11-03T09:00:00Z');
  assert.throws(() => M.annuler(e, premier), /changé de position/);
});
test('suggestions de fusion, puis fusion : articles suivent, anciens noms gardés en alias, historique complet', () => {
  let e = charge(); const s = M.suggestions(e);
  const noms = s.map(x => x.membres.map(m => m.nom).sort());
  assert.ok(noms.some(g => g.includes('ATELIER N°1 TRAVAUX NEUFS BASE DE VIE') && g.includes('ATELIER TRAVAUX NEUFS BASE DE VIE CENTRALE')));
  assert.ok(noms.some(g => g.includes('FOSSE SEPTIQUE BASE VIE') && g.includes('FAUSSE SEPTIQUE BASE VIE')));
  assert.ok(!noms.some(g => g.includes('PISCINE 1 - BASE VIE')));
  e = M.fusionner(e, ['ATELIER N°1 TRAVAUX NEUFS BASE DE VIE', 'ATELIER TRAVAUX NEUFS BASE DE VIE CENTRALE'], 'ATELIER N°1 TRAVAUX NEUFS BASE DE VIE CENTRALE', '2026-11-03T09:00:00Z');
  assert.equal(e.articles.RR1.position, 'ATELIER N°1 TRAVAUX NEUFS BASE DE VIE CENTRALE'); assert.equal(e.articles.RR2.position, 'ATELIER N°1 TRAVAUX NEUFS BASE DE VIE CENTRALE');
  const p = e.positions['ATELIER N°1 TRAVAUX NEUFS BASE DE VIE CENTRALE']; assert.ok(p.alias.includes('ATELIER TRAVAUX NEUFS BASE DE VIE CENTRALE') && p.alias.includes('ATELIER N°1 TRAVAUX NEUFS BASE DE VIE'));
  assert.equal(Object.keys(e.positions).length, 5);
  assert.equal(e.historique.filter(x => x.source === 'Fusion de positions').length, 2);
  assert.equal(M.analyserImport(e, [L('RR1', 'POMPE', 'ATELIER TRAVAUX NEUFS BASE DE VIE CENTRALE')]).positionsAConfirmer.length, 0);   // l'ancienne écriture est reconnue
});
test('renommer une position', () => {
  const e = M.renommer(charge(), 'PISCINE 1 - BASE VIE', 'PISCINE 1 BASE VIE CENTRALE', '2026-11-03T09:00:00Z');
  assert.equal(e.articles.RR3.position, 'PISCINE 1 BASE VIE CENTRALE'); assert.ok(e.positions['PISCINE 1 BASE VIE CENTRALE'].alias.includes('PISCINE 1 - BASE VIE'));
});
test('statistiques : articles par position, par structure, valeur ; filtre sur les non trouvés', () => {
  let e = charge(); e = M.appliquerImport(e, [L('RR1', 'POMPE', '')], {}, { mode: 'ecarts', annee: 2026 }).etat;
  const p = M.parChamp(e, 'position'); assert.equal(p.reduce((s, x) => s + x.n, 0), 6); assert.equal(p[0].n, 1);
  assert.deepEqual(M.parChamp(e, 'structure').map(x => [x.valeur, x.n, x.somme]), [['RR', 6, 600]]);
  assert.deepEqual(M.parChamp(e, 'position', a => Object.keys(a.nonTrouve).length).map(x => x.n), [1]);
  assert.equal(M.parChamp(e, 'statut').find(x => x.valeur.startsWith('Non trouvé')).n, 1);
});
test('lecture de feuille : en-têtes repérés, valeurs « 91 000,00 », colonne Position seule (pas « Position 2025 »)', () => {
  const r = M.lireFeuille([[], ['N ° Inv', 'Code SH', 'Désignation', 'Position', 'Position 2025', 'Imput', 'Valeur (DA)'], ['RR003402', '950N48091', 'BAC A TOIT', 'PARC REFORME', 'X', 225579, '91 000,00'], ['', '', ''], ['RR010502', '706L72005', 'BULL', 'PARC AT', '', 225575, 38421]]);
  assert.equal(r.erreur, ''); assert.equal(r.articles.length, 2);
  assert.deepEqual([r.articles[0].position, r.articles[0].valeur, r.articles[1].valeur], ['PARC REFORME', 91000, 38421]);
  assert.ok(M.lireFeuille([['a', 'b']]).erreur);
});
test('exports : inventaire avec ancienne position et date, historique, positions', () => {
  let e = M.deplacer(charge(), 'RR2', 'HANGAR 4', 'ok', '2026-11-02T09:00:00Z'); const t = M.versTableaux(e);
  const l = t.inventaire.find(x => x[0] === 'RR2'); assert.equal(l[10], 'HANGAR 4'); assert.equal(l[20], 'ATELIER N°1 TRAVAUX NEUFS BASE DE VIE'); assert.equal(l[21], '2026-11-02');
  assert.equal(t.historique.length, 1 + 7); assert.ok(t.positions.length > 1);
});

test('trouvé à la même position : le statut « non trouvé » est levé ET une ligne d\'historique « Article retrouvé » est gardée (sans ancienne position)', () => {
  const M = require('../../../js/inventaire-moteur.js');
  let e = M.nouvelEtat(); e = M.appliquerImport(e, [{ inv: 'X1', designation: 'PC', position: 'Bureau 1' }], {}, { mode: 'ecarts', annee: 2026, date: '2026-11-01T08:00:00Z' }).etat;
  const n0 = e.historique.length; e = M.marquerTrouve(e, 'X1', 'Bureau 1', 2026, '2026-11-03T08:00:00Z');
  const h = e.historique.slice(n0); assert.strictEqual(h.length, 1); assert.strictEqual(h[0].source, 'Article retrouvé'); assert.strictEqual(h[0].de, ''); assert.strictEqual(h[0].vers, 'Bureau 1');
  assert.deepStrictEqual(e.articles.X1.nonTrouve, {});
});
test('résumé : « Trouvés » = statut « non trouvé AAAA » levé, hors articles du seul fichier global', () => {
  const M = require('../../../js/inventaire-moteur.js');
  let e = M.nouvelEtat(); e = M.appliquerImport(e, [{ inv: 'A', position: 'P1' }, { inv: 'B', position: 'P2' }], {}, { mode: 'ecarts', annee: 2026, date: '2026-11-01T08:00:00Z' }).etat;
  e = M.marquerTrouve(e, 'A', 'P1', 2026, '2026-11-03T08:00:00Z');
  const r = M.resume(e, 2026); assert.deepStrictEqual([r.articles, r.trouves, r.nonTrouves], [2, 1, 1]);
});

test('export : colonnes du fichier source d\'abord (mêmes titres), puis statut, par, date, photo ; couleurs par statut ; résumé cohérent', () => {
  const M = require('../../../js/inventaire-moteur.js');
  let e = M.nouvelEtat(); e = M.appliquerImport(e, [{ inv: 'A', position: 'P1', ai: 'A' }, { inv: 'B', position: 'P2' }, { inv: 'C', position: 'P3' }], {}, { mode: 'ecarts', annee: 2026, date: '2026-11-01T08:00:00Z' }).etat;
  e = M.marquerTrouve(e, 'A', 'P1', 2026, '2026-11-03T08:00:00Z'); e.historique[e.historique.length - 1].par = 'BENALI Karim';
  e = M.marquerTrouve(e, 'B', 'P9', 2026, '2026-11-04T08:00:00Z');
  const t = M.versTableaux(e, 2026, { A: { par: 'FEKHAR', le: '2026-11-05T10:00:00Z' } }), h = t.inventaire[0], ligne = x => t.inventaire.find(l => l[0] === x);
  assert.deepEqual(h.slice(0, 14), [' N ° Inv', ' Code SH', 'A/I', 'Indice', 'Strc', 'Inv', 'Désignation', 'Marque', 'Type', 'N° Série', 'Position', 'Imput', 'Etat', 'Valeur (DA)']);
  assert.deepEqual(h.slice(14, 20), ['Statut', 'Trouvé par', 'Trouvé le', 'Photo', 'Photo par', 'Photo le']);
  assert.deepEqual(ligne('A').slice(14, 20), ['Trouvé', 'BENALI Karim', '2026-11-03', 'OUI', 'FEKHAR', '2026-11-05']); assert.equal(ligne('A')[2], 'A');
  assert.deepEqual(ligne('B').slice(14, 16), ['Trouvé', '']); assert.equal(ligne('C')[14], 'Non trouvé');
  assert.deepEqual(t.statuts, t.inventaire.slice(1).map(l => ({ 'Trouvé': 'OUI', 'Non trouvé': 'NON', 'Hors liste': 'HORS LISTE' })[l[14]]));
  const r = M.resume(e, 2026); assert.equal(t.resume[2][1], r.trouves); assert.equal(t.resume[3][1], r.nonTrouves); assert.equal(t.resume[1][1], r.articles);
});

test('export au format « FICHIER AMORTISSABLE INFRA » : 33 colonnes, ancienne et nouvelle position seulement pour un article déplacé, motif en observation', () => {
  let e = charge();
  e = M.deplacer(e, 'RR1', 'MAGASIN CENTRAL', 'Rangé au magasin après réforme', '2026-11-03T09:00:00Z', 'Correction');
  const t = M.versAmortissable(e, '2026');
  assert.equal(t[0].length, 33); assert.equal(t[0][1], 'N ° INV'); assert.equal(t[0][22], 'NOUVEAU EMPLAC');
  const rr1 = t.find(r => r[1] === 'RR1'), rr2 = t.find(r => r[1] === 'RR2');
  assert.equal(rr1[8], 'MAGASIN CENTRAL'); assert.equal(rr1[19], 'ATELIER TRAVAUX NEUFS BASE DE VIE CENTRALE'); assert.equal(rr1[22], 'MAGASIN CENTRAL'); assert.equal(rr1[21], '2026-11-03'); assert.match(rr1[13], /Rangé au magasin/);
  assert.equal(rr2[19], ''); assert.equal(rr2[22], '');
  assert.equal(M.versAmortissable(e, '2026', true).length, 2);   // en-tête + RR1
  assert.ok(M.versTableaux(e, '2026').inventaire[0].includes('Dernier motif'));
});
test('données du rapport : mouvements avec motif, ancien et nouvel emplacement ; non trouvés ; avancement', () => {
  let e = charge();
  e = M.deplacer(e, 'RR1', 'MAGASIN CENTRAL', 'Rangé au magasin', '2026-11-03T09:00:00Z', 'Correction');
  const r = M.rapportDonnees(e, '2026', { RR1: { par: 'x' } });
  const m = r.mouvements.find(x => x.inv === 'RR1');
  assert.equal(m.ancien, 'ATELIER TRAVAUX NEUFS BASE DE VIE CENTRALE'); assert.equal(m.nouveau, 'MAGASIN CENTRAL'); assert.equal(m.motif, 'Rangé au magasin'); assert.equal(m.photo, true);
  assert.equal(r.kpis.deplaces, 1); assert.equal(r.kpis.articles, Object.keys(e.articles).length);
  assert.ok(r.positions.length >= 2);
});

test('rapport : une photo d\'un article sans mouvement ni écart apparaît (« vu, photo seule ») au lieu de compter sans jamais s\'afficher', () => {
  const e = charge(); e.historique = e.historique.filter(h => M.invCle(h.inv) !== 'RR3');   // article sans aucune ligne d'historique (ex. importé avant la tenue de l'historique)
  assert.ok(!M.rapportDonnees(e, '2026', {}).mouvements.some(m => M.invCle(m.inv) === 'RR3'));
  const r = M.rapportDonnees(e, '2026', { RR3: { par: 'AGENT X', le: '2026-11-10T09:00:00Z' } });
  assert.equal(r.kpis.photos, 1); assert.equal(r.vusPhoto.length, 1); assert.equal(r.vusPhoto[0].par, 'AGENT X'); assert.equal(r.vusPhoto[0].date, '2026-11-10'); assert.equal(r.vusPhoto[0].vu, true);
  assert.equal(M.rapportDonnees(e, '2026', {}).vusPhoto.length, 0);
});

test('marquer trouvé un article photographié : ligne « Article retrouvé » à la date de la photo, il quitte la liste « photo seule »', () => {
  let e = charge(); e.historique = e.historique.filter(h => M.invCle(h.inv) !== 'RR3');
  const photos = { RR3: { par: 'FEKHAR Abdelmadjid', le: '2026-11-06T10:00:00Z' } };
  assert.equal(M.rapportDonnees(e, '2026', photos).vusPhoto.length, 1);
  const a = e.articles.RR3, n = M.marquerTrouve(e, a.inv, a.position, undefined, new Date(photos.RR3.le).toISOString());
  const h = n.historique[n.historique.length - 1]; assert.equal(h.source, 'Article retrouvé'); assert.equal(h.date.slice(0, 10), '2026-11-06'); assert.equal(n.articles.RR3.position, a.position);
  const r = M.rapportDonnees(n, '2026', photos);
  assert.equal(r.vusPhoto.length, 0); assert.ok(r.mouvements.some(m => m.inv === 'RR3' && m.trouve));
});

test('motif « Article créé » : affiché comme un article du fichier reçu (jamais « créé »), le texte technique reste en base', () => {
  assert.equal(M.libelleMotif('Article créé', 'Import écarts 2026'), 'Article du fichier des écarts 2026 (importé)');
  assert.equal(M.libelleMotif('Article créé', 'Import positions'), 'Article du fichier des positions (importé)');
  assert.equal(M.libelleMotif('Rangé au magasin', 'Correction'), 'Rangé au magasin');
  const e = M.appliquerImport(M.nouvelEtat(), [L('Z1', 'PC', 'BUREAU 1')], {}, { mode: 'ecarts', annee: 2026, date: '2026-11-01T08:00:00Z' }).etat;
  assert.equal(e.historique[0].motif, 'Article créé');                                  // la logique du programme s'appuie sur ce texte
  const r = M.rapportDonnees(e, '2026', {}); assert.ok(r.mouvements.every(m => !/créé/i.test(m.motif)));
  assert.ok(M.versTableaux(e, 2026).historique.slice(1).every(l => !/créé/i.test(l[5])));
});

test('rapport : un article trouvé sans ligne d\'historique est listé (sans auteur ni date) : la liste des retrouvés égale le nombre de trouvés', () => {
  let e = M.appliquerImport(M.nouvelEtat(), [L('T1', 'PC', 'B1'), L('T2', 'PC', 'B2'), L('T3', 'PC', 'B3')], {}, { mode: 'ecarts', annee: 2026, date: '2026-11-01T08:00:00Z' }).etat;
  e.articles.T1.nonTrouve = {}; e.articles.T2.nonTrouve = {}; e.historique = e.historique.filter(h => !['T1', 'T2'].includes(h.inv));   // T1, T2 levés sans trace ; T3 reste non trouvé
  const r = M.rapportDonnees(e, 2026, {});
  assert.equal(r.sansTrace.length, 2); assert.ok(r.sansTrace.every(x => x.trouve && x.sansTrace));
  const listes = r.mouvements.filter(x => x.trouve).length + r.vusPhoto.length + r.sansTrace.length;
  assert.equal(listes, r.kpis.trouves);
});
