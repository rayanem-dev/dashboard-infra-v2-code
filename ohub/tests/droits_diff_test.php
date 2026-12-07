<?php
declare(strict_types=1);

/**
 * Compare la version PHP des privilèges (src/Droits.php) à la VRAIE logique de la passerelle (Droits.gs exécuté par Node),
 * sur les mêmes données : rôles, droits, exceptions, modules, applications. Toute différence est un échec.
 * Lancer : php ohub/tests/droits_diff_test.php
 */
require __DIR__ . '/aide.php';

use Ohub\Droits;

$gs = realpath(__DIR__ . '/../../apps-script/gateway/Droits.gs');
if (!$gs || !trim((string) shell_exec('command -v node'))) {
    echo "Droits.gs ou node introuvable : test ignoré.\n";
    exit(0);
}
mt_srand(20261207);
$roles = ['agent', 'Conducteur', 'dessinateur', "chef d'atelier", 'ingénieur', 'Chef de service', 'interim chef service', 'cadre_sup', 'chef-division', 'ordonateur', 'cpm',
    'Secrétaire', 'secretariat', 'stagiaire', 'prestataire', 'guest', 'invité', 'visiteur', 'rôle_inconnu', '', '  AGENT  '];
$modules = ['securite', 'rh', 'admin', 'planning', 'badges', 'epi', 'stats', 'benchmark', 'puits'];
$pick = static fn(array $a) => $a[mt_rand(0, count($a) - 1)];
$emails = [];
for ($i = 0; $i < 12; $i++) {
    $emails[] = "u$i@exemple.dz";
}
$utilisateurs = [];
foreach ($emails as $i => $e) {
    $utilisateurs[] = ['email' => $i % 4 === 0 ? strtoupper($e) : $e, 'role' => $pick($roles)];
}
$droits = [];
foreach ($roles as $r) {
    foreach ($modules as $m) {
        if (mt_rand(0, 2) > 0) {
            $droits[] = ['role' => $r, 'module' => mt_rand(0, 5) === 0 ? strtoupper($m) : $m, 'niveau' => (string) mt_rand(0, 3)];
        }
    }
}
$exceptions = [];
for ($i = 0; $i < 25; $i++) {
    $exceptions[] = ['email' => $pick($emails), 'module' => $pick($modules), 'niveau' => (string) mt_rand(0, 3)];
}
$catalogue = [];
foreach ($modules as $k => $m) {
    $catalogue[] = ['id' => $m, 'titre' => "Module $m", 'icone' => '📦', 'ordre' => (string) mt_rand(0, 4), 'actif' => $pick(['', '1', '0'])];
}
$apps = [];
foreach ($modules as $m) {
    for ($j = 0; $j < 5; $j++) {
        $apps[] = [
            'module' => $m, 'titre' => "App $m $j", 'description' => 'desc', 'emoji' => '🔧',
            'url' => $pick(['badges.html', 'planning.html', 'x.html', 'simulation.html', 'prise-en-charge.html']),
            'niveau_min' => (string) mt_rand(0, 3), 'roles' => $pick(['', '', 'agent', 'agent;chef_service', 'secrétaire, conducteur', 'prestataire']),
            'rubrique' => $pick(['', 'pilotage', 'it']), 'ordre' => $pick(['', '1', '2', 'abc', '3']),
            'actif' => $pick(['', '1', '0']), 'vision' => $pick(['', '', '3', '0', 'agent', 'chef_service', 'inconnu', '99']), 'nom' => $pick(['', '', 'Nom perso']),
        ];
    }
}
$vis = ['', '0', '3', '10', '11', '99', 'agent', 'Chef de service', 'zzz', ' 4 '];
$listes = ['', 'agent', 'agent,chef_service', 'Secrétaire; conducteur ;', ',,'];
$configs = [
    ['defs' => []],
    ['defs' => [
        ['id' => 'agent', 'libelle' => 'Agent', 'niveau_max' => 2, 'interdits' => ['Admin', 'rh']],
        ['id' => 'stagiaire', 'libelle' => 'S', 'niveau_max' => 1, 'interdits' => []],
        ['id' => 'secretariat', 'libelle' => 'Sec', 'niveau_max' => 0, 'interdits' => []],
        ['id' => 'prestataire', 'libelle' => 'P', 'niveau_max' => 0, 'interdits' => ['securite']],
    ]],
];
$cas = ['roles' => $roles, 'visions' => $vis, 'listes' => $listes, 'configs' => $configs, 'utilisateurs' => $utilisateurs, 'droits_role' => $droits,
    'exceptions' => $exceptions, 'modules' => $catalogue, 'applications' => $apps];
$fichier = tempnam(sys_get_temp_dir(), 'droits');
file_put_contents($fichier, json_encode($cas));
$ref = json_decode((string) shell_exec('node ' . escapeshellarg(__DIR__ . '/droits_ref.js') . ' ' . escapeshellarg($gs) . ' ' . escapeshellarg($fichier)), true);
unlink($fichier);
verifier('Node a répondu', is_array($ref));

$canon = static fn($x) => json_encode($x, JSON_UNESCAPED_UNICODE);
verifier('roleCanon identique sur ' . count($roles) . ' cas', $canon(array_map([Droits::class, 'roleCanon'], $roles)) === $canon($ref['roleCanon']));
verifier('visionDe identique', $canon(array_map([Droits::class, 'visionDe'], $vis)) === $canon($ref['visionDe']));
verifier('rolesDe identique', $canon(array_map([Droits::class, 'rolesDe'], $listes)) === $canon($ref['rolesDe']));
foreach ($configs as $n => $cfg) {
    Droits::configurer($cfg['defs']);
    $res = [];
    $menus = [];
    foreach ($utilisateurs as $u) {
        $a = Droits::resolve($u, $droits, $exceptions);
        $res[] = $a;
        $menus[] = Droits::menu($a, $catalogue, $apps, $u['role']);
    }
    // PHP rend [] pour « aucun accès » là où JSON de Node donne {} : on compare sous forme d'objets.
    $nor = static fn($l) => json_encode(array_map(static fn($x) => (object) $x, $l));
    $r2 = array_map(static fn($x) => (object) $x, $ref['configs'][$n]['resolve']);
    verifier("resolve identique (configuration $n, " . count($utilisateurs) . ' personnes)', $nor($res) === json_encode($r2), $nor($res) . ' / ' . json_encode($r2));
    verifier("menu identique (configuration $n)", $canon($menus) === $canon($ref['configs'][$n]['menu']));
}
$total = 0;
Droits::configurer([]);
foreach ($utilisateurs as $u) {
    $total += count(Droits::menu(Droits::resolve($u, $droits, $exceptions), $catalogue, $apps, $u['role']));
}
verifier('le jeu de données donne de vrais menus (pas un test à vide)', $total > 10, (string) $total);
terminer();
