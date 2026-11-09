// Réservation Bus : mail multi-trajets au format du secrétariat, validations.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = {}; vm.createContext(ctx);
['Reservation.gs', 'ReservationBus.gs'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx));
const B = ctx;
const P = (nom, fonction, extra) => Object.assign({ civ: 'M.', nom, fonction, societe: 'SONATRACH', rattache: false }, extra);

test('mail : deux trajets, date jj/mm/aaaa, puces « Nom . Fonction »', () => {
  const m = B.resaBusMail_({ trajets: [
    { depart: 'rns', destination: 'ouargla', date: '2026-11-10', personnes: [P('A B', 'Chef'), P('C D', 'Ingénieur')] },
    { depart: 'Hassi Messaoud', destination: 'RNS', date: '2026-11-10', personnes: [P('E F', 'Technicien')] }] });
  assert.strictEqual(m.sujet, 'Reservation bus RNS → OUARGLA / HASSI MESSAOUD → RNS'); assert.strictEqual(m.nb, 3);
  assert.ok(m.texte.startsWith('Bonjour ;'));
  assert.ok(m.texte.includes('réserver 3 places de bus sur les trajets suivants :'));
  assert.ok(m.texte.includes('RNS → OUARGLA  le 10/11/2026 au profit de :\n - A B . Chef\n - C D . Ingénieur'));
  assert.ok(m.texte.includes('HASSI MESSAOUD → RNS  le 10/11/2026 au profit de :\n - E F . Technicien'));
  assert.ok(m.texte.includes('Salutations .') && m.texte.includes('FO : 7743/5843'));
});
test('société hors SONATRACH et mention de rattachement', () => {
  const m = B.resaBusMail_({ trajets: [{ depart: 'RNS', destination: 'OUARGLA', date: '2026-11-10', personnes: [P('X <b>', 'Maçon', { societe: 'ACOSCO', rattache: true })] }] });
  assert.ok(m.texte.includes('une place de bus sur le trajet suivant'));
  assert.ok(m.texte.includes(' - X <b> . Maçon . ACOSCO . Rattaché à la division Infra')); assert.ok(m.html.includes('X &lt;b&gt;'));
});
test('erreurs claires', () => {
  assert.throws(() => B.resaBusMail_({ trajets: [] }), /au moins un trajet/);
  assert.throws(() => B.resaBusMail_({ trajets: [{ depart: 'RNS', destination: 'OUARGLA', date: '', personnes: [P('A', '')] }] }), /Date manquante \(trajet 1\)/);
  assert.throws(() => B.resaBusMail_({ trajets: [{ depart: 'RNS', destination: 'rns', date: '2026-11-10', personnes: [P('A', '')] }] }), /identiques/);
  assert.throws(() => B.resaBusMail_({ trajets: [{ depart: 'RNS', destination: 'X', date: '2026-11-10', personnes: [] }] }), /au moins une personne/);
  assert.throws(() => B.resaBusMail_({ trajets: [{ depart: 'RNS', destination: 'X', date: '2026-11-10', personnes: [P('A', ''), P(' ', '')] }] }), /nom est vide/);
  assert.throws(() => B.resaBusDate_('2026-02-31'), /invalide/);
});
test('adresse du prestataire', () => {
  assert.ok(B.resaBusEmailOk_('transport@exemple.dz')); assert.ok(!B.resaBusEmailOk_('a@b')); assert.ok(!B.resaBusEmailOk_('a@b.dz, c@d.dz'));
});
