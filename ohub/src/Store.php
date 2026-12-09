<?php
declare(strict_types=1);

namespace Ohub;

/**
 * Accès aux données (MySQL). Même rôle que Store.gs de la passerelle : lecture des tables, utilisateurs, journal, secrets, sessions.
 * Toutes les requêtes sont préparées ; aucune valeur n'est jamais collée dans le SQL.
 */
final class Store
{
    /** Tables lisibles en bloc (liste blanche : le nom de table n'est jamais pris dans la requête d'un visiteur). */
    private const TABLES = [
        'utilisateurs' => 'id_none', 'modules' => 'pos, id', 'applications' => 'id', 'rubriques' => 'pos, id', 'roles' => 'id',
        'droits_role' => 'role, module', 'exceptions' => 'email, module', 'profils' => 'email', 'demandes_acces' => 'numero',
    ];

    /** @return array<int, array<string, string>> lignes (NULL → chaîne vide, comme les cellules vides d'un Sheet) */
    public static function table(string $nom): array
    {
        if (!isset(self::TABLES[$nom])) {
            throw new \InvalidArgumentException('Table inconnue : ' . $nom);
        }
        $tri = self::TABLES[$nom] === 'id_none' ? '' : ' ORDER BY ' . self::TABLES[$nom];
        $lignes = Db::pdo()->query('SELECT * FROM `' . $nom . '`' . $tri)->fetchAll();
        foreach ($lignes as &$l) {
            foreach ($l as $k => $v) {
                $l[$k] = $v === null ? '' : (string) $v;
            }
        }
        return $lignes;
    }

    public static function utilisateur(mixed $email): ?array
    {
        $st = Db::pdo()->prepare('SELECT * FROM utilisateurs WHERE email = ?');
        $st->execute([mb_strtolower((string) ($email ?? ''), 'UTF-8')]);
        $r = $st->fetch();
        return $r ? self::nettoyerLigne($r) : null;
    }

    /** Identifiant stable : comparaison exacte (colonne uid sensible à la casse). */
    public static function parUid(mixed $uid): ?array
    {
        $uid = (string) ($uid ?? '');
        if ($uid === '') {
            return null;
        }
        $st = Db::pdo()->prepare('SELECT * FROM utilisateurs WHERE uid = ?');
        $st->execute([$uid]);
        $r = $st->fetch();
        return $r ? self::nettoyerLigne($r) : null;
    }

    /** @return array<int, array<string, string>> */
    public static function utilisateurs(): array
    {
        return self::table('utilisateurs');
    }

    public static function profil(string $email): ?array
    {
        $st = Db::pdo()->prepare('SELECT * FROM profils WHERE email = ?');
        $st->execute([strtolower($email)]);
        $r = $st->fetch();
        return $r ? self::nettoyerLigne($r) : null;
    }

    /** Colonnes modifiables par l'agent lui-même (liste blanche : jamais un nom de colonne venu de la requête). */
    private const COLONNES_PROFIL = ['nom_affiche', 'civilite', 'telephone', 'date_integration', 'wifi_user', 'photo_mini', 'photo', 'maj_le'];

    /** Met à jour (ou crée) la ligne de profil d'un agent avec les seules colonnes autorisées fournies. */
    public static function majProfil(string $email, array $champs): void
    {
        $email = strtolower($email);
        $champs = array_intersect_key($champs, array_flip(self::COLONNES_PROFIL));
        if (!$champs) {
            return;
        }
        $pdo = Db::pdo();
        $existe = $pdo->prepare('SELECT 1 FROM profils WHERE email = ?');
        $existe->execute([$email]);
        if ($existe->fetchColumn()) {
            $pdo->prepare('UPDATE profils SET ' . implode(', ', array_map(static fn($c) => "`$c` = ?", array_keys($champs))) . ' WHERE email = ?')
                ->execute([...array_values($champs), $email]);
        } else {
            $champs['email'] = $email;
            $pdo->prepare('INSERT INTO profils (' . implode(', ', array_map(static fn($c) => "`$c`", array_keys($champs))) . ') VALUES (' . implode(', ', array_fill(0, count($champs), '?')) . ')')
                ->execute(array_values($champs));
        }
    }

    public static function majEmailContact(string $email, string $adresse): void
    {
        Db::pdo()->prepare('UPDATE utilisateurs SET email_contact = ? WHERE email = ?')->execute([$adresse, strtolower($email)]);
    }

    public static function poserCodeContact(string $email, string $adresse, string $sel, string $empreinte, int $dureeSecondes): void
    {
        $pdo = Db::pdo();
        $pdo->prepare('DELETE FROM codes_contact WHERE email = ?')->execute([$email]);
        $pdo->prepare('INSERT INTO codes_contact (email, adresse, sel, empreinte, expire_le) VALUES (?,?,?,?,?)')
            ->execute([$email, $adresse, $sel, $empreinte, Horloge::texte(Horloge::maintenant() + $dureeSecondes)]);
    }

    /** @return array<string, string>|null code en attente et encore valable */
    public static function codeContact(string $email): ?array
    {
        $st = Db::pdo()->prepare('SELECT * FROM codes_contact WHERE email = ? AND expire_le > ?');
        $st->execute([$email, Horloge::texte()]);
        $r = $st->fetch();
        return $r ? self::nettoyerLigne($r) : null;
    }

    public static function effacerCodeContact(string $email): void
    {
        Db::pdo()->prepare('DELETE FROM codes_contact WHERE email = ?')->execute([$email]);
    }

    private static function nettoyerLigne(array $r): array
    {
        foreach ($r as $k => $v) {
            $r[$k] = $v === null ? '' : (string) $v;
        }
        return $r;
    }

    /** Journal : ne bloque jamais l'opération en cours. Jamais de mot de passe ni de code dans le détail. */
    public static function journal(string $action, string $email, string $detail = ''): void
    {
        try {
            $st = Db::pdo()->prepare('INSERT INTO journal (date, action, email, detail) VALUES (?, ?, ?, ?)');
            $st->execute([Horloge::texte(), mb_substr($action, 0, 80), mb_substr($email, 0, 190), $detail]);
        } catch (\Throwable $e) {
            error_log('O-Hub journal : ' . $e->getMessage());
        }
    }

    // ---------- secrets (table identifiants) ----------

    /** @return array{email: string, sel: string, empreinte: string, sel_code: string, empreinte_code: string, code_expire: string, doit_changer: string}|null */
    public static function secret(string $email): ?array
    {
        $st = Db::pdo()->prepare('SELECT * FROM identifiants WHERE email = ?');
        $st->execute([$email]);
        $r = $st->fetch();
        return $r ? self::nettoyerLigne($r) : null;
    }

    /** Remplace toute la ligne de secrets d'un compte (la crée si besoin). */
    public static function ecrireSecret(string $email, string $sel, string $empreinte, string $selCode, string $empreinteCode, string $codeExpire, string $doitChanger): void
    {
        $pdo = Db::pdo();
        $existe = $pdo->prepare('SELECT 1 FROM identifiants WHERE email = ?');
        $existe->execute([$email]);
        if ($existe->fetchColumn()) {
            $pdo->prepare('UPDATE identifiants SET sel=?, empreinte=?, sel_code=?, empreinte_code=?, code_expire=?, doit_changer=? WHERE email=?')
                ->execute([$sel, $empreinte, $selCode, $empreinteCode, $codeExpire, $doitChanger, $email]);
        } else {
            $pdo->prepare('INSERT INTO identifiants (email, sel, empreinte, sel_code, empreinte_code, code_expire, doit_changer) VALUES (?,?,?,?,?,?,?)')
                ->execute([$email, $sel, $empreinte, $selCode, $empreinteCode, $codeExpire, $doitChanger]);
        }
    }

    // ---------- sessions ----------

    public static function creerSession(string $jetonHash, string $email, string $type, int $dureeSecondes): void
    {
        $pdo = Db::pdo();
        // ménage : les sessions échues ne servent plus à rien
        $pdo->prepare('DELETE FROM sessions WHERE expire_le < ?')->execute([Horloge::texte()]);
        $pdo->prepare('INSERT INTO sessions (jeton_hash, email, type, cree_le, expire_le) VALUES (?,?,?,?,?)')
            ->execute([$jetonHash, $email, $type, Horloge::texte(), Horloge::texte(Horloge::maintenant() + $dureeSecondes)]);
    }

    /** E-mail du titulaire d'un jeton encore valable (du type demandé), ou null. */
    public static function emailDeSession(string $jetonHash, string $type): ?string
    {
        $st = Db::pdo()->prepare('SELECT email FROM sessions WHERE jeton_hash = ? AND type = ? AND expire_le > ?');
        $st->execute([$jetonHash, $type, Horloge::texte()]);
        $e = $st->fetchColumn();
        return $e === false ? null : (string) $e;
    }

    public static function supprimerSession(string $jetonHash): void
    {
        Db::pdo()->prepare('DELETE FROM sessions WHERE jeton_hash = ?')->execute([$jetonHash]);
    }

    // ---------- limites de tentatives ----------

    /**
     * Nombre d'échecs en cours : chaque échec prolonge la fenêtre (comme le cache de la passerelle, dont la durée repart à chaque échec).
     * On compte la chaîne d'échecs consécutifs séparés de moins de « fenêtre » secondes, jusqu'à maintenant.
     */
    public static function compterTentatives(string $cle, string $genre, int $fenetre): int
    {
        $st = Db::pdo()->prepare('SELECT cree_le FROM tentatives WHERE cle = ? AND genre = ? ORDER BY id DESC LIMIT 50');
        $st->execute([$cle, $genre]);
        $n = 0;
        $ref = Horloge::maintenant();
        foreach ($st->fetchAll(\PDO::FETCH_COLUMN) as $t) {
            $ts = Horloge::depuisTexte((string) $t);
            if ($ref - $ts > $fenetre) {
                break;
            }
            $n++;
            $ref = $ts;
        }
        return $n;
    }

    public static function noterTentative(string $cle, string $genre): void
    {
        $pdo = Db::pdo();
        $pdo->prepare('DELETE FROM tentatives WHERE cree_le < ?')->execute([Horloge::texte(Horloge::maintenant() - 86400)]);
        $pdo->prepare('INSERT INTO tentatives (cle, genre, cree_le) VALUES (?,?,?)')->execute([$cle, $genre, Horloge::texte()]);
    }
}
