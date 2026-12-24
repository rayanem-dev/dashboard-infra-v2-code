# Prototype local — Prise en charge (réseau local, aucun service Google)

Démonstration que l'architecture « local, sans internet » étudiée (voir conversation du 23/12/2026) fonctionne
réellement, sur le module le plus complexe (Prise en charge / autorisation d'accès / macaron).

**Copie conforme du portail en ligne** (24/12/2026) : après un premier essai jugé trop éloigné du vrai format,
`public/prise-en-charge.html` est maintenant **la vraie page** (copiée telle quelle depuis la racine du dépôt,
même CSS, même formulaire, mêmes textes) — seul le haut de page (le pont `google.script.run`) a été remplacé pour
appeler le serveur local au lieu de la passerelle Google. Les PDF générés utilisent les **vrais modèles** : l'export
HTML réel des Google Docs « AAPMST » (autorisation) et « Macaron » (balises, tableaux, couleurs, logo, texte
bilingue FR/AR identiques), et une page HTML qui reproduit à l'identique la mise en page que `pecConstruireDoc_`
construit par code pour la Prise en charge (aucun modèle Google Docs n'existe pour celle-ci).

## Ce qui est prouvé ici

- **SQLite au lieu de Google Sheets** : tables `suivi_cpm` (remplace le Suivi CPM), `organismes`, `pec_demandes`,
  `fichiers_generes`. Un seul fichier (`data/pec.db`), mode WAL (écritures concurrentes sans bloquer les lectures —
  prévu pour 4 à 10 personnes en même temps).
- **PDF identiques aux vrais documents** : `templates/autorisation.html` et `templates/macaron.html` sont l'export
  HTML réel des modèles Google Docs (AUTORISATION_ID / MACARON_ID de Code.js), nettoyés des images externes
  (`docs.google.com/drawings`, qui ne chargeraient jamais hors-ligne) remplacées par des équivalents visuels
  simples. `templates/pec.html` reproduit la mise en page codée de `pecConstruireDoc_`. Pages aux bonnes
  dimensions (autorisation : A4 portrait : macaron et PEC : A4 paysage, comme les vrais documents). Rendu par
  Chromium (Playwright, déjà présent sur cette machine de développement) ; sur le poste de la division, installer
  Playwright (`npx playwright install chromium`) ou substituer LibreOffice headless.
- **Même page, même formulaire** : `public/prise-en-charge.html` est la vraie page du portail (pas une
  reconstruction). Son pont `google.script.run.<fn>(...)` appelle `POST /api/pec` avec `{ fn, args }`, un unique
  dispatcher côté serveur (`server.js`, objet `FN`) qui reproduit chaque fonction de `Code.js` avec la **même
  signature et la même forme de réponse** (`{ success, fichiers/liens/macarons/... }`), mais sur SQLite/fichiers
  locaux au lieu de Sheets/Drive/Docs.
- **Aucun code métier dupliqué** : les règles (date de fin du macaron, tolérance du numéro de contrat, ligne
  CONTRAT sans le mot « ORGANISME », répartition par base de vie, dédoublonnage des personnes...) viennent
  **directement** de `apps-script/prise-en-charge/Code.js` et `LecturePEC.gs` (`datesFin_`, `cleContratCpm_`,
  `finContrat_`, `pecRemplacementContrat_`, `repartirParBase_`, `pecDedoublonner_`, `pecColonneEntreprise_`,
  `pecChoixCases_`, `pecEstSh_`, `EMPUTATIONS`, `BASES`, le logo...). Un correctif dans ces fichiers profite donc
  automatiquement à cette version locale aussi.

## Lancer le prototype

```sh
cd local/pec
npm install
node server.js
```
Puis ouvrir `http://localhost:3800/prise-en-charge.html` (ou `http://<ip-du-poste>:3800/prise-en-charge.html`
depuis un autre poste du réseau local). Le Suivi CPM local s'alimente soit à la main (`POST /api/suivi-cpm`), soit
par import CSV via la page `http://localhost:3800/admin-suivi-cpm.html` (export du vrai Suivi CPM Google Sheets,
onglet « suivi » : Fichier → Télécharger → CSV) — voir « Import du Suivi CPM » ci-dessous.

## Import du Suivi CPM

Plutôt qu'une dépendance npm risquée pour lire un vrai `.xlsx` (zip, vulnérabilités connues sans correctif côté
SheetJS/exceljs — `npm audit`), l'import se fait en **CSV** : export natif de Google Sheets, aucune bibliothèque de
lecture de zip nécessaire (`lib/csv.js`, zéro dépendance). Mêmes colonnes que `lireFinContratCpm_` /
`synchroniserPrestataires` (Code.js) : N°Dossier (C), Intitulé (D), Statut (I), Entreprise (M), N°Contrat (N), date
ODS (Q), durée en jours (R), Échéance (S), fin après prolongation 1/2 (AQ/AR) — données à partir de la 3e ligne.
`POST /api/suivi-cpm/import` (champ `fichier`, multipart) **remplace** tout le Suivi CPM local (comme
`synchroniserPrestataires` reconstruit l'onglet Config), jamais une fusion ligne à ligne. Page d'import :
`public/admin-suivi-cpm.html`.

## Testé et confirmé (24/12/2026)

- Un contrat numéroté avec une échéance renseignée dans le Suivi CPM local → le macaron suit bien la fin de
  contrat, l'autorisation reste mensuelle (comportement vérifié dans le vrai PDF généré, texte extrait au
  `pdftotext`).
- Un « organisme » (pas de numéro de contrat) → son nom s'affiche normalement dans le PDF (« CONTRAT : SONATRACH
  DIVISION LABORATOIRES »), jamais le mot « ORGANISME » ni un tiret orphelin.
- Une Prise en charge complète (hébergement + restauration) ET une Autorisation/Macaron générées en une seule
  soumission (comme le vrai formulaire), avec le tableau multi-personnes et la répartition par base de vie.
- La vraie page `prise-en-charge.html` se sert correctement (`GET /prise-en-charge.html` → 200), avec ses
  véritables icônes et son CSS.
- Import CSV du Suivi CPM (2 lignes d'en-tête, une ligne vide au milieu du tableau, une ligne sans entreprise) →
  seules les lignes avec N°Contrat ET Entreprise sont reprises, dans le bon ordre (les positions ne sont pas
  décalées par la ligne vide).
- Sites concernés mémorisés pour un contrat (bouton « Sites ») → les 10 lignes OUI/NON de l'autorisation et les
  badges du macaron sont cochés/décochés en conséquence dans le PDF (vérifié visuellement, y compris les sites
  accentués « Aéroport », « Direction Régionale », « POSTE BLINDÉ »). Travail de nuit coché → case « Nuit » de
  l'autorisation cochée dans le PDF.

## Fonctions couvertes par le dispatcher local (`server.js`, objet `FN`)

Complètes : `obtenirOptionsFormulaire`, `actualiserPrestatairesWeb`, `ajouterOrganisme`, `apercuMacaron`,
`soumettreFormulairePEC` (Prise en charge + Autorisation/Macaron), `listerFichiersGeneres`,
`lireFichierPourImpression`, `supprimerFichierGenere`, `lireSitesContrat`/`definirSitesContrat` (persistées en
base, table `sites_memo`) **et répercutées dans le PDF** : les sites cochés (`lib/sites.js`,
`appliquerSitesAutorisationHtml_`/`appliquerSitesMacaronHtml_`, même règle que `appliquerSitesAutorisation_`/
`appliquerSitesMacaron_` de Code.js) et la case « Nuit » de l'autorisation (`cocherNuitHtml_`, cochée quand
`travailNuit` est demandé — même règle que `cocherNuit_`).

Non disponibles pour l'instant (répondent proprement, sans jamais faire planter la page) : `rechercherPersonnes`
(annuaire), `verifierEnquetes`/`historiquePEC`/`memoirePEC`, `envoyerFichierParMail` (pas de SMTP local),
`traiterPDFUploadPECWeb` (OCR), `ouvrirDocPourModification`/`actualiserPdfDepuisDoc` (édition Google Docs, non
pertinent ici), `effacerToutWeb`, `definirSitesFichier`/`lireSitesFichier`, `verifierAutorisationsVehicules`.

Non reprises dans ce prototype : le bandeau d'annonce (`js/diffusion.js`) et le pied de page (`js/pied.js`,
brique `basdepage`), qui dépendent de la passerelle en ligne.

## Pas encore fait (prochaines étapes si on continue dans cette voie)

- Les fonctions listées ci-dessus comme « non disponibles ».
- Authentification (comptes locaux ou annuaire de la division) — aucune pour l'instant.
- Sauvegarde du dossier `data/` (pas de sauvegarde automatique façon Drive ici).
- Installation réelle sur le poste de la division (vérifier la version de Node.js disponible — ce prototype
  utilise `node:sqlite`, qui demande Node ≥ 22.5 ; à défaut, remplacer par `better-sqlite3`).
