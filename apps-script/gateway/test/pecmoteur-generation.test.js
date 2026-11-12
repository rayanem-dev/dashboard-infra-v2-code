// Le moteur « Prise en charge » de la passerelle est GÉNÉRÉ depuis Code.js : toute constante ou fonction utilisée doit être reprise (SITES_AUTORISATION is not defined).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const G = require('../../../outils/generer-pec-gateway.js');

test('une fonction écrite sur une ligne n\'avale plus les déclarations qui la suivent', () => {
  const d = G.declarations('function a() { return 1; }\nconst B = [1];\nfunction c() {\n  return B;\n}\n');
  assert.deepStrictEqual(d.map(x => x.nom), ['a', 'B', 'c']);
});
test('génération : sites de l\'autorisation, macaron et nettoyage des noms repris, aucun nom non défini', () => {
  const sortie = path.join(os.tmpdir(), 'PecMoteur-test.gs');
  G.generer(path.join(__dirname, '..', '..', 'prise-en-charge', 'Code.js'), sortie);
  const out = fs.readFileSync(sortie, 'utf8');
  ['PECW_SITES_AUTORISATION', 'PECW_SITES_MACARON', 'pecw_cleSite_', 'pecw_sitesNormaliser_', 'pecw_cocherNuit_'].forEach(n => assert.ok(new RegExp('^(const|function) ' + n + '\\b', 'm').test(out), n + ' absent'));
  assert.ok(!/(^|[^A-Za-z0-9_$.])SITES_AUTORISATION(?![A-Za-z0-9_$])/.test(out.replace(/PECW_SITES_AUTORISATION/g, '')), 'référence sans préfixe restante');
});
