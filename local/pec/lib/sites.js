// Application des sites concernés (OUI/NON) et de la case « Nuit » directement sur les gabarits HTML (autorisation,
// macaron) — même logique que appliquerSitesAutorisation_ / appliquerSitesMacaron_ / cocherNuit_ de Code.js (qui,
// eux, manipulent un DocumentApp.Body), mais ici par substitution de texte dans le HTML exporté du vrai modèle.
// sitesNormaliser_, texteCase_, cleSite_, SITES_AUTORISATION, SITES_MACARON viennent directement de Code.js : la
// liste des sites et la règle « coché / non coché » ne sont donc jamais dupliquées.
'use strict';
const path = require('path');
const CodeJs = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'prise-en-charge', 'Code.js'));
const { sitesNormaliser_, texteCase_, SITES_AUTORISATION, SITES_MACARON } = CodeJs;

function echapperRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
// L'export HTML du vrai modèle encode les accents en entités (ex. "Aéroport" -> "A&eacute;roport") : il faut les
// réécrire de la même façon avant de chercher le nom du site dans le gabarit, sinon "Aéroport"/"Direction Régionale"/
// "POSTE BLINDÉ" ne sont jamais trouvés (seuls accents présents dans SITES_AUTORISATION / SITES_MACARON).
function commeDansLeGabarit_(s) { return s.replace(/é/g, '&eacute;').replace(/É/g, '&Eacute;'); }

/** coches peut être null (aucun choix mémorisé pour ce contrat) : dans ce cas le gabarit reste tel quel (comme en ligne). */
function appliquerSitesAutorisationHtml_(html, coches) {
  if (!coches) return html;
  const etat = sitesNormaliser_(coches);
  SITES_AUTORISATION.forEach(site => {
    const motif = new RegExp('(>' + echapperRegex(commeDansLeGabarit_(site)) + '<\\/span><\\/p><\\/td>[\\s\\S]{0,1500}?>)OUI(<\\/span>[\\s\\S]{0,1500}?>)NON(<)');
    html = html.replace(motif, (m, g1, g2, g3) => g1 + texteCase_(etat[site], 'OUI') + g2 + texteCase_(!etat[site], 'NON') + g3);
  });
  return html;
}

function appliquerSitesMacaronHtml_(html, coches) {
  if (!coches) return html;
  const etat = sitesNormaliser_(coches);
  Object.keys(SITES_MACARON).forEach(site => {
    const nomMacaron = SITES_MACARON[site];
    const motif = new RegExp('>' + echapperRegex(commeDansLeGabarit_(nomMacaron)) + '<');
    html = html.replace(motif, '>' + texteCase_(etat[site], '') + nomMacaron + '<');
  });
  return html;
}

/** Le gabarit (voir templates/autorisation.html) ne contient qu'une seule case ☐ (celle de « Nuit ») : la cocher = ☐ → ☒. */
function cocherNuitHtml_(html, nuit) {
  return nuit ? html.replace('☐', '☒') : html;
}

module.exports = { appliquerSitesAutorisationHtml_, appliquerSitesMacaronHtml_, cocherNuitHtml_ };
