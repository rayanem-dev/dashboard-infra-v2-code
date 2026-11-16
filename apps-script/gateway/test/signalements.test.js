const test = require('node:test'), assert = require('node:assert');
const Signal = require('../Signalements.gs');

test('validation : catégorie, lieu obligatoire, position cohérente, description pour « autre »', () => {
  assert.throws(() => Signal.valider({}), /Choisissez/);
  assert.throws(() => Signal.valider({ categorie: 'dessablage' }), /où/);
  assert.throws(() => Signal.valider({ categorie: 'autre', puits: 'RN1' }), /Choisissez ou décrivez/);
  assert.strictEqual(Signal.valider({ categorie: 'autre', puits: 'RN1', sous_type: 'Plateforme à réparer' }).sous_type, 'Plateforme à réparer');
  assert.strictEqual(Signal.titre({ categorie: 'autre', sous_type: 'Plateforme à réparer', puits: 'RN1' }), 'Travaux : Plateforme à réparer — RN1');
  assert.throws(() => Signal.valider({ categorie: 'route', lat: 29 }), /Position invalide/);
  assert.throws(() => Signal.valider({ categorie: 'route', lat: 99, lon: 6 }), /Position invalide/);
  const s = Signal.valider({ categorie: 'dessablage', sous_type: 'mecanique', puits: ' RN33 ', lat: '29,5', lon: 6.8, precision: 12.4, urgence: 'urgent', description: '  sable   sur la plateforme ' });
  assert.deepStrictEqual([s.sous_type, s.puits, s.lat, s.precision, s.urgence, s.description], ['mecanique', 'RN33', 29.5, 12, 'urgent', 'sable sur la plateforme']);
  assert.strictEqual(Signal.valider({ categorie: 'dessablage', lieu: 'piste nord' }).sous_type, 'inconnu');
  assert.strictEqual(Signal.valider({ categorie: 'route', lieu: 'x', sous_type: 'manuel' }).sous_type, '');   // le sous-type ne vaut que pour un dessablage
});
const CFG = { service: [{ email: 'service@x.dz' }], conducteurs: [{ email: 'cond1@x.dz' }, { email: 'COND2@x.dz' }], urgence: [{ email: 'chef@x.dz' }], prestataire: 'presta@y.dz', prestataire_auto: false };
const dess = (o) => Object.assign({ categorie: 'dessablage', urgence: 'normal' }, o);
test('alertes : dessablage → conducteurs désignés, service en copie, jamais le prestataire sans réglage', () => {
  const d = Signal.destinataires(dess({}), CFG);
  assert.deepStrictEqual(d.to, ['cond1@x.dz', 'COND2@x.dz']); assert.deepStrictEqual(d.cc, ['service@x.dz']);
});
test('alertes : route barrée → service (pas de conducteur de dessablage) + adresse d\'urgence', () => {
  const d = Signal.destinataires({ categorie: 'route', urgence: 'normal' }, CFG);
  assert.deepStrictEqual(d.to, ['service@x.dz']); assert.deepStrictEqual(d.cc, ['chef@x.dz']);
});
test('alertes : dessablage urgent ajoute l\'adresse d\'urgence ; mode automatique ajoute le prestataire', () => {
  const d = Signal.destinataires(dess({ urgence: 'urgent' }), Object.assign({}, CFG, { prestataire_auto: true }));
  assert.deepStrictEqual(d.cc, ['service@x.dz', 'chef@x.dz', 'presta@y.dz']);
  assert.deepStrictEqual(Signal.destinataires({ categorie: 'route', urgence: 'normal' }, Object.assign({}, CFG, { prestataire_auto: true })).cc, ['chef@x.dz']);   // pas de prestataire pour une route
});
test('alertes : sans conducteur désigné le service reçoit seul ; adresses invalides et doublons écartés ; rien de configuré = personne', () => {
  const d = Signal.destinataires(dess({}), { service: [{ email: 'service@x.dz' }, { email: 'SERVICE@x.dz' }, { email: 'pas-une-adresse' }], conducteurs: [], urgence: [] });
  assert.deepStrictEqual([d.to, d.cc], [['service@x.dz'], []]);
  assert.deepStrictEqual(Signal.destinataires(dess({}), { service: [], conducteurs: [], urgence: [] }), { to: [], cc: [] });
});
test('message : sujet, position cliquable et lien de suivi, texte échappé en HTML', () => {
  const m = Signal.message({ categorie: 'route', sous_type: '', urgence: 'urgent', puits: 'RN33', lieu: '', lat: 29.5, lon: 6.8, precision: 8, description: '<b>piste</b> barrée' }, 'Karim B.', 'https://s/signalements.html?id=S-1');
  assert.match(m.sujet, /^⚠ Alerte terrain : Route barrée ou ensablée — RN33/);
  assert.match(m.texte, /Carte : https:\/\/www.google.com\/maps\?q=29.5,6.8/); assert.match(m.texte, /Suivre et traiter : https:\/\/s\/signalements.html\?id=S-1/);
  assert.ok(m.html.includes('&lt;b&gt;piste') && !m.html.includes('<b>piste'));
});
test('statuts : transitions permises', () => {
  assert.ok(Signal.transitionOk('ouvert', 'pris') && Signal.transitionOk('pris', 'realise') && Signal.transitionOk('realise', 'ouvert'));
  assert.ok(!Signal.transitionOk('realise', 'pris') && !Signal.transitionOk('annule', 'realise') && !Signal.transitionOk('ouvert', 'ouvert'));
});
