// Essai de bout en bout dans un vrai navigateur (Chromium) : le site actuel, assemblé, parle à l'API d'O-Hub.
// Lancé par tests/e2e_front_test.php (ne pas lancer seul). Usage : node e2e_front.js <url-de-base>
const { chromium } = require('playwright');
const base = process.argv[2];
let echecs = 0;
const verifier = (nom, ok, detail = '') => { console.log((ok ? '  ok   ' : '  ÉCHEC ') + nom + (ok ? '' : ' — ' + detail)); if (!ok) echecs += 1; };
(async () => {
  const nav = await chromium.launch();
  const page = await nav.newPage();
  const erreursPage = [], reseau = [];
  page.on('pageerror', e => erreursPage.push(String(e.message).slice(0, 160)));
  page.on('requestfailed', r => { if (r.url().startsWith(base)) reseau.push(r.url()); });   // polices Google : hors sujet
  page.on('dialog', d => d.dismiss());
  await page.goto(base + '/connexion.html');
  await page.waitForSelector('#q', { state: 'visible', timeout: 8000 });
  verifier('la page de connexion s\'affiche', (await page.title()).trim().length > 0, JSON.stringify(await page.title()));
  await page.fill('#q', 'alp');
  await page.waitForSelector('#liste option', { timeout: 8000 });
  const noms = await page.$$eval('#liste option', o => o.map(x => x.textContent));
  verifier('la recherche trouve la personne (via l\'API O-Hub)', noms.some(n => n.includes('Alpha Test')), JSON.stringify(noms));
  await page.selectOption('#liste', { index: 0 });
  await page.fill('#mdp', 'faux-mot-de-passe');
  await page.click('#b-login');
  await page.waitForFunction(() => document.getElementById('m-login').textContent.trim().length > 0, null, { timeout: 8000 });
  verifier('mauvais mot de passe : message d\'erreur affiché', /incorrect/i.test(await page.textContent('#m-login')));
  await page.fill('#mdp', '0000');
  await Promise.all([page.waitForURL('**/portail.html', { timeout: 15000 }), page.click('#b-login')]);
  verifier('connexion réussie : arrivée sur le portail', page.url().endsWith('/portail.html'));
  await page.waitForTimeout(2500);
  const texte = await page.textContent('body');
  verifier('le portail affiche le nom de la personne', texte.includes('Alpha'), texte.slice(0, 120));
  const jeton = await page.evaluate(() => sessionStorage.getItem('infra_v2_token'));
  verifier('une session est ouverte dans l\'onglet', !!jeton && jeton.length >= 32);
  verifier('aucune erreur JavaScript sur le portail', erreursPage.length === 0, erreursPage.join(' | '));
  verifier('aucune requête échouée vers le site lui-même', reseau.length === 0, reseau.join(' '));
  await nav.close();
  process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
