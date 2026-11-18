<?php
declare(strict_types=1);

namespace Portail\Auth;

/** Équivalent des erreurs « { message, code } » levées côté Apps Script (ERR, LIMITE, SESSION, ADRESSE, MAIL…). */
final class AuthException extends \RuntimeException
{
    public function __construct(string $message, public readonly string $codeMetier = 'ERR')
    {
        parent::__construct($message);
    }
}
