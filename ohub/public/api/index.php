<?php
declare(strict_types=1);

// Point d'entrée de l'API O-Hub : https://<sous-domaine>/api/
require dirname(__DIR__, 2) . '/src/autoload.php';

Ohub\Http::servir();
