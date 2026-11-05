// node --test apps-script/gateway/test/titreconge.test.js — titre de congé : validation, jours, compte de l'agent, absences injectées dans le planning.
const test = require('node:test');
const assert = require('node:assert');
global.Dates = require('../Dates.gs');
global.Cycle = require('../Cycle.gs');
const Planning = require('../Planning.gs');
const T = require('../TitresConge.gs');

test('valider : jours = retour − départ (08/06 → 11/06 = 3), dates obligatoires et cohérentes', () => {
  const ok = T.valider({ agent: 'SAHEB Abd Erraouf', fonction: 'TECHNICIEN PREPARATION', depart: '2026-06-08', retour: '2026-06-11', destination: 'OUARGLA', date: '2026-06-05' }, '2026-06-05');
  assert.strictEqual(ok.titre.jours, 3); assert.strictEqual(ok.titre.structure, 'INFRASTRUCTURES'); assert.strictEqual(ok.titre.date_doc, '2026-06-05');
  assert.ok(T.valider({ agent: '', depart: '2026-06-08', retour: '2026-06-11' }).erreur);
  assert.ok(/après/.test(T.valider({ agent: 'A', depart: '2026-06-11', retour: '2026-06-11' }).erreur));
  assert.ok(T.valider({ agent: 'A', depart: '2026-06-01', retour: '2026-12-31' }).erreur);
  assert.ok(T.valider({ agent: '=cmd', depart: '2026-06-08', retour: '2026-06-11' }).erreur);
});
test('trouverCompte : un seul compte actif, mots dans n\'importe quel ordre', () => {
  const us = [{ email: 'a@x.dz', nom: 'SAHEB Abd Erraouf', actif: 1 }, { email: 'b@x.dz', nom: 'DUPONT Jean', actif: 1 }, { email: 'c@x.dz', nom: 'DUPONT Jean', actif: 1 }, { email: 'd@x.dz', nom: 'OLD Agent', actif: 0 }];
  assert.strictEqual(T.trouverCompte('Abd Erraouf SAHEB', us).email, 'a@x.dz');
  assert.strictEqual(T.trouverCompte('DUPONT Jean', us).email, ''); assert.ok(/plusieurs/.test(T.trouverCompte('DUPONT Jean', us).raison));
  assert.ok(/aucun/.test(T.trouverCompte('INCONNU', us).raison)); assert.strictEqual(T.trouverCompte('OLD Agent', us).email, '');
});
test('chevauchement : le jour de retour libère la période suivante', () => {
  assert.strictEqual(T.chevauche({ depart: '2026-06-08', retour: '2026-06-11' }, { depart: '2026-06-11', retour: '2026-06-15' }), false);
  assert.strictEqual(T.chevauche({ depart: '2026-06-08', retour: '2026-06-11' }, { depart: '2026-06-10', retour: '2026-06-15' }), true);
});
test('injection : seuls les titres injectés de la personne donnent des absences, et le cycle de rotation n\'est pas décalé', () => {
  const titres = [{ statut: 'injecte', agent_email: 'A@x.dz', depart: '2026-10-05', retour: '2026-10-08' }, { statut: 'demande', agent_email: 'a@x.dz', depart: '2026-10-20', retour: '2026-10-25' }, { statut: 'injecte', agent_email: 'b@x.dz', depart: '2026-10-05', retour: '2026-10-08' }];
  const c = T.corrections(titres, 'a@x.dz');
  assert.deepStrictEqual(c.map(x => x.date), ['2026-10-05', '2026-10-06', '2026-10-07']); assert.ok(c.every(x => x.statut === 'ABS'));
  const rot = { statut: 'T', depuis: '2026-10-01', jours_travail: 28, jours_repos: 28 };
  const sans = Planning.grille(rot, [], '2026-10-01', 70), avec = Planning.grille(rot, c, '2026-10-01', 70);
  assert.strictEqual(avec.slice(4, 7), 'AAA'); assert.strictEqual(avec.slice(0, 4), sans.slice(0, 4)); assert.strictEqual(avec.slice(7), sans.slice(7));   // le reste du planning ne bouge pas
  assert.strictEqual(Planning.situation(rot, c, '2026-10-06').statut, 'ABS');
});
