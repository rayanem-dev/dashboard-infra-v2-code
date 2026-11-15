// Contrôle global du site (outils/sante-site.js) : détecte les erreurs sur un faux site, et le vrai site ne doit contenir aucune erreur.
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { analyser } = require('../../../outils/sante-site.js');
const RACINE = path.resolve(__dirname, '..', '..', '..');

function faux(fichiers) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sante-'));
  Object.keys(fichiers).forEach(f => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), fichiers[f]); });
  return d;
}
const codes = (r) => r.alertes.map(a => a.code);

test('détecte syntaxe, lien cassé, appel sans route, collision, fonction manquante, image lourde ou orpheline', () => {
  const d = faux({
    'index.html': '<script src="js/absent.js"></script><script>var a = ;</script>',
    'page.html': '<script>Api.call(\'inconnue\'); Api.call(\'connue\');</script><img src="img/g.png">',
    'js/ok.js': 'var x = 1;',
    'img/g.png': Buffer.alloc(200 * 1024),
    'img/orpheline.png': 'x',
    'apps-script/gateway/Main.gs': "switch (a) { case 'connue': return fnA_(req); case 'cassee': return fnB_(req); }",
    'apps-script/gateway/A.gs': 'function fnA_() {}\nfunction dup() {}',
    'apps-script/gateway/B.gs': 'function dup() {}',
    'apps-script/gateway/Applications.gs': '"page.html"'
  });
  const r = analyser(d), c = codes(r);
  ['syntaxe', 'liens_casses', 'appels_sans_route', 'routes_sans_fonction', 'collisions', 'images_lourdes', 'images_orphelines'].forEach(k => assert.ok(c.includes(k), k));
  assert.ok(r.erreurs >= 5);
});
test('un site sain ne produit aucune erreur', () => {
  const d = faux({ 'index.html': '<script src="js/ok.js"></script><script>var a = 1;</script>', 'js/ok.js': 'var x = 1;', 'apps-script/gateway/Main.gs': "case 'a': return f_(req);", 'apps-script/gateway/F.gs': 'function f_() {}' });
  assert.strictEqual(analyser(d).erreurs, 0);
});
test('le vrai site : aucune erreur de syntaxe, de lien, de route ni de collision', () => {
  const r = analyser(RACINE);
  assert.deepStrictEqual(r.alertes.filter(a => a.niveau === 'erreur').map(a => a.code + ' : ' + a.liste.join(' | ')), []);
  assert.ok(r.fichiers > 100 && r.taille > 0);
});
