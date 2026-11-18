<?php
declare(strict_types=1);

namespace Portail\Mail;

/**
 * Abstraction d'envoi d'e-mail. Volontairement sans dépendance à un service tiers précis : le pilote par
 * défaut (LogMailer) n'envoie rien, il écrit dans storage/logs/mail.log — ce qui suffit en développement et
 * respecte la consigne « aucune utilisation de service tiers » tant qu'aucun relais SMTP interne n'est choisi.
 * Un pilote SmtpMailer pourra être ajouté plus tard (voir MIGRATION.md) sans changer Auth.php ni les modules.
 */
interface Mailer
{
    public function envoyer(string $destinataire, string $sujet, string $htmlCorps): void;
}
