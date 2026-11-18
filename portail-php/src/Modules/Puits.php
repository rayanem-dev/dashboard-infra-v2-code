<?php
declare(strict_types=1);

namespace Portail\Modules;

use Portail\Auth\Auth;
use Portail\Auth\Droits;
use Portail\Core\ApiException;
use Portail\Core\Db;
use Portail\Core\Store;

/**
 * Port partiel de apps-script/gateway/Puits.gs : la carte des puits est stockée dans la table « puits » (une
 * ligne par lieu) plutôt que dans l'onglet « Puits » du classeur, ce qui remplace puitsFeuille_/puitsLire_ par
 * de simples requêtes SQL. Les fonctions PURES de validation et de fusion (puitsValider_, puitsCle_,
 * puitsFusionner_, puitsRemplacer_) sont reprises à l'identique pour garder le même comportement si on importe
 * un fichier plus tard. NON PORTÉ ICI (voir MIGRATION.md) : puits_importer (fusion en masse) et puits_tuiles
 * (relief mis en cache depuis Drive) — ce dernier suppose un proxy de tuiles à écrire séparément.
 */
final class Puits
{
    public static function cle(?string $s): string
    {
        return mb_strtoupper(preg_replace('/\s+/', '', trim((string) $s)) ?? '');
    }

    private static function nombre(mixed $v): ?float
    {
        $t = str_replace([' ', ','], ['', '.'], (string) $v);
        if ($t === '') {
            return null;
        }
        return is_numeric($t) ? (float) $t : null;
    }

    /** @return array{uwi:string,famille:string,lat:float,lon:float,x:?float,y:?float,td:int,type:string,commentaire:string}|null */
    public static function valider(array $p): ?array
    {
        $uwi = mb_substr(trim((string) ($p['uwi'] ?? '')), 0, 40);
        $lat = self::nombre($p['lat'] ?? null);
        $lon = self::nombre($p['lon'] ?? null);
        if ($uwi === '' || $lat === null || $lon === null || $lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
            return null;
        }
        preg_match('/^[A-Za-z]+/', $uwi, $m);
        return [
            'uwi' => $uwi,
            'famille' => isset($m[0]) ? mb_strtoupper($m[0]) : '?',
            'lat' => round($lat, 7),
            'lon' => round($lon, 7),
            'x' => self::nombre($p['x'] ?? null),
            'y' => self::nombre($p['y'] ?? null),
            'td' => (int) round(self::nombre($p['td'] ?? null) ?? 0),
            'type' => mb_substr(trim((string) ($p['type'] ?? '')), 0, 30),
            'commentaire' => mb_substr(trim((string) ($p['commentaire'] ?? '')), 0, 300),
        ];
    }

    private static function egal(array $a, array $b): bool
    {
        return $a['lat'] === $b['lat'] && $a['lon'] === $b['lon']
            && (float) ($a['x'] ?? 0) === (float) ($b['x'] ?? 0) && (float) ($a['y'] ?? 0) === (float) ($b['y'] ?? 0)
            && (int) ($a['td'] ?? 0) === (int) ($b['td'] ?? 0)
            && ($b['type'] === '' || $b['type'] === $a['type']) && ($b['commentaire'] === '' || $b['commentaire'] === $a['commentaire']);
    }

    /**
     * @param array $existants @param array $importes
     * @return array{ajoutes:array,modifies:array,inchanges:array,retires:array,doublons:string[],resultat:array}
     */
    public static function fusionner(array $existants, array $importes, bool $retirer): array
    {
        $index = [];
        foreach ($existants as $p) {
            $index[self::cle($p['uwi'])] = $p;
        }
        $res = [];
        $ajoutes = [];
        $modifies = [];
        $inchanges = [];
        $doublons = [];
        $vus = [];
        foreach ($importes as $p) {
            $k = self::cle($p['uwi']);
            if (isset($vus[$k])) {
                $doublons[] = $p['uwi'];
                continue;
            }
            $vus[$k] = true;
            $ex = $index[$k] ?? null;
            if ($ex === null) {
                $ajoutes[] = $p;
                $res[] = $p;
            } elseif (self::egal($ex, $p)) {
                $inchanges[] = $ex;
                $res[] = $ex;
            } else {
                $modifies[] = ['avant' => $ex, 'apres' => $p];
                $res[] = array_merge($ex, $p, ['uwi' => $ex['uwi'], 'type' => $p['type'] ?: ($ex['type'] ?? ''), 'commentaire' => $p['commentaire'] ?: ($ex['commentaire'] ?? '')]);
            }
        }
        $retires = [];
        foreach ($existants as $p) {
            if (!isset($vus[self::cle($p['uwi'])])) {
                if ($retirer) {
                    $retires[] = $p;
                } else {
                    $res[] = $p;
                }
            }
        }
        usort($res, fn ($a, $b) => strcmp($a['uwi'], $b['uwi']));
        return ['ajoutes' => $ajoutes, 'modifies' => $modifies, 'inchanges' => $inchanges, 'retires' => $retires, 'doublons' => $doublons, 'resultat' => $res];
    }

    /**
     * Ajoute ou remplace UN lieu dans une liste en mémoire ; refuse un nom déjà pris par un AUTRE lieu.
     * @return array{liste:array,ajout:bool,ancien:?array}
     */
    public static function remplacer(array $liste, string $ancienCle, array $lieu): array
    {
        $cle = self::cle($lieu['uwi']);
        $ac = self::cle($ancienCle);
        $pos = -1;
        foreach ($liste as $i => $p) {
            if ($ac !== '' && self::cle($p['uwi']) === $ac) {
                $pos = $i;
            }
        }
        foreach ($liste as $i => $p) {
            if (self::cle($p['uwi']) === $cle && $i !== $pos) {
                throw new ApiException('Un lieu porte déjà le nom « ' . $p['uwi'] . ' »');
            }
        }
        if ($ac !== '' && $pos < 0) {
            throw new ApiException('Lieu introuvable : rechargez la carte');
        }
        if ($pos >= 0) {
            $ancien = $liste[$pos];
            $liste[$pos] = array_merge($ancien, $lieu);
            return ['liste' => $liste, 'ajout' => false, 'ancien' => $ancien];
        }
        $liste[] = $lieu;
        return ['liste' => $liste, 'ajout' => true, 'ancien' => null];
    }

    private static function droit(string $token, int $min): array
    {
        $u = Auth::userFromToken($token);
        $acces = Droits::resolve($u, Store::table('DroitsRole'), Store::table('Exceptions'));
        if (($acces['puits'] ?? 0) < $min) {
            throw new ApiException('Droits insuffisants', 'DROITS');
        }
        return $u;
    }

    public static function liste(string $token): array
    {
        $u = self::droit($token, 1);
        $lignes = Db::pdo()->query('SELECT uwi, famille, lat, lon, x, y, td, type, commentaire, maj_le FROM puits')->fetchAll();
        $maj = '';
        foreach ($lignes as $p) {
            if ((string) $p['maj_le'] > $maj) {
                $maj = (string) $p['maj_le'];
            }
        }
        $acces = Droits::resolve($u, Store::table('DroitsRole'), Store::table('Exceptions'));
        return [
            'puits' => array_map(fn ($p) => [
                'uwi' => $p['uwi'], 'famille' => $p['famille'], 'lat' => (float) $p['lat'], 'lon' => (float) $p['lon'],
                'x' => $p['x'] !== null ? (float) $p['x'] : null, 'y' => $p['y'] !== null ? (float) $p['y'] : null,
                'td' => (int) $p['td'], 'type' => (string) $p['type'], 'commentaire' => (string) $p['commentaire'],
            ], $lignes),
            'peut_importer' => ($acces['puits'] ?? 0) >= 2,
            'maj' => $maj,
            'genere' => (new \DateTimeImmutable())->format('c'),
        ];
    }

    public static function enregistrer(string $token, array $lieu, string $ancienUwi = ''): array
    {
        $u = self::droit($token, 2);
        $valide = self::valider($lieu);
        if (!$valide) {
            throw new ApiException('Nom, latitude et longitude sont obligatoires (latitude entre -90 et 90, longitude entre -180 et 180)');
        }
        $existants = array_map(fn ($p) => self::valider($p) ?? [], Db::pdo()->query('SELECT * FROM puits')->fetchAll());
        // remplacer() ne sert ici qu'à vérifier l'unicité du nom et à retrouver l'ancien lieu en cas de renommage :
        // comme côté Puits.gs, le formulaire envoie tous les champs à chaque sauvegarde, donc l'enregistrement
        // retenu est toujours exactement $valide (jamais fusionné avec l'ancien, à l'inverse de fusionner()).
        $r = self::remplacer($existants, $ancienUwi, $valide);
        $maintenant = (new \DateTimeImmutable())->format('Y-m-d H:i:s');
        $cle = $valide;
        Db::pdo()->prepare(
            'INSERT INTO puits (uwi, famille, lat, lon, x, y, td, type, commentaire, maj_par, maj_le) VALUES (:uwi, :famille, :lat, :lon, :x, :y, :td, :type, :commentaire, :par, :le)
             ON DUPLICATE KEY UPDATE famille = :famille2, lat = :lat2, lon = :lon2, x = :x2, y = :y2, td = :td2, type = :type2, commentaire = :commentaire2, maj_par = :par2, maj_le = :le2'
        )->execute([
            'uwi' => $cle['uwi'], 'famille' => $cle['famille'], 'lat' => $cle['lat'], 'lon' => $cle['lon'], 'x' => $cle['x'], 'y' => $cle['y'],
            'td' => $cle['td'], 'type' => $cle['type'], 'commentaire' => $cle['commentaire'], 'par' => $u['email'], 'le' => $maintenant,
            'famille2' => $cle['famille'], 'lat2' => $cle['lat'], 'lon2' => $cle['lon'], 'x2' => $cle['x'], 'y2' => $cle['y'],
            'td2' => $cle['td'], 'type2' => $cle['type'], 'commentaire2' => $cle['commentaire'], 'par2' => $u['email'], 'le2' => $maintenant,
        ]);
        if (!$r['ajout'] && self::cle($r['ancien']['uwi']) !== self::cle($valide['uwi'])) {
            Db::pdo()->prepare('DELETE FROM puits WHERE uwi = :u')->execute(['u' => $r['ancien']['uwi']]);
        }
        Store::journal($r['ajout'] ? 'puits_ajout' : 'puits_modif', $u['email'], $valide['uwi'] . (!$r['ajout'] ? ' (avant : ' . $r['ancien']['uwi'] . ')' : ''));
        return ['ajout' => $r['ajout'], 'uwi' => $valide['uwi']];
    }

    public static function supprimer(string $token, string $uwi): array
    {
        $u = self::droit($token, 2);
        $st = Db::pdo()->prepare('SELECT uwi FROM puits WHERE uwi = :u');
        $st->execute(['u' => $uwi]);
        $trouve = $st->fetchColumn();
        if (!$trouve) {
            throw new ApiException('Lieu introuvable : rechargez la carte');
        }
        Db::pdo()->prepare('DELETE FROM puits WHERE uwi = :u')->execute(['u' => $trouve]);
        Store::journal('puits_suppr', $u['email'], (string) $trouve);
        return ['uwi' => $trouve];
    }
}
