// Données personnelles (référence RH) : validation, rapprochement des personnes de BDDORGA, plan d'import sans écrasement.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../DonneesPerso.gs');

test('validation : dates, numéros, situation, valeur vide = effacer, formules refusées', () => {
  assert.deepStrictEqual(P.valider({ naissance: '04/03/1984', situation: 'Marié(e)', cnas: '840556004347', pere: ' Abdelkarim ' }).champs, { naissance: '1984-03-04', situation: 'Marié(e)', cnas: '840556004347', pere: 'Abdelkarim' });
  assert.strictEqual(P.valider({ ccp: '' }).champs.ccp, '');
  assert.ok(P.valider({ naissance: '2999-01-01' }).erreur); assert.ok(P.valider({ situation: 'Autre' }).erreur); assert.ok(P.valider({ cnas: '12' }).erreur); assert.ok(P.valider({ adresse: '=1+1' }).erreur);
  assert.ok(P.valider({ pere: 'x'.repeat(100) }).erreur);
  assert.strictEqual(P.valider({}).champs && Object.keys(P.valider({}).champs).length, 0);
  assert.strictEqual(P.texteDe(new Date(1984, 2, 4)), '1984-03-04');
});
const PERSONNES = [
  { ligne: 5, nom: 'ADNAN ABDEL MOUMEN', email: 'moumenadnane265@gmail.com', email_contact: '' },
  { ligne: 6, nom: 'HAMIDI Ahcene', email: 'ahcenhami@gmail.com', email_contact: '' },
  { ligne: 7, nom: 'AZEGGAGH Loucif', email: 'locif.aze@gmail.com', email_contact: '' }];
test('rapprochement : e-mail d\'abord, sinon nom à une lettre près ; ambigu et inconnu signalés', () => {
  assert.strictEqual(P.trouver(PERSONNES, { nom: 'X', email: 'AHCENHAMI@gmail.com' }).p.ligne, 6);
  assert.strictEqual(P.trouver(PERSONNES, { nom: 'ADNANE ABDELMOUMEN' }).p.ligne, 5);
  assert.strictEqual(P.trouver(PERSONNES, { nom: 'AHCENE HAMIDI' }).p.ligne, 6);
  assert.ok(P.trouver(PERSONNES, { nom: 'MEZROUA ABDELDJALIL' }).aucune);
  assert.ok(P.trouver(PERSONNES.concat([{ ligne: 9, nom: 'AZEGGAGH Loucif', email: 'a@b.dz' }]), { nom: 'AZEGGAGH LOUCIF' }).ambigu);
});
test('plan d\'import : n\'écrase pas une valeur déjà saisie sauf demande, compte les non trouvés', () => {
  const actuel = (ligne, k) => (ligne === 6 && k === 'pere' ? 'Ancien père' : '');
  const lignes = [{ nom: 'HAMIDI AHCENE', valeurs: { pere: 'Nouveau', mere: 'Fatima', naissance: '1990-01-02' } }, { nom: 'INCONNU PERSONNE', valeurs: { pere: 'A' } }, { nom: 'ADNANE ABDELMOUMEN', valeurs: { cnas: 'abc' } }];
  const p = P.planImport(PERSONNES, lignes, actuel, false);
  assert.deepStrictEqual(p.ecritures.map(e => e.cle).sort(), ['mere', 'naissance']); assert.strictEqual(p.deja, 1);
  assert.deepStrictEqual(p.non_trouvees, ['INCONNU PERSONNE']); assert.strictEqual(p.erreurs.length, 1);
  const q = P.planImport(PERSONNES, [lignes[0]], actuel, true); assert.strictEqual(q.ecritures.length, 3);
});
