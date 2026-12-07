<?php
declare(strict_types=1);

namespace Ohub;

/** Erreur destinée à l'utilisateur : le message et le code sont renvoyés tels quels au site ({ok: false, erreur, code}), comme la passerelle. */
final class Erreur extends \RuntimeException
{
    public function __construct(string $message, public readonly string $codeErreur = 'ERR')
    {
        parent::__construct($message);
    }
}
