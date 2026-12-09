<?php
declare(strict_types=1);

namespace Ohub;

/** Profil personnel (port de Profil.gs) : champs que l'agent corrige lui-même, photo, applications accordées ou non, demandes d'accès. */
final class Profil
{
    private const PHOTO_MINI_MAX = 14000;
    private const PHOTO_MAX = 45000;

    /** Validation : rend ['champs' => [...]] des seules valeurs fournies, ou lève Erreur. @return array<string, string> */
    public static function valider(array $req): array
    {
        $champs = [];
        if (array_key_exists('nom_affiche', $req)) {
            $v = Annuaire::t($req['nom_affiche']);
            if (mb_strlen($v) > 60) {
                throw new Erreur('Nom : 60 caractères au plus.');
            }
            $champs['nom_affiche'] = $v;
        }
        if (array_key_exists('civilite', $req)) {
            $v = Annuaire::t($req['civilite']);
            if (mb_strlen($v) > 12) {
                throw new Erreur('Civilité : 12 caractères au plus.');
            }
            $champs['civilite'] = $v;
        }
        if (array_key_exists('telephone', $req)) {
            $v = Annuaire::t($req['telephone']);
            if ($v !== '' && !preg_match('/^[0-9+ ().\-]{6,20}$/', $v)) {
                throw new Erreur('Téléphone : chiffres, espaces, + ( ) . - (6 à 20 caractères).');
            }
            $champs['telephone'] = $v;
        }
        if (array_key_exists('date_integration', $req)) {
            $v = Annuaire::t($req['date_integration']);
            if ($v !== '' && (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) || Annuaire::dateIso($v) !== $v || $v > substr(Horloge::texte(), 0, 10))) {
                throw new Erreur("Date d'intégration : une date passée (jj/mm/aaaa).");
            }
            $champs['date_integration'] = $v;
        }
        if (array_key_exists('wifi_user', $req)) {
            $v = Annuaire::t($req['wifi_user']);
            if (mb_strlen($v) > 40 || preg_match('/\s/', $v)) {
                throw new Erreur('Identifiant Wi-Fi : 40 caractères au plus, sans espace.');
            }
            $champs['wifi_user'] = $v;
        }
        return $champs;
    }

    /** Applications du catalogue, accordées ou non d'après le menu de l'agent. */
    private static function acces(array $u): array
    {
        $menu = Droits::menu(Api::acces($u), Store::table('modules'), Store::table('applications'), $u['role'] ?? '');
        $ok = [];
        $accessibles = [];
        foreach ($menu as $m) {
            foreach ($m['apps'] as $a) {
                $ok[(string) $a['url']] = true;
                $accessibles[] = ['titre' => $a['titre'], 'emoji' => $a['emoji'] ?: '', 'url' => $a['url'], 'module' => $m['titre'], 'rubrique' => $a['rubrique'] ?: ''];
            }
        }
        $vus = [];
        $non = [];
        foreach (Store::table('applications') as $a) {
            $cle = $a['url'] !== '' ? $a['url'] : $a['titre'];
            if (isset($ok[$cle]) || isset($vus[$cle]) || $a['titre'] === '') {
                continue;
            }
            $vus[$cle] = true;
            $non[] = ['titre' => $a['titre'], 'emoji' => $a['emoji'], 'url' => $a['url'], 'description' => mb_substr($a['description'], 0, 200), 'module' => $a['module'], 'rubrique' => $a['rubrique']];
        }
        return ['accessibles' => $accessibles, 'non_accessibles' => $non];
    }

    public static function moi(array $u): array
    {
        $dem = array_values(array_filter(Store::table('demandes_acces'), static fn($r) => strtolower($r['email']) === strtolower((string) $u['email'])));
        usort($dem, static fn($a, $b) => strcmp($b['cree_le'], $a['cree_le']));
        $dem = array_map(static fn($r) => ['numero' => $r['numero'], 'titre' => $r['titre'], 'statut' => $r['statut'], 'cree_le' => $r['cree_le']], array_slice($dem, 0, 30));
        $o = Store::profil((string) $u['email']);
        return ['user' => Api::utilisateurPublic($u), 'photo' => $o && ($o['photo'] ?? '') !== '' ? $o['photo'] : '', 'acces' => self::acces($u), 'demandes' => $dem];
    }

    public static function maj(array $u, array $req): array
    {
        $champs = self::valider($req);
        if (!$champs) {
            throw new Erreur('Rien à enregistrer.');
        }
        $champs['maj_le'] = gmdate('Y-m-d\TH:i:s\Z', Horloge::maintenant());
        Store::majProfil((string) $u['email'], $champs);
        Store::journal('profil_maj', (string) $u['email'], implode(', ', array_diff(array_keys($champs), ['maj_le'])));
        return ['user' => Api::utilisateurPublic($u)];
    }

    public static function photo(array $u, array $req): array
    {
        $mini = (string) ($req['mini'] ?? '');
        $grand = (string) ($req['grand'] ?? '');
        if ($mini !== '' || $grand !== '') {
            $motif = '#^data:image/jpeg;base64,[A-Za-z0-9+/=]+$#';
            if (!preg_match($motif, $mini) || !preg_match($motif, $grand)) {
                throw new Erreur('Image non valable (JPEG attendu).');
            }
            if (strlen($mini) > self::PHOTO_MINI_MAX || strlen($grand) > self::PHOTO_MAX) {
                throw new Erreur('Image trop lourde : choisissez-en une plus petite.');
            }
        }
        Store::majProfil((string) $u['email'], ['photo_mini' => $mini, 'photo' => $grand, 'maj_le' => gmdate('Y-m-d\TH:i:s\Z', Horloge::maintenant())]);
        Store::journal('profil_photo', (string) $u['email'], $mini !== '' ? 'photo mise à jour' : 'photo retirée');
        return ['photo' => $grand];
    }

    /** Photos miniatures de tous les agents : { uid: image } (connexion requise). */
    public static function photosMini(): array
    {
        $par = [];
        foreach (Store::table('profils') as $p) {
            if ($p['photo_mini'] !== '') {
                $par[strtolower($p['email'])] = $p['photo_mini'];
            }
        }
        $out = [];
        foreach (Store::utilisateurs() as $x) {
            $m = $par[strtolower($x['email'])] ?? null;
            if ($m !== null && $x['uid'] !== '') {
                $out[$x['uid']] = $m;
            }
        }
        return ['photos' => $out ?: new \stdClass()];
    }
}
