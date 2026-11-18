# Portail Infrastructure RNS — version PHP / MySQL

Version **parallèle**, en PHP 8.1+ et MySQL/MariaDB, du portail Apps Script du dossier `apps-script/gateway/`
de ce dépôt. Elle existe pour qu'une future redéploiement sur un autre hébergeur soit plus simple (PHP + MySQL
chez n'importe quel hébergeur, sans compte Google) — **elle ne remplace rien** : la passerelle Apps Script et
le site restent tels quels, inchangés, et continuent d'être la version en production.

**Lire `MIGRATION.md` avant toute chose** : il dit précisément ce qui est porté ici et ce qui ne l'est pas
encore (c'est la majeure partie du catalogue). Ne jamais présenter cette version comme complète.

## Démarrer en local

Prérequis : PHP ≥ 8.1 avec les extensions `pdo_mysql` et `json`, Composer, un serveur MySQL ou MariaDB.

```bash
cd portail-php
composer install
cp .env.example .env            # puis renseigner DB_*, PEPPER, ENVOI_CLE
mysql -u root -e "CREATE DATABASE infra_portail CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -u root infra_portail < sql/schema.sql
php -S 127.0.0.1:8099 -t public     # API sur http://127.0.0.1:8099/
```

Tester que l'API répond :

```bash
curl -X POST http://127.0.0.1:8099/ -d '{"action":"liste","q":"test"}'
```

## Lancer les tests

Testeur maison (sans PHPUnit, même esprit « sans dépendance » que le reste du dépôt) : chaque fichier
`tests/*.test.php` retourne une liste de cas, exécutés contre une **vraie base MySQL de test** (pas de mock
de SQL) — créer cette base une fois :

```bash
mysql -u root -e "CREATE DATABASE infra_portail_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -u root infra_portail_test < sql/schema.sql
cp .env.example .env.test       # adapter DB_NAME=infra_portail_test
php tests/runner.php            # tous les tests
php tests/runner.php puits      # seulement les tests dont le nom contient « puits »
```

## Organisation

```
portail-php/
  public/index.php     routeur — même contrat que apps-script/gateway/Main.gs : POST { action, token?, ... } → { ok, ... }
  src/Core/             Config, Db (PDO), Cfg (constantes), Cache (remplace CacheService), Store (remplace Store.gs),
                        Annuaire (validation e-mail, nom affichable — sous-ensemble d'Annuaire.gs), Bootstrap, ApiException
  src/Auth/             Auth (port de Auth.gs), Droits (port de Droits.gs, fonctions pures), AuthException
  src/Mail/             Mailer (interface), LogMailer (pilote par défaut : écrit dans storage/logs/mail.log,
                        AUCUN service tiers), Mail (port du sous-ensemble utile de Mail.gs)
  src/Modules/          un fichier par application portée (Puits.php pour l'instant — voir MIGRATION.md)
  sql/schema.sql        tout le schéma MySQL envisagé : tables servies (socle + Puits) ET tables esquissées
                         pour le reste du catalogue (marquées « Esquissée seulement » dans leurs commentaires)
  tests/                testeur maison + tests contre une vraie base MySQL de test
  scripts/import/       (à venir) import CSV depuis une extraction des classeurs Google Sheets existants
  storage/              fichiers générés, journal des e-mails (LogMailer) — hors du dossier public/
```

## Principes de portage

- **Fidélité d'abord** : chaque fonction porte le même nom (en version PHP idiomatique) et le même comportement
  que son équivalent `.gs`, y compris les cas particuliers documentés en commentaire dans l'original (ex. :
  pourquoi `puits_enregistrer` écrase un champ non renvoyé par le formulaire alors que `fusionner()`, utilisé
  par l'import en masse, le préserve). Quand un comportement diffère, le commentaire PHP l'explique et renvoie
  au fichier `.gs` d'origine.
- **Aucun service tiers imposé** : le pilote d'e-mail par défaut (`LogMailer`) n'envoie rien, conformément à
  la consigne de ne plus dépendre d'un service tiers pour les données de l'entreprise.
- **Rien de fictif présenté comme réel** : `MIGRATION.md` liste explicitement ce qui manque. Une action non
  portée renvoie une erreur claire (`code: 'ACTION_INCONNUE'`), jamais un résultat inventé.
