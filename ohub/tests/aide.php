<?php
declare(strict_types=1);

/** Aide commune des tests : vérifications, base SQLite construite à partir de schema.sql, chargement de l'application. */
require __DIR__ . '/../src/autoload.php';
require_once __DIR__ . '/../outils/importer.php';

$GLOBALS['echecs'] = 0;
function verifier(string $nom, bool $ok, string $detail = ''): void
{
    echo ($ok ? '  ok   ' : '  ÉCHEC ') . $nom . ($ok ? '' : " — $detail") . "\n";
    if (!$ok) {
        $GLOBALS['echecs']++;
    }
}

function terminer(): never
{
    echo $GLOBALS['echecs'] ? "\n" . $GLOBALS['echecs'] . " échec(s).\n" : "\nTous les tests passent.\n";
    exit($GLOBALS['echecs'] ? 1 : 0);
}

/** Base SQLite vide avec les tables du schéma, branchée sur Db ; config de test (poivre, fuseau). */
function baseDeTest(array $config = []): PDO
{
    $schema = lireSchema(__DIR__ . '/../sql/schema.sql');
    $pdo = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    foreach ($schema as $nom => $def) {
        $cols = [];
        foreach ($def['colonnes'] as $c => $type) {
            $cols[] = $c === $def['auto'] ? "`$c` INTEGER PRIMARY KEY AUTOINCREMENT" : "`$c` " . (in_array($type, ['INT', 'BIGINT'], true) ? 'INTEGER' : 'TEXT');
        }
        if ($def['cle'] && !$def['auto']) {
            $cols[] = 'PRIMARY KEY (' . implode(',', array_map(static fn($c) => "`$c`", $def['cle'])) . ')';
        }
        $pdo->exec("CREATE TABLE `$nom` (" . implode(', ', $cols) . ')');
    }
    Ohub\Db::definir($pdo);
    Ohub\Config::definir($config + ['poivre' => 'POIVRE-DE-TEST', 'fuseau' => 'Africa/Algiers']);
    Ohub\Horloge::fixer(null);
    Ohub\Mail::definirTransport(null);
    return $pdo;
}

function inserer(PDO $pdo, string $table, array $ligne): void
{
    $cols = array_keys($ligne);
    $pdo->prepare("INSERT INTO `$table` (" . implode(',', array_map(static fn($c) => "`$c`", $cols)) . ') VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')')
        ->execute(array_values($ligne));
}
