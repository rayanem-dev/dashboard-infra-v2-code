<?php
declare(strict_types=1);

namespace Portail\Mail;

use Portail\Core\Config;

/** Port du sous-ensemble d'apps-script/gateway/Mail.gs utilisé par Auth : masquer(), envoyerCode(). */
final class Mail
{
    private static ?Mailer $pilote = null;

    public static function pilote(): Mailer
    {
        if (self::$pilote === null) {
            self::$pilote = match (Config::get('MAIL_DRIVER', 'log')) {
                default => new LogMailer(),
            };
        }
        return self::$pilote;
    }

    public static function definirPilote(Mailer $m): void
    {
        self::$pilote = $m;
    }

    public static function masquer(string $email): string
    {
        $p = explode('@', $email);
        if (count($p) !== 2) {
            return '***';
        }
        $l = $p[0];
        $debut = mb_strlen($l) <= 2 ? mb_substr($l, 0, 1) : mb_substr($l, 0, 2);
        return $debut . '***@' . $p[1];
    }

    private static function esc(string $s): string
    {
        return htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
    }

    public static function envoyerCode(string $email, string $nom, string $code, int $minutes, string $objet = ''): void
    {
        $adresse = $objet === 'adresse';
        $sujet = ($adresse ? 'Confirmez votre adresse e-mail : ' : 'Votre code de connexion : ') . $code;
        $corps = '<p>Bonjour ' . self::esc($nom) . ',</p>'
            . '<p>' . ($adresse ? 'Votre code à usage unique pour confirmer cette adresse e-mail dans le portail :' : 'Votre code à usage unique pour définir votre mot de passe :') . '</p>'
            . '<p style="font-size:28px;letter-spacing:6px;font-weight:700">' . $code . '</p>'
            . '<p>Il est valable ' . $minutes . " minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : rien ne sera modifié.</p>"
            . '<p>— Tableau de bord Division Infrastructure</p>';
        self::pilote()->envoyer($email, $sujet, $corps);
    }
}
