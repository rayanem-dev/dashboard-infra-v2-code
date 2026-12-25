# Passerelle locale — portail Infra RNS (réseau LAN, aucun service Google)

Extension du prototype `local/pec/` (Prise en charge, validé en premier car le plus complexe) à **toute la
passerelle** (`apps-script/gateway/`, 68 fichiers `.gs`) et à la soixantaine de pages `.html` du portail
(`badges.html`, `benchmark.html`, `planning.html`, `inventaire.html`...). But identique : faire tourner le
portail sur un poste de la division, en réseau local, sans connexion internet ni compte Google.

**Même principe que `local/pec/`, appliqué à toute la passerelle** : zéro code métier dupliqué. Le constat qui
rend ça possible : chaque fichier `.gs` de `apps-script/gateway/` a déjà un `module.exports` et une suite de
tests Node (`apps-script/gateway/test/*.test.js`) — la logique pure est donc déjà portable telle quelle ; seule
la couche d'entrée/sortie (Google Sheets, CacheService, PropertiesService, MailApp) doit être réécrite, module
par module, en gardant exactement le même algorithme.

**Ne pas confondre avec `portail-php/`** : ce dossier est un portage PHP/MySQL **séparé**, pour un futur
redéploiement chez un hébergeur quelconque (pas de compte Google), indépendant de cette passerelle locale LAN —
les deux existent en parallèle, pour des besoins différents.

## Ce qui tourne déjà

- **Session complète** : `liste` (recherche de compte), `login`, `activer` (première connexion avec un code),
  `demanderCode`, `reprendre` (« rester connecté »), `logout`, `changer_mdp`, `me`, `menu` — même algorithme de
  hachage que `Auth.gs` (sel + poivre, SHA-256 itéré 2000 fois), mêmes constantes (`Config.gs`, `CFG`), rôles et
  résolution des droits strictement réutilisés depuis `Droits.gs` (`require` direct, zéro réécriture).
- **Pages réelles servies telles quelles** : `connexion.html`, `portail.html` copiées sans modification, avec
  tout `css/`, `js/`, `img/` du vrai site. Seul `public/js/config.js` est local (`GATEWAY_URL = '/api/gw'` au
  lieu de l'URL Apps Script) — `js/api.js` et `js/garde.js`, qui font tout le travail de transport et de
  contrôle d'accès, sont les **vrais fichiers**, totalement inchangés (ils parlent déjà en `{action, token,
  ...}` / `{ok, ...}` : exactement le contrat que `server.js` reproduit).
- **18 modules branchés** (logique pure réutilisée telle quelle via `require()`, seule l'E/S réécrite en
  SQLite/FS — sauf Planning/Modifications et Organigramme, voir plus bas) :
  - **Titre de congé** (`TitresConge.gs`) : `tc_liste/enregistrer/demander/decider/supprimer`.
  - **Dossier de sortie commun** (`Sortie.gs`) : `sortie_liste/imprimer/envoyer/supprimer/tout_supprimer`, sur un
    dossier local au lieu d'un dossier Drive.
  - **Signalements terrain** (`Signalements.gs`) : `signal_creer/liste/statut/prestataire`.
  - **Dotation EPI** (`Epi.gs`) : `epi_moi/enregistrer/liste/envoyer_lien`.
  - **Vivier des entreprises** (`Vivier.gs`) : `vivier_liste/enregistrer/supprimer`.
  - **Réservation de vol et de bus** (`Reservation.gs`, `ReservationBus.gs`) : `reservation_*`,
    `reservation_bus_*`, avec apprentissage des trajets.
  - **Interrupteur Pause du portail** (`Pause.gs`) : le vrai `pauseControler_`, appliqué à chaque action.
  - **Changement d'adresse e-mail** (`CourrielChange.gs` + `Store.renommerEmail`) : `admin_email_changer`.
  - **Usage des applications** (`UsageApps.gs`) : `usage_app`, et `menu` renvoie désormais de vrais compteurs.
  - **Journal de connexion et dépannage** (`Connexions.gs`) : `admin_connexions/diagnostic/mdp/test_mail/
    emails/email_contact`.
  - **Profil personnel et demandes d'accès** (`Profil.gs`) : `profil_*`, `acces_*`, `photos_mini`.
  - **Planning (rotations) et simulation/modification** (`Modifications.gs` + le moteur partagé
    `js/simulation.js`) : `situation`, `rotation_enregistrer`, `reliquat_enregistrer`, `planning`,
    `planning_initial/effacer`, `simu_*`, `modif_*`. Contrairement aux autres modules, `Modifications.gs`
    (comme `Main.gs`) n'a pas de `module.exports` — logique entièrement impure côté Apps Script — donc
    `lib/planning.js` réécrit cette couche à la main (même principe que `Auth.gs`), en ne réutilisant que les
    moteurs purs déjà testés (`Planning.gs`, `Cycle.gs`, `Dates.gs`, `VisAVis.gs` pour `planningPortee_`,
    `js/simulation.js`).
  - **Benchmark des prix** (`Benchmark.gs`) : `benchmark_liste/lire/enregistrer/supprimer`.
  - **Requête de transport de personnel** (`Transport.gs`) : `transport_telephone`.
  - **Organigramme dynamique** (`Organigramme.gs`, lui non plus sans `module.exports` : repris à la main dans
    `lib/organigramme.js`) : `organigramme`.
  - **Inventaire par exercice** (`Inventaire.gs`) : `inv_exercices/lire/creer/ecrire/supprimer/cloturer/photo(_lire/
    _suppr)` — hors `inv_injecter`/`inv_global_*` (fichier global amortissable, dépendance externe).
  - **Badges prestataires** (`Badges.gs`, lui non plus sans `module.exports` de base : export additif ajouté
    pour la seule logique pure — fusion, numérotation/historique, portée prestataire) : `badges_donnees/
    personnes_sauver/entreprises_sauver/numeroter`. Les « Enquêtes administratives » (classeur externe) et le
    Suivi CPM ne sont pas repris : en local, la saisie manuelle (BadgesPersonnes/BadgesEntreprises) est la
    seule source.
  - Aucun de ces modules n'envoie d'e-mail réel (pas de SMTP local) : chaque action qui enverrait un message en
    ligne le journalise seulement, en console et dans `Store.journal`.

## Authentification locale : une vraie différence avec la version en ligne

Pas de serveur SMTP en local : `demanderCode`/`emettreCode` ne peuvent pas envoyer de code par e-mail. Le code à
usage unique est écrit dans le journal **et affiché dans la console du serveur** (`console.log`) — à transmettre
de vive voix, comme le « code de secours administrateur » déjà prévu en production pour qui n'a pas d'adresse
e-mail. Pas d'interrupteur « mode pause » ni d'options `Parametres.gs` non plus pour l'instant (`pause_etat`
répond toujours « pas en pause »).

## Lancer

```sh
cd local/gateway
npm install
node server.js
```
Puis ouvrir `http://localhost:3900/connexion.html`. Pas encore de compte : en créer un directement dans
`data/gateway.db` (table `utilisateurs` + `droits_role`) le temps qu'un import depuis BDDORGA/Gateway_DB existe
(voir « Pas encore fait »). Mot de passe par défaut `0000` à la première connexion, comme en ligne, SAUF pour
secretariat/chef_division/chef_service/interim_chef_service (doivent passer par `emettreCode` + `activer`).

## Organisation

```
local/gateway/
  db/init.js      schéma SQLite (remplace le classeur Gateway_DB + le classeur « Identifiants » séparés en ligne)
  lib/store.js        Store.gs local (même contrat : table/utilisateur/parUid/maj/supprimer/journal)
  lib/auth.js         Auth.gs local (même algorithme et constantes ; sessions/« rester connecté » en SQLite)
  lib/parametres.js   Parametres.gs local minimal (clé/valeur), pour les modules qui lisent des réglages
  lib/titres-conge.js, lib/sortie.js, lib/signalements.js, lib/epi.js, lib/vivier.js,
  lib/reservation.js, lib/reservation-bus.js, lib/pause.js, lib/courriel.js, lib/usage-apps.js,
  lib/connexions.js, lib/profil.js, lib/planning.js, lib/benchmark.js, lib/transport.js,
  lib/organigramme.js, lib/inventaire.js, lib/badges.js   les 18 modules branchés (ci-dessus)
  server.js       passerelle (POST /api/gw), route_() étendu action par action, module par module
  public/         vraies pages .html + vrais css/js/img du portail ; seul public/js/config.js est local
```

## Prochaines étapes (module par module, dans l'ordre d'intégration)

Une quarantaine de fichiers `.gs` restants dans `apps-script/gateway/` (Annuaire, Dotation, Habilitations,
Rapports (le plus gros morceau restant, avec médias et diapositives), Divergences, CpmJournal,
Note d'intérim...), chacun avec son `module.exports` pur déjà testé — à brancher un par un dans `route()`
(`server.js`), avec sa propre page copiée dans `public/` et ses tables SQLite. Travail de fond, pas fini en une
fois : chaque module suit le même canevas que les 18 déjà branchés (reprendre la logique pure telle quelle,
réécrire seulement l'E/S Sheets → SQLite, copier la vraie page, tester avant de committer).

Modules volontairement repoussés (pas sans objet, juste plus coûteux à porter fidèlement) :
- **Note d'intérim** (`NoteInterim.gs`) : nécessite un vrai modèle Google Docs à récupérer et adapter, comme
  pour les modèles « Autorisation »/« Macaron » de Prise en charge.
- **Dotation** (`Dotation.gs`) : le moteur réel (`DotationMoteur.gs`, fonctions `dtw_*`) est généré par un
  outil de déploiement et n'existe pas dans ce dépôt.
- **CpmJournal** (`CpmJournal.gs`) : l'instantané quotidien compare la feuille « Suivi CPM » réelle à l'état de
  la veille — dépendance externe non reproductible en local (même catégorie que BDDORGA).
- **Rapports** (`Rapports.gs` + une grosse partie de `Main.gs`) : module pur déjà testé, mais la couche
  impure (médias via Drive, diapositives via Slides, envoi consolidé) est large et imbriquée — pas encore
  étudiée en détail.
- **Habilitations, Divergences, Annuaire** : dépendent de données externes non reproductibles en local
  (BDDORGA, enquêtes administratives sur Drive) ; Badges a été porté malgré cette même dépendance, en gardant
  la saisie manuelle comme seule source locale (voir ci-dessus) — le même traitement reste à étudier pour
  celles-ci.

- Import réel des utilisateurs (BDDORGA n'existe pas en local : saisie/CSV à définir, sur le modèle de l'import
  CSV du Suivi CPM dans `local/pec/`).
- Catalogue réel des Modules/Applications (actuellement vide — à peupler depuis le vrai onglet « Applications »,
  ou nouveau script d'import).
