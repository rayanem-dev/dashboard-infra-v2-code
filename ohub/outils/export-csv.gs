/**
 * O-Hub — export des onglets de la base vers UN SEUL fichier ZIP de CSV, dans votre Drive.
 *
 * À coller dans un NOUVEAU projet Apps Script du compte du secrétariat (script.google.com › Nouveau projet),
 * puis lancer la fonction exporterPourOhub() (autoriser l'accès à Drive et aux feuilles quand Google le demande).
 *
 * Ce script LIT seulement : il ne modifie aucun classeur. Il crée un fichier « ohub-export-AAAA-MM-JJ.zip » à la racine de Mon Drive.
 * Ce ZIP contient des données personnelles et les empreintes des mots de passe : à télécharger, envoyer sur le serveur
 * (hors du dossier public), puis à SUPPRIMER de Drive et du serveur une fois l'import terminé.
 *
 * Les classeurs sont retrouvés par leur NOM (aucun identifiant n'est écrit dans ce fichier).
 */
var OHUB_EXPORT = [
  // Base ACTIVE de la passerelle : depuis « base unique », ses onglets vivent dans le classeur Organigramme (BDDORGA).
  // L'ancien classeur « Gateway_DB » n'est plus à jour : ne pas l'utiliser.
  { classeur: 'Organigrame Div Infra', onglets: ['Utilisateurs', 'Modules', 'Applications', 'Rubriques', 'Parametres', 'Roles', 'DroitsRole', 'Exceptions', 'Rotations', 'Chantiers', 'Rapports', 'Modifications', 'Affectations', 'VisAVis', 'TaillesEPI', 'Profils', 'DemandesAcces', 'Journal'] },
  // Empreintes des mots de passe (sel + hachage) : jamais de mot de passe en clair.
  { classeur: 'Gateway_Secrets', onglets: ['Identifiants'] }
];

function csvDepuisLignes_(lignes) {
  return lignes.map(function (l) {
    return l.map(function (c) {
      var s = String(c == null ? '' : c);
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',');
  }).join('\n');
}

function classeurParNom_(nom) {
  var it = DriveApp.getFilesByName(nom), trouves = [];
  while (it.hasNext()) {
    var f = it.next();
    if (f.getMimeType() === MimeType.GOOGLE_SHEETS && !f.isTrashed()) trouves.push(f);
  }
  if (trouves.length !== 1) throw new Error('Classeur « ' + nom + ' » : ' + trouves.length + ' trouvé(s) (il en faut exactement 1). Vérifiez le nom ou la corbeille.');
  return SpreadsheetApp.openById(trouves[0].getId());
}

function exporterPourOhub() {
  var blobs = [], rapport = [];
  OHUB_EXPORT.forEach(function (groupe) {
    var classeur = classeurParNom_(groupe.classeur);
    groupe.onglets.forEach(function (nom) {
      var feuille = classeur.getSheetByName(nom);
      if (!feuille) { rapport.push('ABSENT   ' + groupe.classeur + ' › ' + nom); return; }
      var valeurs = feuille.getDataRange().getDisplayValues(); // texte tel qu'affiché : aucune date ni zéro initial altéré
      while (valeurs.length > 1 && valeurs[valeurs.length - 1].join('') === '') valeurs.pop(); // lignes vides en fin d'onglet
      blobs.push(Utilities.newBlob(csvDepuisLignes_(valeurs), 'text/csv', nom + '.csv'));
      rapport.push('ok       ' + nom + ' : ' + Math.max(valeurs.length - 1, 0) + ' ligne(s)');
    });
  });
  var date = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var fichier = DriveApp.createFile(Utilities.zip(blobs, 'ohub-export-' + date + '.zip'));
  Logger.log(rapport.join('\n'));
  Logger.log('Fichier créé : ' + fichier.getName() + '\n' + fichier.getUrl() + '\nÀ supprimer de Drive après l\'import.');
}
