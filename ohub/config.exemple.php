<?php
/**
 * Modèle de configuration. NE PAS y mettre de vraies valeurs.
 *
 * Sur le serveur : copier ce fichier en « config.local.php » (même dossier) et remplir les valeurs.
 * config.local.php est exclu de Git et du déploiement automatique : un déploiement ne l'écrase jamais.
 */
return [
    'db' => [
        'hote'         => 'localhost',
        'port'         => 3306,
        'nom'          => '',   // nom de la base MySQL créée dans cPanel
        'utilisateur'  => '',   // utilisateur MySQL dédié à cette base
        'mot_de_passe' => '',
    ],
    // « PEPPER » de la passerelle Apps Script (Paramètres du projet › Propriétés du script).
    // Indispensable pour que les mots de passe existants continuent de fonctionner. À copier directement ici, jamais dans le chat.
    'poivre' => '',
];
