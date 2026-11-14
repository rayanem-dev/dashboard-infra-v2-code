# Script du fichier « Suivi CPM V 5 »

Le script du fichier (Extensions → Apps Script) n'est pas versionné ici : il se modifie directement dans le fichier.

## Statut automatique à 100 %
Ajouter cette fonction, et UNE ligne dans `processRow` (juste avant `verifierEcheanceDepassee(sheet, row, map);`) : `statutSiCent(sheet, row, map);`

```js
// ---------- À 100 % : le statut (Attribué / Dossier en cours) passe en « Contrat en exécution » ----------
function statutSiCent(sheet, row, map) {
  var cellStatut = sheet.getRange(row, col(map, H.STATUT, true));
  var pct = sheet.getRange(row, col(map, H.POURCENT, true)).getValue();
  var cent = (typeof pct === 'number') ? (pct === 1 || pct === 100) : normalize(pct).replace(/[\s%]/g, '') === '100';
  var s = normalize(cellStatut.getValue());
  if (cent && (s.includes('attribue') || s.includes('en cours'))) cellStatut.setValue('Contrat en exécution');
}
```

Pourquoi dans `processRow` et pas dans un nouveau `onEdit` : le % Réalisé est écrit par le script lui-même (quand on choisit l'Étape) ; une écriture faite par un script ne déclenche jamais `onEdit`. `processRow` est appelé après chaque modification et par le rafraîchissement quotidien, donc les dossiers déjà à 100 % sont corrigés aussi.

## Classement automatique par statut
Ordre (haut → bas) : Bloqué · Non démarré · Dossier en cours · Attribué · Contrat en exécution · Contrat échu · Infructueux (statut vide ou inconnu : tout en bas).

1. Coller `TriStatut.gs` à la fin du script du fichier (fonctions `rangStatut` et `trierParStatut`).
2. Dans `onEdit`, juste après la boucle `for (var r = 0; r < numRows; r++) { … }` (avant l'accolade qui ferme `onEdit`) :
```js
  // 📚 Classement automatique : quand le Statut (ou ce qui le fait changer) est modifié
  var touche = [col(map, H.STATUT, true), col(map, H.ETAPE, true), col(map, H.POURCENT, true), col(map, H.TYPE, true)].some(function (c) { return c >= startCol && c < startCol + numCols; });
  if (touche && startRow + numRows - 1 >= DATA_START_ROW) trierParStatut(sheet, map);
```
3. Dans `rafraichirTouteLaFeuille`, juste après la boucle `for (var row = …) { … }` et avant `if (erreurs.length > 0)` :
```js
  try { trierParStatut(sheet, map); } catch (err) { erreurs.push('Tri : ' + err.message); }
```
La première fois, une colonne « Ordre statut » est créée tout à droite (masquée) : elle contient le rang de chaque ligne et sert de clé de tri. Après le tri, les listes déroulantes « Etape » sont remises d'aplomb selon le Type de chaque ligne.
Le tri se déclenche aussi quand le % Réalisé passe à 100 % (le statut change tout seul), donc la ligne descend dans « Contrat en exécution » sans rien faire.

## Script complet et versions
Le fichier à coller en entier dans Apps Script est `SuiviCPM-complet.gs`. Chaque modification augmente `VERSION_SCRIPT` (5.4, 5.5…) et ajoute une ligne à l'historique en tête du fichier ; la version s'affiche dans le menu « Suivi CPM · v5.4 » de la feuille. Les anciens extraits ci-dessus (statut à 100 %, tri) y sont déjà intégrés : ne rien coller d'autre.

Version 5.6 : un contrat « échu » dont la fin calculée est encore à venir repasse en exécution (une erreur de saisie corrigée n’est plus définitive). Version 5.5 : le reclassement se déclenche dès que le statut d’une ligne change, quelle que soit la colonne modifiée. Nouveautés 5.4 : colonnes « Date arrêt 1 / Date reprise 1 / Date arrêt 2 / Date reprise 2 » (le comptage est suspendu, la fin recule du nombre de jours d'arrêt ; sans reprise le contrat n'est jamais « échu »), et **commentaire automatique** tant que le statut est « Contrat en exécution » (ODS, durée, fin prévue, puis arrêt / reprise / prolongation dès qu'ils surviennent).

## Suivi CPM V6 (saisie dans le portail)
La page `suivi-cpm-v6.html` du portail lit et écrit ce fichier par la passerelle (`apps-script/gateway/SuiviCpmV6.gs`). Comme une écriture faite par un script ne déclenche pas `onEdit`, les règles de ce script (statut à 100 %, échéance, arrêts, prolongations, dead line, passation, commentaire, couleurs, classement) sont recopiées dans `js/regles-cpm.js` / `ReglesCpm.gs`. Le test `apps-script/gateway/test/regles-cpm.test.js` charge `SuiviCPM-complet.gs` et compare les résultats : **si ce script change, mettre à jour `js/regles-cpm.js` (puis la copie `.gs`) et relancer les tests.**
