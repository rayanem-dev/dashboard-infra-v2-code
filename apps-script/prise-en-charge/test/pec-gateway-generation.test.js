// Garde-fou pour outils/generer-pec-gateway.js : toute fonction utilisée par un point d'entrée (ex. genererAutorisations)
// doit être reprise dans le moteur généré, préfixée pecw_ — sinon « X is not defined » en production (vu une fois avec
// pecRemplacementContrat_, appelé via « ...pecRemplacementContrat_(...) » : le « . » de « ... » faisait croire au
// détecteur de dépendances que c'était un accès de propriété, pas un appel, et la fonction n'était pas reprise).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { generer } = require('../../../outils/generer-pec-gateway.js');

test('génération du moteur PEC : pecRemplacementContrat_ (appelé via spread dans genererAutorisations) est bien repris', () => {
  const srcPath = path.join(__dirname, '..', 'Code.js');
  const sortie = path.join(os.tmpdir(), 'pec-moteur-test-' + process.pid + '-' + Date.now() + '.gs');
  const r = generer(srcPath, sortie);
  const texte = fs.readFileSync(sortie, 'utf8');
  fs.unlinkSync(sortie);
  assert.ok(r.fonctions.includes('pecw_pecRemplacementContrat_'), 'pecRemplacementContrat_ doit être repris dans le moteur');
  assert.ok(texte.includes('pecw_pecRemplacementContrat_('), 'genererAutorisations doit appeler la version préfixée');
  assert.ok(!/[^a-zA-Z0-9_]pecRemplacementContrat_\(/.test(texte), 'aucun appel non préfixé ne doit subsister : ' + texte.match(/.{0,20}pecRemplacementContrat_\(.{0,5}/g));
});
