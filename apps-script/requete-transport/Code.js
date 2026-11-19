// L'ID de votre document Google Docs (le template cartouche vierge)
const TEMPLATE_ID = '1BCycQMNj0yo_yHElP65Pvd0CZ-STI4g7oLxJX5HSVMk';

// Adresse du service cloud d'impression Xerox
const PRINTBYXEROX_EMAIL = 'print@PrintByXerox.com';

/** Adresse(s) du secrétariat : PARAMÉTRABLE dans le PORTAIL (Paramètres → Envoi des documents → « Boîtes du secrétariat »), jamais codée en dur ici
 *  (consigne cellule IT du 17/11/2026 : plus d'envoi vers sec.infra.rns@gmail.com). Demandée au portail avant chaque envoi, avec la clé partagée
 *  réglée UNE FOIS dans Apps Script de cette application : Paramètres du projet (roue dentée) → Propriétés du script → ENVOI_CLE = la clé de Paramètres → « Clé des applications séparées ».
 *  Tant qu'elle n'est pas réglée, ou si le portail est en pause ou injoignable, l'envoi est refusé avec un message clair. */
function destinatairesSecretariat_() {
  const p = PropertiesService.getScriptProperties(), cle = p.getProperty('ENVOI_CLE');
  if (!cle) throw new Error("Adresse du secrétariat : réglez d'abord ENVOI_CLE dans les propriétés du script de cette application (Paramètres du projet → Propriétés du script), avec la clé de Paramètres → « Clé des applications séparées » du portail.");
  let rep;
  try {
    rep = UrlFetchApp.fetch(p.getProperty('PORTAIL_URL') || 'https://script.google.com/macros/s/AKfycbzrXkomfA6HRzetFiOkLXT_lGr8Sl2BBfG4quM4-UFerramO3hgGM0iR4UH4p5TM2je/exec',
      { method: 'post', contentType: 'application/json', muteHttpExceptions: true, followRedirects: true, payload: JSON.stringify({ action: 'envoi_externe_destinataire', cle: cle, app: 'requete-transport' }) });
  } catch (e) { throw new Error('Portail injoignable pour le moment : réessayez dans un instant.'); }
  let j = null; try { j = JSON.parse(rep.getContentText()); } catch (e) { j = null; }
  if (!j || !j.ok || !Array.isArray(j.destinataires) || !j.destinataires.length) throw new Error((j && j.erreur) || 'Adresse du secrétariat indisponible (portail en pause, clé refusée, ou aucune adresse réglée dans Paramètres → Envoi des documents).');
  return j.destinataires;
}
/** Même demande au portail, mais pour un envoi qui ne vise pas le secrétariat (ex. l'imprimante Xerox) : juste l'autorisation,
 *  pas d'adresse. À appeler avant tout envoi, pour que le bouton rouge « Suspendre tout envoi d'e-mail » du portail arrête bien
 *  TOUS les envois de cette application, pas seulement ceux vers le secrétariat. */
function envoiAutorise_() {
  const p = PropertiesService.getScriptProperties(), cle = p.getProperty('ENVOI_CLE');
  if (!cle) throw new Error("Envoi : réglez d'abord ENVOI_CLE dans les propriétés du script de cette application (Paramètres du projet → Propriétés du script), avec la clé de Paramètres → « Clé des applications séparées » du portail.");
  let rep;
  try {
    rep = UrlFetchApp.fetch(p.getProperty('PORTAIL_URL') || 'https://script.google.com/macros/s/AKfycbzrXkomfA6HRzetFiOkLXT_lGr8Sl2BBfG4quM4-UFerramO3hgGM0iR4UH4p5TM2je/exec',
      { method: 'post', contentType: 'application/json', muteHttpExceptions: true, followRedirects: true, payload: JSON.stringify({ action: 'envoi_externe_autorise', cle: cle, app: 'requete-transport' }) });
  } catch (e) { throw new Error('Portail injoignable pour le moment : réessayez dans un instant.'); }
  let j = null; try { j = JSON.parse(rep.getContentText()); } catch (e) { j = null; }
  if (!j || !j.ok) throw new Error((j && j.erreur) || "Envoi refusé (portail en pause, clé refusée, ou envoi d'e-mail suspendu dans Paramètres).");
}
/** Dépose une COPIE du document dans le dossier de sortie commun (Paramètres → « Dossier de sortie »), EN PLUS du dossier habituel de cette
 *  application. Jamais bloquant : une panne du dépôt commun ne doit jamais empêcher la génération ni l'envoi. */
function deposerDansSortieCommune_(fichier) {
  try {
    const p = PropertiesService.getScriptProperties(), cle = p.getProperty('ENVOI_CLE');
    if (!cle) return;
    const rep = UrlFetchApp.fetch(p.getProperty('PORTAIL_URL') || 'https://script.google.com/macros/s/AKfycbzrXkomfA6HRzetFiOkLXT_lGr8Sl2BBfG4quM4-UFerramO3hgGM0iR4UH4p5TM2je/exec',
      { method: 'post', contentType: 'application/json', muteHttpExceptions: true, followRedirects: true, payload: JSON.stringify({ action: 'envoi_externe_sortie', cle: cle, app: 'requete-transport' }) });
    const j = JSON.parse(rep.getContentText());
    if (j && j.ok && j.dossier_id) DriveApp.getFolderById(j.dossier_id).createFile(fichier.getBlob()).setName(fichier.getName());
  } catch (e) { /* amélioration facultative : ne doit jamais faire échouer la génération */ }
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile('requete')
      .setTitle('Générateur Requête Transport')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, maximum-scale=1.0')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function genererDocument(data) {
  try {
    // 1. Faire une copie temporaire du template
    const templateFile = DriveApp.getFileById(TEMPLATE_ID);
    const dossierParent = templateFile.getParents().next(); // Sauvegarde dans le même dossier
    const docCopie = templateFile.makeCopy("Document_Temporaire_" + new Date().getTime(), dossierParent);

    // 2. Ouvrir la copie et remplacer les balises
    const doc = DocumentApp.openById(docCopie.getId());
    const body = doc.getBody();

    body.replaceText("{{DATE_JOUR}}", data.dateEntete);
    body.replaceText("{{SERVICE}}", data.serviceLabel);
    body.replaceText("{{AGENT}}", data.agent);
    body.replaceText("{{IMPUTATION}}", data.imputation);
    body.replaceText("{{VEHICULE}}", data.vehicule);
    body.replaceText("{{PERIODE}}", data.periode);
    body.replaceText("{{NATURE}}", data.nature);

    doc.saveAndClose(); // Sauvegarder les modifications

    // 3. Convertir le document rempli en PDF
    const pdfBlob = doc.getAs('application/pdf');
    const nomFichierPDF = "Requête_" + data.serviceLabel.replace(/\s+/g, '_') + "_" + data.dateEntete + ".pdf";
    const pdfFile = dossierParent.createFile(pdfBlob);
    pdfFile.setName(nomFichierPDF);
    deposerDansSortieCommune_(pdfFile);

    // 4. Supprimer le document temporaire (Google Doc) pour ne garder que le PDF
    docCopie.setTrashed(true);

    // Rendre le PDF accessible via lien direct (pour le bouton Imprimer classique)
    pdfFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    prevenirPortail_("Requête Transport - " + nomFichierPDF, [], { evenement: 'generee', par: data.agent });   // le portail compte la requête GÉNÉRÉE et sait pour qui

    return {
      success: true,
      pdfUrl: pdfFile.getUrl(),
      fileId: pdfFile.getId(),
      fileName: nomFichierPDF,
      downloadUrl: "https://drive.google.com/uc?export=download&id=" + pdfFile.getId()
    };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

// Suppression d'un seul PDF par son fileId (non utilisé par le bouton "Supprimer tout" mais gardé si besoin ailleurs)
function supprimerDocument(fileId) {
  try {
    DriveApp.getFileById(fileId).setTrashed(true);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

// Envoi du PDF vers le service cloud @PrintByXerox (bouton "Envoyer à l'imprimante")
function envoyerImpression(fileId) {
  try {
    envoiAutorise_();
    const file = DriveApp.getFileById(fileId);
    const pdfBlob = file.getBlob();

    MailApp.sendEmail({
      to: PRINTBYXEROX_EMAIL,
      subject: file.getName(),
      body: "Document envoyé automatiquement depuis le générateur de requêtes.",
      attachments: [pdfBlob]
    });

    return { success: true };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

// Envoi du PDF par email au secrétariat Infrastructure RNS (bouton "Envoyer par email")
function envoyerVersSecretariat(fileId) {
  try {
    const file = DriveApp.getFileById(fileId);
    const pdfBlob = file.getBlob();

    const dest = destinatairesSecretariat_();
    MailApp.sendEmail({
      to: dest.join(','),
      subject: "Requête Transport - " + file.getName(),
      body: "Veuillez trouver ci-joint la requête transport générée automatiquement.",
      attachments: [pdfBlob]
    });
    prevenirPortail_("Requête Transport - " + file.getName(), dest);

    return { success: true };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

// Liste tous les PDF de requêtes déjà générés dans le dossier (utilisé par le bouton "Supprimer tout")
function listerRequetesGenerees() {
  try {
    const templateFile = DriveApp.getFileById(TEMPLATE_ID);
    const dossierParent = templateFile.getParents().next();
    const fichiers = dossierParent.getFilesByType(MimeType.PDF);
    const liste = [];

    while (fichiers.hasNext()) {
      const f = fichiers.next();
      if (f.getName().indexOf('Requête_') === 0) {
        liste.push({
          id: f.getId(),
          name: f.getName(),
          date: f.getDateCreated().toLocaleDateString('fr-FR')
        });
      }
    }

    return { success: true, fichiers: liste };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

// Supprime tous les PDF de requêtes présents dans le dossier (bouton "Supprimer tout")
function supprimerToutesLesRequetes() {
  try {
    const templateFile = DriveApp.getFileById(TEMPLATE_ID);
    const dossierParent = templateFile.getParents().next();
    const fichiers = dossierParent.getFilesByType(MimeType.PDF);
    let compteur = 0;

    while (fichiers.hasNext()) {
      const f = fichiers.next();
      if (f.getName().indexOf('Requête_') === 0) {
        f.setTrashed(true);
        compteur++;
      }
    }

    return { success: true, count: compteur };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Prévient le portail qu'un document vient d'être envoyé au secrétariat (pour le rapport journalier : « Activité du secrétariat »). Ne bloque JAMAIS l'envoi.
 * Réglage : propriété de script ENVOI_CLE = la clé saisie dans le portail (Paramètres › Réglages › « Clé de notification des applications séparées ») ; sans elle, rien n'est envoyé.
 * Facultatif : propriété PORTAIL_URL pour changer l'adresse de la passerelle.
 */
function prevenirPortail_(sujet, destinataires, extra) {
  try {
    const p = PropertiesService.getScriptProperties(), cle = p.getProperty('ENVOI_CLE'); if (!cle) return;
    UrlFetchApp.fetch(p.getProperty('PORTAIL_URL') || 'https://script.google.com/macros/s/AKfycbzrXkomfA6HRzetFiOkLXT_lGr8Sl2BBfG4quM4-UFerramO3hgGM0iR4UH4p5TM2je/exec', { method: 'post', contentType: 'application/json', muteHttpExceptions: true, followRedirects: true,
      payload: JSON.stringify(Object.assign({ action: 'envoi_externe', cle: cle, app: 'requete-transport', sujet: String(sujet || ''), dest: destinataires }, extra || {})) });
  } catch (e) { /* le portail n'est pas joignable : tant pis, l'envoi du document n'est pas affecté */ }
}
