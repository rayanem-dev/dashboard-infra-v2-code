<?php
declare(strict_types=1);

/**
 * De bout en bout : assemble le front, lance le serveur PHP (API O-Hub sur base SQLite temporaire) et pilote un vrai navigateur
 * (connexion, portail). Ignoré si Chromium/Playwright/node sont absents. Lancer : php ohub/tests/e2e_front_test.php
 */
require __DIR__ . '/aide.php';

if (!trim((string) shell_exec('command -v node')) || !trim((string) shell_exec('node -e "require(\'playwright\')" 2>&1 && echo ok')) ) {
    echo "Playwright absent : test ignoré.\n";
    exit(0);
}
$dir = sys_get_temp_dir() . '/ohub-e2e-' . getmypid();
mkdir($dir);
shell_exec('sh ' . escapeshellarg(__DIR__ . '/../outils/assembler-front.sh') . ' ' . escapeshellarg("$dir/public") . ' 2>&1');
verifier('front assemblé', is_file("$dir/public/connexion.html") && str_contains((string) file_get_contents("$dir/public/js/config.js"), "'/api/'"));

$fichier = "$dir/test.sqlite";
$sq = new PDO("sqlite:$fichier", null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
foreach (lireSchema(__DIR__ . '/../sql/schema.sql') as $nom => $def) {
    $cols = [];
    foreach ($def['colonnes'] as $c => $t) {
        $cols[] = $c === $def['auto'] ? "`$c` INTEGER PRIMARY KEY AUTOINCREMENT" : "`$c` " . (in_array($t, ['INT', 'BIGINT'], true) ? 'INTEGER' : 'TEXT');
    }
    if ($def['cle'] && !$def['auto']) {
        $cols[] = 'PRIMARY KEY (' . implode(',', $def['cle']) . ')';
    }
    $sq->exec("CREATE TABLE `$nom` (" . implode(', ', $cols) . ')');
}
inserer($sq, 'utilisateurs', ['email' => 'a@exemple.dz', 'uid' => 'U1', 'nom' => 'Alpha Test', 'role' => 'agent', 'actif' => '1', 'service' => 'Travaux']);
inserer($sq, 'droits_role', ['role' => 'agent', 'module' => 'stats', 'niveau' => 1]);
inserer($sq, 'modules', ['id' => 'stats', 'titre' => 'Statistiques', 'icone' => '📊', 'ordre' => 1, 'actif' => '1', 'pos' => 0]);
inserer($sq, 'applications', ['module' => 'stats', 'titre' => 'Stats', 'url' => 'statistiques.html', 'niveau_min' => 1, 'emoji' => '📊']);
file_put_contents("$dir/routeur.php", '<?php
if (str_starts_with(parse_url($_SERVER["REQUEST_URI"], PHP_URL_PATH), "/api")) {
    require ' . var_export(realpath(__DIR__ . '/../src/autoload.php'), true) . ';
    Ohub\Config::definir(["poivre" => "P", "fuseau" => "Africa/Algiers"]);
    Ohub\Db::definir(new PDO("sqlite:' . $fichier . '", null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]));
    Ohub\Http::servir();
}
return false;');
$port = random_int(20000, 40000);
$proc = proc_open(['php', '-S', "127.0.0.1:$port", '-t', "$dir/public", "$dir/routeur.php"], [1 => ['file', "$dir/out.log", 'w'], 2 => ['file', "$dir/err.log", 'w']], $pipes);
usleep(800000);
passthru('node ' . escapeshellarg(__DIR__ . '/e2e_front.js') . ' ' . escapeshellarg("http://127.0.0.1:$port"), $code);
verifier('parcours navigateur complet', $code === 0, "code $code");
proc_terminate($proc);
$log = (string) file_get_contents("$dir/err.log");
verifier('aucune erreur PHP côté serveur', !preg_match('/Fatal|Warning|Notice|Deprecated/i', $log), substr($log, -300));
shell_exec('rm -rf ' . escapeshellarg($dir));
terminer();
