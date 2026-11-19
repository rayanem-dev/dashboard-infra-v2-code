// Moteur « Requête de transport » fusionné dans la passerelle : génération correcte, et droits/dispatch (RequeteTransport.gs).
const test = require('node:test'), assert = require('node:assert');
const vm = require('node:vm'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const racine = path.join(__dirname, '..', '..', '..');
const gen = require(path.join(racine, 'outils', 'generer-moteur-requete-transport.js'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-'));
const moteur = path.join(tmp, 'RequeteTransportMoteur.gs');
gen.generer(path.join(racine, 'apps-script', 'requete-transport', 'Code.js'), moteur);

test('le moteur généré est du JavaScript valide, avec toutes les fonctions d\'entrée, sans clé partagée ni appel réseau', () => {
  const src = fs.readFileSync(moteur, 'utf8');
  new vm.Script(src);
  gen.ENTREES.forEach(n => assert.ok(new RegExp('function rtw_' + n + '\\(').test(src), n));
  gen.IGNORER.forEach(n => assert.ok(!new RegExp('function ' + n.replace(/\$/g, '\\$') + '\\(').test(src), n + ' ne doit pas être repris (remplacé par l\'équivalent natif)'));
  assert.ok(!/UrlFetchApp\.fetch|PropertiesService\.getScriptProperties/.test(src), 'plus d\'aller-retour réseau ni de clé partagée une fois fusionné');
  assert.ok(!/MailApp\.sendEmail/.test(src) && /Mail\.envoyer/.test(src), 'tout envoi passe par Mail.envoyer (respecte le bouton rouge)');
});

function monde() {
  const journal = [], mails = [], fichiers = {};
  const faux = (nom, mime) => ({ getId: () => 'ID-' + nom, getName: () => nom, getMimeType: () => mime || 'application/pdf', getBlob: () => 'blob-' + nom, setTrashed() { return this; }, setSharing() { return this; }, getUrl: () => 'https://drive/' + nom });
  const dossier = { getFilesByType: () => { let i = 0, l = Object.values(fichiers); return { hasNext: () => i < l.length, next: () => l[i++] }; }, createFile: () => faux('Requête_X.pdf') };
  const template = faux('template.docx'); template.getParents = () => ({ next: () => dossier });
  const ctx = {
    console, MimeType: { PDF: 'application/pdf' }, DocumentApp: { openById: () => ({ getBody: () => ({ replaceText() {} }), saveAndClose() {}, getAs: () => 'pdf-blob' }) },
    DriveApp: { Access: { ANYONE_WITH_LINK: 'lien' }, Permission: { VIEW: 'lecture' }, getFileById: id => id === 'ID-template.docx' ? template : fichiers[id] },
    Mail: { envoyer: m => mails.push(m) }, Store: { journal: (...a) => journal.push(a) },
    parametreAdresses_: id => id === 'diffusion.secretariat' ? [{ email: 'sec@x.dz' }, { email: 'autre@x.dz' }] : [],
    notifierGenere_: (app, sujet, dest, extra) => journal.push(['notifierGenere_', app, sujet, dest, extra]),
    emailSuspendu_: () => false,
    acces_: () => ({ logistique: 2 }), Auth: { userFromToken: t => ({ email: t }) },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(moteur, 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'RequeteTransport.gs'), 'utf8'), ctx);
  return { ctx, journal, mails, fichiers, ajouterFichier: (nom) => { fichiers['ID-' + nom] = faux(nom); } };
}

test('rtAppeler_ : droits insuffisants refusés, action inconnue refusée', () => {
  const m = monde(); m.ctx.acces_ = () => ({ logistique: 0 });
  assert.throws(() => vm.runInContext('rtAppeler_({ token: "x", fn: "genererDocument", args: [{}] })', m.ctx), /Droits insuffisants/);
  m.ctx.acces_ = () => ({ logistique: 2 });
  assert.throws(() => vm.runInContext('rtAppeler_({ token: "x", fn: "inconnue" })', m.ctx), /Action inconnue/);
});

test('rtAppeler_ : envoyerImpression et envoyerVersSecretariat passent par Mail.envoyer (respectent la suspension) ; listerRequetesGenerees indique l\'état', () => {
  const m = monde(); m.ajouterFichier('Requête_X.pdf');
  vm.runInContext('rtAppeler_({ token: "x", fn: "envoyerImpression", args: ["ID-Requête_X.pdf"] })', m.ctx);
  assert.strictEqual(m.mails.length, 1);
  vm.runInContext('rtAppeler_({ token: "x", fn: "envoyerVersSecretariat", args: ["ID-Requête_X.pdf"] })', m.ctx);
  assert.strictEqual(m.mails.length, 2); assert.strictEqual(m.mails[1].to, 'sec@x.dz,autre@x.dz');

  const r = vm.runInContext('rtAppeler_({ token: "x", fn: "listerRequetesGenerees" })', m.ctx);
  assert.strictEqual(r.email_suspendu, false);
  m.ctx.emailSuspendu_ = () => true;
  const r2 = JSON.parse(vm.runInContext('JSON.stringify(rtAppeler_({ token: "x", fn: "listerRequetesGenerees" }))', m.ctx));
  assert.strictEqual(r2.email_suspendu, true, 'Mail.envoyer refuserait aussi réellement, côté serveur, un envoi pendant la suspension');
});

test('rtAppeler_ : genererDocument journalise, même en cas d\'échec', () => {
  const m = monde();
  vm.runInContext('rtAppeler_({ token: "a@x.dz", fn: "genererDocument", args: [{ dateEntete: "19/11/2026", serviceLabel: "Service X", agent: "A", imputation: "1", vehicule: "Grue", periode: "p", nature: "n" }] })', m.ctx);
  assert.strictEqual(m.journal[0][0], 'requete_transport'); assert.strictEqual(m.journal[0][1], 'a@x.dz');
});
