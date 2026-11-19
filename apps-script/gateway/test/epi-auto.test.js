// Import automatique de la liste finale EPI : une fois par liste, sans bloquer le module, avec trace dans le journal.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'Epi.gs'), 'utf8');
const CSV = [['Genre', 'Mle', 'NOM', 'PRENOM', 'DIVISION', 'SERVICE', 'OBSERVATION', 'Model de Distribution', 'Pointure Chaussure', 'T-shirt · veste · combinaison (haut) Taille en chiffre EU', 'T-shirt · veste · combinaison (haut) taille en lettre USA', 'taille Parka'],
  ['H', '58622D', 'ARIGUE', 'IMAD', 'INFRA', 'ELCROMEC', '', 'ADMIN', '41', '42', 'L', 'XL'], ['H', '18018V', 'KHERFI', 'MOHAMMED ELWAHID', 'INFRA', '', '', 'ADMIN', '42', '46', 'XL', 'XL']];
function monde(options) {
  const props = {}, journal = [], ecrit = [], etat = { table: [{ email: 'ancien@x', haut: 'M' }], verrou: true };
  const ctx = { console, Auth: { userFromToken: () => ({ email: 's@x' }) }, acces_: () => ({ epi: 3 }), prop_: () => 'x', SCHEMA_: { TaillesEPI: ['email'] },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; } }) }, CacheService: { getScriptCache: () => ({ remove() {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => etat.verrou, releaseLock() {} }) },
    SpreadsheetApp: { openById: (id) => { if (options && options.illisible && id !== 'x') throw new Error('Accès refusé'); return { getSheets: () => [{ getDataRange: () => ({ getDisplayValues: () => CSV }) }], getSheetByName: () => ({ getLastColumn: () => 1, getMaxRows: () => 5, getRange: () => ({ getValues: () => [['email']], setValue() {}, setNumberFormat() {} }) }) }; } },
    Store: { table: n => n === 'Utilisateurs' ? [{ email: 'imad@x', nom: 'ARIGUE IMAD', matricule: '58622D', actif: 1 }] : etat.table, supprimerTout: () => { etat.table = []; }, maj: (n, c, v) => { ecrit.push([c.email, v]); etat.table.push(v); }, journal: (a, b, c) => journal.push(a) },
    Annuaire: { nomAffichable: n => n }, Droits: { roleCanon: r => r } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Mail.gs'), 'utf8').replace(/if \(typeof module[^\n]*\n/g, ''), ctx);
  vm.runInContext(src + '\nthis.prets = epiPrets_;', ctx);
  return { ctx, props, journal, ecrit, etat };
}
test('première utilisation du module : la base est remplacée d\'après la liste, une seule fois', () => {
  const m = monde(); m.ctx.prets(); m.ctx.prets(); m.ctx.prets();
  assert.equal(m.ecrit.length, 1); assert.equal(m.ecrit[0][1].haut, 'L'); assert.equal(m.ecrit[0][1].veste_cuir, '44'); assert.equal(m.etat.table.length, 1);
  assert.deepEqual(m.journal.filter(j => /epi_/.test(j)), ['epi_base_avant', 'epi_base_remplacee', 'epi_import_auto']); assert.ok(m.props.EPI_LISTE_AUTO);
});
test('liste illisible : le module continue, l\'échec est tracé et limité à 3 essais', () => {
  const m = monde({ illisible: true }); for (let i = 0; i < 6; i++) m.ctx.prets();
  assert.equal(m.journal.filter(j => j === 'epi_import_auto_echec').length, 3); assert.equal(m.etat.table.length, 1); assert.ok(!m.props.EPI_LISTE_AUTO);
});
test('verrou pris par un autre traitement : rien n\'est fait et rien ne casse', () => {
  const m = monde(); m.etat.verrou = false; m.ctx.prets(); assert.equal(m.ecrit.length, 0); assert.ok(!m.props.EPI_LISTE_AUTO);
});

test('relance de mise à jour par organisme : tout l\'organisme choisi (dossiers complets compris), jamais les prestataires, avec les tailles actuelles', () => {
  const m = monde(); const envoyes = [];
  m.ctx.MailApp = { getRemainingDailyQuota: () => 50, sendEmail: o => envoyes.push(o) };
  m.ctx.parametre_ = () => 'https://site/'; m.ctx.Annuaire.analyserEmail = e => ({ valide: true, propre: e });
  m.ctx.Droits.roleCanon = r => r; m.ctx.Epi_portee = null;
  const users = [{ email: 'a@x', nom: 'A', dependance: 'ACOSCO', role: 'agent', actif: 1 }, { email: 'b@x', nom: 'B', dependance: 'ACOSCO', role: 'agent', actif: 1 }, { email: 'c@x', nom: 'C', dependance: '', role: 'agent', actif: 1 }, { email: 'd@x', nom: 'D', dependance: 'ACOSCO', role: 'prestataire', actif: 1 }];
  m.ctx.Store.table = n => n === 'Utilisateurs' ? users : [{ email: 'a@x', haut: 'XL', pantalon: '46', chaussures: '41', veste_cuir: '44' }];
  vm.runInContext('this.relance = epiEnvoyerLien_;', m.ctx);
  const r = m.ctx.relance({ token: 't', mode: 'maj', organisme: 'ACOSCO' });
  assert.equal(r.envoyes, 2); assert.deepEqual(envoyes.map(e => e.to).sort(), ['a@x', 'b@x']);
  assert.match(envoyes.find(e => e.to === 'a@x').htmlBody, /<b>XL<\/b>/); assert.match(envoyes.find(e => e.to === 'a@x').htmlBody, /UK 44 · XL/); assert.match(envoyes[0].subject, /vérifiez vos tailles/);
  assert.match(envoyes.find(e => e.to === 'b@x').htmlBody, /Aucune taille/);
});
