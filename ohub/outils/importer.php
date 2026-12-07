<?php
declare(strict_types=1);

/**
 * O-Hub — import d'un instantané des onglets Google Sheets (exportés en CSV) vers MySQL.
 *
 * Usage (en SSH, depuis le dossier ohub/) :
 *   php outils/importer.php --dossier=/chemin/vers/csv                 simulation : lit, vérifie, n'écrit RIEN
 *   php outils/importer.php --dossier=/chemin/vers/csv --appliquer     écrit dans MySQL
 *   options : --table=utilisateurs,modules   limiter à certaines tables
 *             --ignorer-erreurs              valider une table même si certaines lignes sont refusées
 *             --config=/chemin/config.php    (défaut : ohub/config.local.php)
 *
 * Règles de sécurité :
 *  - Les Sheets ne sont jamais touchés : l'outil lit seulement des fichiers CSV.
 *  - Par défaut c'est une SIMULATION. Il faut --appliquer pour écrire.
 *  - Chaque table est remplacée en bloc (instantané) dans une transaction : si une ligne est refusée, la table
 *    garde son contenu précédent (sauf --ignorer-erreurs). Les tables « sessions » et « tentatives » ne sont jamais touchées.
 *  - Aucune valeur n'est affichée (ni mot de passe, ni empreinte) : seulement des compteurs.
 *  - Les fichiers CSV contiennent des données personnelles et des empreintes : à SUPPRIMER du serveur après l'import.
 *  - Ne s'exécute qu'en ligne de commande, jamais depuis le web.
 */

/** Nom de l'onglet (ou du fichier CSV) → table MySQL. */
const ONGLETS_VERS_TABLES = [
    'Utilisateurs'    => 'utilisateurs',
    'Modules'         => 'modules',
    'Applications'    => 'applications',
    'Rubriques'       => 'rubriques',
    'Parametres'      => 'parametres',
    'Roles'           => 'roles',
    'DroitsRole'      => 'droits_role',
    'Exceptions'      => 'exceptions',
    'Rotations'       => 'rotations',
    'Chantiers'       => 'chantiers',
    'Rapports'        => 'rapports',
    'Modifications'   => 'modifications',
    'Affectations'    => 'affectations',
    'VisAVis'         => 'vis_a_vis',
    'TaillesEPI'      => 'tailles_epi',
    'Profils'         => 'profils',
    'DemandesAcces'   => 'demandes_acces',
    'Journal'         => 'journal',
    'Identifiants'    => 'identifiants',   // onglet de Gateway_Secrets (empreintes des mots de passe)
];

/**
 * Quelle ligne garder quand une clé est en double dans un onglet ? « premier » par défaut : la passerelle lit la première ligne trouvée.
 * Exception vérifiée dans le code : pour « Profils », la lecture (profilsParEmail_) garde la DERNIÈRE ligne d'une adresse.
 */
const POLITIQUE_DOUBLONS = ['profils' => 'dernier'];

/** Colonnes d'adresse e-mail mises en minuscules (l'application compare toujours en minuscules). */
const COLONNES_EMAIL = ['email', 'auteur_email'];

/**
 * Lit schema.sql et en déduit, pour chaque table : colonnes (nom => type), clé primaire, colonne auto-incrémentée, clés uniques.
 * Le schéma reste la seule source de vérité : l'import ne peut pas diverger des tables.
 */
function lireSchema(string $chemin): array
{
    $sql = file_get_contents($chemin);
    if ($sql === false) {
        throw new RuntimeException("Schéma illisible : $chemin");
    }
    $tables = [];
    $blocs = preg_split('/CREATE TABLE IF NOT EXISTS\s+/i', $sql);
    array_shift($blocs);
    foreach ($blocs as $bloc) {
        if (!preg_match('/^(\w+)\s*\(/', $bloc, $m)) {
            continue;
        }
        $nom = $m[1];
        $fin = stripos($bloc, ') ENGINE');
        $corps = substr($bloc, strlen($m[0]), $fin === false ? null : $fin - strlen($m[0]));
        $def = ['colonnes' => [], 'cle' => [], 'auto' => null, 'uniques' => []];
        foreach (explode("\n", $corps) as $ligne) {
            $ligne = preg_replace('/\s--.*$/', '', $ligne);
            $ligne = trim($ligne);
            if ($ligne === '') {
                continue;
            }
            if (preg_match('/^PRIMARY KEY\s*\(([^)]+)\)/i', $ligne, $k)) {
                $def['cle'] = array_map('trim', explode(',', $k[1]));
            } elseif (preg_match('/^UNIQUE KEY\s+\w+\s*\(([^)]+)\)/i', $ligne, $k)) {
                $def['uniques'][] = array_map('trim', explode(',', $k[1]));
            } elseif (preg_match('/^KEY\s/i', $ligne)) {
                continue;
            } elseif (preg_match('/^(\w+)\s+(VARCHAR\(\d+\)|CHAR\(\d+\)|BIGINT|INT|MEDIUMTEXT|TEXT|DATETIME|ENUM\([^)]*\))(.*)$/i', $ligne, $c)) {
                $def['colonnes'][$c[1]] = strtoupper(preg_replace('/\(.*/', '', $c[2]));
                if (stripos($c[3], 'AUTO_INCREMENT') !== false) {
                    $def['auto'] = $c[1];
                }
            }
        }
        $tables[$nom] = $def;
    }
    return $tables;
}

/** Nom de table pour un fichier CSV, ou null s'il n'est pas reconnu. Accepte « Utilisateurs.csv » et « Gateway_DB - Utilisateurs.csv » (nom de téléchargement de Google Sheets). */
function tablePourFichier(string $nomFichier): ?string
{
    $base = preg_replace('/\.csv$/i', '', basename($nomFichier));
    if (str_contains($base, ' - ')) {
        $base = trim(substr($base, strrpos($base, ' - ') + 3));
    }
    foreach (ONGLETS_VERS_TABLES as $onglet => $table) {
        if (strcasecmp($onglet, $base) === 0 || strcasecmp($table, $base) === 0) {
            return $table;
        }
    }
    return null;
}

/** Lit un CSV : détecte le séparateur (virgule, point-virgule, tabulation), retire le BOM, convertit le Windows-1252 en UTF-8. @return array{0: string[], 1: array<int, string[]>} */
function lireCsv(string $chemin): array
{
    $texte = file_get_contents($chemin);
    if ($texte === false) {
        throw new RuntimeException("CSV illisible : $chemin");
    }
    if (str_starts_with($texte, "\xEF\xBB\xBF")) {
        $texte = substr($texte, 3);
    }
    if (!mb_check_encoding($texte, 'UTF-8')) {
        $texte = mb_convert_encoding($texte, 'UTF-8', 'Windows-1252');
    }
    $premiere = strtok($texte, "\n") ?: '';
    $comptes = [',' => substr_count($premiere, ','), ';' => substr_count($premiere, ';'), "\t" => substr_count($premiere, "\t")];
    arsort($comptes);
    $sep = (string) array_key_first($comptes);

    $flux = fopen('php://memory', 'r+');
    fwrite($flux, $texte);
    rewind($flux);
    $lignes = [];
    while (($l = fgetcsv($flux, 0, $sep, '"', '')) !== false) {
        $lignes[] = array_map(static fn($v) => (string) $v, $l);
    }
    fclose($flux);
    if (!$lignes) {
        return [[], []];
    }
    $entetes = array_map('trim', array_shift($lignes));
    return [$entetes, $lignes];
}

/** Date de Sheets (ISO, jj/mm/aaaa hh:mm:ss, ou « 2026-11-05T14:32:10.000Z ») → « Y-m-d H:i:s », ou null si illisible. */
function analyserDate(string $v): ?string
{
    $v = trim($v);
    if ($v === '') {
        return null;
    }
    if (preg_match('#^(\d{1,2})/(\d{1,2})/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$#', $v, $m)) {
        return sprintf('%04d-%02d-%02d %02d:%02d:%02d', (int) $m[3], (int) $m[2], (int) $m[1], (int) ($m[4] ?? 0), (int) ($m[5] ?? 0), (int) ($m[6] ?? 0));
    }
    try {
        $d = new DateTimeImmutable($v);
        return $d->format('Y-m-d H:i:s');
    } catch (Throwable) {
        return null;
    }
}

/**
 * Transforme les lignes d'un CSV en lignes prêtes à insérer. Fonction pure (aucun accès base).
 * @return array{lignes: array<int, array<string, mixed>>, rapport: array<string, mixed>}
 */
function preparerTable(string $table, array $def, array $entetes, array $lignesCsv): array
{
    $colonnes = $def['colonnes'];
    $connues = array_values(array_filter($entetes, static fn($e) => $e !== '' && isset($colonnes[$e])));
    $inconnues = array_values(array_filter($entetes, static fn($e) => $e !== '' && !isset($colonnes[$e])));
    $absentes = array_values(array_filter(array_keys($colonnes), static fn($c) => !in_array($c, $entetes, true) && $c !== $def['auto'] && $c !== 'pos'));
    $rapport = [
        'lignes_csv' => count($lignesCsv), 'preparees' => 0, 'vides' => 0, 'sans_cle' => 0, 'doublons' => 0,
        'dates_illisibles' => 0, 'colonnes_inconnues' => $inconnues, 'colonnes_absentes' => $absentes, 'erreurs' => [],
    ];
    $cleManquante = array_values(array_diff($def['cle'], $entetes, [(string) $def['auto']]));
    if ($cleManquante) {
        $rapport['erreurs'][] = 'Colonne(s) de clé absente(s) du CSV : ' . implode(', ', $cleManquante);
        return ['lignes' => [], 'rapport' => $rapport];
    }
    $index = array_flip($entetes);
    $vues = [];
    $sortie = [];
    foreach ($lignesCsv as $ligne) {
        if (trim(implode('', $ligne)) === '') {
            $rapport['vides']++;
            continue;
        }
        $row = [];
        foreach ($connues as $col) {
            $v = $ligne[$index[$col]] ?? '';
            $type = $colonnes[$col];
            if (in_array($col, COLONNES_EMAIL, true)) {
                $v = strtolower(trim($v));
            }
            if ($type === 'INT' || $type === 'BIGINT') {
                $v = trim($v) === '' ? 0 : (int) round((float) str_replace(',', '.', trim($v)));
            } elseif ($type === 'DATETIME') {
                $d = analyserDate($v);
                if ($d === null) {
                    $rapport['dates_illisibles']++;
                    $d = '1970-01-01 00:00:00';
                }
                $v = $d;
            }
            $row[$col] = $v;
        }
        if (isset($colonnes['pos']) && !isset($row['pos'])) {
            $row['pos'] = count($sortie);   // rang dans l'onglet : départage les ordres égaux comme l'ordre des lignes du Sheet
        }
        $cle = [];
        foreach ($def['cle'] as $c) {
            $cle[] = (string) ($row[$c] ?? '');
        }
        if ($def['cle'] && in_array('', $cle, true) && $def['cle'] !== [$def['auto']]) {
            $rapport['sans_cle']++;
            continue;
        }
        // Doublon de clé : la PREMIÈRE ligne est conservée. C'est le comportement de la passerelle, qui lit toujours
        // la première ligne trouvée pour une adresse (les lignes suivantes ne sont jamais lues ni mises à jour).
        if ($def['cle'] && !$def['auto']) {
            $k = implode("\x1F", $cle);
            if (isset($vues[$k])) {
                $rapport['doublons']++;
                if ((POLITIQUE_DOUBLONS[$table] ?? 'premier') === 'dernier') {
                    if (isset($row['pos'])) {
                        $row['pos'] = $sortie[$vues[$k]]['pos'];
                    }
                    $sortie[$vues[$k]] = $row;   // la ligne suivante remplace la précédente, à sa place
                }
                continue;
            }
            $vues[$k] = count($sortie);
        }
        $sortie[] = $row;
    }
    $rapport['preparees'] = count($sortie);
    return ['lignes' => $sortie, 'rapport' => $rapport];
}

/**
 * Remplace le contenu d'une table par les lignes préparées, dans une transaction.
 * @return array{ecrites: int, erreurs: string[], validee: bool}
 */
function ecrireTable(PDO $pdo, string $table, array $lignes, bool $ignorerErreurs): array
{
    $erreurs = [];
    $ecrites = 0;
    $pdo->beginTransaction();
    try {
        $pdo->exec('DELETE FROM `' . $table . '`');
        $prep = [];
        foreach ($lignes as $i => $row) {
            $cols = array_keys($row);
            $cle = implode(',', $cols);
            if (!isset($prep[$cle])) {
                $prep[$cle] = $pdo->prepare(
                    // INSERT et non REPLACE : sur MySQL, REPLACE supprimerait en silence une ligne en conflit sur une clé unique (ex. deux « uid » identiques).
                    'INSERT INTO `' . $table . '` ('. implode(',', array_map(static fn($c) => '`' . $c . '`', $cols)) . ') VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')'
                );
            }
            try {
                $prep[$cle]->execute(array_values($row));
                $ecrites++;
            } catch (PDOException $e) {
                // On ne recopie jamais la valeur fautive (elle peut être confidentielle) : seulement le numéro de ligne et la cause.
                $erreurs[] = 'ligne ' . ($i + 2) . ' : ' . preg_replace('/\s+/', ' ', substr($e->getMessage(), 0, 160));
            }
        }
        if ($erreurs && !$ignorerErreurs) {
            $pdo->rollBack();
            return ['ecrites' => 0, 'erreurs' => $erreurs, 'validee' => false];
        }
        $pdo->commit();
        return ['ecrites' => $ecrites, 'erreurs' => $erreurs, 'validee' => true];
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        return ['ecrites' => 0, 'erreurs' => ['table : ' . substr($e->getMessage(), 0, 160)], 'validee' => false];
    }
}

/**
 * Importe tous les CSV reconnus d'un dossier.
 * @param array{dossier: string, schema: string, appliquer: bool, tables: string[], ignorer_erreurs: bool} $opts
 * @return array<string, array<string, mixed>>  rapport par table
 */
function executerImport(array $opts, ?PDO $pdo): array
{
    $schema = lireSchema($opts['schema']);
    $fichiers = glob(rtrim($opts['dossier'], '/\\') . '/*.csv') ?: [];
    sort($fichiers);
    $rapports = [];
    foreach ($fichiers as $f) {
        $table = tablePourFichier($f);
        if ($table === null) {
            $rapports['(ignoré) ' . basename($f)] = ['erreurs' => [], 'note' => 'nom de fichier non reconnu'];
            continue;
        }
        if ($opts['tables'] && !in_array($table, $opts['tables'], true)) {
            continue;
        }
        if (!isset($schema[$table])) {
            $rapports[$table] = ['erreurs' => ["table absente du schéma"]];
            continue;
        }
        [$entetes, $lignesCsv] = lireCsv($f);
        $p = preparerTable($table, $schema[$table], $entetes, $lignesCsv);
        $r = $p['rapport'];
        $r['fichier'] = basename($f);
        $r['ecrites'] = null;
        $r['validee'] = null;
        if ($opts['appliquer'] && $pdo !== null && !$r['erreurs']) {
            $w = ecrireTable($pdo, $table, $p['lignes'], $opts['ignorer_erreurs']);
            $r['ecrites'] = $w['ecrites'];
            $r['validee'] = $w['validee'];
            $r['erreurs'] = array_merge($r['erreurs'], $w['erreurs']);
        }
        $rapports[$table] = $r;
    }
    return $rapports;
}

function connecter(array $config): PDO
{
    $d = $config['db'] ?? [];
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $d['hote'] ?? 'localhost', (int) ($d['port'] ?? 3306), $d['nom'] ?? '');
    return new PDO($dsn, (string) ($d['utilisateur'] ?? ''), (string) ($d['mot_de_passe'] ?? ''), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
}

function afficherRapport(array $rapports, bool $appliquer): int
{
    $echec = false;
    echo ($appliquer ? "IMPORT APPLIQUÉ" : "SIMULATION (rien n'est écrit — ajoutez --appliquer pour importer)") . "\n\n";
    printf("%-18s %7s %9s %7s %8s  %s\n", 'table', 'lignes', 'préparées', 'écrites', 'validée', 'remarques');
    foreach ($rapports as $nom => $r) {
        if (isset($r['note'])) {
            printf("%-18s %s\n", $nom, $r['note']);
            continue;
        }
        $rem = [];
        foreach (['vides' => 'vides', 'sans_cle' => 'sans clé', 'doublons' => 'doublons (voir règle)', 'dates_illisibles' => 'dates illisibles'] as $k => $lib) {
            if (!empty($r[$k])) {
                $rem[] = "{$r[$k]} $lib";
            }
        }
        if (!empty($r['colonnes_inconnues'])) {
            $rem[] = 'colonnes ignorées : ' . implode(',', $r['colonnes_inconnues']);
        }
        if (!empty($r['colonnes_absentes'])) {
            $rem[] = 'colonnes absentes du CSV (valeur par défaut) : ' . implode(',', $r['colonnes_absentes']);
        }
        printf("%-18s %7s %9s %7s %8s  %s\n", $nom, $r['lignes_csv'] ?? '-', $r['preparees'] ?? '-', $r['ecrites'] ?? '-',
            $r['validee'] === null ? '-' : ($r['validee'] ? 'oui' : 'NON'), implode(' ; ', $rem));
        foreach (array_slice($r['erreurs'] ?? [], 0, 10) as $e) {
            echo "    ERREUR $e\n";
            $echec = true;
        }
        if (count($r['erreurs'] ?? []) > 10) {
            echo '    … ' . (count($r['erreurs']) - 10) . " autres erreurs\n";
        }
    }
    if ($appliquer) {
        echo "\nPensez à SUPPRIMER les fichiers CSV du serveur (données personnelles et empreintes).\n";
    }
    return $echec ? 1 : 0;
}

if (PHP_SAPI === 'cli' && isset($argv[0]) && realpath($argv[0]) === __FILE__) {
    $opts = ['dossier' => '', 'schema' => __DIR__ . '/../sql/schema.sql', 'appliquer' => false, 'tables' => [], 'ignorer_erreurs' => false];
    $configChemin = __DIR__ . '/../config.local.php';
    foreach (array_slice($argv, 1) as $a) {
        if ($a === '--appliquer') {
            $opts['appliquer'] = true;
        } elseif ($a === '--ignorer-erreurs') {
            $opts['ignorer_erreurs'] = true;
        } elseif (str_starts_with($a, '--dossier=')) {
            $opts['dossier'] = substr($a, 10);
        } elseif (str_starts_with($a, '--table=')) {
            $opts['tables'] = array_filter(array_map('trim', explode(',', substr($a, 8))));
        } elseif (str_starts_with($a, '--config=')) {
            $configChemin = substr($a, 9);
        } elseif (str_starts_with($a, '--schema=')) {
            $opts['schema'] = substr($a, 9);
        } else {
            fwrite(STDERR, "Option inconnue : $a\n");
            exit(2);
        }
    }
    if ($opts['dossier'] === '' || !is_dir($opts['dossier'])) {
        fwrite(STDERR, "Indiquez le dossier des CSV : --dossier=/chemin\n");
        exit(2);
    }
    $pdo = null;
    if ($opts['appliquer']) {
        if (!is_file($configChemin)) {
            fwrite(STDERR, "Configuration introuvable : $configChemin (copiez config.exemple.php en config.local.php et remplissez-le)\n");
            exit(2);
        }
        try {
            $pdo = connecter(require $configChemin);
        } catch (Throwable $e) {
            fwrite(STDERR, 'Connexion MySQL impossible : ' . $e->getMessage() . "\n");
            exit(2);
        }
    }
    exit(afficherRapport(executerImport($opts, $pdo), $opts['appliquer']));
}
