<?php
declare(strict_types=1);

namespace Portail\Core;

/** Port de apps-script/gateway/Config.gs (constantes CFG). */
final class Cfg
{
    public const SESSION_SECONDS = 6 * 3600;
    public const MAX_TENTATIVES = 5;
    public const FENETRE_SECONDES = 15 * 60;
    public const HASH_ITER = 2000;
    public const MDP_MIN = 4;
    public const MDP_DEFAUT = '0000';
    public const REMEMBER_DAYS = 30;
    public const CODE_ACTIVATION_HEURES = 48;
    public const CODE_EMAIL_MINUTES = 30;
}
