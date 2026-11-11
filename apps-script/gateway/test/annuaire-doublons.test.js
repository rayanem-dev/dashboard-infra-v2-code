// Annuaire du portail : une même personne écrite de deux façons (site + BDDORGA) n'apparaît qu'une fois, avec tous ses contacts.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { window: {}, document: {} }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'js', 'annuaire.js'), 'utf8'), ctx);
const A = vm.runInContext('Annuaire', ctx);

test('ADNANE Abdelmoumen / ADNAN ABDEL MOUMEN : une seule fiche, téléphone + e-mail + ID', () => {
  const r = A.fusionnerDoublons([
    [3, 'ADNANE Abdelmoumen', '📞 0670484801', 'SERVICE CONSTRUCTION', 'ACOSCO'],
    [3, 'ADNAN ABDEL MOUMEN', '✉️ moumenadnane265@gmail.com | ID Sonatrach : soni00405', 'ING GENIE CIVIL', 'ACOSCO', 'B']]);
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0][1], 'ADNAN ABDEL MOUMEN'); assert.strictEqual(r[0][3], 'ING GENIE CIVIL');
  assert.ok(r[0][2].includes('0670484801') && r[0][2].includes('moumenadnane265@gmail.com') && r[0][2].includes('soni00405'));
});
test('pas de fusion : autre employeur, autre service, noms différents ; téléphone identique non doublé', () => {
  assert.strictEqual(A.fusionnerDoublons([[3, 'ADNANE Abdelmoumen', 'x', '', 'ACOSCO'], [3, 'ADNAN ABDEL MOUMEN', 'y', '', 'GTP']]).length, 2);
  assert.strictEqual(A.fusionnerDoublons([[3, 'ADNANE Abdelmoumen', 'x', '', 'ACOSCO'], [4, 'ADNAN ABDEL MOUMEN', 'y', '', 'ACOSCO']]).length, 2);
  assert.strictEqual(A.fusionnerDoublons([[3, 'BENALI Karim Amine', 'x', '', 'ACOSCO'], [3, 'MEZIANE Sofia Nour', 'y', '', 'ACOSCO']]).length, 2);
  const m = A.fusionnerDoublons([[3, 'ADNANE Abdelmoumen', '📞 0670484801', '', 'ACOSCO'], [3, 'ADNAN ABDEL MOUMEN', '📞 06 70 48 48 01', '', 'ACOSCO', 'B']]);
  assert.strictEqual(m.length, 1); assert.strictEqual(m[0][2].split(' | ').length, 1);
});
