// Génère apps-script/gateway/PecMoteur.gs : le moteur de « Prise en charge et autorisation d'accès » (apps-script/prise-en-charge/Code.js)
// repris À L'IDENTIQUE dans la passerelle, pour que l'application tourne derrière la connexion du portail.
// On n'y met que les fonctions utiles au chemin web (et leurs dépendances), chacune renommée avec le préfixe « pecw_ » / « PECW_ »
// pour ne jamais entrer en conflit avec les autres fichiers de la passerelle. La logique n'est pas réécrite : une seule source (Code.js).
// Usage : node outils/generer-pec-gateway.js [Code.js] [sortie.gs]
const M = require('./generer-moteur.js');
const ENTREES = ['obtenirOptionsFormulaire', 'soumettreFormulairePEC', 'ajouterOrganisme', 'actualiserPrestatairesWeb', 'effacerToutWeb', 'traiterPDFUploadPECWeb',
  'listerFichiersGeneres', 'envoyerFichierParMail', 'lireFichierPourImpression', 'supprimerFichierGenere', 'ouvrirDossierPDFWeb', 'ouvrirDocPourModification', 'actualiserPdfDepuisDoc', 'lireSitesFichier', 'definirSitesFichier', 'lireSitesContrat', 'definirSitesContrat', 'pecApercuMacaron_'];

const ENTETE = '// GÉNÉRÉ par outils/generer-pec-gateway.js à partir de apps-script/prise-en-charge/Code.js — ne pas modifier à la main (modifier Code.js).\n' +
  '// Moteur « Prise en charge et autorisation d\'accès » exécuté par la passerelle : mêmes fonctions, noms préfixés pecw_ / PECW_.\n';
// Enquetes.gs (partagé, repris tel quel) lit ces trois constantes sous leur nom d'origine
const ALIAS = '\n// Noms d\'origine attendus par EnquetesPartage.gs\nvar PEC_SS_ID = PECW_PEC_SS_ID;\nvar SUIVI_CPM_ID = PECW_SUIVI_CPM_ID;\nvar SUIVI_CPM_TAB = PECW_SUIVI_CPM_TAB;\n';

function generer(srcPath, sortie) {
  return M.generer({ srcPath, sortie, entrees: ENTREES, prefixeMin: 'pecw', prefixeMaj: 'PECW', entete: ENTETE, alias: ALIAS });
}
if (require.main === module) {
  const r = generer(process.argv[2] || 'apps-script/prise-en-charge/Code.js', process.argv[3] || 'apps-script/gateway/PecMoteur.gs');
  console.log(r.fonctions.length + ' éléments repris : ' + r.fonctions.join(', '));
}
module.exports = { generer, declarations: M.declarations, fermeture: M.fermeture, ENTREES };
