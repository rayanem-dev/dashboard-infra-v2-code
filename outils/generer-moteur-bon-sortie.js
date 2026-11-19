// Génère apps-script/gateway/BonSortieMoteur.gs : « Bon de sortie matériel » (apps-script/bon-sortie/Code.js)
// repris À L'IDENTIQUE dans la passerelle, pour tourner derrière la connexion du portail (fusion, comme Prise en charge
// et Requête de transport). Les 4 fonctions qui, dans l'original, appelaient le portail par-dessus le réseau (avec une
// clé partagée, pour un déploiement séparé) sont ici remplacées par un appel DIRECT aux fonctions déjà présentes dans
// la passerelle. Usage : node outils/generer-moteur-bon-sortie.js
const M = require('./generer-moteur.js');
const ENTREES = ['getSignataires', 'getPreneurs', 'genererBon', 'envoyerBon', 'envoyerImpression', 'listerBons', 'lireBonPourImpression', 'supprimerBon', 'supprimerTousLesBons'];
const IGNORER = ['destinatairesSecretariat_', 'envoiAutorise_', 'deposerDansSortieCommune_', 'prevenirPortail_'];
const REMPLACEMENTS = [
  [/MailApp\.sendEmail\(/g, 'Mail.envoyer('],
  [/\s*envoiAutorise_\(\);/g, ''],
  [/deposerDansSortieCommune_\(/g, 'sortieDeposer_('],
  [/destinatairesSecretariat_\(\)/g, "parametreAdresses_('diffusion.secretariat').map(function (b) { return b.email; })"],
  [/prevenirPortail_\(/g, "notifierGenere_('bon-sortie', "],
];
const ENTETE = '// GÉNÉRÉ par outils/generer-moteur-bon-sortie.js à partir de apps-script/bon-sortie/Code.js — ne pas modifier à la main (modifier Code.js).\n' +
  '// Moteur « Bon de sortie matériel » exécuté par la passerelle : mêmes fonctions, noms préfixés bsw_ / BSW_. L\'envoi d\'e-mail et le dépôt\n' +
  '// dans le dossier de sortie commun passent directement par les fonctions de la passerelle (Mail.envoyer, sortieDeposer_, notifierGenere_,\n' +
  '// parametreAdresses_) : plus de clé ENVOI_CLE ni d\'appel réseau vers soi-même, contrairement au déploiement séparé.\n';

function generer(srcPath, sortie) {
  return M.generer({ srcPath, sortie, entrees: ENTREES, prefixeMin: 'bsw', prefixeMaj: 'BSW', ignorer: IGNORER, entete: ENTETE, remplacements: REMPLACEMENTS });
}
if (require.main === module) {
  const r = generer(process.argv[2] || 'apps-script/bon-sortie/Code.js', process.argv[3] || 'apps-script/gateway/BonSortieMoteur.gs');
  console.log(r.fonctions.length + ' éléments repris : ' + r.fonctions.join(', '));
}
module.exports = { generer, ENTREES, IGNORER, REMPLACEMENTS };
