const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path');
const A = require('../../../js/arrets-cpm.js');
global.Arrets = require('../ArretsCpm.gs');
const Rapports = require('../Rapports.gs');
const d = (s) => A.lireDate(s);
const base = { ods: d('01/01/2026'), aujourdhui: d('01/07/2026') };

test('joursDe : jours, « 15 j », « 2 mois » = 60 (comme la feuille)', () => {
  assert.strictEqual(A.joursDe(45), 45);
  assert.strictEqual(A.joursDe('15 j'), 15);
  assert.strictEqual(A.joursDe('2 mois'), 60);
  assert.strictEqual(A.joursDe(''), 0);
});
test('échéance de la feuille (déjà prolongée) : jamais rallongée une seconde fois', () => {
  const r = A.analyser(Object.assign({ echeance: d('30/01/2027'), inclus: true, arrets: [{ arret: d('01/03/2026'), reprise: d('31/03/2026') }], prolongs: [], fins: [] }, base));
  assert.strictEqual(r.joursArret, 30);
  assert.strictEqual(r.finEffective.getTime(), d('30/01/2027').getTime());
  assert.strictEqual(r.finInitiale.getTime(), d('31/12/2026').getTime());
  assert.strictEqual(r.joursRestants, 213);
});
test('échéance calculée (non incluse) : arrêts et prolongations s ajoutent', () => {
  const r = A.analyser(Object.assign({ echeance: d('31/12/2026'), inclus: false, arrets: [{ arret: d('01/03/2026'), reprise: d('31/03/2026') }], prolongs: ['15 j'], fins: [] }, base));
  assert.strictEqual(r.finEffective.getTime(), d('14/02/2027').getTime());
  assert.strictEqual(r.joursProlonges, 15);
});
test('« Fin après prolongation » plus tardive l emporte', () => {
  const r = A.analyser(Object.assign({ echeance: d('31/12/2026'), inclus: true, arrets: [], prolongs: [], fins: [d('30/06/2027')] }, base));
  assert.strictEqual(r.finEffective.getTime(), d('30/06/2027').getTime());
});
test('arrêt sans reprise : délai figé à la date d arrêt, mention « Arrêté depuis »', () => {
  const r = A.analyser(Object.assign({ echeance: d('31/12/2026'), inclus: true, arrets: [{ arret: d('01/04/2026') }], prolongs: [], fins: [] }, base));
  assert.strictEqual(r.enArret, true);
  assert.strictEqual(r.pctDelai, Math.round((90 / 364) * 100));
  assert.strictEqual(r.joursRestants, 274);
  assert.match(A.mention(r), /Arrêté depuis le 01\/04\/2026/);
});
test('sans arrêt : calcul d origine', () => {
  const r = A.analyser(Object.assign({ echeance: d('31/12/2026'), inclus: true, arrets: [], prolongs: [], fins: [] }, base));
  assert.strictEqual(r.pctDelai, Math.round((181 / 364) * 100));
  assert.strictEqual(r.joursRestants, 183);
  assert.strictEqual(A.mention(r), '');
});
test('le tableau des chantiers lit l échéance de la feuille sans la rallonger', () => {
  const enr = { ordre: ['a'], dossiers: { a: { statut: 'En exécution', n_contrat: 'C1', date_ods: '01/01/2026', echeance: '30/01/2027', intitule: 'X', arret1: '01/03/2026', reprise1: '31/03/2026' } } };
  const t = Rapports.tableau([{ id: 'c1', actif: '1', contrat: 'C1', nom: 'X' }], enr, [], '2026-07-01');
  assert.strictEqual(t[0].echeance, '2027-01-30');
  assert.strictEqual(t[0].jours_restants, 213);
  assert.match(t[0].delai_arret, /30 j d'arrêt/);
});
test('la copie gateway est identique au fichier du site', () => {
  const m = (f) => { const s = fs.readFileSync(path.join(__dirname, f), 'utf8'); return s.slice(s.indexOf('// <<arrets'), s.indexOf('// arrets>>')); };
  assert.strictEqual(m('../ArretsCpm.gs'), m('../../../js/arrets-cpm.js'));
});
