// node --test apps-script/gateway/test/activitedocuments.test.js — qui a établi quoi, jour par jour.
const test = require('node:test');
const assert = require('node:assert');
const A = require('../ActiviteDocuments.gs');
test('agrégation par jour et par personne, échecs et actions étrangères écartés, bornes respectées', () => {
  const L = [{ date: '2026-11-05', action: 'pec', email: 'A@x.dz', detail: '53.INFRA.25 - ETB' }, { date: '2026-11-05', action: 'pec', email: 'a@x.dz', detail: 'X (échec)' }, { date: '2026-11-05', action: 'titre_conge', email: 'a@x.dz', detail: '' },
    { date: '2026-11-05', action: 'rapport', email: 'b@x.dz', detail: '' }, { date: '2026-11-05', action: 'connexion', email: 'b@x.dz', detail: '' }, { date: '2026-11-04', action: 'document_imprime', email: 'b@x.dz', detail: 'Décharge de matériel' }, { date: '2026-10-01', action: 'pec', email: 'a@x.dz', detail: '' }];
  const r = A.agreger(L, { 'a@x.dz': 'ALPHA Amine', 'b@x.dz': 'BETA Sofia' }, '2026-11-01', '2026-11-30');
  assert.deepStrictEqual(r.jours.map(j => j.date), ['2026-11-05', '2026-11-04']);
  const j = r.jours[0]; assert.strictEqual(j.total, 3); assert.deepStrictEqual(j.personnes.map(p => [p.nom, p.total]), [['ALPHA Amine', 2], ['BETA Sofia', 1]]);
  assert.deepStrictEqual(j.personnes[0].types, { 'Prise en charge / autorisation d\'accès': 1, 'Titre de congé': 1 });
  assert.strictEqual(r.types['Rapport journalier'], 1);
});

test('documents générés par une application séparée : comptés au nom de la personne, extrait du jour sans rapports ni envois', () => {
  const L = [{ date: '2026-11-05', action: 'document_genere', email: 'requete-transport', detail: 'Requête Transport - R.pdf | par: KHELIFI Amine' }, { date: '2026-11-05', action: 'document_genere', email: 'requete-transport', detail: 'x | par: khelifi amine' },
    { date: '2026-11-05', action: 'pec', email: 'a@x.dz', detail: 'p' }, { date: '2026-11-05', action: 'rapport', email: 'a@x.dz', detail: '' }, { date: '2026-11-05', action: 'diffusion', email: 'a@x.dz', detail: 'x' }];
  const r = A.agreger(L, { 'a@x.dz': 'ALPHA' }, '2026-11-01', '2026-11-30');
  assert.deepStrictEqual(r.jours[0].personnes.map(p => [p.nom, p.total]), [['KHELIFI Amine', 2], ['ALPHA', 3]].sort((a, b) => b[1] - a[1]));
  const e = A.extrait(L, { 'a@x.dz': 'ALPHA' }, '2026-11-05');
  assert.strictEqual(e.total, 3); assert.deepStrictEqual(e.personnes.map(p => p.nom), ['KHELIFI Amine', 'ALPHA']); assert.strictEqual(e.personnes[0].types['Requête de transport générée'], 2);
});
