// Dotation EPI et vestes en cuir : validation des tailles, dossier complet, récapitulatif, portée, import de l'ancienne liste.
const test = require('node:test'), assert = require('node:assert');
const Epi = require('../Epi.gs');

test('tailles valides : lettres, numérique, pointure, gants ; une valeur vide efface', () => {
  const r = Epi.valider({ haut: 'xl', pantalon: '44', jambe: '82', chaussures: '43', gants: 'm', veste_cuir: '42', remarque: ' combinaison  M ' });
  assert.deepEqual(r.champs, { haut: 'XL', pantalon: '44', jambe: '82', chaussures: '43', gants: 'M', veste_cuir: '42', remarque: 'combinaison M' });
  assert.deepEqual(Epi.valider({ haut: '', pantalon: '' }).champs, { haut: '', pantalon: '' });
  assert.equal(Epi.valider({ haut: '42' }).champs.haut, '42'); assert.equal(Epi.valider({ gants: '9' }).champs.gants, '9');
});
test('tailles refusées avec un message clair', () => {
  assert.match(Epi.valider({ haut: 'XXXXL' }).erreur, /Taille du haut/); assert.match(Epi.valider({ pantalon: 'abc' }).erreur, /Pantalon/); assert.match(Epi.valider({ chaussures: '70' }).erreur, /Pointure/);
  assert.match(Epi.valider({ gants: 'Z' }).erreur, /Gants/); assert.match(Epi.valider({ veste_cuir: '41' }).erreur, /36 à 48/); assert.match(Epi.valider({ jambe: '10' }).erreur, /jambe/);
});
test('tour de tête : seulement avec un bonnet ou un sous-casque', () => {
  assert.deepEqual(Epi.valider({ bonnet: '1', tete: '58' }).champs, { bonnet: '1', tete: '58' });
  assert.match(Epi.valider({ bonnet: '', tete: '58' }).erreur, /bonnet|sous-casque/);
  assert.equal(Epi.valider({ bonnet: '' }).champs.tete, '');                      // plus de bonnet : le tour de tête est effacé
  assert.match(Epi.valider({ bonnet: '1', tete: '20' }).erreur, /Tour de tête/);
});
test('dossier complet : haut, pantalon, pointure, gants ; la tête seulement si bonnet ; la veste en cuir est facultative', () => {
  assert.deepEqual(Epi.manquants({}), ['haut', 'pantalon', 'chaussures', 'gants']);
  assert.deepEqual(Epi.manquants({ haut: 'M', pantalon: '42', chaussures: '43', gants: 'L' }), []);
  assert.deepEqual(Epi.manquants({ haut: 'M', pantalon: '42', chaussures: '43', gants: 'L', bonnet: '1' }), ['tête']);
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
