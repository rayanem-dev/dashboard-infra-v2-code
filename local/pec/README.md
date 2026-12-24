# Prototype local — Prise en charge (réseau local, aucun service Google)

Démonstration que l'architecture « local, sans internet » étudiée (voir conversation du 23/12/2026) fonctionne
réellement, sur le module le plus complexe (Prise en charge / autorisation d'accès / macaron).

## Ce qui est prouvé ici

- **SQLite au lieu de Google Sheets** : une table `suivi_cpm` remplace le Suivi CPM ; une table `pec_demandes`
  garde chaque demande ; une table `fichiers_generes` liste les PDF produits. Un seul fichier (`data/pec.db`),
  en mode WAL (écritures concurrentes sans bloquer les lectures — prévu pour 4 à 10 personnes en même temps).
- **PDF générés localement** : des gabarits HTML (`templates/`) remplacent les modèles Google Docs ; Chromium
  (déjà présent sur cette machine de développement via Playwright) les transforme en PDF. Sur le poste de la
  division, il faudra installer Playwright (`npx playwright install chromium`) ou utiliser LibreOffice headless.
- **Aucun code métier dupliqué** : les règles (date de fin du macaron, tolérance du numéro de contrat, ligne
  CONTRAT sans le mot « ORGANISME »...) viennent **directement** de `apps-script/prise-en-charge/Code.js`
  (`datesFin_`, `cleContratCpm_`, `finContrat_`, `pecRemplacementContrat_`...). Un correctif dans Code.js (comme
  ceux du 23-24/12/2026, testés ici avec succès) profite donc automatiquement à cette version locale aussi.

## Lancer le prototype

```sh
cd local/pec
npm install
node server.js
```
Puis ouvrir `http://localhost:3800` (ou `http://<ip-du-poste>:3800` depuis un autre poste du réseau local).

## Testé et confirmé (24/12/2026)

- Un contrat numéroté avec une échéance renseignée dans le Suivi CPM local → le macaron suit bien la fin de
  contrat, l'autorisation reste mensuelle (exactement le comportement demandé, vérifié dans le vrai PDF généré).
- Un « organisme » (pas de numéro de contrat) → son nom s'affiche normalement dans le PDF (« CONTRAT : SONATRACH
  DIVISION LABORATOIRES »), jamais le mot « ORGANISME » ni un tiret orphelin.

## Pas encore fait (prochaines étapes si on continue dans cette voie)

- Formulaire complet (plusieurs véhicules/personnes par demande, prise en charge hébergement/restauration,
  enquêtes administratives, sites concernés, travail de nuit...) — ce prototype ne couvre que l'essentiel
  (autorisation + macaron, un véhicule) pour valider l'architecture.
- Import du Suivi CPM depuis un fichier Excel réel (actuellement : saisie manuelle dans le formulaire).
- Authentification (comptes locaux ou annuaire de la division) — aucune pour l'instant.
- Envoi par e-mail (SMTP interne à définir) — actuellement les PDF ne sont que téléchargeables.
- Sauvegarde du dossier `data/` (pas de sauvegarde automatique façon Drive ici).
- Installation réelle sur le poste de la division (vérifier la version de Node.js disponible — ce prototype
  utilise `node:sqlite`, qui demande Node ≥ 22.5 ; à défaut, remplacer par `better-sqlite3`).
