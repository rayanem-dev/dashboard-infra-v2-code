// Nouveau modèle « Demande de Prise en Charge » (Division Moyens Généraux, 11/11/2026) : cases cochées et colonne SH / sous-traitant.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../Code.js');

test('cases : l\'hébergement coche « complète », la restauration seule coche « Uniquement Restauration »', () => {
  assert.deepStrictEqual(P.pecChoixCases_(true, true), { complete: true, restauration: false });
  assert.deepStrictEqual(P.pecChoixCases_(true, false), { complete: true, restauration: false });
  assert.deepStrictEqual(P.pecChoixCases_(false, true), { complete: false, restauration: true });
  assert.deepStrictEqual(P.pecChoixCases_(false, false), { complete: false, restauration: false });
});
test('SH ou sous-traitant', () => {
  ['SONATRACH', 'Sonatrach DP RNS', 'SH', 'sh'].forEach(x => assert.ok(P.pecEstSh_(x), x));
  ['ACOSCO', 'ETB ZATOUT ABDENACER', 'SHAREK', ''].forEach(x => assert.ok(!P.pecEstSh_(x), x));
});

test('construction du document : une ligne par personne, cases, logo, sans erreur (Docs simulé)', () => {
  const journal = [];
  const mk = (nom) => new Proxy(function () {}, {
    get: (_, p) => {
      if (p === 'getText') return () => journal.__texte || '';
      if (p === 'getType') return () => 'PARAGRAPH';
      if (p === 'getNumChildren') return () => 2;
      if (p === 'getNumRows') return () => journal.__lignes || 1;
      if (p === 'asParagraph') return () => mk('para');
      return (...a) => { journal.push(nom + '.' + String(p) + '(' + a.map(x => typeof x === 'string' ? x : '').join('|') + ')'); return mk(nom); };
    }
  });
  global.DocumentApp = { HorizontalAlignment: { LEFT: 'L', CENTER: 'C', RIGHT: 'R' }, VerticalAlignment: { TOP: 'T', CENTER: 'C' }, ElementType: { PARAGRAPH: 'PARAGRAPH' } };
  global.Utilities = { newBlob: () => ({}), base64Decode: () => [] };
  const body = mk('body'), doc = { getBody: () => body };
  assert.doesNotThrow(() => P.pecConstruireDoc_(doc, { jour: '11/11/2026', dateArrivee: '12/11/2026', dateDepart: '10/12/2026', cases: { complete: true, restauration: false },
    personnes: [{ nom: 'A B', fonction: 'Chef' }, { nom: 'C D', fonction: '' }], entreprise: 'ACOSCO', numContrat: '12', sh: false, centre: '43000451000', mention: 'Remplacement' }));
  const t = journal.join('\n');
  assert.ok(t.includes('☒ Prise en charge complète (Hébergement et Restauration).') && t.includes('☐ Uniquement Restauration.') && t.includes('Rhourde Nouss, le : 11/11/2026'));
});

test('HTML du modèle : en-tête « Entreprise » fusionné, une ligne de données, cases, échappement', () => {
  const h = P.pecHtml_({ jour: '11/11/2026', dateArrivee: '12/11/2026', dateDepart: '10/12/2026', cases: { complete: false, restauration: true },
    personnes: [{ nom: 'A <B>', fonction: 'Chef' }, { nom: 'C D', fonction: '' }], entreprise: 'ACOSCO', numContrat: '12', sh: false, centre: '43000451000', mention: 'Remplacement' });
  assert.ok(h.includes('colspan="2"') && h.includes('>Entreprise<') && h.includes('>S/traitant<') && h.includes('>SH<'));
  assert.ok(h.includes('☐ Prise en charge complète') && h.includes('☒ Uniquement Restauration.') && h.includes('Rhourde Nouss, le : 11/11/2026'));
  assert.ok(h.includes('A &lt;B&gt;') && h.includes('ACOSCO (12)') && h.includes('43000451000<br>Remplacement'));
  assert.strictEqual((h.match(/<tr style/g) || []).length, 4);   // 2 lignes d'en-tête, 1 ligne de données, signatures
  assert.ok(P.pecHtml_({ jour: 'x', dateArrivee: '', dateDepart: '', cases: { complete: true, restauration: false }, personnes: [{ nom: 'Z', fonction: '' }], entreprise: 'SONATRACH', numContrat: '', sh: true, centre: '', mention: '' }).includes('>X<'));
});
