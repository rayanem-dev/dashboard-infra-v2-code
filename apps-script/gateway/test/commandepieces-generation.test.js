// Moteur « Commande de pièces » fusionné dans la passerelle : génération correcte, et droits/dispatch (CommandePieces.gs).
// Cette application n'envoie aucun e-mail (ni Mail.envoyer ni email_suspendu) : rien à vérifier côté suspension.
const test = require('node:test'), assert = require('node:assert');
const vm = require('node:vm'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const racine = path.join(__dirname, '..', '..', '..');
const gen = require(path.join(racine, 'outils', 'generer-moteur-commande-pieces.js'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-'));
const moteur = path.join(tmp, 'CommandePiecesMoteur.gs');
gen.generer(path.join(racine, 'apps-script', 'commande-pieces', 'Code.js'), moteur);

test('le moteur généré est du JavaScript valide, avec toutes les fonctions d\'entrée, sans clé partagée ni appel réseau', () => {
  const src = fs.readFileSync(moteur, 'utf8');
  new vm.Script(src);
  gen.ENTREES.forEach(n => assert.ok(new RegExp('function cpw_' + n + '\\(').test(src), n));
  gen.IGNORER.forEach(n => assert.ok(!new RegExp('function ' + n.replace(/\$/g, '\\$') + '\\(').test(src), n + ' ne doit pas être repris (remplacé par l\'équivalent natif)'));
  assert.ok(!/UrlFetchApp\.fetch|PropertiesService\.getScriptProperties/.test(src), 'plus d\'aller-retour réseau ni de clé partagée une fois fusionné');
  assert.ok(!/MailApp\.sendEmail/.test(src), 'cette application n\'a jamais envoyé d\'e-mail, et ne doit pas en acquérir en la fusionnant');
});

function monde() {
  const journal = [], sortie = [];
  const feuilles = {
    Electricite: { getLastRow: () => 6, getRange: (a1) => ({ getValues: () => /^A/.test(a1) ? [['REF-1'], ['REF-2']] : [['Désig 1'], ['Désig 2']] }) },
    Commandes_Enregistrees: { appendRow(row) { (this.lignes || (this.lignes = [])).push(row); } },
  };
  const classeur = {
    getSheetByName: (nom) => feuilles[nom] || null,
    insertSheet: (nom) => { feuilles[nom] = { appendRow(row) { (this.lignes || (this.lignes = [])).push(row); } }; return feuilles[nom]; },
  };
  const dossier = { createFile: (blob) => ({ getUrl: () => 'https://drive/Bon_Commande.pdf', setSharing() {}, getBlob: () => blob, getName: () => 'Bon_Commande.pdf' }) };
  const ctx = {
    console,
    SpreadsheetApp: { openById: () => classeur },
    DriveApp: { getFoldersByName: () => ({ hasNext: () => false, next: () => null }), createFolder: () => dossier, Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' } },
    Utilities: { formatDate: () => '20261119-000000', newBlob: () => ({ getAs: () => ({ setName() {} }) }) },
    sortieDeposer_: (fichier) => sortie.push(fichier),
    Store: { journal: (...a) => journal.push(a) },
    acces_: () => ({ logistique: 1 }), Auth: { userFromToken: t => ({ email: t }) },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(moteur, 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'CommandePieces.gs'), 'utf8'), ctx);
  return { ctx, journal, sortie };
}

test('cpAppeler_ : droits insuffisants refusés, action inconnue refusée', () => {
  const m = monde(); m.ctx.acces_ = () => ({ logistique: 0 });
  assert.throws(() => vm.runInContext('cpAppeler_({ token: "x", fn: "getArticles", args: ["Electricite"] })', m.ctx), /Droits insuffisants/);
  assert.throws(() => vm.runInContext('cpAppeler_({ token: "x", fn: "inconnue" })', m.ctx), /Action inconnue/);
});

test('cpAppeler_ : getArticles lit le catalogue de l\'atelier', () => {
  const m = monde();
  const r = JSON.parse(vm.runInContext('JSON.stringify(cpAppeler_({ token: "x", fn: "getArticles", args: ["Electricite"] }))', m.ctx));
  assert.strictEqual(r.length, 2);
  assert.strictEqual(r[0].ref, 'REF-1');
});

test('cpAppeler_ : processCommande crée le PDF, dépose en sortie commune (native) et journalise', () => {
  const m = monde();
  const data = { atelier: 'Électricité', demandeur: 'A. Test', remarks: '', articles: [{ ref: 'REF-1', designation: 'Désig 1', qte: 2, unite: 'U' }] };
  const r = JSON.parse(vm.runInContext('JSON.stringify(cpAppeler_({ token: "a@x.dz", fn: "processCommande", args: [' + JSON.stringify(data) + '] }))', m.ctx));
  assert.strictEqual(r.status, 'success');
  assert.ok(/^BC-/.test(r.numCommande));
  assert.strictEqual(m.sortie.length, 1, 'le dépôt en sortie commune passe par sortieDeposer_ (natif), plus d\'appel réseau vers soi-même');
  assert.ok(m.journal.some(j => j[0] === 'commande_pieces' && j[1] === 'a@x.dz'), 'cpAppeler_ journalise la commande');
});
