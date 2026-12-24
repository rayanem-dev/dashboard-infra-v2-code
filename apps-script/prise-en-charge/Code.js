/******************************
 *  CONFIGURATION GLOBALE
 ******************************/
const SUIVI_CPM_ID = "1gCOLKACGOTgzSs7pY_qYESD27du0O3Q6OmrHiqjrJ2I";
const SUIVI_CPM_TAB = "suivi";
// Ancien modèle (plus utilisé pour générer : la prise en charge est construite par le code, au format de la Division Moyens Généraux) ; sert encore à vérifier les autorisations Docs
const TEMPLATE_PEC_ID = "1V9e3k4eCCSzRPosjtTrAewCQrErDf2xDX1L0V9979xQ";

// Modèles pour les autorisations d'accès
const AUTORISATION_ID = "1U0Xg-_QenJJtCHhJC5O-IyzXU683XMzqtLyykPkAQG4";
const MACARON_ID = "13OFJuvreqXJE0DRrM0TPUS9JO-X9YjYVLuNjjlyDdM4";

// ID de CE spreadsheet (nécessaire car en Web App, il n'y a pas de "feuille active")
// -> Remplace par l'ID réel de ton fichier PEC (visible dans l'URL du Sheet)
const PEC_SS_ID = "1htHz2rgdyjtH3Ne5E8QNprX2LZKauui4hF25Xse5S18";

const EMPUTATIONS = {
  "Service Électromécanique": "4300045100",
  "Service Construction": "4300045300",
  "Service Travaux Entretien": "4300045200"
};

const BASES = [
  "BASE DE VIE CENTRALE",
  "BASE ANNEXE I LAVALIN",
  "ANNEXE II BJSP",
  "BASE DE VIE CENTRALE ANCIENNE BASE",
  "SHARM EL SHEIKH VIP"
];

/******************************
 *  MENU
 ******************************/
function onOpen() {
  buildDropdowns();

  SpreadsheetApp.getUi()
    .createMenu("Gestion Prestataires")
    .addItem("🔄 Actualiser la liste des prestataires", "actualiserPrestataires")
    .addItem("📤 Charger la demande PDF (OCR)", "ouvrirDialogueUploadPDF")
    .addItem("🔑 Configurer la clé API Gemini", "configurerCleGemini")
    .addSeparator()
    .addItem("✅ Générer", "genererTout")
    .addItem("🗑️ Supprimer tous les fichiers", "effacerTout")
    .addSeparator()
    .addItem("📁 Ouvrir dossier Output", "ouvrirDossierOutput")
    .addItem("📄 Ouvrir dossier PDF", "ouvrirDossierPDF")
    .addItem("🖨️ Imprimer tout", "imprimerTout")
    .addToUi();
}

/******************************
 *  Enregistre la clé API Gemini de façon sécurisée
 *  (dans les Propriétés du script, jamais en dur dans le code)
 ******************************/
function configurerCleGemini() {
  const ui = SpreadsheetApp.getUi();
  const existante = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY");
  const message = existante
    ? "Une clé est déjà enregistrée (se terminant par ..." + existante.slice(-4) + "). Colle une nouvelle clé pour la remplacer, ou annule."
    : "Colle ta clé API Gemini (obtenue sur aistudio.google.com/apikey) :";
  const reponse = ui.prompt("Clé API Gemini", message, ui.ButtonSet.OK_CANCEL);

  if (reponse.getSelectedButton() !== ui.Button.OK) return;
  const cle = reponse.getResponseText().trim();
  if (!cle) {
    ui.alert("Aucune clé saisie, rien n'a été modifié.");
    return;
  }
  PropertiesService.getScriptProperties().setProperty("GEMINI_API_KEY", cle);
  ui.alert("Clé Gemini enregistrée avec succès.");
}

/******************************
 *  SYNCHRO PRESTATAIRES DEPUIS SUIVI CPM (source unique du contrat)
 *  Version "menu" (utilise l'UI et la feuille active du classeur ouvert)
 ******************************/
function actualiserPrestataires() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const resultat = synchroniserPrestataires(ss);
  buildDropdowns();
  SpreadsheetApp.getUi().alert(resultat.message);
}

/**
 * Logique partagée de synchronisation, réutilisable par le menu ET par la Web App.
 */
function synchroniserPrestataires(ss) {
  const cpmSS = SpreadsheetApp.openById(SUIVI_CPM_ID);
  const cpmSheet = cpmSS.getSheetByName(SUIVI_CPM_TAB);
  const lastRow = cpmSheet.getLastRow();
  // Une seule lecture de C à N : C=N°Dossier, D=Intitulé ... I=Statut ... M=Entreprise, N=N°Contrat
  const data = cpmSheet.getRange("C3:N" + lastRow).getValues();
  // Colonne « Service » du Suivi CPM (retrouvée par son en-tête, ligne 2) : le service du projet choisit l'émputation tout seul
  const entetes = cpmSheet.getRange(2, 1, 1, cpmSheet.getLastColumn()).getValues()[0].map(h => String(h || '').trim().toLowerCase());
  const colService = entetes.indexOf("service");
  const services = colService >= 0 ? cpmSheet.getRange(3, colService + 1, Math.max(0, lastRow - 2), 1).getValues().map(r => String(r[0] || '').trim()) : [];

  let configSheet = ss.getSheetByName("Config");
  if (!configSheet) configSheet = ss.insertSheet("Config");
  configSheet.clearContents();
  configSheet.getRange("A1:D1").setValues([["NumContrat", "Entreprise", "Intitule", "Service"]]);

  let rows = [];
  data.forEach((row, ir) => {
    const service = services[ir] || "";
    const numDossier = row[0];  // colonne C
    const intitule = row[1];    // colonne D
    const statut = row[6];      // colonne I
    const entreprise = row[10]; // colonne M
    const numContrat = row[11]; // colonne N

    // Prestataire "classique" (contrat avec entreprise + numéro de contrat)
    if (entreprise && numContrat) {
      rows.push([
        numContrat.toString().trim(),
        entreprise.toString().trim(),
        intitule ? intitule.toString().trim() : "",
        service
      ]);
    }

    // "Visite sur site" pour les dossiers marqués "Dossier en cours" (colonne I)
    if (numDossier && statut && statut.toString().trim().toLowerCase() === "dossier en cours") {
      rows.push([
        "Visite sur site",
        "(" + numDossier.toString().trim() + ")",
        intitule ? intitule.toString().trim() : "",
        service
      ]);
    }
  });

  // Tri alphabétique par nom d'entreprise (2e colonne), insensible à la casse/accents
  rows.sort((a, b) => a[1].localeCompare(b[1], "fr", { sensitivity: "base" }));

  if (rows.length > 0) {
    configSheet.getRange(2, 1, rows.length, 4).setValues(rows);
  }

  // Rafraîchit la validation de C2 immédiatement (menu ET web), pour ne
  // plus jamais laisser la liste déroulante du Sheet en retard.
  mettreAJourValidationPrestataire(ss);

  return { success: true, message: "Liste des prestataires actualisée : " + rows.length + " entrée(s) trouvée(s)." };
}

/**
 * Met à jour la liste déroulante (validation) de la cellule C2 à partir
 * de la feuille "Config". Appelée à la fois par buildDropdowns() (menu)
 * et juste après synchroniserPrestataires() (menu ET web), pour que la
 * validation de C2 ne soit JAMAIS désynchronisée par rapport à "Config"
 * — c'est ce décalage qui provoquait l'erreur "Les données saisies dans
 * la cellule C2 ne respectent pas les règles de validation...".
 * setAllowInvalid(true) : garde l'avertissement visuel dans le Sheet,
 * mais n'empêche plus jamais l'écriture programmatique (Web App/menu)
 * même si la liste était temporairement en retard d'une synchro.
 */
function mettreAJourValidationPrestataire(ss, sheet) {
  sheet = sheet || ss.getSheetByName("PEC");
  if (!sheet) return;

  const configSheet = ss.getSheetByName("Config");
  if (!configSheet || configSheet.getLastRow() <= 1) return;

  const data = configSheet.getRange("A2:C" + configSheet.getLastRow()).getValues();
  let options = [];
  data.forEach(([numContrat, entreprise, intitule]) => {
    if (numContrat && entreprise) {
      let option = numContrat + " - " + entreprise;
      if (intitule) option += " - " + intitule;
      options.push(option);
    }
  });

  if (options.length > 0) {
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(options, true)
      .setAllowInvalid(true)
      .build();
    sheet.getRange("C2").setDataValidation(rule);
  }
}

/******************************
 *  MENUS DÉROULANTS + CASES À COCHER (feuille PEC = source unique)
 ******************************/
function buildDropdowns() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("PEC");
  if (!sheet) return;

  // Case à cocher Remplacement (D5)
  const d5 = sheet.getRange("D5");
  if (!d5.getDataValidation()) d5.insertCheckboxes();

  // Date d'arrivée (D7) : format date uniquement, sans heure
  sheet.getRange("D7").setNumberFormat("dd/MM/yyyy");

  // Date de départ (F6) : calculée par défaut (arrivée + 28 jours), modifiable
  if (!sheet.getRange("E6").getValue()) sheet.getRange("E6").setValue("Date de départ");
  sheet.getRange("F6").setNumberFormat("dd/MM/yyyy");

  // Prestataire (C2) — affiché sous la forme "NumContrat - Entreprise - Intitulé"
  mettreAJourValidationPrestataire(ss, sheet);

  // Émputation (C3)
  const ruleEmp = SpreadsheetApp.newDataValidation()
    .requireValueInList(Object.keys(EMPUTATIONS), true)
    .setAllowInvalid(false)
    .build();
  sheet.getRange("C3").setDataValidation(ruleEmp);

  // Base (C4)
  const ruleBase = SpreadsheetApp.newDataValidation()
    .requireValueInList(BASES, true)
    .setAllowInvalid(false)
    .build();
  sheet.getRange("C4").setDataValidation(ruleBase);

  // Case à cocher : Générer PRISE EN CHARGE (label C8 / case D8)
  if (!sheet.getRange("C8").getValue()) sheet.getRange("C8").setValue("Générer Prise en charge");
  const gPEC = sheet.getRange("D8");
  if (!gPEC.getDataValidation()) { gPEC.insertCheckboxes(); gPEC.setValue(true); }

  // Sous-options de la Prise en charge : Hébergement (G7/H7) et Restauration (G8/H8)
  // Indépendantes l'une de l'autre : on peut cocher seulement l'une, l'autre, ou les deux.
  if (!sheet.getRange("G7").getValue()) sheet.getRange("G7").setValue("Hébergement");
  const gHeb = sheet.getRange("H7");
  if (!gHeb.getDataValidation()) { gHeb.insertCheckboxes(); gHeb.setValue(true); }

  if (!sheet.getRange("G8").getValue()) sheet.getRange("G8").setValue("Restauration");
  const gRest = sheet.getRange("H8");
  if (!gRest.getDataValidation()) { gRest.insertCheckboxes(); gRest.setValue(false); }

  // Case à cocher : Générer Autorisation d'accès (label E7 / case F7)
  if (!sheet.getRange("E7").getValue()) sheet.getRange("E7").setValue("Générer Autorisation d'accès");
  const gAuto = sheet.getRange("F7");
  if (!gAuto.getDataValidation()) { gAuto.insertCheckboxes(); gAuto.setValue(false); }

  // Case à cocher : Autorisation valable 2 mois (label E8 / case F8)
  if (!sheet.getRange("E8").getValue()) sheet.getRange("E8").setValue("Autorisation valable 2 mois");
  const gMois = sheet.getRange("F8");
  if (!gMois.getDataValidation()) { gMois.insertCheckboxes(); gMois.setValue(false); }
}

/******************************
 *  AUTO-REMPLISSAGE (feuille PEC uniquement)
 ******************************/
function onEdit(e) {
  const sheet = e.range.getSheet();
  if (sheet.getName() !== "PEC") return;

  const cell = e.range.getA1Notation();

  if (cell === "C2") {
    const val = e.range.getValue();
    if (!val) { sheet.getRange("D2").setValue(""); sheet.getRange("E2").setValue(""); return; }
    // Format C2 : "NumContrat - Entreprise - Intitulé" -> D2 = numéro, E2 = intitulé
    const parts = val.split(" - ");
    sheet.getRange("D2").setValue(parts[0].trim());
    sheet.getRange("E2").setValue(parts.length > 2 ? parts.slice(2).join(" - ").trim() : "");
  }

  if (cell === "C3") {
    const val = e.range.getValue();
    sheet.getRange("D3").setValue(EMPUTATIONS[val] || "");
  }

  if (cell === "D7") {
    const val = e.range.getValue();
    if (val instanceof Date) {
      const depart = new Date(val);
      depart.setDate(depart.getDate() + 28);
      sheet.getRange("F6").setValue(depart);
    } else if (!val) {
      sheet.getRange("F6").setValue("");
    }
  }
}

/******************************
 *  GÉNÉRATION GLOBALE (bouton unique du menu, selon cases cochées)
 ******************************/
function genererTout() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pecSheet = ss.getSheetByName("PEC");
  if (!pecSheet) { SpreadsheetApp.getUi().alert("La feuille 'PEC' n'existe pas."); return; }

  const genererPECFlag = pecSheet.getRange("D8").getValue();
  const genererAutoFlag = pecSheet.getRange("F7").getValue();

  if (!genererPECFlag && !genererAutoFlag) {
    SpreadsheetApp.getUi().alert("Coche au moins une case : Prise en charge et/ou Autorisation d'accès.");
    return;
  }

  let bilan = [];

  if (genererPECFlag) {
    genererPEC(ss, false);
    bilan.push("Prise en charge générée.");
  }

  if (genererAutoFlag) {
    genererAutorisations(ss, false);
    bilan.push("Autorisation(s) d'accès + macaron(s) générés.");
  }

  SpreadsheetApp.getUi().alert(bilan.join("\n"));
}

/******************************
 *  WEB APP — sert le formulaire qui masque le Sheet
 ******************************/
// L'ancienne page web (doGet / Formulaire.html) est retirée : la prise en charge s'utilise dans le portail (page prise-en-charge.html, via la passerelle).

const ORGANISMES_TAB = "Organismes";
/** Organismes hors Suivi CPM : [{ option, nom, detail, emputation, base }] (onglet « Organismes » : Organisme | Détail | Émputation | Base). */
function lireOrganismes_(ss) {
  const sh = ss.getSheetByName(ORGANISMES_TAB);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues()
    .map(r => ({ nom: String(r[0] || "").trim(), detail: String(r[1] || "").trim(), emputation: String(r[2] || "").trim(), base: String(r[3] || "").trim() }))
    .filter(o => o.nom).map(o => Object.assign(o, { option: pecOptionOrganisme_(o.nom, o.detail) }));
}
/** Ajoute un organisme à la liste (appelé par le formulaire) ; ne touche ni au Suivi CPM ni à « Config ». Renvoie l'option à sélectionner. */
function ajouterOrganisme(nom, detail, emputation, base) {
  const option = pecOptionOrganisme_(nom, detail);
  if (!option) throw new Error("Indiquez le nom de l'organisme.");
  if (option.length > 200) throw new Error("Nom trop long (200 caractères au plus).");
  const ss = SpreadsheetApp.openById(PEC_SS_ID);
  let sh = ss.getSheetByName(ORGANISMES_TAB);
  if (!sh) { sh = ss.insertSheet(ORGANISMES_TAB); sh.getRange("A1:D1").setValues([["Organisme", "Détail", "Émputation", "Base"]]); sh.setFrozenRows(1); }
  if (!lireOrganismes_(ss).some(o => o.option.toLowerCase() === option.toLowerCase())) {
    const emp = emputation && EMPUTATIONS[emputation] !== undefined ? emputation : "";
    sh.appendRow([option.split(" - ")[1], option.split(" - ").slice(2).join(" - "), emp, BASES.indexOf(base) !== -1 ? base : ""]);
  }
  return option;
}

/**
 * Renvoie toutes les options nécessaires pour remplir les listes déroulantes
 * du formulaire web (prestataires, émputations, bases).
 */
function obtenirOptionsFormulaire() {
  const ss = SpreadsheetApp.openById(PEC_SS_ID);
  const configSheet = ss.getSheetByName("Config");

  let prestataires = [];
  const servicesParPrestataire = {};   // « N° - Entreprise - Intitulé » → émputation (service du projet dans le Suivi CPM)
  const basesParPrestataire = {};      // « N° - Entreprise - Intitulé » → base habituelle de l'entreprise (dernière base désignée)
  const memoire = basesParEntreprise_(), habitudes = habitudesParEntreprise_(), habitudesParPrestataire = {};   // « N° - Entreprise - Intitulé » → documents et type habituels de l'entreprise
  if (configSheet && configSheet.getLastRow() > 1) {
    const data = configSheet.getRange("A2:D" + configSheet.getLastRow()).getValues();
    data.forEach(([numContrat, entreprise, intitule, service]) => {
      if (numContrat && entreprise) {
        let option = numContrat + " - " + entreprise;
        if (intitule) option += " - " + intitule;
        prestataires.push(option);
        const emp = pecServiceVersEmputation_(service, Object.keys(EMPUTATIONS));
        if (emp) servicesParPrestataire[option] = emp;
        const bh = memoire[pecCleEntreprise_(option)]; if (bh) basesParPrestataire[option] = bh;
        const hab = habitudes[pecCleEntreprise_(option)]; if (hab) habitudesParPrestataire[option] = hab;
      }
    });
  }

  // organismes hors Suivi CPM (onglet « Organismes » du classeur PEC : jamais écrit dans le Suivi CPM ni dans « Config », qui est reconstruit à chaque synchronisation)
  lireOrganismes_(ss).forEach(o => {
    prestataires.push(o.option);
    if (o.emputation && EMPUTATIONS[o.emputation] !== undefined) servicesParPrestataire[o.option] = o.emputation;
    const bh = o.base || memoire[pecCleEntreprise_(o.option)]; if (bh) basesParPrestataire[o.option] = bh;
    const hab = habitudes[pecCleEntreprise_(o.option)]; if (hab) habitudesParPrestataire[o.option] = hab;
  });

  return {
    prestataires: prestataires,
    servicesParPrestataire: servicesParPrestataire,
    basesParPrestataire: basesParPrestataire,
    habitudesParPrestataire: habitudesParPrestataire,
    emputations: Object.keys(EMPUTATIONS),
    bases: BASES
  };
}

/**
 * Reçoit les données du formulaire web, les écrit dans la feuille PEC
 * (comme si un utilisateur avait rempli les cellules à la main), puis
 * lance la génération. Renvoie un objet {success, message, liens} au
 * formulaire pour affichage.
 */
/** Base habituelle de chaque entreprise : { cléEntreprise: base }, gardée dans les propriétés du script (partagée par tous les utilisateurs). */
function basesParEntreprise_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("BASES_PAR_ENTREPRISE") || "{}"); } catch (e) { return {}; } }
function retenirBaseEntreprise_(prestataire, base) {
  try {
    const cle = pecCleEntreprise_(prestataire); if (!cle || BASES.indexOf(base) === -1) return;
    const m = basesParEntreprise_(); if (m[cle] === base) return; m[cle] = base;
    PropertiesService.getScriptProperties().setProperty("BASES_PAR_ENTREPRISE", JSON.stringify(m));
  } catch (e) { Logger.log("Base par défaut non mémorisée : " + e.message); }
}

/**
 * Habitudes de chaque entreprise : { cléEntreprise: { pec, auto, heb, rest } } = documents demandés la dernière fois (prise en charge, autorisation d'accès) et, pour la prise en charge,
 * hébergement et / ou restauration. À la sélection de l'entreprise, le formulaire se règle tout seul (la base habituelle est mémorisée à part, voir basesParEntreprise_) ; tout reste modifiable.
 */
function habitudesParEntreprise_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("HABITUDES_PAR_ENTREPRISE") || "{}"); } catch (e) { return {}; } }
function retenirHabitudes_(prestataire, formData) {
  try {
    const cle = pecCleEntreprise_(prestataire); if (!cle || (!formData.genererPEC && !formData.genererAuto)) return;
    const h = { pec: !!formData.genererPEC, auto: !!formData.genererAuto, heb: !!formData.hebergement, rest: !!formData.restauration };
    const m = habitudesParEntreprise_(), a = m[cle]; if (a && a.pec === h.pec && a.auto === h.auto && a.heb === h.heb && a.rest === h.rest) return;
    if (formData.genererPEC && !h.heb && !h.rest) return;   // jamais une prise en charge sans hébergement ni restauration
    m[cle] = h; PropertiesService.getScriptProperties().setProperty("HABITUDES_PAR_ENTREPRISE", JSON.stringify(m));
  } catch (e) { Logger.log("Habitudes non mémorisées : " + e.message); }
}

function soumettreFormulairePEC(formData) {
  try {
    const ss = SpreadsheetApp.openById(PEC_SS_ID);
    const sheet = ss.getSheetByName("PEC");
    if (!sheet) throw new Error("La feuille 'PEC' est introuvable.");

    if (!formData.prestataire) throw new Error("Sélectionne un prestataire.");
    // Émputation et base ne servent qu'à la Prise en charge (une autorisation d'accès seule n'en a pas besoin)
    if (formData.genererPEC && !formData.emputation) throw new Error("Sélectionne une émputation.");
    if (formData.genererPEC && !formData.base) throw new Error("Sélectionne une base.");

    // C2 / D2 / E2 (format "NumContrat - Entreprise - Intitulé")
    sheet.getRange("C2").setValue(formData.prestataire);
    const partsPrestataire = formData.prestataire.split(" - ");
    sheet.getRange("D2").setValue(partsPrestataire[0] ? partsPrestataire[0].trim() : "");
    sheet.getRange("E2").setValue(partsPrestataire.length > 2 ? partsPrestataire.slice(2).join(" - ").trim() : "");

    // C3 / D3
    if (formData.emputation) { sheet.getRange("C3").setValue(formData.emputation); sheet.getRange("D3").setValue(EMPUTATIONS[formData.emputation] || ""); }
    else { sheet.getRange("C3:D3").clearContent(); }

    const PERSONNES_PAR_PEC = 8, PERSONNES_PAR_AUTORISATION = 12;
    const toutes = (formData.personnes || []).filter(p => p);
    const avecNomBrut = toutes.filter(p => String(p.nom || "").trim());
    const dedup = pecDedoublonner_(avecNomBrut), avecNom = dedup.personnes;   // prise en charge : une même personne saisie deux fois n'est prise en charge qu'une fois (les autorisations d'accès gardent leur règle : un chauffeur sur plusieurs véhicules)
    const avecVehicule = toutes.filter(p => String(p.immatriculation || "").trim());

    // C4 : la liste de validation a pu être posée avec d'anciennes bases ; on la remet à jour (la base de chaque prise en charge est écrite plus bas, une par groupe)
    sheet.getRange("C4").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(BASES, true).setAllowInvalid(false).build());

    // D5 Remplacement
    sheet.getRange("D5").setValue(!!formData.remplacement);

    // D6 Numéro de chambre
    sheet.getRange("D6").setNumberFormat("@").setValue(String(formData.numeroChambre || "")); // texte : « 04/09 » ne doit pas devenir une date

    // D7 Date d'arrivée (input HTML type="date" -> "AAAA-MM-JJ")
    if (formData.dateArrivee) {
      const [an, mois, jourN] = formData.dateArrivee.split("-").map(Number);
      sheet.getRange("D7").setValue(new Date(an, mois - 1, jourN));
    } else {
      sheet.getRange("D7").setValue("");
    }

    // F6 Date de départ (input HTML type="date" -> "AAAA-MM-JJ")
    if (formData.dateDepart) {
      const [anD, moisD, jourD] = formData.dateDepart.split("-").map(Number);
      sheet.getRange("F6").setValue(new Date(anD, moisD - 1, jourD));
    } else {
      sheet.getRange("F6").setValue("");
    }

    // D8 / F7 / F8
    sheet.getRange("D8").setValue(!!formData.genererPEC);
    sheet.getRange("F7").setValue(!!formData.genererAuto);
    sheet.getRange("F8").setValue(!!formData.valable2Mois);

    // H7 / H8 — sous-options Hébergement / Restauration (indépendantes)
    sheet.getRange("H7").setValue(!!formData.hebergement);
    sheet.getRange("H8").setValue(!!formData.restauration);

    if (!formData.genererPEC && !formData.genererAuto) {
      throw new Error("Coche au moins 'Prise en charge' ou 'Autorisation d'accès'.");
    }
    if (formData.genererPEC && !formData.hebergement && !formData.restauration) {
      throw new Error("Coche au moins 'Hébergement' ou 'Restauration' pour la Prise en charge.");
    }

    // Prise en charge : une par base de vie (chaque personne a sa base, à défaut celle du formulaire), 8 personnes au plus par document (capacité du modèle)
    const groupesPEC = formData.genererPEC ? repartirParBase_(avecNom, formData.base, PERSONNES_PAR_PEC) : [];
    groupesPEC.forEach(g => { if (BASES.indexOf(g.base) === -1) throw new Error(g.base ? "Base inconnue : « " + g.base + " »." : "Choisis la base de vie de chaque personne (ou une base par défaut)."); });
    if (formData.genererPEC && !groupesPEC.length) throw new Error("Aucune personne renseignée pour la Prise en charge.");
    if (groupesPEC.length) retenirBaseEntreprise_(formData.prestataire, groupesPEC[0].base);   // la base désignée devient celle par défaut de cette entreprise

    // Autorisations / macarons : 12 véhicules au plus par lot (lignes du classeur) ; plusieurs lots si besoin
    const lotsAuto = formData.genererAuto ? repartirParBase_(avecVehicule, "", PERSONNES_PAR_AUTORISATION) : [];
    if (formData.genererAuto && !lotsAuto.length) throw new Error("Aucun véhicule renseigné pour l'Autorisation d'accès (type et immatriculation).");

    // Écriture d'un lot de personnes dans le tableau du classeur (C10:F21) puis génération (mode silencieux : pas de ui.alert, on récupère les liens)
    const ecrireTableau = (liste) => {
      sheet.getRange("C10:F21").clearContent();
      const lignes = liste.map(p => [p.nom || "", p.prenom || "", p.typeVehicule || "", p.immatriculation || ""]);
      if (lignes.length > 0) sheet.getRange(10, 3, lignes.length, 4).setValues(lignes);
      SpreadsheetApp.flush();
    };
    let liens = [];
    const avertAuto = [];

    groupesPEC.forEach(g => {
      sheet.getRange("C4").setValue(g.base);
      ecrireTableau(g.personnes);
      // Fonction(s) des personnes, écrite(s) sous la base dans la case « Observations » (case à cocher, facultatif)
      const fonctions = [];
      g.personnes.forEach(p => { const f = (p.fonction || "").toString().trim(); if (p.nom && f && fonctions.indexOf(f) === -1) fonctions.push(f); });
      const suffixe = groupesPEC.length > 1 ? "_" + safeName(g.base) + (g.parties > 1 ? "_" + g.partie : "") : "";
      const resultatPEC = genererPEC(ss, true, { observation: formData.fonctionObservation ? fonctions.join(" / ") : "", fonctions: g.personnes.filter(p => p.nom).map(p => (p.fonction || "").toString().trim()), suffixe: suffixe, renouvellement: !!formData.renouvellement });
      const etiquette = groupesPEC.length > 1 ? " — " + g.base + (g.parties > 1 ? " (" + g.partie + "/" + g.parties + ")" : "") : "";
      if (resultatPEC && resultatPEC.url) liens.push({ nom: "Prise en charge" + etiquette + " (PDF)", url: resultatPEC.url });
    });

    const macarons = [];   // { id, source } de chaque macaron généré : pour l'impression automatique côté formulaire, si acceptée à la question posée avant génération
    lotsAuto.forEach((g, k) => {
      ecrireTableau(g.personnes);
      const resultatAuto = genererAutorisations(ss, true, { travailNuit: !!formData.travailNuit, avertirSites: !!formData.avertirSites });
      const etiquette = lotsAuto.length > 1 ? " (" + (k + 1) + "/" + lotsAuto.length + ")" : "";
      if (resultatAuto) {
        (resultatAuto.avertissements || []).forEach(x => { if (avertAuto.indexOf(x) < 0) avertAuto.push(x); });
        if (resultatAuto.autoUrl) liens.push({ nom: "Autorisation(s) d'accès" + etiquette + " (PDF)", url: resultatAuto.autoUrl });
        if (resultatAuto.macaronUrl) liens.push({ nom: "Macaron(s)" + etiquette + " (PDF)", url: resultatAuto.macaronUrl });
        if (resultatAuto.macaronId) macarons.push({ id: resultatAuto.macaronId, source: resultatAuto.macaronSource });
      }
    });

    // Enquêtes administratives : on ajoute seulement les personnes absentes de toutes les Enquêtes (jamais de doublon) ; ne bloque jamais la génération
    let message = "Génération terminée avec succès.";
    if (formData.genererPEC && dedup.ignores.length) message += "\n" + dedup.ignores.length + " doublon(s) ignoré(s) dans la prise en charge (même nom et prénom saisis deux fois) : " + dedup.ignores.join(", ") + ".";
    avertAuto.forEach(x => { message += "\n⚠ " + x; });   // ce que le document n'a pas pu faire (sites, case Nuit) : visible tout de suite
    let enq = null;
    if (formData.injecterEnquetes) {
      enq = injecterEnquetes_(formData);
      const resume = enqResume_(enq);
      if (resume) message += "\n" + resume;
    }
    journaliserPEC_(ss, formData, enq);

    retenirHabitudes_(formData.prestataire, formData);   // documents et type (hébergement / restauration) habituels de cette entreprise
    return { success: true, message: message, liens: liens, macarons: macarons };

  } catch (err) {
    return { success: false, message: err.message };
  }
}

/******************************
 *  UPLOAD & OCR DEMANDE PDF (PEC) — dialogue depuis le MENU du Sheet
 *  (indépendant de la version Web ci-dessus : celle-ci écrit directement
 *  dans la feuille active, utilisée quand on travaille dans le Sheet)
 ******************************/
function ouvrirDialogueUploadPDF() {
  const htmlContent = `
    <!DOCTYPE html>
    <html><head><base target="_top">
    <style>
      body { font-family: Arial, sans-serif; padding: 15px; background-color: #f8f9fa; color: #333; }
      .container { border: 2px dashed #0b57d0; padding: 20px; text-align: center; border-radius: 8px; background: #fff; }
      input[type="file"] { display: none; }
      .btn-select { background-color: #0b57d0; color: white; padding: 10px 20px; border-radius: 4px; cursor: pointer; display: inline-block; font-weight: bold; }
      #status { margin-top: 15px; font-weight: bold; color: #d93025; }
      .spinner { display: none; margin: 10px auto; border: 4px solid #f3f3f3; border-top: 4px solid #0b57d0; border-radius: 50%; width: 30px; height: 30px; animation: spin 1s linear infinite; }
      @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
    </style></head>
    <body>
      <div class="container">
        <h3>Charger la demande PDF du prestataire</h3>
        <label class="btn-select" for="pdfFile">Choisir le PDF</label>
        <input type="file" id="pdfFile" accept="application/pdf" onchange="traiterFichier(this)">
        <div id="file-name"></div>
        <div class="spinner" id="spinner"></div>
        <div id="status"></div>
      </div>
      <script>
        function traiterFichier(input) {
          const file = input.files[0];
          if (!file) return;
          document.getElementById('status').innerText = "Analyse et OCR du PDF en cours...";
          document.getElementById('status').style.color = "#0b57d0";
          document.getElementById('spinner').style.display = "block";
          const reader = new FileReader();
          reader.onload = function(e) {
            const data = e.target.result.split(',')[1];
            google.script.run
              .withSuccessHandler(function(res) {
                document.getElementById('spinner').style.display = "none";
                document.getElementById('status').innerText = res;
                document.getElementById('status').style.color = "green";
                setTimeout(function() { google.script.host.close(); }, 2000);
              })
              .withFailureHandler(function(err) {
                document.getElementById('spinner').style.display = "none";
                document.getElementById('status').innerText = "Erreur: " + err.message;
                document.getElementById('status').style.color = "red";
              })
              .traiterPDFUploadPEC(data, file.name);
          };
          reader.readAsDataURL(file);
        }
      </script>
    </body></html>
  `;
  const htmlOutput = HtmlService.createHtmlOutput(htmlContent).setWidth(450).setHeight(280);
  SpreadsheetApp.getUi().showModalDialog(htmlOutput, "Upload demande prise en charge");
}

function traiterPDFUploadPEC(base64Data, fileName) {
  const bytes = Utilities.base64Decode(base64Data);
  const pdfBlob = Utilities.newBlob(bytes, "application/pdf", fileName);

  const cleGemini = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY");
  let personnes = [];
  let dateDetectee = null;

  if (cleGemini) {
    try {
      const resultat = extraireAvecGemini(base64Data, cleGemini);
      personnes = resultat.personnes;
      dateDetectee = resultat.dateDebut;
    } catch (e) {
      // En cas d'échec Gemini (quota, réseau, format inattendu...), on bascule sur l'OCR Drive classique
      Logger.log("Extraction Gemini échouée, repli sur OCR Drive : " + e.message);
    }
  }

  if (personnes.length === 0) {
    const resultatOCR = extraireAvecOcrDrive(pdfBlob, fileName);
    personnes = resultatOCR.personnes;
    dateDetectee = resultatOCR.dateDetectee;
  }

  if (personnes.length === 0) {
    return "Aucun nom/prénom identifié dans le document. Vérifie le format ou saisis manuellement.";
  }

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("PEC");
  const startRow = 10;
  const maxPersonnes = Math.min(personnes.length, 12);
  const rowData = personnes.slice(0, maxPersonnes).map(p => [p.nom, p.prenom]);
  sheet.getRange(startRow, 3, rowData.length, 2).setValues(rowData); // colonnes C, D

  let message = "Succès : " + rowData.length + " personne(s) extraite(s) !";

  const dateActuelle = sheet.getRange("D7").getValue();
  if (dateDetectee && !dateActuelle) {
    sheet.getRange("D7").setValue(dateDetectee);
    message += " Date de début détectée : " + dateDetectee + " (vérifie-la).";
  } else if (!dateDetectee) {
    message += " Aucune date de début détectée automatiquement, pense à la vérifier/saisir.";
  }

  return message;
}

/******************************
 *  Extraction via l'API Gemini (lecture directe du PDF, comprend
 *  vraiment le contenu — pas de regex ni de format imposé).
 *  Nécessite une clé configurée via "🔑 Configurer la clé API Gemini".
 ******************************/
function extraireAvecGemini(base64Pdf, cleApi) {
  const modele = "gemini-2.0-flash";
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + modele + ":generateContent";

  const prompt = "Tu analyses une lettre de demande de prise en charge envoyée par une entreprise prestataire. "
    + "Extrait la liste des personnes (agents) citées nommément dans la lettre (tableau « liste nominative » : colonnes NOM, PRENOM, FONCTION ; ignore la date de naissance et le numéro), et la date de début d'accès/prise en charge si elle est mentionnée. "
    + "Ignore l'en-tête, l'adresse, le numéro de contrat, la signature et tout ce qui n'est pas un nom de personne. "
    + "Corrige la casse : chaque nom et prénom doit commencer par une majuscule, le reste en minuscules. "
    + "Réponds UNIQUEMENT avec un JSON strictement de cette forme, sans texte autour : "
    + '{"personnes":[{"nom":"...","prenom":"...","fonction":"..."}],"dateDebut":"JJ/MM/AAAA ou null"}';

  const payload = {
    contents: [{
      parts: [
        { text: prompt },
        { inline_data: { mime_type: "application/pdf", data: base64Pdf } }
      ]
    }],
    generationConfig: { response_mime_type: "application/json" }
  };

  const options = {
    method: "post",
    contentType: "application/json",
    headers: { "x-goog-api-key": cleApi },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  const reponse = UrlFetchApp.fetch(url, options);
  const code = reponse.getResponseCode();
  if (code !== 200) {
    throw new Error("Gemini a répondu " + code + " : " + reponse.getContentText());
  }

  const data = JSON.parse(reponse.getContentText());
  const texteJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!texteJson) throw new Error("Réponse Gemini vide ou inattendue.");

  const resultat = JSON.parse(texteJson);
  const personnes = (resultat.personnes || [])
    .filter(p => p.nom && p.prenom)
    .map(p => ({ nom: pecCap_(p.nom), prenom: pecCap_(p.prenom), fonction: pecFonction_(p.fonction) }));

  return {
    personnes,
    dateDebut: resultat.dateDebut && resultat.dateDebut !== "null" ? resultat.dateDebut : null
  };
}

/******************************
 *  OCR Drive classique (repli si pas de clé Gemini ou en cas d'échec)
 ******************************/
function extraireAvecOcrDrive(pdfBlob, fileName) {
  let tempDocFile;
  if (typeof Drive !== 'undefined' && Drive.Files && typeof Drive.Files.create === 'function') {
    tempDocFile = Drive.Files.create(
      { name: "TEMP_OCR_" + fileName, mimeType: "application/vnd.google-apps.document" },
      pdfBlob, { ocrLanguage: "fr" }
    );
  } else if (typeof Drive !== 'undefined' && Drive.Files && typeof Drive.Files.insert === 'function') {
    tempDocFile = Drive.Files.insert(
      { title: "TEMP_OCR_" + fileName, mimeType: "application/vnd.google-apps.document" },
      pdfBlob, { ocr: true, ocrLanguage: "fr" }
    );
  } else {
    throw new Error("Le service 'Drive API' n'est pas activé. Ajoutez-le via (+) sous 'Services'.");
  }

  const tempDoc = DocumentApp.openById(tempDocFile.id);
  const resultat = extraireDonneesPEC(tempDoc);
  DriveApp.getFileById(tempDocFile.id).setTrashed(true);
  return resultat;
}

/**
 * Met une majuscule en début de mot, le reste en minuscule
 * (ex: "BENAREB" -> "Benareb", "mohamed" -> "Mohamed")
 */
function capitaliser(str) {
  return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
}

/**
 * Extraction intelligente : cherche un vrai tableau OCR avec colonnes Nom/Prénom,
 * peu importe leur ordre ou position. Fallback en texte brut si l'OCR n'a pas
 * reconstruit de tableau.
 */
function extraireDonneesPEC(doc) {
  const body = doc.getBody();
  let personnes = [];
  const tables = body.getTables();
  for (let t = 0; t < tables.length && personnes.length === 0; t++) {
    const table = tables[t], lignes = [];
    for (let r = 0; r < table.getNumRows(); r++) {
      const row = table.getRow(r), cellules = [];
      for (let c = 0; c < row.getNumCells(); c++) cellules.push(row.getCell(c).getText());
      lignes.push(cellules);
    }
    personnes = pecLireTableau_(lignes);
  }
  const fullText = body.getText();
  if (personnes.length === 0) personnes = pecLireTexte_(fullText);   // OCR sans tableau reconstruit (scan penché, cadre pâle…)
  return { personnes, dateDetectee: pecLireDate_(fullText), contrat: pecLireContrat_(fullText), texte: fullText };
}

const PEC_LOGO_B64_ = "iVBORw0KGgoAAAANSUhEUgAAAKoAAAD+CAMAAACdt25RAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAH4UExURQAAAAAAAAAAAAAAAP9VAAAAAAAAAAAAANttAAAAAP+AAAAAAOZmAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOx7AAAAAAAAAO17AAAAAAAAAAAAAAAAAPGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPB7AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAO+BAAAAAAAAAAAAAAAAAPCAAAAAAAAAAPGBAAAAAO6AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAO6AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAO6AAAAAAO6AAAAAAPCBAHba2BgAAACmdFJOUwABAgMDBAUHBwgICQoLDA0ODxESFBUWFxobGxwdHR8gISQkJicoKSsvMDEzNDU2PkBCREZISUpMTU9QU1VWWltcXV5gZWxvcXN0dnd5e3+AgoWGh4mMjo+TlpebnZ+hoqSoqaytrq+wsbS1ur2/wMHCxcbHyMnKy8zNztHS09TV1tna293d3uDh4uLj5eXm5ufp6uvt7u/w8fLy9Pb3+Pr7/P39/v7gY/ddAAAACXBIWXMAACHVAAAh1QEEnLSdAAAHcUlEQVR4Xu2b9ZccRRSFm0WCuwcIwd3d3d3dbXF39xAIARIsRAnNv0m9W7erqm26k+13eobzvh+mv3eruuZmdrM72T3JepHnlAo35etpbbybr6GBvO2kBfC1OxRIF7n6uMznbQuBzeUdMg3bdROOJFn2PK812vJIZUdlXDA4L5Jl7/Baoy2PVHZUxgVyFI5LmNqqG3BaZLPLhquanZzfQFswOBq8ycQxYNXhWIuj83w5Z880Vj0MJ9fOHrDq6nwTrYXb4vYVUfP8F1oBDsanZ4ly1Z14dZRyMvfxmlV70Gs7msb8fk7CcxJ4xVrUcquNWK0+d7nq3s7+8lp75iw7G4njDwYY6I7SiAEcz6S0oVkJko5XNdHaEaswe3gI3KuQjnASnhLT9lFh1VMcSMBaJp5+VS/HFLgXIRQGkhEa+NCHPt2iqg5mQq+q8JSYwkAcYQkIGfeoeiSiANNeVb+Fevh5gDwaiCMsvycYN0F7VHX8irSAYXdVCNg2jI8FE/GEEZIemXq/qo7XsODxSVfVN3AVmPvvJGJBPGGE3IKstAnau6oDSwBjR1U8CosZZ3djFAviCWMQAcOVUdurussuSBJewqpDhslVAwwdL4Y5iCeMQQQMt0ZtrVpcK6xBni9z2qvqNswE/9ZcLIgnjJA5ZBweiLqlVbkgK32qMvEguTEYMhBGCBfOgy+o6hKsuFeru+oiBgRZtOLVSxbOh0FP89q7avrhC2Dlm/aqcIFzQRImKsQJltK7ajwt4TeuNFd9CurARzrBpx/AD/cDvPRUh3iPbEAMPT8qLOgdkHYaqvbBb2/Yf51fWMmxN3ITtQX3dWxrqu7pt2d7cI5wIbuPc0+ekXu259CM27AVVd/3ux2fMClgLDDpR/c9snyqyGrsPAthJ6djs+dCZh6GBQdd4R64NBG/3VH6cUqKXy5bJ9WfY/G7ieN1JiW4RrIPKO79dvGv0nwdt3oOPOOMSyocxyX3OXK0v/obF+8/Ab+xxrV3XUqr8iXO3OieJN6bHNN64mRwaO2DuDA0zgzvDjkOQvG58RLnQeCZef4QgwHgiQ4Gg8Aj6z87WAA80cFgEOZ4Zn4ZgyHgkfl7nAeCp3IaBo0zHb9rHOqOXEU1DMMwjP8TR3z1w9SDov/OBK7odtRpZ2ZeU6lKmX6yXSnTz+y8qFZVBauqgVXVwKpqYFU1sKoaWFUNrKoGVlUDq6qBVdXAqmpgVTWwqhpYVQ2sqgb9q+J3MaPCIp1w+5iwSSfcPiZs0gm3jwmbdLIz948Im/Tg0IPHYTs23YKqI/Ld7FT1f1WoU88MVXVdKdPPDFW1d1YqWFUNrKoGVlUDq6qBVdXAqmpgVTWwqhpYVQ2sqgZWVYNZqvo3ZfqxH1ppMFs/YZ2VrlI1O4fDdIOqo8Ii3XD/mPzIKl1w+6iwShfcPSqs0gV3j8lJrNIFt49I7/9GNzPfAKyqDlZVA6uqgVXVwKpqYFU1sKoaWFUNrKoGVlUDq6qBVdXAqmpgVTWwqhpYVQX+nJ2qs/Nry39mp2o2M1XlFxzU6WZHaToIPHAC3Dg+7DMBbhwf9pkAN44P+0yAG8eHfSbAjePDPhPgxoXBs2YAq6qBVdXAqmpgVTWwqhpYVQ2sqgZWVQOrqoFV1cCqamBVNbCqGlhVDayqBlZVA6uqgVXVYJaqGoZhGIZhGFNNLtC3mkEO6WSQZxnkkE4GeZZBDulkkGcZ5JBOBnmWxkOWSHgJB4KNO3GIvOzSF+jkSdlJJ5KUo2PivEgWr+GQ8IXkSzk4ZHQ3PegelzGaQ+Y4hUGWLWaS5xcw4Y14zPP1DB1MirVSFCZ5OlbdTVSI+wEmYZ4B1/GY5ytiBLbFnGXrOANmnMhqpkm8Ho/lrJjeL4bsObEEhMnLJTDjRO6sJH7P25w863zIqcCH1dTnVEdpkmEfekBCByfSlEnIKy/Ne+rhxQif5hSRdH4eOj+PjyVcKA0FEtbiR5rCLNtfLu7juWg/Bz4DNmPlBGe7wPxxUSGbk3CbqOlTe+XCs/Ab4bh3IzTd/32wxmf8lNePsOhBwL/78Gh3i10NjSGMziHRuvs/JV8RKIwxfC7YUWI/Q5k4HpVQwJT6bsGQRX0smOOXZEi01ZMhWkqSFoorQHyA2Bpoll0lw11iIpUbsw0i4SthiEva6skQLSVJg26CCTIdLvKzmOMiGZ4QE6neiKrFV7jGHRM8GaKlJGmiu8PzfKMMMMT0fYMhi/qWyAZkWfZ6iBuOaPBkiJaSpIk6MGEMUvJozaH32o4G/837wxigsM+g3s8Mhoz6qhDHQpIzEoUlCku1tqPsazHIN57sRKhfwLuC/CrRX6FIo1HP9ZfsWF6LhcheMYQlCiuBON1c8voNzXEMYYXiQm7HAr86FyBruDFoShJ7LXn2DaYE5pxIkpUU7+GIXyjfmGY1LW91JKnXkrftL783YJZ4oa9ABJ87nmWQ5z8xaboRYBDadqTuWIHZcTMemSbnlE+u6vKoBf6gxzk5lgo1deyAnde37kgdLJP97ttodQHnrOTgSNadLF36H8VTKqpyulPcAAAAAElFTkSuQmCC";
/**
 * Construit la « Demande de Prise en Charge » (modèle MG) dans un document vide : logo + trois lignes, titre encadré, « Rhourde Nouss, le : », deux cases,
 * tableau (une ligne par personne : nom, dates, nombre, S/traitant, SH, fonction, base réservée à la Division MG, centre de coût), trois signatures.
 * d = { jour, dateArrivee, dateDepart, cases: { complete, restauration }, personnes: [{ nom, fonction }], entreprise, numContrat, sh, centre, mention }.
 */
/** Pur : colonnes « Entreprise S/traitant » et « Entreprise SH » du modèle PEC. d.sh ne doit être vrai que pour le cas « SONATRACH
 *  elle-même, sans sous-traitant » d'un vrai contrat (alors la colonne S/traitant reste vide et SH affiche « X ») — jamais pour un
 *  organisme (d.sh doit y être forcé à false par l'appelant : son nom doit toujours s'afficher, jamais remplacé par un simple « X »). */
function pecColonneEntreprise_(d) {
  return { texte: d.sh ? "" : d.entreprise + (d.numContrat ? " (" + d.numContrat + ")" : ""), sh: d.sh ? "X" : "" };
}
function pecConstruireDoc_(doc, d) {
  const body = doc.getBody();
  body.clear();
  body.setPageWidth(842).setPageHeight(595).setMarginTop(28).setMarginBottom(28).setMarginLeft(40).setMarginRight(40);
  const H = DocumentApp.HorizontalAlignment, V = DocumentApp.VerticalAlignment;
  const texte = (el, o) => { o = o || {}; el.editAsText().setFontFamily(o.police || "Arial").setFontSize(o.taille || 11).setBold(!!o.gras); return el; };
  const para = (p, o) => { o = o || {}; p.setAlignment(o.align || H.LEFT).setSpacingBefore(0).setSpacingAfter(o.apres || 0).setIndentStart(0).setIndentFirstLine(0); return p; };
  const cellule = (c, t, o) => { o = o || {}; c.setText(String(t == null ? "" : t)); c.setVerticalAlignment(o.v || V.CENTER).setPaddingTop(3).setPaddingBottom(3).setPaddingLeft(4).setPaddingRight(4); texte(c, o); for (let i = 0; i < c.getNumChildren(); i++) para(c.getChild(i).asParagraph(), o); };

  // En-tête sur trois colonnes : logo et trois lignes à gauche, titre encadré CENTRÉ au milieu de la page, date à droite (plus bas que le haut du cadre)
  const tete = body.appendTable([["", "", ""]]);
  tete.setBorderWidth(0).setColumnWidth(0, 231).setColumnWidth(1, 300).setColumnWidth(2, 231);
  const gauche = tete.getCell(0, 0), milieu = tete.getCell(0, 1), droite = tete.getCell(0, 2);
  [gauche, milieu, droite].forEach(c => c.setVerticalAlignment(V.TOP));
  const pl = gauche.getChild(0).asParagraph(); para(pl);
  pl.appendInlineImage(Utilities.newBlob(Utilities.base64Decode(PEC_LOGO_B64_), "image/png", "logo.png")).setWidth(44).setHeight(66);
  ["Activité Exploration Production", "Division Production", "Direction Régionale Rhourde-Nouss"].forEach(t => texte(para(gauche.appendParagraph(t)), { gras: true }));
  const boite = milieu.appendTable([["Demande de Prise en Charge"]]);
  boite.setColumnWidth(0, 288);
  cellule(boite.getCell(0, 0), "Demande de Prise en Charge", { police: "Times New Roman", taille: 14, gras: true, align: H.CENTER });
  const vide0 = milieu.getChild(0); if (vide0.getType() === DocumentApp.ElementType.PARAGRAPH && !vide0.asParagraph().getText() && milieu.getNumChildren() > 1) milieu.removeChild(vide0);
  // Date : même procédé que la version qui fonctionnait (nouveau paragraphe), puis espacement ; la mise en forme ne doit jamais bloquer la génération
  const datePar = droite.appendParagraph("Rhourde Nouss, le : " + d.jour);
  para(datePar, { align: H.RIGHT });
  texte(datePar, { gras: true });
  try { datePar.setSpacingBefore(44); } catch (e) { /* espacement facultatif */ }
  try { const v0 = droite.getChild(0); if (v0.getType() === DocumentApp.ElementType.PARAGRAPH && !v0.asParagraph().getText() && droite.getNumChildren() > 1) droite.removeChild(v0); } catch (e) { /* paragraphe vide conservé */ }

  // Les deux choix du modèle
  texte(para(body.appendParagraph(""), { apres: 4 }));
  texte(para(body.appendParagraph((d.cases.complete ? "☒ " : "☐ ") + "Prise en charge complète (Hébergement et Restauration)."), { apres: 6 }), { gras: true });
  texte(para(body.appendParagraph((d.cases.restauration ? "☒ " : "☐ ") + "Uniquement Restauration."), { apres: 10 }), { gras: true });

  // Tableau : en-tête puis une ligne par personne
  const entetes = ["Nom Prénom", "Date d’arrivée", "Date de Départ", "Nbr de personnes", "Entreprise S/traitant", "Entreprise SH", "Fonction", "Base d’hébergement (Case Réservée à la Division MG)", "Centre de coût"];
  // Une seule ligne de données : les valeurs communes (dates, nombre, entreprise, centre de coût) ne sont écrites qu'une fois ; noms et fonctions sont listés, un par paragraphe
  const noms = d.personnes.map(p => p.nom).join("\n"), fonctions = d.personnes.map(p => p.fonction || " ").join("\n");
  const entrepriseTexte = pecColonneEntreprise_(d).texte;
  const tab = body.appendTable([entetes, [noms, d.dateArrivee, d.dateDepart, String(d.personnes.length), entrepriseTexte, pecColonneEntreprise_(d).sh, fonctions, "", d.centre + (d.mention ? "\n" + d.mention : "")]]);
  [140, 62, 62, 58, 88, 40, 98, 110, 104].forEach((w, c) => tab.setColumnWidth(c, w));
  tab.getRow(0).setMinimumHeight(44);
  tab.getRow(1).setMinimumHeight(Math.max(60, 20 * d.personnes.length + 14));
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 9; c++) {
      const cel = tab.getRow(r).getCell(c), t = cel.getText(), liste = r === 1 && (c === 0 || c === 6);
      cellule(cel, t, { taille: r === 0 ? 9 : (c === 4 && t.length > 24 ? 8 : (c === 0 && t.split("\n").some(x => x.length > 24) ? 8 : 10)), gras: r === 0, align: liste ? H.LEFT : H.CENTER, v: liste ? V.TOP : V.CENTER });
      if (liste) {   // un paragraphe par ligne, espacement identique dans les deux colonnes pour que le nom et la fonction restent face à face
        for (let i = 0; i < cel.getNumChildren(); i++) para(cel.getChild(i).asParagraph(), { align: H.LEFT, apres: 6 });
      }
    }
  }

  // Signatures
  texte(para(body.appendParagraph(""), { apres: 6 }));
  const sig = body.appendTable([["LE DEMANDEUR", "LE CHEF DE DIVISION", "LE CHEF DE DIVISION MOYENS GENERAUX"]]);
  sig.setBorderWidth(0).getRow(0).setMinimumHeight(80);
  for (let c = 0; c < 3; c++) cellule(sig.getCell(0, c), sig.getCell(0, c).getText(), { gras: true, v: V.TOP, align: H.CENTER });

  const premier = body.getChild(0);
  if (premier.getType() === DocumentApp.ElementType.PARAGRAPH && !premier.asParagraph().getText() && body.getNumChildren() > 1) body.removeChild(premier);
}
/** Pur : cases du modèle MG. Il n'offre que « Prise en charge complète » et « Uniquement Restauration » : l'hébergement (avec ou sans restauration) coche la première, la restauration seule la seconde. */
function pecChoixCases_(hebergement, restauration) {
  return { complete: !!hebergement, restauration: !hebergement && !!restauration };
}
/** Pur : vrai si l'entreprise est SONATRACH / SH (colonne « SH » du modèle) et non un sous-traitant. */
function pecEstSh_(entreprise) {
  const t = String(entreprise || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return t === "sh" || t.indexOf("sonatrach") !== -1;
}
/******************************
 *  GÉNÉRATION DE LA PRISE EN CHARGE
 ******************************/
function genererPEC(ss, silencieux, options) {
  ss = ss || SpreadsheetApp.getActiveSpreadsheet();
  silencieux = silencieux || false;
  options = options || {};
  const sheet = ss.getSheetByName("PEC");

  const prestataireCell = sheet.getRange("C2").getValue();
  const numContrat = sheet.getRange("D2").getValue();
  const intituleContrat = sheet.getRange("E2").getValue();
  // Format C2 : "NumContrat - Entreprise - Intitulé" -> entreprise = 2e partie
  const entreprise = prestataireCell.toString().split(" - ")[1].trim();
  const codeEmputation = sheet.getRange("D3").getValue();
  const base = sheet.getRange("C4").getValue();
  const estRemplacement = sheet.getRange("D5").getValue();
  const numeroChambre = sheet.getRange("D6").getDisplayValue();
  const hebergement = sheet.getRange("H7").getValue();
  const restauration = sheet.getRange("H8").getValue();

  if (!hebergement && !restauration) {
    const msg = "Coche au moins 'Hébergement' ou 'Restauration' pour générer la Prise en charge.";
    if (silencieux) throw new Error(msg);
    SpreadsheetApp.getUi().alert(msg);
    return;
  }
  let dateArriveeVal = sheet.getRange("D7").getValue();

  const today = new Date();
  const jour = Utilities.formatDate(today, Session.getScriptTimeZone(), "dd/MM/yyyy");

  // Date d'arrivée : si non saisie, on prend aujourd'hui
  const dateArriveeObj = (dateArriveeVal instanceof Date) ? dateArriveeVal : today;
  const dateArrivee = Utilities.formatDate(dateArriveeObj, Session.getScriptTimeZone(), "dd/MM/yyyy");

  // Date de départ : si non saisie, on prend automatiquement arrivée + 28 jours —
  // SAUF pour une "Visite sur site", où la durée est généralement courte et limitée :
  // dans ce cas on respecte strictement ce qui est saisi, sans calcul automatique.
  const estVisiteSurSitePEC = pecSansContrat_(prestataireCell);
  let dateDepartVal = sheet.getRange("F6").getValue();
  let dateDepartObj = null;
  if (dateDepartVal instanceof Date) {
    dateDepartObj = dateDepartVal;
  } else if (!estVisiteSurSitePEC) {
    dateDepartObj = new Date(dateArriveeObj);
    dateDepartObj.setDate(dateDepartObj.getDate() + 28);
  }
  const dateDepart = dateDepartObj ? Utilities.formatDate(dateDepartObj, Session.getScriptTimeZone(), "dd/MM/yyyy") : "";

  // Nom/Prénom : colonnes C/D, lignes 10 à 21 — Nom ET Prénom forcés en MAJUSCULES
  const personnes = sheet.getRange("C10:D21").getValues()
    .filter(([nom]) => nom)
    .map(([nom, prenom]) => [nom.toString().toUpperCase(), prenom ? prenom.toString().toUpperCase() : prenom]);

  if (personnes.length === 0) {
    if (silencieux) throw new Error("Aucune personne renseignée (lignes 10 à 21).");
    SpreadsheetApp.getUi().alert("Aucune personne renseignée (lignes 10 à 21).");
    return;
  }

  const ssFile = DriveApp.getFileById(ss.getId());
  const parentFolder = ssFile.getParents().next();
  let outputFolder = parentFolder.getFoldersByName("output").hasNext() ? parentFolder.getFoldersByName("output").next() : parentFolder.createFolder("output");
  let pdfFolder = outputFolder.getFoldersByName("pdf").hasNext() ? outputFolder.getFoldersByName("pdf").next() : outputFolder.createFolder("pdf");
  let docFolder = outputFolder.getFoldersByName("doc").hasNext() ? outputFolder.getFoldersByName("doc").next() : outputFolder.createFolder("doc");

  const nomFichier = "PEC_" + safeName(entreprise) + "_" + safeName(jour) + ((options && options.suffixe) || "");
  // Document construit par le code (modèle « Demande de Prise en Charge » de la Division Moyens Généraux, 11/11/2026) : aucune dépendance à un fichier modèle
  const doc = DocumentApp.create(nomFichier);
  const copie = DriveApp.getFileById(doc.getId());
  copie.moveTo(docFolder);
  const fonctions = (options && options.fonctions) || [];
  pecConstruireDoc_(doc, {
    jour: jour, dateArrivee: dateArrivee, dateDepart: dateDepart, cases: pecChoixCases_(hebergement, restauration),
    personnes: personnes.map((p, i) => ({ nom: (p[0] + (p[1] ? " " + p[1] : "")).trim(), fonction: String(fonctions[i] || "").trim() })),
    // Organisme (pas un contrat CPM numéroté) : toujours son nom tel quel, jamais le mot « ORGANISME » ni la case SH
    // (qui ne marque que le vrai cas « SONATRACH elle-même, sans sous-traitant » d'un contrat).
    entreprise: entreprise, numContrat: estVisiteSurSitePEC ? "" : numContrat, sh: estVisiteSurSitePEC ? false : pecEstSh_(entreprise), centre: String(codeEmputation || ""),
    mention: [estRemplacement ? "Remplacement" : "", options && options.renouvellement ? "Renouvellement" : ""].filter(Boolean).join(" / ")
  });

  doc.saveAndClose();
  const pdf = copie.getAs("application/pdf");
  const pdfFile = pdfFolder.createFile(pdf).setName(nomFichier + ".pdf");
  deposerDansSortieCommune_(pdfFile);

  return { url: pdfFile.getUrl() };
}

/******************************
 *  UTILITAIRE : copier le contenu d'un modèle dans un document cible,
 *  puis remplacer les balises {{...}} UNIQUEMENT dans les éléments qu'on
 *  vient d'ajouter (pour ne pas écraser les blocs des véhicules précédents).
 ******************************/
function ajouterContenuAvecRemplacement(sourceBody, targetBody, remplacements) {
  const nbElements = sourceBody.getNumChildren();
  const elementsAjoutes = [];

  for (let i = 0; i < nbElements; i++) {
    const enfant = sourceBody.getChild(i).copy();
    const type = enfant.getType();
    let inserted = null;

    if (type === DocumentApp.ElementType.PARAGRAPH) {
      inserted = targetBody.appendParagraph(enfant.asParagraph());
    } else if (type === DocumentApp.ElementType.TABLE) {
      inserted = targetBody.appendTable(enfant.asTable());
    } else if (type === DocumentApp.ElementType.LIST_ITEM) {
      inserted = targetBody.appendListItem(enfant.asListItem());
    } else if (type === DocumentApp.ElementType.INLINE_IMAGE) {
      inserted = targetBody.appendImage(enfant.asInlineImage());
    } else {
      continue; // types rares (saut de section, etc.) ignorés
    }
    elementsAjoutes.push(inserted);
  }

  // Remplacement scopé : seulement sur les éléments qu'on vient d'insérer
  elementsAjoutes.forEach(el => {
    Object.keys(remplacements).forEach(cle => {
      if (typeof el.replaceText === "function") {
        el.replaceText(cle, remplacements[cle]);
      }
    });
  });
}

/******************************
 *  Supprime les paragraphes vides en fin de document (garde toujours
 *  au moins 1 paragraphe, contrainte imposée par Google Docs).
 *  Corrige le cas d'une page blanche en trop après copie de contenu.
 ******************************/
function supprimerParagraphesVidesFin(body) {
  let n = body.getNumChildren();
  while (n > 1) {
    const dernier = body.getChild(n - 1);
    const estParagrapheVide = dernier.getType() === DocumentApp.ElementType.PARAGRAPH
      && dernier.asParagraph().getText().trim() === "";
    if (!estParagrapheVide) break;
    try {
      body.removeChild(dernier);
    } catch (e) {
      // Google Docs refuse de supprimer le dernier paragraphe d'une section
      // (contrainte interne, indépendante du nombre total de paragraphes du
      // document). On s'arrête proprement plutôt que de planter le script.
      break;
    }
    n--;
  }
}

/******************************
 *  Google Docs impose un dernier paragraphe après un tableau (impossible à supprimer) : si le tableau remplit la page, ce
 *  paragraphe vide passe sur une page blanche en trop. On le réduit à une ligne de 1 pt, sans espacement, pour qu'il tienne
 *  dans la marge du bas.
 ******************************/
function reduireDernierParagraphe_(body) {
  try {
    const n = body.getNumChildren(); if (!n) return;
    const dernier = body.getChild(n - 1);
    if (dernier.getType() !== DocumentApp.ElementType.PARAGRAPH) return;
    const p = dernier.asParagraph(); if (p.getText().trim() !== "") return;
    p.setSpacingBefore(0); p.setSpacingAfter(0); p.setLineSpacing(1);
    p.setAttributes({ [DocumentApp.Attribute.FONT_SIZE]: 1 });
  } catch (e) { /* mise en forme refusée : le document reste valable */ }
}

/******************************
 *  Copie la mise en page (taille de page + marges) d'un modèle vers un
 *  document cible, pour éviter que le contenu déborde/soit coupé quand
 *  on le copie dans un nouveau document vierge (mise en page par défaut).
 ******************************/
function copierMiseEnPage(sourceBody, targetBody) {
  targetBody.setPageWidth(sourceBody.getPageWidth());
  targetBody.setPageHeight(sourceBody.getPageHeight());
  targetBody.setMarginLeft(sourceBody.getMarginLeft());
  targetBody.setMarginRight(sourceBody.getMarginRight());
  targetBody.setMarginTop(sourceBody.getMarginTop());
  targetBody.setMarginBottom(sourceBody.getMarginBottom());
}

/******************************
 *  Déplace un fichier Drive nouvellement créé (racine) vers un dossier cible
 ******************************/
function deplacerVersDossier(fileId, dossierCible) {
  const file = DriveApp.getFileById(fileId);
  dossierCible.addFile(file);
  DriveApp.getRootFolder().removeFile(file);
}

/******************************
 *  Nettoie une chaîne pour l'utiliser dans un nom de fichier
 *  (espaces -> _ ; / \ -> - )
 ******************************/
function safeName(str) {
  return str.toString().trim().replace(/[\/\\]/g, "-").replace(/\s+/g, "_");
}

/******************************
 *  Cherche dans un dossier le plus grand incrément déjà utilisé pour un
 *  préfixe donné (ex: "PEC_Entreprise_04-09-2026_") et renvoie le suivant.
 ******************************/
function prochainIncrement(dossier, prefixe) {
  const regex = new RegExp("^" + prefixe.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\d+)\\.pdf$", "i");
  const files = dossier.getFiles();
  let max = 0;
  while (files.hasNext()) {
    const m = files.next().getName().match(regex);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > max) max = n;
    }
  }
  return max + 1;
}

/******************************
 *  GÉNÉRATION DES AUTORISATIONS + MACARONS
 *  (tout est lu depuis la feuille PEC : C10:F21)
 *  C=Nom, D=Prénom, E=TypeVéhicule, F=Immatriculation
 *
 *  Version fusionnée : toutes les autorisations dans UN SEUL document
 *  (une page par véhicule) et tous les macarons dans UN SEUL document,
 *  pour limiter les allers-retours Drive/Docs à 2 exports PDF au lieu de
 *  2×(nombre de véhicules).
 ******************************/
/** « NOM PRÉNOM » → « - NOM PRÉNOM » (une ligne vide reste vide ; le tiret n'est pas doublé). */
function nomAvecTiret_(t) {
  const v = String(t == null ? "" : t).replace(/^\s*[-–]\s*/, "").trim();
  return v ? "- " + v : " ";
}
/**
 * Largeurs (en points) des colonnes de la ligne de données : la 1re (noms) est élargie pour contenir `nbCaracteres` sur une ligne,
 * en prenant la place sur les autres colonnes, dans cet ordre : nombre de personnes (4e), dates (2e, 3e), imputation (5e), observations (7e), code (6e),
 * sans jamais descendre sous un minimum ; la largeur totale du tableau ne change pas. Si la place manque, le nom reste sur plusieurs lignes.
 */
function largeursColonnes_(actuelles, nbCaracteres) {
  const w = actuelles.slice(), n = w.length;
  if (n < 4) return w;
  const total = w.reduce((a, b) => a + b, 0), besoin = Math.min(nbCaracteres * 6.4 + 14, total * 0.46);
  let manque = besoin - w[0];
  if (manque <= 0) return w;
  const minimums = { 3: 40, 1: 58, 2: 58, 4: 66, 6: 84, 5: 124 };   // la case « Code » (entreprise, n° de contrat, intitulé) garde assez de place pour un nom d'entreprise long
  [3, 1, 2, 4, 6, 5].forEach(function (c) {
    if (c >= n || manque <= 0) return;
    const prise = Math.min(manque, Math.max(0, w[c] - minimums[c]));
    w[c] -= prise; w[0] += prise; manque -= prise;
  });
  return w;
}
/**
 * Répartit des personnes en documents : une base de vie par groupe (base de la personne, à défaut baseDefaut), `taille` personnes au plus par document.
 * Retourne [{ base, personnes, partie, parties }] dans l'ordre d'apparition des bases. Pur : testé en Node.
 */
function repartirParBase_(personnes, baseDefaut, taille) {
  const ordre = [], par = {};
  (personnes || []).forEach(p => { const b = String((p && p.base) || baseDefaut || "").trim(); if (!par[b]) { par[b] = []; ordre.push(b); } par[b].push(p); });
  const out = [];
  ordre.forEach(b => { const l = par[b], n = Math.ceil(l.length / taille); for (let i = 0; i < n; i++) out.push({ base: b, personnes: l.slice(i * taille, (i + 1) * taille), partie: i + 1, parties: n }); });
  return out;
}
/** Date (objet Date, « jj/mm/aaaa » ou « aaaa-mm-jj ») → Date locale à minuit, ou null. */
function dateLue_(v) {
  if (v instanceof Date) return isNaN(v) ? null : new Date(v.getFullYear(), v.getMonth(), v.getDate());
  const t = String(v == null ? "" : v).trim();
  let m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/.exec(t);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}
/** Fin de contrat = date ODS + durée du CPM (plus de 60 = jours, sinon mois : même règle que le Suivi CPM) − 1 jour. Null si illisible. */
function finContrat_(ods, duree) {
  const d0 = dateLue_(ods), n = Number(String(duree == null ? "" : duree).replace(",", ".").replace(/[^\d.]/g, ""));
  if (!d0 || !isFinite(n) || n <= 0) return null;
  const fin = n > 60 ? new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + Math.round(n)) : new Date(d0.getFullYear(), d0.getMonth() + Math.round(n), d0.getDate());
  fin.setDate(fin.getDate() - 1);
  return fin;
}
/** Vrai si la date de départ a été choisie par l'agent (≠ date d'arrivée + 28 jours, valeur proposée automatiquement). */
function departManuel_(arrivee, depart) {
  const a = dateLue_(arrivee), d = dateLue_(depart);
  if (!d) return false;
  if (!a) return true;
  const auto = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 28);
  return d.getTime() !== auto.getTime();
}
/**
 * Fin de l'autorisation et du macaron :
 *  - autorisation : TOUJOURS fin du mois en cours (fin du mois suivant si « valable 2 mois »), quelle que soit la date de départ de la prise en charge ;
 *  - macaron : l'échéance du contrat (Suivi CPM) tant qu'elle n'est pas dépassée ; contrat ÉCHU (délais de préparation de chantier ou de levée des réserves)
 *    ou échéance introuvable : même règle que l'autorisation (fin du mois, ou fin du mois suivant à partir du 20 : case « valable 2 mois ») ;
 *  - visite sur site (aucun contrat) : la date de départ choisie vaut pour les deux.
 */
function datesFin_(o) {
  const t = dateLue_(o.aujourdhui), depart = dateLue_(o.depart);
  // Visite sur site (aucun contrat) : la date de départ choisie vaut pour les deux
  if (o.visite && depart) return { autorisation: depart, macaron: depart, source: "date choisie" };
  // Autorisation : toujours fin du mois en cours (fin du mois suivant si « valable 2 mois ») ; macaron : toujours l'échéance du contrat (Suivi CPM)
  const mois = new Date(t.getFullYear(), t.getMonth() + (o.deuxMois ? 2 : 1), 0);
  const fc = dateLue_(o.finContrat), echu = !!fc && fc.getTime() < new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
  const suitContrat = !!fc && !echu;   // contrat échu : déjà accepté dans les délais (préparation chantier / levée des réserves) → règle normale
  return { autorisation: mois, macaron: suitContrat ? fc : mois, source: suitContrat ? "fin de contrat" : echu ? "contrat échu : règle du mois" : "mois" };
}
// Comparaison du numéro de contrat tolérante (espaces, casse) : un « 56 / 2026 » du formulaire doit quand même
// retrouver un « 56/2026 » du Suivi CPM. N'affecte jamais ce qui est écrit ou affiché, seulement la recherche.
function cleContratCpm_(t) { return String(t == null ? "" : t).toLowerCase().replace(/\s+/g, ""); }
/** Fin de contrat lue dans le Suivi CPM (LECTURE SEULE) pour un numéro de contrat ; null si introuvable. */
function lireFinContratCpm_(numContrat) {
  const cle = cleContratCpm_(numContrat);
  if (!cle || /^visite sur site/i.test(cle)) return null;
  try {
    const sh = SpreadsheetApp.openById(SUIVI_CPM_ID).getSheetByName(SUIVI_CPM_TAB);
    const v = sh.getRange(3, 1, Math.max(sh.getLastRow() - 2, 1), 44).getValues();
    // Échéance du contrat dans le Suivi CPM : « Fin après prolongation 2 / 1 » si renseignées (colonnes AR / AQ), sinon « Échéance » (colonne S) ; à défaut ODS + durée
    for (let i = 0; i < v.length; i++) if (cleContratCpm_(v[i][13]) === cle) {
      for (const c of [43, 42, 18]) { const d = dateLue_(v[i][c]); if (d) return d; }
      return finContrat_(v[i][16], v[i][17]);
    }
  } catch (e) { /* Suivi CPM illisible : on retombe sur la règle mensuelle */ }
  return null;
}
/**
 * Aperçu SANS RIEN GÉNÉRER de la date de fin retenue pour le macaron (et sa source), d'après les mêmes données
 * que le formulaire enverrait. Sert à poser la question de confirmation (et d'impression) avant de générer pour
 * de vrai, à CHAQUE génération d'un macaron — jamais pour l'autorisation d'accès, qui reste mensuelle, automatique.
 * `formData` : { prestataire, dateDepart ("aaaa-mm-jj" ou ""), valable2Mois }.
 */
function pecApercuMacaron_(formData) {
  const prestataire = String((formData && formData.prestataire) || "");
  const numContrat = (prestataire.split(" - ")[0] || "").trim();
  const estVisite = pecSansContrat_(prestataire);
  const depart = dateLue_((formData && formData.dateDepart) || "");
  const df = datesFin_({
    aujourdhui: new Date(), depart: depart, visite: estVisite && !!depart,
    deuxMois: !!(formData && formData.valable2Mois), finContrat: estVisite ? null : lireFinContratCpm_(numContrat)
  });
  return { numContrat: numContrat, date: Utilities.formatDate(df.macaron, Session.getScriptTimeZone(), "dd/MM/yyyy"), source: df.source };
}

/** Pur : remplacement(s) à appliquer EN PREMIER (avant les balises individuelles {{Numero de contrat}} / {{Entreprise}}) pour la ligne
 *  « CONTRAT : {{Numero de contrat}} - {{Entreprise}} » du modèle. Pour un organisme (pas de numéro de contrat), ce remplacement combiné
 *  consomme les deux balises ET le tiret littéral entre elles d'un coup, pour ne jamais afficher le mot « ORGANISME » ni un tiret orphelin ;
 *  les balises individuelles (ajoutées après par l'appelant) ne retrouvent alors plus rien à remplacer. Pour un vrai contrat, rien à faire ici. */
function pecRemplacementContrat_(estVisiteSurSite, entreprise) {
  return estVisiteSurSite ? { "\\{\\{Numero de contrat\\}\\}\\s*-\\s*\\{\\{Entreprise\\}\\}": entreprise } : {};
}
function genererAutorisations(ss, silencieux, options) {
  ss = ss || SpreadsheetApp.getActiveSpreadsheet();
  silencieux = silencieux || false;
  const pecSheet = ss.getSheetByName("PEC");
  if (!pecSheet) throw new Error("La feuille 'PEC' n'existe pas.");

  // Source unique du contrat — format C2 : "NumContrat - Entreprise - Intitulé"
  const prestataireCell = pecSheet.getRange("C2").getValue().toString();
  const numContrat = pecSheet.getRange("D2").getValue();
  const intituleContrat = pecSheet.getRange("E2").getValue();
  const entreprise = prestataireCell.split(" - ")[1].trim();

  // Nom, Prénom, TypeVéhicule, Immatriculation
  const data = pecSheet.getRange("C10:F21").getValues();

  const today = new Date();
  const jour = Utilities.formatDate(today, Session.getScriptTimeZone(), "dd/MM/yyyy");

  // Date de fin de la période d'accès (voir datesFin_) : date de départ choisie / visite sur site → autorisation ET macaron suivent cette date ;
  // sinon autorisation mensuelle et macaron jusqu'à la fin du contrat (Suivi CPM).
  const estVisiteSurSite = pecSansContrat_(prestataireCell);
  const departVal = pecSheet.getRange("F6").getValue();
  const df = datesFin_({
    aujourdhui: today, depart: departVal, visite: estVisiteSurSite && departVal instanceof Date,
    departManuel: departManuel_(pecSheet.getRange("D7").getValue(), departVal),
    deuxMois: !!pecSheet.getRange("F8").getValue(), finContrat: estVisiteSurSite ? null : lireFinContratCpm_(numContrat)
  });
  const fmt = d => Utilities.formatDate(d, Session.getScriptTimeZone(), "dd/MM/yyyy");
  const fin = fmt(df.autorisation), finMacaron = fmt(df.macaron);

  const ssFile = DriveApp.getFileById(ss.getId());
  const parentFolder = ssFile.getParents().next();

  let outputFolder = parentFolder.getFoldersByName("output").hasNext() ? parentFolder.getFoldersByName("output").next() : parentFolder.createFolder("output");
  let pdfFolder = outputFolder.getFoldersByName("pdf").hasNext() ? outputFolder.getFoldersByName("pdf").next() : outputFolder.createFolder("pdf");
  let docFolder = outputFolder.getFoldersByName("doc").hasNext() ? outputFolder.getFoldersByName("doc").next() : outputFolder.createFolder("doc");

  // Regrouper par véhicule (immatriculation)
  let vehicules = {};
  data.forEach(([nomRaw, prenomRaw, typeVehicule, immat]) => {
    if (!immat) return; // ligne sans véhicule = ignorée pour les autorisations
    const nom = nomRaw ? nomRaw.toString().toUpperCase() : nomRaw;
    const prenom = prenomRaw ? prenomRaw.toString().toUpperCase() : prenomRaw;
    if (!vehicules[immat]) vehicules[immat] = { typeVehicule, chauffeurs: [] };
    if (!vehicules[immat].chauffeurs.some(c => c.nom === nom && c.prenom === prenom)) {
      vehicules[immat].chauffeurs.push({ nom, prenom });
    }
  });

  const immats = Object.keys(vehicules);
  if (immats.length === 0) {
    if (silencieux) throw new Error("Aucun véhicule renseigné (colonnes E et F, lignes 10 à 21).");
    SpreadsheetApp.getUi().alert("Aucun véhicule renseigné (colonnes E et F, lignes 10 à 21).");
    return;
  }

  // Nom souhaité : prestataire_date_matricule(s)
  const entrepriseSafe = safeName(entreprise);
  const jourSafe = safeName(jour);
  const immatsSafe = immats.map(safeName).join("_");
  const baseNomAuto = "Autorisation_" + entrepriseSafe + "_" + jourSafe + "_" + immatsSafe;
  const baseNomMacaron = "Macaron_" + entrepriseSafe + "_" + jourSafe + "_" + immatsSafe;

  // Ouvrir les DEUX modèles UNE SEULE FOIS, en lecture (jamais sauvegardés/modifiés)
  const templateAutoBody = DocumentApp.openById(AUTORISATION_ID).getBody();
  const templateMacaronBody = DocumentApp.openById(MACARON_ID).getBody();

  // Créer les DEUX documents de sortie (un seul aller-retour de création chacun)
  const docAutorisations = DocumentApp.create(baseNomAuto);
  const bodyAutorisations = docAutorisations.getBody();
  const docMacarons = DocumentApp.create(baseNomMacaron);
  const bodyMacarons = docMacarons.getBody();

  // Reprendre la mise en page (taille de page + marges) des modèles,
  // sinon le nouveau document vierge utilise les valeurs par défaut de Google Docs
  // et le contenu large (tableaux) déborde/est coupé à l'impression.
  copierMiseEnPage(templateAutoBody, bodyAutorisations);
  copierMiseEnPage(templateMacaronBody, bodyMacarons);

  /********** AUTORISATIONS + MACARONS, PAR VÉHICULE (dans les mêmes 2 docs) **********/
  immats.forEach((immat, idx) => {
    const veh = vehicules[immat];
    const numeroAutorisation = "VEH" + ("000" + (idx + 1)).slice(-3);
    const numeroMacaron = "MAC" + ("000" + (idx + 1)).slice(-3);

    if (idx > 0) {
      supprimerParagraphesVidesFin(bodyAutorisations);   // les paragraphes vides que le modèle laisse en fin de page repousseraient le saut de page sur une page blanche
      supprimerParagraphesVidesFin(bodyMacarons);
      bodyAutorisations.appendPageBreak();
      bodyMacarons.appendPageBreak();
    }

    ajouterContenuAvecRemplacement(templateAutoBody, bodyAutorisations, {
      ... pecRemplacementContrat_(estVisiteSurSite, entreprise),
      "{{Numero}}": numeroAutorisation,
      "{{Date}}": jour,
      "{{Periode}}": "Du " + jour + " Au " + fin,
      "{{Entreprise}}": entreprise,
      "{{Numero de contrat}}": numContrat,
      "{{IntituleContrat}}": intituleContrat || "",
      "{{MotifAcces}}": estVisiteSurSite ? "VISITE SUR SITE" : "exécution du contrat prestation",
      "{{Nom1}}": veh.chauffeurs[0]?.nom || "",
      "{{Prénom1}}": veh.chauffeurs[0]?.prenom || "",
      "{{Nom2}}": veh.chauffeurs[1]?.nom || "",
      "{{Prénom2}}": veh.chauffeurs[1]?.prenom || "",
      "{{Nom3}}": veh.chauffeurs[2]?.nom || "",
      "{{Prénom3}}": veh.chauffeurs[2]?.prenom || "",
      "{{Nom4}}": "",
      "{{Prénom4}}": "",
      "{{TypeVehicule1}}": veh.typeVehicule || "",
      "{{Immatriculation1}}": immat,
      "{{TypeVehicule2}}": "",
      "{{Immatriculation2}}": "",
      "{{TypeVehicule3}}": "",
      "{{Immatriculation3}}": ""
    });

    ajouterContenuAvecRemplacement(templateMacaronBody, bodyMacarons, {
      ... pecRemplacementContrat_(estVisiteSurSite, entreprise),
      "{{Numero}}": numeroMacaron,
      "{{Date}}": jour,
      "{{Periode}}": "Du " + jour + " Au " + finMacaron,
      "{{Entreprise}}": entreprise,
      "{{Numero de contrat}}": numContrat,
      "{{IntituleContrat}}": intituleContrat || "",
      "{{TypeVehicule}}": veh.typeVehicule || "",
      "{{Immatriculation}}": immat
    });
  });

  // Sites concernés : ceux mémorisés pour ce contrat par le secrétariat (bouton « Sites ») ; sans choix mémorisé, le modèle reste tel quel
  const avertissements = [];
  const sitesMemo = sitesDuContrat_(cleSitesPrestataire_(prestataireCell));
  if (sitesMemo) {
    try {
      const nA = appliquerSitesAutorisation_(bodyAutorisations, sitesMemo), nM = appliquerSitesMacaron_(bodyMacarons, sitesMemo);
      if (!nA) avertissements.push("Sites : aucune ligne de site reconnue dans l'autorisation (aucune case cochée).");
      if (!nM) Logger.log("Sites : aucun site reconnu dans le macaron.");
    } catch (e) { avertissements.push("Sites non appliqués : " + e.message); }
  } else if (options && options.avertirSites) avertissements.push("Aucun site coché : aucun choix mémorisé pour ce contrat. Utilisez le bouton « 🏢 Sites » de l'autorisation générée.");

  // Travail de nuit : case « Nuit » de l'en-tête de chaque autorisation cochée (case du formulaire)
  if (options && options.travailNuit) {
    try { NUIT_DIAG_ = ""; if (!cocherNuit_(bodyAutorisations, true)) avertissements.push("Travail de nuit : la case « Nuit » du modèle n'a pas pu être cochée" + (NUIT_DIAG_ ? " (" + NUIT_DIAG_ + ")" : "") + "."); }
    catch (e) { avertissements.push("Travail de nuit non appliqué : " + e.message); }
  }

  // Supprimer le paragraphe vide de départ créé par DocumentApp.create()
  try {
    if (bodyAutorisations.getNumChildren() > 1) bodyAutorisations.removeChild(bodyAutorisations.getChild(0));
  } catch (e) { /* section ne permettant pas la suppression, on laisse tel quel */ }
  try {
    if (bodyMacarons.getNumChildren() > 1) bodyMacarons.removeChild(bodyMacarons.getChild(0));
  } catch (e) { /* idem */ }

  // Supprimer les paragraphes vides en fin de document (cause fréquente d'une
  // page blanche en trop après la copie du contenu du modèle)
  supprimerParagraphesVidesFin(bodyAutorisations);
  supprimerParagraphesVidesFin(bodyMacarons);
  reduireDernierParagraphe_(bodyAutorisations);
  reduireDernierParagraphe_(bodyMacarons);

  docAutorisations.saveAndClose();
  docMacarons.saveAndClose();

  // Déplacer les deux docs fusionnés dans le dossier "doc", puis exporter 2 PDF (au lieu de 2×N)
  deplacerVersDossier(docAutorisations.getId(), docFolder);
  deplacerVersDossier(docMacarons.getId(), docFolder);

  const pdfAutorisations = DriveApp.getFileById(docAutorisations.getId()).getAs("application/pdf");
  const fichierAuto = pdfFolder.createFile(pdfAutorisations).setName(baseNomAuto + ".pdf");
  deposerDansSortieCommune_(fichierAuto);

  const pdfMacarons = DriveApp.getFileById(docMacarons.getId()).getAs("application/pdf");
  const fichierMacaron = pdfFolder.createFile(pdfMacarons).setName(baseNomMacaron + ".pdf");
  deposerDansSortieCommune_(fichierMacaron);

  // macaronId / macaronSource : pour la question de confirmation posée côté formulaire avant génération (pecApercuMacaron_)
  // et l'impression automatique si elle a été acceptée — df vient du calcul de datesFin_ plus haut.
  return { autoUrl: fichierAuto.getUrl(), macaronUrl: fichierMacaron.getUrl(), macaronId: fichierMacaron.getId(), macaronSource: df.source, avertissements: avertissements };
}

/******************************
 *  EFFACER TOUS LES FICHIERS — version MENU (feuille active du classeur ouvert)
 ******************************/
function effacerTout() {
  const ssFile = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId());
  const parentFolder = ssFile.getParents().next();

  if (parentFolder.getFoldersByName("output").hasNext()) {
    const outputFolder = parentFolder.getFoldersByName("output").next();
    ["pdf", "doc"].forEach(nomDossier => {
      if (outputFolder.getFoldersByName(nomDossier).hasNext()) {
        const dossier = outputFolder.getFoldersByName(nomDossier).next();
        const fichiers = dossier.getFiles();
        while (fichiers.hasNext()) {
          try { fichiers.next().setTrashed(true); } catch (e) {}
        }
      }
    });
  }
}

/******************************
 *  OUVRIR DOSSIER OUTPUT — version MENU
 ******************************/
function ouvrirDossierOutput() {
  const ssFile = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId());
  const parentFolder = ssFile.getParents().next();
  const folders = parentFolder.getFoldersByName("output");
  if (!folders.hasNext()) { SpreadsheetApp.getUi().alert("Le dossier 'output' n'existe pas."); return; }
  const url = folders.next().getUrl();
  const html = HtmlService.createHtmlOutput(
    '<script>window.open("' + url + '");google.script.host.close();</script>'
  ).setWidth(10).setHeight(10);
  SpreadsheetApp.getUi().showModalDialog(html, "Ouverture du dossier");
}

/******************************
 *  OUVRIR DOSSIER PDF — version MENU
 ******************************/
function ouvrirDossierPDF() {
  const ssFile = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId());
  const parentFolder = ssFile.getParents().next();
  const folders = parentFolder.getFoldersByName("output");
  if (!folders.hasNext()) { SpreadsheetApp.getUi().alert("Le dossier 'output' n'existe pas."); return; }
  const outputFolder = folders.next();
  const pdfFolders = outputFolder.getFoldersByName("pdf");
  if (pdfFolders.hasNext()) {
    const url = pdfFolders.next().getUrl();
    const html = '<script>window.open("' + url + '");google.script.host.close();</script>';
    SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(100).setHeight(50), "Ouverture du dossier PDF");
  } else {
    SpreadsheetApp.getUi().alert("Le dossier 'pdf' n'existe pas.");
  }
}

/******************************
 *  IMPRIMER TOUT — version MENU
 ******************************/
function imprimerTout() {
  const ssFile = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId());
  const parentFolder = ssFile.getParents().next();
  const outputFolders = parentFolder.getFoldersByName("output");
  if (!outputFolders.hasNext()) { SpreadsheetApp.getUi().alert("Lance 'Générer' d'abord."); return; }
  const outputFolder = outputFolders.next();
  const pdfFolders = outputFolder.getFoldersByName("pdf");
  if (!pdfFolders.hasNext()) { SpreadsheetApp.getUi().alert("Lance 'Générer' d'abord."); return; }
  const pdfFolder = pdfFolders.next();

  const files = pdfFolder.getFiles();
  let script = "";
  let count = 0;
  while (files.hasNext()) {
    const file = files.next();
    const printUrl = "https://drive.google.com/file/d/" + file.getId() + "/view";
    script += `window.open("${printUrl}", "_blank");`;
    count++;
  }
  if (count === 0) { SpreadsheetApp.getUi().alert("Aucun PDF trouvé."); return; }

  const html = HtmlService.createHtmlOutput(`<script>${script}google.script.host.close();</script>`).setWidth(10).setHeight(10);
  SpreadsheetApp.getUi().showModalDialog(html, "Ouverture de " + count + " document(s)...");
}

/******************************
 *  FONCTIONS WEB (sans UI) — utilisées par les boutons de la page
 *  Formulaire, qui n'a pas accès à SpreadsheetApp.getUi() ni à une
 *  "feuille active" (contrairement au menu déclenché depuis le Sheet).
 ******************************/

/**
 * Équivalent web de "🔄 Actualiser la liste des prestataires".
 */
function actualiserPrestatairesWeb() {
  try {
    const ss = SpreadsheetApp.openById(PEC_SS_ID);
    const resultat = synchroniserPrestataires(ss);
    return {
      success: true,
      message: resultat.message,
      options: obtenirOptionsFormulaire()
    };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

/**
 * Équivalent web de "🗑️ Supprimer tous les fichiers".
 */
function effacerToutWeb() {
  try {
    const ss = SpreadsheetApp.openById(PEC_SS_ID);
    const ssFile = DriveApp.getFileById(ss.getId());
    const parentFolder = ssFile.getParents().next();
    let count = 0;

    if (parentFolder.getFoldersByName("output").hasNext()) {
      const outputFolder = parentFolder.getFoldersByName("output").next();
      ["pdf", "doc"].forEach(nomDossier => {
        if (outputFolder.getFoldersByName(nomDossier).hasNext()) {
          const dossier = outputFolder.getFoldersByName(nomDossier).next();
          const fichiers = dossier.getFiles();
          while (fichiers.hasNext()) {
            try { fichiers.next().setTrashed(true); count++; } catch (e) {}
          }
        }
      });
    }
    return { success: true, message: count + " fichier(s) supprimé(s)." };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

/**
 * Équivalent web de "📤 Charger la demande PDF (OCR)".
 * Ne modifie PAS le Sheet directement : renvoie les personnes/date au
 * navigateur, qui remplit le tableau du formulaire. L'écriture réelle
 * dans "PEC" n'a lieu qu'au clic sur "Générer les documents".
 */
function traiterPDFUploadPECWeb(base64Data, fileName) {
  try {
    const bytes = Utilities.base64Decode(base64Data);
    const pdfBlob = Utilities.newBlob(bytes, "application/pdf", fileName);

    const cleGemini = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY");
    let personnes = [];
    let dateDetectee = null;
    let texteLu = '', contratLu = '';

    if (cleGemini) {
      try {
        const resultat = extraireAvecGemini(base64Data, cleGemini);
        personnes = resultat.personnes;
        dateDetectee = resultat.dateDebut;
      } catch (e) {
        Logger.log("Extraction Gemini échouée, repli sur OCR Drive : " + e.message);
      }
    }

    if (personnes.length === 0) {
      const resultatOCR = extraireAvecOcrDrive(pdfBlob, fileName);
      personnes = resultatOCR.personnes;
      dateDetectee = resultatOCR.dateDetectee;
      contratLu = resultatOCR.contrat || '';
      texteLu = resultatOCR.texte || '';
      Logger.log('Texte lu par l\'OCR (' + fileName + ') :\n' + texteLu);
    }

    const apercu = personnes.length < 2 && texteLu ? texteLu.replace(/\s*\n\s*/g, ' ¶ ').slice(0, 700) : '';
    if (personnes.length === 0) {
      return { success: false, message: "Aucun nom/prénom identifié dans le document. Saisis manuellement.", apercuTexte: apercu };
    }

    return { success: true, personnes: personnes.slice(0, 40), dateDetectee: dateDetectee, contrat: contratLu, apercuTexte: apercu };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

/**
 * Équivalent web de "📁 Ouvrir dossier PDF" : renvoie l'URL au lieu
 * d'ouvrir une boîte de dialogue modale (impossible en Web App).
 */
function ouvrirDossierPDFWeb() {
  try {
    const ss = SpreadsheetApp.openById(PEC_SS_ID);
    const ssFile = DriveApp.getFileById(ss.getId());
    const parentFolder = ssFile.getParents().next();
    const folders = parentFolder.getFoldersByName("output");
    if (!folders.hasNext()) return { success: false, message: "Le dossier 'output' n'existe pas encore. Génère au moins un document d'abord." };
    const outputFolder = folders.next();
    const pdfFolders = outputFolder.getFoldersByName("pdf");
    if (!pdfFolders.hasNext()) return { success: false, message: "Le dossier 'pdf' n'existe pas encore." };
    return { success: true, url: pdfFolders.next().getUrl() };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

/**
 * Équivalent web de "🖨️ Imprimer tout" : renvoie la liste des PDF au
 * lieu de les ouvrir directement (les navigateurs bloquent l'ouverture
 * de plusieurs onglets à la fois sans clic explicite de l'utilisateur).
 */
function imprimerToutWeb() {
  try {
    const ss = SpreadsheetApp.openById(PEC_SS_ID);
    const ssFile = DriveApp.getFileById(ss.getId());
    const parentFolder = ssFile.getParents().next();
    const outputFolders = parentFolder.getFoldersByName("output");
    if (!outputFolders.hasNext()) return { success: false, message: "Aucun document généré pour l'instant." };
    const outputFolder = outputFolders.next();
    const pdfFolders = outputFolder.getFoldersByName("pdf");
    if (!pdfFolders.hasNext()) return { success: false, message: "Aucun document généré pour l'instant." };
    const pdfFolder = pdfFolders.next();

    const files = pdfFolder.getFiles();
    let urls = [];
    while (files.hasNext()) {
      const file = files.next();
      urls.push({ nom: file.getName(), url: "https://drive.google.com/file/d/" + file.getId() + "/view" });
    }
    if (urls.length === 0) return { success: false, message: "Aucun PDF trouvé." };
    return { success: true, urls: urls };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

/******************************
 *  FICHIERS À IMPRIMER (même présentation que Dotation) + ENVOI PAR E-MAIL (même bouton que Requête transport)
 ******************************/
/** Adresse(s) du secrétariat : PARAMÉTRABLE dans le PORTAIL (Paramètres → Envoi des documents → « Boîtes du secrétariat »), jamais codée en dur ici
 *  (consigne cellule IT du 17/11/2026 : plus d'envoi vers sec.infra.rns@gmail.com). Demandée au portail avant chaque envoi, avec la clé partagée
 *  réglée UNE FOIS dans Apps Script de cette application : Paramètres du projet (roue dentée) → Propriétés du script → ENVOI_CLE = la clé de Paramètres → « Clé des applications séparées ».
 *  Tant qu'elle n'est pas réglée, ou si le portail est en pause ou injoignable, l'envoi est refusé avec un message clair.
 *  (Dans la passerelle, cette même fonction est reprise telle quelle sous le nom pecw_destinatairesSecretariat_ : voir prise-en-charge/Code.js.) */
function destinatairesSecretariat_() {
  const p = PropertiesService.getScriptProperties(), cle = p.getProperty("ENVOI_CLE");
  if (!cle) throw new Error("Adresse du secrétariat : réglez d'abord ENVOI_CLE dans les propriétés du script de cette application (Paramètres du projet → Propriétés du script), avec la clé de Paramètres → « Clé des applications séparées » du portail.");
  let rep;
  try {
    rep = UrlFetchApp.fetch(p.getProperty("PORTAIL_URL") || "https://script.google.com/macros/s/AKfycbzrXkomfA6HRzetFiOkLXT_lGr8Sl2BBfG4quM4-UFerramO3hgGM0iR4UH4p5TM2je/exec",
      { method: "post", contentType: "application/json", muteHttpExceptions: true, followRedirects: true, payload: JSON.stringify({ action: "envoi_externe_destinataire", cle: cle, app: "prise-en-charge" }) });
  } catch (e) { throw new Error("Portail injoignable pour le moment : réessayez dans un instant."); }
  let j = null; try { j = JSON.parse(rep.getContentText()); } catch (e) { j = null; }
  if (!j || !j.ok || !Array.isArray(j.destinataires) || !j.destinataires.length) throw new Error((j && j.erreur) || "Adresse du secrétariat indisponible (portail en pause, clé refusée, ou aucune adresse réglée dans Paramètres → Envoi des documents).");
  return j.destinataires;
}
/** Dépose une COPIE du document dans le dossier de sortie commun (Paramètres → « Dossier de sortie »), EN PLUS du dossier « output/pdf »
 *  habituel. Jamais bloquant : une panne du dépôt commun ne doit jamais empêcher la génération ni l'envoi.
 *  (Dans la passerelle, cette même fonction est reprise telle quelle sous le nom pecw_deposerDansSortieCommune_.) */
function deposerDansSortieCommune_(fichier) {
  try {
    const p = PropertiesService.getScriptProperties(), cle = p.getProperty("ENVOI_CLE");
    if (!cle) return;
    const rep = UrlFetchApp.fetch(p.getProperty("PORTAIL_URL") || "https://script.google.com/macros/s/AKfycbzrXkomfA6HRzetFiOkLXT_lGr8Sl2BBfG4quM4-UFerramO3hgGM0iR4UH4p5TM2je/exec",
      { method: "post", contentType: "application/json", muteHttpExceptions: true, followRedirects: true, payload: JSON.stringify({ action: "envoi_externe_sortie", cle: cle, app: "prise-en-charge" }) });
    const j = JSON.parse(rep.getContentText());
    if (j && j.ok && j.dossier_id) DriveApp.getFolderById(j.dossier_id).createFile(fichier.getBlob()).setName(fichier.getName());
  } catch (e) { /* amélioration facultative : ne doit jamais faire échouer la génération */ }
}

/** Dossier « output/pdf » à côté du fichier PEC, ou null. */
function dossierPdfGeneres_() {
  const parent = DriveApp.getFileById(PEC_SS_ID).getParents().next();
  const o = parent.getFoldersByName("output"); if (!o.hasNext()) return null;
  const p = o.next().getFoldersByName("pdf"); return p.hasNext() ? p.next() : null;
}
/** Type affiché d'après le nom du fichier. */
function typeFichier_(nom) {
  const n = String(nom || "");
  return /^PEC_/i.test(n) ? "PEC" : /^Autorisation_/i.test(n) ? "AUTORISATION" : /^Macaron_/i.test(n) ? "MACARON" : "PDF";
}
/** Fichier du dossier output/pdf uniquement (l'application est publique : jamais un autre fichier du Drive). */
function fichierGenere_(fileId) {
  const dossier = dossierPdfGeneres_(); if (!dossier) throw new Error("Aucun document généré pour l'instant.");
  const f = DriveApp.getFileById(String(fileId || ""));
  const ps = f.getParents(); let ok = false;
  while (ps.hasNext()) if (ps.next().getId() === dossier.getId()) ok = true;
  if (!ok) throw new Error("Ce fichier n'appartient pas aux documents générés.");
  return f;
}
/** Liste des PDF générés, du plus récent au plus ancien : [{ id, nom, type, date }]. */
function listerFichiersGeneres() {
  try {
    const dossier = dossierPdfGeneres_(); if (!dossier) return { success: true, fichiers: [] };
    const it = dossier.getFiles(), l = [];
    while (it.hasNext()) { const f = it.next(); if (f.getMimeType() !== MimeType.PDF) continue; l.push({ id: f.getId(), nom: f.getName().replace(/\.pdf$/i, ""), type: typeFichier_(f.getName()), t: f.getDateCreated().getTime(), date: Utilities.formatDate(f.getDateCreated(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm") }); }
    l.sort((a, b) => b.t - a.t);
    return { success: true, fichiers: l.slice(0, 60).map(x => ({ id: x.id, nom: x.nom, type: x.type, date: x.date })) };
  } catch (err) { return { success: false, error: err.message }; }
}
/** PDF à jour d'un document généré : si le document Google modifiable existe, il est exporté à la demande (toute correction faite dans Google Docs est donc déjà prise en compte) ; sinon le PDF enregistré. */
function blobPdfFrais_(f) {
  try { const doc = docDuPdf_(f); if (doc) return doc.getAs("application/pdf").setName(f.getName()); } catch (e) { /* document illisible : le PDF enregistré sert */ }
  return f.getBlob();
}
/** Envoi du PDF par e-mail au secrétariat Infrastructure RNS (bouton « Envoyer par email »). */
function envoyerFichierParMail(fileId) {
  try {
    const f = fichierGenere_(fileId), type = typeFichier_(f.getName());
    const lib = type === "PEC" ? "Prise en charge" : type === "AUTORISATION" ? "Autorisation d'accès" : type === "MACARON" ? "Macaron" : "Document";
    MailApp.sendEmail({ to: destinatairesSecretariat_().join(","), subject: lib + " - " + f.getName(), body: "Veuillez trouver ci-joint le document généré automatiquement (" + lib.toLowerCase() + ").", attachments: [blobPdfFrais_(f)] });
    return { success: true };
  } catch (err) { return { success: false, error: err.toString() }; }
}
/** Contenu du PDF (base64) pour l'impression directe depuis le navigateur : la page l'ouvre dans la fenêtre d'impression, sur l'imprimante par défaut. */
function lireFichierPourImpression(fileId) {
  try {
    const f = fichierGenere_(fileId);
    return { success: true, nom: f.getName(), base64: Utilities.base64Encode(blobPdfFrais_(f).getBytes()) };
  } catch (err) { return { success: false, error: err.message }; }
}
/** Dossier « output/doc » (les documents Google modifiables, de même nom que les PDF), ou null. */
function dossierDocGeneres_() {
  const parent = DriveApp.getFileById(PEC_SS_ID).getParents().next();
  const o = parent.getFoldersByName("output"); if (!o.hasNext()) return null;
  const p = o.next().getFoldersByName("doc"); return p.hasNext() ? p.next() : null;
}
/** Document Google (output/doc) qui a donné ce PDF : même nom sans « .pdf » ; null s'il n'existe plus. */
function docDuPdf_(pdf) {
  const dossier = dossierDocGeneres_(); if (!dossier) return null;
  const base = pdf.getName().replace(/\.pdf$/i, ""), it = dossier.getFilesByName(base);
  while (it.hasNext()) { const f = it.next(); if (f.getMimeType() === MimeType.GOOGLE_DOCS) return f; }
  return null;
}
/** Ouvre le document Google d'un PDF généré pour le modifier. opts = { email, acces } : « compte » = la personne est ajoutée comme éditrice (il faut une adresse Google), « lien » = toute personne ayant le lien peut modifier. */
function ouvrirDocPourModification(fileId, opts) {
  try {
    const pdf = fichierGenere_(fileId), doc = docDuPdf_(pdf);
    if (!doc) return { success: false, error: "Le document modifiable n'existe plus (il a été supprimé) : générez-le à nouveau." };
    const o = opts || {};
    if (o.acces === "lien") doc.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.EDIT);
    else if (o.email) { try { doc.addEditor(String(o.email)); } catch (e) { return { success: false, error: "Impossible de vous donner l'accès en modification (adresse non Google ?). Le secrétariat peut choisir « toute personne ayant le lien » dans Paramètres." }; } }
    return { success: true, url: doc.getUrl(), nom: doc.getName() };
  } catch (err) { return { success: false, error: err.message }; }
}
/** Après modification du document Google : refait le PDF (même nom, nouvel identifiant) et met l'ancien à la corbeille. Retourne { success, id, ancienId, nom }. */
function actualiserPdfDepuisDoc(fileId) {
  try {
    const pdf = fichierGenere_(fileId), doc = docDuPdf_(pdf);
    if (!doc) return { success: false, error: "Le document modifiable n'existe plus." };
    const dossier = dossierPdfGeneres_(), nom = pdf.getName();
    const neuf = dossier.createFile(doc.getAs("application/pdf")).setName(nom);
    deposerDansSortieCommune_(neuf);
    pdf.setTrashed(true);
    return { success: true, id: neuf.getId(), ancienId: String(fileId), nom: nom.replace(/\.pdf$/i, "") };
  } catch (err) { return { success: false, error: err.message }; }
}
/** Met à la corbeille un PDF généré. */
function supprimerFichierGenere(fileId) {
  try { fichierGenere_(fileId).setTrashed(true); return { success: true }; } catch (err) { return { success: false, error: err.message }; }
}
/** À lancer UNE FOIS dans l'éditeur Apps Script (▶ Exécuter) pour autoriser l'envoi d'e-mails par l'application. */
function autoriserEnvoiMail() { Logger.log("Quota d'e-mails restant aujourd'hui : " + MailApp.getRemainingDailyQuota()); }


/******************************
 *  SITES CONCERNÉS PAR L'ACCÈS (fenêtre OUI / NON de l'autorisation, ligne des sites du macaron)
 *  Le macaron suit l'autorisation. Choix fait par le secrétariat (bouton « Sites »), mémorisé par contrat et repris aux générations suivantes.
 ******************************/
const SITES_AUTORISATION = ["Base de vie centrale", "Base de vie annexe 01", "Base de vie annexe 02", "Direction Régionale", "Aéroport", "UTG Phase A", "CSC", "GPL", "POSTE BLINDÉ", "CTH"];
// site de l'autorisation → nom écrit sur le macaron (Aéroport et Poste blindé n'y figurent pas ; CPF n'a pas d'équivalent : laissé tel quel)
const SITES_MACARON = { "Base de vie centrale": "Base de vie centrale", "Base de vie annexe 01": "Base annexe I", "Base de vie annexe 02": "Base annexe II", "Direction Régionale": "Direction Régionale", "UTG Phase A": "PHASE A", "CSC": "CSC", "GPL": "GPL", "CTH": "CTH" };
/** Clé de comparaison d'un nom de site : sans case cochée, accents, casse ni espaces en trop. */
function cleSite_(t) { return String(t == null ? "" : t).replace(/[☒☐]/g, "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
/** Liste des sites cochés → { site: true|false } pour les 10 sites de l'autorisation (ce qui n'est pas dans la liste est « NON »). */
function sitesNormaliser_(coches) {
  const l = Array.isArray(coches) ? coches.map(cleSite_) : [], r = {};
  SITES_AUTORISATION.forEach(s => { r[s] = l.indexOf(cleSite_(s)) !== -1; });
  return r;
}
/** Texte d'une case : « ☒ OUI » / « ☐ NON »… */
function texteCase_(coche, mot) { return (coche ? "☒ " : "☐ ") + mot; }
function sitesParContrat_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("SITES_PAR_CONTRAT") || "{}"); } catch (e) { return {}; } }
function sitesDuContrat_(numContrat) { const k = String(numContrat == null ? "" : numContrat).trim(); const m = sitesParContrat_(); return k && Array.isArray(m[k]) ? m[k] : null; }
function retenirSitesContrat_(numContrat, coches) {
  try {
    const k = String(numContrat == null ? "" : numContrat).trim(); if (!k) return;
    const m = sitesParContrat_(); m[k] = SITES_AUTORISATION.filter(s => sitesNormaliser_(coches)[s]);
    PropertiesService.getScriptProperties().setProperty("SITES_PAR_CONTRAT", JSON.stringify(m));
  } catch (e) { Logger.log("Sites du contrat non mémorisés : " + e.message); }
}
/** Autorisation : pour chaque site, « ☒ OUI » (gras) + « ☐ NON » si autorisé, « ☐ OUI » + « ☒ NON » (gras) sinon. Retourne le nombre de lignes modifiées. */
function appliquerSitesAutorisation_(body, coches) {
  const etat = sitesNormaliser_(coches), parCle = {}; SITES_AUTORISATION.forEach(s => { parCle[cleSite_(s)] = s; });
  let n = 0;
  body.getTables().forEach(t => {
    for (let i = 0; i < t.getNumRows(); i++) {
      const ligne = t.getRow(i); if (ligne.getNumCells() < 3) continue;
      const site = parCle[cleSite_(ligne.getCell(0).getText())]; if (!site) continue;
      if (!/OUI/i.test(ligne.getCell(1).getText()) || !/NON/i.test(ligne.getCell(2).getText())) continue;
      const oui = ligne.getCell(1).editAsText(), non = ligne.getCell(2).editAsText(), ok = etat[site];
      oui.setText(texteCase_(ok, "OUI")); non.setText(texteCase_(!ok, "NON"));
      oui.setBold(ok); non.setBold(!ok); n += 1;
    }
  });
  return n;
}
/**
 * « Travail de nuit » : coche la case « Nuit » de l'en-tête du modèle (ligne « Heures de travail · Heures creuse · Nuit », case ☐ au bout de la ligne).
 * Trois cas, du plus simple au plus rare : (1) un caractère ☐ dans cette ligne (le dernier devient ☒) ; (2) la case est une puce « à cocher » devant « Nbre de page » : elle est remplacée par un paragraphe « ☒ … » ;
 * rien n'est modifié si la case n'est pas cochée dans le formulaire. Retourne le nombre de cases cochées (0 = case introuvable dans le modèle).
 */
function cocherNuit_(body, nuit) {
  if (!nuit) return 0;
  let n = 0;
  body.getTables().forEach(t => {
    for (let i = 0; i < t.getNumRows(); i++) {   // une ligne d'en-tête par autorisation du document
      const ligne = t.getRow(i); let dansEntete = false;
      for (let j = 0; j < ligne.getNumCells(); j++) if (/Heures\s+de\s+travail|Heures\s+creuse/i.test(ligne.getCell(j).getText())) dansEntete = true;
      if (!dansEntete) continue;
      let fait = false;
      for (let j = ligne.getNumCells() - 1; j >= 0 && !fait; j--) {   // la case « Nuit » est la dernière de la ligne
        const cel = ligne.getCell(j);
        if (/☐/.test(cel.getText())) { cel.editAsText().replaceText("☐", "☒"); fait = true; continue; }
        for (let c = 0; c < cel.getNumChildren() && !fait; c++) {
          const ch = cel.getChild(c);
          if (ch.getType() === DocumentApp.ElementType.LIST_ITEM) {   // puce « à cocher » : remplacée par un paragraphe avec ☒ (l'API ne permet pas de cocher une puce)
            const p = cel.insertParagraph(c, "☒ " + ch.getText()); try { p.setAttributes(ch.getAttributes()); } catch (e) { /* mise en forme par défaut */ }
            cel.removeChild(ch); fait = true;
          }
        }
      }
      if (fait) n += 1;
      else {   // diagnostic : de quoi est faite cette ligne d'en-tête ? (pour comprendre pourquoi la case n'a pas pu être cochée)
        const d = [];
        for (let j = 0; j < ligne.getNumCells(); j++) { const cel = ligne.getCell(j), types = []; for (let c = 0; c < cel.getNumChildren(); c++) types.push(String(cel.getChild(c).getType())); d.push("cellule " + (j + 1) + " : « " + cel.getText().replace(/\s+/g, " ").trim().slice(0, 30) + " » [" + types.join(",") + "]"); }
        NUIT_DIAG_ = d.join(" ; ");
      }
    }
  });
  return n;
}
var NUIT_DIAG_ = "";
/** Sites actuellement cochés dans une autorisation : { site: true|false } (aucune case posée = tout à false). */
function lireSitesAutorisation_(body) {
  const parCle = {}, r = {}; SITES_AUTORISATION.forEach(s => { parCle[cleSite_(s)] = s; r[s] = false; });
  body.getTables().forEach(t => {
    for (let i = 0; i < t.getNumRows(); i++) {
      const ligne = t.getRow(i); if (ligne.getNumCells() < 3) continue;
      const site = parCle[cleSite_(ligne.getCell(0).getText())]; if (site && /☒\s*OUI/.test(ligne.getCell(1).getText())) r[site] = true;
    }
  });
  return r;
}
/** Macaron : ☒ / ☐ devant chaque nom de site correspondant (le texte du nom reste tel quel, en gras comme le modèle). */
function appliquerSitesMacaron_(body, coches) {
  const etat = sitesNormaliser_(coches), parCle = {}; Object.keys(SITES_MACARON).forEach(s => { parCle[cleSite_(SITES_MACARON[s])] = s; });
  let n = 0;
  body.getTables().forEach(t => {
    for (let i = 0; i < t.getNumRows(); i++) {
      const ligne = t.getRow(i);
      for (let j = 0; j < ligne.getNumCells(); j++) {
        const cel = ligne.getCell(j), site = parCle[cleSite_(cel.getText())]; if (!site) continue;
        const tx = cel.editAsText(); tx.replaceText("^[☒☐] ", ""); tx.insertText(0, texteCase_(etat[site], "")); n += 1;
      }
    }
  });
  return n;
}
/** Contrat inscrit dans l'autorisation (« CONTRAT : N° - Entreprise »). */
function contratDeAutorisation_(body) { const m = /CONTRAT\s*:\s*([^\s-][^\n]*?)\s+-\s+([^\n]*)/.exec(body.getText()); if (!m) return ""; const num = m[1].trim(); return pecSansContrat_(num) ? num + " - " + String(m[2] || "").trim() : num; }
/** Refait le PDF d'un document généré (même nom, nouvel identifiant), l'ancien va à la corbeille. */
function refairePdfDepuisDoc_(pdf, doc) {
  const dossier = dossierPdfGeneres_(), nom = pdf.getName();
  const neuf = dossier.createFile(doc.getAs("application/pdf")).setName(nom); deposerDansSortieCommune_(neuf); pdf.setTrashed(true);
  return { id: neuf.getId(), ancienId: pdf.getId(), nom: nom.replace(/\.pdf$/i, "") };
}

/** Clé sous laquelle les sites sont mémorisés : le numéro de contrat ; pour une visite sur site (pas de contrat) « Visite sur site - Organisme ». */
function cleSitesPrestataire_(prestataire) {
  const t = String(prestataire || "").trim(), p = t.split(" - ");
  return pecSansContrat_(t) ? p.slice(0, 2).join(" - ").trim() : (p[0] || "").trim();
}
/** Avant la génération d'une autorisation : sites déjà mémorisés pour ce contrat (coches = null si jamais réglés : la page demande alors à les choisir une fois). */
function lireSitesContrat(prestataire) {
  try { const k = cleSitesPrestataire_(prestataire); return { success: true, cle: k, liste: SITES_AUTORISATION, coches: k ? sitesDuContrat_(k) : null }; }
  catch (err) { return { success: false, error: err.message }; }
}
/** Mémorise les sites du contrat (utilisés à chaque autorisation générée ensuite). */
function definirSitesContrat(prestataire, sites) {
  try {
    const k = cleSitesPrestataire_(prestataire); if (!k) return { success: false, error: "Contrat inconnu." };
    retenirSitesContrat_(k, Array.isArray(sites) ? sites : []);
    return { success: true, cle: k, coches: sitesDuContrat_(k) || [] };
  } catch (err) { return { success: false, error: err.message }; }
}
/** Fenêtre « Sites » : état actuel d'une autorisation générée. */
function lireSitesFichier(fileId) {
  try {
    const pdf = fichierGenere_(fileId); if (typeFichier_(pdf.getName()) !== "AUTORISATION") return { success: false, error: "Les sites ne concernent que les autorisations d'accès." };
    const doc = docDuPdf_(pdf); if (!doc) return { success: false, error: "Le document modifiable n'existe plus : générez l'autorisation à nouveau." };
    const body = DocumentApp.openById(doc.getId()).getBody();
    return { success: true, liste: SITES_AUTORISATION, coches: lireSitesAutorisation_(body), nom: pdf.getName().replace(/\.pdf$/i, "") };
  } catch (err) { return { success: false, error: err.message }; }
}
/** Applique les sites à l'autorisation ET au macaron de même série, refait les deux PDF, mémorise le choix pour le contrat. Retourne { success, maj: [{ id, ancienId, nom }] }. */
function definirSitesFichier(fileId, sites) {
  try {
    const pdf = fichierGenere_(fileId); if (typeFichier_(pdf.getName()) !== "AUTORISATION") return { success: false, error: "Les sites ne concernent que les autorisations d'accès." };
    const doc = docDuPdf_(pdf); if (!doc) return { success: false, error: "Le document modifiable n'existe plus : générez l'autorisation à nouveau." };
    const liste = (Array.isArray(sites) ? sites : []).map(String).filter(s => SITES_AUTORISATION.some(x => cleSite_(x) === cleSite_(s)));
    const dA = DocumentApp.openById(doc.getId()), bA = dA.getBody(), contrat = contratDeAutorisation_(bA);
    if (!appliquerSitesAutorisation_(bA, liste)) { dA.saveAndClose(); return { success: false, error: "Les lignes de sites n'ont pas été trouvées dans ce document." }; }
    dA.saveAndClose();
    const maj = [refairePdfDepuisDoc_(pdf, DriveApp.getFileById(doc.getId()))];
    // macaron de la même série : même nom avec « Macaron_ » à la place de « Autorisation_ »
    let macaron = false;
    const nomMac = pdf.getName().replace(/^Autorisation_/i, "Macaron_"), dossierPdf = dossierPdfGeneres_(), dossierDoc = dossierDocGeneres_();
    if (nomMac !== pdf.getName() && dossierDoc) {
      const itD = dossierDoc.getFilesByName(nomMac.replace(/\.pdf$/i, ""));
      while (itD.hasNext() && !macaron) {
        const dm = itD.next(); if (dm.getMimeType() !== MimeType.GOOGLE_DOCS) continue;
        const dM = DocumentApp.openById(dm.getId()); appliquerSitesMacaron_(dM.getBody(), liste); dM.saveAndClose();
        const itP = dossierPdf.getFilesByName(nomMac);
        if (itP.hasNext()) { maj.push(refairePdfDepuisDoc_(itP.next(), DriveApp.getFileById(dm.getId()))); }
        macaron = true;
      }
    }
    retenirSitesContrat_(contrat, liste);
    return { success: true, maj: maj, macaron: macaron, contrat: contrat };
  } catch (err) { return { success: false, error: err.message }; }
}

if (typeof module !== 'undefined') module.exports = { pecConstruireDoc_, pecChoixCases_, pecEstSh_, pecColonneEntreprise_, cleSitesPrestataire_, cocherNuit_, appliquerSitesAutorisation_, appliquerSitesMacaron_, lireSitesAutorisation_, contratDeAutorisation_, cleSite_, sitesNormaliser_, texteCase_, SITES_AUTORISATION, SITES_MACARON, repartirParBase_, typeFichier_, dateLue_, finContrat_, departManuel_, datesFin_, nomAvecTiret_, largeursColonnes_, cleContratCpm_, pecApercuMacaron_, pecRemplacementContrat_, EMPUTATIONS, BASES, PEC_LOGO_B64_ };
