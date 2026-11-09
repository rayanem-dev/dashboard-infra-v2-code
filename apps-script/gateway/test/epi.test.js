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
test('import de l\'ancienne liste « Veste en cuir » : matricule d\'abord, puis nom dans le désordre ; taille hors table refusée', () => {
  const users = [{ email: 'a@x', matricule: '92351X', nom: 'ARIES Yasser' }, { email: 'b@x', matricule: '58622D', nom: 'ARIGUE IMAD' }, { email: 'c@x', matricule: '', nom: 'BELHIRANE ABDELBARI' }, { email: 'd@x', matricule: '1', nom: 'FANTÔME', actif: '0' }];
  const r = Epi.rapprocher([{ matricule: '92351X', nom: 'x', taille: '42.0' }, { matricule: '', nom: 'Imad Arigue', taille: '40' }, { matricule: '000', nom: 'Belhirane Abdelbari', taille: '45' }, { matricule: '000', nom: 'Inconnu Total', taille: '42' }, { matricule: '1', nom: 'Fantôme', taille: '40' }], users);
  assert.deepEqual(r.associes.map(a => [a.email, a.taille]), [['a@x', '42'], ['b@x', '40']]);
  assert.deepEqual(r.inconnus.map(i => i.raison), ['Taille non reconnue (36 à 48 attendu)', 'Aucun compte correspondant', 'Aucun compte correspondant']);
});

test('deux références de taille : liste du service (EU · lettre) et mesure Parka (UK arrondi à la supérieure, lettre déduite)', () => {
  assert.equal(Epi.ukArrondi(40), 40); assert.equal(Epi.ukArrondi('43'), 44); assert.equal(Epi.ukArrondi(35), 36); assert.equal(Epi.ukArrondi(50), null); assert.equal(Epi.ukArrondi(''), null);
  assert.equal(Epi.lettreRef('2xl'), 'XXL'); assert.equal(Epi.lettreRef(' xl '), 'XL'); assert.equal(Epi.lettreRef('Z'), '');
  const us = [{ email: 'imad@x', nom: 'ARIGUE IMAD', matricule: '58622D' }, { email: 'sabri@x', nom: 'ZAOUAI BRAHIM SABRI', matricule: '58882W' }];
  const r = Epi.preparerRefs([
    { matricule: '58622D', nom: 'ARIGUE', genre: 'H', division: 'INFRA', service: 'ELCROMEC', modele: 'ADMIN', pointure: 41, eu1: 42, l1: 'L', p1: 'XL', eu2: 40 },
    { matricule: '58882W', nom: 'ZAOUAI', eu1: 50, l1: '3XL', p1: '3XL', eu2: 43 },
    { matricule: '99999X', nom: 'INCONNU', eu2: 42 }], us);
  assert.equal(r.associes.length, 2); assert.equal(r.inconnus.length, 1);
  const a = r.associes[0].champs; assert.deepEqual([a.ref1_eu, a.ref1_lettre, a.ref1_parka, a.ref2_eu, a.ref2_lettre], ['42', 'L', 'XL', '40', 'M']); assert.equal(r.associes[0].pointure, '41'); assert.equal(a.service_ref, 'ELCROMEC');
  const b = r.associes[1].champs; assert.equal(b.ref2_eu, '44'); assert.equal(b.ref2_lettre, 'XL'); assert.match(b.obs_ref, /43 arrondi à 44/);
  assert.equal(Epi.ecart(a), true); assert.equal(Epi.ecart(Object.assign({}, a, { choix: '2' })), false); assert.equal(Epi.ecart({ ref1_lettre: 'L', ref2_lettre: 'L' }), false); assert.equal(Epi.ecart({}), false);
  assert.deepEqual(Epi.choisirRef(a, 2).champs, { choix: '2', haut: 'M', veste_cuir: '40' }); assert.deepEqual(Epi.choisirRef(a, '1').champs, { choix: '1', haut: 'L', veste_cuir: '42' }); assert.ok(Epi.choisirRef({}, 1).erreur);
});

test('liste finale = référence unique : pointure et veste (parka UK) alignées, haut conservé, aucune autre référence', () => {
  const us = [{ email: 'a@x', nom: 'ZARROUK SID AHMED', matricule: '05224W' }, { email: 'b@x', nom: 'SAIDI MOHAMED', matricule: '14627F' }];
  const r = Epi.preparerRefs([
    { matricule: '05224W', nom: 'ZARROUK SID AHMED', pointure: 43, eu1: 48, l1: '2XL', parka: 48, genre: 'H', service: 'ORD' },
    { matricule: '14627F', nom: 'SAIDI', pointure: 44, eu1: 54, l1: '3XL', parka: 43 },
    { matricule: '92351X', nom: 'ARIES Yasser', parka: 42 }], us, 'finale');
  assert.equal(r.associes.length, 2); assert.equal(r.inconnus.length, 1);
  const a = r.associes[0]; assert.deepEqual(a.appliquer, { chaussures: '43', veste_cuir: '48' }); assert.ok(!('haut' in a.appliquer));
  assert.deepEqual([a.champs.ref1_eu, a.champs.ref1_lettre, a.champs.ref1_parka, a.champs.ref2_eu, a.champs.choix], ['48', 'XXL', '48', '', '']);
  assert.equal(r.associes[1].appliquer.veste_cuir, '44'); assert.match(r.associes[1].champs.obs_ref, /43 arrondi à 44/);
  assert.equal(Epi.ecart(Object.assign({}, a.champs)), false);
});
