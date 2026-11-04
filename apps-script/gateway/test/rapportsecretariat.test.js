// node --test apps-script/gateway/test/rapportsecretariat.test.js
const test = require('node:test');
const assert = require('node:assert');
const S = require('../RapportSecretariat.gs'), Rapports = require('../Rapports.gs');

const E = ['date', 'prestataire', 'base', 'documents', 'nom', 'prenom', 'fonction', 'vehicule', 'immatriculation'];
const L = (d, p, docs, nom, im) => [d, p, 'BVC', docs, nom, 'X', 'f', im ? 'HILUX' : '', im || ''];
const pec = [E,
  L('2026-11-03 08:10', '80.INFRA.26 - ETS RADJAA LOCATION - Mosquée', 'PEC+Autorisation', 'A', '01307-316-30'), L('2026-11-03 08:10', '80.INFRA.26 - ETS RADJAA LOCATION - Mosquée', 'PEC+Autorisation', 'B', '00237-218-30'),
  L('2026-11-03 09:30', '80.INFRA.26 - ETS RADJAA LOCATION - Mosquée', 'PEC', 'C'), L('2026-11-03 10:00', '24.INFRA.25 - ENCC SPA UNITE HAMIZ - Piscine', 'PEC', 'D'),
  L('2026-11-02 10:00', '24.INFRA.25 - ENCC SPA UNITE HAMIZ - Piscine', 'PEC', 'hier'), L('2026-11-03 11:00', '57.INFRA.25 - EURL CFCE - Clim', 'Autorisation', 'E', '01307-316-30')];
const envois = [
  { date: '2026-11-03', action: 'diffusion', email: 'presta@x.dz', detail: 'Prise en charge — PEC_RADJAA_03-11-2026.pdf → sec-infra.rns@sonatrach.dz, rayanem@gmail.com' },
  { date: '2026-11-03', action: 'diffusion', email: 'agent@x.dz', detail: 'Prise en charge — Autorisation_CFCE_03-11-2026.pdf → sec-infra.rns@sonatrach.dz' },
  { date: '2026-11-03', action: 'diffusion', email: 'agent@x.dz', detail: 'Note d\'intérim — A → B → sec-infra.rns@sonatrach.dz' },
  { date: '2026-11-03', action: 'diffusion', email: 'agent@x.dz', detail: 'Document → chef@x.dz' },
  { date: '2026-11-02', action: 'diffusion', email: 'agent@x.dz', detail: 'Prise en charge — PEC_V.pdf → sec-infra.rns@sonatrach.dz' }, { date: '2026-11-03', action: 'connexion', email: 'a', detail: 'sec-infra.rns@sonatrach.dz' }];
const comptes = { 'presta@x.dz': { nom: 'Mehenni Ali', service: '', prestataire: true, entreprise: 'ETS RADJAA LOCATION' }, 'agent@x.dz': { nom: 'BENALI Karim', service: 'Division', prestataire: false, entreprise: '' } };
const o = { boites: ['sec-infra.rns@sonatrach.dz'], estPrestataire: e => e === 'presta@x.dz', identifier: e => comptes[e] || { nom: e, service: '', prestataire: false, entreprise: '' }, lignes: { pec: true, autorisations: true, recus: true } };

test('prises en charge du jour : demandes, personnes, une ligne par entreprise (la plus active d\'abord)', () => {
  const r = S.calculer(pec, envois, '2026-11-03', o).pec;
  assert.deepStrictEqual([r.total, r.personnes], [3, 4]);
  assert.deepStrictEqual(r.entreprises, [{ nom: 'ETS RADJAA LOCATION', demandes: 2, personnes: 3 }, { nom: 'ENCC SPA UNITE HAMIZ', demandes: 1, personnes: 1 }]);
});
test('autorisations du jour : demandes et véhicules distincts', () => {
  assert.deepStrictEqual(S.calculer(pec, envois, '2026-11-03', o).autorisations, { demandes: 2, vehicules: 2 });
});
test('documents reçus : seulement les envois au secrétariat du jour, prestataires / division, par type', () => {
  const r = S.calculer(pec, envois, '2026-11-03', o).recus; delete r.liste;
  assert.deepStrictEqual(r, { total: 3, prestataires: 1, division: 2, pec: 1, autorisations: 1, macarons: 0, requetes: 0, dotations: 0, bons: 0, fiches: 0, autres: 1 });
});
test('toujours calculé, même à zéro ; une ligne coupée n\'est pas calculée', () => {
  const z = S.calculer([E], [], '2026-11-03', o); assert.deepStrictEqual([z.pec.total, z.autorisations.demandes, z.recus.total], [0, 0, 0]);
  const c = S.calculer(pec, envois, '2026-11-03', Object.assign({}, o, { lignes: { pec: false, autorisations: true, recus: false } })); assert.ok(c.pec === null && c.recus === null && c.autorisations);
});
test('rendu : l\'encadré n\'existe que dans le consolidé du secrétariat', () => {
  const ch = [{ id: 'a', nom: 'A', service: 'S', effectif: 1, rapports: [{ id: 'r', effectif: 1, auteur_nom: 'X', travaux: 't' }] }];
  const sec = S.calculer(pec, envois, '2026-11-03', o), avec = Rapports.consolideMail({ date: '2026-11-03', chantiers: ch, secretariat: sec }, 1, {}).html, sans = Rapports.consolideMail({ date: '2026-11-03', chantiers: ch }, 1, {}).html;
  assert.ok(/Activité du secrétariat/.test(avec) && /ETS RADJAA LOCATION/.test(avec) && /<b>2<\/b> demande\(s\) · <b>2<\/b> véhicule\(s\)/.test(avec) && /Documents reçus au secrétariat/.test(avec));
  assert.ok(!/Activité du secrétariat/.test(sans));
  assert.ok(/<b>0<\/b> au total/.test(Rapports.consolideMail({ date: '2026-11-03', chantiers: ch, secretariat: S.calculer([E], [], '2026-11-03', o) }, 1, {}).html));
});

test('documents reçus : qui a envoyé (nom, entreprise ou service) et pour quelle entreprise', () => {
  const lst = S.calculer(pec, envois, '2026-11-03', o).recus.liste;
  assert.deepStrictEqual(lst.map(x => [x.nom, x.prestataire, x.detail, x.n]), [['BENALI Karim', false, 'Division', 2], ['Mehenni Ali', true, 'ETS RADJAA LOCATION', 1]]);
  assert.deepStrictEqual(lst[1].docs, [{ type: 'pec', entreprise: 'RADJAA', n: 1 }]);
  const env2 = [{ date: '2026-11-03', action: 'diffusion', email: 'agent@x.dz', detail: 'Prise en charge — PEC_ETS_RADJAA_LOCATION_03-11-2026.pdf → sec-infra.rns@sonatrach.dz' }, { date: '2026-11-03', action: 'diffusion', email: 'agent@x.dz', detail: 'Prise en charge — Autorisation_EURL_CFCE_03-11-2026_01307-316-30.pdf → sec-infra.rns@sonatrach.dz' }];
  const l2 = S.calculer([E], env2, '2026-11-03', o).recus.liste; assert.deepStrictEqual(l2[0].docs.map(d => [d.type, d.entreprise]), [['pec', 'ETS RADJAA LOCATION'], ['autorisations', 'EURL CFCE']]);
  const h = Rapports.consolideMail({ date: '2026-11-03', chantiers: [{ id: 'a', nom: 'A', service: 'S', effectif: 1, rapports: [{ id: 'r', effectif: 1, auteur_nom: 'X', travaux: 't' }] }], secretariat: S.calculer([E], env2, '2026-11-03', o) }, 1, {}).html;
  assert.ok(/BENALI Karim — Division/.test(h) && /1 prise en charge <span[^>]*>\(ETS RADJAA LOCATION\)/.test(h) && /1 autorisation <span[^>]*>\(EURL CFCE\)/.test(h));
});
