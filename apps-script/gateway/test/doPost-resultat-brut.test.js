// doPost (Main.gs) : les 6 applications fusionnées (pec, rt, bs, fe, dt, cp) transportent leur résultat BRUT sous out.r,
// jamais fusionné champ par champ — sinon un tableau (ex. getServices()) devient {ok:true,"0":"A","1":"B"} au lieu de
// ["A","B"], et services.forEach(...) plante côté client (bug réel signalé sur dotation.html : liste des services vide).
const test = require('node:test'), assert = require('node:assert');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');

// Seuls ACTIONS_RESULTAT_BRUT_ et doPost sont extraits : le vrai route_() de Main.gs n'est jamais exécuté ici
// (route_ est fourni par le test, pas celui du fichier, qui dépend de tout le reste de la passerelle).
const SRC = fs.readFileSync(path.join(__dirname, '..', 'Main.gs'), 'utf8');
const EXTRAIT = SRC.slice(SRC.indexOf('var ACTIONS_RESULTAT_BRUT_'), SRC.indexOf('\nfunction doGet'));

function appeler(req, route) {
  const ctx = { console, route_: route, JSON, ContentService: { createTextOutput: (s) => ({ texte: s, setMimeType() { return this; } }), MimeType: { JSON: 'JSON' } } };
  vm.createContext(ctx);
  vm.runInContext(EXTRAIT, ctx, { filename: 'Main.gs (extrait)' });
  const e = { postData: { contents: JSON.stringify(req) } };
  return JSON.parse(vm.runInContext('doPost', ctx)(e).texte);
}

test('extraction correcte (sanity check)', () => {
  assert.ok(/function doPost/.test(EXTRAIT) && !/function route_/.test(EXTRAIT), 'le vrai route_ ne doit pas être inclus dans EXTRAIT');
});

test('action à 2 lettres (dt, pec, rt, bs, fe, cp) renvoyant un TABLEAU : préservé tel quel sous out.r', () => {
  const r = appeler({ action: 'dt' }, () => ['Service A', 'Service B']);
  assert.deepStrictEqual(r, { ok: true, r: ['Service A', 'Service B'] });
});

test('action à 2 lettres renvoyant un OBJET : préservé tel quel sous out.r (pas fusionné avec ok)', () => {
  const r = appeler({ action: 'cp' }, () => ({ status: 'success', numCommande: 'BC-1' }));
  assert.deepStrictEqual(r, { ok: true, r: { status: 'success', numCommande: 'BC-1' } });
});

test('action ordinaire (pas une des 6 applications fusionnées) : comportement inchangé, fusion champ par champ', () => {
  const r = appeler({ action: 'situation' }, () => ({ nom: 'X', role: 'agent' }));
  assert.deepStrictEqual(r, { ok: true, nom: 'X', role: 'agent' });
});

test('tableau VIDE pour une action fusionnée : reste un tableau vide, pas {ok:true} sans r', () => {
  const r = appeler({ action: 'dt' }, () => []);
  assert.deepStrictEqual(r, { ok: true, r: [] });
});
