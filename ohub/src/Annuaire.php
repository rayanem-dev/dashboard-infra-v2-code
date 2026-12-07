<?php
declare(strict_types=1);

namespace Ohub;

/**
 * Utilitaires d'identité repris à l'identique de apps-script/gateway/Annuaire.gs (mêmes règles, mêmes résultats) :
 * nettoyage des adresses e-mail copiées d'un tableur, noms affichables, dates.
 */
final class Annuaire
{
    private const BLANCS = '\s\x{00A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}';
    private const INVISIBLES = '/[\x{200B}-\x{200F}\x{2060}\x{2028}\x{2029}\x{FEFF}\x{00AD}\x{00A0}\x{202F}\x{3000}]/u';
    private const DOMAINES = ['gmail.com', 'hotmail.com', 'hotmail.fr', 'yahoo.fr', 'yahoo.com', 'outlook.com', 'outlook.fr', 'live.fr', 'icloud.com', 'sonatrach.dz'];

    /** Espaces multiples réduits à un seul, bords retirés. */
    public static function t(mixed $v): string
    {
        return trim((string) preg_replace('/[' . self::BLANCS . ']+/u', ' ', (string) ($v ?? '')));
    }

    /** Minuscules sans accents, tout ce qui n'est pas lettre ou chiffre devient une espace (recherche de noms). */
    public static function norm(mixed $s): string
    {
        $x = (string) ($s ?? '');
        if (class_exists(\Normalizer::class)) {
            $x = \Normalizer::normalize($x, \Normalizer::FORM_D) ?: $x;
        }
        $x = (string) preg_replace('/[\x{0300}-\x{036F}]/u', '', $x);
        $x = mb_strtolower($x, 'UTF-8');
        return trim((string) preg_replace('/[^a-z0-9]+/', ' ', $x));
    }

    /** Adresse nettoyée (minuscules, sans espace ni caractère invisible) ; chaîne vide si rien d'exploitable. */
    public static function nettoyerEmail(mixed $v): string
    {
        $x = (string) ($v ?? '');
        $x = str_replace("\u{FF20}", '@', $x);
        $x = (string) preg_replace(self::INVISIBLES, '', $x);
        $x = (string) preg_replace('/[' . self::BLANCS . ']+/u', '', $x);
        $x = (string) preg_replace('/^mailto:/i', '', $x);
        $x = (string) preg_replace('/^[<\("\'«]+/u', '', $x);
        $x = (string) preg_replace('/[>\)"\'».,;:]+$/u', '', $x);
        return mb_strtolower($x, 'UTF-8');
    }

    /** @return array{propre: string, valide: bool, problemes: string[], suggestion: string} */
    public static function analyserEmail(mixed $v): array
    {
        $brut = (string) ($v ?? '');
        $propre = self::nettoyerEmail($brut);
        $pb = [];
        $rogne = trim($brut);
        if ($rogne === '') {
            return ['propre' => '', 'valide' => false, 'problemes' => ['adresse absente'], 'suggestion' => ''];
        }
        if (preg_match(self::INVISIBLES, str_replace(' ', '', $brut))) {
            $pb[] = 'caractères invisibles (espace insécable, caractère de largeur nulle…)';
        }
        if (preg_match('/[' . self::BLANCS . ']/u', $rogne)) {
            $pb[] = "espace à l'intérieur de l'adresse";
        }
        if ($brut !== $rogne) {
            $pb[] = 'espace avant ou après';
        }
        if (preg_match('/[.,;:]$/', $rogne)) {
            $pb[] = 'ponctuation à la fin';
        }
        if (preg_match('/^mailto:|^[<("\'«]|[>)"\'»]$/iu', $rogne)) {
            $pb[] = 'crochets, guillemets ou « mailto: » autour';
        }
        if (preg_match('/[;,]/', $propre)) {
            $pb[] = 'plusieurs adresses ou virgule/point-virgule dans la cellule';
        }
        $valide = (bool) preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $propre)
            && !preg_match('/[;,]/', $propre)
            && (bool) preg_match('/^[\x21-\x7E]+$/', $propre)
            && count(explode('@', $propre)) === 2
            && (bool) preg_match('/\.[a-z]{2,}$/', $propre);
        if ($propre !== '' && !$valide) {
            if (count(explode('@', $propre)) !== 2) {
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
        $parties = explode('@', $propre);
        $dom = $parties[1] ?? '';
        if ($dom !== '' && !in_array($dom, self::DOMAINES, true)) {
            foreach (self::DOMAINES as $d) {
                if (levenshtein($dom, $d) <= 2 && abs(strlen($dom) - strlen($d)) <= 2) {
                    $pb[] = 'domaine suspect : « ' . $dom . ' » ressemble à « ' . $d . ' »';
                    $suggestion = $parties[0] . '@' . $d;
                    break;
                }
            }
        }
        if ($propre !== '' && $rogne !== mb_strtolower($rogne, 'UTF-8') && !$pb) {
            $pb[] = "majuscules (sans gravité : l'adresse est mise en minuscules)";
        }
        return ['propre' => $propre, 'valide' => $valide, 'problemes' => $pb, 'suggestion' => $suggestion];
    }

    /** Vrai si la chaîne est un numéro (identifiant, matricule numérique, téléphone…) et non un nom de personne. */
    public static function ressembleNumero(mixed $s): bool
    {
        $brut = (string) ($s ?? '');
        $d = (string) preg_replace('/[\s.\-_\/]/', '', $brut);
        return (bool) preg_match('/^\d{6,}$/', $d) || (bool) preg_match('/\d{9,}/', $brut);
    }

    /** « jean.dupont@exemple.dz » → « JEAN DUPONT » (repli quand le nom de la source est inutilisable). */
    public static function depuisEmail(mixed $email): string
    {
        $l = explode('@', (string) ($email ?? ''))[0];
        $l = (string) preg_replace('/\d+/', ' ', $l);
        $l = (string) preg_replace('/[._\-+]+/', ' ', $l);
        $l = trim((string) preg_replace('/\s+/', ' ', $l));
        return $l !== '' ? mb_strtoupper($l, 'UTF-8') : '';
    }

    /** Nom à AFFICHER : jamais un numéro (la liste de connexion est publique). */
    public static function nomAffichable(mixed $nom, mixed $email): string
    {
        $x = self::t($nom);
        if ($x !== '' && !self::ressembleNumero($x)) {
            return $x;
        }
        $d = self::depuisEmail($email);
        return $d !== '' ? $d : '(nom à compléter)';
    }

    /** « JJ/MM/AAAA » ou « AAAA-MM-JJ » → « AAAA-MM-JJ » ; chaîne vide si illisible ou impossible. */
    public static function dateIso(mixed $v): string
    {
        if ($v === null || $v === '') {
            return '';
        }
        $s = self::t($v);
        if (preg_match('#^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$#', $s, $a)) {
            [$d, $m, $y] = [(int) $a[1], (int) $a[2], (int) $a[3]];
        } elseif (preg_match('#^(\d{4})-(\d{2})-(\d{2})#', $s, $b)) {
            [$y, $m, $d] = [(int) $b[1], (int) $b[2], (int) $b[3]];
        } else {
            return '';
        }
        if (!checkdate($m, $d, $y) || $y < 1950 || $y > 2100) {
            return '';
        }
        return sprintf('%04d-%02d-%02d', $y, $m, $d);
    }

    /** « jean@exemple.dz » → « je***@exemple.dz » (jamais l'adresse entière dans un message). */
    public static function masquer(string $email): string
    {
        $p = explode('@', $email);
        if (count($p) !== 2) {
            return '***';
        }
        $l = $p[0];
        return (mb_strlen($l) <= 2 ? mb_substr($l, 0, 1) : mb_substr($l, 0, 2)) . '***@' . $p[1];
    }
}
