// Dotation EPI et vestes en cuir : validation des tailles, dossier complet, récapitulatif, portée, import de l'ancienne liste.
const test = require('node:test'), assert = require('node:assert');
const Epi = require('../Epi.gs');

test('tailles valides : lettres, numérique, pointure ; jambe et gants ne sont plus demandés ; une valeur vide efface', () => {
  const r = Epi.valider({ haut: 'xl', pantalon: '44', jambe: '82', chaussures: '43', gants: 'm', veste_cuir: '42', remarque: ' combinaison  M ' });
  assert.deepEqual(r.champs, { haut: 'XL', pantalon: '44', chaussures: '43', veste_cuir: '42', remarque: 'combinaison M' });
  assert.deepEqual(Epi.valider({ haut: '', pantalon: '' }).champs, { haut: '', pantalon: '' });
  assert.equal(Epi.valider({ haut: '42' }).champs.haut, '42');
});
test('tailles refusées avec un message clair', () => {
  assert.match(Epi.valider({ haut: 'XXXXL' }).erreur, /Taille du haut/); assert.match(Epi.valider({ pantalon: 'abc' }).erreur, /Pantalon/); assert.match(Epi.valider({ chaussures: '70' }).erreur, /Pointure/);
  assert.match(Epi.valider({ veste_cuir: '41' }).erreur, /36 à 48/);
});
test('tour de tête : seulement avec un bonnet ou un sous-casque', () => {
  assert.deepEqual(Epi.valider({ bonnet: '1', tete: '58' }).champs, { bonnet: '1', tete: '58' });
  assert.match(Epi.valider({ bonnet: '', tete: '58' }).erreur, /bonnet|sous-casque/);
  assert.equal(Epi.valider({ bonnet: '' }).champs.tete, '');                      // plus de bonnet : le tour de tête est effacé
  assert.match(Epi.valider({ bonnet: '1', tete: '20' }).erreur, /Tour de tête/);
});
test('dossier complet : haut, pantalon, pointure ; la tête seulement si bonnet ; la veste en cuir est facultative', () => {
  assert.deepEqual(Epi.manquants({}), ['haut', 'pantalon', 'chaussures']);
  assert.deepEqual(Epi.manquants({ haut: 'M', pantalon: '42', chaussures: '43' }), []);
  assert.deepEqual(Epi.manquants({ haut: 'M', pantalon: '42', chaussures: '43', bonnet: '1' }), ['tête']);
});
test('table de correspondance : lettre ↔ taille UK', () => {
  assert.equal(Epi.ukDe('m'), 40); assert.equal(Epi.ukDe('3XL'), 48); assert.equal(Epi.ukDe('4XL'), null); assert.equal(Epi.lettreDe(44), 'XL'); assert.equal(Epi.lettreDe('35'), null);
});
test('récapitulatif à commander : pièces par article et par taille', () => {
  const l = [{ haut: 'L', pantalon: '44', chaussures: '43', gants: 'M', veste_cuir: '42' }, { haut: 'L', pantalon: '46', chaussures: '43', gants: 'L', bonnet: '1', tete: '57' }, { haut: 'M' }];
  const r = Epi.recap(l);
  assert.deepEqual(r.articles.haut, { L: 2, M: 1 }); assert.deepEqual(r.articles.chaussures, { 43: 2 }); assert.deepEqual(r.articles.tete, { 57: 1 }); assert.deepEqual(r.articles.veste_cuir, { 42: 1 });
  assert.equal(r.agents, 3); assert.equal(r.complets, 2); assert.equal(r.incomplets, 1);
});
test('portée : soi-même ; niveau 2 = son service ; niveau 3 = tout le monde', () => {
  const moi = { email: 'a@x', service: 'Service  Construction' }, x = { email: 'b@x', service: 'service construction' }, y = { email: 'c@x', service: 'Maintenance' };
  assert.ok(Epi.portee(1, moi, moi)); assert.ok(!Epi.portee(1, moi, x));
  assert.ok(Epi.portee(2, moi, x)); assert.ok(!Epi.portee(2, moi, y)); assert.ok(Epi.portee(3, moi, y)); assert.ok(!Epi.portee(2, { email: 'a@x', service: '' }, { email: 'b@x', service: '' }));
});
test('liste finale : haut = lettre, pantalon = même taille en chiffre, pointure, veste = UK de la lettre parka ; anciennes colonnes vidées', () => {
  const us = [{ email: 'a@x', nom: 'ARIGUE IMAD', matricule: '58622D' }, { email: 'b@x', nom: 'BOUCHELAGHEM NEDJM EDDINE', matricule: '71756G' }, { email: 'c@x', nom: 'SAHEB ABD ERRAOUF', matricule: '78601M' }];
  const r = Epi.preparerListe([
    { matricule: '58622D', nom: 'ARIGUE IMAD', genre: 'H', division: 'INFRA', service: 'ELCROMEC', modele: 'ADMIN', pointure: 41, eu: 42, lettre: 'L', parka: 'XL' },
    { matricule: '71756G', nom: 'BOUCHELAGHEM  NEDJM EDDINE', pointure: 43, eu: 46, lettre: 'XL ', parka: 'L' },
    { matricule: '78601M', nom: 'SAHEB  Abd Erraouf', pointure: 42, eu: 50, lettre: '2XL', parka: '' },
    { matricule: '18018V', nom: 'KHERFI MOHAMMED ELWAHID', pointure: 42, eu: 46, lettre: 'XL', parka: 'XL' }], us);
  assert.equal(r.associes.length, 3); assert.deepEqual(r.inconnus.map(x => x.matricule), ['18018V']);
  const a = r.associes[0].champs; assert.deepEqual([a.haut, a.pantalon, a.chaussures, a.veste_cuir, a.ref1_eu], ['L', '42', '41', '44', '42']);
  assert.equal(a.service_ref, 'ELCROMEC'); assert.equal(a.gants, ''); assert.equal(a.jambe, ''); assert.equal(a.ref2_eu, ''); assert.equal(a.choix, '');
  const b = r.associes[1].champs; assert.deepEqual([b.haut, b.veste_cuir], ['XL', '42']);                    // lettre nettoyée ; parka L = UK 42
  const c = r.associes[2].champs; assert.deepEqual([c.haut, c.pantalon, c.veste_cuir], ['XXL', '50', '']);   // « 2XL » du fichier = XXL ; pas de parka : veste vide
  assert.equal(r.anomalies.length, 0);
  const bad = Epi.preparerListe([{ matricule: '58622D', nom: 'X', pointure: 70, eu: 99, lettre: 'ZZ', parka: 'Q' }], us);
  assert.equal(bad.associes[0].champs.haut, ''); assert.equal(bad.associes[0].champs.chaussures, ''); assert.equal(bad.anomalies[0].anomalies.length, 4);
});
