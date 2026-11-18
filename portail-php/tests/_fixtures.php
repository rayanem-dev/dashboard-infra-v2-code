<?php
declare(strict_types=1);

use Portail\Core\Db;

/** Assertion qui échoue toujours, même avec zend.assertions désactivé (le réglage par défaut hors CLI de debug). */
function v(bool $condition, string $message = 'assertion échouée'): void
{
    if (!$condition) {
        throw new \RuntimeException($message);
    }
}

/** Vide les tables qui pourraient contenir des restes d'un test précédent. */
function nettoyerTables(): void
{
    foreach (['sessions', 'remember_tokens', 'secrets', 'compteurs_abus', 'cache_temporaire', 'journal', 'utilisateurs', 'parametres', 'droits_role', 'exceptions', 'puits'] as $t) {
        Db::pdo()->exec("DELETE FROM `$t`");
    }
}

function creerUtilisateur(array $champs = []): array
{
    $defaut = [
        'uid' => 'U-' . bin2hex(random_bytes(4)),
        'email' => 'test' . bin2hex(random_bytes(3)) . '@sonatrach.dz',
        'nom' => 'Agent Test', 'service' => 'Infrastructure', 'fonction' => 'Agent', 'role' => 'agent', 'actif' => 1,
    ];
    $u = array_merge($defaut, $champs);
    $cols = implode(', ', array_map(fn ($c) => "`$c`", array_keys($u)));
    $ph = implode(', ', array_map(fn ($c) => ":$c", array_keys($u)));
    Db::pdo()->prepare("INSERT INTO utilisateurs ($cols) VALUES ($ph)")->execute($u);
    return $u;
}
