<?php
declare(strict_types=1);

namespace Ohub;

/**
 * Configuration : fichier config.local.php (créé sur le serveur, hors de Git), ou chemin donné par la variable OHUB_CONFIG.
 * Voir config.exemple.php.
 */
final class Config
{
    private static ?array $donnees = null;

    public static function definir(?array $donnees): void
    {
        self::$donnees = $donnees;
    }

    public static function tout(): array
    {
        if (self::$donnees === null) {
            $chemin = getenv('OHUB_CONFIG') ?: dirname(__DIR__) . '/config.local.php';
            if (!is_file($chemin)) {
                throw new Erreur('Configuration introuvable : créez config.local.php (voir config.exemple.php).', 'CONFIG');
            }
            $c = require $chemin;
            self::$donnees = is_array($c) ? $c : [];
        }
        return self::$donnees;
    }

    /** Lecture par chemin pointé : Config::get('db.hote', 'localhost'). */
    public static function get(string $chemin, mixed $defaut = null): mixed
    {
        $v = self::tout();
        foreach (explode('.', $chemin) as $cle) {
            if (!is_array($v) || !array_key_exists($cle, $v)) {
                return $defaut;
            }
            $v = $v[$cle];
        }
        return $v;
    }
}
