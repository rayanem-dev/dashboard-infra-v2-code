<?php
declare(strict_types=1);

namespace Ohub;

/** Connexion MySQL (PDO). Une seule par requête. Les tests y injectent une base SQLite. */
final class Db
{
    private static ?\PDO $pdo = null;

    public static function definir(?\PDO $pdo): void
    {
        self::$pdo = $pdo;
    }

    public static function pdo(): \PDO
    {
        if (self::$pdo === null) {
            $hote = (string) Config::get('db.hote', 'localhost');
            $port = (int) Config::get('db.port', 3306);
            $nom = (string) Config::get('db.nom', '');
            try {
                self::$pdo = new \PDO(
                    sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $hote, $port, $nom),
                    (string) Config::get('db.utilisateur', ''),
                    (string) Config::get('db.mot_de_passe', ''),
                    [
                        \PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION,
                        \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_ASSOC,
                        \PDO::ATTR_EMULATE_PREPARES => false,
                    ]
                );
            } catch (\PDOException $e) {
                // Jamais le mot de passe ni le détail dans la réponse : seulement dans le journal d'erreurs du serveur.
                error_log('O-Hub : connexion MySQL impossible : ' . $e->getMessage());
                throw new Erreur('Service momentanément indisponible.', 'BASE');
            }
        }
        return self::$pdo;
    }
}
