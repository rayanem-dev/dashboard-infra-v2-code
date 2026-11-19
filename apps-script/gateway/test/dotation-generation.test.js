// Moteur « Dotation » fusionné dans la passerelle : génération correcte, et droits/dispatch (Dotation.gs).
const test = require('node:test'), assert = require('node:assert');
const vm = require('node:vm'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const racine = path.join(__dirname, '..', '..', '..');
const gen = require(path.join(racine, 'outils', 'generer-moteur-dotation.js'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-'));
const moteur = path.join(tmp, 'DotationMoteur.gs');
gen.generer(path.join(racine, 'apps-script', 'dotation', 'Code.js'), moteur);

test('le moteur généré est du JavaScript valide, avec toutes les fonctions d\'entrée, sans clé partagée ni appel réseau', () => {
  const src = fs.readFileSync(moteur, 'utf8');
  new vm.Script(src);
  gen.ENTREES.forEach(n => assert.ok(new RegExp('function dtw_' + n + '\\(').test(src), n));
  gen.IGNORER.forEach(n => assert.ok(!new RegExp('function ' + n.replace(/\$/g, '\\$') + '\\(').test(src), n + ' ne doit pas être repris (remplacé par l\'équivalent natif)'));
  assert.ok(!/UrlFetchApp\.fetch|PropertiesService\.getScriptProperties/.test(src), 'plus d\'aller-retour réseau ni de clé partagée une fois fusionné');
  assert.ok(!/MailApp\.sendEmail/.test(src) && /Mail\.envoyer/.test(src), 'tout envoi passe par Mail.envoyer (respecte le bouton rouge)');
});

function monde() {
  const journal = [], mails = [], fichiers = {};
  const faux = (nom, mime) => ({ getId: () => 'ID-' + nom, getName: () => nom, getMimeType: () => mime || 'application/pdf', getDateCreated: () => new Date(), getUrl: () => 'https://drive/' + nom, getBlob: () => 'blob-' + nom, setTrashed() { return this; }, setName() { return this; }, makeCopy: () => faux('copie.gdoc', 'application/vnd.google-apps.document') });
  const dossier = { getId: () => 'DOSSIER', getFiles: () => { let i = 0, l = Object.values(fichiers); return { hasNext: () => i < l.length, next: () => l[i++] }; }, getFilesByType: () => { let i = 0, l = Object.values(fichiers); return { hasNext: () => i < l.length, next: () => l[i++] }; }, createFile: () => faux('DOTATION_VIVRES_Service_19-11-2026.pdf') };
  const template = faux('template.gdoc', 'application/vnd.google-apps.document');
  template.getParents = () => { let d = true; return { hasNext: () => d, next: () => { d = false; return dossier; } }; };
  const ctx = {
    console, MimeType: { PDF: 'application/pdf', GOOGLE_DOCS: 'application/vnd.google-apps.document' },
    Session: { getScriptTimeZone: () => 'Africa/Algiers' }, Utilities: { formatDate: () => '19/11/2026' },
    DocumentApp: { openById: () => ({ getBody: () => ({ replaceText() {} }), saveAndClose() {}, getAs: () => 'pdf-blob' }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => null }) },
    DriveApp: { getFileById: id => id === 'ID-template.gdoc' ? template : fichiers[id] },
    Mail: { envoyer: m => mails.push(m) }, Store: { journal: (...a) => journal.push(a) },
    parametreAdresses_: id => id === 'diffusion.secretariat' ? [{ email: 'sec@x.dz' }] : [],
    notifierGenere_: (app, sujet, dest, extra) => journal.push(['notifierGenere_', app, sujet, dest, extra]),
    sortieDeposer_: () => {},
    emailSuspendu_: () => false,
    acces_: () => ({ logistique: 2 }), Auth: { userFromToken: t => ({ email: t }) },
  };
  // Les gabarits (DOC_TEMPLATE_ID etc. → DTW_DOC_TEMPLATE_ID…) sont tous résolus vers le même faux modèle ici :
  // DriveApp.getFileById n'a besoin de reconnaître qu'un seul identifiant pour générer une dotation « VIVRES ».
  ctx.DriveApp.getFileById = id => (fichiers[id] ? fichiers[id] : template);
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(moteur, 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Dotation.gs'), 'utf8'), ctx);
  return { ctx, journal, mails, fichiers, ajouterFichier: (nom) => { fichiers['ID-' + nom] = faux(nom); } };
}

test('dtAppeler_ : droits insuffisants refusés, action inconnue refusée, « tout supprimer » exige le niveau 2', () => {
  const m = monde(); m.ctx.acces_ = () => ({ logistique: 0 });
  assert.throws(() => vm.runInContext('dtAppeler_({ token: "x", fn: "listerDotationsGenerees" })', m.ctx), /Droits insuffisants/);
  assert.throws(() => vm.runInContext('dtAppeler_({ token: "x", fn: "inconnue" })', m.ctx), /Action inconnue/);
  m.ctx.acces_ = () => ({ logistique: 1 });
  assert.throws(() => vm.runInContext('dtAppeler_({ token: "x", fn: "supprimerToutesLesDotations" })', m.ctx), /Droits insuffisants/);
  m.ctx.acces_ = () => ({ logistique: 2 });
  assert.doesNotThrow(() => vm.runInContext('dtAppeler_({ token: "x", fn: "listerDotationsGenerees" })', m.ctx));
});

test('dtAppeler_ : genererDotation (vivres) crée le PDF, journalise ; envoyerDotationParMail passe par Mail.envoyer', () => {
  const m = monde();
  const r = JSON.parse(vm.runInContext('JSON.stringify(dtAppeler_({ token: "a@x.dz", fn: "genererDotation", args: [{ type: "VIVRES", service: "Service", date: "2026-11-19", dateDebut: "2026-11-19", presents: ["A", "B"] }] }))', m.ctx));
  assert.strictEqual(r.success, true);
  assert.ok(m.journal.some(j => j[0] === 'dotation' && j[1] === 'a@x.dz'), 'dtAppeler_ journalise la génération');
  assert.ok(m.journal.some(j => j[0] === 'notifierGenere_'), 'genererDotation lui-même notifie (compté pour le rapport)');

  m.ajouterFichier('DOTATION_VIVRES_Service_19-11-2026.pdf');
  vm.runInContext('dtAppeler_({ token: "x", fn: "envoyerDotationParMail", args: ["ID-DOTATION_VIVRES_Service_19-11-2026.pdf", { secretariat: true }] })', m.ctx);
  assert.strictEqual(m.mails.length, 1); assert.strictEqual(m.mails[0].to, 'sec@x.dz');
});

test('dtAppeler_ : listerDotationsGenerees indique l\'état de l\'interrupteur d\'e-mail', () => {
  const m = monde();
  const r = JSON.parse(vm.runInContext('JSON.stringify(dtAppeler_({ token: "x", fn: "listerDotationsGenerees" }))', m.ctx));
  assert.strictEqual(r.email_suspendu, false);
  m.ctx.emailSuspendu_ = () => true;
  const r2 = JSON.parse(vm.runInContext('JSON.stringify(dtAppeler_({ token: "x", fn: "listerDotationsGenerees" }))', m.ctx));
  assert.strictEqual(r2.email_suspendu, true, 'Mail.envoyer refuserait aussi réellement, côté serveur, un envoi pendant la suspension');
});
