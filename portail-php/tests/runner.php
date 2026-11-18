<?php
declare(strict_types=1);

/**
 * Testeur maison (sans PHPUnit, même esprit que les tests Node "sans dépendance" du reste du dépôt).
 * Usage : php tests/runner.php [filtre]
 * Chaque fichier tests/*.test.php retourne un tableau de cas : [ 'nom' => string, 'fn' => callable ].
 * `fn` lève une exception (ou un échec d'assert()) pour signaler un échec.
 */

require __DIR__ . '/../vendor/autoload.php';
require __DIR__ . '/_fixtures.php';

use Portail\Core\Config;
use Portail\Core\Db;

Config::charger(__DIR__ . '/../.env.test');

$filtre = $argv[1] ?? '';
$fichiers = glob(__DIR__ . '/*.test.php');
sort($fichiers);

$total = 0;
$echecs = [];

foreach ($fichiers as $fichier) {
    $cas = require $fichier;
    foreach ($cas as $c) {
        if ($filtre !== '' && !str_contains($c['nom'], $filtre)) {
            continue;
        }
        $total++;
        try {
            Db::reinitialiser();
            ($c['fn'])();
            echo "  ok  {$c['nom']}\n";
        } catch (\Throwable $e) {
            $echecs[] = $c['nom'] . ' — ' . $e->getMessage() . ' (' . $e->getFile() . ':' . $e->getLine() . ')';
            echo "ÉCHEC {$c['nom']} — " . $e->getMessage() . "\n";
        }
    }
}

printf("\n%d test(s), %d échec(s)\n", $total, count($echecs));
exit(count($echecs) > 0 ? 1 : 0);
