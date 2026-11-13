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
test('saisie valide : structure par défaut, plus de mention « Édité par »', () => {
  const v = N.valider(base, '2026-11-03'); assert.ok(v.note, v.erreur);
  const r = N.remplacements(v.note);
  assert.strictEqual(r['{{CODE}}'], '4300045300'); assert.strictEqual(r['{{POSTE}}'], 'CHEF SERVICE CONSTRUCTION');
  assert.strictEqual(r['{{DU}}'], '15/10/2026'); assert.strictEqual(r['{{AU}}'], '08/11/2026'); assert.strictEqual(r['{{DATE}}'], '03/11/2026');
  assert.strictEqual(r['{{EDITE_PAR}}'], ''); assert.strictEqual(r['{{ABSENT_STRUCTURE}}'], 'INFRASTRUCTURES');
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
test('nom de famille composé : « BEN MESSAOUD Elfarouk » → « BEN MESSAOUD »', () => {
  assert.strictEqual(N.nomFamille('BEN MESSAOUD Elfarouk'), 'BEN MESSAOUD'); assert.strictEqual(N.nomFamille('HADJADJ LAMINE'), 'HADJADJ'); assert.strictEqual(N.nomFamille('AIT BELKACEM Yanis'), 'AIT BELKACEM'); assert.strictEqual(N.nomFamille('Ould'), 'Ould');
  assert.strictEqual(N.nomFichier(N.valider(Object.assign({}, base, { du: '2026-10-27' }), '2026-11-03').note), "Note d'intérim BEN MESSAOUD 2026-10-27");
});
test('modèle d\'origine sans zones : valeurs remplacées après chaque libellé, alignement (tabulations / espaces) conservé', () => {
  const n = N.valider(base, '2026-11-03').note;
  const lignes = ["Activite Exploration", "NOTE D'INTÉRIM", 'N° :               /2026', "Durant l'absence de Monsieur :\tHADJADJ LAMINE ", 'Fonction :\tCHEF DIVISION INFRASTRUCTURE  ', 'Structure :\tINFRASTRUCTURES ', 'Monsieur :\tREBAHI REDOUANE',
    'Fonction :\tCHEF SERVICE ELETROMECANIQUE', 'Structure :\tINFRASTRUCTURES', "Est chargé d'assurer l'intérim du poste : CHEF DIVISION INFRASTRUCTURE  ", 'Code Fonction :\t4300045000', 'Du : 08/11/2026\tAu :\t12/11/2026', 'Fait Rhourde-Nouss le : ', 'LE DIRECTEUR REGIONAL'];
  const appliquer = (t, edits) => edits.slice().sort((a, b) => b.debut - a.debut).reduce((x, e) => x.slice(0, e.debut) + e.texte + x.slice(e.fin), t);
  const edits = N.planParLibelles(lignes, n), res = lignes.map((t, i) => appliquer(t, edits.filter(e => e.para === i)));
  assert.strictEqual(res[3], "Durant l'absence de Monsieur :\tBEN MESSAOUD Elfarouk "); assert.strictEqual(res[4], 'Fonction :\tChef Service Construction  ');
  assert.strictEqual(res[6], 'Monsieur :\tHAMMAD Mohammed Yacine'); assert.strictEqual(res[7], 'Fonction :\tSuperviseur prestations travaux N2');
  assert.strictEqual(res[9], "Est chargé d'assurer l'intérim du poste : CHEF SERVICE CONSTRUCTION  "); assert.strictEqual(res[10], 'Code Fonction :\t4300045300');
  assert.strictEqual(res[11], 'Du : 15/10/2026\tAu :\t08/11/2026'); assert.strictEqual(res[12], 'Fait Rhourde-Nouss le : 03/11/2026'); assert.strictEqual(res[13], 'LE DIRECTEUR REGIONAL');
  const esp = N.planParLibelles(['Durant l\'absence de Monsieur :                 REBAHI REDOUANE', 'Code Fonction :                   4300045100', 'Du : 22 SEPTEMBRE 2026 Au : 18 OCTOBRE 2026'], n);
  assert.strictEqual(appliquer('Code Fonction :                   4300045100', esp.filter(e => e.para === 1)), 'Code Fonction :                   4300045300');
  assert.strictEqual(appliquer('Du : 22 SEPTEMBRE 2026 Au : 18 OCTOBRE 2026', esp.filter(e => e.para === 2)), 'Du : 15/10/2026 Au : 08/11/2026');
});

test('mention « Édité par » reconnue (espaces insécables, majuscules, autre nom), pas les libellés de la note', () => {
  const N = require('../NoteInterim.gs');
  ['Édité par : HAMZA LOUCIF', 'Edité par : HAMZA LOUCIF', 'Édité par : HAMZA LOUCIF', '  édité par HAMZA LOUCIF', 'Édité par : ZERROUKI AREZKI'].forEach(t => assert.ok(N.mentionEdite(t), t));
  ['Durant l\'absence de Monsieur : HADJADJ LAMINE', 'LE DIRECTEUR REGIONAL', 'Fait Rhourde-Nouss le : 13/11/2026', ''].forEach(t => assert.ok(!N.mentionEdite(t), t));
});
