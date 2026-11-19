// Génère apps-script/gateway/FicheEvaluationMoteur.gs : « Fiche d'évaluation » (apps-script/fiche-evaluation/Code.js)
// reprise À L'IDENTIQUE dans la passerelle, pour tourner derrière la connexion du portail (fusion, comme Prise en
// charge, Requête de transport et Bon de sortie). Usage : node outils/generer-moteur-fiche-evaluation.js
const M = require('./generer-moteur.js');
const ENTREES = ['getCriteres', 'getContrats', 'genererFiche', 'lireFichierPourImpression', 'ouvrirFiche', 'supprimerFiche', 'listerFiches', 'listeServices', 'envoyerFicheAuSecretariat', 'envoyerFicheAuService'];
const IGNORER = ['destinatairesSecretariat_', 'envoiAutorise_', 'deposerDansSortieCommune_', 'prevenirPortail_'];
const REMPLACEMENTS = [
  [/MailApp\.sendEmail\(/g, 'Mail.envoyer('],
  [/\s*envoiAutorise_\(\);/g, ''],
  [/deposerDansSortieCommune_\(/g, 'sortieDeposer_('],
  [/destinatairesSecretariat_\(\)/g, "parametreAdresses_('diffusion.secretariat').map(function (b) { return b.email; })"],
  [/prevenirPortail_\(/g, "notifierGenere_('fiche-evaluation', "],
];
const ENTETE = '// GÉNÉRÉ par outils/generer-moteur-fiche-evaluation.js à partir de apps-script/fiche-evaluation/Code.js — ne pas modifier à la main (modifier Code.js).\n' +
  '// Moteur « Fiche d\'évaluation » exécuté par la passerelle : mêmes fonctions, noms préfixés few_ / FEW_. L\'envoi d\'e-mail et le dépôt\n' +
  '// dans le dossier de sortie commun passent directement par les fonctions de la passerelle (Mail.envoyer, sortieDeposer_, notifierGenere_,\n' +
  '// parametreAdresses_) : plus de clé ENVOI_CLE ni d\'appel réseau vers soi-même, contrairement au déploiement séparé.\n';

function generer(srcPath, sortie) {
  return M.generer({ srcPath, sortie, entrees: ENTREES, prefixeMin: 'few', prefixeMaj: 'FEW', ignorer: IGNORER, entete: ENTETE, remplacements: REMPLACEMENTS });
}
if (require.main === module) {
  const r = generer(process.argv[2] || 'apps-script/fiche-evaluation/Code.js', process.argv[3] || 'apps-script/gateway/FicheEvaluationMoteur.gs');
  console.log(r.fonctions.length + ' éléments repris : ' + r.fonctions.join(', '));
}
module.exports = { generer, ENTREES, IGNORER, REMPLACEMENTS };
