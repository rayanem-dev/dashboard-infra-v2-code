# O-Hub (Orange Hub) — version PHP / MySQL

Version PHP/MySQL du portail de la Division Infrastructure. Elle vit **à côté** du site actuel (HTML + passerelle Apps Script) sans y toucher : aucun fichier existant n'est modifié, et les workflows actuels ne se déclenchent pas sur ce dossier.

- Adresse prévue : `ohub.jawladev.com` (hébergement cPanel, PHP 8.2 ou plus, MySQL, SSH).
- Branche de travail : `ohub-php`.
- Principe : l'API PHP reprend le contrat de la passerelle actuelle (`POST` JSON, jeton de session, champ `action`), de sorte que les pages du site changent très peu.

## Organisation du dossier

```
ohub/
  README.md              ce fichier
  public/                SEUL dossier visible du web (racine du sous-domaine) : public/api/index.php
  src/                   le code PHP (connexion, droits, menu…), non accessible depuis le web
  sql/                   schéma MySQL
  outils/                import depuis les Sheets (lancé à la main, en SSH)
  tests/                 tests automatiques : sh tests/tout.sh
  config.exemple.php     modèle de configuration (sans secret)
```

**Mise en place sur cPanel** : créer le sous-domaine `ohub.jawladev.com` en pointant sa « racine du document » sur `…/ohub/public` (pas sur `ohub/`). Créer la base MySQL, y exécuter `sql/schema.sql` (phpMyAdmin → Importer), copier `config.exemple.php` en `config.local.php` (dans `ohub/`) et le remplir. Le **poivre** doit être le même que la propriété `PEPPER` du script de la passerelle. Vérification : `https://ohub.jawladev.com/api/` doit répondre `{"ok":true,"service":"O-Hub"}`.

## Le site (pages)

O-Hub n'a pas de pages à lui : il sert **les mêmes pages que le site actuel**, parlant à son API (`/api/`, même contrat que la passerelle). `sh ohub/outils/assembler-front.sh` copie les pages, scripts et styles dans `ohub/public/` (non versionné) et remplace seulement l'adresse de la passerelle dans la COPIE de `js/config.js`. Le déploiement automatique le fait avant l'envoi. Une page dont les fonctions ne sont pas encore portées s'ouvre mais affiche « pas encore disponible » à l'action concernée. Essai complet dans un vrai navigateur : `php ohub/tests/e2e_front_test.php`.

## Ce qui fonctionne déjà (socle)

Connexion (recherche du nom, mot de passe, première connexion avec `0000` selon les mêmes règles, code par e-mail, code de secours du secrétariat), « rester connecté » (30 jours), déconnexion, changement de mot de passe, limites d'essais, fiche (`me`), droits et menu (`menu`), profil personnel (corrections, photo, applications accordées, demandes) et changement d'adresse de contact par code. Les demandes d'accès au secrétariat (`acces_demander`, `profil_correction`) ne sont pas encore portées. Toutes les autres actions répondent « pas encore disponible » (code `NON_PORTEE`) sans rien casser. **Aucun e-mail ne part tant que le réglage `email.suspendu` vaut `oui`** (valeur par défaut, comme la passerelle).

## Secrets : jamais dans Git

Le mot de passe MySQL, la clé du compte Google et le poivre des mots de passe vont dans un fichier `config.local.php` créé **directement sur le serveur**, hors du dossier public. Il est exclu du dépôt (`.gitignore`) et du déploiement automatique.

## Import des données depuis les Sheets

L'import lit des **CSV** (jamais les Sheets eux-mêmes, qui ne sont pas modifiés) et remplace chaque table MySQL par cet instantané.

1. **Exporter** : coller `outils/export-csv.gs` dans un nouveau projet Apps Script du compte du secrétariat et lancer `exporterPourOhub()`. Il crée un seul ZIP de CSV dans Drive (lecture seule, rien n'est modifié). À la main, on peut aussi télécharger chaque onglet en CSV : les noms de téléchargement de Google (`Gateway_DB - Utilisateurs.csv`) sont reconnus.
   **Attention : la base active est le classeur « Organigrame Div Infra » (BDDORGA), pas `Gateway_DB`**, qui est une ancienne copie figée au 17/10/2026 (depuis l'activation de la « base unique »). Les onglets de la passerelle y sont, avec les mêmes noms.
2. Décompresser le ZIP et envoyer les CSV sur le serveur dans un dossier **hors du dossier public** (par exemple `~/ohub-import/`).
3. En SSH, depuis le dossier `ohub/` : d'abord la simulation, qui n'écrit rien et affiche des compteurs :
   `php outils/importer.php --dossier=$HOME/ohub-import`
4. Si le rapport est correct : `php outils/importer.php --dossier=$HOME/ohub-import --appliquer`
5. **Supprimer les CSV du serveur** (données personnelles et empreintes de mots de passe).

Garanties : simulation par défaut ; une table dont une ligne est refusée garde son contenu précédent (sauf `--ignorer-erreurs`) ; aucune valeur n'est affichée, seulement des compteurs ; `sessions` et `tentatives` ne sont jamais touchées. Test : `php tests/importer_test.php`.

## Déploiement automatique (prévu)

Un workflow GitHub Actions publiera `ohub/` vers le serveur par SSH (rsync), uniquement quand ce dossier change. Secrets GitHub à créer : `OHUB_SSH_HOST`, `OHUB_SSH_PORT`, `OHUB_SSH_USER`, `OHUB_SSH_KEY`, `OHUB_DEPLOY_PATH`.

## Étapes

1. Schéma MySQL des tables de la passerelle (utilisateurs, modules, droits, exceptions, journal).
2. Import depuis les Sheets (instantané, sans rien modifier dans les Sheets).
3. API de connexion et de droits, avec le même hachage que l'actuelle.
4. Site d'essai sur `ohub.jawladev.com`, avec un interrupteur dans `js/config.js` pour revenir à l'ancienne passerelle.
5. Lecture des Sheets conservés par l'API PHP (compte de service Google).
6. Bascule définitive : nouvel import, puis changement d'adresse.
