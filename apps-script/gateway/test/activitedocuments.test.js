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

test('partie passerelle : lecture du journal, extrait du jour, période (maquettes Google)', () => {
  const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
  const lignes = [['2026-11-05 10:00', 'pec', 'a@x.dz', 'p'], ['2026-11-05 11:00', 'document_genere', 'requete-transport', 'R | par: KHELIFI Amine'], ['2026-11-05 12:00', 'connexion', 'a@x.dz', '']];
  const sh = { getLastRow: () => lignes.length + 1, getRange: (r, c, n) => ({ getValues: () => lignes.slice(r - 2, r - 2 + n) }) };
  const mem = {}; const ctx = { module: undefined, prop_: () => 'DB', SpreadsheetApp: { openById: () => ({ getSheetByName: () => sh }) }, Utilities: { formatDate: d => d }, CacheService: { getScriptCache: () => ({ get: k => mem[k] || null, put: (k, v) => { mem[k] = v; } }) },
    Store: { table: () => [{ email: 'a@x.dz', nom: 'ALPHA Amine' }], journal() {} }, Annuaire: { nomAffichable: n => n }, Dates: { today: () => '2026-11-05', isDate: s => /^\d{4}-\d{2}-\d{2}$/.test(s || ''), addDays: (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }, diffDays: (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) },
    Auth: { userFromToken: () => ({ email: 'a@x.dz', role: 'agent' }) }, statsInterne_: () => true, badgesPortee_: () => null, rapportsLus_: () => [{ date: '2026-11-05', auteur_email: 'a@x.dz' }], Object, JSON, Error, String };
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'ActiviteDocuments.gs'), 'utf8'), ctx);
  const e = JSON.parse(JSON.stringify(vm.runInContext("activiteExtraitJour_('2026-11-05')", ctx)));
  assert.strictEqual(e.total, 2); assert.deepStrictEqual(e.personnes.map(p => p.nom).sort(), ['ALPHA Amine', 'KHELIFI Amine']);
  const r = JSON.parse(JSON.stringify(vm.runInContext("activiteDocumentsLire_({ du: '2026-11-01', au: '2026-11-05' })", ctx)));
  assert.strictEqual(r.jours[0].total, 3); assert.strictEqual(r.complet, true);   // pec + requête générée + rapport
  ctx.statsInterne_ = () => false; assert.throws(() => vm.runInContext("activiteDocumentsLire_({})", ctx), /Réservé/);
});
