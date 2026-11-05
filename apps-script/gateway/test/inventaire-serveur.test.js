// node --test apps-script/gateway/test/inventaire-serveur.test.js
const test = require('node:test');
const assert = require('node:assert');
const I = require('../Inventaire.gs');

test('administrateur : secrétariat ou adresse désignée dans Paramètres', () => {
  assert.strictEqual(I.estAdmin('x@y.dz', 'secretariat', []), true);
  assert.strictEqual(I.estAdmin('Fekhar@sonatrach.dz', 'agent', [{ nom: 'F', email: 'fekhar@sonatrach.dz' }]), true);
  assert.strictEqual(I.estAdmin('autre@y.dz', 'chef_service', [{ email: 'fekhar@sonatrach.dz' }]), false);
  assert.strictEqual(I.estAdmin('', 'agent', []), false);
});
test('saisie ordinaire : seulement position et statut d\'articles existants', () => {
  const etat = { articles: { A1: { inv: 'A1', designation: 'PC', position: 'Bureau 1', nonTrouve: { 2026: true }, maj: '' } } };
  const ok = { articles: { A1: { inv: 'A1', designation: 'PC', position: 'Hangar', nonTrouve: {}, maj: '2026-11-02' } }, positions: { Hangar: { alias: [] } } };
  assert.strictEqual(I.verifierSaisie(etat, ok), '');
  assert.match(I.verifierSaisie(etat, { articles: { A1: Object.assign({}, ok.articles.A1, { designation: 'X' }) } }), /position et le statut/);
  assert.match(I.verifierSaisie(etat, { articles: { A9: ok.articles.A1 } }), /inconnu/);
  assert.match(I.verifierSaisie(etat, { articles: { A1: null } }), /Suppression/);
  assert.match(I.verifierSaisie(etat, { articles: {}, positions: { Hangar: null } }), /Suppression de position/);
});
test('fichier global : colonnes repérées malgré les variantes d\'en-tête', () => {
  assert.deepStrictEqual(I.reperer([[], ['N° Inv', 'Désignation', 'Position']]), { entete: 1, inv: 0, pos: 2 });
  assert.deepStrictEqual(I.reperer([['Numéro d\'inventaire', 'Libellé', 'Emplacement']]), { entete: 0, inv: 0, pos: 2 });
  assert.strictEqual(I.reperer([['a', 'b']]), null);
});
test('injection : trouvés mis à jour, non trouvés marqués, absents listés, identiques comptés', () => {
  const g = [['N° Inv', 'Désignation', 'Position'], ['1001', 'PC', 'Bureau 1'], ['1002', 'Imprimante', 'Bureau 2'], ['1003', 'Table', 'Hangar']];
  const arts = { 1001: { inv: '1001', position: 'Salle réunion', nonTrouve: {}, maj: '2026-11-02T08:00:00Z' }, 1002: { inv: '1002', position: 'Bureau 2', nonTrouve: { 2026: true } },
    1003: { inv: '1003', position: 'Hangar', nonTrouve: {} }, 9999: { inv: '9999', position: 'X', nonTrouve: {} } };
  const p = I.planInjection(g, arts, '2026');
  assert.deepStrictEqual(p.maj, [{ ligne: 2, de: 'Bureau 1', vers: 'Salle réunion' }]);
  assert.deepStrictEqual([p.trouves, p.nonTrouves, p.identiques, p.absents], [2, 1, 1, ['9999']]);
  assert.deepStrictEqual(p.marques.map(m => m.texte), ['Trouvé le 02/11/2026', 'Non trouvé', 'Trouvé']);
  assert.ok(I.planInjection([['x']], arts, '2026').erreur);
});
test('point de situation : retrouvés / total / restants / % / retrouvés ce jour', () => {
  const arts = { A: { inv: 'A', nonTrouve: { 2026: true } }, B: { inv: 'B', nonTrouve: {} }, C: { inv: 'C', nonTrouve: {} }, D: { inv: 'D', nonTrouve: { 2026: true } } };
  const histo = [{ inv: 'B', source: 'Article retrouvé', date: '2026-11-02T08:00:00Z' }, { inv: 'C', source: 'Article retrouvé', date: '2026-11-01T08:00:00Z' }, { inv: 'A', source: 'Article retrouvé', date: '2026-11-02T09:00:00Z', annule: true }, { inv: 'D', source: 'Correction', date: '2026-11-02' }];
  assert.deepStrictEqual(I.situation(arts, histo, '2026', '2026-11-02'), { annee: '2026', total: 4, trouves: 2, restants: 2, pct: 50, ce_jour: 1 });
  assert.strictEqual(I.situation({}, [], '2026', '2026-11-02').total, 0);
});
test('point de situation : un article trouvé à la MÊME position (statut levé, sans historique) compte comme trouvé ; un article du fichier global jamais marqué non trouvé n\'entre pas dans le décompte', () => {
  const arts = { A: { inv: 'A', nonTrouve: { 2026: true } }, B: { inv: 'B', nonTrouve: {} }, G: { inv: 'G', nonTrouve: {} }, H: { inv: 'H', nonTrouve: {} } };
  const histo = [{ inv: 'G', source: 'Import positions', motif: 'Article créé', date: '2026-10-28' }, { inv: 'H', source: 'Import positions', motif: 'Article créé', date: '2026-10-28' }, { inv: 'H', source: 'Article retrouvé', date: '2026-11-03T08:00:00Z' }];
  assert.deepStrictEqual(I.situation(arts, histo, '2026', '2026-11-03'), { annee: '2026', total: 3, trouves: 2, restants: 1, pct: 66.7, ce_jour: 1 });
});

test('stats d\'accueil : série de 14 jours, meilleur jour, rythme, fin estimée, podium', () => {
  const h = (d, par, annule) => ({ source: 'Article retrouvé', date: d + ' 10:00', inv: 'X' + Math.random(), par, annule });
  const histo = [h('2026-11-04', 'A B'), h('2026-11-04', 'A B'), h('2026-11-04', 'C D'), h('2026-11-03', 'A B'), h('2026-11-03', 'E F', true), h('2026-10-20', 'C D'), { source: 'Import positions', date: '2026-11-04' }];
  const s = I.stats(histo, '2026-11-04', 14);
  assert.strictEqual(s.serie.length, 14); assert.strictEqual(s.serie[13], 3); assert.strictEqual(s.serie[12], 1);
  assert.deepStrictEqual(s.meilleur, { date: '2026-11-04', n: 3 });
  assert.strictEqual(s.rythme, 0.6); assert.strictEqual(s.fin, '2026-11-28');   // 4 retrouvés sur 7 jours = 0,6/j ; 14 restants → 24 jours
  assert.deepStrictEqual(s.podium, [{ nom: 'A B', n: 3 }, { nom: 'C D', n: 2 }]);
  assert.strictEqual(I.stats([], '2026-11-04', 5).fin, '');
});
