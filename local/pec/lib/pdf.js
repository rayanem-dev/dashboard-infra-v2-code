// Génération de PDF 100% locale : gabarit HTML + Chromium (Playwright), à la place des modèles Google Docs.
// Remplacement des balises { "{{Xxx}}": valeur } : même convention que ajouterContenuAvecRemplacement (Code.js) —
// une clé peut être une regex prête à l'emploi (ex. celle renvoyée par pecRemplacementContrat_), les autres sont
// des balises littérales { {{Xxx}} } échappées automatiquement ici.
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

function estRegexPret(cle) { return cle.indexOf('\\{\\{') === 0; }
function echapperRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function remplir(gabarit, remplacements) {
  let html = gabarit;
  // Les clés « regex prêtes » (ex. pecRemplacementContrat_) d'abord : elles doivent consommer leur motif avant que
  // les balises individuelles qu'elles contiennent ne soient remplacées isolément (même ordre que dans Code.js).
  const cles = Object.keys(remplacements);
  cles.sort((a, b) => (estRegexPret(b) ? 1 : 0) - (estRegexPret(a) ? 1 : 0));
  cles.forEach(cle => {
    const motif = estRegexPret(cle) ? cle : echapperRegex(cle);
    html = html.replace(new RegExp(motif, 'g'), () => String(remplacements[cle] == null ? '' : remplacements[cle]));
  });
  return html;
}

let navigateurPartage = null;
async function navigateur() {
  if (!navigateurPartage) navigateurPartage = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', headless: true, args: ['--no-sandbox'] });
  return navigateurPartage;
}
async function fermerNavigateur() { if (navigateurPartage) { await navigateurPartage.close(); navigateurPartage = null; } }

// paysage uniquement pour le macaron (modèle Google Docs réel : 842pt de large) ; l'autorisation est en portrait (595pt) — la marge
// reste à 0 des deux côtés car le gabarit HTML (export réel du Doc) porte déjà ses propres marges, en "padding" sur <body>.
async function htmlVersPdf(html, cheminDestination, paysage) {
  const nav = await navigateur();
  const page = await nav.newPage();
  try {
    await page.setContent(html, { waitUntil: 'load' });
    fs.mkdirSync(path.dirname(cheminDestination), { recursive: true });
    await page.pdf({ path: cheminDestination, format: 'A4', landscape: !!paysage, printBackground: true, margin: { top: '0', bottom: '0', left: '0', right: '0' } });
  } finally { await page.close(); }
}

module.exports = { remplir, htmlVersPdf, fermerNavigateur };
