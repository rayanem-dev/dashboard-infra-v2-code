<?php
declare(strict_types=1);

/**
 * API JSON — même contrat que apps-script/gateway/Main.gs :
 *   POST /  avec un corps JSON  { action, token?, ...paramètres }
 *   Réponse : { ok: true, ... } ou { ok: false, erreur, code }.
 * Les pages existantes (js/api.js) peuvent pointer GATEWAY_URL ici sans changer d'appel.
 *
 * État : seules les actions listées dans ROUTES ci-dessous sont portées. Tout le reste du catalogue de
 * Main.gs (planning, organigramme, affectations, simulation, rapports, administration, pause, envoi externe
 * des 5 applications séparées…) n'est PAS ENCORE porté ici — voir portail-php/MIGRATION.md pour la liste
 * précise et l'ordre proposé. Une action non reconnue renvoie { ok:false, code:'ACTION_INCONNUE' } plutôt que
 * de faire semblant de la traiter.
 */

require __DIR__ . '/../vendor/autoload.php';

use Portail\Auth\Auth;
use Portail\Auth\AuthException;
use Portail\Auth\Droits;
use Portail\Core\ApiException;
use Portail\Core\Bootstrap;
use Portail\Core\Config;
use Portail\Core\Store;
use Portail\Modules\Puits;

Config::charger();

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    echo json_encode(['ok' => true, 'service' => 'Portail Infrastructure RNS — passerelle PHP/MySQL (voir MIGRATION.md)'], JSON_UNESCAPED_UNICODE);
    exit;
}

/** Actions accessibles sans session (page de connexion publique) — même liste que Main.gs route_(). */
const ACTIONS_PUBLIQUES = ['liste', 'demanderCode', 'login', 'activer', 'reprendre', 'logout'];

function route(array $req): array
{
    Bootstrap::chargerRoles();
    $action = (string) ($req['action'] ?? '');
    $token = (string) ($req['token'] ?? '');

    if ($token !== '' && !in_array($action, ACTIONS_PUBLIQUES, true)) {
        try {
            $up = Auth::userFromToken($token);
        } catch (\Throwable) {
            $up = null;
        }
        if ($up && Droits::roleCanon($up['role']) === 'prestataire' && !preg_match('/^(me|menu|changer_mdp|email_contact_|puits_liste$|puits_tuiles$)/', $action)) {
            throw new ApiException('Droits insuffisants', 'DROITS');
        }
    }

    return match ($action) {
        'liste' => Auth::liste((string) ($req['q'] ?? '')),
        'demanderCode' => Auth::demanderCode((string) ($req['ident'] ?? '')),
        'login' => Auth::login((string) ($req['ident'] ?? ''), (string) ($req['mdp'] ?? ''), (bool) ($req['remember'] ?? false)),
        'activer' => Auth::activer((string) ($req['ident'] ?? ''), (string) ($req['code'] ?? ''), (string) ($req['mdp'] ?? ''), (bool) ($req['remember'] ?? false)),
        'reprendre' => Auth::reprendre((string) ($req['rt'] ?? '')),
        'logout' => (function () use ($req) { Auth::logout((string) ($req['token'] ?? ''), (string) ($req['rt'] ?? '')); return []; })(),
        'changer_mdp' => Auth::changerMdp($token, (string) ($req['ancien'] ?? ''), (string) ($req['nouveau'] ?? '')),
        'me' => (function () use ($token) {
            $u = Auth::userFromToken($token);
            return ['user' => array_merge(Auth::publique($u), ['uid' => (string) ($u['uid'] ?? '')]), 'acces' => Droits::resolve($u, Store::table('DroitsRole'), Store::table('Exceptions'))];
        })(),
        'menu' => (function () use ($token) {
            $u = Auth::userFromToken($token);
            $acces = Droits::resolve($u, Store::table('DroitsRole'), Store::table('Exceptions'));
            return ['menu' => Droits::menu($acces, Store::table('Modules'), Store::table('Applications'), $u['role'])];
        })(),
        'puits_liste' => Puits::liste($token),
        'puits_enregistrer' => Puits::enregistrer($token, (array) ($req['lieu'] ?? []), (string) ($req['ancien_uwi'] ?? '')),
        'puits_supprimer' => Puits::supprimer($token, (string) ($req['uwi'] ?? '')),
        default => throw new ApiException("Action inconnue ou pas encore portée dans cette version PHP : « $action » (voir MIGRATION.md)", 'ACTION_INCONNUE'),
    };
}

$corps = file_get_contents('php://input') ?: '{}';
try {
    $req = json_decode($corps, true, flags: JSON_THROW_ON_ERROR);
    $out = array_merge(['ok' => true], route(is_array($req) ? $req : []));
} catch (AuthException|ApiException $e) {
    $out = ['ok' => false, 'erreur' => $e->getMessage(), 'code' => $e->codeMetier];
} catch (\Throwable $e) {
    $out = ['ok' => false, 'erreur' => $e->getMessage(), 'code' => 'ERR'];
}

echo json_encode($out, JSON_UNESCAPED_UNICODE);
