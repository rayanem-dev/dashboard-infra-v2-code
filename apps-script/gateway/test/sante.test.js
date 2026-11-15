const test = require('node:test'), assert = require('node:assert');
const Sante = require('../Sante.gs');

test('onglets : réserve de 200 lignes et grille standard conservées, tri par taille', () => {
  const r = Sante.onglets([{ nom: 'Petit', lignes: 10, maxLignes: 1000, colonnes: 5, maxColonnes: 40 }, { nom: 'Gros', lignes: 100000, maxLignes: 100000, colonnes: 10, maxColonnes: 10 }]);
  assert.strictEqual(r.onglets[0].nom, 'Gros'); assert.strictEqual(r.onglets[0].gros, true); assert.strictEqual(r.onglets[0].optimisable, false);
  const petit = r.onglets.find(o => o.nom === 'Petit');
  assert.strictEqual(petit.cellules, 40000); assert.strictEqual(petit.optimisable, true);
  assert.strictEqual(petit.vides, 40000 - (10 + 200) * 26);
});
test('onglet à la grille standard (1000 x 26) avec peu de données : lignes en trop seulement', () => {
  const r = Sante.onglets([{ nom: 'A', lignes: 50, maxLignes: 1000, colonnes: 5, maxColonnes: 26 }, { nom: 'B', lignes: 50, maxLignes: 300, colonnes: 5, maxColonnes: 26 }]);
  assert.strictEqual(r.onglets.find(o => o.nom === 'A').optimisable, true);
  assert.strictEqual(r.onglets.find(o => o.nom === 'B').optimisable, false);   // 250 lignes vides : dans la réserve + tolérance
});
test('déclencheurs : doublons et orphelins', () => {
  const liste = [{ fn: 'a', type: 'CLOCK' }, { fn: 'a', type: 'CLOCK' }, { fn: 'a', type: 'ON_EDIT' }, { fn: 'disparue', type: 'CLOCK' }, { fn: 'b', type: 'CLOCK' }];
  const r = Sante.declencheurs(liste, fn => fn !== 'disparue');
  assert.strictEqual(r.total, 5); assert.strictEqual(r.doublons.length, 1); assert.strictEqual(r.doublons[0].i, 1);
  assert.strictEqual(r.orphelins.length, 1); assert.strictEqual(r.orphelins[0].fn, 'disparue');
});
test('journal : seules les lignes anciennes en tête sont purgées, arrêt à la première récente ou illisible', () => {
  const auj = new Date('2026-11-15T00:00:00Z'), j = (n) => new Date(auj.getTime() - n * 864e5);
  assert.strictEqual(Sante.planJournal([j(400), j(300), j(10), j(500)], 180, auj).aSupprimer, 2);
  assert.strictEqual(Sante.planJournal([j(400), 'texte', j(500)], 180, auj).aSupprimer, 1);
  assert.strictEqual(Sante.planJournal([], 180, auj).aSupprimer, 0);
  assert.strictEqual(Sante.planJournal([j(400)], 0, auj).aSupprimer, 1);   // 0 jour → valeur par défaut (180)
});
test('niveau global', () => {
  assert.strictEqual(Sante.niveau({ erreurs: 1, avertissements: 5 }), 'probleme');
  assert.strictEqual(Sante.niveau({ erreurs: 0, avertissements: 2 }), 'attention');
  assert.strictEqual(Sante.niveau({ erreurs: 0, avertissements: 0 }), 'ok');
});
