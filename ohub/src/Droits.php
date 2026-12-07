<?php
declare(strict_types=1);

namespace Ohub;

/**
 * Calcul des privilèges : PORT À L'IDENTIQUE de apps-script/gateway/Droits.gs (même logique, mêmes résultats ;
 * tests/droits_diff_test.php compare les deux versions sur les mêmes données).
 *
 * Un MODULE est un ensemble de logiciels. Niveaux : 0 = aucun, 1 = lecture, 2 = saisie, 3 = administration du module.
 */
final class Droits
{
    private const ROLES_ORIGINE = ['agent', 'conducteur', 'dessinateur', 'chef_atelier', 'ingenieur', 'chef_service', 'interim_chef_service', 'cadre_sup', 'chef_division',
        'ordonnateur', 'cpm', 'secretariat', 'stagiaire', 'prestataire', 'guest'];
    private const ALIAS = [
        'secretaire' => 'secretariat', 'secretariat' => 'secretariat',
        'chef division' => 'chef_division', 'chef de division' => 'chef_division',
        'chef service' => 'chef_service', 'chef de service' => 'chef_service',
        'interim chef service' => 'interim_chef_service', 'interim chef de service' => 'interim_chef_service',
        'chef atelier' => 'chef_atelier', 'chef d atelier' => 'chef_atelier',
        'cadre sup' => 'cadre_sup', 'cadre superieur' => 'cadre_sup',
        'ordonateur' => 'ordonnateur', 'ordonnateur' => 'ordonnateur',
        'conducteur' => 'conducteur', 'conducteur des travaux' => 'conducteur', 'conducteur de travaux' => 'conducteur',
        'dessinateur' => 'dessinateur', 'agent' => 'agent', 'cpm' => 'cpm', 'stagiaire' => 'stagiaire',
        'prestataire' => 'prestataire', 'invite' => 'guest', 'guest' => 'guest', 'visiteur' => 'guest',
    ];
    /** Un prestataire ne voit que ces applications (règle appliquée côté serveur). */
    private const APPS_PRESTATAIRE = ['badges.html', 'prise-en-charge.html', 'planning.html', 'simulation.html'];
    private const PLAFOND_ORIGINE = ['guest' => 1, 'stagiaire' => 1, 'prestataire' => 2];
    private const INTERDITS_ORIGINE = [
        'guest' => ['securite', 'rh', 'admin', 'planning', 'badges'],
        'stagiaire' => ['securite', 'rh', 'admin', 'badges'],
        'prestataire' => ['securite', 'rh', 'admin'],
    ];
    private const LIBELLES = [
        'agent' => 'Agent', 'conducteur' => 'Conducteur des travaux', 'dessinateur' => 'Dessinateur', 'chef_atelier' => "Chef d'atelier", 'ingenieur' => 'Ingénieur',
        'chef_service' => 'Chef de service', 'interim_chef_service' => 'Chef de service (intérim)', 'cadre_sup' => 'Cadre supérieur',
        'chef_division' => 'Chef de division', 'ordonnateur' => 'Ordonnateur', 'cpm' => 'Cellule Passation de marché',
        'secretariat' => 'Secrétariat', 'stagiaire' => 'Stagiaire', 'prestataire' => 'Prestataire', 'guest' => 'Invité (lecture seule)',
    ];
    /** Échelle du secrétariat (0 = le plus haut). « stagiaire » (absent de l'échelle d'origine) est au rang de DSP. */
    public const RANGS = ['secretariat' => 0, 'chef_division' => 1, 'cadre_sup' => 2, 'chef_service' => 3, 'interim_chef_service' => 4, 'cpm' => 5, 'ordonnateur' => 6,
        'chef_atelier' => 7, 'ingenieur' => 8, 'dessinateur' => 9, 'conducteur' => 10, 'agent' => 11, 'dsp' => 12, 'stagiaire' => 12, 'prestataire' => 13, 'guest' => 14];
    private const VISION_ANCIENNE = ['secretariat', 'chef_division', 'cadre_sup', 'interim_chef_service', 'ordonnateur', 'ingenieur', 'conducteur', 'agent', 'stagiaire', 'prestataire', 'guest'];

    /** @var string[] */
    private static array $roles = [];
    /** @var array<string, int> */
    private static array $plafond = [];
    /** @var array<string, string[]> */
    private static array $interdits = [];
    /** @var array<int, array{id: string, libelle: string, niveau_max: int, interdits: string[]}> */
    private static array $infos = [];
    private static bool $pret = false;

    private static function bas(mixed $s): string
    {
        return mb_strtolower(trim((string) ($s ?? '')), 'UTF-8');
    }

    private static function pret(): void
    {
        if (!self::$pret) {
            self::configurer([]);
            self::$infos = self::rolesParDefaut();
        }
    }

    /** @return array<int, array{id: string, libelle: string, niveau_max: int, interdits: string[]}> */
    public static function rolesParDefaut(): array
    {
        $out = [];
        foreach (self::ROLES_ORIGINE as $id) {
            $out[] = ['id' => $id, 'libelle' => self::LIBELLES[$id] ?? $id, 'niveau_max' => self::PLAFOND_ORIGINE[$id] ?? 0, 'interdits' => self::INTERDITS_ORIGINE[$id] ?? []];
        }
        return $out;
    }

    /** Remplace la liste des rôles, plafonds et modules interdits (onglet « Roles »). Liste vide → définitions d'origine. */
    public static function configurer(array $defs): void
    {
        self::$pret = true;
        $src = $defs ?: self::rolesParDefaut();
        self::$roles = [];
        self::$plafond = [];
        self::$interdits = [];
        foreach ($src as $r) {
            $id = self::roleCanon($r['id'] ?? '');
            if ($id === '' || in_array($id, self::$roles, true)) {
                continue;
            }
            self::$roles[] = $id;
            $n = (float) ($r['niveau_max'] ?? 0);
            if ($n >= 1 && $n <= 2) {
                self::$plafond[$id] = (int) $n;
            }
            $i = array_values(array_filter(array_map([self::class, 'bas'], (array) ($r['interdits'] ?? [])), static fn($x) => $x !== ''));
            if ($i) {
                self::$interdits[$id] = $i;
            }
        }
    }

    /** Équivalent de chargerRoles_ : lit la table « roles » (valeurs d'origine si elle est vide). */
    public static function charger(): void
    {
        try {
            $lignes = Store::table('roles');
        } catch (\Throwable) {
            $lignes = [];
        }
        $defs = [];
        foreach ($lignes as $r) {
            $id = self::roleCanon($r['id'] ?? '');
            if ($id === '') {
                continue;
            }
            $defs[] = [
                'id' => $id,
                'libelle' => (string) (($r['libelle'] ?? '') !== '' ? $r['libelle'] : $r['id']),
                'niveau_max' => (int) ((float) ($r['niveau_max'] ?? 0)),
                'interdits' => array_values(array_filter(array_map([self::class, 'bas'], preg_split('/[,;]/', (string) ($r['interdits'] ?? '')) ?: []), static fn($x) => $x !== '')),
            ];
        }
        if ($defs && !array_filter($defs, static fn($d) => $d['id'] === 'secretariat')) {
            $defs[] = ['id' => 'secretariat', 'libelle' => 'Secrétariat', 'niveau_max' => 0, 'interdits' => []];
        }
        self::configurer($defs);
        self::$infos = $defs ?: self::rolesParDefaut();
    }

    public static function libelleRole(mixed $role): string
    {
        self::pret();
        $c = self::roleCanon($role);
        foreach (self::$infos as $i) {
            if ($i['id'] === $c) {
                return $i['libelle'];
            }
        }
        return (string) ($role ?? '');
    }

    public static function roleCanon(mixed $r): string
    {
        $s = self::bas($r);
        if (class_exists(\Normalizer::class)) {
            $s = \Normalizer::normalize($s, \Normalizer::FORM_D) ?: $s;
        }
        $s = (string) preg_replace('/[\x{0300}-\x{036F}]/u', '', $s);
        $s = (string) preg_replace('/[_-]+/', ' ', $s);
        $s = trim((string) preg_replace('/\s+/', ' ', $s));
        return self::ALIAS[$s] ?? str_replace(' ', '_', $s);
    }

    private static function permis(mixed $role, mixed $module): bool
    {
        return !in_array(self::bas($module), self::$interdits[self::roleCanon($role)] ?? [], true);
    }

    private static function plafonner(mixed $role, int $niveau): int
    {
        $p = self::$plafond[self::roleCanon($role)] ?? 0;
        return $p ? min($niveau, $p) : $niveau;
    }

    /**
     * Niveau par module accessible : droits du rôle + exceptions individuelles (niveau 0 = retrait explicite, il l'emporte toujours),
     * avec interdits et plafonds de sécurité du rôle.
     * @return array<string, int>
     */
    public static function resolve(array $user, array $droitsRole, array $exceptions): array
    {
        self::pret();
        $res = [];
        $role = self::roleCanon($user['role'] ?? '');
        foreach ($droitsRole as $d) {
            if (self::roleCanon($d['role'] ?? '') !== $role) {
                continue;
            }
            $n = (int) ((float) ($d['niveau'] ?? 0));
            $m = self::bas($d['module'] ?? '');
            if ($n > ($res[$m] ?? 0)) {
                $res[$m] = $n;
            }
        }
        $email = self::bas($user['email'] ?? '');
        $retraits = [];
        foreach ($exceptions as $x) {
            if (self::bas($x['email'] ?? '') !== $email) {
                continue;
            }
            $m = self::bas($x['module'] ?? '');
            $n = (int) ((float) ($x['niveau'] ?? 0));
            if ($n === 0) {
                $retraits[$m] = true;
            } elseif ($n > ($res[$m] ?? 0)) {
                $res[$m] = $n;
            }
        }
        foreach (array_keys($retraits) as $m) {
            unset($res[$m]);
        }
        foreach (array_keys($res) as $m) {
            if (!self::permis($role, $m)) {
                unset($res[$m]);
                continue;
            }
            $res[$m] = self::plafonner($role, $res[$m]);
            if ($res[$m] < 1) {
                unset($res[$m]);
            }
        }
        return $res;
    }

    public static function rang(mixed $role): int
    {
        return self::RANGS[self::roleCanon($role)] ?? 11;
    }

    /** Rôle-seuil d'une carte (identifiant) ou null si tous. Accepte l'ancien nombre 0–10. */
    public static function visionDe(mixed $x): ?string
    {
        if ($x === '' || $x === null) {
            return null;
        }
        if (preg_match('/^\d+$/', trim((string) $x))) {
            $n = (int) $x;
            return ($n >= 0 && $n < count(self::VISION_ANCIENNE)) ? self::VISION_ANCIENNE[$n] : null;
        }
        $r = self::roleCanon($x);
        return isset(self::RANGS[$r]) ? $r : null;
    }

    /** @return string[] */
    public static function rolesDe(mixed $x): array
    {
        $out = [];
        foreach (preg_split('/[,;]/', (string) ($x ?? '')) ?: [] as $p) {
            $r = self::roleCanon($p);
            if ($r !== '') {
                $out[] = $r;
            }
        }
        return $out;
    }

    /**
     * Menu : modules accessibles (triés) avec leurs applications (niveau minimal atteint ET rôle autorisé si une liste est définie).
     * @param array<string, int> $acces
     */
    public static function menu(array $acces, array $catalogue, array $applications, mixed $role): array
    {
        self::pret();
        $rc = self::roleCanon($role);
        $modules = array_values(array_filter($catalogue, static fn($m) => ($acces[self::bas($m['id'] ?? '')] ?? 0) >= 1 && (string) ($m['actif'] ?? '') !== '0'));
        usort($modules, static fn($a, $b) => ((float) ($a['ordre'] ?? 0)) <=> ((float) ($b['ordre'] ?? 0)));
        $out = [];
        foreach ($modules as $m) {
            $niv = $acces[self::bas($m['id'])];
            $apps = [];
            foreach ($applications as $x) {
                if (self::bas($x['module'] ?? '') !== self::bas($m['id'])) {
                    continue;
                }
                $min = (float) ($x['niveau_min'] ?? 0);
                if ($niv < ($min != 0.0 ? $min : 1)) {
                    continue;
                }
                if ((string) ($x['actif'] ?? '') === '0') {
                    continue;   // actif = 0 : carte masquée pour tous (organisation du menu)
                }
                $liste = self::rolesDe($x['roles'] ?? '');
                if ($liste && !in_array($rc, $liste, true)) {
                    continue;
                }
                $v = self::visionDe($x['vision'] ?? '');
                if ($v !== null && !(self::rang($rc) <= self::RANGS[$v])) {
                    continue;
                }
                if ($rc === 'prestataire' && !in_array((string) ($x['url'] ?? ''), self::APPS_PRESTATAIRE, true)) {
                    continue;
                }
                $nom = trim((string) ($x['nom'] ?? ''));
                $ordre = $x['ordre'] ?? '';
                $apps[] = [
                    'titre' => $nom !== '' ? $nom : ($x['titre'] ?? ''),
                    'description' => $x['description'] ?? '',
                    'emoji' => $x['emoji'] ?? '',
                    'url' => $x['url'] ?? '',
                    'rubrique' => (string) ($x['rubrique'] ?? ''),
                    'ordre' => ($ordre === '' || $ordre === null || !is_numeric($ordre)) ? '' : $ordre + 0,
                ];
            }
            $out[] = ['id' => $m['id'], 'titre' => $m['titre'] ?? '', 'icone' => $m['icone'] ?? '', 'niveau' => $niv, 'apps' => $apps];
        }
        return $out;
    }
}
