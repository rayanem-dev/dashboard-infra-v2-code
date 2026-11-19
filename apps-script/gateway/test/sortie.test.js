// Documents générés (Sortie.gs) : étiquette par préfixe de nom, puis les actions de la passerelle dans un faux monde (vm).
const test = require('node:test'), assert = require('node:assert');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const Sortie = require('../Sortie.gs');

test('Sortie.type : étiquette d\'après le préfixe du nom de fichier, « Document » sinon', () => {
  assert.strictEqual(Sortie.type('Bon_de_sortie_Dupont_2026-11-19_1200.pdf'), 'Bon de sortie');
  assert.strictEqual(Sortie.type('DOTATION_VIVRES_S1_19-11-2026.pdf'), 'Dotation');
  assert.strictEqual(Sortie.type('Fiche_evaluation_ETB_X_53-25_2026-11.pdf'), 'Fiche d\'évaluation');
  assert.strictEqual(Sortie.type('Requête_Service_X_19-11-2026.pdf'), 'Requête de transport');
  assert.strictEqual(Sortie.type('PEC_Dupont_2026-11-19.pdf'), 'Prise en charge');
  assert.strictEqual(Sortie.type('Autorisation_Dupont_2026-11-19.pdf'), 'Autorisation d\'accès');
  assert.strictEqual(Sortie.type('Macaron_Dupont_2026-11-19.pdf'), 'Macaron');
  assert.strictEqual(Sortie.type('autre_chose.pdf'), 'Document');
  assert.strictEqual(Sortie.type(''), 'Document');
});

class FauxFichier {
  constructor(nom, mime) { this.nom = nom; this.mime = mime || 'application/pdf'; this.corbeille = false; this.t = ++FauxFichier.n; }
  getId() { return 'ID-' + this.nom; } getName() { return this.nom; } getMimeType() { return this.mime; }
  getDateCreated() { return new Date(2026, 10, this.t); } getBlob() { return { getBytes: () => Buffer.from('PDF:' + this.nom) }; }
  setTrashed(v) { this.corbeille = v; return this; }
  getParents() { const dossier = this.dossier; let d = !!dossier; return { hasNext: () => d, next: () => { d = false; return dossier; } }; }
}
FauxFichier.n = 0;
function monde(opts) {
  opts = opts || {};
  const journal = [], mails = [];
  const dossier = {
    id: 'DOSSIER-SORTIE',
    getId: () => 'DOSSIER-SORTIE',
    getFiles: () => { let i = 0; return { hasNext: () => i < fichiers.length, next: () => fichiers[i++] }; },
  };
  const fichiers = (opts.fichiers || []).map(n => { const f = new FauxFichier(n); f.dossier = dossier; return f; });
  const index = {}; fichiers.forEach(f => { index[f.getId()] = f; });
  const ctx = {
    console,
    MimeType: { PDF: 'application/pdf' },
    Utilities: { formatDate: () => '19/11/2026 10:00', base64Encode: b => 'B64:' + b.toString() },
    Session: { getScriptTimeZone: () => 'Africa/Algiers' },
    parametre_: id => (opts.parametres || {})[id] || '',
    parametreAdresses_: id => (opts.adresses || {})[id] || [],
    admin_: () => ({ email: opts.email || 'admin@x.dz' }),
    DriveApp: {
      getFolderById: id => { if (!opts.sansDossier && id === 'DOSSIER-SORTIE-ID') return dossier; throw new Error('dossier introuvable'); },
      getFileById: id => { const f = index[id]; if (!f) throw new Error('fichier introuvable'); return f; },
    },
    Mail: { envoyer: m => mails.push(m) },
    Store: { journal: (a, e, d) => journal.push([a, e, d]) },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Sortie.gs'), 'utf8'), ctx);
  /** Exécute `expr` dans le faux monde et renvoie un objet/tableau NATIF (JSON), pour éviter les faux échecs dus au « realm » de vm. */
  const run = expr => JSON.parse(vm.runInContext('JSON.stringify(' + expr + ')', ctx));
  return { ctx, run, journal, mails, fichiers };
}

test('sortieListe_ : regle=false sans dossier réglé ; sinon la liste, du plus récent au plus ancien, PDF seulement', () => {
  const sans = monde({ parametres: {} });
  assert.deepStrictEqual(sans.run('sortieListe_({})'), { fichiers: [], regle: false, email_suspendu: false });

  const m = monde({ parametres: { 'sortie.dossier_id': 'DOSSIER-SORTIE-ID' }, fichiers: ['PEC_A.pdf', 'Bon_de_sortie_B.pdf'] });
  const r = m.run('sortieListe_({})');
  assert.strictEqual(r.regle, true);
  assert.strictEqual(r.email_suspendu, false);
  assert.deepStrictEqual(r.fichiers.map(f => [f.nom, f.type]), [['Bon_de_sortie_B', 'Bon de sortie'], ['PEC_A', 'Prise en charge']]);
});
test('sortieListe_ : email_suspendu reflète l\'interrupteur général (Paramètres → « Envoi d\'e-mail »)', () => {
  const m = monde({ parametres: { 'sortie.dossier_id': 'DOSSIER-SORTIE-ID' }, fichiers: ['PEC_A.pdf'] });
  m.ctx.emailSuspendu_ = () => true;
  assert.strictEqual(m.run('sortieListe_({})').email_suspendu, true);
});

test('sortieImprimer_ : contenu en base64 ; refuse un fichier hors du dossier de sortie', () => {
  const m = monde({ parametres: { 'sortie.dossier_id': 'DOSSIER-SORTIE-ID' }, fichiers: ['PEC_A.pdf'] });
  const r = m.run('sortieImprimer_({ id: "ID-PEC_A.pdf" })');
  assert.strictEqual(r.nom, 'PEC_A.pdf'); assert.ok(r.base64.indexOf('B64:') === 0);
  m.ctx.DriveApp.getFileById = () => ({ getParents: () => ({ hasNext: () => false }) });
  assert.throws(() => vm.runInContext('sortieImprimer_({ id: "AUTRE" })', m.ctx), /n'appartient pas/);
});

test('sortieEnvoyer_ : envoie au secrétariat réglé dans Paramètres, journalise, refuse sans boîte réglée', () => {
  const m = monde({ parametres: { 'sortie.dossier_id': 'DOSSIER-SORTIE-ID' }, fichiers: ['Bon_de_sortie_X.pdf'], adresses: { 'diffusion.secretariat': [{ email: 'sec@x.dz' }, { email: 'autre@x.dz' }] } });
  vm.runInContext('sortieEnvoyer_({ id: "ID-Bon_de_sortie_X.pdf" })', m.ctx);
  assert.strictEqual(m.mails.length, 1); assert.strictEqual(m.mails[0].to, 'sec@x.dz,autre@x.dz'); assert.match(m.mails[0].subject, /^Bon de sortie/);
  assert.deepStrictEqual(m.journal[0], ['sortie_envoi', 'admin@x.dz', 'Bon_de_sortie_X.pdf']);

  const sansAdresse = monde({ parametres: { 'sortie.dossier_id': 'DOSSIER-SORTIE-ID' }, fichiers: ['Bon_de_sortie_X.pdf'] });
  assert.throws(() => vm.runInContext('sortieEnvoyer_({ id: "ID-Bon_de_sortie_X.pdf" })', sansAdresse.ctx), /secrétariat/);
});

test('sortieSupprimer_ : met le fichier à la corbeille et journalise', () => {
  const m = monde({ parametres: { 'sortie.dossier_id': 'DOSSIER-SORTIE-ID' }, fichiers: ['Macaron_X.pdf'] });
  vm.runInContext('sortieSupprimer_({ id: "ID-Macaron_X.pdf" })', m.ctx);
  assert.strictEqual(m.fichiers[0].corbeille, true);
  assert.deepStrictEqual(m.journal[0], ['sortie_suppr', 'admin@x.dz', 'Macaron_X.pdf']);
});

test('sortieDeposer_ : dépose une copie dans le dossier commun (documents générés par la passerelle elle-même, ex. Note d\'intérim) ; silencieux sans dossier réglé ou en cas d\'erreur', () => {
  const m = monde({ parametres: { 'sortie.dossier_id': 'DOSSIER-SORTIE-ID' } });
  const deposes = [];
  m.ctx.DriveApp.getFolderById = id => ({ createFile: blob => { deposes.push([id, blob]); return { setName: nom => { deposes[deposes.length - 1].push(nom); } }; } });
  vm.runInContext('sortieDeposer_({ getBlob: () => "B", getName: () => "Note_X.pdf" })', m.ctx);
  assert.deepStrictEqual(deposes, [['DOSSIER-SORTIE-ID', 'B', 'Note_X.pdf']]);

  const sans = monde({ parametres: {} });
  assert.doesNotThrow(() => vm.runInContext('sortieDeposer_({ getBlob: () => "B", getName: () => "Note_X.pdf" })', sans.ctx), 'sans dossier réglé : rien ne doit lever');

  const casse = monde({ parametres: { 'sortie.dossier_id': 'DOSSIER-SORTIE-ID' } });
  casse.ctx.DriveApp.getFolderById = () => { throw new Error('Drive indisponible'); };
  assert.doesNotThrow(() => vm.runInContext('sortieDeposer_({ getBlob: () => "B", getName: () => "N.pdf" })', casse.ctx), 'une panne du dépôt commun ne doit jamais faire échouer la génération');
});

test('sortieToutSupprimer_ : met tout à la corbeille, compte les fichiers, « 0 fichier » sans dossier réglé', () => {
  const sans = monde({ parametres: {} });
  assert.deepStrictEqual(sans.run('sortieToutSupprimer_({})'), { message: '0 fichier supprimé.' });

  const m = monde({ parametres: { 'sortie.dossier_id': 'DOSSIER-SORTIE-ID' }, fichiers: ['A.pdf', 'B.pdf', 'C.pdf'] });
  const r = m.run('sortieToutSupprimer_({})');
  assert.strictEqual(r.message, '3 fichier(s) supprimé(s).');
  assert.ok(m.fichiers.every(f => f.corbeille));
});
