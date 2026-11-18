<?php
declare(strict_types=1);

namespace Portail\Core;

/** Erreur applicative générique ({ ok:false, erreur, code }), même forme que les erreurs Auth (codeMetier). */
final class ApiException extends \RuntimeException
{
    public function __construct(string $message, public readonly string $codeMetier = 'ERR')
    {
        parent::__construct($message);
    }
}
