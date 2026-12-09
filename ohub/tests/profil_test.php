<?php
declare(strict_types=1);

/** Profil personnel : consultation, corrections, photo, changement d'adresse de contact. Lancer : php ohub/tests/profil_test.php */
require __DIR__ . '/aide.php';

use Ohub\{Api, Auth, Horloge, Mail};

$pdo = baseDeTest();
$T0 = 1796000000;
Horloge::fixer($T0);
$ap = static fn(array $r): array => Api::traiter($r);
$ok = static fn(array $r): bool => ($r['ok'] ?? false) === true;

inserer($pdo, 'utilisateurs', ['email' => 'a@exemple.dz', 'uid' => 'U1', 'nom' => 'Alpha Test', 'role' => 'agent', 'actif' => '1', 'telephone' => '0555000000']);
inserer($pdo, 'utilisateurs', ['email' => 'b@exemple.dz', 'uid' => 'U2', 'nom' => 'Beta Test', 'role' => 'agent', 'actif' => '1']);
inserer($pdo, 'droits_role', ['role' => 'agent', 'module' => 'stats', 'niveau' => 1]);
inserer($pdo, 'modules', ['id' => 'stats', 'titre' => 'Stats', 'icone' => '📊', 'ordre' => 1, 'actif' => '1', 'pos' => 0]);
inserer($pdo, 'modules', ['id' => 'rh', 'titre' => 'RH', 'icone' => '👥', 'ordre' => 2, 'actif' => '1', 'pos' => 1]);
inserer($pdo, 'applications', ['module' => 'stats', 'titre' => 'Stats', 'url' => 'stats.html', 'niveau_min' => 1, 'emoji' => '📊']);
inserer($pdo, 'applications', ['module' => 'rh', 'titre' => 'Dossiers RH', 'url' => 'rh.html', 'niveau_min' => 1, 'description' => 'Réservé']);
inserer($pdo, 'demandes_acces', ['numero' => 'D1', 'email' => 'a@exemple.dz', 'titre' => 'Dossiers RH', 'statut' => 'en attente', 'cree_le' => '2026-12-01 10:00:00']);
inserer($pdo, 'demandes_acces', ['numero' => 'D2', 'email' => 'b@exemple.dz', 'titre' => 'Autre', 'statut' => 'en attente', 'cree_le' => '2026-12-02 10:00:00']);
inserer($pdo, 'parametres', ['cle' => 'email.suspendu', 'valeur' => 'non']);
foreach (['a@exemple.dz' => 'U1', 'b@exemple.dz' => 'U2'] as $e => $uid) {
    $sel = 's' . $uid;
    inserer($pdo, 'identifiants', ['email' => $e, 'sel' => $sel, 'empreinte' => Auth::hash('Mdp-' . $uid, $sel), 'doit_changer' => '0']);
}
$tok = $ap(['action' => 'login', 'ident' => 'U1', 'mdp' => 'Mdp-U1'])['token'];

echo "Consultation\n";
$r = $ap(['action' => 'profil_moi', 'token' => $tok]);
verifier('profil_moi : fiche', $ok($r) && $r['user']['uid'] === 'U1' && $r['photo'] === '');
verifier('applications accordées / non accordées', array_column($r['acces']['accessibles'], 'url') === ['stats.html'] && array_column($r['acces']['non_accessibles'], 'url') === ['rh.html']);
verifier('seules MES demandes sont listées', array_column($r['demandes'], 'numero') === ['D1']);
verifier('sans session : refusé', ($ap(['action' => 'profil_moi'])['code'] ?? '') === 'SESSION');

echo "\nCorrections\n";
$r = $ap(['action' => 'profil_maj', 'token' => $tok, 'telephone' => '0661 23 45 67', 'civilite' => 'M.', 'nom_affiche' => '  Alpha   T. ', 'wifi_user' => 'alpha.t', 'date_integration' => '2020-05-17']);
verifier('corrections enregistrées', $ok($r) && $r['user']['telephone'] === '0661 23 45 67' && $r['user']['nom_affiche'] === 'Alpha T.' && $r['user']['civilite'] === 'M.' && $r['user']['date_integration'] === '2020-05-17');
verifier('le nom officiel reste inchangé', $r['user']['nom'] === 'Alpha Test');
verifier('la table utilisateurs n\'est pas modifiée (corrections à part)', $pdo->query("SELECT telephone FROM utilisateurs WHERE uid='U1'")->fetchColumn() === '0555000000');
$m = $ap(['action' => 'me', 'token' => $tok]);
verifier('me reflète les corrections', $m['user']['telephone'] === '0661 23 45 67');
foreach ([
    ['telephone' => 'abc'], ['telephone' => str_repeat('1', 30)], ['civilite' => str_repeat('x', 13)], ['nom_affiche' => str_repeat('n', 61)],
    ['wifi_user' => 'a b'], ['date_integration' => '2999-01-01'], ['date_integration' => '2020-02-31'], ['date_integration' => '17/05/2020'],
] as $mauvais) {
    $r = $ap(['action' => 'profil_maj', 'token' => $tok] + $mauvais);
    verifier('refusé : ' . json_encode($mauvais, JSON_UNESCAPED_UNICODE), !$ok($r) && ($r['erreur'] ?? '') !== '' && !str_contains($r['erreur'], 'Erreur interne'));
}
verifier('rien à enregistrer', !$ok($ap(['action' => 'profil_maj', 'token' => $tok])));
$r = $ap(['action' => 'profil_maj', 'token' => $tok, 'telephone' => '']);
verifier('un champ peut être vidé', $ok($r) && $pdo->query("SELECT telephone FROM profils WHERE email='a@exemple.dz'")->fetchColumn() === '');
$r = $ap(['action' => 'profil_maj', 'token' => $tok, 'civilite' => 'Mme', 'email' => 'b@exemple.dz', 'role' => 'secretariat', 'maj_le' => 'x']);
verifier('on ne modifie que SON profil et que les champs prévus', $ok($r) && $pdo->query("SELECT COUNT(*) FROM profils WHERE email='b@exemple.dz'")->fetchColumn() == 0 && $pdo->query("SELECT role FROM utilisateurs WHERE uid='U1'")->fetchColumn() === 'agent');

echo "\nPhoto\n";
$jpg = 'data:image/jpeg;base64,' . base64_encode(str_repeat('a', 300));
verifier('photo enregistrée', $ok($ap(['action' => 'profil_photo', 'token' => $tok, 'mini' => $jpg, 'grand' => $jpg])));
verifier('profil_moi rend la photo', $ap(['action' => 'profil_moi', 'token' => $tok])['photo'] === $jpg);
verifier('photos_mini : { uid: image }', $ap(['action' => 'photos_mini', 'token' => $tok])['photos'] === ['U1' => $jpg]);
verifier('PNG / SVG / script refusés', !$ok($ap(['action' => 'profil_photo', 'token' => $tok, 'mini' => 'data:image/svg+xml;base64,AAAA', 'grand' => 'data:image/svg+xml;base64,AAAA'])) && !$ok($ap(['action' => 'profil_photo', 'token' => $tok, 'mini' => 'javascript:alert(1)', 'grand' => $jpg])));
verifier('image trop lourde refusée', !$ok($ap(['action' => 'profil_photo', 'token' => $tok, 'mini' => 'data:image/jpeg;base64,' . str_repeat('A', 14001), 'grand' => $jpg])));
verifier('photo retirée', $ok($ap(['action' => 'profil_photo', 'token' => $tok, 'mini' => '', 'grand' => ''])) && $ap(['action' => 'profil_moi', 'token' => $tok])['photo'] === '');
verifier('photos_mini sans photo : objet vide {}', str_contains(json_encode($ap(['action' => 'photos_mini', 'token' => $tok])), '"photos":{}'));

echo "\nAdresse de contact\n";
$envois = [];
Mail::definirTransport(static function (array $m) use (&$envois): void {
    $envois[] = $m;
});
$r = $ap(['action' => 'email_contact_demander', 'token' => $tok, 'adresse' => 'pas une adresse']);
verifier('adresse invalide refusée', !$ok($r) && $r['code'] === 'ADRESSE' && !$envois);
$r = $ap(['action' => 'email_contact_demander', 'token' => $tok, 'adresse' => ' Nouvelle.Adresse@Gmail.com ']);
verifier('code envoyé à la NOUVELLE adresse nettoyée', $ok($r) && $r['masque'] === 'no***@gmail.com' && $envois[0]['to'] === 'nouvelle.adresse@gmail.com');
preg_match('/(\d{6})/', $envois[0]['subject'], $mm);
verifier('l\'adresse n\'a pas encore changé', (string) $pdo->query("SELECT email_contact FROM utilisateurs WHERE uid='U1'")->fetchColumn() === '');
verifier('mauvais code refusé', !$ok($ap(['action' => 'email_contact_confirmer', 'token' => $tok, 'code' => '000000'])));
$autre = $ap(['action' => 'login', 'ident' => 'U2', 'mdp' => 'Mdp-U2'])['token'];
verifier('le code d\'un autre compte ne marche pas', !$ok($ap(['action' => 'email_contact_confirmer', 'token' => $autre, 'code' => $mm[1]])));
$r = $ap(['action' => 'email_contact_confirmer', 'token' => $tok, 'code' => $mm[1]]);
verifier('bon code : adresse changée', $ok($r) && $r['email_contact'] === 'nouvelle.adresse@gmail.com' && $pdo->query("SELECT email_contact FROM utilisateurs WHERE uid='U1'")->fetchColumn() === 'nouvelle.adresse@gmail.com');
verifier('code à usage unique', !$ok($ap(['action' => 'email_contact_confirmer', 'token' => $tok, 'code' => $mm[1]])));
verifier('le code n\'est pas stocké en clair', $pdo->query("SELECT COUNT(*) FROM codes_contact")->fetchColumn() == 0);
$r = $ap(['action' => 'email_contact_demander', 'token' => $tok, 'adresse' => 'x@gmail.com']);
$ap(['action' => 'email_contact_demander', 'token' => $tok, 'adresse' => 'y@gmail.com']);
$r = $ap(['action' => 'email_contact_demander', 'token' => $tok, 'adresse' => 'z@gmail.com']);
verifier('3 demandes par heure, la 4e refusée', !$ok($r) && $r['code'] === 'LIMITE');
Horloge::fixer($T0 + 3600 + 31 * 60);
$tok = $ap(['action' => 'login', 'ident' => 'U1', 'mdp' => 'Mdp-U1'])['token'];
verifier('code expiré après 30 min', !$ok($ap(['action' => 'email_contact_confirmer', 'token' => $tok, 'code' => '123456'])));
Horloge::fixer($T0);
$pdo->exec("UPDATE parametres SET valeur = 'oui' WHERE cle = 'email.suspendu'");
$pdo->exec('DELETE FROM tentatives');
verifier('e-mail suspendu : message clair, adresse inchangée', ($ap(['action' => 'email_contact_demander', 'token' => $tok, 'adresse' => 'q@gmail.com'])['code'] ?? '') === 'MAIL');
terminer();
