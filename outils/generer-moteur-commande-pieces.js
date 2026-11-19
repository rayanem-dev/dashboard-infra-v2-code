// Génère apps-script/gateway/CommandePiecesMoteur.gs : « Commande de pièces » (apps-script/commande-pieces/Code.js)
// reprise À L'IDENTIQUE dans la passerelle, pour tourner derrière la connexion du portail (fusion, comme les 4
// applications fusionnées avant elle). Cette application n'envoie aucun e-mail : seul le dépôt dans le dossier de
// sortie commun est remplacé par l'appel natif de la passerelle. Usage : node outils/generer-moteur-commande-pieces.js
const M = require('./generer-moteur.js');
const ENTREES = ['getArticles', 'processCommande'];
const IGNORER = ['deposerDansSortieCommune_'];
const REMPLACEMENTS = [
  [/deposerDansSortieCommune_\(/g, 'sortieDeposer_('],
];
const ENTETE = '// GÉNÉRÉ par outils/generer-moteur-commande-pieces.js à partir de apps-script/commande-pieces/Code.js — ne pas modifier à la main (modifier Code.js).\n' +
  '// Moteur « Commande de pièces » exécuté par la passerelle : mêmes fonctions, noms préfixés cpw_ / CPW_. Le dépôt dans le dossier de\n' +
  '// sortie commun passe directement par sortieDeposer_ (déjà dans la passerelle) : plus de clé ENVOI_CLE ni d\'appel réseau vers soi-même.\n' +
  '// Cette application n\'envoie aucun e-mail : rien d\'autre à remplacer.\n';

function generer(srcPath, sortie) {
  return M.generer({ srcPath, sortie, entrees: ENTREES, prefixeMin: 'cpw', prefixeMaj: 'CPW', ignorer: IGNORER, entete: ENTETE, remplacements: REMPLACEMENTS });
}
if (require.main === module) {
  const r = generer(process.argv[2] || 'apps-script/commande-pieces/Code.js', process.argv[3] || 'apps-script/gateway/CommandePiecesMoteur.gs');
  console.log(r.fonctions.length + ' éléments repris : ' + r.fonctions.join(', '));
}
module.exports = { generer, ENTREES, IGNORER, REMPLACEMENTS };
