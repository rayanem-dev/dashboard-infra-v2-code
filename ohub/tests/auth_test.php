<?php
declare(strict_types=1);

/**
 * Tests de la connexion de bout en bout (routeur → authentification → base SQLite) :
 * empreinte identique à celle de la passerelle (référence indépendante en Node), limites, codes, sessions, droits, menu.
 * Lancer : php ohub/tests/auth_test.php
 */
require __DIR__ . '/aide.php';

use Ohub\{Api, Auth, Horloge, Mail};

$pdo = baseDeTest();
$T0 = 1796000000;   // instant fixe de départ
Horloge::fixer($T0);

function appeler(array $req): array
{
    return Api::traiter($req);
}
function ok(array $r): bool
{
    return ($r['ok'] ?? false) === true;
}
function code(array $r): string
{
    return (string) ($r['code'] ?? '');
}

// ---------- 1. empreinte : même résultat que le calcul de la passerelle ----------
echo "Empreinte de mot de passe\n";
$cas = [
    ['mdp' => '0000', 'sel' => 'a1b2c3d4e5f60718293a4b5c6d7e8f90', 'poivre' => 'POIVRE-DE-TEST'],
    ['mdp' => 'Mot de passe é€ 日本 !', 'sel' => '00ff', 'poivre' => 'POIVRE-DE-TEST'],
    ['mdp' => '', 'sel' => 'x', 'poivre' => 'POIVRE-DE-TEST'],
    ['mdp' => 'azerty123', 'sel' => 'sel-long-' . str_repeat('z', 40), 'poivre' => 'autre poivre'],
];
$f = tempnam(sys_get_temp_dir(), 'hash');
file_put_contents($f, json_encode($cas));
$ref = json_decode((string) shell_exec('node ' . escapeshellarg(__DIR__ . '/hash_ref.js') . ' ' . escapeshellarg($f)), true);
unlink($f);
verifier('Node a répondu', is_array($ref) && count($ref) === count($cas));
foreach ($cas as $i => $c) {
    \Ohub\Config::definir(['poivre' => $c['poivre'], 'fuseau' => 'Africa/Algiers']);
    verifier('empreinte identique au calcul de la passerelle (cas ' . ($i + 1) . ')', is_array($ref) && Auth::hash($c['mdp'], $c['sel']) === $ref[$i]);
}
\Ohub\Config::definir(['poivre' => 'POIVRE-DE-TEST', 'fuseau' => 'Africa/Algiers']);
$sans = false;
\Ohub\Config::definir(['fuseau' => 'Africa/Algiers']);
try {
    Auth::hash('x', 'y');
} catch (\Ohub\Erreur $e) {
    $sans = $e->codeErreur === 'CONFIG';
}
verifier('sans poivre configuré : refus net (jamais un hash faible)', $sans);
\Ohub\Config::definir(['poivre' => 'POIVRE-DE-TEST', 'fuseau' => 'Africa/Algiers']);

// ---------- jeu de données ----------
$u = static fn(string $uid, string $nom, string $email, string $role, string $actif = '1', array $plus = []) => $plus + [
    'email' => $email, 'uid' => $uid, 'nom' => $nom, 'service' => 'Travaux', 'fonction' => 'Technicien', 'role' => $role, 'actif' => $actif,
    'nin' => '123456789012345678', 'email_contact' => '', 'date_integration' => '15/03/2019',
];
foreach ([
    $u('U1', 'Dupont Jean', 'jean.dupont@exemple.dz', 'agent'),
    $u('U2', 'Durand Marie', 'marie.durand@exemple.dz', 'secretariat'),
    $u('U3', 'Dupond Ancien', 'ancien@exemple.dz', 'agent', '0'),
    $u('U4', 'Presta Société', 'presta@exemple.dz', 'prestataire'),
    $u('U5', 'Zéro Contact', 'zero@exemple.dz', 'agent', '1', ['email' => 'zero@@exemple']),
    $u('U6', '0555123456789', 'numero@exemple.dz', 'agent'),
    $u('U7', 'Chef Service', 'chef@exemple.dz', 'chef_service'),
] as $l) {
    inserer($pdo, 'utilisateurs', $l);
}
foreach ([['agent', 'planning', 2], ['agent', 'stats', 1], ['secretariat', 'securite', 3], ['secretariat', 'planning', 3], ['prestataire', 'planning', 2], ['prestataire', 'stats', 1], ['chef_service', 'planning', 2]] as [$r, $m, $n]) {
    inserer($pdo, 'droits_role', ['role' => $r, 'module' => $m, 'niveau' => $n]);
}
inserer($pdo, 'modules', ['id' => 'planning', 'titre' => 'Planning', 'icone' => '📅', 'ordre' => 1, 'actif' => '1', 'pos' => 0]);
inserer($pdo, 'modules', ['id' => 'stats', 'titre' => 'Statistiques', 'icone' => '📊', 'ordre' => 1, 'actif' => '1', 'pos' => 1]);
inserer($pdo, 'modules', ['id' => 'securite', 'titre' => 'Sécurité', 'icone' => '🔐', 'ordre' => 9, 'actif' => '1', 'pos' => 2]);
inserer($pdo, 'applications', ['module' => 'planning', 'titre' => 'Planning', 'url' => 'planning.html', 'niveau_min' => 1, 'emoji' => '📅']);
inserer($pdo, 'applications', ['module' => 'stats', 'titre' => 'Stats', 'url' => 'stats.html', 'niveau_min' => 1, 'emoji' => '📊']);
inserer($pdo, 'rubriques', ['id' => 'pilotage', 'titre' => 'Pilotage', 'icone' => '🎯', 'ordre' => 1, 'pos' => 0]);
inserer($pdo, 'parametres', ['cle' => 'email.suspendu', 'valeur' => 'non']);

// ---------- 2. recherche (page de connexion publique) ----------
echo "\nRecherche à la connexion\n";
$r = appeler(['action' => 'liste', 'q' => 'du']);
verifier('moins de 3 lettres : aucune liste', ok($r) && $r['court'] === true && $r['utilisateurs'] === []);
$r = appeler(['action' => 'liste', 'q' => 'DUPONT jean']);
verifier('trouve par nom (majuscules, ordre libre)', ok($r) && count($r['utilisateurs']) === 1 && $r['utilisateurs'][0]['uid'] === 'U1');
$r = appeler(['action' => 'liste', 'q' => 'dup']);
$noms = array_column($r['utilisateurs'], 'nom');
verifier('comptes désactivés exclus', !in_array('Dupond Ancien', $noms, true) && in_array('Dupont Jean', $noms, true));
verifier('jamais d\'e-mail ni de matricule dans la réponse', !str_contains(json_encode($r), '@') && !str_contains(json_encode($r), '123456'));
$r = appeler(['action' => 'liste', 'q' => 'Zero']);
verifier('un nom accentué se cherche sans accent', count($r['utilisateurs']) === 1 && $r['utilisateurs'][0]['nom'] === 'Zéro Contact');
$r = appeler(['action' => 'liste', 'q' => 'numero']);
verifier('un nom qui est un numéro est remplacé par le nom tiré de l\'e-mail', ok($r) && ($r['utilisateurs'][0]['nom'] ?? '') === 'NUMERO');

// ---------- 3. première connexion avec 0000 ----------
echo "\nPremière connexion (mot de passe par défaut)\n";
$r = appeler(['action' => 'login', 'ident' => 'U2', 'mdp' => '0000']);
verifier('le secrétariat n\'a PAS le droit à 0000', !ok($r) && $r['erreur'] === 'Identifiant ou mot de passe incorrect');
$r = appeler(['action' => 'login', 'ident' => 'U7', 'mdp' => '0000']);
verifier('un chef de service non plus', !ok($r));
$pdo->exec("INSERT INTO parametres (cle, valeur) VALUES ('option.securite.mdp_defaut_auto.actif', 'non')");
$r = appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => '0000']);
verifier('option désactivée : 0000 refusé', !ok($r));
$pdo->exec("DELETE FROM parametres WHERE cle = 'option.securite.mdp_defaut_auto.actif'");
$pdo->exec('DELETE FROM tentatives');
$r = appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => '0000']);
verifier('un agent entre avec 0000', ok($r) && !empty($r['token']) && $r['user']['nom'] === 'Dupont Jean');
verifier('la fiche ne contient jamais le NIN entier', !str_contains(json_encode($r), '123456789012345678') && $r['user']['nin_masque'] === '1234••••••5678' && $r['user']['nin_renseigne'] === true);
verifier('date d\'intégration normalisée', $r['user']['date_integration'] === '2019-03-15');
$jeton = $r['token'];
$st = $pdo->query('SELECT jeton_hash FROM sessions')->fetchAll(PDO::FETCH_COLUMN);
verifier('le jeton n\'est pas stocké en clair (seule son empreinte SHA-256)', $st && !in_array($jeton, $st, true) && in_array(hash('sha256', $jeton), $st, true));
$m = appeler(['action' => 'menu', 'token' => $jeton]);
verifier('menu : mdp_par_defaut vrai, modules selon les droits', ok($m) && $m['mdp_par_defaut'] === true && array_column($m['menu'], 'id') === ['planning', 'stats']);
verifier('menu : applications et rubriques', $m['menu'][0]['apps'][0]['url'] === 'planning.html' && $m['rubriques'][0]['id'] === 'pilotage' && $m['organiser'] === false);
verifier('menu : usages/populaires sont des objets JSON {} (pas des tableaux)', str_contains(json_encode($m), '"usages":{}') && str_contains(json_encode($m), '"populaires":{}'));
$me = appeler(['action' => 'me', 'token' => $jeton]);
verifier('me : fiche + niveaux', ok($me) && $me['acces'] === ['planning' => 2, 'stats' => 1] && $me['user']['role_libelle'] === 'Agent' && $me['user']['uid'] === 'U1');

// ---------- 4. changer son mot de passe ----------
echo "\nChangement de mot de passe\n";
$r = appeler(['action' => 'changer_mdp', 'token' => $jeton, 'ancien' => 'faux', 'nouveau' => 'Nouveau-mdp-1']);
verifier('ancien mot de passe faux refusé', !ok($r) && $r['erreur'] === 'Ancien mot de passe incorrect');
$r = appeler(['action' => 'changer_mdp', 'token' => $jeton, 'ancien' => '0000', 'nouveau' => '123']);
verifier('mot de passe trop court refusé', !ok($r) && str_contains($r['erreur'], '4 caractères'));
$r = appeler(['action' => 'changer_mdp', 'token' => $jeton, 'ancien' => '0000', 'nouveau' => '0000']);
verifier('0000 ne peut pas être réutilisé', !ok($r));
$r = appeler(['action' => 'changer_mdp', 'token' => $jeton, 'ancien' => '0000', 'nouveau' => 'Nouveau-mdp-1']);
verifier('changement accepté', ok($r));
verifier('doit_changer repassé à 0', $pdo->query("SELECT doit_changer FROM identifiants WHERE email='jean.dupont@exemple.dz'")->fetchColumn() === '0');
verifier('l\'ancien ne marche plus, le nouveau marche', !ok(appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => '0000'])) && ok(appeler(['action' => 'login', 'ident' => 'jean.dupont@exemple.dz', 'mdp' => 'Nouveau-mdp-1'])));
$m = appeler(['action' => 'menu', 'token' => appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => 'Nouveau-mdp-1'])['token']]);
verifier('mdp_par_defaut devient faux', $m['mdp_par_defaut'] === false);

// ---------- 5. limite d'essais ----------
echo "\nLimite d'essais\n";
$pdo->exec('DELETE FROM tentatives');
for ($i = 0; $i < 5; $i++) {
    $r = appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => 'mauvais' . $i]);
}
verifier('5 échecs : toujours « incorrect »', !ok($r) && code($r) === 'ERR');
$r = appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => 'Nouveau-mdp-1']);
verifier('6e essai, même avec le BON mot de passe : bloqué', !ok($r) && code($r) === 'LIMITE');
Horloge::fixer($T0 + 14 * 60);
verifier('encore bloqué 14 min après', code(appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => 'Nouveau-mdp-1'])) === 'LIMITE');
Horloge::fixer($T0 + 16 * 60);
$r = appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => 'Nouveau-mdp-1']);
verifier('débloqué une fois la fenêtre passée sans nouvel échec', ok($r));
Horloge::fixer($T0);
$pdo->exec('DELETE FROM tentatives');
$r = appeler(['action' => 'login', 'ident' => 'inconnu', 'mdp' => 'x']);
verifier('identifiant inconnu : même message que mauvais mot de passe', !ok($r) && $r['erreur'] === 'Identifiant ou mot de passe incorrect');

// ---------- 6. code par e-mail (première connexion / oubli) ----------
echo "\nCode à usage unique\n";
$envois = [];
Mail::definirTransport(static function (array $msg) use (&$envois): void {
    $envois[] = $msg;
});
$pdo->exec("UPDATE parametres SET valeur = 'oui' WHERE cle = 'email.suspendu'");
$r = appeler(['action' => 'demanderCode', 'ident' => 'U1']);
verifier('e-mail suspendu : rien ne part, message clair', !ok($r) && code($r) === 'MAIL' && !$envois);
$pdo->exec("UPDATE parametres SET valeur = 'non' WHERE cle = 'email.suspendu'");
$pdo->exec('DELETE FROM tentatives');
$r = appeler(['action' => 'demanderCode', 'ident' => 'U1']);
verifier('code envoyé, adresse masquée', ok($r) && $r['masque'] === 'je***@exemple.dz' && $r['minutes'] === 30 && count($envois) === 1);
preg_match('/(\d{6})/', $envois[0]['subject'], $mm);
$codeMail = $mm[1] ?? '';
verifier('le code a 6 chiffres et figure dans le sujet et le corps', strlen($codeMail) === 6 && str_contains($envois[0]['htmlBody'], $codeMail) && $envois[0]['to'] === 'jean.dupont@exemple.dz');
verifier('le code n\'est pas stocké en clair', $pdo->query("SELECT COUNT(*) FROM identifiants WHERE empreinte_code = '$codeMail' OR sel_code = '$codeMail'")->fetchColumn() === 0 || $pdo->query("SELECT COUNT(*) FROM identifiants WHERE empreinte_code = '$codeMail'")->fetchColumn() == 0);
$r = appeler(['action' => 'activer', 'ident' => 'U1', 'code' => '000000', 'mdp' => 'Autre-mdp-2']);
verifier('mauvais code refusé', !ok($r) && $r['erreur'] === 'Code invalide ou expiré');
$r = appeler(['action' => 'activer', 'ident' => 'U1', 'code' => $codeMail, 'mdp' => 'abc']);
verifier('bon code mais mot de passe trop court : refusé', !ok($r));
$r = appeler(['action' => 'activer', 'ident' => 'U1', 'code' => $codeMail, 'mdp' => 'Autre-mdp-2', 'remember' => true]);
verifier('bon code : mot de passe défini, connecté, jeton « rester connecté » remis', ok($r) && !empty($r['token']) && !empty($r['remember']));
$rt = $r['remember'];
$r2 = appeler(['action' => 'activer', 'ident' => 'U1', 'code' => $codeMail, 'mdp' => 'Encore-3']);
verifier('un code ne sert qu\'une fois', !ok($r2));
verifier('le nouveau mot de passe fonctionne', ok(appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => 'Autre-mdp-2'])));
$pdo->exec('DELETE FROM tentatives');
appeler(['action' => 'demanderCode', 'ident' => 'U1']);
appeler(['action' => 'demanderCode', 'ident' => 'U1']);
$r = appeler(['action' => 'demanderCode', 'ident' => 'U1']);
verifier('3 demandes par heure passent', ok($r));
$r = appeler(['action' => 'demanderCode', 'ident' => 'U1']);
verifier('la 4e est refusée', !ok($r) && code($r) === 'LIMITE');
Horloge::fixer($T0 + 3601 + 10);
verifier('et se rouvre après une heure', ok(appeler(['action' => 'demanderCode', 'ident' => 'U1'])));
Horloge::fixer($T0);
$r = appeler(['action' => 'demanderCode', 'ident' => 'U5']);
verifier('adresse inutilisable : message dédié', !ok($r) && code($r) === 'ADRESSE');
$r = appeler(['action' => 'demanderCode', 'ident' => 'personne']);
verifier('compte inconnu', !ok($r) && $r['erreur'] === 'Utilisateur inconnu');
// code d'expiration
$pdo->exec('DELETE FROM tentatives');
$envois = [];
appeler(['action' => 'demanderCode', 'ident' => 'U1']);
preg_match('/(\d{6})/', $envois[0]['subject'], $mm);
Horloge::fixer($T0 + 31 * 60);
verifier('code expiré après 30 minutes', !ok(appeler(['action' => 'activer', 'ident' => 'U1', 'code' => $mm[1], 'mdp' => 'Peu-importe'])));
Horloge::fixer($T0);

// ---------- 7. code de secours émis par un administrateur ----------
echo "\nCode de secours (administrateur)\n";
$admin = appeler(['action' => 'login', 'ident' => 'U2', 'mdp' => 'rien']);
inserer($pdo, 'identifiants', ['email' => 'marie.durand@exemple.dz', 'sel' => 's', 'empreinte' => Auth::hash('Secret-admin-1', 's'), 'doit_changer' => '0']);
$pdo->exec('DELETE FROM tentatives');
$admin = appeler(['action' => 'login', 'ident' => 'U2', 'mdp' => 'Secret-admin-1']);
verifier('le secrétariat se connecte avec son mot de passe', ok($admin));
$r = appeler(['action' => 'emettreCode', 'token' => $jeton, 'email' => 'jean.dupont@exemple.dz']);
verifier('un agent ne peut pas émettre de code', !ok($r) && code($r) === 'DROITS');
$r = appeler(['action' => 'emettreCode', 'token' => $admin['token'], 'email' => 'jean.dupont@exemple.dz']);
verifier('l\'administrateur reçoit un code à 6 chiffres', ok($r) && preg_match('/^\d{6}$/', $r['code']) === 1);
$r2 = appeler(['action' => 'activer', 'ident' => 'U1', 'code' => $r['code'], 'mdp' => 'Via-secours-9']);
verifier('et ce code ouvre le compte', ok($r2));
$mAdmin = appeler(['action' => 'menu', 'token' => $admin['token']]);
verifier('secrétariat : peut organiser le menu', $mAdmin['organiser'] === true);

// ---------- 8. rester connecté ----------
echo "\nRester connecté\n";
$r = appeler(['action' => 'reprendre', 'rt' => $rt]);
verifier('reprise : nouvelle session et nouveau jeton', ok($r) && !empty($r['token']) && !empty($r['remember']) && $r['remember'] !== $rt);
verifier('l\'ancien jeton ne sert qu\'une fois', !ok(appeler(['action' => 'reprendre', 'rt' => $rt])));
verifier('un jeton de session ne peut pas servir de jeton mémorisé', !ok(appeler(['action' => 'reprendre', 'rt' => $r['token']])));
verifier('un jeton mémorisé ne peut pas servir de session', !ok(appeler(['action' => 'me', 'token' => $r['remember']])));
verifier('jeton vide ou bidon refusé', !ok(appeler(['action' => 'reprendre', 'rt' => ''])) && code(appeler(['action' => 'reprendre', 'rt' => 'bidon'])) === 'SESSION');
Horloge::fixer($T0 + 29 * 86400);
$r3 = appeler(['action' => 'reprendre', 'rt' => $r['remember']]);
verifier('valable 29 jours', ok($r3));
Horloge::fixer($T0 + 29 * 86400 + 31 * 86400);
verifier('expiré au-delà de 30 jours', !ok(appeler(['action' => 'reprendre', 'rt' => $r3['remember']])));
Horloge::fixer($T0);

// ---------- 9. sessions ----------
echo "\nSessions\n";
$s = appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => 'Via-secours-9'])['token'];
verifier('session valide', ok(appeler(['action' => 'me', 'token' => $s])));
Horloge::fixer($T0 + 5 * 3600);
verifier('encore valide à 5 h', ok(appeler(['action' => 'me', 'token' => $s])));
Horloge::fixer($T0 + 6 * 3600 + 5);
$r = appeler(['action' => 'me', 'token' => $s]);
verifier('expirée après 6 h : code SESSION', !ok($r) && code($r) === 'SESSION');
Horloge::fixer($T0);
$s = appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => 'Via-secours-9'])['token'];
appeler(['action' => 'logout', 'token' => $s]);
verifier('déconnexion : le jeton ne marche plus', code(appeler(['action' => 'me', 'token' => $s])) === 'SESSION');
verifier('sans jeton : SESSION', code(appeler(['action' => 'me'])) === 'SESSION');
$s = appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => 'Via-secours-9'])['token'];
$pdo->exec("UPDATE utilisateurs SET actif = '0' WHERE uid = 'U1'");
verifier('compte désactivé en cours de session : coupé aussitôt', code(appeler(['action' => 'me', 'token' => $s])) === 'SESSION');
verifier('et ne peut plus se connecter', !ok(appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => 'Via-secours-9'])));
$pdo->exec("UPDATE utilisateurs SET actif = '1' WHERE uid = 'U1'");

// ---------- 10. prestataire, actions non portées, erreurs ----------
echo "\nRoutage\n";
$pdo->exec("INSERT INTO identifiants (email, sel, empreinte, doit_changer) VALUES ('presta@exemple.dz', 's2', '" . Auth::hash('Presta-mdp', 's2') . "', '0')");
$p = appeler(['action' => 'login', 'ident' => 'U4', 'mdp' => 'Presta-mdp']);
verifier('prestataire connecté', ok($p));
$mp = appeler(['action' => 'menu', 'token' => $p['token']]);
verifier('prestataire : seulement ses applications (planning)', array_column($mp['menu'], 'id') === ['planning', 'stats'] && $mp['menu'][1]['apps'] === [] && count($mp['menu'][0]['apps']) === 1);
$r = appeler(['action' => 'epi_liste', 'token' => $p['token']]);
verifier('prestataire : action hors liste refusée (DROITS)', !ok($r) && code($r) === 'DROITS');
$r = appeler(['action' => 'planning', 'token' => $p['token']]);
verifier('prestataire : action permise mais pas encore portée → NON_PORTEE', code($r) === 'NON_PORTEE');
$r = appeler(['action' => 'rapports_liste', 'token' => $s]);
verifier('action non portée : message clair, pas de plantage', !ok($r) && code($r) === 'NON_PORTEE' && str_contains($r['erreur'], 'pas encore disponible'));
verifier('pause_etat répond', appeler(['action' => 'pause_etat']) === ['ok' => true, 'pause' => false]);
verifier('requête vide', !ok(appeler([])) && code(appeler([])) === 'NON_PORTEE');
verifier('requête qui n\'est pas un objet', code(Api::traiter('texte')) === 'REQUETE');
verifier('types inattendus tolérés (ident tableau)', !ok(appeler(['action' => 'login', 'ident' => ['x'], 'mdp' => ['y']])));

// ---------- 11. aucune fuite ----------
echo "\nConfidentialité\n";
$journal = (string) json_encode($pdo->query('SELECT action, email, detail FROM journal')->fetchAll(), JSON_UNESCAPED_UNICODE);
$secrets = ['0000', 'Nouveau-mdp-1', 'Autre-mdp-2', 'Via-secours-9', 'Secret-admin-1', 'Presta-mdp', $codeMail];
$fuite = array_filter($secrets, static fn($x) => str_contains($journal, '"' . $x . '"') || str_contains($journal, ' ' . $x . ' ') || str_contains($journal, $x . '\\"'));
verifier('le journal ne contient ni mot de passe ni code', !$fuite, implode(',', $fuite));
verifier('le journal garde bien la trace des connexions', str_contains($journal, 'connexion_echec') && str_contains($journal, '"connexion"') && str_contains($journal, 'code_envoye'));
$pdo->exec('DROP TABLE utilisateurs');
$r = appeler(['action' => 'login', 'ident' => 'U1', 'mdp' => 'x']);
verifier('panne de base : message générique, aucun détail technique',
    !ok($r) && $r['erreur'] === 'Erreur interne. Réessayez ou contactez le secrétariat.' && !preg_match('/SQL|utilisateurs|PDO/i', json_encode($r)));
terminer();
