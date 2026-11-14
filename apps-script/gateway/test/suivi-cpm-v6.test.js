const test = require('node:test'), assert = require('node:assert');
global.ReglesCpm = require('../ReglesCpm.gs');
const V6 = require('../SuiviCpmV6.gs');

const ENTETES = ['Date debut Cahier des Charges', 'Type', 'N° dossier', 'Intitulé', 'Etape', 'Date limite', '', '% Réalisé', 'Statut', 'Date Attribution Finale', 'Durée Passation (jours)', 'Attribution',
  'Date signature de contrat', 'Date ODS', 'Durée du contrat (mois)', 'Échéance', 'Unité durée', 'Date arrêt 1', 'Date reprise 1', 'Date arrêt 2', 'Date reprise 2', 'Prolongation 1 (jours)', 'Prolongation 2 (jours)',
  'Fin après prolongation 1', 'Fin après prolongation 2', 'Commentaire', 'Ordre statut'];
const idx = V6.cpmV6Indices_(ENTETES);
const auj = new Date(2026, 6, 1);
const CONFIG = [['Étape A', '', '', '', '', 0.25], ['Étape B', '', '', '', '', 0.5], ['', '', 'Contrat signé', '', '', 1]];
const vide = () => new Array(ENTETES.length).fill('');
const ligne = (o) => { const v = vide(); Object.keys(o).forEach(k => { v[idx[k]] = o[k]; }); return v; };
const d = (s) => V6.cpmV6IsoVersDate_(s);

test('dates : AAAA-MM-JJ aller-retour, dates impossibles refusées', () => {
  assert.strictEqual(V6.cpmV6DateVersIso_(d('2026-03-05')), '2026-03-05');
  assert.strictEqual(d('2026-02-30'), null);
  assert.strictEqual(d('05/03/2026'), null);
});
test('indices : colonnes retrouvées par leur en-tête, dead line = colonne après Date limite', () => {
  assert.strictEqual(idx.statut, 8); assert.strictEqual(idx.dead, 6); assert.strictEqual(idx.ordre, 26);
  assert.throws(() => V6.cpmV6Indices_(['a', 'b']), /Colonne introuvable/);
});
test('clé : N° de dossier sinon intitulé', () => {
  assert.strictEqual(V6.cpmV6Cle_(ligne({})), 'T:');
  const v = vide(); v[2] = ' CPM-12 '; assert.strictEqual(V6.cpmV6Cle_(v), 'N:cpm-12');
});
test('une ligne sans Date début CDC refuse toute autre saisie', () => {
  assert.throws(() => V6.cpmV6Appliquer_(vide(), { [idx.attr]: 'X' }, idx, ENTETES, CONFIG, auj, false), /Date début cahier des charges/);
  assert.throws(() => V6.cpmV6Appliquer_(vide(), {}, idx, ENTETES, CONFIG, auj, true), /obligatoire/);
});
test('colonnes calculées refusées (dead line, %, durée de passation)', () => {
  const v = ligne({ debut: d('2026-01-05') });
  [idx.dead, idx.pct, idx.pass].forEach(c => assert.throws(() => V6.cpmV6Appliquer_(v, { [c]: '5' }, idx, ENTETES, CONFIG, auj, false), /calculée automatiquement/));
});
test('type puis étape : le % vient de la feuille config', () => {
  const v = ligne({ debut: d('2026-01-05'), type: 'Consultation Fournisseur CF', statut: 'Dossier en cours' });
  const r = V6.cpmV6Appliquer_(v, { [idx.etape]: 'Étape B' }, idx, ENTETES, CONFIG, auj, false);
  assert.strictEqual(r.v[idx.pct], 0.5);
  assert.throws(() => V6.cpmV6Appliquer_(v, { [idx.etape]: 'Inconnue' }, idx, ENTETES, CONFIG, auj, false), /Étape inconnue/);
  const t = V6.cpmV6Appliquer_(Object.assign(v.slice(), { [idx.etape]: 'Étape B', [idx.pct]: 0.5 }), { [idx.type]: 'Bon De Commande' }, idx, ENTETES, CONFIG, auj, false);
  assert.strictEqual(t.v[idx.etape], ''); assert.strictEqual(t.v[idx.pct], '');
});
test('100 % : le statut passe en « Contrat en exécution » et le commentaire est écrit', () => {
  const v = ligne({ debut: d('2026-01-05'), type: 'Bon De Commande', statut: 'Attribué', ods: d('2026-06-01'), dur: 6, attr: 'ACOSCO', af: d('2026-05-20') });
  const r = V6.cpmV6Appliquer_(v, { [idx.etape]: 'Contrat signé' }, idx, ENTETES, CONFIG, auj, false);
  assert.strictEqual(r.v[idx.statut], 'Contrat en exécution'); assert.strictEqual(r.statutChange, true);
  assert.ok(r.ecrire.includes(idx.statut) && r.ecrire.includes(idx.ech) && r.ecrire.includes(idx.com));
  assert.match(r.v[idx.com], /fin prévue le 30\/11\/2026/);
});
test('arrêt de chantier : la fin recule, la date de reprise est prise en compte', () => {
  const v = ligne({ debut: d('2026-01-05'), statut: 'Contrat en exécution', ods: d('2026-06-01'), dur: 6, attr: 'X', af: d('2026-05-20') });
  const r = V6.cpmV6Appliquer_(v, { [idx.a1]: '2026-06-10', [idx.r1]: '2026-06-25' }, idx, ENTETES, CONFIG, auj, false);
  assert.strictEqual(V6.cpmV6DateVersIso_(r.v[idx.ech]), '2026-12-15');
  assert.match(r.v[idx.com], /15 j d'arrêt/);
});
test('échéance dépassée : « Contrat échu » ; prolongation : retour en exécution', () => {
  const v = ligne({ debut: d('2025-01-05'), statut: 'Contrat en exécution', ods: d('2025-01-01'), dur: 6, attr: 'X', af: d('2024-12-20') });
  const e = V6.cpmV6Appliquer_(v, { [idx.attr]: 'Y' }, idx, ENTETES, CONFIG, auj, false);
  assert.strictEqual(e.v[idx.statut], 'Contrat échu');
  const p = V6.cpmV6Appliquer_(e.v, { [idx.j1]: '1000' }, idx, ENTETES, CONFIG, auj, false);
  assert.strictEqual(p.v[idx.statut], 'Contrat en exécution');
});
test('dates invalides, durée et unité contrôlées', () => {
  const v = ligne({ debut: d('2026-01-05') });
  assert.throws(() => V6.cpmV6Appliquer_(v, { [idx.ods]: '2026-13-01' }, idx, ENTETES, CONFIG, auj, false), /Date invalide/);
  assert.throws(() => V6.cpmV6Appliquer_(v, { [idx.dur]: 'abc' }, idx, ENTETES, CONFIG, auj, false), /durée/);
  assert.throws(() => V6.cpmV6Appliquer_(v, { [idx.unite]: 'ans' }, idx, ENTETES, CONFIG, auj, false), /Unité/);
});
test('brut : dates en texte ISO', () => {
  assert.strictEqual(V6.cpmV6Brut_(new Date(2026, 0, 9)), '2026-01-09'); assert.strictEqual(V6.cpmV6Brut_(null), ''); assert.strictEqual(V6.cpmV6Brut_(12), 12);
});
