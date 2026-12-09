<?php
declare(strict_types=1);

namespace Ohub;

/**
 * Authentification : PORT de Auth.gs. Les empreintes sont COMPATIBLES avec celles de la passerelle (même poivre, même sel,
 * même calcul) : les mots de passe déjà choisis par les agents continuent de fonctionner sans rien leur demander.
 * Seule différence : les sessions sont dans la table « sessions » (jeton stocké sous forme d'empreinte SHA-256), pas dans un cache.
 */
final class Auth
{
    public const SESSION_SECONDES = 6 * 3600;
    public const MAX_TENTATIVES = 5;
    public const FENETRE_SECONDES = 15 * 60;
    public const HASH_ITER = 2000;
    public const MDP_MIN = 4;
    public const MDP_DEFAUT = '0000';
    public const REMEMBER_JOURS = 30;
    public const CODE_ACTIVATION_HEURES = 48;
    public const CODE_EMAIL_MINUTES = 30;
    private const MAX_CODES_PAR_HEURE = 3;

    /** SHA-256 en base64 répété 2000 fois sur « poivre + sel + mot de passe » : identique à Auth.gs. */
    public static function hash(string $mdp, string $sel): string
    {
        $poivre = (string) Config::get('poivre', '');
        if ($poivre === '') {
            throw new Erreur('Configuration incomplète : « poivre » absent de config.local.php.', 'CONFIG');
        }
        $d = $poivre . $sel . $mdp;
        for ($i = 0; $i < self::HASH_ITER; $i++) {
            $d = base64_encode(hash('sha256', $d, true));
        }
        return $d;
    }

    private static function jeton(): string
    {
        return bin2hex(random_bytes(32));
    }

    private static function empreinteJeton(string $jeton): string
    {
        return hash('sha256', $jeton);
    }

    private static function sel(): string
    {
        return bin2hex(random_bytes(16));
    }

    private static function noter(string $action, ?string $email, string $detail = ''): void
    {
        Store::journal($action, $email ?? '', mb_substr($detail, 0, 200));
    }

    /** Adresse où envoyer les codes : « email_contact » si elle est valable, sinon l'adresse du compte nettoyée. */
    public static function adresseEnvoi(array $u): string
    {
        $c = Annuaire::analyserEmail($u['email_contact'] ?? '');
        if ($c['valide']) {
            return $c['propre'];
        }
        $d = Annuaire::analyserEmail($u['email'] ?? '');
        return $d['valide'] ? $d['propre'] : '';
    }

    private static function emailDe(array $u): string
    {
        return strtolower(trim((string) ($u['email'] ?? '')));
    }

    /** Lève LIMITE si l'adresse a déjà trop d'échecs récents ; sinon rend la fonction à appeler à chaque échec. */
    private static function limiter(string $email): \Closure
    {
        $n = Store::compterTentatives($email, 'connexion', self::FENETRE_SECONDES);
        if ($n >= self::MAX_TENTATIVES) {
            self::noter('connexion_bloque', $email, 'trop de tentatives (' . self::MAX_TENTATIVES . ' en ' . intdiv(self::FENETRE_SECONDES, 60) . ' min)');
            throw new Erreur('Trop de tentatives. Réessayez dans quelques minutes.', 'LIMITE');
        }
        return static fn() => Store::noterTentative($email, 'connexion');
    }

    private static function resoudre(mixed $ident): ?array
    {
        $ident = (string) ($ident ?? '');
        $u = Store::parUid($ident) ?? Store::utilisateur($ident);
        return $u && ($u['actif'] ?? '') !== '0' ? $u : null;
    }

    private static function controleMdp(mixed $mdp): void
    {
        if (mb_strlen((string) ($mdp ?? ''), 'UTF-8') < self::MDP_MIN) {
            throw new Erreur('Mot de passe : ' . self::MDP_MIN . ' caractères minimum');
        }
    }

    /** Code à 6 chiffres à usage unique ; seule son empreinte est gardée. Rend le code en clair. */
    private static function poserCode(string $email, int $dureeMs): string
    {
        $code = (string) random_int(100000, 999999);
        $sel = self::sel();
        $l = Store::secret($email);
        Store::ecrireSecret($email, $l['sel'] ?? '', $l['empreinte'] ?? '', $sel, self::hash($code, $sel), (string) (Horloge::ms() + $dureeMs), '1');
        return $code;
    }

    /** Administrateur : code de secours (48 h) à remettre de vive voix. */
    public static function emettreCode(string $email): string
    {
        $email = strtolower(trim($email));
        if (!Store::utilisateur($email)) {
            throw new Erreur('Utilisateur inconnu');
        }
        return self::poserCode($email, self::CODE_ACTIVATION_HEURES * 3600000);
    }

    /**
     * Recherche pour la page de connexion (publique) : au moins 3 lettres, 8 personnes au plus, jamais d'e-mail ni de numéro.
     * @return array{utilisateurs: array, plus: bool, court: bool}
     */
    public static function liste(mixed $q): array
    {
        $norm = Annuaire::norm($q);
        $mots = array_values(array_filter(explode(' ', $norm), static fn($m) => $m !== ''));
        if (strlen(str_replace(' ', '', $norm)) < 3) {
            return ['utilisateurs' => [], 'plus' => false, 'court' => true];
        }
        $trouves = [];
        foreach (Store::utilisateurs() as $u) {
            if (($u['actif'] ?? '') === '0' || ($u['uid'] ?? '') === '') {
                continue;
            }
            $nom = Annuaire::nomAffichable($u['nom'] ?? '', $u['email'] ?? '');
            $h = Annuaire::norm($nom);
            foreach ($mots as $m) {
                if (!str_contains($h, $m)) {
                    continue 2;
                }
            }
            $trouves[] = ['uid' => $u['uid'], 'nom' => $nom, 'service' => $u['service'] ?? ''];
        }
        $coll = class_exists(\Collator::class) ? new \Collator('fr') : null;
        usort($trouves, static fn($a, $b) => $coll ? $coll->compare($a['nom'], $b['nom']) : strcasecmp($a['nom'], $b['nom']));
        return ['utilisateurs' => array_slice($trouves, 0, 8), 'plus' => count($trouves) > 8, 'court' => false];
    }

    /** Première connexion ou mot de passe oublié : un code à usage unique (30 min) part par e-mail. */
    public static function demanderCode(mixed $ident): array
    {
        $u = self::resoudre($ident);
        if (!$u) {
            self::noter('code_echec', '', 'demande de code : identifiant inconnu (' . mb_substr((string) ($ident ?? ''), 0, 40) . ')');
            throw new Erreur('Utilisateur inconnu');
        }
        $email = self::emailDe($u);
        $dest = self::adresseEnvoi($u);
        if ($email === '') {
            self::noter('code_echec', '', 'aucune adresse e-mail pour ' . (($u['nom'] ?? '') ?: ($u['uid'] ?? '')));
            throw new Erreur('Aucune adresse e-mail pour ce compte : contactez le secrétariat.', 'SANS_EMAIL');
        }
        if ($dest === '') {
            self::noter('code_echec', $email, 'adresse e-mail inutilisable : ' . implode(', ', Annuaire::analyserEmail($u['email'])['problemes']));
            throw new Erreur("L'adresse e-mail enregistrée pour ce compte n'est pas valable. Connectez-vous avec le mot de passe fourni par le secrétariat (ou 0000) puis corrigez votre adresse sur la page d'accueil, ou contactez le secrétariat.", 'ADRESSE');
        }
        if (Store::compterTentatives($email, 'code', 3600) >= self::MAX_CODES_PAR_HEURE) {
            self::noter('code_limite', $email, '3 demandes de code déjà faites cette heure');
            throw new Erreur('Trop de demandes. Réessayez dans une heure.', 'LIMITE');
        }
        Store::noterTentative($email, 'code');
        $code = self::poserCode($email, self::CODE_EMAIL_MINUTES * 60000);
        try {
            Mail::envoyerCode($dest, (string) ($u['nom'] ?? ''), $code, self::CODE_EMAIL_MINUTES);
        } catch (\Throwable $e) {
            self::noter('code_echec', $email, 'envoi impossible : ' . $e->getMessage());
            throw new Erreur("Le code n'a pas pu être envoyé par e-mail : contactez le secrétariat (il peut vous remettre un code de secours).", 'MAIL');
        }
        self::noter('code_envoye', $email, 'envoyé à ' . Mail::masquer($dest) . ($dest !== $email ? ' (adresse de contact)' : ''));
        return ['masque' => Mail::masquer($dest), 'minutes' => self::CODE_EMAIL_MINUTES];
    }

    public static function activer(mixed $ident, mixed $code, mixed $mdp, mixed $remember): array
    {
        $u0 = self::resoudre($ident);
        if (!$u0) {
            self::noter('activation_echec', '', 'identifiant inconnu');
            throw new Erreur('Code invalide ou expiré');
        }
        $email = self::emailDe($u0);
        $echec = self::limiter($email);
        $l = Store::secret($email);
        $aucun = !$l || ($l['sel_code'] ?? '') === '';
        $expire = $l ? (float) ($l['code_expire'] ?: 0) : 0;
        if ($aucun || $expire < Horloge::ms() || !hash_equals((string) $l['empreinte_code'], self::hash((string) ($code ?? ''), $l['sel_code']))) {
            $echec();
            self::noter('activation_echec', $email, $aucun ? 'aucun code en attente' : ($expire < Horloge::ms() ? 'code expiré' : 'code incorrect'));
            throw new Erreur('Code invalide ou expiré');
        }
        self::controleMdp($mdp);
        $sel = self::sel();
        Store::ecrireSecret($email, $sel, self::hash((string) $mdp, $sel), '', '', '', '0');
        self::noter('activation', $email, 'mot de passe défini avec le code');
        return self::connecter($email, (bool) $remember);
    }

    /** Le mot de passe par défaut est-il offert à ce compte ? Actif, option active, pas de large visibilité (comme mdpDefautAutorise_). */
    private static function mdpDefautAutorise(array $u): bool
    {
        try {
            if (($u['actif'] ?? '') === '0' || !Parametres::optionActive('securite.mdp_defaut_auto')) {
                return false;
            }
            if (in_array(Droits::roleCanon($u['role'] ?? ''), ['secretariat', 'chef_division', 'chef_service', 'interim_chef_service'], true)) {
                return false;
            }
            return (Droits::resolve($u, Store::table('droits_role'), Store::table('exceptions'))['securite'] ?? 0) < 1;
        } catch (\Throwable) {
            return false;
        }
    }

    public static function login(mixed $ident, mixed $mdp, mixed $remember): array
    {
        $u0 = self::resoudre($ident);
        if (!$u0) {
            self::noter('connexion_echec', '', 'identifiant inconnu ou compte désactivé (' . mb_substr((string) ($ident ?? ''), 0, 40) . ')');
            throw new Erreur('Identifiant ou mot de passe incorrect');
        }
        $email = self::emailDe($u0);
        $echec = self::limiter($email);
        $l = Store::secret($email);
        $mdp = (string) ($mdp ?? '');
        if ((!$l || ($l['sel'] ?? '') === '') && $mdp === self::MDP_DEFAUT && self::mdpDefautAutorise($u0)) {
            $sel = self::sel();   // jamais connecté : « 0000 » (provisoire, sans expiration) ouvre le compte
            Store::ecrireSecret($email, $sel, self::hash(self::MDP_DEFAUT, $sel), '', '', '', '2');
            self::noter('mdp_defaut_auto', $email, 'mot de passe par défaut installé à la première connexion');
            $l = Store::secret($email);
        }
        if (!$l || ($l['sel'] ?? '') === '' || !hash_equals((string) $l['empreinte'], self::hash($mdp, $l['sel']))) {
            $echec();
            self::noter('connexion_echec', $email, !$l || ($l['sel'] ?? '') === '' ? 'aucun mot de passe défini (première connexion à faire)' : 'mot de passe incorrect');
            throw new Erreur('Identifiant ou mot de passe incorrect');
        }
        // doit_changer : 0 = choisi · 2 = provisoire sans expiration · > 2 = provisoire jusqu'à cette date (ms).
        $exp = (float) ($l['doit_changer'] ?: 0);
        if ($exp > 2 && Horloge::ms() > $exp) {
            self::noter('connexion_echec', $email, 'mot de passe par défaut expiré');
            throw new Erreur('Le mot de passe par défaut a expiré : utilisez « Première connexion ou mot de passe oublié ? ».', 'DEFAUT_EXPIRE');
        }
        return self::connecter($email, (bool) $remember);
    }

    private static function connecter(string $email, bool $remember): array
    {
        $u = Store::utilisateur($email);
        if (!$u || ($u['actif'] ?? '') === '0') {
            throw new Erreur('Compte désactivé');
        }
        $out = ['token' => self::ouvrirSession($email), 'user' => self::publique($u)];
        Store::journal('connexion', $email, $remember ? 'rester connecté' : '');
        if ($remember) {
            $out['remember'] = self::emettreRemember($email);
        }
        return $out;
    }

    private static function ouvrirSession(string $email): string
    {
        $t = self::jeton();
        Store::creerSession(self::empreinteJeton($t), $email, 'session', self::SESSION_SECONDES);
        return $t;
    }

    /** « Rester connecté » : jeton long, 30 jours, à usage unique (renouvelé à chaque reprise). */
    private static function emettreRemember(string $email): string
    {
        $t = self::jeton();
        Store::creerSession(self::empreinteJeton($t), $email, 'memorise', self::REMEMBER_JOURS * 86400);
        return $t;
    }

    public static function reprendre(mixed $rt): array
    {
        $rt = (string) ($rt ?? '');
        $h = self::empreinteJeton($rt);
        $email = $rt === '' ? null : Store::emailDeSession($h, 'memorise');
        if ($email === null) {
            throw new Erreur('Session expirée', 'SESSION');
        }
        Store::supprimerSession($h);
        $u = Store::utilisateur($email);
        if (!$u || ($u['actif'] ?? '') === '0') {
            throw new Erreur('Compte désactivé', 'SESSION');
        }
        return ['token' => self::ouvrirSession($u['email']), 'user' => self::publique($u), 'remember' => self::emettreRemember($u['email'])];
    }

    public static function userFromToken(mixed $token): array
    {
        $token = (string) ($token ?? '');
        $email = $token === '' ? null : Store::emailDeSession(self::empreinteJeton($token), 'session');
        if ($email === null) {
            throw new Erreur('Session expirée', 'SESSION');
        }
        $u = Store::utilisateur($email);
        if (!$u || ($u['actif'] ?? '') === '0') {
            throw new Erreur('Compte désactivé', 'SESSION');
        }
        return $u;
    }

    /** « 123456789012345678 » → « 1234••••••5678 » : la fiche n'affiche jamais le NIN en entier. */
    private static function masquerNin(mixed $v): string
    {
        $x = (string) preg_replace('/\s+/u', '', (string) ($v ?? ''));
        $n = mb_strlen($x, 'UTF-8');
        return $n < 8 ? ($x !== '' ? '••••' : '') : mb_substr($x, 0, 4) . '••••••' . mb_substr($x, -4);
    }

    public static function publique(array $u): array
    {
        return [
            'email' => $u['email'], 'nom' => Annuaire::nomAffichable($u['nom'] ?? '', $u['email']), 'civilite' => $u['civilite'] ?? '',
            'matricule' => $u['matricule'] ?? '', 'role' => $u['role'] ?? '', 'service' => $u['service'] ?? '', 'fonction' => $u['fonction'] ?? '',
            'dependance' => $u['dependance'] ?? '', 'telephone' => $u['telephone'] ?? '', 'email_contact' => $u['email_contact'] ?? '',
            'sona' => $u['sona'] ?? '', 'date_integration' => Annuaire::dateIso($u['date_integration'] ?? ''),
            'wifi_user' => $u['wifi_user'] ?? '', 'sap' => $u['sap'] ?? '', 'nin_masque' => self::masquerNin($u['nin'] ?? ''),
            'nin_renseigne' => trim((string) ($u['nin'] ?? '')) !== '',
        ];
    }

    /** true si le compte utilise encore le mot de passe par défaut (non expiré). */
    public static function estParDefaut(string $email): bool
    {
        $l = Store::secret(strtolower($email));
        $v = $l ? (float) ($l['doit_changer'] ?: 0) : 0;
        return $v === 2.0 || $v > Horloge::ms();
    }

    /** Changer son mot de passe (connecté) : l'ancien est exigé ; le mot de passe par défaut ne peut pas être réutilisé. */
    public static function changerMdp(mixed $token, mixed $ancien, mixed $nouveau): array
    {
        $u = self::userFromToken($token);
        $email = self::emailDe($u);
        $echec = self::limiter($email);
        $l = Store::secret($email);
        if (!$l || ($l['sel'] ?? '') === '' || !hash_equals((string) $l['empreinte'], self::hash((string) ($ancien ?? ''), $l['sel']))) {
            $echec();
            throw new Erreur('Ancien mot de passe incorrect');
        }
        self::controleMdp($nouveau);
        if ((string) $nouveau === self::MDP_DEFAUT) {
            throw new Erreur('Choisissez un autre mot de passe que celui par défaut');
        }
        $sel = self::sel();
        Store::ecrireSecret($email, $sel, self::hash((string) $nouveau, $sel), '', '', '', '0');
        Store::journal('mdp_change', $email, '');
        return [];
    }

    /** Changer son adresse de contact : un code part à la NOUVELLE adresse (30 min), l'adresse ne change qu'une fois le code saisi. */
    public static function demanderEmailContact(array $u, mixed $adresse): array
    {
        $a = Annuaire::analyserEmail($adresse);
        $email = self::emailDe($u);
        if (!$a['valide']) {
            throw new Erreur('Adresse e-mail invalide' . ($a['problemes'] ? ' : ' . $a['problemes'][0] : ''), 'ADRESSE');
        }
        if (Store::compterTentatives('ec:' . $email, 'code', 3600) >= self::MAX_CODES_PAR_HEURE) {
            self::noter('code_limite', $email, "changement d'adresse : 3 demandes cette heure");
            throw new Erreur('Trop de demandes. Réessayez dans une heure.', 'LIMITE');
        }
        Store::noterTentative('ec:' . $email, 'code');
        $code = (string) random_int(100000, 999999);
        $sel = self::sel();
        Store::poserCodeContact($email, $a['propre'], $sel, self::hash($code, $sel), self::CODE_EMAIL_MINUTES * 60);
        try {
            Mail::envoyerCode($a['propre'], (string) ($u['nom'] ?? ''), $code, self::CODE_EMAIL_MINUTES, 'adresse');
        } catch (\Throwable $e) {
            self::noter('code_echec', $email, "changement d'adresse : envoi impossible : " . $e->getMessage());
            throw new Erreur("Le code n'a pas pu être envoyé à cette adresse. Vérifiez-la ou contactez le secrétariat.", 'MAIL');
        }
        self::noter('email_contact_code', $email, 'code envoyé à ' . Mail::masquer($a['propre']));
        return ['masque' => Mail::masquer($a['propre'])];
    }

    public static function confirmerEmailContact(array $u, mixed $code): array
    {
        $email = self::emailDe($u);
        $echec = self::limiter($email);
        $o = Store::codeContact($email);
        if (!$o || !hash_equals($o['empreinte'], self::hash(trim((string) ($code ?? '')), $o['sel']))) {
            $echec();
            self::noter('activation_echec', $email, "changement d'adresse : code " . ($o ? 'incorrect' : 'absent ou expiré'));
            throw new Erreur('Code invalide ou expiré');
        }
        Store::majEmailContact($email, $o['adresse']);
        Store::effacerCodeContact($email);
        self::noter('email_contact', $email, 'adresse de contact changée : ' . Mail::masquer($o['adresse']));
        return ['email_contact' => $o['adresse']];
    }

    public static function logout(mixed $token, mixed $rt): void
    {
        foreach ([$token, $rt] as $t) {
            if (is_string($t) && $t !== '') {
                Store::supprimerSession(self::empreinteJeton($t));
            }
        }
    }
}
