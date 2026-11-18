<?php
declare(strict_types=1);

namespace Portail\Mail;

use Portail\Core\Config;

/** Pilote par défaut : n'envoie rien, écrit dans storage/logs/mail.log. Aucun service tiers. */
final class LogMailer implements Mailer
{
    public function envoyer(string $destinataire, string $sujet, string $htmlCorps): void
    {
        $dossier = Config::get('STORAGE_PATH', dirname(__DIR__, 2) . '/storage') . '/logs';
        if (!is_dir($dossier)) {
            mkdir($dossier, 0775, true);
        }
        $ligne = sprintf("[%s] à %s : %s\n", date('c'), $destinataire, $sujet);
        file_put_contents($dossier . '/mail.log', $ligne, FILE_APPEND);
    }
}
