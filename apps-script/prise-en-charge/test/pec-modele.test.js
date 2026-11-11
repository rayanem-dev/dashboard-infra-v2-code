// Nouveau modèle « Demande de Prise en Charge » (Division Moyens Généraux, 11/11/2026) : cases cochées et colonne SH / sous-traitant.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../Code.js');

test('cases : l\'hébergement coche « complète », la restauration seule coche « Uniquement Restauration »', () => {
  assert.deepStrictEqual(P.pecChoixCases_(true, true), { complete: true, restauration: false });
  assert.deepStrictEqual(P.pecChoixCases_(true, false), { complete: true, restauration: false });
  assert.deepStrictEqual(P.pecChoixCases_(false, true), { complete: false, restauration: true });
  assert.deepStrictEqual(P.pecChoixCases_(false, false), { complete: false, restauration: false });
});
test('SH ou sous-traitant', () => {
  ['SONATRACH', 'Sonatrach DP RNS', 'SH', 'sh'].forEach(x => assert.ok(P.pecEstSh_(x), x));
  ['ACOSCO', 'ETB ZATOUT ABDENACER', 'SHAREK', ''].forEach(x => assert.ok(!P.pecEstSh_(x), x));
});
