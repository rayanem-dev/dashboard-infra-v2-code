const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path');
const A = require('../../../js/arrets-cpm.js');
global.Arrets = require('../ArretsCpm.gs');
const Rapports = require('../Rapports.gs');
const d = (s) => A.lireDate(s);
const base = { echeance: d('31/12/2026'), ods: d('01/01/2026'), aujourdhui: d('01/07/2026') };

test('lireDuree : jours par défaut, mois accepté', () => {
  assert.deepStrictEqual(A.lireDuree('45'), { jours: 45 });
  assert.deepStrictEqual(A.lireDuree('45 jours'), { jours: 45 });
  assert.deepStrictEqual(A.lireDuree('2 mois'), { mois: 2 });
  assert.strictEqual(A.lireDuree(''), null);
  assert.strictEqual(A.lireDuree('abc'), null);
});
test('sans arrêt : calcul inchangé', () => {
  const r = A.analyser(Object.assign({ arrets: [] }, base));
  assert.strictEqual(r.joursArret, 0);
  assert.strictEqual(r.finEffective.getTime(), base.echeance.getTime());
  assert.strictEqual(r.pctDelai, Math.round((181 / 364) * 100));
  assert.strictEqual(r.joursRestants, 183);
});
test('arrêt + date de reprise : fin repoussée, délai non consommé pendant l arrêt', () => {
  const r = A.analyser(Object.assign({ arrets: [{ arret: d('01/03/2026'), reprise: d('31/03/2026') }] }, base));
  assert.strictEqual(r.joursArret, 30);
  assert.strictEqual(r.finEffective.getTime(), d('30/01/2027').getTime());
  assert.strictEqual(r.pctDelai, Math.round(((181 - 30) / 364) * 100));
  assert.strictEqual(r.joursRestants, 183 + 30);
});
test('arrêt + durée en jours : la reprise se calcule', () => {
  const r = A.analyser(Object.assign({ arrets: [{ arret: d('01/03/2026'), duree: '30' }] }, base));
  assert.strictEqual(r.arrets[0].reprise.getTime(), d('31/03/2026').getTime());
  assert.strictEqual(r.joursArret, 30);
});
test('durée en mois convertie en mois calendaires', () => {
  const r = A.analyser(Object.assign({ arrets: [{ arret: d('15/01/2026'), duree: '2 mois' }] }, base));
  assert.strictEqual(r.arrets[0].reprise.getTime(), d('15/03/2026').getTime());
  assert.strictEqual(r.joursArret, 59);
});
test('arrêt en cours : jours comptés jusqu à aujourd hui', () => {
  const r = A.analyser(Object.assign({ arrets: [{ arret: d('01/06/2026') }] }, base));
  assert.strictEqual(r.enArret, true);
  assert.strictEqual(r.joursArret, 30);
  assert.strictEqual(r.arretDepuis.getTime(), d('01/06/2026').getTime());
});
test('deux arrêts cumulés ; fin du fichier prioritaire', () => {
  const arrets = [{ arret: d('01/03/2026'), reprise: d('11/03/2026') }, { arret: d('01/04/2026'), reprise: d('21/04/2026') }];
  assert.strictEqual(A.analyser(Object.assign({ arrets }, base)).joursArret, 30);
  arrets[0].fin = d('15/02/2027');
  assert.strictEqual(A.analyser(Object.assign({ arrets }, base)).finEffective.getTime(), d('15/02/2027').getTime());
});
test('arrêt futur : non décompté pour le délai écoulé mais la fin est repoussée', () => {
  const r = A.analyser(Object.assign({ arrets: [{ arret: d('01/09/2026'), reprise: d('01/10/2026') }] }, base));
  assert.strictEqual(r.joursArretEcoules, 0);
  assert.strictEqual(r.joursArret, 30);
});
test('le tableau des chantiers tient compte de l arrêt', () => {
  const enr = { ordre: ['a'], dossiers: { a: { statut: 'En exécution', n_contrat: 'C1', date_ods: '01/01/2026', echeance: '31/12/2026', intitule: 'X', arret1: '01/03/2026', reprise1: '31/03/2026' } } };
  const t = Rapports.tableau([{ id: 'c1', actif: '1', contrat: 'C1', nom: 'X' }], enr, [], '2026-07-01');
  assert.strictEqual(t[0].jours_restants, 213);
  assert.strictEqual(t[0].echeance, '2027-01-30');
  assert.match(t[0].delai_arret, /30 j/);
});
test('la copie gateway est identique au fichier du site', () => {
  const m = (f) => { const s = fs.readFileSync(path.join(__dirname, f), 'utf8'); return s.slice(s.indexOf('// <<arrets'), s.indexOf('// arrets>>')); };
  assert.strictEqual(m('../ArretsCpm.gs'), m('../../../js/arrets-cpm.js'));
});
