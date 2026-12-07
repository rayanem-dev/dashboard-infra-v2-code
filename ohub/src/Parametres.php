<?php
declare(strict_types=1);

namespace Ohub;

/**
 * Réglages du portail (table « parametres », ex-onglet « Parametres »). Une valeur vide ou absente = valeur d'origine du code,
 * comme la passerelle. Seuls les réglages utilisés par ce socle sont décrits ici ; les autres suivront avec leurs fonctions.
 */
final class Parametres
{
    /** Valeurs d'origine (celles de Parametres.gs). */
    private const DEFAUTS = [
        'email.suspendu' => 'oui',     // interrupteur général : tant qu'il vaut « oui », AUCUN e-mail ne part (codes de connexion compris)
        'accueil.message' => '',
    ];
    /** Options à interrupteur « option.<id>.actif » (actives par défaut, désactivées si la valeur est « non »). */
    private const OPTIONS = ['securite.mdp_defaut_auto', 'epi.rappel_accueil'];

    public static function valeur(string $cle): string
    {
        $v = '';
        try {
            $st = Db::pdo()->prepare('SELECT valeur FROM parametres WHERE cle = ?');
            $st->execute([$cle]);
            $v = (string) ($st->fetchColumn() ?: '');
        } catch (\Throwable) {
            $v = '';
        }
        return $v !== '' ? $v : (self::DEFAUTS[$cle] ?? '');
    }

    public static function optionActive(string $id): bool
    {
        if (!in_array($id, self::OPTIONS, true)) {
            return false;
        }
        $v = '';
        try {
            $st = Db::pdo()->prepare('SELECT valeur FROM parametres WHERE cle = ?');
            $st->execute(['option.' . $id . '.actif']);
            $v = (string) ($st->fetchColumn() ?: '');
        } catch (\Throwable) {
            $v = '';
        }
        return ($v !== '' ? $v : 'oui') !== 'non';
    }

    public static function emailSuspendu(): bool
    {
        return strtolower(trim(self::valeur('email.suspendu'))) === 'oui';
    }
}
