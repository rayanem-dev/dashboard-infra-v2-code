<?php
declare(strict_types=1);

/**
 * Test de l'outil d'import sur une base SQLite temporaire (pas besoin de MySQL).
 * Lancer : php ohub/tests/importer_test.php
 */
require __DIR__ . '/../outils/importer.php';

$echecs = 0;
function verifier(string $nom, bool $ok, string $detail = ''): void
{
    global $echecs;
    echo ($ok ? "  ok   " : "  ÉCHEC ") . $nom . ($ok ? '' : " — $detail") . "\n";
    if (!$ok) {
        $echecs++;
    }
}

$schemaChemin = __DIR__ . '/../sql/schema.sql';
$schema = lireSchema($schemaChemin);

echo "Schéma\n";
verifier('21 tables lues', count($schema) === 21, (string) count($schema));
verifier('utilisateurs : clé = email, uid unique', $schema['utilisateurs']['cle'] === ['email'] && $schema['utilisateurs']['uniques'] === [['uid']]);
verifier('droits_role : clé composée', $schema['droits_role']['cle'] === ['role', 'module']);
verifier('applications : id auto-incrémenté', $schema['applications']['auto'] === 'id');
verifier('journal.date est DATETIME', $schema['journal']['colonnes']['date'] === 'DATETIME');
verifier('chaque onglet de la passerelle a sa table', count(array_unique(array_values(ONGLETS_VERS_TABLES))) === 19 && !array_diff(array_values(ONGLETS_VERS_TABLES), array_keys($schema)));

// Base SQLite construite à partir du schéma lui-même.
$pdo = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
foreach ($schema as $nom => $def) {
    $cols = [];
    foreach ($def['colonnes'] as $c => $type) {
        if ($c === $def['auto']) {
            $cols[] = "`$c` INTEGER PRIMARY KEY AUTOINCREMENT";
        } else {
            $cols[] = "`$c` " . (in_array($type, ['INT', 'BIGINT'], true) ? 'INTEGER' : 'TEXT');
        }
    }
    if ($def['cle'] && !$def['auto']) {
        $cols[] = 'PRIMARY KEY (' . implode(',', array_map(fn($c) => "`$c`", $def['cle'])) . ')';
    }
    $pdo->exec("CREATE TABLE `$nom` (" . implode(',', $cols) . ')');
    foreach ($def['uniques'] as $i => $u) {
        $pdo->exec("CREATE UNIQUE INDEX `u_{$nom}_$i` ON `$nom` (" . implode(',', array_map(fn($c) => "`$c`", $u)) . ')');
    }
}
$compte = fn(string $t): int => (int) $pdo->query("SELECT COUNT(*) FROM `$t`")->fetchColumn();

// Fichiers CSV de test.
$dossier = sys_get_temp_dir() . '/ohub_test_' . bin2hex(random_bytes(4));
mkdir($dossier);
file_put_contents("$dossier/Gateway_DB - Utilisateurs.csv", "\xEF\xBB\xBF" .
    "uid,email,matricule,nom,service,role,actif,colonne_en_trop\n" .
    "u1,Alice@Exemple.DZ,0012,Alice A,INFRA,agent,1,x\n" .
    "u2,bob@exemple.dz,0007,\"Bob \"\"le grand\"\"\nB\",INFRA,chef_service,0,x\n" .
    ",,,,,,,\n" .
    "u9,,0001,Sans Email,INFRA,agent,1,x\n" .
    "u3,ALICE@exemple.dz,0012,Alice A (doublon),INFRA,agent,1,x\n");
file_put_contents("$dossier/Modules.csv", "id;titre;icone;ordre;actif\ncpm;Cellule Passation Marché;📑;2,0;1\npilotage;Pilotage;📊;;1\n");
file_put_contents("$dossier/Gateway_DB - Journal.csv", "date,action,email,detail\n05/11/2026 14:32:10,connexion,alice@exemple.dz,ok\n2026-11-06T08:00:00.000Z,deconnexion,alice@exemple.dz,\nn'importe quoi,test,x,y\n");
file_put_contents("$dossier/Applications.csv", "module,titre,niveau_min\ncpm,Suivi CPM,1\ncpm,Vivier,2\n");
file_put_contents("$dossier/Gateway_Secrets - Identifiants.csv", "email,sel,empreinte,sel_code,empreinte_code,code_expire,doit_changer\nalice@exemple.dz,SEL,EMPREINTE,,,,1\n");
file_put_contents("$dossier/Autre chose.csv", "a,b\n1,2\n");
file_put_contents("$dossier/Profils.csv", "email,nom_affiche\nz@x.dz,Premier\nz@x.dz,Dernier\ny@x.dz,Seul\n");
file_put_contents("$dossier/Parametres.csv", "cle,valeur,maj_par,maj_le\nemail.suspendu,non,secretariat,2026-11-01\n");

$opts = ['dossier' => $dossier, 'schema' => $schemaChemin, 'appliquer' => false, 'tables' => [], 'ignorer_erreurs' => false];

echo "\nSimulation\n";
$r = executerImport($opts, $pdo);
verifier('rien n\'est écrit', $compte('utilisateurs') === 0 && $compte('modules') === 0 && $compte('journal') === 0);
verifier('utilisateurs : 5 lignes lues (la ligne vide est comptée)', $r['utilisateurs']['lignes_csv'] === 5, json_encode($r['utilisateurs']));
verifier('utilisateurs : ligne vide, ligne sans e-mail et doublon repérés',
    $r['utilisateurs']['vides'] === 1 && $r['utilisateurs']['sans_cle'] === 1 && $r['utilisateurs']['doublons'] === 1,
    json_encode($r['utilisateurs']));
verifier('utilisateurs : colonne en trop signalée', $r['utilisateurs']['colonnes_inconnues'] === ['colonne_en_trop']);
verifier('fichier non reconnu signalé', isset($r['(ignoré) Autre chose.csv']));

echo "\nImport\n";
$opts['appliquer'] = true;
$r = executerImport($opts, $pdo);
verifier('utilisateurs : 2 personnes (Alice dédoublonnée, e-mail en minuscules)', $compte('utilisateurs') === 2, (string) $compte('utilisateurs'));
$alice = $pdo->query("SELECT * FROM utilisateurs WHERE email='alice@exemple.dz'")->fetch(PDO::FETCH_ASSOC);
verifier('doublon : la première ligne est conservée (comme la passerelle)', ($alice['nom'] ?? '') === 'Alice A', json_encode($alice));
verifier('matricule « 0012 » garde son zéro', ($alice['matricule'] ?? '') === '0012');
$bob = $pdo->query("SELECT nom, actif FROM utilisateurs WHERE email='bob@exemple.dz'")->fetch(PDO::FETCH_ASSOC);
verifier('cellule sur plusieurs lignes et guillemets conservés', ($bob['nom'] ?? '') === "Bob \"le grand\"\nB", json_encode($bob));
verifier('actif « 0 » conservé tel quel', ($bob['actif'] ?? '') === '0');
verifier('séparateur « ; » détecté, entier « 2,0 » → 2, vide → 0',
    (int) $pdo->query("SELECT ordre FROM modules WHERE id='cpm'")->fetchColumn() === 2 && (int) $pdo->query("SELECT ordre FROM modules WHERE id='pilotage'")->fetchColumn() === 0);
verifier('journal : date française convertie', $pdo->query("SELECT MIN(date) FROM journal WHERE action='connexion'")->fetchColumn() === '2026-11-05 14:32:10');
verifier('journal : date ISO convertie', $pdo->query("SELECT date FROM journal WHERE action='deconnexion'")->fetchColumn() === '2026-11-06 08:00:00');
verifier('journal : date illisible comptée', $r['journal']['dates_illisibles'] === 1 && $compte('journal') === 3);
verifier('identifiants importés (nom de fichier Google reconnu)', $compte('identifiants') === 1);
verifier('applications : 2 lignes, id attribués', $compte('applications') === 2);
verifier('profils : pour une adresse en double, la DERNIÈRE ligne est lue (comme la passerelle)',
    $compte('profils') === 2 && $pdo->query("SELECT nom_affiche FROM profils WHERE email='z@x.dz'")->fetchColumn() === 'Dernier' && $r['profils']['doublons'] === 1);
verifier('parametres importés', $pdo->query("SELECT valeur FROM parametres WHERE cle='email.suspendu'")->fetchColumn() === 'non');

echo "\nRelance (instantané : pas de doublons)\n";
executerImport($opts, $pdo);
verifier('applications toujours 2 après une 2e importation', $compte('applications') === 2, (string) $compte('applications'));
verifier('journal toujours 3', $compte('journal') === 3);
verifier('utilisateurs toujours 2', $compte('utilisateurs') === 2);

echo "\nLigne refusée : la table garde son contenu précédent\n";
file_put_contents("$dossier/Gateway_DB - Utilisateurs.csv",
    "uid,email,nom\nu1,carole@exemple.dz,Carole\nu1,david@exemple.dz,David (même uid : refusé)\n");
$r = executerImport($opts + [], $pdo);
verifier('erreur signalée sans recopier la valeur', count($r['utilisateurs']['erreurs']) === 1 && !str_contains(json_encode($r['utilisateurs']), 'david@'), json_encode($r['utilisateurs']['erreurs']));
verifier('table non validée', $r['utilisateurs']['validee'] === false);
verifier('contenu précédent intact (Alice et Bob)', $compte('utilisateurs') === 2 && (int) $pdo->query("SELECT COUNT(*) FROM utilisateurs WHERE email='carole@exemple.dz'")->fetchColumn() === 0);
$ig = executerImport(['ignorer_erreurs' => true] + $opts, $pdo);
verifier('--ignorer-erreurs : la table est validée avec les lignes valides', $ig['utilisateurs']['validee'] === true && $compte('utilisateurs') === 1);

echo "\nLimiter à certaines tables\n";
$pdo->exec('DELETE FROM modules');
executerImport(['tables' => ['modules']] + $opts, $pdo);
verifier('seule la table demandée est importée', $compte('modules') === 2);

echo "\nClé absente du CSV\n";
file_put_contents("$dossier/Roles.csv", "libelle,niveau_max\nAgent,2\n");
$r = executerImport(['tables' => ['roles']] + $opts, $pdo);
verifier('refus net avec message clair', $r['roles']['erreurs'] !== [] && $compte('roles') === 0, json_encode($r['roles']['erreurs']));

// Nettoyage.
array_map('unlink', glob("$dossier/*"));
rmdir($dossier);

echo "\n" . ($echecs === 0 ? "Tous les tests passent.\n" : "$echecs échec(s).\n");
exit($echecs === 0 ? 0 : 1);
