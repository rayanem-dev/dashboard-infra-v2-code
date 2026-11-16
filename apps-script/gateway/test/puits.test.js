const test = require('node:test'), assert = require('node:assert');
const zlib = require('node:zlib');
const Geo = require('../../../js/puits-geo.js'), Kml = require('../../../js/puits-kml.js');
const P = require('../Puits.gs');

function placemark(nom, lon, lat, x, y, td) {
  return `<Placemark id="a"><name>${nom}</name><description><![CDATA[<html><body><table><tr><td></td><td>FID</td><td>0</td><td>UWI</td><td>${nom}</td><td>X</td><td>${x}</td><td>Y</td><td>${y}</td><td>TD_final</td><td>${td}</td></tr></table></body></html>]]></description><Point><coordinates>${lon},${lat},0</coordinates></Point></Placemark>`;
}
const KML = `<?xml version="1.0"?><kml><Document><Folder>${placemark('RN33', 6.7215, 29.6512, '279499,91', '3281999,99', 2910)}${placemark('RNSE53', 6.9, 29.5, '296350', '3272650', 0)}<Placemark><name>sans point</name></Placemark></Folder></Document></kml>`;

function faireKmz(kml, deflate) {
  const nom = Buffer.from('doc.kml'), data = Buffer.from(kml), comp = deflate ? zlib.deflateRawSync(data) : data;
  const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(deflate ? 8 : 0, 8); loc.writeUInt32LE(comp.length, 18); loc.writeUInt32LE(data.length, 22); loc.writeUInt16LE(nom.length, 26);
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(deflate ? 8 : 0, 10); cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(data.length, 24); cen.writeUInt16LE(nom.length, 28); cen.writeUInt32LE(0, 42);
  const corps = Buffer.concat([loc, nom, comp]), dir = Buffer.concat([cen, nom]);
  const fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(1, 8); fin.writeUInt16LE(1, 10); fin.writeUInt32LE(dir.length, 12); fin.writeUInt32LE(corps.length, 16);
  const b = Buffer.concat([corps, dir, fin]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}

test('kml : nom, position, X/Y et profondeur lus dans la description', () => {
  const l = Kml.lireKml(KML);
  assert.strictEqual(l.length, 2);
  assert.deepStrictEqual(l[0], { uwi: 'RN33', famille: 'RN', lat: 29.6512, lon: 6.7215, x: 279499.91, y: 3281999.99, td: 2910 });
  assert.strictEqual(l[1].famille, 'RNSE'); assert.strictEqual(l[1].td, 0);
});
test('kmz : zip compressé et zip stocké', async () => {
  for (const d of [true, false]) { const l = await Kml.lire('puits.kmz', faireKmz(KML, d)); assert.strictEqual(l.length, 2); assert.strictEqual(l[0].uwi, 'RN33'); }
});
test('kmz sans kml : erreur claire', () => { assert.throws(() => Kml.lireZip(new ArrayBuffer(40)), /zip illisible/); });
test('csv : séparateur ; , ou tabulation, virgule décimale', async () => {
  const l = await Kml.lire('p.csv', new TextEncoder().encode('uwi;lat;lon;x;y;td\nHA1;29,5;6,8;1;2;3000\nBAD;;;;;').buffer);
  assert.strictEqual(l.length, 1); assert.strictEqual(l[0].lat, 29.5); assert.strictEqual(l[0].famille, 'HA');
});
test('position hors limites ou nom vide refusés', () => {
  assert.strictEqual(Kml.normaliser({ uwi: 'A', lat: 95, lon: 1 }), null); assert.strictEqual(Kml.normaliser({ uwi: '', lat: 1, lon: 1 }), null);
});

test('géométrie : distance, cap, aller-retour de projection', () => {
  assert.ok(Math.abs(Geo.distance(29.5, 6.8, 29.5, 6.9) - 9690) < 60);   // 0,1° de longitude à 29,5° de latitude ≈ 9,7 km
  assert.strictEqual(Math.round(Geo.cap(29, 6, 30, 6)), 0); assert.strictEqual(Math.round(Geo.cap(29, 6, 29, 7)), 90);
  assert.strictEqual(Geo.pointCardinal(92), 'E'); assert.strictEqual(Geo.pointCardinal(359), 'N');
  const p = Geo.versPixels(29.56, 6.87, 12), q = Geo.depuisPixels(p.x, p.y, 12);
  assert.ok(Math.abs(q.lat - 29.56) < 1e-9 && Math.abs(q.lon - 6.87) < 1e-9);
  assert.strictEqual(Geo.texteDistance(420), '420 m'); assert.strictEqual(Geo.texteDistance(12400), '12 km'); assert.strictEqual(Geo.texteDistance(3200), '3.2 km');
});
test('zoom pour une boîte et tuiles', () => {
  const b = Geo.boite([{ lat: 29, lon: 6 }, { lat: 30, lon: 7 }]), z = Geo.zoomPour(b, 800, 600, 20);
  assert.ok(z > 6 && z < 10);
  const t = Geo.tuiles(5, 0, 0, 600, 300); assert.strictEqual(t.length, 3 * 2); assert.deepStrictEqual([t[0].x, t[0].y], [0, 0]);
});

test('import : ajoute, modifie, garde les absents (sauf retirer) et signale les doublons', () => {
  const ex = [P.puitsValider_({ uwi: 'A1', lat: 29, lon: 6, td: 100 }), P.puitsValider_({ uwi: 'B2', lat: 29.1, lon: 6.1 })];
  const imp = [P.puitsValider_({ uwi: 'a1', lat: 29, lon: 6, td: 100 }), P.puitsValider_({ uwi: 'B2', lat: 29.2, lon: 6.1 }), P.puitsValider_({ uwi: 'C3', lat: 29.3, lon: 6.3 }), P.puitsValider_({ uwi: 'C3', lat: 1, lon: 1 })];
  const f = P.puitsFusionner_(ex, imp, false);
  assert.deepStrictEqual([f.ajoutes.length, f.modifies.length, f.inchanges.length, f.doublons], [1, 1, 1, ['C3']]);
  assert.strictEqual(f.resultat.length, 3);
  const g = P.puitsFusionner_(ex.concat([P.puitsValider_({ uwi: 'Z9', lat: 2, lon: 2 })]), imp, false); assert.strictEqual(g.resultat.length, 4);
  const h = P.puitsFusionner_(ex.concat([P.puitsValider_({ uwi: 'Z9', lat: 2, lon: 2 })]), imp, true); assert.strictEqual(h.retires.length, 1); assert.strictEqual(h.resultat.length, 3);
});
test('validation côté passerelle : famille, bornes, virgule décimale', () => {
  assert.strictEqual(P.puitsValider_({ uwi: 'RNSE53', lat: '29,5', lon: '6,9', td: '3010.4' }).td, 3010);
  assert.strictEqual(P.puitsValider_({ uwi: 'RNSE53', lat: '29,5', lon: '6,9' }).famille, 'RNSE');
  assert.strictEqual(P.puitsValider_({ uwi: 'X', lat: 100, lon: 0 }), null);
});

test('tuiles : nom, adresse, validation de la grille et du lot', () => {
  assert.strictEqual(P.puitsTuileNom_(8, 130, 107), '8_130_107.png');
  assert.strictEqual(P.puitsTuileUrl_(P.PUITS_TUILES_MODELE_, 8, 130, 107), 'https://a.tile.opentopomap.org/8/130/107.png');
  assert.strictEqual(P.puitsTuilesValides_([{ z: 3, x: 7, y: 7 }, { z: 3, x: 7, y: 7 }], 16).length, 1);
  assert.throws(() => P.puitsTuilesValides_([{ z: 3, x: 8, y: 0 }], 16), /invalide/);
  assert.throws(() => P.puitsTuilesValides_([{ z: 18, x: 0, y: 0 }], 16), /invalide/);
  assert.throws(() => P.puitsTuilesValides_([{ z: 2.5, x: 0, y: 0 }], 16), /invalide/);
  assert.throws(() => P.puitsTuilesValides_([], 16), /Aucune/);
  assert.throws(() => P.puitsTuilesValides_(new Array(17).fill({ z: 1, x: 0, y: 0 }), 16), /Trop de tuiles/);
});
test('tuiles : cache Drive commun : lit ce qui existe, télécharge le reste UNE fois et le range dans le dossier du portail', () => {
  const crees = [], props = {}, octets = (s) => Array.from(Buffer.from(s));
  const dossier = { getId: () => 'DOS', isTrashed: () => false, createFile: (b) => { crees.push(b.nom); return {}; } };
  const parent = { getFoldersByName: () => ({ hasNext: () => false }), createFolder: (n) => { props.cree = n; return dossier; } };
  global.prop_ = () => 'DBID'; global.acces_ = () => ({ puits: 2 }); global.Auth = { userFromToken: () => ({ email: 'a@b' }) };
  global.PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) };
  const existant = { getName: () => '8_1_1.png', getBlob: () => ({ getBytes: () => octets('EXISTANT') }) };
  global.DriveApp = { getFileById: () => ({ getParents: () => ({ hasNext: () => true, next: () => parent }) }), getFolderById: () => dossier, getRootFolder: () => parent,
    searchFiles: (q) => { props.requete = q; let ok = true; return { hasNext: () => ok, next: () => { ok = false; return existant; } }; } };
  global.UrlFetchApp = { fetchAll: (reqs) => { props.urls = reqs.map(r => r.url); return reqs.map(() => ({ getResponseCode: () => 200, getHeaders: () => ({ 'Content-Type': 'image/png' }), getBlob: () => { const b = { nom: '', setName(n) { b.nom = n; return b; }, getBytes: () => octets('NOUVEAU') }; return b; } })); } };
  global.Utilities = { base64Encode: (a) => Buffer.from(a).toString('base64') };
  const r = P.puitsTuiles_({ token: 't', tuiles: [{ z: 8, x: 1, y: 1 }, { z: 8, x: 2, y: 2 }] });
  assert.strictEqual(props.cree, 'Carte des puits — fond de carte');            // créé dans le répertoire du portail (parent de Gateway_DB)
  assert.match(props.requete, /'DOS' in parents and trashed = false and \(title = '8_1_1.png' or title = '8_2_2.png'\)/);
  assert.deepStrictEqual(props.urls, ['https://a.tile.opentopomap.org/8/2/2.png']);   // seule la tuile manquante est téléchargée
  assert.deepStrictEqual(crees, ['8_2_2.png']);
  assert.deepStrictEqual(r.tuiles.map(t => t.etat), ['cache', 'telecharge']);
  assert.strictEqual(Buffer.from(r.tuiles[0].d, 'base64').toString(), 'EXISTANT'); assert.strictEqual(Buffer.from(r.tuiles[1].d, 'base64').toString(), 'NOUVEAU');
  const p2 = P.puitsTuiles_({ token: 't', preparer: true, tuiles: [{ z: 8, x: 1, y: 1 }] }); assert.strictEqual(p2.tuiles[0].d, undefined);   // préparer : rien n'est renvoyé
  global.acces_ = () => ({ puits: 1 }); assert.throws(() => P.puitsTuiles_({ token: 't', preparer: true, tuiles: [{ z: 1, x: 0, y: 0 }] }), /Droits insuffisants/);
});

test('lieux : ajout, modification, renommage et refus d\'un nom déjà pris', () => {
  const l = [P.puitsValider_({ uwi: 'RN1', lat: 29, lon: 6 }), P.puitsValider_({ uwi: 'RN2', lat: 29.1, lon: 6.1, type: 'Puits' })];
  const base = P.puitsValider_({ uwi: 'BASE1', lat: 29.5, lon: 6.5, type: 'Base', commentaire: 'Camp principal' });
  const a = P.puitsRemplacer_(l, '', base); assert.strictEqual(a.ajout, true); assert.strictEqual(a.liste.length, 3);
  assert.throws(() => P.puitsRemplacer_(l, '', P.puitsValider_({ uwi: 'rn2', lat: 1, lon: 1 })), /porte déjà le nom/);
  const m = P.puitsRemplacer_(l, 'RN1', P.puitsValider_({ uwi: 'RN1B', lat: 29.01, lon: 6.01 })); assert.strictEqual(m.ajout, false); assert.strictEqual(m.liste[0].uwi, 'RN1B'); assert.strictEqual(m.ancien.uwi, 'RN1');
  assert.throws(() => P.puitsRemplacer_(l, 'RN1', P.puitsValider_({ uwi: 'RN2', lat: 1, lon: 1 })), /porte déjà/);   // renommer vers un nom pris
  assert.throws(() => P.puitsRemplacer_(l, 'INCONNU', base), /introuvable/);
  const s = P.puitsRemplacer_(l, 'RN2', P.puitsValider_({ uwi: 'RN2', lat: 29.1, lon: 6.1, td: 3000 })); assert.strictEqual(s.liste[1].td, 3000);   // même nom : modification, pas doublon
});
test('type et commentaire : validés, et un import sans type ne les efface pas', () => {
  const v = P.puitsValider_({ uwi: 'B1', lat: 1, lon: 1, type: 'Campement', commentaire: 'x'.repeat(400) }); assert.strictEqual(v.type, 'Campement'); assert.strictEqual(v.commentaire.length, 300);
  const ex = [P.puitsValider_({ uwi: 'B1', lat: 1, lon: 1, type: 'Base', commentaire: 'Camp' })];
  const f = P.puitsFusionner_(ex, [P.puitsValider_({ uwi: 'B1', lat: 1, lon: 1 })], false); assert.strictEqual(f.inchanges.length, 1); assert.strictEqual(f.resultat[0].type, 'Base');
  const g = P.puitsFusionner_(ex, [P.puitsValider_({ uwi: 'B1', lat: 2, lon: 2 })], false); assert.strictEqual(g.resultat[0].type, 'Base'); assert.strictEqual(g.resultat[0].commentaire, 'Camp'); assert.strictEqual(g.resultat[0].lat, 2);
});
