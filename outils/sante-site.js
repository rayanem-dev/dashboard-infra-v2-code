#!/usr/bin/env node
/**
 * Contrôle global du site et des scripts (page « Santé » du portail).
 *  usage : node outils/sante-site.js [fichier-de-sortie.json]     (sans argument : écrit le rapport sur la sortie standard)
 * Lancé à chaque publication du site (deploy-site.yml) : le rapport est publié sous le nom sante-site.json et lu par la page.
 * Vérifie : poids du site (par type, plus gros fichiers, images lourdes ou en base64), fichiers jamais référencés, syntaxe de chaque script (js et scripts en ligne des pages),
 * appels Api.call() sans route dans la passerelle, routes sans fonction, fonctions définies deux fois dans la passerelle (collision Apps Script), pages absentes du catalogue.
 * Fonction pure exportée : analyser(racine) → rapport. Aucune donnée personnelle : seulement des noms de fichiers et des tailles.
 */
const fs = require('fs'), path = require('path'), vm = require('vm');

const DOSSIERS_SITE = ['css', 'js', 'img', 'badges'];
const SEUILS = { image: 150 * 1024, fichier: 400 * 1024, base64: 20 * 1024, page: 150 * 1024, js: 200 * 1024 };
const EXT_IMG = /\.(png|jpe?g|gif|webp|svg|ico)$/i;

function lister(racine) {
  const out = [];
  function marche(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) marche(p); else out.push(p);
    }
  }
  fs.readdirSync(racine, { withFileTypes: true }).forEach(e => {
    const p = path.join(racine, e.name);
    if (e.isFile() && /\.(html|json|png)$|^sw\.js$/.test(e.name)) out.push(p);
    else if (e.isDirectory() && DOSSIERS_SITE.includes(e.name)) marche(p);
  });
  return out;
}
const rel = (racine, p) => path.relative(racine, p).split(path.sep).join('/');
const lire = (p) => fs.readFileSync(p, 'utf8');
const categorie = (f) => /\.html$/.test(f) ? 'pages' : /\.js$/.test(f) ? 'scripts' : /\.css$/.test(f) ? 'styles' : /\.(mp4|webm|mov)$/i.test(f) ? 'vidéos' : EXT_IMG.test(f) ? 'images' : /\.json$/.test(f) ? 'données' : 'autres';

function scriptsEnLigne(html) {
  const out = []; const re = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(html))) { if (/type\s*=\s*["'](?!text\/javascript|module)/i.test(m[1])) continue; if (m[2].trim()) out.push(m[2]); }
  return out;
}
function syntaxe(code) { try { new vm.Script(code); return null; } catch (e) { return String(e.message).split('\n')[0]; } }

function analyser(racine, options) {
  const publie = !!(options && options.publie);   // rapport publié avec le site : jamais les noms des actions de la passerelle jamais appelées
  const fichiers = lister(racine).map(p => ({ f: rel(racine, p), taille: fs.statSync(p).size }));
  const total = fichiers.reduce((s, x) => s + x.taille, 0), parCat = {};
  fichiers.forEach(x => { const c = categorie(x.f); (parCat[c] = parCat[c] || { n: 0, taille: 0 }); parCat[c].n += 1; parCat[c].taille += x.taille; });
  const gros = fichiers.slice().sort((a, b) => b.taille - a.taille).slice(0, 15);
  const alertes = [];
  const alerte = (niveau, code, texte, liste) => alertes.push({ niveau, code, texte, liste: (liste || []).slice(0, 40), n: (liste || []).length });

  // --- texte de toutes les pages et scripts du site (pour savoir ce qui est référencé) ---
  const textes = fichiers.filter(x => /\.(html|js|css|json)$/.test(x.f)).map(x => ({ f: x.f, t: lire(path.join(racine, x.f)) }));
  const corpus = textes.map(x => x.t).join('\n');
  const orphelins = fichiers.filter(x => /^(img|badges)\//.test(x.f) && EXT_IMG.test(x.f) && !corpus.includes(path.basename(x.f, path.extname(x.f))));
  if (orphelins.length) alerte('info', 'images_orphelines', 'Images que ni une page ni un script ne mentionne (à supprimer si elles ne servent plus)', orphelins.map(x => x.f + ' (' + Math.round(x.taille / 1024) + ' Ko)'));
  const jsOrphelins = fichiers.filter(x => /^js\/.*\.js$/.test(x.f) && !corpus.replace(lire(path.join(racine, x.f)), '').includes(path.basename(x.f)));
  if (jsOrphelins.length) alerte('info', 'scripts_orphelins', 'Scripts jamais chargés par une page ni par un autre script', jsOrphelins.map(x => x.f));
  const lourdesImg = fichiers.filter(x => EXT_IMG.test(x.f) && x.taille > SEUILS.image);
  if (lourdesImg.length) alerte('warn', 'images_lourdes', 'Images de plus de ' + Math.round(SEUILS.image / 1024) + ' Ko : à compresser (JPEG qualité 80 ou PNG réduit)', lourdesImg.map(x => x.f + ' (' + Math.round(x.taille / 1024) + ' Ko)'));
  const lourds = fichiers.filter(x => !EXT_IMG.test(x.f) && x.taille > SEUILS.fichier && !/\.(mp4|webm)$/i.test(x.f));
  if (lourds.length) alerte('warn', 'fichiers_lourds', 'Fichiers de plus de ' + Math.round(SEUILS.fichier / 1024) + ' Ko chargés par les pages', lourds.map(x => x.f + ' (' + Math.round(x.taille / 1024) + ' Ko)'));
  const videos = fichiers.filter(x => /\.(mp4|webm|mov)$/i.test(x.f) && x.taille > 3 * 1024 * 1024);
  if (videos.length) alerte('warn', 'videos_lourdes', 'Vidéos de plus de 3 Mo', videos.map(x => x.f + ' (' + (x.taille / 1048576).toFixed(1) + ' Mo)'));
  const base64 = [];
  textes.forEach(x => { const re = /data:[a-z\/+.-]+;base64,([A-Za-z0-9+\/=]{20000,})/g; let m; while ((m = re.exec(x.t))) base64.push(x.f + ' (' + Math.round(m[1].length / 1024) + ' Ko en base64)'); });
  if (base64.length) alerte('warn', 'base64', 'Images intégrées en base64 dans le code (alourdissent chaque chargement ; à remplacer par un fichier img/)', base64);

  // --- syntaxe des scripts ---
  const erreursSyntaxe = [];
  textes.forEach(x => {
    if (/\.js$/.test(x.f)) { const e = syntaxe(x.t); if (e) erreursSyntaxe.push(x.f + ' : ' + e); }
    else if (/\.html$/.test(x.f)) scriptsEnLigne(x.t).forEach((c, i) => { const e = syntaxe(c); if (e) erreursSyntaxe.push(x.f + ' (script ' + (i + 1) + ') : ' + e); });
    else if (/\.json$/.test(x.f)) { try { JSON.parse(x.t); } catch (e) { erreursSyntaxe.push(x.f + ' : JSON invalide'); } }
  });
  if (erreursSyntaxe.length) alerte('erreur', 'syntaxe', 'Erreurs de syntaxe : la page ou le script ne fonctionnera pas', erreursSyntaxe);

  // --- références cassées : scripts, feuilles de style et images locales mentionnés par les pages ---
  const cassees = [], existe = new Set(fichiers.map(x => x.f));
  textes.filter(x => /\.html$/.test(x.f)).forEach(x => {
    const re = /(?:src|href)\s*=\s*["']([^"'#?:]+\.(?:js|css|png|jpe?g|svg|json|html|webp|ico|mp4))(?:[?#][^"']*)?["']/gi; let m;
    while ((m = re.exec(x.t))) { if (/^(\/|https?)/.test(m[1])) continue; const r = path.posix.normalize(path.posix.join(path.posix.dirname(x.f), m[1])); if (!existe.has(r)) cassees.push(x.f + ' → ' + m[1]); }
  });
  if (cassees.length) alerte('erreur', 'liens_casses', 'Fichiers mentionnés par une page mais absents du site', cassees);

  // --- passerelle : routes, appels, collisions ---
  const gw = path.join(racine, 'apps-script', 'gateway');
  let passerelle = null;
  if (fs.existsSync(path.join(gw, 'Main.gs'))) {
    const gs = fs.readdirSync(gw).filter(f => /\.gs$/.test(f)), src = {};
    gs.forEach(f => { src[f] = lire(path.join(gw, f)); });
    const main = src['Main.gs'], routes = new Set(), sansFonction = [];
    const defs = {}, collisions = [];
    gs.forEach(f => {
      const re = /^function\s+([A-Za-z0-9_$]+)\s*\(/gm; let m;
      while ((m = re.exec(src[f]))) { (defs[m[1]] = defs[m[1]] || []).push(f); }
    });
    Object.keys(defs).forEach(n => { const u = [...new Set(defs[n])]; if (defs[n].length > 1 && !/^(onOpen|onEdit)$/.test(n)) collisions.push(n + ' : ' + defs[n].length + ' définitions (' + u.join(', ') + ')'); });
    let c; const reTous = /case\s+'([a-z0-9_]+)'\s*:/g;
    while ((c = reTous.exec(main))) routes.add(c[1]);
    const reCase = /case\s+'([a-z0-9_]+)'\s*:\s*return\s+([A-Za-z0-9_$.]+)\s*\(/g;
    while ((c = reCase.exec(main))) { const fn = c[2]; if (!fn.includes('.') && !defs[fn]) sansFonction.push(c[1] + ' → ' + fn + '()'); }
    const appels = {};
    textes.filter(x => /\.(html|js)$/.test(x.f)).forEach(x => { const re = /Api\.call\(\s*'([a-z0-9_]+)'/g; let m; while ((m = re.exec(x.t))) (appels[m[1]] = appels[m[1]] || new Set()).add(x.f); });
    const sansRoute = Object.keys(appels).filter(a => !routes.has(a)).map(a => a + ' (appelée par ' + [...appels[a]].join(', ') + ')');
    if (sansRoute.length) alerte('erreur', 'appels_sans_route', 'Appels du site vers une action que la passerelle ne connaît pas', sansRoute);
    if (sansFonction.length) alerte('erreur', 'routes_sans_fonction', 'Actions de la passerelle dont la fonction n\'existe pas', sansFonction);
    if (collisions.length) alerte('erreur', 'collisions', 'Fonctions définies deux fois dans la passerelle : la dernière écrase la première, au hasard de l\'ordre de chargement', collisions);
    const jamais = [...routes].filter(r => !appels[r]);
    passerelle = { fichiers: gs.length, taille: gs.reduce((s, f) => s + src[f].length, 0), routes: routes.size, appelsDistincts: Object.keys(appels).length, routesNonAppelees: jamais.length,
                   plusGros: gs.map(f => ({ f, taille: src[f].length })).sort((a, b) => b.taille - a.taille).slice(0, 5) };
    if (jamais.length) alerte('info', 'routes_non_appelees', 'Actions de la passerelle qu\'aucune page du site n\'appelle (utiles seulement à un autre script, ou oubliées)' + (publie ? ' — liste : lancer node outils/sante-site.js' : ''), publie ? [] : jamais);
    if (publie && jamais.length) alertes[alertes.length - 1].n = jamais.length;
    // pages absentes du catalogue des applications
    const cat = src['Applications.gs'] || '', pagesCat = new Set((cat.match(/[\w\-]+\.html/g) || []));
    const libres = new Set(['portail.html', 'connexion.html', 'index.html', 'app.html', 'profil.html', 'rapport-regles.html', 'statistiques.html']);
    const horsCat = fichiers.filter(x => /^[^\/]+\.html$/.test(x.f) && !pagesCat.has(x.f) && !libres.has(x.f)).map(x => x.f);
    if (horsCat.length) alerte('info', 'pages_hors_catalogue', 'Pages qui n\'ont pas de carte dans le catalogue (normal pour une page ouverte depuis une autre)', horsCat);
  }
  const pages = fichiers.filter(x => /^[^\/]+\.html$/.test(x.f) && x.taille > SEUILS.page);
  if (pages.length) alerte('info', 'pages_lourdes', 'Pages de plus de ' + Math.round(SEUILS.page / 1024) + ' Ko (code et styles en ligne)', pages.map(x => x.f + ' (' + Math.round(x.taille / 1024) + ' Ko)'));

  const poidsAccueil = ['portail.html', 'css/charte.css', 'js/config.js', 'js/api.js', 'js/garde.js', 'js/pied.js', 'js/menu-lateral.js'].reduce((s, f) => s + ((fichiers.find(x => x.f === f) || {}).taille || 0), 0);
  const gravite = { erreur: 3, warn: 2, info: 1 };
  alertes.sort((a, b) => gravite[b.niveau] - gravite[a.niveau]);
  return {
    genere: new Date().toISOString(), fichiers: fichiers.length, taille: total, categories: parCat, plusGros: gros, poidsAccueil, passerelle, alertes,
    erreurs: alertes.filter(a => a.niveau === 'erreur').length, avertissements: alertes.filter(a => a.niveau === 'warn').length
  };
}

if (require.main === module) {
  const racine = path.resolve(__dirname, '..'), r = analyser(racine, { publie: !!process.argv[2] }), json = JSON.stringify(r);
  if (process.argv[2]) { fs.writeFileSync(process.argv[2], json); console.log('Rapport santé : ' + r.erreurs + ' erreur(s), ' + r.avertissements + ' avertissement(s), ' + Math.round(r.taille / 1024) + ' Ko'); }
  else console.log(JSON.stringify(r, null, 2));
}
module.exports = { analyser };
