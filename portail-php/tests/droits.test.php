<?php
declare(strict_types=1);

use Portail\Auth\Droits;

return [
    [
        'nom' => 'roleCanon : alias et accents (comme Droits.gs)',
        'fn' => function () {
            v(Droits::roleCanon('Secrétaire') === 'secretariat');
            v(Droits::roleCanon('Chef de Service') === 'chef_service');
            v(Droits::roleCanon('  Cadre   Sup ') === 'cadre_sup');
            v(Droits::roleCanon('inconnu_total') === 'inconnu_total');
        },
    ],
    [
        'nom' => 'resolve : droits du rôle + exceptions (ajout et retrait niveau 0)',
        'fn' => function () {
            $user = ['email' => 'a@x.dz', 'role' => 'agent'];
            $droitsRole = [['role' => 'agent', 'module' => 'puits', 'niveau' => 2], ['role' => 'agent', 'module' => 'rh', 'niveau' => 1]];
            $exceptions = [['email' => 'a@x.dz', 'module' => 'signalement', 'niveau' => 3], ['email' => 'a@x.dz', 'module' => 'puits', 'niveau' => 0]];
            $res = Droits::resolve($user, $droitsRole, $exceptions);
            v(!isset($res['puits']), 'le retrait niveau 0 doit effacer le droit du rôle');
            v($res['rh'] === 1);
            v($res['signalement'] === 3);
        },
    ],
    [
        'nom' => 'resolve : plafond et modules interdits pour guest/stagiaire/prestataire',
        'fn' => function () {
            $user = ['email' => 'g@x.dz', 'role' => 'guest'];
            $droitsRole = [['role' => 'guest', 'module' => 'puits', 'niveau' => 3], ['role' => 'guest', 'module' => 'admin', 'niveau' => 2]];
            $res = Droits::resolve($user, $droitsRole, []);
            v($res['puits'] === 1, 'plafond guest = 1');
            v(!isset($res['admin']), 'admin est interdit à guest');
        },
    ],
    [
        'nom' => 'menu : filtre par niveau, rôle autorisé, vision et carte des prestataires',
        'fn' => function () {
            $acces = ['puits' => 2, 'badges' => 1];
            $catalogue = [['id' => 'puits', 'titre' => 'Puits', 'icone' => '🛢️', 'ordre' => 1, 'actif' => 1], ['id' => 'badges', 'titre' => 'Badges', 'icone' => '🪪', 'ordre' => 2, 'actif' => 1]];
            $apps = [
                ['module' => 'puits', 'titre' => 'Carte des puits', 'description' => '', 'emoji' => '🛢️', 'url' => 'puits.html', 'niveau_min' => 1, 'actif' => 1, 'roles' => '', 'vision' => ''],
                ['module' => 'puits', 'titre' => 'Admin puits', 'description' => '', 'emoji' => '🛢️', 'url' => 'puits-admin.html', 'niveau_min' => 3, 'actif' => 1, 'roles' => '', 'vision' => ''],
                ['module' => 'badges', 'titre' => 'Badges', 'description' => '', 'emoji' => '🪪', 'url' => 'badges.html', 'niveau_min' => 1, 'actif' => 1, 'roles' => '', 'vision' => ''],
            ];
            $m = Droits::menu($acces, $catalogue, $apps, 'prestataire');
            $urls = array_merge(...array_map(fn ($x) => array_column($x['apps'], 'url'), $m));
            v(in_array('badges.html', $urls, true), 'badges.html est autorisé aux prestataires');
            v(!in_array('puits-admin.html', $urls, true), 'niveau 3 non atteint (niveau max 2) exclut la carte admin');
            // un prestataire n'a jamais puits.html même avec le niveau requis, car hors APPS_PRESTATAIRE
            v(!in_array('puits.html', $urls, true), "puits.html n'est pas dans la liste des applications ouvertes aux prestataires");
        },
    ],
];
