# Ce qui est porté, et ce qui ne l'est pas encore

Document à tenir à jour à chaque ajout. Objectif : ne jamais laisser croire que cette version PHP fait tout ce
que fait la passerelle Apps Script. État au 18/11/2026 (6.113.0 côté Apps Script).

## Porté et testé (contre une vraie base MySQL, pas de mock)

| Domaine | Fichiers | Actions de `public/index.php` |
|---|---|---|
| Authentification | `src/Auth/Auth.php` (port intégral de `Auth.gs`) | `liste`, `demanderCode`, `login`, `activer`, `reprendre`, `logout`, `changer_mdp`, `me` |
| Droits (RBAC) | `src/Auth/Droits.php` (port intégral, fonctions pures) | utilisé par `me`, `menu` |
| Menu | — | `menu` (lit `modules` + `applications`) |
| Carte des puits | `src/Modules/Puits.php` | `puits_liste`, `puits_enregistrer`, `puits_supprimer` |

Tests : `tests/auth.test.php`, `tests/droits.test.php`, `tests/puits.test.php` — 17 cas, tous verts au
18/11/2026 (`php tests/runner.php`).

### Ce qui, dans l'authentification, diffère volontairement de CacheService/PropertiesService

Remplacements fonctionnellement équivalents (même durée de vie, même comportement à usage unique) :

- Sessions (`S_<jeton>`) → table `sessions` (jeton **haché** en base, jamais stocké en clair).
- Mode support (`I_<jeton>`) → colonne `sessions.usurpe_par`.
- « Rester connecté » (propriétés `RM_*`) → table `remember_tokens` (empreinte seule, comme côté Apps Script).
- Compteurs anti-abus (`T_`, `C_`, `ECN_`) → table `compteurs_abus`.
- Code de confirmation de nouvelle adresse (`EC_<email>`) → table générique `cache_temporaire`.

## Esquissé dans `sql/schema.sql` mais PAS servi par du code PHP

Tables créées (pour fixer les colonnes dès maintenant) mais sans module PHP dessus : `cpm_dossiers`,
`chantiers`, `rapports_journaliers`, `rapports_lignes`, `documents_generes`, `inventaire_articles`,
`inventaire_mouvements`. Chacune porte un commentaire SQL `COMMENT='Esquissée seulement…'`.

## Pas encore commencé (ni table, ni code)

- **Signaler route barrée** (`Signalements.gs`, table `signalements` déjà dans le schéma) — prochain module
  logique à porter : structure proche de Puits (CRUD + droits), mais avec les notifications par e-mail aux
  responsables (`Signal.destinataires`) et la proposition d'auto-remplissage du rapport journalier.
- **Vivier des entreprises** (table `vivier` déjà dans le schéma).
- **Suivi CPM** (`ReglesCpm.gs`/`ArretsCpm.gs`/`SuiviCpmV6.gs`) : logique de délais déjà pure côté JS
  (`js/regles-cpm.js`, `js/arrets-cpm.js`) — la plus simple à traduire ensuite, mécaniquement.
- **Planning, organigramme dynamique, affectations, simulation de planning, rapports journaliers, inventaire,
  badges, dotation, requêtes de transport, fiches d'évaluation, bons de sortie** — tout le reste du menu de
  `Main.gs` (voir son commentaire d'en-tête pour la liste des modules et de leurs actions).
- **Administration** : rôles/modules/droits modifiables depuis l'écran (`admin_etat`, `admin_role`,
  `admin_droit`, `admin_exception`, `admin_app`…) — `Droits::configurer()` existe déjà côté PHP et
  `Bootstrap::chargerRoles()` l'applique, mais aucune action d'écriture n'est câblée.
- **Pause du portail** (`Pause.gs`) : pas portée. La table `portail_pause` existe dans le schéma mais
  `public/index.php` ne la consulte pas encore — tant que ce n'est pas fait, cette version PHP ne doit PAS
  tourner en production à côté du portail Apps Script sans vérifier ce point.
- **`envoi_externe` / `envoi_externe_destinataire`** (clé partagée pour les 5 applications séparées) : pas
  portées. Les 5 applications séparées restent, pour l'instant, exclusivement raccordées à la passerelle
  Apps Script.
- **Carte des puits — fond de carte (tuiles)** : `puits_tuiles` n'est pas portée (elle suppose un cache de
  tuiles PNG — Drive côté Apps Script, un dossier ou un object storage côté PHP — et un appel sortant vers le
  fournisseur de relief). `puits_importer` (fusion en masse depuis un fichier) n'est pas câblée sur une action
  de `public/index.php` non plus, bien que `Puits::fusionner()` (la logique pure) soit déjà portée et testée.
- **BDDORGA** (synchronisation avec l'organigramme Google Sheets externe) : n'existe plus comme source
  séparée dans cette version — la table `utilisateurs` est la seule source. Un éventuel import initial depuis
  BDDORGA se ferait par un script CSV ponctuel (voir `scripts/import/`, à écrire), pas par une synchronisation
  permanente.
- **Génération de PDF** (fiches d'évaluation, bons, demandes de planning…) : la passerelle actuelle s'appuie
  sur Google Docs/Slides pour convertir du HTML en PDF ; côté PHP il faudra une bibliothèque dédiée (ex.
  mPDF ou Dompdf — à choisir) ou un appel à un service de conversion maison, à documenter ici une fois décidé.
- **Stockage des fichiers générés** : la table `documents_generes` prévoit un champ `chemin`, mais aucun
  module n'écrit encore de fichier dans `storage/uploads/`.

## Import des données existantes

Aucune donnée réelle n'a été migrée dans cette version (aucun accès aux classeurs Google Sheets de production
depuis cet environnement de développement). `scripts/import/` est prévu pour des scripts PHP ponctuels
(CSV → MySQL) le jour où une vraie migration est décidée ; aucun script n'y est écrit pour l'instant.

## Base de données de développement

Nom `infra_portail`, utilisateur `infra` / mot de passe `infra_dev_2026` — **valeurs de développement local
uniquement**, à ne jamais réutiliser telles quelles pour un environnement réel (`.env` n'est pas commité :
voir `.gitignore`).
