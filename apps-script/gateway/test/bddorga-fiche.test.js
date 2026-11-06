const test = require('node:test'); const assert = require('node:assert');
const BddFiche = require('../BddorgaFiche.gs');
const Annuaire = require('../Annuaire.gs');
const v = [['Nom','Matricule','Service','Fonction','Dependance','E-Mail','NIN','Rôle','Autre'],['DUPONT Jean','123','Travaux','Chef','SONATRACH','jean@x.dz','123456789012345678','agent','bonus']];
test('colonnes : toutes les colonnes titrées, avec leur clé', () => {
  const c = Annuaire.colonnes(v); const cols = BddFiche.colonnes(v, c);
  assert.strictEqual(cols.length, 9);
  assert.strictEqual(cols.find((x) => x.titre === 'Autre').col, 9);
  assert.strictEqual(cols.find((x) => x.cle === 'email').col, 6);
});
test('valeursDe et plan', () => {
  const c = Annuaire.colonnes(v); const cols = BddFiche.colonnes(v, c);
  assert.strictEqual(BddFiche.valeursDe(v, 2, cols)[9], 'bonus');
  assert.deepStrictEqual(BddFiche.plan({ 9: 'x' }, cols).ecritures, [{ col: 9, valeur: 'x' }]);
  assert.ok(BddFiche.plan({ 1: '' }, cols).erreur);
  assert.ok(BddFiche.plan({ 7: '123' }, cols).erreur);
  assert.ok(BddFiche.plan({ 6: 'pas-un-mail' }, cols).erreur);
  assert.ok(BddFiche.plan({ 9: '=HYPERLINK()' }, cols).erreur);
  assert.ok(BddFiche.plan({ 99: 'x' }, cols).erreur);
});
