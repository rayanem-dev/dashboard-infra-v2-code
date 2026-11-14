// Pastilles des employeurs : couleur de la configuration sinon couleur automatique stable ; SONATRACH et vide sans pastille.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { window: { EMPLOYEURS: { ACOSCO: { fond: '#D9D2E9', texte: '#4A3B6B' } } }, document: {} }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'js', 'employeurs.js'), 'utf8'), ctx);
const E = ctx.window.Employeur;

test('configuré : sa couleur ; sinon automatique, stable, valide en hexadécimal ; deux employeurs ont des couleurs différentes', () => {
  assert.equal(E.style('acosco').fond, '#D9D2E9');
  const a = E.style('SETER SUD'), b = E.style(' seter sud '), c = E.style('GLOBI CORP OUARGLA');
  assert.deepEqual(a, b); assert.match(a.fond, /^#[0-9a-f]{6}$/); assert.match(a.texte, /^#[0-9a-f]{6}$/); assert.notDeepEqual(a, c);
});
test('SONATRACH, SH et employeur vide : aucune pastille', () => {
  ['SONATRACH', 'Sonatrach DP', 'SH', '', null, undefined].forEach(x => assert.equal(E.style(x), null, String(x)));
});
