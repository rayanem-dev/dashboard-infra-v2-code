const test = require('node:test'), assert = require('node:assert');
const Pause = require('../Pause.gs');
const ON = { actif: true, message: 'x' }, OFF = { actif: false };

test('hors pause : tout passe', () => {
  ['menu', 'login', 'pause_changer', 'envoi_externe'].forEach(a => assert.strictEqual(Pause.decider(OFF, a, a === 'menu', false), 'ok'));
  assert.strictEqual(Pause.decider(null, 'menu', true, false), 'ok');
});
test('en pause : un non-administrateur est refusé, un administrateur passe', () => {
  assert.strictEqual(Pause.decider(ON, 'menu', true, false), 'pause');
  assert.strictEqual(Pause.decider(ON, 'rapports_chantier_maj', true, false), 'pause');
  assert.strictEqual(Pause.decider(ON, 'menu', true, true), 'ok');
  assert.strictEqual(Pause.decider(ON, 'pause_changer', true, true), 'ok');
  assert.strictEqual(Pause.decider(ON, 'pause_changer', true, false), 'pause');
});
test('en pause : sans connexion tout est refusé sauf l\'état et les étapes de connexion (contrôlées ensuite)', () => {
  assert.strictEqual(Pause.decider(ON, 'pause_etat', false, false), 'ok');
  assert.strictEqual(Pause.decider(ON, 'liste', false, false), 'verifier_apres');   // la recherche de nom reste ouverte : un administrateur ne peut pas se connecter sans elle
  assert.strictEqual(Pause.decider(ON, 'annuaire_personnes', false, false), 'pause');
  ['login', 'activer', 'reprendre', 'demanderCode', 'logout'].forEach(a => assert.strictEqual(Pause.decider(ON, a, false, false), 'verifier_apres'));
});
test('en pause : les applications séparées (clé partagée, sans session) sont refusées, y compris pour lire l\'adresse du secrétariat', () => {
  assert.strictEqual(Pause.decider(ON, 'envoi_externe', false, false), 'pause');
  assert.strictEqual(Pause.decider(ON, 'envoi_externe', true, true), 'pause');
  assert.strictEqual(Pause.decider(ON, 'envoi_externe_destinataire', false, false), 'pause');
  assert.strictEqual(Pause.decider(ON, 'envoi_externe_destinataire', true, true), 'pause');
  assert.strictEqual(Pause.decider(ON, 'envoi_externe_autorise', false, false), 'pause');
  assert.strictEqual(Pause.decider(ON, 'envoi_externe_autorise', true, true), 'pause');
  assert.strictEqual(Pause.decider(ON, 'envoi_externe_sortie', false, false), 'pause');
  assert.strictEqual(Pause.decider(ON, 'envoi_externe_sortie', true, true), 'pause');
});
test('état enregistré : lecture tolérante et message nettoyé', () => {
  assert.deepStrictEqual(Pause.lire(''), { actif: false, message: '', par: '', le: '' });
  assert.deepStrictEqual(Pause.lire('pas du json'), { actif: false, message: '', par: '', le: '' });
  const e = Pause.lire(JSON.stringify({ actif: true, message: '  En maintenance \n  ce soir ', par: 'a@b', le: '2026-11-17' }));
  assert.strictEqual(e.actif, true); assert.strictEqual(e.message, 'En maintenance ce soir');
  assert.strictEqual(Pause.nettoyerMessage(''), Pause.MESSAGE); assert.strictEqual(Pause.nettoyerMessage('x'.repeat(500)).length, 300);
});
