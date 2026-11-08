const test = require('node:test'), assert = require('node:assert');
const { rdPlan_, rdNettoyer_ } = require('../RapportDiapos.gs');
const rap = { debut: '2026-10-10', fin: '2026-10-16', groupes: [{ titre: 'DAO et CF', dossiers: Array.from({ length: 8 }, (_, i) => ({ numero: 'N' + i, intitule: 'Dossier ' + i, pct: 10 * i + 5, commentaire: 'c' + i, change: i === 0 })) }, { titre: 'Autres', dossiers: [] }] };
test('nettoyage : groupes vides retirés, pourcentage borné, refus si aucun dossier', () => {
  const r = rdNettoyer_(Object.assign({}, rap, { groupes: rap.groupes.concat([{ titre: 'X', dossiers: [{ pct: 250 }] }]) }));
  assert.strictEqual(r.groupes.length, 2); assert.ok(r.groupes[1].dossiers[0].pct < 100);
  assert.throws(() => rdNettoyer_({ groupes: [{ titre: 'A', dossiers: [] }] }), /Aucun dossier/);
});
test('plan : 8 dossiers = 2 diapositives, tout reste dans la page 720 × 540, gras seulement pour le dossier modifié', () => {
  const plan = rdPlan_(rdNettoyer_(rap));
  assert.strictEqual(plan.length, 2);
  plan.forEach(d => d.elements.forEach(e => { assert.ok(e.x >= 0 && e.x + e.w <= 720 && e.y >= 0 && e.y + (e.h || 0) <= 540, JSON.stringify(e)); }));
  const com = plan[0].elements.filter(e => e.t === 'rect' && e.texte && /^c\d$/.test(e.texte));
  assert.deepStrictEqual(com.map(e => e.gras), [true, false, false, false, false, false]);
  assert.match(plan[0].note, /^diapos-cpm-auto semaine=2026-10-10/);
});

test('diapositives : les dossiers « Non démarré » ne sont pas repris, les autres dossiers non achevés le restent', () => {
  const RD = require('../../../js/rapportdiapos.js'), S = require('../../../js/synthese.js');
  const ligne = (num, statut, pct) => ['', 'DAO', num, 'Dossier ' + num, '', '', '', pct, statut, ''];
  const rows = [['', 'Type', 'N°', 'Intitulé', '', '', '', 'Avancement', 'Statut', 'Commentaire'], ligne('1', 'Non démarré', '0%'), ligne('2', 'En cours', '30%'), ligne('3', 'NON DÉMARRÉ', '0'), ligne('4', 'Attribué', '10%'), ligne('5', 'En exécution', '100%')];
  const r = RD.preparer(rows, [], '2026-10-24', { groupeRapport: () => 'daocf', cleStatut: S.cleStatut });
  assert.deepStrictEqual(r.groupes[0].dossiers.map(d => d.numero), ['2', '4']);
});

test('plan : un commentaire long n\'est jamais coupé, sa ligne grandit et tout reste dans la page', () => {
  const long = 'Visa de conformité avec réserves non suspensives accordé par le CCA le 18/10/2026. Les réserves ayant été levées, le contrat a été transmis à l\'entrepreneur pour signature, puis envoyé au siège à Alger';
  const plan = rdPlan_(rdNettoyer_({ debut: '2026-10-31', fin: '2026-11-06', groupes: [{ titre: 'Contrats', dossiers: [{ numero: '1', intitule: 'A', pct: 97, commentaire: long }, { numero: '2', intitule: 'B', pct: 98, commentaire: 'court' }] }] }));
  const tous = plan[0].elements.map(e => e.texte || '').join(' ');
  assert.ok(tous.includes('puis envoyé au siège à Alger') && !tous.includes('…'));
  plan.forEach(d => d.elements.forEach(e => assert.ok(e.y + (e.h || 0) <= 540, JSON.stringify(e))));
});
