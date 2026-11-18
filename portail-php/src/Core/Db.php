<?php
declare(strict_types=1);

namespace Portail\Core;

use PDO;

/** Connexion PDO unique (remplace l'accès SpreadsheetApp). */
final class Db
{
    private static ?PDO $pdo = null;

    public static function pdo(): PDO
    {
        if (self::$pdo === null) {
            $host = Config::get('DB_HOST', '127.0.0.1');
            $port = Config::get('DB_PORT', '3306');
            $nom = Config::get('DB_NAME', 'infra_portail');
            $dsn = "mysql:host=$host;port=$port;dbname=$nom;charset=utf8mb4";
            self::$pdo = new PDO($dsn, Config::get('DB_USER', 'infra'), Config::get('DB_PASS', ''), [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);
        }
        return self::$pdo;
    }

    /** Pour les tests : permet de brancher une autre connexion (ex. SQLite en mémoire). */
    public static function definir(PDO $pdo): void
    {
        self::$pdo = $pdo;
    }

    public static function reinitialiser(): void
    {
        self::$pdo = null;
    }
}
