<?php
declare(strict_types=1);

namespace Portail\Core;

/**
 * Port du sous-ensemble de apps-script/gateway/Store.gs utile aux modules déjà portés : lecture/écriture des
 * utilisateurs, journal, paramètres. Une table MySQL remplace chaque onglet du classeur ; plus de cache à 2
 * minutes (PDO + MySQL répond directement assez vite). Voir MIGRATION.md pour ce qui manque encore (BDDORGA,
 * renommerEmail, supprimerCompte…).
 */
final class Store
{
    public static function utilisateur(string $email): ?array
    {
        $st = Db::pdo()->prepare('SELECT * FROM utilisateurs WHERE email = :e LIMIT 1');
        $st->execute(['e' => mb_strtolower(trim($email))]);
        $u = $st->fetch();
        return $u ?: null;
    }

    public static function parUid(string $uid): ?array
    {
        $st = Db::pdo()->prepare('SELECT * FROM utilisateurs WHERE uid = :u LIMIT 1');
        $st->execute(['u' => $uid]);
        $u = $st->fetch();
        return $u ?: null;
    }

    public static function table(string $nom): array
    {
        $table = match ($nom) {
            'Utilisateurs' => 'utilisateurs',
            'Applications' => 'applications',
            'Roles' => 'roles',
            'Modules' => 'modules',
            'DroitsRole' => 'droits_role',
            'Exceptions' => 'exceptions',
            default => throw new \InvalidArgumentException("Table inconnue : $nom"),
        };
        return Db::pdo()->query("SELECT * FROM `$table`")->fetchAll();
    }

    /** Met à jour les colonnes $valeurs de la ligne « utilisateurs » identifiée par email (dans $cles). */
    public static function maj(string $nom, array $cles, array $valeurs): void
    {
        if ($nom !== 'Utilisateurs' || !isset($cles['email'])) {
            throw new \InvalidArgumentException('Store::maj ne porte encore que Utilisateurs par email');
        }
        if ($valeurs === []) {
            return;
        }
        $sets = implode(', ', array_map(fn ($c) => "`$c` = :$c", array_keys($valeurs)));
        $params = $valeurs;
        $params['email_cle'] = mb_strtolower(trim($cles['email']));
        Db::pdo()->prepare("UPDATE utilisateurs SET $sets WHERE email = :email_cle")->execute($params);
    }

    public static function journal(string $action, string $email, string $detail): void
    {
        try {
            Db::pdo()->prepare('INSERT INTO journal (action, email, detail) VALUES (:a, :e, :d)')
                ->execute(['a' => $action, 'e' => $email, 'd' => mb_substr($detail, 0, 200)]);
        } catch (\Throwable) {
            // le journal ne doit jamais bloquer une connexion (même règle que Store.gs)
        }
    }

    public static function parametre(string $cle, ?string $defaut = null): ?string
    {
        $st = Db::pdo()->prepare('SELECT valeur FROM parametres WHERE cle = :c');
        $st->execute(['c' => $cle]);
        $v = $st->fetchColumn();
        return $v === false ? $defaut : (string) $v;
    }

    public static function definirParametre(string $cle, string $valeur, string $majPar = ''): void
    {
        Db::pdo()->prepare(
            'INSERT INTO parametres (cle, valeur, maj_par) VALUES (:c, :v, :p)
             ON DUPLICATE KEY UPDATE valeur = :v2, maj_par = :p2'
        )->execute(['c' => $cle, 'v' => $valeur, 'p' => $majPar, 'v2' => $valeur, 'p2' => $majPar]);
    }
}
