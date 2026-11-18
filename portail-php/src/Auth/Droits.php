<?php
declare(strict_types=1);

namespace Portail\Auth;

/**
 * Port fidèle de apps-script/gateway/Droits.gs (fonctions pures). Voir le fichier d'origine pour les commentaires
 * détaillés sur les niveaux (0 aucun, 1 lecture, 2 saisie, 3 administration) et la « vision » des cartes du menu.
 */
final class Droits
{
    /** @var string[] */
    public static array $ROLES = [
        'agent', 'conducteur', 'dessinateur', 'chef_atelier', 'ingenieur', 'chef_service', 'interim_chef_service', 'cadre_sup', 'chef_division',
        'ordonnateur', 'cpm', 'secretariat', 'stagiaire', 'prestataire', 'guest',
    ];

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

    /** Ses deux applications + son planning et sa simulation (jamais l'organigramme complet). */
    public const APPS_PRESTATAIRE = ['badges.html', 'prise-en-charge.html', 'planning.html', 'simulation.html'];

    /** @var array<string,int> */
    public static array $PLAFOND = ['guest' => 1, 'stagiaire' => 1, 'prestataire' => 2];

    /** @var array<string,string[]> */
    public static array $INTERDITS = [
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

    public const RANGS = [
        'secretariat' => 0, 'chef_division' => 1, 'cadre_sup' => 2, 'chef_service' => 3, 'interim_chef_service' => 4, 'cpm' => 5, 'ordonnateur' => 6,
        'chef_atelier' => 7, 'ingenieur' => 8, 'dessinateur' => 9, 'conducteur' => 10, 'agent' => 11, 'dsp' => 12, 'stagiaire' => 12, 'prestataire' => 13, 'guest' => 14,
    ];

    public const LIBELLES_RANGS = [
        'secretariat' => 'Secrétariat', 'chef_division' => 'Chef de division', 'cadre_sup' => 'Cadre supérieur', 'chef_service' => 'Chef de service',
        'interim_chef_service' => 'Chef de service (intérim)', 'cpm' => 'Cellule Passation de marché', 'ordonnateur' => 'Ordonnateur', 'chef_atelier' => "Chef d'atelier",
        'ingenieur' => 'Ingénieur', 'dessinateur' => 'Dessinateur', 'conducteur' => 'Conducteur des travaux', 'agent' => 'Agent', 'dsp' => 'DSP',
        'stagiaire' => 'Stagiaire', 'prestataire' => 'Prestataire', 'guest' => 'Invité (lecture seule)',
    ];

    private const VISION_ANCIENNE = ['secretariat', 'chef_division', 'cadre_sup', 'interim_chef_service', 'ordonnateur', 'ingenieur', 'conducteur', 'agent', 'stagiaire', 'prestataire', 'guest'];

    private static function norm(?string $s): string
    {
        return mb_strtolower(trim((string) $s));
    }

    /** @return array{id:string,libelle:string,niveau_max:int,interdits:string[]}[] */
    public static function rolesParDefaut(): array
    {
        return array_map(fn (string $id) => [
            'id' => $id,
            'libelle' => self::LIBELLES[$id] ?? $id,
            'niveau_max' => self::$PLAFOND[$id] ?? 0,
            'interdits' => self::$INTERDITS[$id] ?? [],
        ], self::$ROLES);
    }

    /**
     * Remplace rôles/plafonds/interdits par ceux de la table « roles » (modifiable par l'administrateur).
     * @param array{id:string,niveau_max?:int|string,interdits?:string[]}[] $defs
     */
    public static function configurer(array $defs): void
    {
        $src = $defs !== [] ? $defs : self::rolesParDefaut();
        self::$ROLES = [];
        self::$PLAFOND = [];
        self::$INTERDITS = [];
        foreach ($src as $r) {
            $id = self::roleCanon($r['id'] ?? ($r['libelle'] ?? ''));
            if ($id === '' || in_array($id, self::$ROLES, true)) {
                continue;
            }
            self::$ROLES[] = $id;
            $n = (int) ($r['niveau_max'] ?? 0);
            if ($n >= 1 && $n <= 2) {
                self::$PLAFOND[$id] = $n;
            }
            $i = array_values(array_filter(array_map(fn ($m) => self::norm($m), $r['interdits'] ?? [])));
            if ($i !== []) {
                self::$INTERDITS[$id] = $i;
            }
        }
    }

    /** @param string[] $idsExistants @param string[] $idsModules */
    public static function validerRole(array $def, array $idsExistants, array $idsModules, bool $creation): string
    {
        $id = self::roleCanon($def['id'] ?? ($def['libelle'] ?? ''));
        if (!preg_match('/^[a-z0-9_]{2,30}$/', $id)) {
            return 'Identifiant invalide : 2 à 30 lettres, chiffres ou _';
        }
        if ($creation && in_array($id, $idsExistants, true)) {
            return 'Ce rôle existe déjà';
        }
        if (trim((string) ($def['libelle'] ?? '')) === '') {
            return 'Donnez un nom au rôle';
        }
        $n = (int) ($def['niveau_max'] ?? 0);
        if (!in_array($n, [0, 1, 2, 3], true)) {
            return 'Niveau maximum invalide';
        }
        foreach ($def['interdits'] ?? [] as $m) {
            if (!in_array(self::norm($m), $idsModules, true)) {
                return 'Module inconnu : ' . $m;
            }
        }
        return '';
    }

    public static function roleCanon(?string $r): string
    {
        $s = self::norm($r);
        $s = \Normalizer::normalize($s, \Normalizer::FORM_D) ?: $s;
        $s = preg_replace('/\p{Mn}/u', '', $s) ?? $s;
        $s = preg_replace('/[_-]+/', ' ', $s) ?? $s;
        $s = trim(preg_replace('/\s+/', ' ', $s) ?? $s);
        return self::ALIAS[$s] ?? str_replace(' ', '_', $s);
    }

    private static function permis(?string $role, string $module): bool
    {
        return !in_array(self::norm($module), self::$INTERDITS[self::roleCanon($role)] ?? [], true);
    }

    private static function plafonner(?string $role, int $niveau): int
    {
        $p = self::$PLAFOND[self::roleCanon($role)] ?? 0;
        return $p ? min($niveau, $p) : $niveau;
    }

    /**
     * @param array{email:string,role:string} $user
     * @param array{role:string,module:string,niveau:int|string}[] $droitsRole
     * @param array{email:string,module:string,niveau:int|string}[] $exceptions
     * @return array<string,int>
     */
    public static function resolve(array $user, array $droitsRole, array $exceptions): array
    {
        $res = [];
        $role = self::roleCanon($user['role'] ?? '');
        foreach ($droitsRole as $d) {
            if (self::roleCanon($d['role']) !== $role) {
                continue;
            }
            $n = (int) $d['niveau'];
            $m = self::norm($d['module']);
            if ($n > ($res[$m] ?? 0)) {
                $res[$m] = $n;
            }
        }
        $email = self::norm($user['email'] ?? '');
        $retraits = [];
        foreach ($exceptions as $x) {
            if (self::norm($x['email']) !== $email) {
                continue;
            }
            $m = self::norm($x['module']);
            $n = (int) $x['niveau'];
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

    public static function rang(?string $role): int
    {
        return self::RANGS[self::roleCanon($role)] ?? 11;
    }

    public static function visionDe(mixed $x): ?string
    {
        if ($x === '' || $x === null) {
            return null;
        }
        $s = trim((string) $x);
        if (preg_match('/^\d+$/', $s)) {
            $n = (int) $s;
            return $n >= 0 && $n < count(self::VISION_ANCIENNE) ? self::VISION_ANCIENNE[$n] : null;
        }
        $r = self::roleCanon($s);
        return array_key_exists($r, self::RANGS) ? $r : null;
    }

    /** @return string[] */
    public static function rolesDe(?string $x): array
    {
        $parts = preg_split('/[,;]/', (string) $x) ?: [];
        return array_values(array_filter(array_map(fn ($r) => self::roleCanon($r), $parts)));
    }

    /**
     * Menu : modules accessibles (triés) avec leurs applications.
     * @param array<string,int> $acces
     * @param array{id:string,titre:string,icone:string,ordre:int|string,actif:int|string}[] $catalogue
     * @param array{module:string,titre:string,nom?:string,description:string,emoji:string,url:string,niveau_min:int|string,actif:int|string,roles?:string,vision?:string,rubrique?:string,ordre?:int|string|null}[] $applications
     */
    public static function menu(array $acces, array $catalogue, array $applications, ?string $role): array
    {
        $rc = self::roleCanon($role);
        $modules = array_values(array_filter($catalogue, fn ($m) => ($acces[self::norm($m['id'])] ?? 0) >= 1 && (string) ($m['actif'] ?? '1') !== '0'));
        usort($modules, fn ($a, $b) => ((int) ($a['ordre'] ?? 0)) - ((int) ($b['ordre'] ?? 0)));
        return array_map(function ($m) use ($acces, $applications, $rc) {
            $niv = $acces[self::norm($m['id'])];
            $apps = array_values(array_filter($applications, function ($x) use ($m, $niv, $rc) {
                if (self::norm($x['module']) !== self::norm($m['id']) || $niv < (int) ($x['niveau_min'] ?? 1) || (string) ($x['actif'] ?? '1') === '0') {
                    return false;
                }
                $liste = self::rolesDe($x['roles'] ?? '');
                return $liste === [] || in_array($rc, $liste, true);
            }));
            $apps = array_values(array_filter($apps, function ($x) use ($rc) {
                $v = self::visionDe($x['vision'] ?? '');
                return $v === null || self::rang($rc) <= self::RANGS[$v];
            }));
            $apps = array_values(array_filter($apps, fn ($x) => $rc !== 'prestataire' || in_array((string) $x['url'], self::APPS_PRESTATAIRE, true)));
            $apps = array_map(fn ($x) => [
                'titre' => trim((string) ($x['nom'] ?? '')) !== '' ? trim((string) $x['nom']) : $x['titre'],
                'description' => $x['description'],
                'emoji' => $x['emoji'],
                'url' => $x['url'],
                'rubrique' => (string) ($x['rubrique'] ?? ''),
                'ordre' => ($x['ordre'] ?? '') === '' || $x['ordre'] === null || !is_numeric($x['ordre']) ? '' : (int) $x['ordre'],
            ], $apps);
            return ['id' => $m['id'], 'titre' => $m['titre'], 'icone' => $m['icone'], 'niveau' => $niv, 'apps' => $apps];
        }, $modules);
    }

    public static function verifier(?string $role = null, ?int $niveau = null, ?string $module = null): string
    {
        if ($role !== null && !in_array(self::roleCanon($role), self::$ROLES, true)) {
            return 'Rôle inconnu';
        }
        if ($niveau !== null && !in_array($niveau, [0, 1, 2, 3], true)) {
            return 'Niveau invalide (0 à 3)';
        }
        if ($role !== null && $module !== null && $niveau !== null && $niveau > 0 && !self::permis($role, $module)) {
            return 'Ce rôle ne peut pas accéder à ce module';
        }
        if ($role !== null && $niveau !== null && !empty(self::$PLAFOND[self::roleCanon($role)]) && $niveau > self::$PLAFOND[self::roleCanon($role)]) {
            return 'Niveau maximum pour ce rôle : ' . self::$PLAFOND[self::roleCanon($role)];
        }
        return '';
    }
}
