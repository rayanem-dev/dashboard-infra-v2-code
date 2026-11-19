// Générateur GÉNÉRIQUE : reprend, à l'identique, les fonctions utiles au chemin web d'une application séparée
// (apps-script/<app>/Code.js) dans un fichier de la passerelle, pour qu'elle tourne derrière la connexion du
// portail (fusion), sans déploiement séparé ni clé partagée. Chaque fonction gardée est renommée avec un préfixe
// court propre à l'application, pour ne jamais entrer en conflit avec le reste de la passerelle.
// Factorise la logique déjà éprouvée par outils/generer-pec-gateway.js (Prise en charge, premier moteur fusionné) ;
// chaque application a son propre petit script de configuration (ex. outils/generer-moteur-dotation.js) qui
// n'a plus qu'à fournir : le préfixe, les fonctions d'entrée (celles appelées depuis la page) et, si besoin,
// un alias pour un nom que l'original utilisait et qu'il faut garder (rare).
const fs = require('fs'), path = require('path');

/** Déclarations de premier niveau : { nom, type: 'function'|'const', debut, fin, texte } (commentaire qui précède inclus). */
function declarations(src) {
  const L = src.split('\n'), out = [];
  for (let i = 0; i < L.length; i += 1) {
    const m = /^(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/.exec(L[i]) || /^(const|let|var)\s+([A-Za-z0-9_$]+)\s*=/.exec(L[i]);
    if (!m) continue;
    const fn = /^(?:async\s+)?function/.test(L[i]), nom = fn ? m[1] : m[2];
    let fin = i;
    if (fn) {
      // fonction écrite sur UNE ligne (« function f() { … } ») : elle finit là ; sans cela elle avalait les déclarations suivantes jusqu'au prochain « } » en début de ligne
      const ouv = (L[i].match(/\{/g) || []).length, fer = (L[i].match(/\}/g) || []).length;
      if (ouv > 0 && ouv === fer && /\}\s*(\/\/.*)?$/.test(L[i])) fin = i;
      else while (fin < L.length && !/^\}\s*$/.test(L[fin])) fin += 1;
    }
    else { while (fin < L.length && !/;\s*(\/\/.*)?$/.test(L[fin])) fin += 1; }
    let debut = i;
    while (debut > 0 && (/^\s*(\/\*\*|\*|\*\/|\/\/)/.test(L[debut - 1]))) debut -= 1;
    out.push({ nom, type: fn ? 'function' : 'const', debut, fin, texte: L.slice(debut, fin + 1).join('\n') });
    i = fin;
  }
  return out;
}
function ident(re) { return new RegExp('(^|[^A-Za-z0-9_$.])' + re + '(?![A-Za-z0-9_$])', 'g'); }
/** Fermeture transitive : toutes les déclarations atteignables depuis `entrees`, dans l'ordre d'apparition du fichier d'origine. */
function fermeture(decls, entrees, ignorer) {
  const par = {}; decls.forEach(d => { par[d.nom] = d; });
  const pris = {}, pile = entrees.slice(), hors = ignorer || [];
  while (pile.length) {
    const n = pile.pop(); if (pris[n] || !par[n] || hors.indexOf(n) !== -1) continue; pris[n] = par[n];
    const sansCommentaire = par[n].texte.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1');
    decls.forEach(d => { if (!pris[d.nom] && ident(d.nom.replace(/\$/g, '\\$')).test(sansCommentaire)) pile.push(d.nom); });
  }
  return Object.keys(pris).map(n => pris[n]).sort((a, b) => a.debut - b.debut);
}
function prefixe(d, min, maj) { return d.type === 'const' || /^[A-Z0-9_]+$/.test(d.nom) ? maj + '_' + d.nom : min + '_' + d.nom; }

/**
 * opts : { srcPath, sortie, entrees: [nom,…], prefixeMin, prefixeMaj, ignorer: [nom,…], entete, alias, remplacements }
 * `prefixeMin` préfixe les fonctions et variables ordinaires (ex. « bsw » → bsw_maFonction) ;
 * `prefixeMaj` préfixe les constantes en MAJUSCULES (ex. « BSW » → BSW_MA_CONSTANTE).
 * `entete`/`alias` : texte libre ajouté en tête / en fin de fichier généré (optionnels).
 * `remplacements` : [[RegExp, texte], …] appliqués au texte final, APRÈS le renommage — sert à remplacer un appel
 * laissé tel quel (une fonction listée dans `ignorer`, donc jamais reprise ni renommée) par l'équivalent natif déjà
 * présent dans la passerelle (ex. deposerDansSortieCommune_(f) → sortieDeposer_(f)), pour ne plus avoir besoin d'une
 * clé partagée ni d'un aller-retour réseau une fois l'application fusionnée dans le portail.
 */
function generer(opts) {
  const src = fs.readFileSync(opts.srcPath, 'utf8'), decls = declarations(src), prises = fermeture(decls, opts.entrees, opts.ignorer);
  const manque = opts.entrees.filter(n => !prises.some(d => d.nom === n));
  if (manque.length) throw new Error('Fonctions d\'entrée introuvables dans ' + opts.srcPath + ' : ' + manque.join(', '));
  const renom = prises.map(d => ({ d, neuf: prefixe(d, opts.prefixeMin, opts.prefixeMaj) }));
  let texte = renom.map(x => x.d.texte).join('\n\n');
  renom.sort((a, b) => b.d.nom.length - a.d.nom.length).forEach(x => { texte = texte.replace(ident(x.d.nom.replace(/\$/g, '\\$')), (m, p) => p + x.neuf); });
  (opts.remplacements || []).forEach(([re, rep]) => { texte = texte.replace(re, rep); });
  const entete = opts.entete || ('// GÉNÉRÉ par un outil de outils/ à partir de ' + opts.srcPath + ' — ne pas modifier à la main (modifier Code.js).\n');
  fs.mkdirSync(path.dirname(opts.sortie), { recursive: true });
  fs.writeFileSync(opts.sortie, entete + '\n' + texte + '\n' + (opts.alias || ''));
  return { fonctions: renom.map(x => x.neuf).sort(), entrees: opts.entrees.map(n => opts.prefixeMin + '_' + n) };
}
module.exports = { declarations, fermeture, generer, ident };
