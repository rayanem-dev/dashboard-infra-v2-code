// Sites concernés par l'accès : cases OUI / NON de l'autorisation, ligne des sites du macaron (maquettes de tableaux Google Docs).
const test = require('node:test');
const assert = require('node:assert');
global.pecSansContrat_ = o => String(o || '').trim().indexOf('Visite sur site') === 0;
const C = require('../Code.js');
function cellule(t, gras) { const o = { t, gras: !!gras }; return { getText: () => o.t, editAsText: () => ({ setText(x) { o.t = x; return this; }, setBold(b) { o.gras = b; return this; }, replaceText(re, r) { o.t = o.t.replace(new RegExp(re), r); return this; }, insertText(i, x) { o.t = o.t.slice(0, i) + x + o.t.slice(i); return this; } }), _o: o }; }
function tableau(lignes) { return { getNumRows: () => lignes.length, getRow: i => ({ getNumCells: () => lignes[i].length, getCell: j => lignes[i][j] }) }; }
const corps = tabs => ({ getTables: () => tabs, getText: () => 'x CONTRAT : 30.INFRA.24 - GLOBI CORP\n' });
test('autorisation : ☒ OUI en gras si coché, ☒ NON en gras sinon', () => {
  const l = C.SITES_AUTORISATION.map(s => [cellule(s), cellule('OUI'), cellule('NON')]);
  const b = corps([tableau(l)]);
  assert.strictEqual(C.appliquerSitesAutorisation_(b, ['cth', 'Base de vie centrale']), 10);
  const parSite = s => l.find(x => x[0].getText() === s);
  assert.strictEqual(parSite('CTH')[1].getText(), '☒ OUI'); assert.strictEqual(parSite('CTH')[1]._o.gras, true); assert.strictEqual(parSite('CTH')[2].getText(), '☐ NON');
  assert.strictEqual(parSite('GPL')[1].getText(), '☐ OUI'); assert.strictEqual(parSite('GPL')[2].getText(), '☒ NON'); assert.strictEqual(parSite('GPL')[2]._o.gras, true);
  const lu = C.lireSitesAutorisation_(b);
  assert.deepStrictEqual(C.SITES_AUTORISATION.filter(s => lu[s]), ['Base de vie centrale', 'CTH']);
  C.appliquerSitesAutorisation_(b, []); assert.strictEqual(C.lireSitesAutorisation_(b).CTH, false);   // se réapplique sans doublon
  assert.strictEqual(parSite('CTH')[1].getText(), '☐ OUI');
});
test('macaron : ☒ / ☐ devant les noms, sans doublon, sites sans équivalent laissés tels quels', () => {
  const noms = ['Base de vie centrale', 'Direction Régionale', 'Base annexe I', 'Base annexe II', 'CSC', 'CPF', 'PHASE A', 'GPL', 'CTH'].map(n => cellule(n, true));
  const b = corps([tableau([noms])]);
  assert.strictEqual(C.appliquerSitesMacaron_(b, ['UTG Phase A', 'Base de vie annexe 01']), 8);
  const t = n => noms.find(c => c._o.t.indexOf(n) !== -1)._o.t;
  assert.strictEqual(t('PHASE A'), '☒ PHASE A'); assert.strictEqual(t('annexe I') , '☒ Base annexe I'); assert.strictEqual(t('GPL'), '☐ GPL'); assert.strictEqual(t('CPF'), 'CPF');
  C.appliquerSitesMacaron_(b, ['UTG Phase A']); assert.strictEqual(t('PHASE A'), '☒ PHASE A'); assert.strictEqual(t('annexe I'), '☐ Base annexe I');
});
test('contrat lu dans l\'autorisation et clé de site', () => {
  assert.strictEqual(C.contratDeAutorisation_(corps([])), '30.INFRA.24');
  assert.strictEqual(C.cleSite_('☒ POSTE  blindé'), 'poste blinde');
});

test('clé de contrat pour les sites : numéro ; « Visite sur site - Organisme » pour une visite', () => {
  assert.strictEqual(C.cleSitesPrestataire_('53.INFRA.25 - ETB ZATOUT - Terrassement'), '53.INFRA.25');
  assert.strictEqual(C.cleSitesPrestataire_('Visite sur site - Organisme X'), 'Visite sur site - Organisme X');
  const b = { getText: () => 'CONTRAT : Visite sur site - Organisme X\n' };
  assert.strictEqual(C.contratDeAutorisation_(b), 'Visite sur site - Organisme X');
});
test('travail de nuit : ligne ajoutée au tableau des sites, ☒ OUI en gras si coché, ☒ NON sinon, sans doublon ni effet sur les sites', () => {
  const l = C.SITES_AUTORISATION.map(s => [cellule(s), cellule('OUI'), cellule('NON')]);
  const copie = () => [cellule('CTH'), cellule('OUI'), cellule('NON')];
  const rows = l.map(r => ({ getNumCells: () => 3, getCell: j => r[j], copy: () => { const c = copie(); return { getNumCells: () => 3, getCell: j => c[j], _c: c }; } }));
  const tab = { getNumRows: () => rows.length, getRow: i => rows[i], appendTableRow: r => { rows.push(r); return r; } };
  const b = corps([tab]);
  assert.strictEqual(C.appliquerTravailNuit_(b, true), 1);
  const nuit = rows[rows.length - 1]._c;
  assert.strictEqual(nuit[0].getText(), 'TRAVAIL DE NUIT'); assert.strictEqual(nuit[1].getText(), '☒ OUI'); assert.strictEqual(nuit[1]._o.gras, true); assert.strictEqual(nuit[2].getText(), '☐ NON');
  C.appliquerTravailNuit_(b, false); assert.strictEqual(rows.length, C.SITES_AUTORISATION.length + 1);   // pas de seconde ligne
  assert.strictEqual(nuit[1].getText(), '☐ OUI'); assert.strictEqual(nuit[2].getText(), '☒ NON'); assert.strictEqual(nuit[2]._o.gras, true);
  assert.strictEqual(C.appliquerSitesAutorisation_(b, ['CTH']), 10);   // les sites ne voient pas la ligne
});
