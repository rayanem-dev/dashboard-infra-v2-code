<?php
declare(strict_types=1);

namespace Portail\Core;

/**
 * Port fidèle du sous-ensemble d'apps-script/gateway/Annuaire.gs utilisé par Auth : nettoyage et validation
 * d'adresse e-mail, nom à afficher (jamais un numéro), date ISO. Le reste d'Annuaire.gs (synchronisation
 * BDDORGA) ne s'applique plus ici : voir MIGRATION.md.
 */
final class Annuaire
{
    private const EMAIL = '/^[^\s@]+@[^\s@]+\.[^\s@]+$/';
    private const INVISIBLES = "/[\x{200B}-\x{200F}\x{2060}\x{2028}\x{2029}\x{FEFF}\x{00AD}\x{00A0}\x{202F}\x{3000}]/u";
    private const DOMAINES = ['gmail.com', 'hotmail.com', 'hotmail.fr', 'yahoo.fr', 'yahoo.com', 'outlook.com', 'outlook.fr', 'live.fr', 'icloud.com', 'sonatrach.dz'];

    public static function norm(?string $s): string
    {
        $s = (string) $s;
        $s = \Normalizer::normalize($s, \Normalizer::FORM_D) ?: $s;
        $s = preg_replace('/\p{Mn}/u', '', $s) ?? $s;
        $s = mb_strtolower($s);
        $s = preg_replace('/[^a-z0-9]+/', ' ', $s) ?? $s;
        return trim($s);
    }

    private static function t(?string $v): string
    {
        return trim(preg_replace('/\s+/', ' ', (string) $v) ?? '');
    }

    public static function nettoyerEmail(?string $v): string
    {
        $x = (string) $v;
        $x = str_replace("\u{FF20}", '@', $x);
        $x = preg_replace(self::INVISIBLES, '', $x) ?? $x;
        $x = preg_replace('/\s+/', '', $x) ?? $x;
        $x = preg_replace('/^mailto:/i', '', $x) ?? $x;
        $x = preg_replace('/^[<("\'«]+/', '', $x) ?? $x;
        $x = preg_replace('/[>)"\'».,;:]+$/', '', $x) ?? $x;
        return mb_strtolower($x);
    }

    private static function lev(string $a, string $b): int
    {
        $m = strlen($a);
        $n = strlen($b);
        $d = [];
        for ($i = 0; $i <= $m; $i++) {
            $d[$i][0] = $i;
        }
        for ($j = 0; $j <= $n; $j++) {
            $d[0][$j] = $j;
        }
        for ($i = 1; $i <= $m; $i++) {
            for ($j = 1; $j <= $n; $j++) {
                $cout = $a[$i - 1] === $b[$j - 1] ? 0 : 1;
                $d[$i][$j] = min($d[$i - 1][$j] + 1, $d[$i][$j - 1] + 1, $d[$i - 1][$j - 1] + $cout);
            }
        }
        return $d[$m][$n];
    }

    /** @return array{propre:string, valide:bool, problemes:string[], suggestion:string} */
    public static function analyserEmail(?string $v): array
    {
        $brut = (string) $v;
        $propre = self::nettoyerEmail($brut);
        $pb = [];
        if (trim($brut) === '') {
            return ['propre' => '', 'valide' => false, 'problemes' => ['adresse absente'], 'suggestion' => ''];
        }
        if (preg_match(self::INVISIBLES, str_replace(' ', '', $brut))) {
            $pb[] = 'caractères invisibles (espace insécable, caractère de largeur nulle…)';
        }
        if (preg_match('/\s/', trim($brut))) {
            $pb[] = "espace à l'intérieur de l'adresse";
        }
        if ($brut !== trim($brut)) {
            $pb[] = 'espace avant ou après';
        }
        if (preg_match('/[.,;:]$/', trim($brut))) {
            $pb[] = 'ponctuation à la fin';
        }
        if (preg_match('/^mailto:|^[<("\'«]|[>)"\'»]$/i', trim($brut))) {
            $pb[] = "crochets, guillemets ou « mailto: » autour";
        }
        if (preg_match('/[;,]/', $propre)) {
            $pb[] = 'plusieurs adresses ou virgule/point-virgule dans la cellule';
        }
        $parties = explode('@', $propre);
        $valide = (bool) preg_match(self::EMAIL, $propre) && !preg_match('/[;,]/', $propre)
            && (bool) preg_match('/^[\x21-\x7E]+$/', $propre) && count($parties) === 2 && (bool) preg_match('/\.[a-z]{2,}$/', $propre);
        if ($propre !== '' && !$valide) {
            if (count($parties) !== 2) {
                $pb[] = !str_contains($propre, '@') ? 'pas de « @ »' : 'plusieurs « @ »';
            } elseif (!preg_match('/\.[a-z]{2,}$/', $propre)) {
                $pb[] = 'domaine incomplet (ex. « .com » ou « .dz » manquant)';
            } elseif (!preg_match('/^[\x21-\x7E]+$/', $propre)) {
                $pb[] = 'caractères accentués ou non ASCII';
            } else {
                $pb[] = 'format invalide';
            }
        }
        $suggestion = $propre;
        $dom = $parties[1] ?? '';
        if ($dom !== '' && !in_array($dom, self::DOMAINES, true)) {
            $proche = null;
            foreach (self::DOMAINES as $d) {
                if (self::lev($dom, $d) <= 2 && abs(strlen($dom) - strlen($d)) <= 2) {
                    $proche = $d;
                    break;
                }
            }
            if ($proche !== null) {
                $pb[] = "domaine suspect : « $dom » ressemble à « $proche »";
                $suggestion = ($parties[0] ?? '') . '@' . $proche;
            }
        }
        if ($propre !== '' && trim($brut) !== mb_strtolower(trim($brut)) && !$pb) {
            $pb[] = "majuscules (sans gravité : l'adresse est mise en minuscules)";
        }
        return ['propre' => $propre, 'valide' => $valide, 'problemes' => $pb, 'suggestion' => $suggestion];
    }

    public static function ressembleNumero(?string $s): bool
    {
        $brut = (string) $s;
        $d = preg_replace('#[\s.\-_/]#', '', $brut) ?? $brut;
        return (bool) preg_match('/^\d{6,}$/', $d) || (bool) preg_match('/\d{9,}/', $brut);
    }

    public static function depuisEmail(?string $email): string
    {
        $l = explode('@', (string) $email)[0] ?? '';
        $l = preg_replace('/\d+/', ' ', $l) ?? $l;
        $l = preg_replace('/[._\-+]+/', ' ', $l) ?? $l;
        $l = trim(preg_replace('/\s+/', ' ', $l) ?? $l);
        return $l !== '' ? mb_strtoupper($l) : '';
    }

    /** Nom à AFFICHER : jamais un numéro. */
    public static function nomAffichable(?string $nom, ?string $email): string
    {
        $x = self::t($nom);
        if ($x !== '' && !self::ressembleNumero($x)) {
            return $x;
        }
        return self::depuisEmail($email) ?: '(nom à compléter)';
    }

    /** Date -> "AAAA-MM-JJ" ; chaîne vide si illisible. Accepte "JJ/MM/AAAA" ou "AAAA-MM-JJ". */
    public static function dateIso(?string $v): string
    {
        if ($v === null || $v === '') {
            return '';
        }
        $s = self::t($v);
        if (preg_match('#^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$#', $s, $a)) {
            [$d, $m, $y] = [(int) $a[1], (int) $a[2], (int) $a[3]];
        } elseif (preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $s, $b)) {
            [$y, $m, $d] = [(int) $b[1], (int) $b[2], (int) $b[3]];
        } else {
            return '';
        }
        if (!checkdate($m, $d, $y) || $y < 1950 || $y > 2100) {
            return '';
        }
        return sprintf('%04d-%02d-%02d', $y, $m, $d);
    }
}
