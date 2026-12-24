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
test('colonnes Entreprise S/traitant et SH : un organisme affiche toujours son nom, jamais un X à la place (genererPEC force sh:false, numContrat:"")', () => {
  assert.deepStrictEqual(P.pecColonneEntreprise_({ entreprise: 'SONATRACH DIVISION LABORATOIRES', numContrat: '', sh: false }), { texte: 'SONATRACH DIVISION LABORATOIRES', sh: '' });
  // vrai sous-traitant avec numéro de contrat
  assert.deepStrictEqual(P.pecColonneEntreprise_({ entreprise: 'ACOSCO', numContrat: '12', sh: false }), { texte: 'ACOSCO (12)', sh: '' });
  // vrai cas SH (SONATRACH elle-même, sans sous-traitant) d'un contrat numéroté : colonne S/traitant vide, X dans la colonne SH
  assert.deepStrictEqual(P.pecColonneEntreprise_({ entreprise: 'SONATRACH DP RNS', numContrat: '7', sh: true }), { texte: '', sh: 'X' });
});
test('ligne CONTRAT de l\'autorisation / du macaron : pour un organisme, juste son nom (jamais « ORGANISME », jamais de tiret orphelin)', () => {
  assert.deepStrictEqual(P.pecRemplacementContrat_(true, 'SONATRACH DIVISION LABORATOIRES'), { '\\{\\{Numero de contrat\\}\\}\\s*-\\s*\\{\\{Entreprise\\}\\}': 'SONATRACH DIVISION LABORATOIRES' });
  // appliqué sur le texte du modèle, le remplacement combiné laisse juste le nom, sans « ORGANISME » ni tiret
  const r = P.pecRemplacementContrat_(true, 'SONATRACH DIVISION LABORATOIRES');
  const cle = Object.keys(r)[0];
  const texte = 'CONTRAT : {{Numero de contrat}} - {{Entreprise}}'.replace(new RegExp(cle), r[cle]);
  assert.strictEqual(texte, 'CONTRAT : SONATRACH DIVISION LABORATOIRES');
  // vrai contrat : rien à faire ici, les balises individuelles s'en chargent normalement
  assert.deepStrictEqual(P.pecRemplacementContrat_(false, 'ACOSCO'), {});
});
test('numéro de contrat (Suivi CPM) : comparaison tolérante aux espaces et à la casse', () => {
  assert.strictEqual(P.cleContratCpm_(' 56 / 2026 '), '56/2026');
  assert.strictEqual(P.cleContratCpm_('56/2026'), P.cleContratCpm_(' 56/2026 '));
  assert.strictEqual(P.cleContratCpm_('56 / 2026'), P.cleContratCpm_('56/2026'));   // espaces autour du séparateur : même contrat
  assert.strictEqual(P.cleContratCpm_('ABC-12'), P.cleContratCpm_('abc-12'));
  assert.strictEqual(P.cleContratCpm_('12   2026'), P.cleContratCpm_('122026'));
  assert.strictEqual(P.cleContratCpm_(null), '');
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
