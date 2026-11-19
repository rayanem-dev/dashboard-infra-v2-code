// node --test apps-script/gateway/test/envoiexterne.test.js
const test = require('node:test');
const assert = require('node:assert');
const E = require('../EnvoiExterne.gs'), S = require('../RapportSecretariat.gs'), Rapports = require('../Rapports.gs');

const CLE = 'cle-secrete-de-test-123';
const ok = { cle: CLE, app: 'requete-transport', sujet: 'Requête Transport - Requête_Service_Travaux_Entretien_04/11/2026.pdf', dest: ['sec.infra.rns@gmail.com'] };
test('notification d\'une application séparée : clé obligatoire et exacte, application connue, sujet et destinataire valides', () => {
  assert.deepStrictEqual(E.valider(ok, CLE), { app: 'requete-transport', sujet: ok.sujet, dest: ['sec.infra.rns@gmail.com'], evenement: 'envoyee', par: '' });
  assert.match(E.valider(ok, '').erreur, /non configurée/);                         // sans clé configurée : tout est refusé
  assert.match(E.valider(Object.assign({}, ok, { cle: 'autre' }), CLE).erreur, /refusée/); assert.match(E.valider({ app: ok.app, sujet: 'x', dest: ['a@b.dz'] }, CLE).erreur, /refusée/);
  assert.match(E.valider(Object.assign({}, ok, { app: 'pirate' }), CLE).erreur, /inconnue/); assert.match(E.valider(Object.assign({}, ok, { sujet: ' ' }), CLE).erreur, /Sujet/);
  assert.match(E.valider(Object.assign({}, ok, { dest: ['pas-une-adresse'] }), CLE).erreur, /Destinataire/);
  assert.deepStrictEqual(E.valider(Object.assign({}, ok, { dest: 'A@x.dz; b@y.dz' }), CLE).dest, ['a@x.dz', 'b@y.dz']);
  assert.ok(E.memeCle('abc', 'abc') && !E.memeCle('abc', 'abd') && !E.memeCle('abc', 'ab'));
});
test('rapport du secrétariat : les envois des applications séparées sont comptés avec leur type', () => {
  const j = '2026-11-04', env = [
    { date: j, action: 'diffusion_externe', email: 'requete-transport', detail: 'Requête Transport - Requête_Service_Travaux_Entretien_04/11/2026.pdf → sec.infra.rns@gmail.com' },
    { date: j, action: 'diffusion_externe', email: 'dotation', detail: 'Dotation — DOTATION_Service_X → sec.infra.rns@gmail.com, autre@x.dz' },
    { date: j, action: 'diffusion_externe', email: 'bon-sortie', detail: 'Bon de sortie matériel — BON_12 → sec.infra.rns@gmail.com' },
    { date: j, action: 'diffusion_externe', email: 'fiche-evaluation', detail: 'Fiche d\'évaluation - FICHE_2026-10 → sec.infra.rns@gmail.com' },
    { date: j, action: 'diffusion_externe', email: 'dotation', detail: 'Dotation — DOTATION_Y → autre@x.dz' },            // pas au secrétariat : ignoré
    { date: '2026-11-03', action: 'diffusion_externe', email: 'dotation', detail: 'Dotation — Z → sec.infra.rns@gmail.com' }];       // hier : ignoré
  const r = S.calculer([['date']], env, j, { boites: ['sec.infra.rns@gmail.com'], apps: E.APPS }).recus;
  assert.deepStrictEqual([r.total, r.requetes, r.dotations, r.bons, r.fiches, r.division, r.prestataires], [4, 1, 1, 1, 1, 4, 0]);
  assert.deepStrictEqual(r.liste.map(x => [x.nom, x.application]), [['Bon de sortie', true], ['Dotation', true], ['Fiche d\'évaluation', true], ['Requête de transport', true]]);
  const ch = [{ id: 'a', nom: 'A', service: 'S', effectif: 1, rapports: [{ id: 'r', effectif: 1, auteur_nom: 'X', travaux: 't' }] }];
  const h = Rapports.consolideMail({ date: j, chantiers: ch, secretariat: S.calculer([['date']], env, j, { boites: ['sec.infra.rns@gmail.com'], apps: E.APPS }) }, 1, {}).html;
  assert.ok(/requêtes de transport 1/.test(h) && /Requête de transport — application/.test(h) && /1 requête de transport/.test(h));
});

test('adresse du secrétariat demandée par une application séparée : même clé, application connue', () => {
  assert.deepStrictEqual(E.validerDestinataire({ cle: CLE, app: 'dotation' }, CLE), { app: 'dotation' });
  assert.match(E.validerDestinataire({ cle: CLE, app: 'dotation' }, '').erreur, /non configurée/);
  assert.match(E.validerDestinataire({ cle: 'autre', app: 'dotation' }, CLE).erreur, /refusée/);
  assert.match(E.validerDestinataire({ cle: CLE, app: 'pirate' }, CLE).erreur, /inconnue/);
});
test('interrupteur général d\'e-mail : un envoi réel est refusé, un document seulement généré reste noté, l\'autorisation générique suit la même règle', () => {
  assert.match(E.valider(ok, CLE, true).erreur, /suspendu/);                                            // envoi réel : refusé pendant la suspension
  assert.deepStrictEqual(E.valider(ok, CLE, false), { app: 'requete-transport', sujet: ok.sujet, dest: ['sec.infra.rns@gmail.com'], evenement: 'envoyee', par: '' });   // non suspendu : comme avant
  const g = { cle: CLE, app: 'requete-transport', sujet: 'x', evenement: 'generee' };
  assert.strictEqual(E.valider(g, CLE, true).evenement, 'generee', 'un document généré (pas envoyé) reste noté même pendant la suspension');
  assert.match(E.validerDestinataire({ cle: CLE, app: 'dotation' }, CLE, true).erreur, /suspendu/);
  assert.deepStrictEqual(E.validerAutorise({ cle: CLE, app: 'bon-sortie' }, CLE, false), { app: 'bon-sortie' });
  assert.match(E.validerAutorise({ cle: CLE, app: 'bon-sortie' }, CLE, true).erreur, /suspendu/);
  assert.match(E.validerAutorise({ cle: 'autre', app: 'bon-sortie' }, CLE, false).erreur, /refusée/);
});
test('dossier de sortie commun : même clé, application connue, jamais bloqué par l\'interrupteur d\'e-mail', () => {
  assert.deepStrictEqual(E.validerSortie({ cle: CLE, app: 'dotation' }, CLE), { app: 'dotation' });
  assert.match(E.validerSortie({ cle: CLE, app: 'dotation' }, '').erreur, /non configurée/);
  assert.match(E.validerSortie({ cle: 'autre', app: 'dotation' }, CLE).erreur, /refusée/);
  assert.match(E.validerSortie({ cle: CLE, app: 'pirate' }, CLE).erreur, /inconnue/);
});
test('document généré par une application séparée : pas de destinataire exigé, la personne est notée', () => {
  const g = E.valider({ cle: CLE, app: 'requete-transport', sujet: 'Requête Transport - Requête_Construction_2026-11-05.pdf', evenement: 'generee', par: '  KHELIFI   Amine ' }, CLE);
  assert.deepStrictEqual(g, { app: 'requete-transport', sujet: 'Requête Transport - Requête_Construction_2026-11-05.pdf', dest: [], evenement: 'generee', par: 'KHELIFI Amine' });
  assert.strictEqual(E.valider({ cle: CLE, app: 'requete-transport', sujet: 'x', evenement: 'generee', par: '=cmd' }, CLE).par, '');
  assert.match(E.valider({ cle: 'mauvaise', app: 'requete-transport', sujet: 'x', evenement: 'generee' }, CLE).erreur, /refusée/);
});
