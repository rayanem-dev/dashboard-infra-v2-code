// Règles du Suivi CPM : la copie gateway est identique au fichier du site, et le résultat est IDENTIQUE à celui du script de la feuille (rafraichirEnBloc).
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const R = require('../../../js/regles-cpm.js');
const SCRIPT = fs.readFileSync(path.join(__dirname, '..', '..', 'cpm-sheet', 'SuiviCPM-complet.gs'), 'utf8');

const ENTETES = ['Date debut Cahier des Charges', 'Type', 'N° dossier', 'Intitulé', 'Etape', 'Date limite', '', '% Réalisé', 'Statut', 'Date Attribution Finale', 'Durée Passation (jours)', 'Attribution',
  'Date signature de contrat', 'Date ODS', 'Durée du contrat (mois)', 'Échéance', 'Unité durée', 'Date arrêt 1', 'Date reprise 1', 'Date arrêt 2', 'Date reprise 2', 'Prolongation 1 (jours)', 'Prolongation 2 (jours)',
  'Fin après prolongation 1', 'Fin après prolongation 2', 'Commentaire'];
const IDX = { debut: 0, statut: 8, pct: 7, lim: 5, attr: 11, ech: 15, unite: 16, p1: 23, p2: 24, j1: 21, j2: 22, a1: 17, r1: 18, a2: 19, r2: 20, com: 25, af: 9, ods: 13, dur: 14, pass: 10 };
const NB = ENTETES.length;
const auj = new Date(); auj.setHours(0, 0, 0, 0);
const jr = (n) => { const d = new Date(auj); d.setDate(d.getDate() + n); return d; };

function ligne(o) { const r = new Array(NB).fill(''); Object.keys(o).forEach(k => { r[IDX[k]] = o[k]; }); return r; }
const CAS = [
  ligne({ debut: jr(-400), statut: 'Contrat en exécution', pct: 100, af: jr(-300), attr: 'ACOSCO', ods: jr(-200), dur: 12, ech: '' }),
  ligne({ debut: jr(-400), statut: 'Contrat en exécution', ods: jr(-500), dur: 6, unite: 'mois', attr: 'X', af: jr(-450), lim: jr(10) }),
  ligne({ debut: jr(-400), statut: 'Contrat échu', ods: jr(-300), dur: 6, a1: jr(-100), attr: 'X', af: jr(-350) }),
  ligne({ debut: jr(-400), statut: 'Contrat en exécution', ods: jr(-100), dur: 580, a1: jr(-50), r1: jr(-20), j1: '2 mois', attr: 'Y', af: jr(-120), lim: jr(3) }),
  ligne({ debut: jr(-400), statut: 'Contrat échu', ods: jr(-300), dur: 6, p1: jr(60), attr: 'X', af: jr(-350) }),
  ligne({ debut: jr(-30), statut: 'Attribué', pct: 0.5, lim: jr(-2), af: jr(-5) }),
  ligne({ debut: jr(-30), statut: 'Dossier en cours', pct: 100 }),
  ligne({ debut: jr(-30), statut: 'Bloqué', lim: jr(20) }),
  ligne({ debut: '', statut: 'Contrat en exécution' }),
  ligne({ debut: jr(-40), statut: 'Contrat en exécution', ods: jr(-10), dur: 18, unite: 'mois', j1: 45, j2: '15 j', a1: jr(-5), r1: jr(-1), attr: 'Z' })
];

test('le résultat de traiterLigne est identique à celui de rafraichirEnBloc du script de la feuille', () => {
  const valeurs = [ENTETES.slice(), ENTETES.slice(), ...CAS.map(r => r.slice())];   // lignes 1 et 2 : en-têtes (HEADER_ROW = 2)
  const fonds = valeurs.map(r => r.map(() => null)), polices = valeurs.map(r => r.map(() => null));
  const feuille = {
    getLastRow: () => valeurs.length, getLastColumn: () => NB,
    getRange(r, c, nr, nc) {
      const sel = (g) => { const o = []; for (let i = 0; i < (nr || 1); i++) o.push(g[r - 1 + i].slice(c - 1, c - 1 + (nc || 1))); return o; };
      const poser = (g, m) => m.forEach((ligne, i) => ligne.forEach((x, j) => { g[r - 1 + i][c - 1 + j] = x; }));
      return { getValues: () => sel(valeurs), getBackgrounds: () => sel(fonds), getFontColors: () => sel(polices),
               setValues: (m) => poser(valeurs, m), setBackgrounds: (m) => poser(fonds, m), setFontColors: (m) => poser(polices, m) };
    }
  };
  const ctx = { console, SpreadsheetApp: {}, Date }; vm.createContext(ctx); vm.runInContext(SCRIPT, ctx);
  const map = ctx.buildColumnMap(feuille);
  ctx.rafraichirEnBloc(feuille, map);
  CAS.forEach((brut, i) => {
    const attendu = valeurs[2 + i];
    const mien = R.traiterLigne(brut, IDX, NB, auj);
    if (!mien) { assert.deepStrictEqual(attendu.map(String), brut.map(String), 'ligne ' + i + ' inchangée'); return; }
    // le script n'écrit que ces colonnes : statut, dead line, échéance, passation, commentaire
    [IDX.statut, IDX.lim + 1, IDX.ech, IDX.pass, IDX.com].forEach(c => assert.strictEqual(String(mien.v[c]), String(attendu[c]), 'ligne ' + i + ' colonne ' + ENTETES[c]));
    mien.fonds.forEach((f, c) => { if (f !== null) assert.strictEqual(f, fonds[2 + i][c], 'fond ligne ' + i + ' colonne ' + ENTETES[c]); });
  });
});

test('rang de statut identique au script de la feuille', () => {
  const ctx = { console, SpreadsheetApp: {}, Date }; vm.createContext(ctx); vm.runInContext(SCRIPT, ctx);
  ['Bloqué', 'Non démarré', 'Dossier en cours', 'Attribué', 'Contrat en exécution', 'Contrat échu', 'Infructueux', '', 'autre'].forEach(s => assert.strictEqual(R.rangStatut(s), ctx.rangStatut(s), s));
});

test('la copie gateway est identique au fichier du site', () => {
  const m = (f) => { const s = fs.readFileSync(path.join(__dirname, f), 'utf8'); return s.slice(s.indexOf('// <<regles'), s.indexOf('// regles>>')); };
  assert.strictEqual(m('../ReglesCpm.gs'), m('../../../js/regles-cpm.js'));
});
