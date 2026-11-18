<?php
declare(strict_types=1);

namespace Portail\Core;

use Portail\Auth\Droits;

/** Équivalent de chargerRoles_() dans Main.gs/Setup.gs : applique la table « roles » (si elle contient des lignes) sur Droits. */
final class Bootstrap
{
    public static function chargerRoles(): void
    {
        $lignes = Db::pdo()->query('SELECT id, niveau_max, interdits FROM roles')->fetchAll();
        if ($lignes === []) {
            return; // table vide : Droits garde ses définitions d'origine (rolesParDefaut)
        }
        Droits::configurer(array_map(fn ($r) => [
            'id' => $r['id'],
            'niveau_max' => $r['niveau_max'],
            'interdits' => $r['interdits'] !== '' ? explode(',', $r['interdits']) : [],
        ], $lignes));
    }
}
