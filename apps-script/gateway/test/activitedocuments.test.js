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

test('applications séparées : comptées au nom de l\'application (la personne n\'est pas connue)', () => {
  const r = A.agreger([{ date: '2026-11-05', action: 'diffusion_externe', email: 'requete-transport', detail: 'Requête Transport - x → s@x.dz' }], {}, '2026-11-01', '2026-11-30');
  assert.strictEqual(r.jours[0].personnes[0].nom, 'Requête de transport (appli séparée, personne inconnue)'); assert.strictEqual(r.types['Envoi depuis une application séparée'], 1);
});
