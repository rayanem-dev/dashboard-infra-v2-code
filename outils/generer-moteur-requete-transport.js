// Génère apps-script/gateway/RequeteTransportMoteur.gs : « Requête de transport » (apps-script/requete-transport/Code.js)
// reprise À L'IDENTIQUE dans la passerelle, pour tourner derrière la connexion du portail (fusion, comme Prise en charge).
// Les 4 fonctions qui, dans l'original, appelaient le portail par-dessus le réseau (avec une clé partagée, pour un
// déploiement séparé) sont ici remplacées par un appel DIRECT aux fonctions déjà présentes dans la passerelle :
// même script, plus besoin de clé ni d'aller-retour réseau. Usage : node outils/generer-moteur-requete-transport.js
const M = require('./generer-moteur.js');
const ENTREES = ['genererDocument', 'supprimerDocument', 'envoyerImpression', 'envoyerVersSecretariat', 'listerRequetesGenerees', 'supprimerToutesLesRequetes'];
const IGNORER = ['destinatairesSecretariat_', 'envoiAutorise_', 'deposerDansSortieCommune_', 'prevenirPortail_'];
const REMPLACEMENTS = [
  [/MailApp\.sendEmail\(/g, 'Mail.envoyer('],
  [/\s*envoiAutorise_\(\);/g, ''],
  [/deposerDansSortieCommune_\(/g, 'sortieDeposer_('],
  [/destinatairesSecretariat_\(\)/g, "parametreAdresses_('diffusion.secretariat').map(function (b) { return b.email; })"],
  [/prevenirPortail_\(/g, "notifierGenere_('requete-transport', "],
];
const ENTETE = '// GÉNÉRÉ par outils/generer-moteur-requete-transport.js à partir de apps-script/requete-transport/Code.js — ne pas modifier à la main (modifier Code.js).\n' +
  '// Moteur « Requête de transport » exécuté par la passerelle : mêmes fonctions, noms préfixés rtw_ / RTW_. L\'envoi d\'e-mail et le dépôt\n' +
  '// dans le dossier de sortie commun passent directement par les fonctions de la passerelle (Mail.envoyer, sortieDeposer_, notifierGenere_,\n' +
  '// parametreAdresses_) : plus de clé ENVOI_CLE ni d\'appel réseau vers soi-même, contrairement au déploiement séparé.\n';

function generer(srcPath, sortie) {
  return M.generer({ srcPath, sortie, entrees: ENTREES, prefixeMin: 'rtw', prefixeMaj: 'RTW', ignorer: IGNORER, entete: ENTETE, remplacements: REMPLACEMENTS });
}
if (require.main === module) {
  const r = generer(process.argv[2] || 'apps-script/requete-transport/Code.js', process.argv[3] || 'apps-script/gateway/RequeteTransportMoteur.gs');
  console.log(r.fonctions.length + ' éléments repris : ' + r.fonctions.join(', '));
}
module.exports = { generer, ENTREES, IGNORER, REMPLACEMENTS };
