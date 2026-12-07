<?php
declare(strict_types=1);

namespace Ohub;

/** Couche HTTP : CORS limité aux origines configurées, corps JSON (le jeton est dans le corps, pas de cookie), réponse JSON. */
final class Http
{
    private const TAILLE_MAX = 2 * 1024 * 1024;

    public static function repondre(array $donnees, int $statut = 200): never
    {
        http_response_code($statut);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        echo json_encode($donnees, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
        exit;
    }

    private static function cors(): void
    {
        $origine = $_SERVER['HTTP_ORIGIN'] ?? '';
        $permises = (array) Config::get('cors.origines', []);
        if ($origine !== '' && in_array($origine, $permises, true)) {
            header('Access-Control-Allow-Origin: ' . $origine);
            header('Vary: Origin');
            header('Access-Control-Allow-Methods: POST, GET, OPTIONS');
            header('Access-Control-Allow-Headers: Content-Type');
            header('Access-Control-Max-Age: 600');
        }
    }

    public static function servir(): never
    {
        try {
            self::cors();
        } catch (Erreur) {
            // configuration absente : on répond quand même proprement plus bas
        }
        $methode = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        if ($methode === 'OPTIONS') {
            http_response_code(204);
            exit;
        }
        if ($methode === 'GET') {
            self::repondre(['ok' => true, 'service' => 'O-Hub']);
        }
        if ($methode !== 'POST') {
            self::repondre(['ok' => false, 'erreur' => 'Méthode non permise', 'code' => 'METHODE'], 405);
        }
        $brut = file_get_contents('php://input', false, null, 0, self::TAILLE_MAX + 1);
        if ($brut === false || strlen($brut) > self::TAILLE_MAX) {
            self::repondre(['ok' => false, 'erreur' => 'Requête trop volumineuse', 'code' => 'REQUETE'], 413);
        }
        $req = json_decode($brut === '' ? '{}' : $brut, true);
        if (!is_array($req)) {
            self::repondre(['ok' => false, 'erreur' => 'Requête illisible', 'code' => 'REQUETE']);
        }
        self::repondre(Api::traiter($req));
    }
}
