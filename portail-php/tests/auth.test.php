<?php
declare(strict_types=1);

use Portail\Auth\Auth;
use Portail\Auth\AuthException;
use Portail\Core\Db;
use Portail\Core\Store;

return [
    [
        'nom' => 'activer + login : code valide installe le mot de passe, puis login ouvre une session',
        'fn' => function () {
            nettoyerTables();
            Store::definirParametre('securite.mdp_defaut_auto', '0');
            $u = creerUtilisateur();
            $code = Auth::emettreCode($u['email']);
            $r = Auth::activer($u['uid'], $code, 'motdepasse1');
            v($r['token'] !== '', 'activer() doit renvoyer un jeton de session');
            v($r['user']['email'] === $u['email']);

            $r2 = Auth::login($u['email'], 'motdepasse1');
            v($r2['token'] !== '' && $r2['token'] !== $r['token'], 'login() ouvre une NOUVELLE session');

            $depuisToken = Auth::userFromToken($r2['token']);
            v($depuisToken['email'] === $u['email']);
        },
    ],
    [
        'nom' => "login : mauvais mot de passe refusé, et bloqué après MAX_TENTATIVES essais",
        'fn' => function () {
            nettoyerTables();
            $u = creerUtilisateur();
            Auth::activer($u['uid'], Auth::emettreCode($u['email']), 'bonmdp12');
            for ($i = 0; $i < 5; $i++) {
                try {
                    Auth::login($u['email'], 'faux');
                    v(false, 'un mauvais mot de passe doit toujours échouer');
                } catch (AuthException $e) {
                    v($e->codeMetier === 'ERR' || $e->codeMetier === 'LIMITE');
                }
            }
            try {
                Auth::login($u['email'], 'bonmdp12');
                v(false, 'après 5 échecs, même le bon mot de passe doit être bloqué par la limite');
            } catch (AuthException $e) {
                v($e->codeMetier === 'LIMITE');
            }
        },
    ],
    [
        'nom' => "login : mot de passe par défaut « 0000 » seulement si l'option est active et le rôle n'est pas sensible",
        'fn' => function () {
            nettoyerTables();
            Store::definirParametre('securite.mdp_defaut_auto', '1');
            $agent = creerUtilisateur(['role' => 'agent']);
            $r = Auth::login($agent['email'], '0000');
            v($r['token'] !== '', "0000 doit ouvrir le compte d'un agent quand l'option est active");

            $secretaire = creerUtilisateur(['role' => 'secretariat']);
            try {
                Auth::login($secretaire['email'], '0000');
                v(false, '0000 ne doit jamais ouvrir un compte secrétariat');
            } catch (AuthException $e) {
                v($e->getMessage() === 'Identifiant ou mot de passe incorrect');
            }
        },
    ],
    [
        'nom' => "changerMdp : exige l'ancien mot de passe, refuse de reprendre le mot de passe par défaut",
        'fn' => function () {
            nettoyerTables();
            $u = creerUtilisateur();
            $s = Auth::activer($u['uid'], Auth::emettreCode($u['email']), 'ancien123');
            try {
                Auth::changerMdp($s['token'], 'mauvais', 'nouveau123');
                v(false);
            } catch (AuthException $e) {
                v($e->getMessage() === 'Ancien mot de passe incorrect');
            }
            try {
                Auth::changerMdp($s['token'], 'ancien123', '0000');
                v(false);
            } catch (AuthException $e) {
                v(str_contains($e->getMessage(), 'par défaut'));
            }
            Auth::changerMdp($s['token'], 'ancien123', 'nouveau123');
            $r = Auth::login($u['email'], 'nouveau123');
            v($r['token'] !== '');
        },
    ],
    [
        'nom' => 'rester connecté : reprendre() ouvre une session et renouvelle le jeton (usage unique)',
        'fn' => function () {
            nettoyerTables();
            $u = creerUtilisateur();
            $s = Auth::activer($u['uid'], Auth::emettreCode($u['email']), 'motdepasse1', true);
            v(!empty($s['remember']), 'remember=true doit renvoyer un jeton « rester connecté »');
            $r = Auth::reprendre($s['remember']);
            v($r['user']['email'] === $u['email']);
            try {
                Auth::reprendre($s['remember']);
                v(false, 'le jeton « rester connecté » est à usage unique');
            } catch (AuthException $e) {
                v($e->codeMetier === 'SESSION');
            }
        },
    ],
    [
        'nom' => 'usurper : un administrateur ouvre une session au nom d\'un autre compte, jamais du sien',
        'fn' => function () {
            nettoyerTables();
            $admin = creerUtilisateur(['role' => 'secretariat']);
            $cible = creerUtilisateur();
            $r = Auth::usurper($admin, $cible['email']);
            v($r['user']['email'] === $cible['email']);
            v(Auth::estUsurpation($r['token']) === true);

            try {
                Auth::usurper($admin, $admin['email']);
                v(false, 'un administrateur ne peut pas usurper son propre compte');
            } catch (AuthException $e) {
                v($e->getMessage() === "C'est déjà votre compte");
            }
        },
    ],
    [
        'nom' => "logout : invalide la session et le jeton « rester connecté »",
        'fn' => function () {
            nettoyerTables();
            $u = creerUtilisateur();
            $s = Auth::activer($u['uid'], Auth::emettreCode($u['email']), 'motdepasse1', true);
            Auth::logout($s['token'], $s['remember']);
            try {
                Auth::userFromToken($s['token']);
                v(false);
            } catch (AuthException $e) {
                v($e->codeMetier === 'SESSION');
            }
            try {
                Auth::reprendre($s['remember']);
                v(false);
            } catch (AuthException $e) {
                v($e->codeMetier === 'SESSION');
            }
        },
    ],
    [
        'nom' => 'etatSecret : aucun → code_en_attente → choisi, puis provisoire après définirMdpAdmin',
        'fn' => function () {
            nettoyerTables();
            $u = creerUtilisateur();
            v(Auth::etatSecret($u['email']) === 'aucun');
            $code = Auth::emettreCode($u['email']);
            v(Auth::etatSecret($u['email']) === 'code_en_attente');
            Auth::activer($u['uid'], $code, 'motdepasse1');
            v(Auth::etatSecret($u['email']) === 'choisi');
            Auth::definirMdpAdmin($u['email'], 'provisoire1');
            v(Auth::etatSecret($u['email']) === 'provisoire');
        },
    ],
];
