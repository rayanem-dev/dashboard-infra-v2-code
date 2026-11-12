// Documents administratifs : chaque modèle se génère, échappe le HTML, préremplit depuis le profil et imprime des pointillés pour les cases vides.
const test = require('node:test');
const assert = require('node:assert');
const D = require('../../../js/documents-modeles.js');
const user = { nom: 'HADJADJ <b>Lamine</b>', matricule: '90856S', fonction: 'CHEF DIVISION INFRA', service: 'INFRASTRUCTURE', date_integration: '2005-03-01' };

test('32 modèles, identifiants uniques, catégories connues', () => {
  assert.strictEqual(D.modeles.length, 32);
  assert.strictEqual(new Set(D.modeles.map(m => m.id)).size, 32);
  const cats = D.categories.map(c => c.id);
  D.modeles.forEach(m => assert.ok(cats.includes(m.categorie), m.id));
});
test('chaque modèle se génère, vide ou prérempli, sans « undefined »', () => {
  D.modeles.forEach(m => {
    [{}, D.valeursInitiales(m, user, '2026-10-19')].forEach(v => {
      const h = D.rendre(m, v);
      assert.ok(/class="doc( odm| bord)?"/.test(h) && (h.includes('logo-sonatrach') || (m.entete === 'odm' && h.includes('odm-logo')) || (m.entete === 'bord' && h.includes('odm-logo'))), m.id);   // l'ordre de mission a sa propre mise en page (logo grand format)
      assert.ok(!/undefined|\[object|NaN/.test(h), m.id + ' : ' + (h.match(/.{20}(undefined|\[object|NaN).{20}/) || [''])[0]);
    });
  });
});
test('le profil préremplit et le HTML saisi est échappé', () => {
  const m = D.trouver('odm'), v = D.valeursInitiales(m, user, '2026-10-19');
  assert.strictEqual(v.date, '2026-10-19'); assert.strictEqual(v.fonction, 'CHEF DIVISION INFRA'); assert.match(v.ref, /2026$/);
  const h = D.rendre(m, v);
  assert.ok(h.includes('HADJADJ &lt;b&gt;Lamine&lt;/b&gt;') && !h.includes('<b>Lamine'));
  assert.ok(h.includes('19/10/2026'));
});
test('une case vide devient des pointillés', () => { assert.match(D.rendre(D.trouver('requete'), {}), /pt|ligne-pt/); });
test('hôtel : nuitées calculées entre les deux dates ; avance : montant formaté', () => {
  assert.match(D.rendre(D.trouver('hotel'), { du: '2026-08-29', au: '2026-09-11' }), />13</);
  assert.match(D.rendre(D.trouver('avance'), { montant: '30000' }), /30[\s  ]000 DA/);
});
test('compte rendu : génération jour par jour', () => {
  const c = D.trouver('compte-rendu-mission').champs.find(x => x.k === 'jours');
  const j = c.generer({ dep_date: '2025-09-13', retour_date: '2025-09-19' });
  assert.strictEqual(j.length, 7); assert.strictEqual(j[0].detail, 'Départ du domicile'); assert.strictEqual(j[6].detail, 'Retour vers le domicile');
  assert.deepStrictEqual(c.generer({}), []);
  const h = D.rendre(D.trouver('compte-rendu-mission'), { jours: [{ date: '2025-09-13', detail: 'x', heb: 'Avec prise en charge' }] });
  assert.ok(h.includes('13/09/2025'));
});

test('titre de congé : nom et prénom séparés, nombre de jours calculé, mise en page de l\'original', () => {
  const D = require('../../../js/documents-modeles.js'), m = D.trouver('titre_conge');
  assert.ok(m); assert.deepStrictEqual(D.scinderNom('BEN MESSAOUD Elfarouk'), { nom: 'BEN MESSAOUD', prenom: 'Elfarouk' });
  const v = Object.assign(D.valeursInitiales(m, { nom: 'SAHEB Abd Erraouf', fonction: 'TECHNICIEN PREPARATION' }, '2026-06-05'), { depart: '2026-06-08', retour: '2026-06-11' });
  const t = D.rendre(m, v).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.ok(/Titre de Congé/.test(t) && /Nom : SAHEB Prénom : Abd Erraouf/.test(t) && /\(03\) Jours/.test(t) && /Destination relève : OUARGLA/.test(t) && /LE CHEF DE DIVISION INFRASTRUCTURES/.test(t));
});

test('titre de congé visible dans la liste (catégorie Attestations & divers) ; le modèle transport reste caché', () => {
  assert.ok(D.modeles.some(m => m.id === 'titre_conge' && !m.cache && m.categorie === 'divers'));
  assert.ok(D.modeles.some(m => m.id === 'transport' && m.cache));
});

test('décharge de matériel et feuille de présence : présents, rendus fidèles aux modèles', () => {
  const dc = D.trouver('decharge'), fp = D.trouver('feuille-presence'); assert.ok(dc && fp && !dc.cache && !fp.cache);
  const v = Object.assign(D.valeursInitiales(dc, { nom: 'MEZROUA ABDELJALIL', fonction: 'Métreur Vérificateur' }, '2026-11-06'), { designation: 'Station Totale Manuelle', marque: 'Leica', modele: 'iCON iCB70', du: '2026-11-06', au: '2026-11-18', employeur: 'Acosco' });
  const t = D.rendre(dc, v).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.ok(/Je soussigné\(e\) MEZROUA ABDELJALIL/.test(t) && /Marque : Leica/.test(t) && /État : En marche/.test(t) && /Décharge valable du 06\/11\/2026 au 18\/11\/2026/.test(t) && /Visa du cédant/.test(t) && /Visa du preneur/.test(t));
  const f = D.rendre(fp, Object.assign(D.valeursInitiales(fp, {}, '2026-11-06'), { personnes: [{ nom: 'A B', fonction: 'Chef' }] }));
  assert.ok(/Feuille de présence/.test(f) && /NOM &amp; PRÉNOM/.test(f) && (f.match(/<tr style="height:9mm">/g) || []).length === 20);
});

test('bordereau d\'envoi : champs du gabarit PDF, case cochée, 4 lignes au minimum', () => {
  const m = D.trouver('bordereau'), h = D.rendre(m, { date: '2026-08-08', numero: '12', em_nom: 'X <b>', dest_nom: 'Division HSE', objet: 'Etude', lignes: [{ des: 'Un flash disk', nbr: '01', act: 'Pour avis / Visa' }] });
  assert.ok(h.includes('N° 12 / 2026'));
  assert.ok(h.includes('ÉMETTEUR') && h.includes('DESTINATAIRE') && h.includes("Objet de l'envoi"));
  assert.ok(h.includes('☒ Pour avis / Visa') && !h.includes('☐ Pour attribution') && h.includes('X &lt;b&gt;'));
  assert.strictEqual((h.match(/<td class="c">0[1-4]<\/td>/g) || []).length, 5);   // 4 numéros + le nombre « 01 » saisi
  assert.ok(h.includes('Prière nous retourner le deuxième exemplaire'));
});

test('feuille de présence : classement hiérarchique, agents SH et prestataires sur deux pages', () => {
  const m = D.trouver('feuille-presence');
  const h = D.rendre(m, { lignes: '3', personnes: [
    { nom: 'ZIANI Omar', fonction: 'Technicien', societe: '' }, { nom: 'ARAB Sami', fonction: 'Chef de service Maintenance', societe: 'SONATRACH' },
    { nom: 'BENALI Karim', fonction: 'Chef de division Infrastructure', societe: 'SONATRACH' }, { nom: 'MEZIANE Sofia', fonction: 'Ingénieur', societe: 'SONATRACH' },
    { nom: 'KACI Ali', fonction: 'Chef de chantier', societe: 'ACOSCO' }, { nom: 'DJABRI Samir', fonction: 'Chef de projet', societe: 'ACOSCO' }] });
  const ordre = ['BENALI Karim', 'ARAB Sami', 'MEZIANE Sofia', 'ZIANI Omar'].map(n => h.indexOf(n));
  assert.ok(ordre.every((x, i) => x > 0 && (i === 0 || x > ordre[i - 1])), ordre.join());
  const coupe = h.indexOf('page-break-before:always');
  assert.ok(coupe > ordre[3] && h.indexOf('KACI Ali') > coupe && h.indexOf('DJABRI Samir') > coupe && h.indexOf('DJABRI Samir') < h.indexOf('KACI Ali'));
  assert.ok(!h.slice(0, coupe).includes('ACOSCO') && h.slice(coupe).includes('EMPLOYEUR'));
  assert.ok(!D.rendre(m, { personnes: [{ nom: 'A', fonction: 'Agent' }] }).includes('page-break-before'));
  assert.deepStrictEqual(['Chef de division', 'Adjoint du chef de division', 'Chef de service', 'Ingénieur', 'Chef d\'atelier', 'Conducteur des travaux', 'Technicien', 'Agent de sécurité'].map(D.rangFonction), [0, 1, 2, 4, 5, 6, 7, 9]);
});

test('les données personnelles de l\'agent préremplissent la date de naissance des documents', () => {
  const u = { nom: 'X', naissance: '1984-03-04' };
  ['pret-construction', 'attestation-conge', 'absence'].forEach(id => { const m = D.trouver(id); if (!m) return; const f = m.champs.find(c => c.k === 'naissance'); if (f) assert.strictEqual(D.valeursInitiales(m, u, '2026-11-12').naissance, '1984-03-04', id); });
  const avec = D.modeles.filter(m => m.champs.some(c => c.k === 'naissance'));
  assert.ok(avec.length >= 2); avec.forEach(m => assert.strictEqual(D.valeursInitiales(m, u, '2026-11-12').naissance, '1984-03-04', m.id));
});
