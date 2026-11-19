// Moteur « Fiche d'évaluation » fusionné dans la passerelle : génération correcte, et droits/dispatch (FicheEvaluation.gs).
const test = require('node:test'), assert = require('node:assert');
const vm = require('node:vm'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const racine = path.join(__dirname, '..', '..', '..');
const gen = require(path.join(racine, 'outils', 'generer-moteur-fiche-evaluation.js'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fe-'));
const moteur = path.join(tmp, 'FicheEvaluationMoteur.gs');
gen.generer(path.join(racine, 'apps-script', 'fiche-evaluation', 'Code.js'), moteur);

test('le moteur généré est du JavaScript valide, avec toutes les fonctions d\'entrée, sans clé partagée ni appel réseau', () => {
  const src = fs.readFileSync(moteur, 'utf8');
  new vm.Script(src);
  gen.ENTREES.forEach(n => assert.ok(new RegExp('function few_' + n + '\\(').test(src), n));
  gen.IGNORER.forEach(n => assert.ok(!new RegExp('function ' + n.replace(/\$/g, '\\$') + '\\(').test(src), n + ' ne doit pas être repris (remplacé par l\'équivalent natif)'));
  assert.ok(!/UrlFetchApp\.fetch|PropertiesService\.getScriptProperties/.test(src), 'plus d\'aller-retour réseau ni de clé partagée une fois fusionné');
  assert.ok(!/MailApp\.sendEmail/.test(src) && /Mail\.envoyer/.test(src), 'tout envoi passe par Mail.envoyer (respecte le bouton rouge)');
});

function monde() {
  const journal = [], mails = [], fichiers = {};
  const faux = (nom, desc) => ({ getId: () => 'ID-' + nom, getName: () => nom, getDescription: () => desc || '{}', getMimeType: () => 'application/pdf', getDateCreated: () => new Date(), getUrl: () => 'https://drive/' + nom, getBlob: () => 'blob-' + nom, setTrashed() { return this; }, setSharing() { return this; }, setName() { return this; }, setDescription() { return this; }, getParents: () => { let d = true; return { hasNext: () => d, next: () => { d = false; return dossier; } }; } });
  const dossier = { getId: () => 'DOSSIER', getFilesByType: () => { let i = 0, l = Object.values(fichiers); return { hasNext: () => i < l.length, next: () => l[i++] }; }, createFile: () => faux('Fiche_evaluation_X.pdf') };
  const ctx = {
    console, MimeType: { PDF: 'application/pdf' }, Session: { getScriptTimeZone: () => 'Africa/Algiers' },
    Utilities: { newBlob: () => ({ getAs: () => faux('Fiche_evaluation_X.pdf') }), formatDate: () => '2026-11' },
    DriveApp: {
      getFileById: id => fichiers[id], Access: { ANYONE_WITH_LINK: 'lien' }, Permission: { VIEW: 'lecture' },
      getFoldersByName: () => ({ hasNext: () => true, next: () => dossier }), createFolder: () => dossier,
    },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => null }) },
    Mail: { envoyer: m => mails.push(m) }, Store: { journal: (...a) => journal.push(a) },
    parametreAdresses_: id => id === 'diffusion.secretariat' ? [{ email: 'sec@x.dz' }] : [],
    notifierGenere_: (app, sujet, dest, extra) => journal.push(['notifierGenere_', app, sujet, dest, extra]),
    emailSuspendu_: () => false,
    acces_: () => ({ logistique: 2 }), Auth: { userFromToken: t => ({ email: t }) },
  };
  ctx.dossierFiches_ = undefined; // reprise dans le moteur lui-même
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(moteur, 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'FicheEvaluation.gs'), 'utf8'), ctx);
  return { ctx, journal, mails, fichiers, ajouterFichier: (nom, desc) => { fichiers['ID-' + nom] = faux(nom, desc); } };
}

test('feAppeler_ : droits insuffisants refusés (niveau 2 requis), action inconnue refusée', () => {
  const m = monde(); m.ctx.acces_ = () => ({ logistique: 1 });
  assert.throws(() => vm.runInContext('feAppeler_({ token: "x", fn: "listerFiches" })', m.ctx), /Droits insuffisants/);
  m.ctx.acces_ = () => ({ logistique: 2 });
  assert.throws(() => vm.runInContext('feAppeler_({ token: "x", fn: "inconnue" })', m.ctx), /Action inconnue/);
});

test('feAppeler_ : envoyerFicheAuSecretariat et envoyerFicheAuService passent par Mail.envoyer ; listerFiches/listeServices/getCriteres indiquent l\'état', () => {
  const m = monde(); m.ajouterFichier('Fiche_evaluation_X.pdf');
  vm.runInContext('feAppeler_({ token: "x", fn: "envoyerFicheAuSecretariat", args: ["ID-Fiche_evaluation_X.pdf"] })', m.ctx);
  assert.strictEqual(m.mails.length, 1); assert.strictEqual(m.mails[0].to, 'sec@x.dz');
  vm.runInContext('feAppeler_({ token: "x", fn: "envoyerFicheAuService", args: ["ID-Fiche_evaluation_X.pdf", "construction"] })', m.ctx);
  assert.strictEqual(m.mails.length, 2);

  ['listerFiches', 'listeServices', 'getCriteres'].forEach(fn => {
    const r = JSON.parse(vm.runInContext('JSON.stringify(feAppeler_({ token: "x", fn: ' + JSON.stringify(fn) + ' }))', m.ctx));
    assert.strictEqual(r.email_suspendu, false, fn);
  });
  m.ctx.emailSuspendu_ = () => true;
  const r2 = JSON.parse(vm.runInContext('JSON.stringify(feAppeler_({ token: "x", fn: "listerFiches" }))', m.ctx));
  assert.strictEqual(r2.email_suspendu, true, 'Mail.envoyer refuserait aussi réellement, côté serveur, un envoi pendant la suspension');
});
