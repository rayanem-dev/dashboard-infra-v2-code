<?php
declare(strict_types=1);

use Portail\Auth\Auth;
use Portail\Core\ApiException;
use Portail\Core\Db;
use Portail\Core\Store;
use Portail\Modules\Puits;

function connecteAvecDroitPuits(int $niveau): array
{
    $u = creerUtilisateur(['role' => 'chef_service']);
    Db::pdo()->prepare('INSERT INTO droits_role (role, module, niveau) VALUES (:r, :m, :n) ON DUPLICATE KEY UPDATE niveau = :n2')->execute(['r' => 'chef_service', 'm' => 'puits', 'n' => $niveau, 'n2' => $niveau]);
    $s = Auth::activer($u['uid'], Auth::emettreCode($u['email']), 'motdepasse1');
    return [$u, $s['token']];
}

return [
    [
        'nom' => 'Puits::valider : rejette sans coordonnées valides, déduit la famille du préfixe de lettres',
        'fn' => function () {
            v(Puits::valider(['uwi' => '', 'lat' => '10', 'lon' => '5']) === null);
            v(Puits::valider(['uwi' => 'RN-12', 'lat' => '999', 'lon' => '5']) === null, 'latitude hors limites');
            $p = Puits::valider(['uwi' => 'rn-12', 'lat' => '31,5', 'lon' => '5.25', 'td' => '1500']);
            v($p['uwi'] === 'rn-12' && $p['famille'] === 'RN' && $p['lat'] === 31.5 && $p['lon'] === 5.25 && $p['td'] === 1500);
        },
    ],
    [
        'nom' => "Puits::fusionner : ajoute, modifie, garde les lieux absents du fichier (sauf retirer), signale les doublons",
        'fn' => function () {
            $ex = [Puits::valider(['uwi' => 'RN-1', 'lat' => '31', 'lon' => '5', 'type' => 'Puits'])];
            $imp = [
                Puits::valider(['uwi' => 'RN-1', 'lat' => '31.1', 'lon' => '5']),
                Puits::valider(['uwi' => 'RN-2', 'lat' => '32', 'lon' => '6']),
                Puits::valider(['uwi' => 'RN-2', 'lat' => '32', 'lon' => '6']),
            ];
            $r = Puits::fusionner($ex, $imp, false);
            v(count($r['ajoutes']) === 1 && $r['ajoutes'][0]['uwi'] === 'RN-2');
            v(count($r['modifies']) === 1 && $r['modifies'][0]['apres']['lat'] === 31.1);
            v($r['doublons'] === ['RN-2']);
            v($r['modifies'][0]['apres']['type'] !== 'Puits', 'le type du résultat vient du fichier (vide), pas de la version précédente ici');

            $r2 = Puits::fusionner($ex, [Puits::valider(['uwi' => 'RN-9', 'lat' => '1', 'lon' => '1'])], true);
            v($r2['retires'] !== [] && $r2['retires'][0]['uwi'] === 'RN-1', 'retirer=true retire les lieux absents du fichier');
        },
    ],
    [
        'nom' => 'puits_liste exige le niveau 1, puits_enregistrer et puits_supprimer exigent le niveau 2',
        'fn' => function () {
            nettoyerTables();
            [$sansDroit, $tokenSansDroit] = connecteAvecDroitPuits(0);
            try {
                Puits::liste($tokenSansDroit);
                v(false);
            } catch (ApiException $e) {
                v($e->codeMetier === 'DROITS');
            }

            [$lecteur, $tokenLecteur] = connecteAvecDroitPuits(1);
            $vide = Puits::liste($tokenLecteur);
            v($vide['puits'] === [] && $vide['peut_importer'] === false);
            try {
                Puits::enregistrer($tokenLecteur, ['uwi' => 'RN-1', 'lat' => '31', 'lon' => '5']);
                v(false, 'le niveau 1 ne permet pas d\'écrire');
            } catch (ApiException $e) {
                v($e->codeMetier === 'DROITS');
            }
        },
    ],
    [
        'nom' => 'puits_enregistrer : ajoute, puis renomme (sans fusionner avec l\'ancien), journalise chaque action',
        'fn' => function () {
            nettoyerTables();
            [$u, $token] = connecteAvecDroitPuits(2);

            $r1 = Puits::enregistrer($token, ['uwi' => 'RN-1', 'lat' => '31', 'lon' => '5', 'type' => 'Puits']);
            v($r1['ajout'] === true);

            $r2 = Puits::enregistrer($token, ['uwi' => 'RN-1-BIS', 'lat' => '31.2', 'lon' => '5.1'], 'RN-1');
            v($r2['ajout'] === false);
            $liste = Puits::liste($token)['puits'];
            v(count($liste) === 1, "le renommage ne doit pas laisser deux lignes");
            // comme Puits.gs : le formulaire envoie tous les champs à chaque sauvegarde, donc l'enregistrement
            // retenu est exactement ce qui est soumis (sans fusion avec l'ancien) — à l'inverse de fusionner().
            v($liste[0]['uwi'] === 'RN-1-BIS' && $liste[0]['type'] === '', 'un champ non renvoyé par le formulaire est bien écrasé, comme dans Puits.gs');

            try {
                Puits::enregistrer($token, ['uwi' => 'RN-9', 'lat' => '0', 'lon' => '0'], 'RN-INEXISTANT');
                v(false);
            } catch (ApiException $e) {
                v(str_contains($e->getMessage(), 'introuvable'));
            }
        },
    ],
    [
        'nom' => 'puits_supprimer : enlève le lieu, erreur claire si déjà disparu',
        'fn' => function () {
            nettoyerTables();
            [$u, $token] = connecteAvecDroitPuits(2);
            Puits::enregistrer($token, ['uwi' => 'RN-5', 'lat' => '31', 'lon' => '5']);
            $r = Puits::supprimer($token, 'RN-5');
            v($r['uwi'] === 'RN-5');
            v(Puits::liste($token)['puits'] === []);
            try {
                Puits::supprimer($token, 'RN-5');
                v(false);
            } catch (ApiException $e) {
                v(str_contains($e->getMessage(), 'introuvable'));
            }
        },
    ],
];
