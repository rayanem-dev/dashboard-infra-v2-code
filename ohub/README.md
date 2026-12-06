# O-Hub (Orange Hub) — version PHP / MySQL

Version PHP/MySQL du portail de la Division Infrastructure. Elle vit **à côté** du site actuel (HTML + passerelle Apps Script) sans y toucher : aucun fichier existant n'est modifié, et les workflows actuels ne se déclenchent pas sur ce dossier.

- Adresse prévue : `ohub.jawladev.com` (hébergement cPanel, PHP 8.2 ou plus, MySQL, SSH).
- Branche de travail : `ohub-php`.
- Principe : l'API PHP reprend le contrat de la passerelle actuelle (`POST` JSON, jeton de session, champ `action`), de sorte que les pages du site changent très peu.

## Organisation du dossier

```
ohub/
  README.md              ce fichier
  api/                   API PHP (point d'entrée public)
  sql/                   schéma MySQL
  outils/                import depuis les Sheets (lancé à la main, en SSH)
  config.exemple.php     modèle de configuration (sans secret)
```

## Secrets : jamais dans Git

Le mot de passe MySQL, la clé du compte Google et le poivre des mots de passe vont dans un fichier `config.local.php` créé **directement sur le serveur**, hors du dossier public. Il est exclu du dépôt (`.gitignore`) et du déploiement automatique.

## Déploiement automatique (prévu)

Un workflow GitHub Actions publiera `ohub/` vers le serveur par SSH (rsync), uniquement quand ce dossier change. Secrets GitHub à créer : `OHUB_SSH_HOST`, `OHUB_SSH_PORT`, `OHUB_SSH_USER`, `OHUB_SSH_KEY`, `OHUB_DEPLOY_PATH`.

## Étapes

1. Schéma MySQL des tables de la passerelle (utilisateurs, modules, droits, exceptions, journal).
2. Import depuis les Sheets (instantané, sans rien modifier dans les Sheets).
3. API de connexion et de droits, avec le même hachage que l'actuelle.
4. Site d'essai sur `ohub.jawladev.com`, avec un interrupteur dans `js/config.js` pour revenir à l'ancienne passerelle.
5. Lecture des Sheets conservés par l'API PHP (compte de service Google).
6. Bascule définitive : nouvel import, puis changement d'adresse.
