<?php
declare(strict_types=1);

namespace Ohub;

/**
 * Le temps, au même endroit : testable (on peut le figer) et dans le fuseau de la division (Africa/Algiers, sans heure d'été),
 * comme les dates déjà écrites dans les Sheets.
 */
final class Horloge
{
    private static ?int $fixe = null;

    public static function fixer(?int $timestamp): void
    {
        self::$fixe = $timestamp;
    }

    public static function maintenant(): int
    {
        return self::$fixe ?? time();
    }

    public static function ms(): int
    {
        return self::maintenant() * 1000;
    }

    private static function fuseau(): \DateTimeZone
    {
        try {
            return new \DateTimeZone((string) Config::get('fuseau', 'Africa/Algiers'));
        } catch (\Throwable) {
            return new \DateTimeZone('Africa/Algiers');
        }
    }

    /** « AAAA-MM-JJ hh:mm:ss » dans le fuseau de la division. */
    public static function texte(?int $timestamp = null): string
    {
        return (new \DateTimeImmutable('@' . ($timestamp ?? self::maintenant())))->setTimezone(self::fuseau())->format('Y-m-d H:i:s');
    }

    public static function depuisTexte(string $texte): int
    {
        return (new \DateTimeImmutable($texte, self::fuseau()))->getTimestamp();
    }
}
