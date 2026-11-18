<?php
declare(strict_types=1);

namespace Portail\Core;

/** Lit .env (format simple clé=valeur) une seule fois et expose les réglages comme Script Properties côté Apps Script. */
final class Config
{
    private static ?array $valeurs = null;

    public static function charger(?string $chemin = null): void
    {
        if (self::$valeurs !== null) {
            return;
        }
        $chemin ??= dirname(__DIR__, 2) . '/.env';
        $valeurs = [];
        if (is_file($chemin)) {
            foreach (file($chemin, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $ligne) {
                $ligne = trim($ligne);
                if ($ligne === '' || $ligne[0] === '#' || !str_contains($ligne, '=')) {
                    continue;
                }
                [$cle, $valeur] = explode('=', $ligne, 2);
                $valeurs[trim($cle)] = trim($valeur);
            }
        }
        foreach ($valeurs as $cle => $valeur) {
            if (getenv($cle) === false) {
                putenv("$cle=$valeur");
            }
        }
        self::$valeurs = $valeurs;
    }

    public static function get(string $cle, ?string $defaut = null): ?string
    {
        self::charger();
        $v = getenv($cle);
        return $v === false || $v === '' ? ($defaut ?? (self::$valeurs[$cle] ?? $defaut)) : $v;
    }
}
