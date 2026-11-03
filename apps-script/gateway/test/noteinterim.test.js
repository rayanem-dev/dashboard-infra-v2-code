// node --test apps-script/gateway/test/noteinterim.test.js
const test = require('node:test');
const assert = require('node:assert');
const N = require('../NoteInterim.gs');

const base = { poste: 'construction', absent_nom: 'BEN MESSAOUD Elfarouk', absent_fonction: 'Chef Service Construction', interim_nom: 'HAMMAD Mohammed Yacine', interim_fonction: 'Superviseur prestations travaux N2', du: '2026-10-15', au: '2026-11-08' };
test('codes fonction appris des modèles de la division', () => {
  assert.deepStrictEqual(N.liste().map(p => p.code), ['4300045000', '4300045100', '4300045200', '4300045300']);
  assert.strictEqual(N.POSTES.division.libelle, 'CHEF DIVISION INFRASTRUCTURE');
});
test('poste reconnu d\'après la fonction ou le service', () => {
  assert.strictEqual(N.posteDe('Chef Service Construction'), 'construction');
  assert.strictEqual(N.posteDe('CHEF SCE ELECTROMECAN N3'), 'electromecanique');
  assert.strictEqual(N.posteDe('Chef Service Travaux entretien /PI'), 'entretien');
  assert.strictEqual(N.posteDe('CHEF DIVISION INFRASTRUCTURE'), 'division');
  assert.strictEqual(N.posteDe('Superviseur prestations travaux N2'), '');
});
test('saisie valide : structure par défaut, « Édité par » = la personne qui part en congé', () => {
  const v = N.valider(base, '2026-11-03'); assert.ok(v.note, v.erreur);
  const r = N.remplacements(v.note);
  assert.strictEqual(r['{{CODE}}'], '4300045300'); assert.strictEqual(r['{{POSTE}}'], 'CHEF SERVICE CONSTRUCTION');
  assert.strictEqual(r['{{DU}}'], '15/10/2026'); assert.strictEqual(r['{{AU}}'], '08/11/2026'); assert.strictEqual(r['{{DATE}}'], '03/11/2026');
  assert.strictEqual(r['{{EDITE_PAR}}'], 'BEN MESSAOUD ELFAROUK'); assert.strictEqual(r['{{ABSENT_STRUCTURE}}'], 'INFRASTRUCTURES');
});
test('refus : poste, personnes, dates, même personne, valeurs piégées', () => {
  const e = d => (N.valider(Object.assign({}, base, d), '2026-11-03').erreur || '');
  assert.match(e({ poste: 'x' }), /poste/); assert.match(e({ absent_nom: '' }), /part en congé/); assert.match(e({ interim_nom: '' }), /intérim/);
  assert.match(e({ interim_nom: 'Elfarouk Ben Messaoud' }), /ne peut pas être celle/); assert.match(e({ du: '15/10/2026' }), /AAAA-MM-JJ/);
  assert.match(e({ au: '2026-10-01' }), /postérieure/); assert.match(e({ interim_fonction: '=1+1' }), /invalide/); assert.match(e({ interim_fonction: '' }), /fonction/);
});
test('nom du fichier : « Note d\'intérim NOM date » (nom de la personne absente, date ISO)', () => {
  assert.strictEqual(N.nomFichier(N.valider(Object.assign({}, base, { absent_nom: 'Hadjadj Lamine', du: '2026-10-15' }), '2026-11-03').note), "Note d'intérim HADJADJ 2026-10-15");
});
test('même personne : mots dans un autre ordre, accents indifférents', () => {
  assert.ok(N.memePersonne('Hammad Mohammed Yacine', 'YACINE hammad Mohammed')); assert.ok(!N.memePersonne('A B', 'A C'));
});
