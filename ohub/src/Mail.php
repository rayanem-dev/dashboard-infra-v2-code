<?php
declare(strict_types=1);

namespace Ohub;

/**
 * E-mails. Point de passage UNIQUE : l'interrupteur « email.suspendu » (table parametres) bloque tout envoi, codes de connexion compris.
 * Même texte que Mail.gs de la passerelle.
 */
final class Mail
{
    /** @var (callable(array): void)|null  remplace l'envoi réel (tests) */
    private static $transport = null;

    public static function definirTransport(?callable $t): void
    {
        self::$transport = $t;
    }

    public static function envoyer(array $msg): void
    {
        if (Parametres::emailSuspendu()) {
            throw new Erreur("Envoi d'e-mail suspendu : aucun message n'est parti. Les adresses restent réglées pour une réactivation plus tard.", 'EMAIL_SUSPENDU');
        }
        if (self::$transport !== null) {
            (self::$transport)($msg);
            return;
        }
        $de = (string) Config::get('mail.expediteur', '');
        if ($de === '' || !filter_var($de, FILTER_VALIDATE_EMAIL)) {
            throw new \RuntimeException("mail.expediteur absent ou invalide dans config.local.php");
        }
        $to = str_replace(["\r", "\n"], '', (string) $msg['to']);   // pas d'injection d'en-tête
        $nom = (string) ($msg['name'] ?? '');
        $entetes = [
            'MIME-Version: 1.0',
            'Content-Type: text/html; charset=UTF-8',
            'From: ' . ($nom !== '' ? mb_encode_mimeheader($nom, 'UTF-8') . ' ' : '') . '<' . $de . '>',
        ];
        $sujet = mb_encode_mimeheader(str_replace(["\r", "\n"], ' ', (string) $msg['subject']), 'UTF-8');
        if (!mail($to, $sujet, (string) $msg['htmlBody'], implode("\r\n", $entetes))) {
            throw new \RuntimeException('mail() a refusé le message');
        }
    }

    public static function masquer(string $email): string
    {
        return Annuaire::masquer($email);
    }

    private static function esc(string $s): string
    {
        return str_replace(['&', '<', '>'], ['&amp;', '&lt;', '&gt;'], $s);
    }

    public static function envoyerCode(string $email, string $nom, string $code, int $minutes, string $objet = ''): void
    {
        $adresse = $objet === 'adresse';
        self::envoyer([
            'to' => $email,
            'name' => 'Division Infrastructure RNS',
            'subject' => ($adresse ? 'Confirmez votre adresse e-mail : ' : 'Votre code de connexion : ') . $code,
            'htmlBody' => '<p>Bonjour ' . self::esc($nom) . ',</p>'
                . '<p>' . ($adresse ? 'Votre code à usage unique pour confirmer cette adresse e-mail dans le portail :' : 'Votre code à usage unique pour définir votre mot de passe :') . '</p>'
                . '<p style="font-size:28px;letter-spacing:6px;font-weight:700">' . $code . '</p>'
                . "<p>Il est valable $minutes minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : rien ne sera modifié.</p>"
                . '<p>— Tableau de bord Division Infrastructure</p>',
        ]);
    }
}
