<?php
declare(strict_types=1);

namespace Portail\Auth;

use Portail\Core\Annuaire;
use Portail\Core\Cache;
use Portail\Core\Cfg;
use Portail\Core\Db;
use Portail\Core\Store;
use Portail\Mail\Mail;

/**
 * Port fidèle de apps-script/gateway/Auth.gs. Les empreintes vivent dans la table « secrets » (équivalent du
 * classeur « Identifiants », séparé des autres données par choix, pas par nécessité technique MySQL) ; les
 * sessions dans « sessions » (remplace CacheService S_/I_) ; « rester connecté » dans « remember_tokens »
 * (remplace les propriétés de script RM_) ; les compteurs anti-abus dans « compteurs_abus » (remplace T_/C_/ECN_).
 */
final class Auth
{
    private static function hash(string $mdp, string $sel): string
    {
        $pepper = getenv('PEPPER') ?: '';
        $d = $pepper . $sel . $mdp;
        for ($i = 0; $i < Cfg::HASH_ITER; $i++) {
            $d = base64_encode(hash('sha256', $d, true));
        }
        return $d;
    }

    private static function tok(): string
    {
        return bin2hex(random_bytes(20)) . bin2hex(random_bytes(20));
    }

    private static function erreur(string $msg, string $code = 'ERR'): AuthException
    {
        return new AuthException($msg, $code);
    }

    /** Adresse où envoyer les codes : « email_contact » si valable, sinon l'adresse du compte nettoyée. */
    public static function adresseEnvoi(array $u): string
    {
        $c = Annuaire::analyserEmail($u['email_contact'] ?? '');
        if ($c['valide']) {
            return $c['propre'];
        }
        $d = Annuaire::analyserEmail($u['email'] ?? '');
        return $d['valide'] ? $d['propre'] : '';
    }

    private static function noter(string $action, string $email, string $detail): void
    {
        Store::journal($action, $email, $detail);
    }

    /** @return array{sel:string,hash:string,code_sel:string,code_hash:string,code_expire:int,doit_changer:int}|null */
    private static function ligneSecret(string $email): ?array
    {
        $st = Db::pdo()->prepare('SELECT * FROM secrets WHERE email = :e');
        $st->execute(['e' => $email]);
        $r = $st->fetch();
        return $r ?: null;
    }

    private static function ecrireSecret(string $email, string $mdpSel, string $mdpHash, string $codeSel, string $codeHash, int $codeExpire, int $doitChanger): void
    {
        Db::pdo()->prepare(
            'INSERT INTO secrets (email, mdp_sel, mdp_hash, code_sel, code_hash, code_expire, doit_changer)
             VALUES (:e, :ms, :mh, :cs, :ch, :cx, :dc)
             ON DUPLICATE KEY UPDATE mdp_sel = :ms2, mdp_hash = :mh2, code_sel = :cs2, code_hash = :ch2, code_expire = :cx2, doit_changer = :dc2'
        )->execute([
            'e' => $email, 'ms' => $mdpSel, 'mh' => $mdpHash, 'cs' => $codeSel, 'ch' => $codeHash, 'cx' => $codeExpire, 'dc' => $doitChanger,
            'ms2' => $mdpSel, 'mh2' => $mdpHash, 'cs2' => $codeSel, 'ch2' => $codeHash, 'cx2' => $codeExpire, 'dc2' => $doitChanger,
        ]);
    }

    /** @return callable():void à appeler en cas d'échec, pour incrémenter le compteur. */
    private static function limiter(string $email): callable
    {
        $n = Cache::compteurActuel($email, 'tentatives');
        if ($n >= Cfg::MAX_TENTATIVES) {
            self::noter('connexion_bloque', $email, 'trop de tentatives (' . Cfg::MAX_TENTATIVES . ' en ' . (int) round(Cfg::FENETRE_SECONDES / 60) . ' min)');
            throw self::erreur('Trop de tentatives. Réessayez dans quelques minutes.', 'LIMITE');
        }
        return static fn () => Cache::compteurIncrementer($email, 'tentatives', Cfg::FENETRE_SECONDES);
    }

    private static function ouvrirSession(array $user): string
    {
        $t = self::tok();
        $expire = (new \DateTimeImmutable())->modify('+' . Cfg::SESSION_SECONDS . ' seconds')->format('Y-m-d H:i:s');
        Db::pdo()->prepare('INSERT INTO sessions (token, email, expire_le) VALUES (:t, :e, :x)')
            ->execute(['t' => hash('sha256', $t), 'e' => $user['email'], 'x' => $expire]);
        return $t;
    }

    private static function poserCode(string $email, int $dureeMs): string
    {
        $code = (string) random_int(100000, 999999);
        $sel = bin2hex(random_bytes(16));
        $l = self::ligneSecret($email);
        self::ecrireSecret($email, $l['mdp_sel'] ?? '', $l['mdp_hash'] ?? '', $sel, self::hash($code, $sel), (int) (self::nowMs() + $dureeMs), (int) ($l['doit_changer'] ?? 1));
        return $code;
    }

    private static function nowMs(): int
    {
        return (int) round(microtime(true) * 1000);
    }

    /** Administrateur : code de secours (48 h) à remettre de vive voix. */
    public static function emettreCode(string $email): string
    {
        $email = mb_strtolower(trim($email));
        if (!Store::utilisateur($email)) {
            throw self::erreur('Utilisateur inconnu');
        }
        return self::poserCode($email, Cfg::CODE_ACTIVATION_HEURES * 3600000);
    }

    /**
     * Recherche publique pour la page de connexion : au moins 3 lettres, au plus 8 résultats, jamais d'e-mail.
     * @return array{utilisateurs:array,plus:bool,court:bool}
     */
    public static function liste(string $q): array
    {
        $norm = Annuaire::norm($q);
        $mots = array_values(array_filter(explode(' ', $norm)));
        if (mb_strlen(str_replace(' ', '', $norm)) < 3) {
            return ['utilisateurs' => [], 'plus' => false, 'court' => true];
        }
        $st = Db::pdo()->query("SELECT uid, nom, email, service FROM utilisateurs WHERE actif <> 0 AND uid <> ''");
        $trouves = [];
        foreach ($st->fetchAll() as $u) {
            $nom = Annuaire::nomAffichable($u['nom'], $u['email']);
            $h = Annuaire::norm($nom);
            $ok = true;
            foreach ($mots as $m) {
                if (!str_contains($h, $m)) {
                    $ok = false;
                    break;
                }
            }
            if ($ok) {
                $trouves[] = ['uid' => $u['uid'], 'nom' => $nom, 'service' => $u['service']];
            }
        }
        usort($trouves, fn ($a, $b) => strcoll($a['nom'], $b['nom']));
        return ['utilisateurs' => array_slice($trouves, 0, 8), 'plus' => count($trouves) > 8, 'court' => false];
    }

    private static function resoudre(string $ident): ?array
    {
        $u = Store::parUid($ident) ?: Store::utilisateur($ident);
        return $u && (string) $u['actif'] !== '0' ? $u : null;
    }

    /** Première connexion ou mot de passe oublié : un code à usage unique (30 min) part par e-mail. */
    public static function demanderCode(string $ident): array
    {
        $u = self::resoudre($ident);
        if (!$u) {
            self::noter('code_echec', '', 'demande de code : identifiant inconnu (' . mb_substr($ident, 0, 40) . ')');
            throw self::erreur('Utilisateur inconnu');
        }
        $email = mb_strtolower(trim((string) $u['email']));
        $dest = self::adresseEnvoi($u);
        if ($email === '') {
            self::noter('code_echec', '', 'aucune adresse e-mail pour ' . ($u['nom'] ?: $u['uid']));
            throw self::erreur('Aucune adresse e-mail pour ce compte : contactez le secrétariat.', 'SANS_EMAIL');
        }
        if ($dest === '') {
            self::noter('code_echec', $email, 'adresse e-mail inutilisable : ' . implode(', ', Annuaire::analyserEmail($u['email'])['problemes']));
            throw self::erreur("L'adresse e-mail enregistrée pour ce compte n'est pas valable. Connectez-vous avec le mot de passe fourni par le secrétariat (ou 0000) puis corrigez votre adresse sur la page d'accueil, ou contactez le secrétariat.", 'ADRESSE');
        }
        $n = Cache::compteurActuel($email, 'demandes_code');
        if ($n >= 3) {
            self::noter('code_limite', $email, '3 demandes de code déjà faites cette heure');
            throw self::erreur('Trop de demandes. Réessayez dans une heure.', 'LIMITE');
        }
        Cache::compteurIncrementer($email, 'demandes_code', 3600);
        $code = self::poserCode($email, Cfg::CODE_EMAIL_MINUTES * 60000);
        try {
            Mail::envoyerCode($dest, (string) $u['nom'], $code, Cfg::CODE_EMAIL_MINUTES);
        } catch (\Throwable $err) {
            self::noter('code_echec', $email, 'envoi impossible : ' . $err->getMessage());
            throw self::erreur("Le code n'a pas pu être envoyé par e-mail : contactez le secrétariat (il peut vous remettre un code de secours).", 'MAIL');
        }
        self::noter('code_envoye', $email, 'envoyé à ' . Mail::masquer($dest) . ($dest !== $email ? ' (adresse de contact)' : ''));
        return ['masque' => Mail::masquer($dest), 'minutes' => Cfg::CODE_EMAIL_MINUTES];
    }

    public static function activer(string $ident, string $code, string $mdp, bool $remember = false): array
    {
        $u0 = self::resoudre($ident);
        if (!$u0) {
            self::noter('activation_echec', '', 'identifiant inconnu');
            throw self::erreur('Code invalide ou expiré');
        }
        $email = mb_strtolower(trim((string) $u0['email']));
        $echec = self::limiter($email);
        $l = self::ligneSecret($email);
        if (!$l || !$l['code_sel'] || (int) $l['code_expire'] < self::nowMs() || self::hash($code, $l['code_sel']) !== $l['code_hash']) {
            $echec();
            self::noter('activation_echec', $email, !$l || !$l['code_sel'] ? 'aucun code en attente' : ((int) ($l['code_expire'] ?? 0) < self::nowMs() ? 'code expiré' : 'code incorrect'));
            throw self::erreur('Code invalide ou expiré');
        }
        self::controleMdp($mdp);
        $sel = bin2hex(random_bytes(16));
        self::ecrireSecret($email, $sel, self::hash($mdp, $sel), '', '', 0, 0);
        self::noter('activation', $email, 'mot de passe défini avec le code');
        return self::connecter($email, $remember);
    }

    private static function controleMdp(string $mdp): void
    {
        if (mb_strlen($mdp) < Cfg::MDP_MIN) {
            throw self::erreur('Mot de passe : ' . Cfg::MDP_MIN . ' caractères minimum');
        }
    }

    /** Vrai si le mot de passe par défaut (« 0000 ») est offert à ce compte à sa première connexion. */
    private static function mdpDefautAutorise(array $u): bool
    {
        try {
            if ((string) ($u['actif'] ?? '0') === '0' || Store::parametre('securite.mdp_defaut_auto', '0') !== '1') {
                return false;
            }
            $role = Droits::roleCanon($u['role'] ?? '');
            if (in_array($role, ['secretariat', 'chef_division', 'chef_service', 'interim_chef_service'], true)) {
                return false;
            }
            $acces = Droits::resolve($u, Store::table('DroitsRole'), Store::table('Exceptions'));
            return ($acces['securite'] ?? 0) < 1;
        } catch (\Throwable) {
            return false;
        }
    }

    private static function installerMdpDefaut(string $email): array
    {
        $sel = bin2hex(random_bytes(16));
        self::ecrireSecret($email, $sel, self::hash(Cfg::MDP_DEFAUT, $sel), '', '', 0, 2);
        self::noter('mdp_defaut_auto', $email, 'mot de passe par défaut installé à la première connexion');
        return self::ligneSecret($email);
    }

    public static function login(string $ident, string $mdp, bool $remember = false): array
    {
        $u0 = self::resoudre($ident);
        if (!$u0) {
            self::noter('connexion_echec', '', 'identifiant inconnu ou compte désactivé (' . mb_substr($ident, 0, 40) . ')');
            throw self::erreur('Identifiant ou mot de passe incorrect');
        }
        $email = mb_strtolower(trim((string) $u0['email']));
        $echec = self::limiter($email);
        $l = self::ligneSecret($email);
        if ((!$l || !$l['mdp_sel']) && $mdp === Cfg::MDP_DEFAUT && self::mdpDefautAutorise($u0)) {
            $l = self::installerMdpDefaut($email);
        }
        if (!$l || !$l['mdp_sel'] || self::hash($mdp, $l['mdp_sel']) !== $l['mdp_hash']) {
            $echec();
            self::noter('connexion_echec', $email, !$l || !$l['mdp_sel'] ? 'aucun mot de passe défini (première connexion à faire)' : 'mot de passe incorrect');
            throw self::erreur('Identifiant ou mot de passe incorrect');
        }
        $exp = (int) ($l['doit_changer'] ?? 0);
        if ($exp > 2 && self::nowMs() > $exp) {
            self::noter('connexion_echec', $email, 'mot de passe par défaut expiré');
            throw self::erreur('Le mot de passe par défaut a expiré : utilisez « Première connexion ou mot de passe oublié ? ».', 'DEFAUT_EXPIRE');
        }
        return self::connecter($email, $remember);
    }

    private static function connecter(string $email, bool $remember): array
    {
        $u = Store::utilisateur($email);
        if (!$u || (string) $u['actif'] === '0') {
            throw self::erreur('Compte désactivé');
        }
        $token = self::ouvrirSession($u);
        Store::journal('connexion', $email, $remember ? 'rester connecté' : '');
        $out = ['token' => $token, 'user' => self::publique($u)];
        if ($remember) {
            $out['remember'] = self::emettreRemember($email);
        }
        return $out;
    }

    private static function emettreRemember(string $email): string
    {
        Db::pdo()->prepare('DELETE FROM remember_tokens WHERE expire_le < NOW()')->execute();
        $t = self::tok();
        $expire = (new \DateTimeImmutable())->modify('+' . Cfg::REMEMBER_DAYS . ' days')->format('Y-m-d H:i:s');
        Db::pdo()->prepare('INSERT INTO remember_tokens (token_hash, email, expire_le) VALUES (:h, :e, :x)')
            ->execute(['h' => hash('sha256', $t), 'e' => $email, 'x' => $expire]);
        return $t;
    }

    public static function reprendre(string $rt): array
    {
        $h = hash('sha256', $rt);
        $st = Db::pdo()->prepare('SELECT * FROM remember_tokens WHERE token_hash = :h');
        $st->execute(['h' => $h]);
        $v = $st->fetch();
        if ($rt === '' || !$v || strtotime((string) $v['expire_le']) < time()) {
            if ($v) {
                Db::pdo()->prepare('DELETE FROM remember_tokens WHERE token_hash = :h')->execute(['h' => $h]);
            }
            throw self::erreur('Session expirée', 'SESSION');
        }
        Db::pdo()->prepare('DELETE FROM remember_tokens WHERE token_hash = :h')->execute(['h' => $h]);
        $u = Store::utilisateur($v['email']);
        if (!$u || (string) $u['actif'] === '0') {
            throw self::erreur('Compte désactivé', 'SESSION');
        }
        return ['token' => self::ouvrirSession($u), 'user' => self::publique($u), 'remember' => self::emettreRemember($u['email'])];
    }

    /** « 123456789012345678 » → « 1234••••••5678 » : le NIN n'est jamais affiché en entier. */
    private static function masquerNin(?string $v): string
    {
        $x = preg_replace('/\s+/', '', (string) $v) ?? '';
        if (mb_strlen($x) < 8) {
            return $x !== '' ? '••••' : '';
        }
        return mb_substr($x, 0, 4) . '••••••' . mb_substr($x, -4);
    }

    public static function publique(array $u): array
    {
        return [
            'email' => $u['email'], 'nom' => Annuaire::nomAffichable($u['nom'], $u['email']), 'civilite' => $u['civilite'] ?? '',
            'matricule' => $u['matricule'] ?? '', 'role' => $u['role'], 'service' => $u['service'], 'fonction' => $u['fonction'],
            'dependance' => $u['dependance'] ?? '', 'telephone' => $u['telephone'] ?? '', 'email_contact' => $u['email_contact'] ?? '',
            'sona' => $u['sona'] ?? '', 'date_integration' => Annuaire::dateIso($u['date_integration'] ?? null),
            'wifi_user' => $u['wifi_user'] ?? '', 'sap' => $u['sap'] ?? '', 'nin_masque' => self::masquerNin($u['nin'] ?? ''),
            'nin_renseigne' => trim((string) ($u['nin'] ?? '')) !== '',
        ];
    }

    /**
     * Mode support : session au nom d'un autre compte, ouverte par un administrateur (jamais pour soi-même), 2 h au plus.
     */
    public static function usurper(array $admin, string $email): array
    {
        $cible = Store::utilisateur($email);
        if (!$cible) {
            throw self::erreur('Utilisateur inconnu');
        }
        if ((string) $cible['actif'] === '0') {
            throw self::erreur("Compte désactivé : réactivez-le d'abord");
        }
        if (mb_strtolower((string) $cible['email']) === mb_strtolower((string) $admin['email'])) {
            throw self::erreur('C\'est déjà votre compte');
        }
        $t = self::tok();
        $duree = min(Cfg::SESSION_SECONDS, 2 * 3600);
        $expire = (new \DateTimeImmutable())->modify("+$duree seconds")->format('Y-m-d H:i:s');
        Db::pdo()->prepare('INSERT INTO sessions (token, email, usurpe_par, expire_le) VALUES (:t, :e, :p, :x)')
            ->execute(['t' => hash('sha256', $t), 'e' => $cible['email'], 'p' => $admin['email'], 'x' => $expire]);
        self::noter('support_usurpation', $admin['email'], 'au nom de ' . $cible['email']);
        return ['token' => $t, 'user' => self::publique($cible), 'par' => $admin['email'], 'expire_s' => $duree];
    }

    public static function estUsurpation(string $token): bool
    {
        if ($token === '') {
            return false;
        }
        $st = Db::pdo()->prepare('SELECT usurpe_par FROM sessions WHERE token = :t AND expire_le > NOW()');
        $st->execute(['t' => hash('sha256', $token)]);
        return (string) $st->fetchColumn() !== '';
    }

    public static function userFromToken(string $token): array
    {
        if ($token === '') {
            throw self::erreur('Session expirée', 'SESSION');
        }
        $st = Db::pdo()->prepare('SELECT email FROM sessions WHERE token = :t AND expire_le > NOW()');
        $st->execute(['t' => hash('sha256', $token)]);
        $email = $st->fetchColumn();
        if (!$email) {
            throw self::erreur('Session expirée', 'SESSION');
        }
        $u = Store::utilisateur((string) $email);
        if (!$u || (string) $u['actif'] === '0') {
            throw self::erreur('Compte désactivé', 'SESSION');
        }
        return $u;
    }

    /** @return array{sel:string,empreinte:string} */
    public static function empreinteDe(string $mdp): array
    {
        $sel = bin2hex(random_bytes(16));
        return ['sel' => $sel, 'empreinte' => self::hash($mdp, $sel)];
    }

    public static function estParDefaut(string $email): bool
    {
        $l = self::ligneSecret(mb_strtolower(trim($email)));
        $v = $l ? (int) $l['doit_changer'] : 0;
        return $v === 2 || $v > self::nowMs();
    }

    /** Changer son mot de passe (connecté) : l'ancien est exigé ; le mot de passe par défaut ne peut pas être réutilisé. */
    public static function changerMdp(string $token, string $ancien, string $nouveau): array
    {
        $u = self::userFromToken($token);
        $email = mb_strtolower((string) $u['email']);
        $echec = self::limiter($email);
        $l = self::ligneSecret($email);
        if (!$l || !$l['mdp_sel'] || self::hash($ancien, $l['mdp_sel']) !== $l['mdp_hash']) {
            $echec();
            throw self::erreur('Ancien mot de passe incorrect');
        }
        self::controleMdp($nouveau);
        if ($nouveau === Cfg::MDP_DEFAUT) {
            throw self::erreur('Choisissez un autre mot de passe que celui par défaut');
        }
        $sel = bin2hex(random_bytes(16));
        self::ecrireSecret($email, $sel, self::hash($nouveau, $sel), '', '', 0, 0);
        Store::journal('mdp_change', $email, '');
        return [];
    }

    /** Administrateur : mot de passe PROVISOIRE (sans expiration) et lève les blocages. */
    public static function definirMdpAdmin(string $email, string $mdp): bool
    {
        $email = mb_strtolower(trim($email));
        if (!Store::utilisateur($email)) {
            throw self::erreur('Utilisateur inconnu');
        }
        self::controleMdp($mdp);
        $sel = bin2hex(random_bytes(16));
        self::ecrireSecret($email, $sel, self::hash($mdp, $sel), '', '', 0, 2);
        Cache::compteurRemettre($email, 'tentatives');
        Cache::compteurRemettre($email, 'demandes_code');
        return true;
    }

    /** aucun | choisi | provisoire | provisoire_expire | code_en_attente */
    public static function etatSecret(string $email): string
    {
        $l = self::ligneSecret(mb_strtolower(trim($email)));
        if (!$l) {
            return 'aucun';
        }
        $exp = (int) ($l['doit_changer'] ?? 0);
        $codeValide = $l['code_sel'] && (int) $l['code_expire'] > self::nowMs();
        if (!$l['mdp_sel']) {
            return $codeValide ? 'code_en_attente' : 'aucun';
        }
        if ($exp > 2 && self::nowMs() > $exp) {
            return 'provisoire_expire';
        }
        if ($exp === 2 || $exp > self::nowMs()) {
            return 'provisoire';
        }
        return $codeValide ? 'code_en_attente' : 'choisi';
    }

    public static function compteurs(string $email): array
    {
        return ['essais' => Cache::compteurActuel($email, 'tentatives'), 'demandes_code' => Cache::compteurActuel($email, 'demandes_code')];
    }

    /** Agent connecté : demande de changer l'adresse de contact ; un code part à la NOUVELLE adresse pour la confirmer. */
    public static function demanderEmailContact(array $user, string $adresse): array
    {
        $a = Annuaire::analyserEmail($adresse);
        $email = mb_strtolower((string) $user['email']);
        if (!$a['valide']) {
            throw self::erreur('Adresse e-mail invalide' . ($a['problemes'] ? ' : ' . $a['problemes'][0] : ''), 'ADRESSE');
        }
        $n = Cache::compteurActuel($email, 'changement_adresse');
        if ($n >= 3) {
            self::noter('code_limite', $email, "changement d'adresse : 3 demandes cette heure");
            throw self::erreur('Trop de demandes. Réessayez dans une heure.', 'LIMITE');
        }
        Cache::compteurIncrementer($email, 'changement_adresse', 3600);
        $code = (string) random_int(100000, 999999);
        $sel = bin2hex(random_bytes(16));
        Cache::put('EC_' . $email, json_encode(['a' => $a['propre'], 's' => $sel, 'h' => self::hash($code, $sel)], JSON_THROW_ON_ERROR), 1800);
        try {
            Mail::envoyerCode($a['propre'], (string) $user['nom'], $code, 30, 'adresse');
        } catch (\Throwable $err) {
            self::noter('code_echec', $email, "changement d'adresse : envoi impossible : " . $err->getMessage());
            throw self::erreur("Le code n'a pas pu être envoyé à cette adresse. Vérifiez-la ou contactez le secrétariat.", 'MAIL');
        }
        self::noter('email_contact_code', $email, 'code envoyé à ' . Mail::masquer($a['propre']));
        return ['masque' => Mail::masquer($a['propre'])];
    }

    public static function confirmerEmailContact(array $user, string $code): array
    {
        $email = mb_strtolower((string) $user['email']);
        $echec = self::limiter($email);
        $v = Cache::get('EC_' . $email);
        $o = $v !== null ? json_decode($v, true) : null;
        if (!$o || self::hash(trim($code), $o['s']) !== $o['h']) {
            $echec();
            self::noter('activation_echec', $email, "changement d'adresse : code " . ($o ? 'incorrect' : 'absent ou expiré'));
            throw self::erreur('Code invalide ou expiré');
        }
        Store::maj('Utilisateurs', ['email' => $user['email']], ['email_contact' => $o['a']]);
        Cache::remove('EC_' . $email);
        self::noter('email_contact', $email, "adresse de contact changée : " . Mail::masquer($o['a']));
        return ['email_contact' => $o['a']];
    }

    /** Administrateur : fixe l'adresse de contact d'un compte (nettoyée et vérifiée). */
    public static function definirEmailContact(string $email, string $adresse): string
    {
        if (!Store::utilisateur($email)) {
            throw self::erreur('Utilisateur inconnu');
        }
        $a = Annuaire::analyserEmail($adresse);
        if ($adresse !== '' && !$a['valide']) {
            throw self::erreur('Adresse e-mail invalide' . ($a['problemes'] ? ' : ' . $a['problemes'][0] : ''), 'ADRESSE');
        }
        Store::maj('Utilisateurs', ['email' => $email], ['email_contact' => $adresse !== '' ? $a['propre'] : '']);
        return $a['propre'];
    }

    public static function logout(string $token, string $rt = ''): void
    {
        if ($token !== '') {
            Db::pdo()->prepare('DELETE FROM sessions WHERE token = :t')->execute(['t' => hash('sha256', $token)]);
        }
        if ($rt !== '') {
            Db::pdo()->prepare('DELETE FROM remember_tokens WHERE token_hash = :h')->execute(['h' => hash('sha256', $rt)]);
        }
    }
}
