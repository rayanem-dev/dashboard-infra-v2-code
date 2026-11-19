// Moteur « Bon de sortie matériel » fusionné dans la passerelle : génération correcte, et droits/dispatch (BonSortie.gs).
const test = require('node:test'), assert = require('node:assert');
const vm = require('node:vm'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const racine = path.join(__dirname, '..', '..', '..');
const gen = require(path.join(racine, 'outils', 'generer-moteur-bon-sortie.js'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-'));
const moteur = path.join(tmp, 'BonSortieMoteur.gs');
gen.generer(path.join(racine, 'apps-script', 'bon-sortie', 'Code.js'), moteur);

test('le moteur généré est du JavaScript valide, avec toutes les fonctions d\'entrée, sans clé partagée ni appel réseau', () => {
  const src = fs.readFileSync(moteur, 'utf8');
  new vm.Script(src);
  gen.ENTREES.forEach(n => assert.ok(new RegExp('function bsw_' + n + '\\(').test(src), n));
  gen.IGNORER.forEach(n => assert.ok(!new RegExp('function ' + n.replace(/\$/g, '\\$') + '\\(').test(src), n + ' ne doit pas être repris (remplacé par l\'équivalent natif)'));
  assert.ok(!/UrlFetchApp\.fetch|PropertiesService\.getScriptProperties/.test(src), 'plus d\'aller-retour réseau ni de clé partagée une fois fusionné');
  assert.ok(!/MailApp\.sendEmail/.test(src) && /Mail\.envoyer/.test(src), 'tout envoi passe par Mail.envoyer (respecte le bouton rouge)');
});

function monde() {
  const journal = [], mails = [], fichiers = {};
  const faux = (nom) => ({ getId: () => 'ID-' + nom, getName: () => nom, isTrashed: () => false, setTrashed() { return this; }, getUrl: () => 'https://drive/' + nom, getDateCreated: () => new Date(), getSize: () => 1024, getBlob: () => 'blob-' + nom, getParents: () => ({ hasNext: () => true, next: () => dossier }) });
  const dossier = { getFiles: () => { let i = 0, l = Object.values(fichiers); return { hasNext: () => i < l.length, next: () => l[i++] }; }, createFile: () => faux('Bon_de_sortie_X.pdf'), getId: () => 'DOSSIER' };
  const ctx = {
    console, Utilities: { newBlob: () => ({ getAs: () => faux('Bon_de_sortie_X.pdf') }), formatDate: () => '2026-11-19_1200' },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => null }) },
    DriveApp: {
      getFileById: id => fichiers[id], Access: { ANYONE_WITH_LINK: 'lien' }, Permission: { VIEW: 'lecture' },
      getFoldersByName: () => ({ hasNext: () => true, next: () => dossier }), createFolder: () => dossier,
    },
    Mail: { envoyer: m => mails.push(m) }, Store: { journal: (...a) => journal.push(a) },
    parametreAdresses_: id => id === 'diffusion.secretariat' ? [{ email: 'sec@x.dz' }] : [],
    notifierGenere_: (app, sujet, dest, extra) => journal.push(['notifierGenere_', app, sujet, dest, extra]),
    emailSuspendu_: () => false,
    acces_: () => ({ logistique: 2 }), Auth: { userFromToken: t => ({ email: t }) },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(moteur, 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'BonSortie.gs'), 'utf8'), ctx);
  return { ctx, journal, mails, fichiers, ajouterFichier: (nom) => { fichiers['ID-' + nom] = faux(nom); } };
}

test('bsAppeler_ : droits insuffisants refusés, action inconnue refusée', () => {
  const m = monde(); m.ctx.acces_ = () => ({ logistique: 0 });
  assert.throws(() => vm.runInContext('bsAppeler_({ token: "x", fn: "listerBons" })', m.ctx), /Droits insuffisants/);
  m.ctx.acces_ = () => ({ logistique: 2 });
  assert.throws(() => vm.runInContext('bsAppeler_({ token: "x", fn: "inconnue" })', m.ctx), /Action inconnue/);
});

test('bsAppeler_ : envoyerBon et envoyerImpression passent par Mail.envoyer (respectent la suspension) ; listerBons indique l\'état', () => {
  const m = monde(); m.ajouterFichier('Bon_de_sortie_X.pdf');
  vm.runInContext('bsAppeler_({ token: "x", fn: "envoyerImpression", args: ["ID-Bon_de_sortie_X.pdf"] })', m.ctx);
  assert.strictEqual(m.mails.length, 1);
  vm.runInContext('bsAppeler_({ token: "x", fn: "envoyerBon", args: ["ID-Bon_de_sortie_X.pdf", "", ""] })', m.ctx);
  assert.strictEqual(m.mails.length, 2); assert.strictEqual(m.mails[1].to, 'sec@x.dz');

  const r = JSON.parse(vm.runInContext('JSON.stringify(bsAppeler_({ token: "x", fn: "listerBons" }))', m.ctx));
  assert.strictEqual(r.email_suspendu, false);
  m.ctx.emailSuspendu_ = () => true;
  const r2 = JSON.parse(vm.runInContext('JSON.stringify(bsAppeler_({ token: "x", fn: "listerBons" }))', m.ctx));
  assert.strictEqual(r2.email_suspendu, true, 'Mail.envoyer refuserait aussi réellement, côté serveur, un envoi pendant la suspension');
});
