// Génère apps-script/gateway/DotationMoteur.gs : « Dotation » (apps-script/dotation/Code.js) reprise À L'IDENTIQUE
// dans la passerelle, pour tourner derrière la connexion du portail (fusion, comme les trois applications
// fusionnées avant elle). Usage : node outils/generer-moteur-dotation.js
const M = require('./generer-moteur.js');
const ENTREES = ['getServices', 'getPersonnel', 'getAteliers', 'getProduitsEntretien', 'getImputationEntretien', 'verifierFenetreEntretien', 'getStructuresLibre', 'getProduitsDivision', 'getPeriodeDivisionPreview', 'genererDotation', 'listerDotationsGenerees', 'lireDotationPourImpression', 'envoyerDotationParMail', 'supprimerDotation', 'supprimerToutesLesDotations'];
const IGNORER = ['destinatairesSecretariat_', 'envoiAutorise_', 'deposerDansSortieCommune_', 'prevenirPortail_'];
const REMPLACEMENTS = [
  [/MailApp\.sendEmail\(/g, 'Mail.envoyer('],
  [/\s*envoiAutorise_\(\);/g, ''],
  [/deposerDansSortieCommune_\(/g, 'sortieDeposer_('],
  [/destinatairesSecretariat_\(\)/g, "parametreAdresses_('diffusion.secretariat').map(function (b) { return b.email; })"],
  [/prevenirPortail_\(/g, "notifierGenere_('dotation', "],
];
const ENTETE = '// GÉNÉRÉ par outils/generer-moteur-dotation.js à partir de apps-script/dotation/Code.js — ne pas modifier à la main (modifier Code.js).\n' +
  '// Moteur « Dotation » exécuté par la passerelle : mêmes fonctions, noms préfixés dtw_ / DTW_. L\'envoi d\'e-mail et le dépôt\n' +
  '// dans le dossier de sortie commun passent directement par les fonctions de la passerelle (Mail.envoyer, sortieDeposer_, notifierGenere_,\n' +
  '// parametreAdresses_) : plus de clé ENVOI_CLE ni d\'appel réseau vers soi-même, contrairement au déploiement séparé.\n';

function generer(srcPath, sortie) {
  return M.generer({ srcPath, sortie, entrees: ENTREES, prefixeMin: 'dtw', prefixeMaj: 'DTW', ignorer: IGNORER, entete: ENTETE, remplacements: REMPLACEMENTS });
}
if (require.main === module) {
  const r = generer(process.argv[2] || 'apps-script/dotation/Code.js', process.argv[3] || 'apps-script/gateway/DotationMoteur.gs');
  console.log(r.fonctions.length + ' éléments repris : ' + r.fonctions.join(', '));
}
module.exports = { generer, ENTREES, IGNORER, REMPLACEMENTS };
