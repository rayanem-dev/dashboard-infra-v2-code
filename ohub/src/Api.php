<?php
declare(strict_types=1);

namespace Ohub;

/**
 * Routeur des actions, même contrat que la passerelle : requête {action, token, ...} → réponse {ok: true, ...} ou {ok: false, erreur, code}.
 * Les actions pas encore portées répondent clairement « pas encore disponible » (code NON_PORTEE) au lieu de planter.
 */
final class Api
{
    /** Un prestataire n'a droit qu'à ces actions, quels que soient ses droits de module (copie de ACTIONS_PRESTATAIRE_). */
    private const ACTIONS_PRESTATAIRE = '/^(changer_mdp|me|menu|profil_moi|profil_enregistrer|profil_maj|profil_photo|photos_mini|acces_demander|profil_correction|email_contact_\w+|badges_donnees|badges_numeroter|badges_personnes_sauver|badges_entreprises_sauver|badges_enquetes_saisir|pec|diffusion_options|planning\w*|situation|rotation_enregistrer|reliquat_enregistrer|modif_\w+|simu_\w+|visavis_\w+)$/';
    private const SANS_SESSION = '/^(liste|demanderCode|login|activer|reprendre|logout)$/';

    /** @return array<string, mixed> */
    public static function traiter(mixed $req): array
    {
        try {
            if (!is_array($req)) {
                throw new Erreur('Requête illisible', 'REQUETE');
            }
            return ['ok' => true] + self::route($req);
        } catch (Erreur $e) {
            return ['ok' => false, 'erreur' => $e->getMessage(), 'code' => $e->codeErreur];
        } catch (\Throwable $e) {
            // Rien de technique dans la réponse (chemins, requêtes SQL…) : le détail va seulement au journal d'erreurs du serveur.
            error_log('O-Hub : ' . get_class($e) . ' : ' . $e->getMessage() . ' @ ' . basename($e->getFile()) . ':' . $e->getLine());
            return ['ok' => false, 'erreur' => 'Erreur interne. Réessayez ou contactez le secrétariat.', 'code' => 'ERR'];
        }
    }

    private static function route(array $req): array
    {
        // Seules des chaînes sont acceptées pour l'action, le jeton et l'identifiant : un tableau envoyé à la place est ignoré.
        foreach (['action', 'token', 'ident', 'mdp', 'code', 'ancien', 'nouveau', 'rt', 'q', 'email', 'adresse', 'mini', 'grand', 'nom_affiche', 'civilite', 'telephone', 'date_integration', 'wifi_user'] as $k) {
            if (isset($req[$k]) && !is_scalar($req[$k])) {
                $req[$k] = '';
            }
        }
        $action = (string) ($req['action'] ?? '');
        $token = $req['token'] ?? null;
        Droits::charger();
        if ($token && !preg_match(self::SANS_SESSION, $action)) {
            try {
                $up = Auth::userFromToken($token);
            } catch (Erreur) {
                $up = null;
            }
            if ($up && Droits::roleCanon($up['role'] ?? '') === 'prestataire' && !preg_match(self::ACTIONS_PRESTATAIRE, $action)) {
                throw new Erreur('Droits insuffisants', 'DROITS');
            }
        }
        switch ($action) {
            case 'liste':
                return Auth::liste($req['q'] ?? '');
            case 'demanderCode':
                return Auth::demanderCode($req['ident'] ?? '');
            case 'login':
                return Auth::login($req['ident'] ?? '', $req['mdp'] ?? '', $req['remember'] ?? false);
            case 'activer':
                return Auth::activer($req['ident'] ?? '', $req['code'] ?? '', $req['mdp'] ?? '', $req['remember'] ?? false);
            case 'reprendre':
                return Auth::reprendre($req['rt'] ?? '');
            case 'logout':
                Auth::logout($token, $req['rt'] ?? null);
                return [];
            case 'changer_mdp':
                return Auth::changerMdp($token, $req['ancien'] ?? '', $req['nouveau'] ?? '');
            case 'pause_etat':
                return ['pause' => false];   // la mise en pause du portail n'est pas encore portée
            case 'me': {
                $u = Auth::userFromToken($token);
                return ['user' => self::utilisateurPublic($u), 'acces' => self::acces($u)];
            }
            case 'menu':
                return self::menu(Auth::userFromToken($token));
            case 'profil_moi':
                return Profil::moi(Auth::userFromToken($token));
            case 'profil_maj':
                return Profil::maj(Auth::userFromToken($token), $req);
            case 'profil_photo':
                return Profil::photo(Auth::userFromToken($token), $req);
            case 'photos_mini':
                Auth::userFromToken($token);
                return Profil::photosMini();
            case 'email_contact_demander':
                return Auth::demanderEmailContact(Auth::userFromToken($token), $req['adresse'] ?? '');
            case 'email_contact_confirmer':
                return Auth::confirmerEmailContact(Auth::userFromToken($token), $req['code'] ?? '');
            case 'emettreCode': {
                $admin = Auth::userFromToken($token);
                if ((self::acces($admin)['securite'] ?? 0) < 3) {
                    throw new Erreur('Droits insuffisants', 'DROITS');
                }
                $email = (string) ($req['email'] ?? '');
                Store::journal('code_active', $admin['email'], $email);
                return ['code' => Auth::emettreCode($email)];
            }
            default:
                throw new Erreur("Cette fonction n'est pas encore disponible dans O-Hub.", 'NON_PORTEE');
        }
    }

    /** @return array<string, int> */
    public static function acces(array $u): array
    {
        return Droits::resolve($u, Store::table('droits_role'), Store::table('exceptions'));
    }

    /** Fiche publique de la personne : identité + corrections de son profil (comme pubUser_ / profilFusion_). */
    public static function utilisateurPublic(array $u): array
    {
        $p = Auth::publique($u);
        $p['uid'] = (string) ($u['uid'] ?? '');
        $p['role_libelle'] = Droits::libelleRole($u['role'] ?? '');
        $o = null;
        try {
            $o = Store::profil((string) $u['email']);
        } catch (\Throwable) {
            $o = null;
        }
        $o ??= [];
        foreach (['civilite', 'telephone', 'wifi_user'] as $k) {
            if (trim((string) ($o[$k] ?? '')) !== '') {
                $p[$k] = trim((string) $o[$k]);
            }
        }
        if (trim((string) ($o['date_integration'] ?? '')) !== '') {
            $p['date_integration'] = trim((string) $o['date_integration']);
        }
        $p['nom_affiche'] = trim((string) ($o['nom_affiche'] ?? '')) ?: $p['nom'];
        $p['photo'] = trim((string) ($o['photo_mini'] ?? '')) !== '';
        $p['chambre'] = trim((string) ($o['chambre'] ?? ''));
        return $p;
    }

    private static function menu(array $u): array
    {
        $acces = self::acces($u);
        $rubriques = [];
        foreach (Store::table('rubriques') as $x) {
            if ($x['id'] !== '' && $x['titre'] !== '') {
                $rubriques[] = $x;
            }
        }
        usort($rubriques, static fn($a, $b) => ((float) $a['ordre']) <=> ((float) $b['ordre']));
        return [
            'user' => self::utilisateurPublic($u),
            'mdp_par_defaut' => Auth::estParDefaut((string) $u['email']),
            // Éléments d'accueil des autres familles de fonctions : vides tant que celles-ci ne sont pas portées.
            'epi_manquants' => 0,
            'accueil_message' => Parametres::valeur('accueil.message'),
            'tc_attente' => 0,
            'inventaire' => null,
            'vis_propositions' => 0,
            'menu' => Droits::menu($acces, Store::table('modules'), Store::table('applications'), $u['role'] ?? ''),
            'rubriques' => array_map(static fn($x) => ['id' => $x['id'], 'titre' => $x['titre'], 'icone' => $x['icone'] !== '' ? $x['icone'] : '📁'], $rubriques),
            'organiser' => Droits::roleCanon($u['role'] ?? '') === 'secretariat' || ($acces['securite'] ?? 0) >= 3,
            'usages' => new \stdClass(),
            'populaires' => new \stdClass(),
        ];
    }
}
