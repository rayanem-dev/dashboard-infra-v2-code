// Prise en charge : documents et type (hébergement / restauration) habituels de chaque entreprise, retenus d'une demande à l'autre.
const test = require('node:test'), assert = require('node:assert'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const props = {}, ctx = { console, Logger: { log() {} }, PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; } }) } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'LecturePEC.gs'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Code.js'), 'utf8'), ctx);
const E = (code, ...a) => { ctx.__a = a; return vm.runInContext(code + '(...__a)', ctx); };
const P = '53.INFRA.25 - ETB ZAATOUT ABDENACER - Terrassement';

test('habitudes : documents et type retenus pour l\'entreprise, retrouvés pour un autre contrat de la même entreprise', () => {
  E('retenirHabitudes_', P, { genererPEC: true, genererAuto: false, hebergement: true, restauration: false });
  const h = JSON.parse(JSON.stringify(E('habitudesParEntreprise_')));
  assert.deepEqual(Object.values(h)[0], { pec: true, auto: false, heb: true, rest: false });
  assert.deepEqual(Object.keys(h), ['etb zaatout abdenacer']);   // clé = entreprise, pas le contrat
});
test('habitudes : la dernière demande remplace la précédente ; une demande sans document ou sans hébergement ni restauration n\'est pas retenue', () => {
  E('retenirHabitudes_', P, { genererPEC: true, genererAuto: true, hebergement: true, restauration: true });
  assert.deepEqual(Object.values(JSON.parse(JSON.stringify(E('habitudesParEntreprise_'))))[0], { pec: true, auto: true, heb: true, rest: true });
  E('retenirHabitudes_', P, { genererPEC: false, genererAuto: false });
  E('retenirHabitudes_', P, { genererPEC: true, genererAuto: false, hebergement: false, restauration: false });
  assert.deepEqual(Object.values(JSON.parse(JSON.stringify(E('habitudesParEntreprise_'))))[0], { pec: true, auto: true, heb: true, rest: true });
  E('retenirHabitudes_', P, { genererPEC: false, genererAuto: true });
  assert.deepEqual(Object.values(JSON.parse(JSON.stringify(E('habitudesParEntreprise_'))))[0], { pec: false, auto: true, heb: false, rest: false });
});
