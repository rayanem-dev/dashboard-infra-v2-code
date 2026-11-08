const test = require('node:test'); const assert = require('node:assert');
const A = require('../AnnuaireEntreprises.gs');
test('clés : forme juridique et ponctuation ignorées, numéros comparés sur 9 chiffres', () => {
  assert.strictEqual(A.cle('SARL G.M.S.'), A.cle('gms'));
  assert.strictEqual(A.cleTel('+213 660 93 27 34'), A.cleTel('0660932734'));
  assert.deepStrictEqual(A.numeros('0660 93 27 34/35'), ['0660 93 27 34', '0660932735']);
  assert.deepStrictEqual(A.numeros('— / ?'), []);
});
test('fusion CPM + vivier : une seule fiche, numéros sans doublon, rien sans contact', () => {
  const r = A.fusionner([
    { origine: 'cpm', nom: 'SARL GMS', tels: ['0660932734', ''], mails: ['sarlgms@gmail.com'], contrat: '59.TECH.26', adresse: 'Cité 19 Mars, Ouargla' },
    { origine: 'vivier', nom: 'GMS', tels: ['+213 660 93 27 34', '029 79 48 05'], mails: [], activite: 'Maintenance' },
    { origine: 'vivier', nom: 'Sans contact', tels: [], mails: [] }]);
  assert.strictEqual(r.length, 1); assert.deepStrictEqual(r[0].tels, ['0660932734', '029 79 48 05']); assert.strictEqual(r[0].nom, 'SARL GMS');
  const f = A.versFiches(r, []); assert.strictEqual(f.length, 1); assert.match(f[0].groupe, /sous contrat/); assert.match(f[0].poste, /59\.TECH\.26/); assert.match(f[0].details, /📞 0660932734 \/ 029 79 48 05/);
});
test('déjà dans l\'annuaire : entreprise non répétée si tous ses numéros y figurent', () => {
  const r = A.fusionner([{ origine: 'vivier', nom: 'ETS MESSAI', tels: ['0670 77 97 92'], mails: [] }]);
  assert.strictEqual(A.versFiches(r, [A.cleTel('0670779792')]).length, 0);
  assert.strictEqual(A.versFiches(r, []).length, 1);
});
