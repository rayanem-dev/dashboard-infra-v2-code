<?php
declare(strict_types=1);

/**
 * Essai en conditions réelles : lance le serveur PHP intégré sur public/ (base SQLite temporaire) et envoie de vraies requêtes HTTP.
 * Lancer : php ohub/tests/serveur_test.php
 */
require __DIR__ . '/aide.php';

$dir = sys_get_temp_dir() . '/ohub-http-' . getmypid();
mkdir($dir);
$pdo = baseDeTest();
// base SQLite sur fichier : copie des tables vides + données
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
inserer($sq, 'utilisateurs', ['email' => 'a@exemple.dz', 'uid' => 'U1', 'nom' => 'Alpha Test', 'role' => 'agent', 'actif' => '1']);
inserer($sq, 'droits_role', ['role' => 'agent', 'module' => 'stats', 'niveau' => 1]);
inserer($sq, 'modules', ['id' => 'stats', 'titre' => 'Stats', 'icone' => '📊', 'ordre' => 1, 'actif' => '1', 'pos' => 0]);
inserer($sq, 'applications', ['module' => 'stats', 'titre' => 'Stats', 'url' => 'stats.html', 'niveau_min' => 1]);
file_put_contents("$dir/routeur.php", '<?php
require ' . var_export(realpath(__DIR__ . '/../src/autoload.php'), true) . ';
Ohub\Config::definir(["poivre" => "P", "fuseau" => "Africa/Algiers", "cors.origines" => null, "cors" => ["origines" => ["https://site.exemple"]]]);
Ohub\Db::definir(new PDO("sqlite:' . $fichier . '", null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]));
Ohub\Http::servir();');
$port = random_int(20000, 40000);
$proc = proc_open(['php', '-S', "127.0.0.1:$port", "$dir/routeur.php"], [1 => ['file', "$dir/out.log", 'w'], 2 => ['file', "$dir/err.log", 'w']], $pipes);
usleep(700000);

function http(int $port, string $methode, ?string $corps = null, array $entetes = []): array
{
    $h = array_merge(['Content-Type: text/plain'], $entetes);
    $c = curl_init("http://127.0.0.1:$port/api/");
    curl_setopt_array($c, [CURLOPT_CUSTOMREQUEST => $methode, CURLOPT_RETURNTRANSFER => true, CURLOPT_HEADER => true, CURLOPT_HTTPHEADER => $h, CURLOPT_TIMEOUT => 20] + ($corps !== null ? [CURLOPT_POSTFIELDS => $corps] : []));
    $r = (string) curl_exec($c);
    $st = curl_getinfo($c, CURLINFO_HTTP_CODE);
    $hs = curl_getinfo($c, CURLINFO_HEADER_SIZE);
    return ['statut' => $st, 'entetes' => substr($r, 0, $hs), 'json' => json_decode(substr($r, $hs), true)];
}

$r = http($port, 'GET');
verifier('GET : le service répond', $r['statut'] === 200 && ($r['json']['ok'] ?? false) === true);
$r = http($port, 'POST', json_encode(['action' => 'liste', 'q' => 'alp']), ['Origin: https://site.exemple']);
verifier('POST text/plain (comme le site actuel) : liste', ($r['json']['utilisateurs'][0]['uid'] ?? '') === 'U1');
verifier('CORS : origine autorisée renvoyée telle quelle', stripos($r['entetes'], 'Access-Control-Allow-Origin: https://site.exemple') !== false);
$r = http($port, 'POST', json_encode(['action' => 'liste', 'q' => 'alp']), ['Origin: https://pirate.exemple']);
verifier('CORS : origine inconnue → aucun en-tête d\'autorisation', stripos($r['entetes'], 'Access-Control-Allow-Origin') === false);
$r = http($port, 'OPTIONS', null, ['Origin: https://site.exemple']);
verifier('OPTIONS : 204', $r['statut'] === 204);
$r = http($port, 'POST', json_encode(['action' => 'login', 'ident' => 'U1', 'mdp' => '0000']));
verifier('connexion 0000 en HTTP réel', ($r['json']['ok'] ?? false) === true && !empty($r['json']['token']));
$tok = $r['json']['token'] ?? '';
$r = http($port, 'POST', json_encode(['action' => 'menu', 'token' => $tok]));
verifier('menu en HTTP réel', ($r['json']['menu'][0]['id'] ?? '') === 'stats');
verifier('en-têtes : JSON, no-store', stripos($r['entetes'], 'application/json') !== false && stripos($r['entetes'], 'no-store') !== false);
$r = http($port, 'POST', '{pas du json');
verifier('JSON cassé : erreur propre', ($r['json']['ok'] ?? true) === false && ($r['json']['code'] ?? '') === 'REQUETE');
$r = http($port, 'PUT', '{}');
verifier('méthode PUT refusée (405)', $r['statut'] === 405);
$r = http($port, 'POST', str_repeat('a', 2 * 1024 * 1024 + 10));
verifier('corps trop gros refusé (413)', $r['statut'] === 413);
proc_terminate($proc);
$log = (string) file_get_contents("$dir/err.log");
verifier('aucune erreur PHP côté serveur', !preg_match('/Fatal|Warning|Notice|Deprecated/i', $log), substr($log, -300));
array_map('unlink', glob("$dir/*"));
rmdir($dir);
terminer();
