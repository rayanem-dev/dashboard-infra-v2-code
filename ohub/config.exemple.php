<?php
// Copier ce fichier en config.local.php SUR LE SERVEUR (jamais dans Git) et remplir les valeurs.
return [
    'db' => [
        'hote' => 'localhost',
        'port' => 3306,
        'nom' => '',            // base MySQL créée dans cPanel
        'utilisateur' => '',
        'mot_de_passe' => '',
    ],
    // DOIT être identique à la propriété PEPPER du script de la passerelle : c'est ce qui permet aux mots de passe déjà choisis de continuer à fonctionner.
    'poivre' => '',
    'fuseau' => 'Africa/Algiers',
    // Adresse d'expédition des e-mails (une boîte du domaine, ex. no-reply@jawladev.com). Tant que « email.suspendu » vaut « oui » dans les paramètres, rien ne part.
    'mail' => ['expediteur' => ''],
    // Sites autorisés à appeler l'API (origine exacte, sans « / » final).
    'cors' => ['origines' => ['https://rayanem-dev.github.io']],
];
