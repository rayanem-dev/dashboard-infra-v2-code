/**
 * Paramètres (page parametres.html) : les petits réglages de tous les programmes, au même endroit, réservés au rôle « secrétariat » (rang 0).
 * Chaque réglage a un identifiant, un groupe (le programme), un type, une valeur d'origine ; la valeur choisie est gardée dans l'onglet « Parametres ».
 * Valeur utilisée = valeur enregistrée ici, sinon l'ancienne propriété de script (quand elle existait déjà), sinon la valeur d'origine.
 * Partie PURE (testée en Node : test/parametres.test.js) puis les actions de la passerelle.
 */
var Parametres = (function () {
  var BOITES_SECRETARIAT = 'Secrétariat Division INFRA <sec-infra.rns@sonatrach.dz>\nMadani Rayane <rayanem@gmail.com>';   // plus d'envoi vers sec.infra.rns@gmail.com (consigne cellule IT du 17/11/2026)
  var BOITES_SERVICES = 'Service Travaux Entretien INFRA - RNS <service_travaux_entretien_infra.rns@sonatrach.dz>\nService Construction INFRA - RNS <infra_constr.rns@sonatrach.dz>\n' +
    'Service Électromécanique INFRA - RNS <infra_electromec.rns@sonatrach.dz>\nCPM INFRA RNS <rns.cpm_infra@sonatrach.dz>';
  var BOITES_DIVISION = 'Chef Division INFRA - RNS <cdd_infra.rns@sonatrach.dz>';
  /** Rôles par ordre de rang (0 = le plus élevé), comme Droits.RANGS ; « guest » = tout le monde (aucune restriction de rôle en plus du droit du module). */
  var ROLES = [['secretariat', 'Secrétariat'], ['chef_division', 'Chef de division'], ['cadre_sup', 'Cadre supérieur'], ['chef_service', 'Chef de service'], ['interim_chef_service', 'Chef de service (intérim)'], ['cpm', 'Cellule Passation de marché'],
    ['ordonnateur', 'Ordonnateur'], ['chef_atelier', 'Chef d\'atelier'], ['ingenieur', 'Ingénieur'], ['dessinateur', 'Dessinateur'], ['conducteur', 'Conducteur des travaux'], ['agent', 'Agent'], ['stagiaire', 'Stagiaire'], ['prestataire', 'Prestataire'], ['guest', 'Tout le monde']];
  /**
   * Options à interrupteur et niveau d'accès : « actif » (oui / non) et, quand `role` est défini, le rôle MINIMUM (ce rôle et ceux au-dessus). Une option ne donne jamais plus que le droit du module concerné :
   * elle peut le restreindre ou le couper ; seules les règles qui étaient écrites « secrétariat seulement » dans le code sont remplacées par le réglage (valeur d'origine = ce qui existait).
   * role: null = interrupteur seul (l'option vise une catégorie fixe de comptes).
   */
  var OPTIONS = [
    { id: 'rapports.envoi_consolide', groupe: 'Rapports journaliers', libelle: 'Générer l\'envoi, envoyer le consolidé et régler l\'envoi automatique', aide: 'Boutons « Envoyer maintenant », « Voir les destinataires », envoi automatique du soir et ses destinataires. Il faut aussi le niveau 3 sur le module Rapports.', role: 'secretariat' },
    { id: 'rapports.toute_division', groupe: 'Rapports journaliers', libelle: 'Envoyer le consolidé à « toute la division » (exceptionnel)', aide: 'La case rouge qui regroupe tous les comptes actifs avec e-mail. Il faut aussi avoir l\'option précédente.', role: 'secretariat' },
    { id: 'rapports.medias', groupe: 'Rapports journaliers', libelle: 'Joindre des photos et vidéos à un rapport', aide: 'Le bloc « Photos et vidéos » de « Saisir mon rapport ». Les médias déjà joints restent visibles par ceux qui lisent le rapport. Il faut aussi le niveau 2 sur le module Rapports.', role: 'guest' },
    { id: 'stats.rapports', groupe: 'Statistiques', libelle: 'Voir les statistiques des rapports journaliers', aide: 'L\'onglet « Rapports journaliers » de la page Statistiques ; chacun ne voit que ce que ses droits sur les rapports lui montrent.', role: 'guest' },
    { id: 'fiches.relance', groupe: 'Fiches d\'évaluation', libelle: 'Relancer par e-mail une fiche d\'évaluation non éditée', aide: 'Bouton « Relancer » de la carte « Fiches d\'évaluation » de l\'accueil (du 22 à la fin du mois) : un e-mail au service concerné et au conducteur affecté au chantier, au clic seulement. Il faut aussi avoir accès à l\'application Fiche d\'évaluation.', role: 'chef_service' },
    { id: 'fiches.ignorer', groupe: 'Fiches d\'évaluation', libelle: 'Ignorer une fiche d\'évaluation pour un projet et pour le mois', aide: 'Bouton « Ignorer ce mois » de la carte « Fiches d\'évaluation » de l\'accueil : le contrat n\'est plus attendu ni relancé ce mois-là (« Rétablir » le remet). Secrétariat et chefs de service par défaut.', role: 'chef_service' },
    { id: 'fiches.annuler', groupe: 'Fiches d\'évaluation', libelle: 'Annuler une fiche déjà éditée', aide: 'Bouton « Annuler » de la rubrique « Fiches éditées » : la fiche redevient « non générée » et est relancée (le PDF reste dans le Drive ; en éditer une nouvelle lève l\'annulation). Secrétariat et chefs de service par défaut.', role: 'chef_service' },
    { id: 'fiches.manuelle', groupe: 'Fiches d\'évaluation', libelle: 'Déclarer une fiche éditée à la main (hors générateur)', aide: 'Bouton « Éditée à la main » de la carte « Fiches d\'évaluation » : la fiche faite hors du générateur est comptée comme éditée et n\'est plus relancée (« Annuler » la retire). Secrétariat et chefs de service par défaut.', role: 'chef_service' },
    { id: 'epi.rappel_accueil', groupe: 'Dotation EPI', libelle: 'Rappel sur l\'accueil quand les tailles EPI sont incomplètes', aide: 'Une bannière « Complétez vos tailles » apparaît sur l\'accueil de chaque agent dont le dossier de tailles (haut, pantalon, pointure, gants) est incomplet.', role: null },
    { id: 'planning.libre_service', groupe: 'Planning', libelle: 'Chaque agent peut déclarer son vis-à-vis de travail, son vis-à-vis de chambre et son numéro de chambre', aide: 'Dans « Mon profil » et dans le planning : l\'agent (prestataire compris, parmi les gens de son entreprise) renseigne ses vis-à-vis et sa chambre sans passer par le chef de service.', role: null },
    { id: 'planning.sync_bddorga', groupe: 'Planning', libelle: 'Reporter la chambre et les vis-à-vis dans BDDORGA à la connexion suivante', aide: 'À la connexion suivante de l\'agent, son numéro de chambre et ses vis-à-vis sont écrits dans BDDORGA (colonnes Chambre, Vis-à-vis travail, Vis-à-vis chambre ; valeur remplacée si elle a changé). Une panne de BDDORGA ne bloque jamais la connexion.', role: null },
    { id: 'securite.mdp_defaut_auto', groupe: 'Sécurité', libelle: 'Mot de passe par défaut « 0000 » à la première connexion', aide: 'Un compte qui ne s\'est jamais connecté entre avec « 0000 » et doit ensuite en choisir un. Jamais pour le secrétariat, le chef de division, les chefs de service (et intérims) ni les comptes ayant accès à la sécurité : ceux-là passent par « Première connexion ou mot de passe oublié ? ».', role: null },
    { id: 'bddorga.ecrire_nin', groupe: 'Sécurité', libelle: 'Écrire aussi le NIN dans BDDORGA (agents et secrétariat)', aide: 'Quand un agent complète son NIN dans « Mon profil », ou quand le NIN est saisi dans Privilèges, la valeur est écrite dans la colonne NIN de BDDORGA en plus de la passerelle. Le fichier Organigramme doit rester partagé à des personnes précises (jamais « toute personne ayant le lien »). Une valeur déjà renseignée par l\'agent n\'est jamais écrasée par lui.', role: null },
    { id: 'pec.prestataire_envoi', groupe: 'Prise en charge et autorisation d\'accès', libelle: 'Un prestataire peut envoyer ses documents au secrétariat', aide: 'Bouton « Envoyer par email » de la liste de ses documents générés (le secrétariat est son seul destinataire).', role: null },
    { id: 'pec.doc_modifiable', groupe: 'Prise en charge et autorisation d\'accès', libelle: 'Ouvrir un document généré pour le modifier (Google Docs) puis mettre à jour le PDF', aide: 'Boutons « ✏️ Modifier » et « 🔄 Mettre à jour le PDF » de la liste des documents : le document Google s\'ouvre pour correction, puis le PDF est refait avec la même base de nom. Chacun ne modifie que les documents qu\'il voit.', role: 'guest' },
    { id: 'pec.copie_createur', groupe: 'Prise en charge et autorisation d\'accès', libelle: 'Envoyer une copie PDF à la personne qui a créé le document (et à celle qui le modifie)', aide: 'Après chaque génération, et après chaque « Mettre à jour le PDF » : un e-mail avec le ou les PDF part vers l\'adresse de la personne connectée qui a créé la prise en charge ou l\'autorisation (jusqu\'à 8 PDF).', role: null },
    { id: 'vh.visite_relance', groupe: 'Suivi des véhicules', libelle: 'Relancer par e-mail la visite périodique d\'un véhicule Sonatrach', aide: 'Bouton « Relancer » de la fiche du véhicule : un e-mail au chauffeur, à la boîte du service et aux copies ci-dessous, au clic seulement. Il faut aussi le niveau 2 sur le module Logistique.', role: 'chef_service' },
    { id: 'accueil.planning_equipe', onglet: 'accueil', groupe: 'Page d\'accueil — planning', libelle: 'Carte « Planning de la division » dans le tableau de bord', aide: 'Combien sont en poste et à la maison aujourd\'hui, combien reprennent cette semaine, et l\'effectif en poste des 14 prochains jours. Visible par les comptes qui ont le droit Planning « équipes » (leur équipe) ou « tout le monde » (la division).', role: null },
    { id: 'inventaire.accueil_stats', onglet: 'accueil', groupe: 'Page d\'accueil — inventaire', libelle: 'Carte « Inventaire » dans le tableau de bord', aide: 'Avancement, retrouvés par jour (14 jours), rythme de la semaine, fin estimée à ce rythme et podium des 3 personnes qui ont le plus retrouvé d\'articles.', role: null },
    { id: 'inventaire.accueil', onglet: 'accueil', groupe: 'Page d\'accueil — inventaire', libelle: 'Point de situation de l\'inventaire sur l\'accueil du portail, pour tous', aide: 'Tant qu\'un exercice d\'inventaire est ouvert, chaque compte (hors prestataires) voit sur son accueil la jauge d\'avancement : articles retrouvés, restants, retrouvés aujourd\'hui. Il apparaît tout seul à l\'ouverture d\'un exercice et disparaît à sa clôture, sans rien réactiver.', role: null },
    { id: 'inventaire.rapport', groupe: 'Inventaire', libelle: 'Point de situation de l\'inventaire dans le rapport journalier consolidé', aide: 'Tant qu\'un exercice d\'inventaire n\'est pas clôturé, le consolidé du jour contient un petit encadré : articles retrouvés, restants, avancement et retrouvés ce jour, au nom du responsable de l\'opération.', role: null },
    { id: 'rapport_sec.encadre', groupe: 'Rapport journalier — secrétariat', libelle: 'Encadré « Activité du secrétariat » dans le rapport journalier', aide: 'Un encadré ajouté à TOUS les envois du rapport journalier (consolidé complet et copies par service), avec le point de situation de l\'inventaire quand une opération est en cours : activité du jour du secrétariat, toujours affichée, même à zéro. Un agent dont le service n\'a aucun rapport reçoit seulement ces deux encadrés.', role: null },
    { id: 'rapport_sec.pec', groupe: 'Rapport journalier — secrétariat', libelle: 'Ligne « Prises en charge établies » (avec le détail par entreprise)', aide: 'Nombre de prises en charge générées dans la journée, de personnes, et une ligne par entreprise.', role: null },
    { id: 'rapport_sec.autorisations', groupe: 'Rapport journalier — secrétariat', libelle: 'Ligne « Autorisations d\'accès et macarons »', aide: 'Nombre de demandes d\'autorisation générées dans la journée (macarons compris) et nombre de véhicules concernés.', role: null },
    { id: 'rapport_sec.documents', groupe: 'Rapport journalier — secrétariat', libelle: 'Ligne « Documents établis aujourd\'hui » (qui, combien, quoi)', aide: 'Extrait de la statistique « Documents établis » : par personne, ses prises en charge / autorisations, notes d\'intérim, titres de congé, documents imprimés et requêtes de transport générées. Les rapports journaliers et les envois par e-mail n\'y sont pas comptés.', role: null },
    { id: 'rapport_sec.recus', groupe: 'Rapport journalier — secrétariat', libelle: 'Ligne « Documents reçus au secrétariat »', aide: 'Documents envoyés au secrétariat par le bouton « Envoyer par email » dans la journée : prestataires / division, et par type.', role: null },
    { id: 'pec.prestataire_suppression', groupe: 'Prise en charge et autorisation d\'accès', libelle: 'Un prestataire peut supprimer ses documents', aide: 'Boutons 🗑 et « Tout supprimer » de la liste de ses documents (jamais ceux des autres).', role: null }
  ];
  /** type : nombre (min, max, unite, pas), email, emails (une adresse par ligne, « Nom <adresse> » accepté), url. legacy = ancienne propriété de script. */
  var REGISTRE = [
    { id: 'email.suspendu', groupe: 'Envoi d\'e-mail — interrupteur général', libelle: '🔴 Suspendre tout envoi d\'e-mail (portail ET les cinq applications séparées)',
      aide: 'Tant que c\'est activé : AUCUN e-mail ne part, de nulle part — ni les codes de connexion, ni les notifications, ni les documents envoyés par le portail ou par une application séparée (requête de transport, dotation, bon de sortie, fiche d\'évaluation, prise en charge). Les adresses réglées plus bas restent en place, prêtes à servir : il suffit de remettre « non » ici pour tout réactiver, sans rien ressaisir. Les documents déjà générés restent dans leur dossier Drive habituel (prise en charge, bons, fiches…) et peuvent toujours être ouverts, imprimés en un clic ou partagés directement depuis Drive, sans passer par e-mail.',
      type: 'choix', choix: ['oui', 'non'], defaut: 'oui', onglet: 'urgence' },
    { id: 'rapports.boites_secretariat', groupe: 'Rapports journaliers', libelle: 'Boîtes du secrétariat (envoi du consolidé)', aide: 'Adresses cochées par « Secrétariat » dans Synthèse du jour. Une par ligne : adresse seule ou « Nom <adresse> ».', type: 'emails', defaut: BOITES_SECRETARIAT },
    { id: 'rapports.boites_chef_service', groupe: 'Rapports journaliers', libelle: 'Boîtes des services (envoi du consolidé)', aide: 'Adresses cochées par « Chefs de service ». Une par ligne.', type: 'emails', defaut: BOITES_SERVICES },
    { id: 'rapports.boites_chef_division', groupe: 'Rapports journaliers', libelle: 'Boîte du chef de division (envoi du consolidé)', aide: 'Adresses cochées par « Chef de division ». Une par ligne.', type: 'emails', defaut: BOITES_DIVISION },
    { id: 'rapports.photos_mo', groupe: 'Rapports journaliers', libelle: 'Poids total des photos jointes à l\'e-mail du consolidé', aide: 'Les photos (dans l\'ordre du consolidé) sont ajoutées à l\'e-mail et au PDF tant que ce total n\'est pas dépassé ; les suivantes restent à voir dans le portail. L\'e-mail pèse environ 2,5 fois ce chiffre (images dans le message et dans le PDF) : gardez-le sous 8 Mo.', type: 'nombre', min: 0.5, max: 12, unite: 'Mo', defaut: '6' },
    { id: 'rapports.lien_video_jours', groupe: 'Rapports journaliers', libelle: 'Durée du lien temporaire des vidéos', aide: 'Les vidéos ne sont pas jointes : l\'e-mail contient un lien (« toute personne disposant du lien ») qui est fermé automatiquement après ce nombre de jours.', type: 'nombre', min: 1, max: 30, unite: 'jour(s)', defaut: '7' },
    { id: 'stats_st.heures', groupe: 'Statistiques', libelle: 'Heures travaillées par agent et par mois (sous-traitants)', aide: 'Les heures d\'un sous-traitant valent son effectif × cette valeur (12 h × 30 jours = 360). Les lignes déjà modifiées à la main ne changent pas.', type: 'nombre', min: 1, max: 744, unite: 'h', defaut: '360', legacy: 'STATS_ST_HEURES' },
    { id: 'reservation.destinataire', groupe: 'Réservation Vol', libelle: 'Adresse qui reçoit la demande de réservation', aide: 'Le bouton « Envoyer » de la demande écrit à cette adresse (jamais d\'envoi automatique).', type: 'email', defaut: 'Sec-INFRA.RNS@Sonatrach.dz', legacy: 'RESERVATION_DEST' },
    { id: 'reservation_bus.prestataire', groupe: 'Réservation Bus', libelle: 'Prestataire de transport par défaut (nom)', aide: 'Affiché dans la page « Réservation Bus » à côté de son adresse.', type: 'texte', defaut: '' },
    { id: 'reservation_bus.destinataire', groupe: 'Réservation Bus', libelle: 'Adresse du prestataire de transport par défaut', aide: 'La demande de réservation de bus est adressée à cette adresse (modifiable dans la page avant l\'envoi) ; le secrétariat est mis en copie. Vide = secrétariat seul.', type: 'email', defaut: '' },
    { id: 'signalements.service', groupe: 'Signaler route barrée', libelle: 'Service qui reçoit TOUTES les alertes (dessablage, route barrée…)', aide: 'Boîte du service Travaux Entretien par défaut : en copie de chaque signalement (à lui seul s\'il n\'y a pas de conducteur désigné ci-dessous). Une adresse par ligne.', type: 'emails', suggere: 'service', defaut: 'Service Travaux Entretien INFRA - RNS <service_travaux_entretien_infra.rns@sonatrach.dz>' },
    { id: 'signalements.conducteurs', groupe: 'Signaler route barrée', libelle: 'Conducteurs responsables du contrat de dessablage (alerte immédiate)', aide: 'Cochez les conducteurs dans la liste : ils reçoivent en premier chaque alerte de DESSABLAGE. Vide = seul le service ci-dessus est alerté.', type: 'emails', suggere: 'conducteur', defaut: '' },
    { id: 'signalements.urgence', groupe: 'Signaler route barrée', libelle: 'Alerte supplémentaire pour une route barrée ou un signalement urgent', aide: 'Par exemple le chef de service : cochez-le dans la liste. Vide = personne d\'autre.', type: 'emails', suggere: 'responsables', defaut: '' },
    { id: 'signalements.travaux', groupe: 'Signaler route barrée', libelle: 'Natures de travaux proposées dans « Autres travaux »', aide: 'Séparées par des virgules. Elles apparaissent en boutons dans le formulaire ; on peut en ajouter quand le service en a besoin (génie civil, électricité…).', type: 'texte', maxcar: 500, defaut: 'Piste à niveler ou recharger, Plateforme à réparer, Drainage ou fossé, Clôture ou barrière, Éclairage ou électricité, Eau ou plomberie, Bâtiment ou peinture, Signalisation, Nettoyage' },
    { id: 'signalements.prestataire_nom', groupe: 'Signaler route barrée', libelle: 'Prestataire de dessablage (nom)', aide: 'Affiché sur le bouton « Transmettre au prestataire ».', type: 'texte', defaut: '' },
    { id: 'signalements.prestataire', groupe: 'Signaler route barrée', libelle: 'Adresse du prestataire de dessablage', aide: 'Reçoit un signalement de dessablage quand un responsable clique sur « Transmettre au prestataire » (le service est mis en copie). Vide = bouton masqué.', type: 'email', defaut: '' },
    { id: 'signalements.prestataire_auto', groupe: 'Signaler route barrée', libelle: 'Alerter le prestataire automatiquement (0 = non, sur validation d\'un responsable ; 1 = oui, dès le signalement)', aide: 'Conseillé : 0. Avec 1, chaque signalement de dessablage est copié au prestataire tout de suite, sans validation.', type: 'nombre', min: 0, max: 1, unite: '', defaut: '0' },
    { id: 'cpm.rapport_extra', groupe: 'Suivi CPM', libelle: 'Destinataires supplémentaires du rapport des modifications', aide: 'En plus du chef de division et du secrétariat. Une adresse par ligne (vide = personne d\'autre).', type: 'emails', defaut: '', legacy: 'CPM_RAPPORT_DESTINATAIRES' },
    { id: 'benchmark.taux', groupe: 'Benchmark des prix (Banchy)', libelle: 'Taux d\'actualisation annuel', aide: 'Proposé aux nouveaux benchmarks ; chaque benchmark garde le sien. À valider.', type: 'nombre', min: 0, max: 100, unite: '%', defaut: '9' },
    { id: 'benchmark.seuil', groupe: 'Benchmark des prix (Banchy)', libelle: 'Écart toléré avant de dire « élevé » ou « bas »', aide: 'Proposé aux nouveaux benchmarks. À valider.', type: 'nombre', min: 0, max: 1000, unite: '%', defaut: '20' },
    { id: 'benchmark.nmin', groupe: 'Benchmark des prix (Banchy)', libelle: 'Nombre minimum de sources pour conclure sur un article', aide: 'Un article avec moins de sources n\'est jamais conclu. À valider.', type: 'nombre', min: 1, max: 20, unite: 'source(s)', defaut: '2' },
    { id: 'benchmark.dispersion', groupe: 'Benchmark des prix (Banchy)', libelle: 'Dispersion maximale des prix d\'un article', aide: 'Au-delà de ce rapport entre le plus haut et le plus bas prix actualisés, l\'article est « à vérifier ». À valider.', type: 'nombre', min: 1.1, max: 1000, unite: '×', defaut: '3' },
    { id: 'benchmark.couverture', groupe: 'Benchmark des prix (Banchy)', libelle: 'Part minimale du marché couverte pour un verdict global', aide: 'Si les articles fiables couvrent moins que cette part du montant, le verdict global est refusé. À valider.', type: 'nombre', min: 0, max: 100, unite: '%', defaut: '50' },
    { id: 'diffusion.secretariat', groupe: 'Envoi des documents (prise en charge, repas à emporter, ordre de travail…)', libelle: 'Boîtes du secrétariat (case « Secrétariat » cochée par défaut)', aide: 'Destinataires de la case « Secrétariat » quand un agent envoie un document généré (prise en charge, autorisation, repas à emporter, ordre de travail…). Toujours au clic de l\'agent. Une adresse par ligne.', type: 'emails', defaut: BOITES_SECRETARIAT },
    { id: 'diffusion.construction', groupe: 'Envoi des documents (prise en charge, repas à emporter, ordre de travail…)', libelle: 'Boîte du service Construction', aide: 'Reçoit les documents envoyés par un agent du service Construction / Génie civil (case « Mon service »).', type: 'email', defaut: 'infra_constr.rns@sonatrach.dz' },
    { id: 'diffusion.electromec', groupe: 'Envoi des documents (prise en charge, repas à emporter, ordre de travail…)', libelle: 'Boîte du service Électromécanique', aide: 'Pour un agent du service Électromécanique.', type: 'email', defaut: 'infra_electromec.rns@sonatrach.dz' },
    { id: 'diffusion.entretien', groupe: 'Envoi des documents (prise en charge, repas à emporter, ordre de travail…)', libelle: 'Boîte du service Travaux Entretien', aide: 'Pour un agent du service Travaux Entretien.', type: 'email', defaut: 'service_travaux_entretien_infra.rns@sonatrach.dz' },
    { id: 'diffusion.cpm', groupe: 'Envoi des documents (prise en charge, repas à emporter, ordre de travail…)', libelle: 'Boîte de la cellule CPM', aide: 'Pour un agent de la cellule Passation de marché.', type: 'email', defaut: 'rns.cpm_infra@sonatrach.dz' },
    { id: 'diffusion.division', groupe: 'Envoi des documents (prise en charge, repas à emporter, ordre de travail…)', libelle: 'Boîte du chef de division', aide: 'Pour un agent rattaché à la division.', type: 'email', defaut: 'cdd_infra.rns@sonatrach.dz' },
    { id: 'pec.copie_boites', groupe: 'Prise en charge et autorisation d\'accès', libelle: 'Boîtes qui reçoivent aussi la copie des documents générés (en plus du créateur)', aide: 'À chaque génération, le créateur reçoit une copie PDF (option « Envoyer une copie PDF… ») ; ces adresses la reçoivent aussi. Une par ligne, vide = personne d\'autre. À ne pas confondre avec « Boîtes du secrétariat » ci-dessous, qui sont les cases du bouton « Envoyer par email ».', type: 'emails', defaut: '' },
    { id: 'pec.doc_acces', groupe: 'Prise en charge et autorisation d\'accès', libelle: 'Comment donner l\'accès au document à modifier', aide: '« compte » : la personne est ajoutée comme éditrice avec son adresse e-mail du portail (il faut une adresse Google ; plus sûr). « lien » : toute personne disposant du lien peut modifier (marche avec n\'importe quelle adresse).', type: 'choix', choix: ['compte', 'lien'], choixLibelles: { compte: 'Par compte Google (recommandé)', lien: 'Toute personne ayant le lien' }, defaut: 'compte' },
    { id: 'pec.suppression_auto', groupe: 'Prise en charge et autorisation d\'accès', libelle: 'Supprimer automatiquement tous les documents générés chaque jour', aide: 'Quand c\'est activé, tous les PDF et documents générés (de tout le monde) sont mis à la corbeille une fois par jour, à l\'heure ci-dessous (heure d\'Alger). Par défaut : non.', type: 'choix', choix: ['oui', 'non'], defaut: 'non' },
    { id: 'pec.suppression_heure', groupe: 'Prise en charge et autorisation d\'accès', libelle: 'Heure de la suppression automatique', aide: 'Heure entière de 0 à 23 (heure d\'Alger). La suppression a lieu dans l\'heure qui suit, une seule fois par jour.', type: 'nombre', min: 0, max: 23, unite: 'h', defaut: '23' },
    { id: 'vh.visite_alerte', groupe: 'Suivi des véhicules', libelle: 'Alarme « bientôt » de la visite périodique (orange)', aide: 'Une visite devient orange quand il reste ce nombre de jours (ou moins) avant l\'échéance.', type: 'nombre', min: 1, max: 365, unite: 'jour(s)', defaut: '30' },
    { id: 'vh.visite_urgent', groupe: 'Suivi des véhicules', libelle: 'Alarme « urgent » de la visite périodique (rouge)', aide: 'Une visite devient rouge à ce nombre de jours (ou moins) avant l\'échéance ; elle reste rouge une fois l\'échéance dépassée. Doit être inférieur ou égal à l\'alarme orange.', type: 'nombre', min: 0, max: 365, unite: 'jour(s)', defaut: '7' },
    { id: 'vh.visite_copie', groupe: 'Suivi des véhicules', libelle: 'Copies des relances de visite périodique', aide: 'Adresses qui reçoivent aussi chaque relance (en plus du chauffeur et du service). Une par ligne, vide = personne d\'autre.', type: 'emails', defaut: '' },
    { id: 'inventaire.administrateurs', groupe: 'Inventaire', libelle: 'Administrateur(s) de l\'inventaire', aide: 'Ces comptes (adresse e-mail du portail, une par ligne) chargent l\'exercice, corrigent, sauvegardent, suppriment, clôturent et lancent l\'injection dans le fichier global, comme le secrétariat. Tous les autres comptes (hors prestataires) saisissent « trouvé + nouvel emplacement ».', type: 'emails', defaut: '' },
    { id: 'inventaire.responsable', groupe: 'Inventaire', libelle: 'Responsable de l\'opération d\'inventaire', aide: 'Nom affiché dans le point de situation du rapport journalier (coordinateur principal de l\'opération).', type: 'texte', defaut: 'Fekhar Abdelmadjid' },
    { id: 'note_interim.modele_id', groupe: 'Note d\'intérim', libelle: 'Identifiant du modèle Google Docs de la note d\'intérim', aide: 'Déposez le fichier « modele-note-interim.docx » dans le Drive, ouvrez-le avec Google Docs (Fichier › Enregistrer en tant que Google Docs), puis collez ici l\'identifiant du document (la partie entre /d/ et /edit dans son adresse). Chaque note est une copie de ce modèle ; les zones {{…}} sont remplies automatiquement.', type: 'texte', defaut: '' },
    { id: 'sortie.dossier_id', groupe: 'Dossier de sortie (documents générés)', libelle: 'Dossier Drive commun à tous les documents générés', aide: 'Créez un dossier dans Drive (ou choisissez-en un), ouvrez-le, et collez ici l\'identifiant qui figure dans son adresse (la partie après « /folders/ »). Le portail (Note d\'intérim, Prise en charge) ET les six applications séparées (requête de transport, dotation, bon de sortie, fiche d\'évaluation, prise en charge, commande de pièces) y déposent une copie de chaque document généré, EN PLUS de l\'endroit où ils le rangent déjà (rien n\'est perdu, ni déplacé). La carte « Documents générés » (Administration) liste tout ce qui s\'y trouve, pour l\'ouvrir, l\'imprimer en un clic ou l\'envoyer par e-mail SEULEMENT au clic — sans que l\'application ait besoin d\'envoyer quoi que ce soit toute seule. Vide = ce dépôt commun est désactivé ; chaque application continue de ranger ses documents comme avant.', type: 'texte', defaut: '' },
    { id: 'envoi_externe.cle', groupe: 'Applications séparées', libelle: 'Clé des applications séparées (notification, adresse du secrétariat ET autorisation d\'envoi)', aide: 'Les applications séparées (requête de transport, dotation, bon de sortie, fiche d\'évaluation, prise en charge) préviennent le portail à chaque envoi au secrétariat (pour que le rapport journalier les compte), lui demandent, AVANT CHAQUE ENVOI au secrétariat, l\'adresse réglée ci-dessous dans « Boîtes du secrétariat », ET demandent, avant TOUT AUTRE envoi (ex. vers une boîte de service), si c\'est autorisé — ce qui fait que le bouton rouge « Suspendre tout envoi d\'e-mail » (onglet Réglages) les arrête vraiment, elles aussi, sans exception. Plus aucune adresse codée en dur dans ces applications. Inventez ici une longue clé secrète (au moins 16 caractères) et collez la MÊME dans la propriété de script « ENVOI_CLE » de chacune de ces applications. Vide = ces applications ne peuvent plus envoyer de document.', type: 'texte', mini: 16, defaut: '' },
    { id: 'portail.site_url', groupe: 'Portail', libelle: 'Adresse du portail (liens des e-mails)', aide: 'Utilisée dans les e-mails d\'invitation et de notification.', type: 'url', defaut: 'https://rayanem-dev.github.io/DashBoard-Infra-v2/', legacy: 'SITE_URL' }
  ];
  OPTIONS.forEach(function (o) {
    REGISTRE.push({ id: 'option.' + o.id + '.actif', groupe: o.groupe, libelle: o.libelle, aide: o.aide, type: 'choix', choix: ['oui', 'non'], defaut: 'oui', option: o.id, champ: 'actif', optionLibelle: o.libelle, onglet: o.onglet });
    if (o.role) REGISTRE.push({ id: 'option.' + o.id + '.role', groupe: o.groupe, libelle: o.libelle, aide: o.aide, type: 'choix', choix: ROLES.map(function (r) { return r[0]; }), choixLibelles: ROLES.reduce(function (m, r) { m[r[0]] = r[1]; return m; }, {}), defaut: o.role, option: o.id, champ: 'role', onglet: o.onglet, optionLibelle: o.libelle });
  });
  REGISTRE.push({ id: 'accueil.message', groupe: 'Page d\'accueil — message', onglet: 'accueil', libelle: 'Message affiché en haut de l\'accueil, pour tous', aide: 'Annonce courte (200 caractères au plus) visible par tous les comptes. Laissez vide pour ne rien afficher.', type: 'texte', defaut: '', maxcar: 200 });
  /** Rapport journalier : qui reçoit quoi (tableau par rôle) + envoi automatique. Valeurs d'origine = ce qui existait. */
  var ENVOI_CHOIX = ['rien', 'service', 'complet'], ENVOI_LIB = { rien: 'Ne reçoit rien', service: 'Rapport de son service', complet: 'Consolidé complet' };
  var ENVOI_ROLES = [['secretariat', 'Secrétariat', 'complet', ['rien', 'complet'], 'Boîtes du secrétariat (réglées dans l\'onglet Adresses e-mail). Reçoit aussi l\'encadré « Activité du secrétariat ».'], ['chef_division', 'Chef de division', 'complet', ['rien', 'complet'], 'Boîte du chef de division.'],
    ['chef_service', 'Chefs de service', 'complet', ['rien', 'complet'], 'Boîtes de chaque service (onglet Adresses e-mail).'], ['interim_chef_service', 'Chefs de service par intérim', 'complet', ENVOI_CHOIX, 'Sur l\'adresse de leur compte.'], ['cadre_sup', 'Cadres supérieurs', 'complet', ENVOI_CHOIX, ''], ['cpm', 'Cellule Passation de marché', 'complet', ENVOI_CHOIX, ''],
    ['ordonnateur', 'Ordonnateurs', 'complet', ENVOI_CHOIX, ''], ['chef_atelier', 'Chefs d\'atelier', 'complet', ENVOI_CHOIX, ''], ['ingenieur', 'Ingénieurs', 'service', ENVOI_CHOIX, ''], ['dessinateur', 'Dessinateurs', 'service', ENVOI_CHOIX, ''], ['conducteur', 'Conducteurs des travaux', 'service', ENVOI_CHOIX, ''],
    ['agent', 'Agents', 'service', ENVOI_CHOIX, ''], ['stagiaire', 'Stagiaires', 'service', ENVOI_CHOIX, ''], ['dsp', 'DSP', 'rien', ENVOI_CHOIX, ''], ['prestataire', 'Prestataires', 'rien', ['rien'], 'Jamais : le rapport est interne à la division.'], ['guest', 'Invités', 'rien', ['rien'], 'Jamais.']];
  ENVOI_ROLES.forEach(function (r) { REGISTRE.push({ id: 'rapport_envoi.role.' + r[0], groupe: 'Rapport journalier — qui reçoit quoi', onglet: 'rapport', libelle: r[1], aide: r[4], type: 'choix', choix: r[3], choixLibelles: ENVOI_LIB, defaut: r[2], role: r[0] }); });
  REGISTRE.push({ id: 'rapport_envoi.actif', groupe: 'Rapport journalier — envoi automatique', onglet: 'rapport', libelle: 'Envoi automatique du rapport chaque soir', aide: 'Quand il est activé, le consolidé du jour est régénéré (il remplace l\'ancien) puis envoyé selon le tableau « qui reçoit quoi », une fois par jour, à l\'heure réglée. Sans rapport ce jour-là, rien n\'est envoyé.', type: 'choix', choix: ['oui', 'non'], defaut: 'non' });
  REGISTRE.push({ id: 'rapport_envoi.heure', groupe: 'Rapport journalier — envoi automatique', onglet: 'rapport', libelle: 'Heure de l\'envoi automatique', aide: 'Heure entière de 0 à 23 (heure d\'Alger) ; l\'envoi a lieu à partir de cette heure.', type: 'nombre', min: 0, max: 23, unite: 'h', defaut: '20' });
  REGISTRE.push({ id: 'rapport_envoi.extra', groupe: 'Rapport journalier — envoi automatique', onglet: 'rapport', libelle: 'Adresses supplémentaires (consolidé complet)', aide: 'Adresses qui reçoivent aussi le consolidé complet, en plus du tableau ci-dessus. Une par ligne, vide = personne d\'autre.', type: 'emails', defaut: '' });
  var MAX_ADRESSES = 30, EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
  /** Onglet de la page : options (interrupteurs et niveaux d'accès), adresses (e-mail), reglages (le reste). */
  function ongletDe(d) { return d.onglet ? d.onglet : d.option ? 'options' : (d.type === 'email' || d.type === 'emails') ? 'adresses' : 'reglages'; }
  function def(id) { return REGISTRE.filter(function (d) { return d.id === id; })[0] || null; }
  /** « Nom <adresse> » ou adresse seule, une par ligne (virgules et points-virgules acceptés) → [{ nom, email }] ou { erreur }. */
  function adresses(texte) {
    var out = [], vus = {}, brut = String(texte == null ? '' : texte).split(/[\n;,]+/);
    for (var i = 0; i < brut.length; i += 1) {
      var l = brut[i].trim(); if (!l) continue;
      var m = /^(.*?)\s*<([^<>]+)>$/.exec(l), nom = m ? m[1].trim() : '', mail = (m ? m[2] : l).trim();
      if (!EMAIL.test(mail)) return { erreur: 'Adresse e-mail invalide : « ' + l.slice(0, 80) + ' »' };
      var cle = mail.toLowerCase(); if (vus[cle]) continue; vus[cle] = 1; out.push({ nom: nom || mail, email: mail });
      if (out.length > MAX_ADRESSES) return { erreur: 'Trop d\'adresses (' + MAX_ADRESSES + ' au plus)' };
    }
    return { liste: out };
  }
  /** Valide la saisie d'un réglage ; retourne { valeur } (texte normalisé) ou { erreur }. */
  function valider(d, brut) {
    var t = String(brut == null ? '' : brut).trim();
    if (d.type === 'nombre') {
      var n = Number(t.replace(/\s/g, '').replace(',', '.')); if (t === '' || !isFinite(n)) return { erreur: 'Entrez un nombre' };
      if (n < d.min || n > d.max) return { erreur: 'La valeur doit être comprise entre ' + d.min + ' et ' + d.max };
      return { valeur: String(Math.round(n * 1000) / 1000) };
    }
    if (d.type === 'texte') return (t || !d.defaut) && t.length <= (d.maxcar || 80) && t.length >= (t ? (d.mini || 1) : 0) && !/^[=+@<>]/.test(t) ? { valeur: t } : { erreur: d.mini ? 'Texte de ' + d.mini + ' à ' + (d.maxcar || 80) + ' caractères' : 'Texte de 1 à ' + (d.maxcar || 80) + ' caractères' };
    if (d.type === 'choix') return d.choix.indexOf(t) >= 0 ? { valeur: t } : { erreur: 'Choix invalide' };
    if (d.type === 'email') return EMAIL.test(t) && t.length <= 120 ? { valeur: t } : { erreur: 'Adresse e-mail invalide' };
    if (d.type === 'url') return /^https:\/\/[^\s]+$/.test(t) && t.length <= 200 ? { valeur: t.slice(-1) === '/' ? t : t + '/' } : { erreur: 'Adresse invalide : elle doit commencer par https://' };
    if (d.type === 'emails') {
      var a = adresses(t); if (a.erreur) return a;
      if (!a.liste.length && d.defaut) return { erreur: 'Gardez au moins une adresse (ou utilisez « Rétablir »)' };
      return { valeur: a.liste.map(function (x) { return x.nom && x.nom !== x.email ? x.nom + ' <' + x.email + '>' : x.email; }).join('\n') };
    }
    return { erreur: 'Réglage inconnu' };
  }
  /** lignes = [{ cle, valeur }] de l'onglet ; legacy = fonction (propriété) → texte ou '' ; retourne tous les réglages avec leur valeur utilisée et sa source. */
  function etat(lignes, legacy) {
    var vals = {}; (lignes || []).forEach(function (l) { if (l && l.cle) vals[String(l.cle)] = String(l.valeur == null ? '' : l.valeur); });
    return REGISTRE.map(function (d) {
      var v = vals[d.id], source = 'defaut', valeur = d.defaut;
      if (v !== undefined && v !== '' || (v === '' && d.type === 'emails' && !d.defaut)) { valeur = v; source = 'parametres'; }
      else if (d.legacy && legacy) { var p = String(legacy(d.legacy) || '').trim(); if (p) { valeur = p; source = 'ancien'; } }
      return { id: d.id, groupe: d.groupe, onglet: ongletDe(d), libelle: d.libelle, aide: d.aide, type: d.type, choix: d.choix, choixLibelles: d.choixLibelles, suggere: d.suggere, option: d.option, champ: d.champ, min: d.min, max: d.max, unite: d.unite || '', defaut: d.defaut, valeur: valeur, source: source };
    });
  }
  function valeurDe(lignes, legacy, id) { var e = etat(lignes, legacy).filter(function (x) { return x.id === id; })[0]; return e ? e.valeur : ''; }
  /** Accès à une option : interrupteur sur « oui » et, si l'option a un niveau, rôle de la personne au moins aussi élevé que le rôle minimum. rangDe = Droits.rang. */
  function optionPermise(lignes, legacy, id, role, rangDe) {
    var e = etat(lignes, legacy).filter(function (x) { return x.option === id; }), actif = e.filter(function (x) { return x.champ === 'actif'; })[0], niv = e.filter(function (x) { return x.champ === 'role'; })[0];
    if (!actif) return false;
    if (actif.valeur === 'non') return false;
    if (!niv) return true;
    return rangDe(role) <= rangDe(niv.valeur);
  }
  return { ENVOI_ROLES: ENVOI_ROLES, ENVOI_LIB: ENVOI_LIB, ROLES: ROLES, OPTIONS: OPTIONS, optionPermise: optionPermise, REGISTRE: REGISTRE, def: def, adresses: adresses, valider: valider, etat: etat, valeurDe: valeurDe, MAX_ADRESSES: MAX_ADRESSES };
})();
if (typeof module !== 'undefined') module.exports = Parametres;

// ---------- passerelle ----------
var PARAMETRES_ENTETES_ = ['cle', 'valeur', 'maj_par', 'maj_le'];
function parametresFeuille_() { return cpmFeuille_('Parametres', PARAMETRES_ENTETES_); }
function parametresLignes_() {
  var v = parametresFeuille_().getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i += 1) if (v[i][0]) out.push({ ligne: i + 1, cle: String(v[i][0]), valeur: String(v[i][1] == null ? '' : v[i][1]), maj_par: String(v[i][2] || ''), maj_le: String(v[i][3] || '') });
  return out;
}
function parametresLegacy_(k) { try { return PropertiesService.getScriptProperties().getProperty(k) || ''; } catch (e) { return ''; } }
/** Valeur utilisée d'un réglage (lue par les autres programmes). Si l'onglet est illisible, retombe sur la valeur d'origine ou l'ancienne propriété. */
function parametre_(id) {
  var lignes = []; try { lignes = parametresLignes_(); } catch (e) { lignes = []; }
  return Parametres.valeurDe(lignes, parametresLegacy_, id);
}
/** Adresses d'un réglage de type « emails » : [{ nom, email }]. */
/** L'option est-elle ouverte à cette personne ? (interrupteur + niveau d'accès réglés dans Paramètres ; valeurs d'origine si rien n'est enregistré.) Sans l'onglet : valeurs d'origine. */
function optionPermise_(u, id) {
  var lignes = []; try { lignes = parametresLignes_(); } catch (e) { lignes = []; }
  return Parametres.optionPermise(lignes, parametresLegacy_, id, Droits.roleCanon(u.role), Droits.rang);
}
/** Interrupteur seul (options sans niveau : celles qui visent une catégorie fixe de comptes, ex. les prestataires). */
function optionActive_(id) {
  var lignes = []; try { lignes = parametresLignes_(); } catch (e) { lignes = []; }
  return Parametres.optionPermise(lignes, parametresLegacy_, id, 'secretariat', function () { return 0; });
}
function parametreAdresses_(id) { var a = Parametres.adresses(parametre_(id)); return a.liste || []; }
function parametreNombre_(id, repli) { var n = Number(String(parametre_(id)).replace(',', '.')); return isFinite(n) ? n : repli; }
function parametresSecretariat_(req) {
  var u = Auth.userFromToken(req.token);
  if (Droits.roleCanon(u.role) !== 'secretariat') throw Object.assign(new Error('Les paramètres sont réservés au secrétariat'), { code: 'DROITS' });
  return u;
}
/**
 * Personnes connues du portail (comptes actifs avec e-mail) à proposer en cases à cocher dans les réglages d'adresses :
 * [{ nom, email, fonction, service, role }] triées par nom ; le navigateur filtre par rôle selon `suggere` (conducteur, responsables, service).
 */
function parametresPersonnes_() {
  var out = [];
  try {
    Store.table('Utilisateurs').forEach(function (u) {
      var email = String(u.email || '').trim(), actif = String(u.actif == null ? '1' : u.actif).toLowerCase();
      if (!email || /^(0|non|false)$/.test(actif)) return;
      out.push({ nom: Annuaire.nomAffichable(u.nom, u.email), email: email, fonction: String(u.fonction || ''), service: String(u.service || ''), role: Droits.roleCanon(u.role) });
    });
  } catch (e) { return []; }
  return out.sort(function (a, b) { return a.nom < b.nom ? -1 : a.nom > b.nom ? 1 : 0; });
}
function parametresLire_(req) {
  parametresSecretariat_(req);
  var lignes = parametresLignes_(), meta = {}; lignes.forEach(function (l) { meta[l.cle] = { maj_par: l.maj_par, maj_le: l.maj_le }; });
  return { parametres: Parametres.etat(lignes, parametresLegacy_).map(function (e) { var m = meta[e.id]; if (m && e.source === 'parametres') { e.maj_par = m.maj_par; e.maj_le = m.maj_le; } return e; }), personnes: parametresPersonnes_() };
}
function parametresEnregistrer_(req) {
  var u = parametresSecretariat_(req), d = Parametres.def(String(req.id || ''));
  if (!d) throw new Error('Réglage inconnu');
  var retablir = req.retablir === true, v = retablir ? { valeur: '' } : Parametres.valider(d, req.valeur);
  if (v.erreur) throw new Error(v.erreur);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = parametresFeuille_(), ex = parametresLignes_().filter(function (l) { return l.cle === d.id; })[0], par = Annuaire.nomAffichable(u.nom, u.email), maintenant = new Date().toISOString();
    if (retablir) { if (ex) sh.deleteRow(ex.ligne); }   // valeur d'origine (ou ancienne propriété) de nouveau utilisée
    else {
      var rng = ex ? sh.getRange(ex.ligne, 1, 1, 4) : sh.getRange(sh.getLastRow() + 1, 1, 1, 4); rng.setNumberFormat('@'); rng.setValues([[d.id, v.valeur, par, maintenant]]);
    }
    if (/^rapport_envoi\./.test(d.id) && typeof consoAutoAssurerDeclencheur_ === 'function') { try { consoAutoAssurerDeclencheur_(true); } catch (e) { Store.journal('consolide_auto_declencheur_echec', u.email, String(e && e.message || e).slice(0, 150)); } }
    if (/^pec\.suppression_/.test(d.id) && typeof pecSuppressionAssurerDeclencheur_ === 'function') { try { pecSuppressionAssurerDeclencheur_(); } catch (e) { Store.journal('pec_suppression_declencheur_echec', u.email, String(e && e.message || e).slice(0, 150)); } }
    Store.journal(retablir ? 'parametre_retabli' : 'parametre_modifie', u.email, d.id + (retablir ? '' : ' = ' + String(v.valeur).replace(/\s+/g, ' ').slice(0, 120)));
  } finally { lock.releaseLock(); }
  return parametresLire_(req);
}

/** Écrit un réglage sans passer par la page (migration unique de l'ancienne configuration de l'envoi du rapport). N'écrase jamais une valeur déjà enregistrée. */
function parametreEcrireSiAbsent_(id, valeur, par) {
  var sh = parametresFeuille_(); if (parametresLignes_().some(function (l) { return l.cle === id; })) return false;
  var r = sh.getRange(sh.getLastRow() + 1, 1, 1, 4); r.setNumberFormat('@'); r.setValues([[id, String(valeur), par || 'migration', new Date().toISOString()]]); return true;
}
/** Tous les choix du tableau « qui reçoit quoi » en une seule lecture : { role: 'rien' | 'service' | 'complet' }. */
function rapportMatrice_() {
  var lignes = []; try { lignes = parametresLignes_(); } catch (e) { lignes = []; }
  var m = {}; Parametres.etat(lignes, parametresLegacy_).forEach(function (x) { if (/^rapport_envoi\.role\./.test(x.id)) m[x.id.slice('rapport_envoi.role.'.length)] = x.valeur; });
  return m;
}

/** Le NIN est-il recopié dans BDDORGA ? Interrupteur « Écrire aussi le NIN dans BDDORGA » de Paramètres (oui par défaut). */
function ninVersBddorga_() { try { return optionActive_('bddorga.ecrire_nin'); } catch (e) { return false; } }
