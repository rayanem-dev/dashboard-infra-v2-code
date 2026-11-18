<?php
declare(strict_types=1);

namespace Portail\Core;

/** Remplace les usages ponctuels de CacheService (script cache) : une valeur texte, une durée de vie en secondes. */
final class Cache
{
    public static function put(string $cle, string $valeur, int $dureeSecondes): void
    {
        $expire = (new \DateTimeImmutable())->modify("+$dureeSecondes seconds")->format('Y-m-d H:i:s');
        Db::pdo()->prepare(
            'INSERT INTO cache_temporaire (cle, valeur, expire_le) VALUES (:c, :v, :x)
             ON DUPLICATE KEY UPDATE valeur = :v2, expire_le = :x2'
        )->execute(['c' => $cle, 'v' => $valeur, 'x' => $expire, 'v2' => $valeur, 'x2' => $expire]);
    }

    public static function get(string $cle): ?string
    {
        $st = Db::pdo()->prepare('SELECT valeur FROM cache_temporaire WHERE cle = :c AND expire_le > NOW()');
        $st->execute(['c' => $cle]);
        $v = $st->fetchColumn();
        return $v === false ? null : (string) $v;
    }

    public static function remove(string $cle): void
    {
        Db::pdo()->prepare('DELETE FROM cache_temporaire WHERE cle = :c')->execute(['c' => $cle]);
    }

    /** Compteur à fenêtre glissante (remplace T_/C_/ECN_) : incrémente et retourne la valeur courante (avant incrément). */
    public static function compteurActuel(string $email, string $type): int
    {
        $st = Db::pdo()->prepare('SELECT valeur FROM compteurs_abus WHERE email = :e AND type = :t AND expire_le > NOW()');
        $st->execute(['e' => $email, 't' => $type]);
        $v = $st->fetchColumn();
        return $v === false ? 0 : (int) $v;
    }

    public static function compteurIncrementer(string $email, string $type, int $dureeSecondes): void
    {
        $expire = (new \DateTimeImmutable())->modify("+$dureeSecondes seconds")->format('Y-m-d H:i:s');
        $actuel = self::compteurActuel($email, $type);
        Db::pdo()->prepare(
            'INSERT INTO compteurs_abus (email, type, valeur, expire_le) VALUES (:e, :t, :v, :x)
             ON DUPLICATE KEY UPDATE valeur = :v2, expire_le = :x2'
        )->execute(['e' => $email, 't' => $type, 'v' => $actuel + 1, 'x' => $expire, 'v2' => $actuel + 1, 'x2' => $expire]);
    }

    public static function compteurRemettre(string $email, string $type): void
    {
        Db::pdo()->prepare('DELETE FROM compteurs_abus WHERE email = :e AND type = :t')->execute(['e' => $email, 't' => $type]);
    }
}
