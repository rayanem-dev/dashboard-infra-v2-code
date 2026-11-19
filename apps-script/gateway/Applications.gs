/**
 * Catalogue des applications (onglet « Applications » : module, titre, description, emoji, url, niveau_min).
 * Amorçage depuis l'accueil actuel ; les liens pointent d'abord vers les ORIGINAUX, puis
 * pointerVersCopies() les remplace par les copies de l'organisation v2 (via Registre_Migration).
 */
var SEED_APPS = [
 ["badges", "Badges prestataires", "Prépare et imprime les badges des prestataires (recto-verso, A4), numérotation automatique et historique de tout ce qui a été imprimé. Entreprises et contrats lus dans le CPM, noms et fonctions dans les Enquêtes administratives.", "🪪", "badges.html", 1, ""],
 ["rapports", "Rapports journaliers", "Saisie du rapport du jour par chantier (effectif, travaux, difficultés, commentaire) et suivi par la hiérarchie.", "📝", "rapports.html", 1],
 ["rapports", "PV de réception coffrage et ferraillage", "Procès-verbal de réception du coffrage et du ferraillage avant autorisation de bétonnage : 21 points à cocher conforme / non conforme avec observations, conclusion (bétonnage autorisé ou réserves), recommandations générales et signatures ; à imprimer ou à envoyer.", "🏗️", "pv-coffrage.html", 1],
 ["rapports", "Statistiques", "Tous les carrés du tableau de bord de l'accueil en détail : présence sur site, rapports du jour, effectif, classement, suivi de la saisie, avancement, contrats, planning de la division, inventaire, documents établis.", "📊", "statistiques.html", 1],
 ["planning", "Planning & rotations", "Votre planning et, selon vos droits, celui de la division : 1 mois, 3 mois, 6 mois, 1 an.", "🗓️", "planning.html", 1],
 ["affectation", "Affectation du personnel", "Changez le service d'une personne directement dans l'Organigramme (BDDORGA) et dans le portail, avec historique et e-mail à l'intéressé, au chef de division et au secrétariat.", "🔀", "affectation.html", 2],
 ["simulation", "Simulation de planning", "Testez une modification de rotation sans rien enregistrer, mettez deux agents en vis-à-vis, puis émettez la demande de modification à signer.", "🧪", "simulation.html", 1],
 ["admin", "Contrôle de l'annuaire", "Compare les fiches contact avec BDDORGA et liste les divergences (téléphone, e-mail, matricule, identifiant SONA, employeur) pour les corriger.", "🔎", "divergences.html", 3, "secretariat"],
 ["admin", "Paramètres", "Les petits réglages de tous les programmes au même endroit : destinataires des envois, heures par agent, taux et seuils du benchmark, adresse du portail. Réservé au secrétariat.", "⚙️", "parametres.html", 3, "secretariat"],
 ["admin", "Santé du site", "Vue globale de la santé du portail : poids du site, contrôle des scripts et des appels, taille du classeur, dossiers de documents générés (et ceux qu'on aurait oubliés), déclencheurs, quotas, avec un bouton qui optimise tout ce qui peut l'être.", "🩺", "sante.html", 3, "secretariat"],
 ["admin", "Pause du portail", "Interrupteur qui suspend tout accès au portail (sauf aux administrateurs) : à utiliser en cas d'incident ou de consigne de sécurité. Les envois automatiques sont aussi suspendus. Réversible en un clic.", "⏸️", "pause.html", 3, "secretariat"],
 ["admin", "Documents générés", "Tous les documents générés par le portail ET par les cinq applications séparées (requête de transport, dotation, bon de sortie, fiche d'évaluation, prise en charge), au même endroit : ouvrir, imprimer en un clic (sans passer par e-mail), envoyer par e-mail seulement au clic, supprimer un document ou tout supprimer.", "🗂️", "sortie.html", 3, "secretariat"],
 ["admin", "Gestion des privilèges", "Rôles, droits par module, exceptions individuelles, comptes et codes de secours.", "🛡️", "privileges.html", 3, "secretariat"],
 [
  "logistique",
  "Prises en Charge + Autorisation d'Accès",
  "Application unifiée et intelligente regroupant la création, la vérification et le suivi des prises en charge ainsi que des autorisations d'accès. Des fragments d'intelligence artificielle ont été utilisés pour automatiser la saisie et accélérer le traitement des dossiers.",
  "img/icones/pec-96.png",
  "prise-en-charge.html",
  1
 ],
 [
  "logistique",
  "Réservation Vol",
  "Réservation de places d'avion ALGER ⇄ RNS : le nombre de personnes crée les lignes, le nom se choisit dans l'organigramme (fonction et société se remplissent seules, mention « Rattaché à la division Infra » hors SONATRACH) et le bouton Envoyer adresse la demande au secrétariat.",
  "✈️",
  "reservation.html",
  1
 ],
 [
  "logistique",
  "Réservation Bus",
  "Réservation de places de bus : un seul mail peut regrouper plusieurs trajets (RNS → OUARGLA, HASSI MESSAOUD → RNS…), chacun avec sa date et ses personnes (nom choisi dans l'organigramme). La demande est adressée au prestataire de transport par défaut, le secrétariat en copie.",
  "🚌",
  "reservation-bus.html",
  1
 ],
 [
  "logistique",
  "Affectation Véhicule – Division Infra",
  "Recherche rapide des véhicules par personne, véhicule, immatriculation, entreprise, contrat ou date d'autorisation ; le tableau est mis à jour automatiquement par chaque autorisation d'accès générée.",
  "🚗",
  "vehicules.html",
  1
 ],
 [
  "logistique",
  "Table Stock Magasin RNS",
  "Inventaire détaillé des stocks du magasin RNS avec double codification pour une traçabilité complète des articles.",
  "📦",
  "https://docs.google.com/spreadsheets/d/1OnDa-w4dyb2t1QyRk0DpoSJR5cmjJ9R1/edit?usp=sharing&ouid=114100570299093678332&rtpof=true&sd=true",
  1
 ],
 [
  "logistique",
  "Suivi des Écarts Inventaire",
  "Contrôle et analyse des écarts matériels entre inventaire théorique et réel pour correction et régularisation.",
  "⚖️",
  "https://docs.google.com/spreadsheets/d/1VOKT3OrWK3MVA9duOQxI2y--SDWuBB2O/edit?gid=1567107022#gid=1567107022",
  1
 ],
 [
  "logistique",
  "Liste Radio INFRA RNS",
  "Répertoire complet des équipements radio, fréquences et affectations au sein de la division Infrastructure RNS.",
  "📡",
  "https://docs.google.com/spreadsheets/d/1REasn3g8Tg77GldihvZFeDu6vtAIkm2clJNnjYeVajk/edit",
  1
 ],
 [
  "logistique",
  "Statistiques Sous-traitants – Avril 2026",
  "Compilation des données statistiques sur les sous-traitants : effectifs déployés, missions réalisées et indicateurs de performance.",
  "📊",
  "https://docs.google.com/spreadsheets/d/1_qZp9x1cgeq9dzZpJU4Bdpz1BGnuav02/edit?usp=sharing&ouid=114100570299093678332&rtpof=true&sd=true",
  1
 ],
 [
  "logistique",
  "Commande de Pièces – Service Électromécanique",
  "Application de commande de pièces détachées pour le service Électromécanique, avec suivi des demandes et de leur traitement.",
  "🔩",
  "commande-pieces.html",
  1
 ],
 [
  "logistique",
  "Générateur Requête Transport",
  "Application de génération des requêtes de transport (véhicules, engins) pour la division Infrastructure.",
  "🚚",
  "requete-vehicules.html",
  1
 ],
 [
  "logistique",
  "Requête de transport de personnel",
  "Requête de transport de personnel de la division Infrastructure : les personnes se choisissent dans BDDORGA (nom et téléphone repris), le nombre se calcule seul ; document prêt à imprimer en un clic.",
  "🚌",
  "requete-transport.html",
  1
 ],
 [
  "logistique",
  "Bon de sortie matériel",
  "Établit le bon de sortie de matériel (personnes choisies dans BDDORGA, matériel en chiffre et en lettre, lieux, visas), génère le PDF et l'envoie par e-mail ou à l'imprimante.",
  "📦",
  "bon-sortie.html",
  1
 ],
 [
  "rh",
  "Feuille de pointage",
  "Feuille de pointage hebdomadaire de la division (semaine du … au …, matin et soir) : noms et fonctions de BDDORGA pour l'effectif de la division uniquement (les autres sont à l'atelier), imprimable en un clic.",
  "🗓️",
  "pointage.html",
  1
 ],
 [
  "rh",
  "Documents administratifs",
  "Ordres de mission, demandes de prêt, de mutation, de primes, attestations… : 25 formulaires de la Direction Régionale préremplis avec vos informations, prêts à imprimer ou à enregistrer en PDF.",
  "📄",
  "documents.html",
  1
 ],
 [
  "rh",
  "Renommage de documents",
  "Renomme les PDF, JPG et scans (type de document, agent, dates) selon les règles de la division, et apprend de vos corrections au fil de l'eau. Les fichiers restent sur votre ordinateur.",
  "🏷️",
  "renommage.html",
  1
 ],
 [
  "logistique",
  "Fiche d'évaluation",
  "Fiche d'évaluation mensuelle des travaux et prestations : cartouche remplie depuis le Suivi CPM, cases à cliquer, taux de satisfaction calculé automatiquement, PDF et archive des fiches éditées.",
  "📝",
  "fiche-evaluation.html",
  2
 ],
 [
  "logistique",
  "Autorisation GAZ-OIL",
  "Autorisation d'approvisionnement en GAZ-OIL (fûts) pour une entreprise : la quantité en litres est divisée en fûts de 200 L automatiquement ; impression en un clic et historique.",
  "⛽",
  "autorisation-gazoil.html",
  1
 ],
 [
  "logistique",
  "Ordre de travail",
  "Ordre de travail de la division (Division, Lieu et Imputation de l'Infrastructure par défaut, modifiables) : équipement, description, pièces de rechange, agents intervenants, approbations ; impression en un clic et historique.",
  "🛠",
  "ordre-travail.html",
  1
 ],
 [
  "rapports",
  "Affectation chantier",
  "Indiquez le service de chaque chantier (les conducteurs ne voient que ceux de leur service), activez ou désactivez un chantier et synchronisez la liste avec les contrats en exécution du Suivi CPM.",
  "🔀",
  "affectation-chantier.html",
  3
 ],
 [
  "badges",
  "Fichier des habilitations",
  "Extraction en vrac du fichier des Enquêtes administratives : choisissez les entreprises, la période de prise en charge et les colonnes à afficher, puis imprimez ou exportez en Excel.",
  "🗃️",
  "habilitations.html",
  1
 ],
 [
  "badges",
  "Statistique sous-traitants",
  "Pour chaque mois, le nombre d'agents pris en charge et les heures travaillées par sous-traitant (calculés depuis les prises en charge, lignes modifiables et supprimables), avec un rendu PDF prêt à imprimer.",
  "📊",
  "stats-soustraitants.html",
  2
 ],
 [
  "logistique",
  "Prise en charge hôtel",
  "Demande de prise en charge à l'hôtel (ex. Hôtel PLAZA à Boumerdes) pour un agent en mission : identité, ordre de mission, dates, nuitées calculées automatiquement, objet et imputation ; impression en un clic et historique.",
  "🏨",
  "hotel-prise-en-charge.html",
  1
 ],
 [
  "epi",
  "Dotation EPI et vestes en cuir : mes tailles",
  "Renseignez vos tailles (haut, pantalon, chaussures, gants, veste en cuir) pour la dotation en équipements de protection individuelle. Les responsables suivent les tailles manquantes et le récapitulatif à commander.",
  "🦺",
  "epi.html",
  1
 ],
 [
  "logistique",
  "Fiche de dépôt des déchets industriels",
  "Fiche de la cellule Environnement (HSE) à remplir avant tout dépôt au parc de stockage des déchets : types de déchets, désignation, origine, quantité, poids. À remplir en ligne, imprimer ou envoyer au secrétariat.",
  "♻️",
  "fiche-dechets.html",
  1
 ],
 [
  "interim",
  "Note d'intérim",
  "Établissez votre note d'intérim avant un congé : choisissez le poste, la personne qui assure l'intérim et les dates ; le code fonction et le format sont ceux des modèles de la division. Ensuite : modifier, imprimer, envoyer au secrétariat.",
  "📝",
  "note-interim.html",
  1
 ],
 [
  "logistique",
  "Inventaire",
  "Position des articles de l'inventaire : importez le fichier global et la liste des écarts, corrigez les positions sans perdre l'ancienne (historique et annulation), fusionnez les positions écrites de deux façons, statistiques par position et export Excel.",
  "📦",
  "inventaire.html",
  2
 ],
 [
  "logistique",
  "Repas à emporter",
  "Prise en charge « repas à emporter » prête à imprimer : désignations, date, nombre de personnes, imputation analytique et observations, avec historique des prises en charge établies.",
  "🥡",
  "repas-emporter.html",
  1
 ],
 [
  "logistique",
  "Dotation Vivres & Eau Minérale",
  "Génération des fiches de dotation (vivres, eau minérale, entretien, division, repas) pour le personnel présent, avec durées et quantités calculées automatiquement selon le service.",
  "🍞💧",
  "dotation.html",
  1
 ],
 [
  "signalement",
  "Signaler route barrée",
  "Signalez une route barrée ou ensablée, un dessablage à faire (mécanique ou manuel) ou un autre travail : les responsables sont alertés par e-mail, suivent le traitement et vous répondent. Fonctionne depuis le terrain avec votre position GPS.",
  "⚠️",
  "signalements.html",
  1
 ],
 [
  "puits",
  "Carte des puits",
  "Où sont les puits : recherche par nom, position sur la carte, votre position GPS, distance et direction, itinéraire. Fond de carte en relief, téléchargé une seule fois pour tous (cache commun dans le Drive du portail). Fonctionne sans réseau une fois ouverte avec connexion (positions et relief gardés sur l'appareil).",
  "🛢️",
  "puits.html",
  1
 ],
 [
  "pilotage",
  "Rapport Hebdomadaire Infra",
  "Suivi régulier des activités et avancement des projets. Synthèse hebdomadaire destinée à la direction.",
  "📈",
  "https://docs.google.com/presentation/d/1SyC226_iZHhAs01-NHtR-wyEtFOTAmOkzpSjPo1jm20/edit?slide=id.p1#slide=id.p1",
  1
 ],
 [
  "pilotage",
  "Avancement Chantiers",
  "Tableau de bord global des chantiers d'infrastructure en cours, suivi de l'avancement physique et financier en temps réel.",
  "📊",
  "Avancement_des_Chantiers.html",
  1
 ],
 [
  "pilotage",
  "Suivi Chantier",
  "Suivi détaillé chantier par chantier : jalons, documents et état d'avancement consolidé.",
  "🗂️",
  "Suivi_Chantier.html",
  1
 ],
 [
  "pilotage",
  "Suivi des Tâches Journalières",
  "Planification et contrôle quotidien des activités opérationnelles. Tableau de suivi individuel et collectif.",
  "✅",
  "https://docs.google.com/spreadsheets/d/1Jlz8LmaawE4Fz7Dj1opxkg9kuk4G5fsO0UP4FOiRRWc/edit?usp=sharing",
  1
 ],
 [
  "pilotage",
  "Imputation SH RNS",
  "Répartition analytique des charges et imputations financières liées aux projets Sonatrach RNS.",
  "💰",
  "https://docs.google.com/spreadsheets/d/1LibEVNdujTDHAaGXz-EUh4oJr2SqXR2X0Q0wO2KDeoQ/edit?usp=sharing",
  1
 ],
 [
  "cpm",
  "Suivi CPM V5",
  "Préparation et suivi des projets via l'outil CPM. Gestion des délais, jalons et livrables des projets d'infrastructure.",
  "📋",
  "https://docs.google.com/spreadsheets/d/1gCOLKACGOTgzSs7pY_qYESD27du0O3Q6OmrHiqjrJ2I/edit?usp=sharing",
  1
 ],
 [
  "cpm",
  "Suivi CPM V6",
  "Le fichier Suivi CPM dans le portail : tous les dossiers par statut, saisie et correction directes (type, étape, dates, ODS, durée, arrêts, prolongations…). Le fichier est mis à jour tout de suite et les calculs (statut, échéance, commentaire) suivent les mêmes règles que le script du fichier.",
  "🧾",
  "suivi-cpm-v6.html",
  1
 ],
 [
  "cpm",
  "Dossiers CPM — Détail",
  "Fiche détaillée de chaque cahier des charges, regroupée par statut : attribution, contrat, coordonnées fournisseur et échéances.",
  "🗂️",
  "Dossiers_CPM.html",
  1
 ],
 [
  "cpm",
  "Vivier des Entreprises",
  "Vivier des prestataires, sous-traitants et partenaires : recherche par activité, ajout, correction et suppression d'une entreprise directement dans le portail.",
  "🏢",
  "vivier.html",
  1
 ],
 [
  "benchmark",
  "Benchmark des prix",
  "Banchy : normativité des prix. Saisissez ou faites lire (PDF, scan, Excel) l'offre reçue et les prix des autres régions sur des contrats comparables ; l'outil actualise les prix, calcule la référence, l'écart par article et l'écart global pondéré, puis imprime ou exporte vers Excel.",
  "img/icones/banchy-96.png",
  "benchmark.html",
  1
 ],
 [
  "cpm",
  "Passation des Contrats — Outils CPM",
  "Portail Sonatrach Activité EP dédié à la passation des marchés : suivi et gestion des dossiers de contrats au niveau national.",
  "📑",
  "http://10.180.4.195/",
  1
 ],
 [
  "simulation",
  "Organigramme — Division Infrastructure",
  "Structure de la division, à jour avec BDDORGA : services, responsables, employeurs et téléphones (se met à jour à chaque affectation).",
  "🏢",
  "Organigramme.html",
  1
 ],
 [
  "rh",
  "Personnel de Permanence",
  "Gestion et planification des équipes de permanence, rotation des gardes et astreintes de la division.",
  "🌙",
  "https://docs.google.com/document/d/1_WTKk5_-nbKyR0yk7fE6bKiCku2ZtCez/edit?usp=sharing&ouid=114100570299093678332&rtpof=true&sd=true",
  1
 ],
 [
  "rh",
  "Planning de Formation",
  "Suivi des sessions de formation, planification des participants et évaluation des compétences acquises.",
  "🎓",
  "https://docs.google.com/spreadsheets/d/1KOoUvkV6DOXID9gRKohh7FJ0lA3p9PNOyFnjSNben0g/edit?usp=sharing",
  1
 ],
 [
  "rh",
  "Catalogue Formation",
  "Répertoire complet des formations disponibles, programmes, durées et organismes prestataires agréés.",
  "📚",
  "https://docs.google.com/spreadsheets/d/1v3SVsW36asErrhxIkHUuSFZCN0XA6RsjFcoOJO1Z0OA/edit?usp=sharing",
  1
 ],
 [
  "rh",
  "Planning de Visite Médicale",
  "Organisation et suivi des visites médicales obligatoires et périodiques pour le personnel de la division.",
  "🩺",
  "https://docs.google.com/spreadsheets/d/1Uq_WkNxu5fdaN9p_JEo4BPKpXEHKUMHC/edit?usp=sharing&ouid=100581094853869883670&rtpof=true&sd=true",
  1
 ],
 [
  "rh",
  "Veste en Cuir – Personnel Actif RNS",
  "Suivi de la distribution des équipements vestimentaires (vestes en cuir) au personnel actif de la région RNS.",
  "🧥",
  "https://docs.google.com/spreadsheets/d/10NA8xSQbbLpAK10dao1fLRNVVjUQGYsc/edit?usp=sharing&ouid=114100570299093678332&rtpof=true&sd=true",
  1
 ],
 [
  "rh",
  "Vidéos Formation SAP",
  "Ensemble des vidéos de formation SAP enregistrées, accessibles pour consultation et auto-formation du personnel.",
  "🎥",
  "https://drive.google.com/drive/folders/1b8JgLaV1lxF1wdgHTHSkA9XBTp7m46y6",
  1
 ],
 [
  "admin",
  "Suivi des Instances Courriers",
  "Gestion et traçabilité des courriers en attente de traitement, suivi des réponses et archivage des échanges officiels.",
  "📬",
  "https://docs.google.com/spreadsheets/d/1t9-Rks2tOPYAvwKBKM65mAOsSo5lzsSVyp4HrFayPc8/edit?usp=sharing",
  1
 ],
 [
  "admin",
  "Passation des Consignes",
  "Outil dédié au secrétariat pour la formalisation et transmission des consignes entre équipes lors des changements de poste.",
  "📝",
  "https://docs.google.com/spreadsheets/d/1yREJ3dZWTBv7g4UPiDUEB9Rd5WWxAMKcOb6mfvzbrNE/edit?hl=fr&gid=0#gid=0",
  1
 ],
 [
  "admin",
  "Ordres de Mission",
  "Plateforme dédiée à la création et à la gestion des ordres de mission du personnel de la division Infrastructure.",
  "🧳",
  "http://10.2.0.7:8070/login/",
  1
 ],
 [
  "admin",
  "HELPDESK Ticket support IT",
  "Support informatique & cybersécurité — création et suivi des tickets d'incidents et de demandes auprès de l'équipe IT (ManageEngine ServiceDesk Plus).",
  "🎧",
  "http://10.2.0.23/HomePage.do?view_type=my_view",
  1
 ],
 [
  "securite",
  "Accès, Partage & Privilèges",
  "Gestion centralisée des droits d'accès aux dossiers et fichiers, contrôle des niveaux de partage et des autorisations par profil.",
  "🗂️",
  "https://docs.google.com/spreadsheets/d/1QmrWV8Qg174ZEq5m8DaECI_h2Pjg74kiFJH7V-yf87c/edit?usp=sharing",
  1
 ],
 [
  "securite",
  "Email en Quarantaine (anti-spam)",
  "Quarantaine anti-spam / anti-virus des e-mails — à consulter pour retrouver un message reçu de l'extérieur de Sonatrach (expéditeur externe) bloqué par le filtre.",
  "📧",
  "https://quarantaine.sonatrach.dz/brightmail/",
  1
 ]
];

function amorcerApplications() {
  var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications');
  if (sh.getLastRow() > 1) throw new Error('Onglet Applications déjà rempli.');
  sh.getRange(2, 1, SEED_APPS.length, 7).setValues(SEED_APPS.map(function (r) { return r.length >= 7 ? r : r.concat(['']); }));
}

/** Remplace, dans les URL du catalogue, l'identifiant de chaque fichier original par celui de sa copie. */
function pointerVersCopies() {
  var it = DriveApp.getFilesByName('Registre_Migration');
  if (!it.hasNext()) throw new Error('Registre_Migration introuvable (lancer migrer() d\'abord).');
  var reg = SpreadsheetApp.open(it.next()).getSheets()[0].getDataRange().getValues().slice(1)
    .filter(function (l) { return l[4] === 'OK' && l[0] && l[1]; });
  var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications');
  var v = sh.getDataRange().getValues(); var iU = v[0].indexOf('url'); var n = 0;
  for (var i = 1; i < v.length; i += 1) {
    var u = String(v[i][iU]);
    reg.forEach(function (l) { if (u.indexOf(l[0]) !== -1) { u = u.split(l[0]).join(l[1]); n += 1; } });
    v[i][iU] = u;
  }
  sh.getRange(1, 1, v.length, v[0].length).setValues(v);
  Logger.log(n + ' lien(s) redirigé(s) vers les copies.');
}

/** Ajoute au catalogue les applications de SEED_APPS qui n'y figurent pas encore (par titre) : utile après une mise à jour. */
function ajouterApplicationsManquantes() {
  var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications');
  var lignes = sh.getDataRange().getValues().slice(1);
  var existants = lignes.map(function (l) { return String(l[1]); });
  var pages = lignes.map(function (l) { return String(l[4]); }); // une page du site (ex. planning.html) ne doit figurer qu'une fois, même renommée
  var nouveaux = SEED_APPS.filter(function (r) { return existants.indexOf(String(r[1])) === -1 && !(/^[\w\-]+\.html$/.test(String(r[4])) && pages.indexOf(String(r[4])) !== -1); });
  if (nouveaux.length) sh.getRange(sh.getLastRow() + 1, 1, nouveaux.length, 7).setValues(nouveaux.map(function (r) { return r.length >= 7 ? r : r.concat(['']); }));
  Logger.log(nouveaux.length + ' application(s) ajoutée(s).');
}

/**
 * Range la carte « Gestion des privilèges » dans le module Administration, visible du seul rôle « secrétariat »
 * (la page elle-même exige le niveau 3 sur « Sécurité & Accès », que seul le secrétariat a par défaut).
 */
function rangerCartes() {
  var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications');
  var v = sh.getDataRange().getValues(); var h = v[0].map(String);
  var iM = h.indexOf('module'), iU = h.indexOf('url'), iN = h.indexOf('niveau_min'), iR = h.indexOf('roles');
  var n = 0;
  // Doublons : une même page du site (ex. planning.html) ne garde qu'une carte (la première) ; les autres lignes sont supprimées.
  var vues = {}, doublons = [];
  for (var d = 1; d < v.length; d += 1) {
    var page = String(v[d][iU]);
    if (!/^[\w\-]+\.html$/.test(page)) continue;
    if (vues[page]) doublons.push(d + 1); else vues[page] = true;
  }
  doublons.reverse().forEach(function (ligne) { sh.deleteRow(ligne); });
  if (doublons.length) { Logger.log(doublons.length + ' carte(s) en double supprimée(s).'); v = sh.getDataRange().getValues(); }
  for (var i = 1; i < v.length; i += 1) {
    if (String(v[i][iU]) === 'privileges.html') {
      sh.getRange(i + 1, iM + 1).setValue('admin'); sh.getRange(i + 1, iN + 1).setValue(3); if (iR >= 0) sh.getRange(i + 1, iR + 1).setValue('secretariat'); n += 1;
    }
  }
  CacheService.getScriptCache().remove('TBL_Applications');
  Logger.log(n + ' carte(s) rangée(s) dans Administration.');
}


/**
 * Fusionne, une seule fois, les deux anciennes cartes « Vivier des Entreprises » (Google Sheet) et « Inscription au Vivier des Entreprises » (Google Form)
 * en une seule carte vers vivier.html. Ne touche à aucune autre ligne ni au contenu de la feuille ou du formulaire.
 */
function fusionnerVivier_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('VIVIER_V1') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues();
    var garde = 0, suppr = [];
    for (var i = 1; i < v.length; i += 1) {
      var url = String(v[i][4]), titre = String(v[i][1]);
      if (url === 'vivier.html') { garde = garde || i + 1; continue; }
      if (/1olPzVux6UclQVytVphOIFFvIxCEbhfgUJieqwipls7g/.test(url) || /1l-6f3oqFmToPe7MFd78wq6gxfcrw2rZNrNntVR1k2FY/.test(url) || /^(Inscription au )?Vivier des Entreprises$/.test(titre)) {
        if (!garde && /^Vivier des Entreprises$/.test(titre)) { garde = i + 1; sh.getRange(i + 1, 3).setValue("Vivier des prestataires, sous-traitants et partenaires : recherche par activité, ajout, correction et suppression d'une entreprise directement dans le portail."); sh.getRange(i + 1, 5).setValue('vivier.html'); }
        else suppr.push(i + 1);
      }
    }
    suppr.reverse().forEach(function (l) { sh.deleteRow(l); });
    props.setProperty('VIVIER_V1', '1');
    ['TBL_Applications'].forEach(function (k) { try { CacheService.getScriptCache().remove(k); } catch (e) {} });
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/**
 * Retire, une seule fois, les cartes « Prestataires présents sur site » (page supprimée, remplacée par le Fichier des habilitations)
 * et « Enquêtes Administratives » (lien direct vers la feuille Google : le fichier s'ouvre désormais depuis le Fichier des habilitations, réservé aux chefs et au secrétariat).
 */
function retirerCartesEnquetes_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('ENQ_CARTES_V1') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), suppr = [];
    for (var i = 1; i < v.length; i += 1) {
      var url = String(v[i][4]), titre = String(v[i][1]);
      if (url === 'presents.html' || /^Enquêtes Administratives/.test(titre)) suppr.push(i + 1);
    }
    suppr.reverse().forEach(function (l) { sh.deleteRow(l); });
    props.setProperty('ENQ_CARTES_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/**
 * Une seule fois : la carte « Prises en Charge + Autorisation d'Accès » ouvre désormais la page du portail (prise-en-charge.html, derrière la connexion)
 * au lieu de l'ancienne application ouverte à toute personne ayant le lien ; l'ancienne reste en carte « ancienne version », réservée au secrétariat.
 */
function migrerPriseEnCharge_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('PEC_PORTAIL_V1') === '1' || props.getProperty('PEC_PORTAIL_PRET') !== '1') return;   // tant que les autorisations Docs / Drive ne sont pas accordées (autoriserPriseEnCharge), la carte garde l'ancienne application
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iU = h.indexOf('url'), iT = h.indexOf('titre');
    var ancien = '';
    for (var i = 1; i < v.length; i += 1) {
      if (/^Prises en Charge \+ Autorisation/.test(String(v[i][iT])) && /script\.google\.com\/macros/.test(String(v[i][iU]))) { ancien = String(v[i][iU]); sh.getRange(i + 1, iU + 1).setValue('prise-en-charge.html'); break; }
    }
    props.setProperty('PEC_PORTAIL_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : retire du catalogue la carte « Prises en Charge (ancienne version) » (l'ancienne application web n'existe plus). */
function retirerAnciennePec_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('PEC_ANCIENNE_RETIREE') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iU = h.indexOf('url'), iT = h.indexOf('titre'), suppr = [];
    for (var i = 1; i < v.length; i += 1) if (/^Prises en Charge \(ancienne version\)/.test(String(v[i][iT])) || (/script\.google\.com\/macros/.test(String(v[i][iU])) && /^Prises en Charge/.test(String(v[i][iT])))) suppr.push(i + 1);
    suppr.reverse().forEach(function (l) { sh.deleteRow(l); });
    props.setProperty('PEC_ANCIENNE_RETIREE', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/**
 * Une seule fois : « Générateur Requête Transport » (application externe : personnel, engins, etc.) reste une carte à part entière ; « Requête de transport de personnel »
 * (page du portail requete-transport.html) en est une autre. Rétablit l'ancienne carte si une version précédente l'avait remplacée.
 */
function retablirGenerateurTransport_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('TRANSPORT_PORTAIL_V3') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iU = h.indexOf('url');
    for (var i = 1; i < v.length; i += 1) {   // la carte transformée par les versions 5.95 / 5.96 devient la carte de la page du portail
      if (/^Requête de transport de personnel/.test(String(v[i][iT])) && String(v[i][iU]) !== 'requete-transport.html') sh.getRange(i + 1, iU + 1).setValue('requete-transport.html');
    }
    ajouterApplicationsManquantes();   // remet « Générateur Requête Transport » (absente) et ajoute la carte de la page si besoin
    props.setProperty('TRANSPORT_PORTAIL_V3', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : ajoute au catalogue la carte « Statistique sous-traitants » (SEED_APPS) sur une installation existante. */
function ajouterCarteStatsSt_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_STATS_ST_V1') === '1') return;
  try { ajouterApplicationsManquantes(); props.setProperty('CARTE_STATS_ST_V1', '1'); try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : ajoute la carte « Statistiques » (page statistiques.html) et la range dans la même rubrique que « Rapports journaliers » (ex. « Rapport » dans le menu), juste après elle. */
function ajouterCarteStatistiques_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_STATISTIQUES_V1') === '1') return;
  try {
    ajouterApplicationsManquantes();
    assurerColonnes_('Applications', ['rubrique', 'ordre', 'actif', 'vision', 'nom']);
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iU = h.indexOf('url'), iR = h.indexOf('rubrique'), iO = h.indexOf('ordre'), src = -1, dst = -1;
    for (var i = 1; i < v.length; i += 1) { if (String(v[i][iU]) === 'rapports.html' && src < 0) src = i; if (String(v[i][iU]) === 'statistiques.html') dst = i; }
    if (src >= 0 && dst >= 0 && iR >= 0 && !String(v[dst][iR] || '')) {
      if (String(v[src][iR] || '')) sh.getRange(dst + 1, iR + 1).setValue(String(v[src][iR]));
      if (iO >= 0 && v[src][iO] !== '' && v[src][iO] != null && !isNaN(Number(v[src][iO]))) sh.getRange(dst + 1, iO + 1).setValue(Number(v[src][iO]) + 0.5);
    }
    props.setProperty('CARTE_STATISTIQUES_V1', '1'); try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : ajoute au catalogue la carte « Paramètres » (SEED_APPS), visible du seul rôle « secrétariat ». */
function ajouterCarteParametres_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_PARAMETRES_V1') === '1') return;
  try { ajouterApplicationsManquantes(); props.setProperty('CARTE_PARAMETRES_V1', '1'); try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}

/** Une seule fois : crée le module « benchmark » (droits par défaut des rangs 0 à 8), ajoute la carte « Benchmark des prix » et la range dans Marchés, visible du rang Ingénieur au Secrétariat. */
function ajouterCarteBenchmark_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_BENCHMARK_V1') === '1') return;
  try {
    ajouterModuleBenchmark();
    ajouterApplicationsManquantes();
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String);
    var iT = h.indexOf('titre'), iR = h.indexOf('rubrique'), iV = h.indexOf('vision');
    for (var i = 1; i < v.length; i += 1) {
      if (String(v[i][iT]) !== 'Benchmark des prix') continue;
      if (iR >= 0 && !v[i][iR]) sh.getRange(i + 1, iR + 1).setValue('marches');
      if (iV >= 0 && !v[i][iV]) sh.getRange(i + 1, iV + 1).setValue('ingenieur');
      break;
    }
    props.setProperty('CARTE_BENCHMARK_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}

/** Une seule fois : la carte « Benchmark des prix » prend le logo Banchy (image du site) à la place de l'emoji ⚖️. */
function migrerIconeBanchy_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('BANCHY_ICONE_V1') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iE = h.indexOf('emoji');
    for (var i = 1; i < v.length; i += 1) if (String(v[i][iT]) === 'Benchmark des prix') sh.getRange(i + 1, iE + 1).setValue('img/icones/banchy-96.png');
    props.setProperty('BANCHY_ICONE_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}

/** Une seule fois : la carte « Affectation Véhicule – Division Infra » (lien vers une feuille Google) ouvre désormais la page du portail vehicules.html. */
function migrerAffectationVehicule_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('VEHICULES_PORTAIL_V1') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iD = h.indexOf('description'), iU = h.indexOf('url'), iE = h.indexOf('emoji');
    var seed = SEED_APPS.filter(function (r) { return r[1] === 'Affectation Véhicule – Division Infra'; })[0];
    for (var i = 1; i < v.length; i += 1) {
      if (/^Affectation V[ée]hicule/.test(String(v[i][iT]))) { sh.getRange(i + 1, iU + 1).setValue('vehicules.html'); sh.getRange(i + 1, iD + 1).setValue(seed[2]); if (iE >= 0) sh.getRange(i + 1, iE + 1).setValue(seed[3]); break; }
    }
    props.setProperty('VEHICULES_PORTAIL_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}

/** Une seule fois : la carte « Demande de réservation » devient « Réservation Vol » (demande du secrétariat) ; ses droits et son rangement sont conservés. */
function renommerReservationVol_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('RESERVATION_VOL_V1') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre');
    for (var i = 1; i < v.length; i += 1) if (String(v[i][iT]) === 'Demande de réservation') { sh.getRange(i + 1, iT + 1).setValue('Réservation Vol'); break; }
    props.setProperty('RESERVATION_VOL_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}

/** Une seule fois : l'icône de la carte « Prises en Charge + Autorisation d'Accès » devient l'image du site (hexagone hébergement · restauration · accès). */
function migrerIconePriseEnCharge_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('PEC_ICONE_V1') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iE = h.indexOf('emoji');
    for (var i = 1; i < v.length; i += 1) if (/^Prises? en Charge/i.test(String(v[i][iT]))) sh.getRange(i + 1, iE + 1).setValue('img/icones/pec-96.png');
    props.setProperty('PEC_ICONE_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : « Générateur Requête Transport » pointe maintenant vers la page fusionnée du portail (requete-vehicules.html),
 *  plus vers l'ancien déploiement séparé — comme Prise en charge l'a été avant elle. */
function migrerRequeteVehicules_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('RT_FUSION_V1') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iU = h.indexOf('url');
    for (var i = 1; i < v.length; i += 1) if (/^Générateur Requête Transport$/.test(String(v[i][iT])) && String(v[i][iU]) !== 'requete-vehicules.html') sh.getRange(i + 1, iU + 1).setValue('requete-vehicules.html');
    props.setProperty('RT_FUSION_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : « Bon de sortie matériel » pointe vers la page fusionnée du portail (bon-sortie.html), plus vers
 *  l'ancien déploiement séparé — comme Prise en charge et Requête de transport l'ont été avant lui. */
function migrerBonSortie_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('BS_FUSION_V1') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iU = h.indexOf('url');
    for (var i = 1; i < v.length; i += 1) if (/^Bon de sortie matériel$/.test(String(v[i][iT])) && String(v[i][iU]) !== 'bon-sortie.html') sh.getRange(i + 1, iU + 1).setValue('bon-sortie.html');
    props.setProperty('BS_FUSION_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : « Fiche d'évaluation » pointe vers la page fusionnée du portail (fiche-evaluation.html), plus
 *  vers l'ancien déploiement séparé — comme les trois applications fusionnées avant elle. */
function migrerFicheEvaluation_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('FE_FUSION_V1') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iU = h.indexOf('url');
    for (var i = 1; i < v.length; i += 1) if (/^Fiche d.évaluation$/.test(String(v[i][iT])) && String(v[i][iU]) !== 'fiche-evaluation.html') sh.getRange(i + 1, iU + 1).setValue('fiche-evaluation.html');
    props.setProperty('FE_FUSION_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : « Dotation Vivres & Eau Minérale » pointe vers la page fusionnée du portail (dotation.html),
 *  plus vers l'ancien déploiement séparé — comme les applications fusionnées avant elle. */
function migrerDotation_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('DT_FUSION_V1') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iU = h.indexOf('url');
    for (var i = 1; i < v.length; i += 1) if (/^Dotation Vivres/.test(String(v[i][iT])) && String(v[i][iU]) !== 'dotation.html') sh.getRange(i + 1, iU + 1).setValue('dotation.html');
    props.setProperty('DT_FUSION_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : « Commande de Pièces » pointe vers la page fusionnée du portail (commande-pieces.html), plus
 *  vers l'ancien déploiement séparé — comme les 4 applications fusionnées avant elle. */
function migrerCommandePieces_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CP_FUSION_V1') === '1') return;
  try {
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iU = h.indexOf('url');
    for (var i = 1; i < v.length; i += 1) if (/^Commande de Pièces/.test(String(v[i][iT])) && String(v[i][iU]) !== 'commande-pieces.html') sh.getRange(i + 1, iU + 1).setValue('commande-pieces.html');
    props.setProperty('CP_FUSION_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : ajoute au catalogue la carte « Inventaire » (module logistique, niveau 2 : chefs de service et au-dessus). */
function ajouterCarteInventaire_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_INVENTAIRE_V1') === '1') return;
  try { ajouterApplicationsManquantes(); props.setProperty('CARTE_INVENTAIRE_V1', '1'); try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}


/**
 * Une seule fois : crée le module « epi » (droits par défaut), ajoute la carte « Dotation EPI et vestes en cuir » et MASQUE l'ancienne carte « Veste en Cuir – Personnel Actif RNS »
 * (le fichier n'est pas touché ; la carte se remet depuis « Organiser le menu »). La liste des tailles de vestes s'importe dans la nouvelle application.
 */
function ajouterCarteEpi_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_EPI_V1') === '1') return;
  try {
    ajouterModuleEpi(); ajouterApplicationsManquantes(); epiPrets_();
    assurerColonnes_('Applications', ['rubrique', 'ordre', 'actif', 'vision']);
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String);
    var iT = h.indexOf('titre'), iA = h.indexOf('actif');
    for (var i = 1; i < v.length; i += 1) if (iA >= 0 && /^veste en cuir/i.test(String(v[i][iT]))) sh.getRange(i + 1, iA + 1).setValue('0');
    props.setProperty('CARTE_EPI_V1', '1');
    try { CacheService.getScriptCache().removeAll(['TBL_Applications', 'TBL_Modules', 'TBL_DroitsRole']); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : ajoute au catalogue la carte « Fiche de dépôt des déchets industriels » (module logistique, niveau 1). */
function ajouterCarteDechets_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_DECHETS_V1') === '1') return;
  try { ajouterApplicationsManquantes(); props.setProperty('CARTE_DECHETS_V1', '1'); try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : crée le module « interim » (droits par défaut) et ajoute la carte « Note d'intérim ». */
function ajouterCarteInterim_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_INTERIM_V1') === '1') return;
  try { ajouterModuleInterim(); ajouterApplicationsManquantes(); props.setProperty('CARTE_INTERIM_V1', '1'); try { CacheService.getScriptCache().removeAll(['TBL_Applications', 'TBL_Modules', 'TBL_DroitsRole']); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : MASQUE l'ancienne carte « Statistiques Sous-traitants – Avril 2026 » (fichier Google Sheets), remplacée par la page « Statistique sous-traitants » (export Excel compris). Réversible depuis « Organiser le menu ». */
function masquerCarteStatsAvril_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_STATS_AVRIL_MASQUEE_V1') === '1') return;
  try {
    assurerColonnes_('Applications', ['rubrique', 'ordre', 'actif', 'vision']);
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iA = h.indexOf('actif');
    for (var i = 1; i < v.length; i += 1) if (iA >= 0 && /^statistiques sous-traitants\s*[–-]\s*avril/i.test(String(v[i][iT]))) sh.getRange(i + 1, iA + 1).setValue('0');
    props.setProperty('CARTE_STATS_AVRIL_MASQUEE_V1', '1');
    try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : ajoute au catalogue la carte « Réservation Bus » (module logistique, niveau 1). */
function ajouterCarteReservationBus_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_RESA_BUS_V1') === '1') return;
  try { ajouterApplicationsManquantes(); props.setProperty('CARTE_RESA_BUS_V1', '1'); try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : ajoute au catalogue la carte « PV de réception coffrage et ferraillage » (module rapports, niveau 1). */
function ajouterCartePvCoffrage_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_PV_COFFRAGE_V1') === '1') return;
  try { ajouterApplicationsManquantes(); props.setProperty('CARTE_PV_COFFRAGE_V1', '1'); try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : ajoute au catalogue la carte « Suivi CPM V6 » (module cpm, niveau 1 ; la modification exige le niveau 2). */
function ajouterCarteSuiviCpmV6_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_SUIVI_CPM_V6') === '1') return;
  try { ajouterApplicationsManquantes(); props.setProperty('CARTE_SUIVI_CPM_V6', '1'); try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : ajoute au catalogue la carte « Santé du site » (module administration, secrétariat). */
function ajouterCarteSante_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_SANTE_V1') === '1') return;
  try { ajouterApplicationsManquantes(); props.setProperty('CARTE_SANTE_V1', '1'); try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : ajoute au catalogue la carte « Documents générés » (module administration, secrétariat). */
function ajouterCarteSortie_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_SORTIE_V1') === '1') return;
  try { ajouterApplicationsManquantes(); props.setProperty('CARTE_SORTIE_V1', '1'); try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : ajoute au catalogue la carte « Carte des puits » (module pilotage, niveau 1). */
function ajouterCartePuits_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_PUITS_V1') === '1') return;
  try { ajouterApplicationsManquantes(); props.setProperty('CARTE_PUITS_V1', '1'); try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : crée le module « puits » (droits par défaut) et y range la carte « Carte des puits » (qui était dans « pilotage », où le secrétariat n'a pas de droit). */
function migrerModulePuits_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('MODULE_PUITS_V1') === '1') return;
  try {
    ajouterModulePuits(); ajouterApplicationsManquantes();
    var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = sh.getDataRange().getValues(), h = v[0].map(String), iM = h.indexOf('module'), iT = h.indexOf('titre');
    for (var i = 1; i < v.length; i += 1) if (/^carte des puits$/i.test(String(v[i][iT])) && String(v[i][iM]) !== 'puits') sh.getRange(i + 1, iM + 1).setValue('puits');
    props.setProperty('MODULE_PUITS_V1', '1'); try { CacheService.getScriptCache().removeAll(['TBL_Applications', 'TBL_Modules', 'TBL_DroitsRole']); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : crée le module « signalement » (droits par défaut) et ajoute la carte « Signalements terrain ». */
function ajouterCarteSignalements_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_SIGNALEMENTS_V1') === '1') return;
  try { ajouterModuleSignalement(); ajouterApplicationsManquantes(); props.setProperty('CARTE_SIGNALEMENTS_V1', '1'); try { CacheService.getScriptCache().removeAll(['TBL_Applications', 'TBL_Modules', 'TBL_DroitsRole']); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : renomme la carte et le module « Signalements terrain » en « Signaler route barrée » (carte déjà créée par la version précédente). */
function renommerSignaler_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('SIGNALER_RENOMME_V1') === '1') return;
  try {
    var db = SpreadsheetApp.openById(prop_('DB_ID')), ap = db.getSheetByName('Applications'), v = ap.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iD = h.indexOf('description'), i;
    for (i = 1; i < v.length; i += 1) if (/^signalements terrain$/i.test(String(v[i][iT]))) { ap.getRange(i + 1, iT + 1).setValue('Signaler route barrée'); if (iD >= 0) ap.getRange(i + 1, iD + 1).setValue('Signalez une route barrée ou ensablée, un dessablage à faire (mécanique ou manuel) ou un autre travail : les responsables sont alertés par e-mail, suivent le traitement et vous répondent. Fonctionne depuis le terrain avec votre position GPS.'); }
    var mo = db.getSheetByName('Modules'), m = mo.getDataRange().getValues(), mh = m[0].map(String), mi = mh.indexOf('id'), mt = mh.indexOf('titre');
    for (i = 1; i < m.length; i += 1) if (String(m[i][mi]).toLowerCase() === 'signalement' && mt >= 0) mo.getRange(i + 1, mt + 1).setValue('Signaler route barrée');
    props.setProperty('SIGNALER_RENOMME_V1', '1'); try { CacheService.getScriptCache().removeAll(['TBL_Applications', 'TBL_Modules']); } catch (e) {}
  } catch (e) { /* on réessaiera à la requête suivante */ }
}


/** Une seule fois : ajoute au catalogue la carte « Pause du portail » (administration, secrétariat). */
function ajouterCartePause_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CARTE_PAUSE_V1') === '1') return;
  try { ajouterApplicationsManquantes(); props.setProperty('CARTE_PAUSE_V1', '1'); try { CacheService.getScriptCache().remove('TBL_Applications'); } catch (e) {} } catch (e) { /* on réessaiera à la requête suivante */ }
}
