// Prototype local « Prise en charge » : serveur Node.js + SQLite + PDF (Chromium), aucun service Google.
// Démarrage : node server.js (port 3800 par défaut, ou PORT=xxxx node server.js). Accessible sur le réseau local
// à l'adresse http://<ip-du-poste>:3800 depuis les autres postes du même réseau.
// Sert la VRAIE page prise-en-charge.html (copie conforme du portail en ligne) : /api/pec est l'unique passerelle
// que son shim (window.google.script.run) appelle avec { fn, args }, exactement comme le vrai Api.call('pec', ...).
'use strict';
const express = require('express');
const path = require('path');
const fs = require('fs');
const { ouvrir } = require('./db/init.js');
const moteur = require('./lib/moteur.js');
const { remplir, htmlVersPdf } = require('./lib/pdf.js');
const { appliquerSitesAutorisationHtml_, appliquerSitesMacaronHtml_, cocherNuitHtml_ } = require('./lib/sites.js');
const { analyserCsv, lignesSuiviCpm } = require('./lib/csv.js');
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const db = ouvrir();
const app = express();
app.use(express.json({ limit: '2mb' }));
app.get('/', (req, res) => res.redirect('/prise-en-charge.html'));
app.use(express.static(path.join(__dirname, 'public')));

const DOSSIER_PDF = path.join(__dirname, 'data', 'pdf');
fs.mkdirSync(DOSSIER_PDF, { recursive: true });

const GABARIT_AUTO = fs.readFileSync(path.join(__dirname, 'templates', 'autorisation.html'), 'utf8');
const GABARIT_MACARON = fs.readFileSync(path.join(__dirname, 'templates', 'macaron.html'), 'utf8');
const GABARIT_PEC = fs.readFileSync(path.join(__dirname, 'templates', 'pec.html'), 'utf8');

function nettoyerNomFichier(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'x'; }
function fmtDate(d) { const p = n => String(n).padStart(2, '0'); return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear(); }
function dateDuJour() { return fmtDate(new Date()); }
function dateAAMMJJ(iso) {   // "aaaa-mm-jj" (input HTML date) -> "jj/mm/aaaa", ou "" si vide
  if (!iso) return '';
  const d = moteur.dateLue_(iso);
  return d ? fmtDate(d) : '';
}

// ---------- Suivi CPM : saisie manuelle, ou import CSV (export Google Sheets de l'onglet "suivi" du Suivi CPM réel) ----------
app.get('/api/suivi-cpm', (req, res) => {
  res.json(db.prepare('SELECT * FROM suivi_cpm ORDER BY id DESC').all());
});
app.post('/api/suivi-cpm', (req, res) => {
  const b = req.body || {};
  if (!b.numero_contrat) return res.status(400).json({ success: false, error: 'numero_contrat obligatoire' });
  db.prepare(`INSERT INTO suivi_cpm (numero_contrat, entreprise, intitule, date_ods, duree_jours, echeance, fin_apres_prolongation_1, fin_apres_prolongation_2)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
    b.numero_contrat, b.entreprise || '', b.intitule || '', b.date_ods || '', b.duree_jours || '', b.echeance || '', b.fin_apres_prolongation_1 || '', b.fin_apres_prolongation_2 || '');
  res.json({ success: true });
});
// Remplace tout le Suivi CPM local par le contenu du CSV envoyé (même principe que synchroniserPrestataires : le
// classeur réel est toujours la référence, la table locale est reconstruite à chaque import, jamais fusionnée).
app.post('/api/suivi-cpm/import', upload.single('fichier'), (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: 'Aucun fichier reçu (champ "fichier").' });
  try {
    const lignes = lignesSuiviCpm(analyserCsv(req.file.buffer.toString('utf8')));
    if (!lignes.length) return res.status(400).json({ success: false, error: "Aucune ligne exploitable (vérifier l'export : en-têtes sur 2 lignes, N°Contrat en colonne N, Entreprise en colonne M)." });
    const inserer = db.prepare(`INSERT INTO suivi_cpm (numero_contrat, entreprise, intitule, date_ods, duree_jours, echeance, fin_apres_prolongation_1, fin_apres_prolongation_2)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    db.exec('BEGIN');
    db.prepare('DELETE FROM suivi_cpm').run();
    lignes.forEach(l => inserer.run(l.numero_contrat, l.entreprise, l.intitule, l.date_ods, l.duree_jours, l.echeance, l.fin_apres_prolongation_1, l.fin_apres_prolongation_2));
    db.exec('COMMIT');
    res.json({ success: true, nombre: lignes.length });
  } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) { /* rien à annuler */ } res.status(500).json({ success: false, error: e.message }); }
});

// ================== Fonctions « fn » appelées par la vraie page prise-en-charge.html (google.script.run.<fn>(...)) ==================
// Mêmes noms, mêmes contrats que apps-script/prise-en-charge/Code.js : seule la source de données change (SQLite au lieu de Sheets/Drive).
const FN = {};

FN.obtenirOptionsFormulaire = function () {
  const lignes = db.prepare('SELECT * FROM suivi_cpm ORDER BY id').all();
  const prestataires = [];
  lignes.forEach(l => {
    if (!l.numero_contrat || !l.entreprise) return;
    let option = l.numero_contrat + ' - ' + l.entreprise;
    if (l.intitule) option += ' - ' + l.intitule;
    prestataires.push(option);
  });
  db.prepare('SELECT * FROM organismes ORDER BY id').all().forEach(o => {
    prestataires.push(moteur.PEC_ORGANISME + ' - ' + o.nom + (o.detail ? ' - ' + o.detail : ''));
  });
  return {
    prestataires, servicesParPrestataire: {}, basesParPrestataire: {}, habitudesParPrestataire: {},
    emputations: Object.keys(moteur.EMPUTATIONS), bases: moteur.BASES
  };
};

FN.actualiserPrestatairesWeb = function () {
  try { return { success: true, options: FN.obtenirOptionsFormulaire() }; }
  catch (e) { return { success: false, message: e.message }; }
};

FN.ajouterOrganisme = function (nom, detail, emputation, base) {
  if (!String(nom || '').trim()) return { success: false, error: "Nom de l'organisme obligatoire." };
  db.prepare('INSERT INTO organismes (nom, detail, emputation, base) VALUES (?, ?, ?, ?)').run(String(nom).trim(), detail || '', emputation || '', base || '');
  return { success: true, option: moteur.PEC_ORGANISME + ' - ' + String(nom).trim() + (detail ? ' - ' + detail : '') };
};

FN.apercuMacaron = function (formData) {
  return Object.assign({ success: true }, moteur.apercuMacaron(db, formData || {}));
};

// ----- Génération : une Prise en charge (hébergement/restauration) par base de vie, une Autorisation + un Macaron par véhicule -----
function construirePdfPec(d) {
  const noms = d.personnes.map(p => p.nom).join('\n');
  const fonctions = d.personnes.map(p => p.fonction || ' ').join('\n');
  const col = moteur.pecColonneEntreprise_(d);
  const html = remplir(GABARIT_PEC, {
    '{{LogoB64}}': moteur.PEC_LOGO_B64_, '{{Jour}}': d.jour,
    '{{CaseComplete}}': d.cases.complete ? '☒' : '☐', '{{CaseRestauration}}': d.cases.restauration ? '☒' : '☐',
    '{{Noms}}': noms, '{{DateArrivee}}': d.dateArrivee, '{{DateDepart}}': d.dateDepart,
    '{{NbPersonnes}}': String(d.personnes.length), '{{EntrepriseTexte}}': col.texte, '{{EntrepriseSH}}': col.sh,
    '{{Fonctions}}': fonctions, '{{Centre}}': d.centre + (d.mention ? '\n' + d.mention : '')
  });
  return html;
}

FN.soumettreFormulairePEC = async function (formData) {
  const b = formData || {};
  try {
    if (!b.prestataire) throw new Error('Sélectionne un prestataire.');
    if (b.genererPEC && !b.emputation) throw new Error('Sélectionne une émputation.');
    if (b.genererPEC && !b.base) throw new Error('Sélectionne une base.');
    if (!b.genererPEC && !b.genererAuto) throw new Error("Coche au moins 'Prise en charge' ou 'Autorisation d'accès'.");
    if (b.genererPEC && !b.hebergement && !b.restauration) throw new Error("Coche au moins 'Hébergement' ou 'Restauration' pour la Prise en charge.");

    const prestataire = String(b.prestataire);
    const parts = prestataire.split(' - ');
    const numContrat = (parts[0] || '').trim();
    const entreprise = (parts[1] || '').trim();
    const intituleContrat = parts.length > 2 ? parts.slice(2).join(' - ').trim() : '';
    const estVisiteSurSite = moteur.pecSansContrat_(prestataire);

    const PERSONNES_PAR_PEC = 8, PERSONNES_PAR_AUTORISATION = 12;
    const toutes = (b.personnes || []).filter(p => p);
    const avecNomBrut = toutes.filter(p => String(p.nom || '').trim());
    const dedup = moteur.pecDedoublonner_(avecNomBrut), avecNom = dedup.personnes;
    const avecVehicule = toutes.filter(p => String(p.immatriculation || '').trim());

    const groupesPEC = b.genererPEC ? moteur.repartirParBase_(avecNom, b.base, PERSONNES_PAR_PEC) : [];
    groupesPEC.forEach(g => { if (moteur.BASES.indexOf(g.base) === -1) throw new Error(g.base ? 'Base inconnue : « ' + g.base + ' ».' : 'Choisis la base de vie de chaque personne (ou une base par défaut).'); });
    if (b.genererPEC && !groupesPEC.length) throw new Error('Aucune personne renseignée pour la Prise en charge.');

    const lotsAuto = b.genererAuto ? moteur.repartirParBase_(avecVehicule, '', PERSONNES_PAR_AUTORISATION) : [];
    if (b.genererAuto && !lotsAuto.length) throw new Error("Aucun véhicule renseigné pour l'Autorisation d'accès (type et immatriculation).");

    const demandeId = db.prepare(`INSERT INTO pec_demandes (prestataire, numero_contrat, entreprise, intitule_contrat, emputation, base,
                 date_arrivee, date_depart, valable_2_mois, travail_nuit, hebergement, restauration, numero_chambre, remplacement, renouvellement,
                 fonction_observation, personnes_json, vehicules_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      prestataire, numContrat, entreprise, intituleContrat, b.emputation || '', b.base || '',
      b.dateArrivee || '', b.dateDepart || '', b.valable2Mois ? 1 : 0, b.travailNuit ? 1 : 0, b.hebergement ? 1 : 0, b.restauration ? 1 : 0,
      b.numeroChambre || '', b.remplacement ? 1 : 0, b.renouvellement ? 1 : 0, b.fonctionObservation ? 1 : 0,
      JSON.stringify(b.personnes || []), JSON.stringify(avecVehicule)).lastInsertRowid;

    const jour = dateDuJour();
    const today = new Date();
    const dateArriveeObj = b.dateArrivee ? moteur.dateLue_(b.dateArrivee) : today;
    const dateArrivee = fmtDate(dateArriveeObj || today);
    let dateDepartObj = b.dateDepart ? moteur.dateLue_(b.dateDepart) : null;
    if (!dateDepartObj && !estVisiteSurSite) { dateDepartObj = new Date(dateArriveeObj || today); dateDepartObj.setDate(dateDepartObj.getDate() + 28); }
    const dateDepartPEC = dateDepartObj ? fmtDate(dateDepartObj) : '';

    const liens = [];
    for (const g of groupesPEC) {
      const html = construirePdfPec({
        jour, dateArrivee, dateDepart: dateDepartPEC, cases: moteur.pecChoixCases_(b.hebergement, b.restauration),
        personnes: g.personnes.map(p => ({ nom: (String(p.nom || '').toUpperCase() + (p.prenom ? ' ' + String(p.prenom).toUpperCase() : '')).trim(), fonction: String(p.fonction || '').trim() })),
        entreprise, numContrat: estVisiteSurSite ? '' : numContrat, sh: estVisiteSurSite ? false : moteur.pecEstSh_(entreprise),
        centre: String(moteur.EMPUTATIONS[b.emputation] || ''),
        mention: [b.remplacement ? 'Remplacement' : '', b.renouvellement ? 'Renouvellement' : ''].filter(Boolean).join(' / ')
      });
      const suffixe = groupesPEC.length > 1 ? '_' + nettoyerNomFichier(g.base) + (g.parties > 1 ? '_' + g.partie : '') : '';
      const nomFichier = 'PEC_' + nettoyerNomFichier(entreprise) + '_' + nettoyerNomFichier(jour) + suffixe + '.pdf';
      const chemin = path.join(DOSSIER_PDF, nomFichier);
      await htmlVersPdf(html, chemin, true);
      db.prepare('INSERT INTO fichiers_generes (demande_id, type, nom_fichier, chemin) VALUES (?, ?, ?, ?)').run(demandeId, 'pec', nomFichier, chemin);
      const etiquette = groupesPEC.length > 1 ? ' — ' + g.base + (g.parties > 1 ? ' (' + g.partie + '/' + g.parties + ')' : '') : '';
      liens.push({ nom: 'Prise en charge' + etiquette + ' (PDF)', url: '/api/pec/fichier/' + encodeURIComponent(nomFichier) });
    }

    const macarons = [];
    const avertAuto = [];
    const cleSites = moteur.cleSitesPrestataire_(prestataire);
    const sitesMemo = cleSites ? sitesDuContratLocal_(cleSites) : null;
    if (!sitesMemo && b.genererAuto && b.avertirSites) avertAuto.push("Aucun site coché : aucun choix mémorisé pour ce contrat. Utilisez le bouton « 🏢 Sites » de l'autorisation générée.");
    for (let k = 0; k < lotsAuto.length; k++) {
      const g = lotsAuto[k];
      const df = moteur.datesFin_({
        aujourdhui: today, depart: dateDepartObj, visite: estVisiteSurSite && !!dateDepartObj,
        deuxMois: !!b.valable2Mois, finContrat: estVisiteSurSite ? null : moteur.lireFinContratLocal_(db, numContrat)
      });
      const finAuto = fmtDate(df.autorisation), finMacaron = fmtDate(df.macaron);
      const baseRemplacements = Object.assign({}, moteur.pecRemplacementContrat_(estVisiteSurSite, entreprise), {
        '{{Entreprise}}': entreprise, '{{Numero de contrat}}': estVisiteSurSite ? '' : numContrat, '{{IntituleContrat}}': intituleContrat || '',
        '{{MotifAcces}}': estVisiteSurSite ? 'VISITE SUR SITE' : 'exécution du contrat prestation', '{{Date}}': jour
      });
      const etiquette = lotsAuto.length > 1 ? ' (' + (k + 1) + '/' + lotsAuto.length + ')' : '';
      for (let idx = 0; idx < g.personnes.length; idx++) {
        const veh = g.personnes[idx];
        const chauffeurs = Array.isArray(veh.chauffeurs) && veh.chauffeurs.length ? veh.chauffeurs : [{ nom: veh.nom, prenom: veh.prenom }];
        const numeroAutorisation = 'VEH' + String(idx + 1).padStart(3, '0'), numeroMacaron = 'MAC' + String(idx + 1).padStart(3, '0');

        let htmlAuto = remplir(GABARIT_AUTO, Object.assign({}, baseRemplacements, {
          '{{Numero}}': numeroAutorisation, '{{Periode}}': 'Du ' + jour + ' Au ' + finAuto,
          '{{Nom1}}': chauffeurs[0]?.nom || '', '{{Pr&eacute;nom1}}': chauffeurs[0]?.prenom || '',
          '{{Nom2}}': chauffeurs[1]?.nom || '', '{{Pr&eacute;nom2}}': chauffeurs[1]?.prenom || '',
          '{{Nom3}}': chauffeurs[2]?.nom || '', '{{Pr&eacute;nom3}}': chauffeurs[2]?.prenom || '',
          '{{Nom4}}': '', '{{Pr&eacute;nom4}}': '',
          '{{TypeVehicule1}}': veh.typeVehicule || '', '{{Immatriculation1}}': veh.immatriculation || '',
          '{{TypeVehicule2}}': '', '{{Immatriculation2}}': '', '{{TypeVehicule3}}': '', '{{Immatriculation3}}': ''
        }));
        htmlAuto = appliquerSitesAutorisationHtml_(htmlAuto, sitesMemo);
        if (b.travailNuit) htmlAuto = cocherNuitHtml_(htmlAuto, true);
        const nomAuto = 'Autorisation_' + nettoyerNomFichier(entreprise) + '_' + nettoyerNomFichier(jour) + '_' + nettoyerNomFichier(veh.immatriculation) + '.pdf';
        const cheminAuto = path.join(DOSSIER_PDF, nomAuto);
        await htmlVersPdf(htmlAuto, cheminAuto, false);
        db.prepare('INSERT INTO fichiers_generes (demande_id, type, nom_fichier, chemin) VALUES (?, ?, ?, ?)').run(demandeId, 'autorisation', nomAuto, cheminAuto);
        liens.push({ nom: "Autorisation d'accès" + etiquette + ' (PDF)', url: '/api/pec/fichier/' + encodeURIComponent(nomAuto) });

        let htmlMacaron = remplir(GABARIT_MACARON, Object.assign({}, baseRemplacements, {
          '{{Numero}}': numeroMacaron, '{{Periode}}': 'Du ' + jour + ' Au ' + finMacaron,
          '{{TypeVehicule}}': veh.typeVehicule || '', '{{Immatriculation}}': veh.immatriculation || ''
        }));
        htmlMacaron = appliquerSitesMacaronHtml_(htmlMacaron, sitesMemo);
        const nomMacaron = 'Macaron_' + nettoyerNomFichier(entreprise) + '_' + nettoyerNomFichier(jour) + '_' + nettoyerNomFichier(veh.immatriculation) + '.pdf';
        const cheminMacaron = path.join(DOSSIER_PDF, nomMacaron);
        await htmlVersPdf(htmlMacaron, cheminMacaron, true);
        const idMacaron = db.prepare('INSERT INTO fichiers_generes (demande_id, type, nom_fichier, chemin, source_macaron) VALUES (?, ?, ?, ?, ?)').run(demandeId, 'macaron', nomMacaron, cheminMacaron, df.source).lastInsertRowid;
        liens.push({ nom: 'Macaron(s)' + etiquette + ' (PDF)', url: '/api/pec/fichier/' + encodeURIComponent(nomMacaron) });
        macarons.push({ id: String(idMacaron), source: df.source });
      }
    }

    let message = 'Génération terminée avec succès (locale).';
    if (b.genererPEC && dedup.ignores.length) message += '\n' + dedup.ignores.length + ' doublon(s) ignoré(s) dans la prise en charge : ' + dedup.ignores.join(', ') + '.';
    avertAuto.forEach(x => { message += '\n⚠ ' + x; });
    return { success: true, message, liens, macarons };
  } catch (e) { return { success: false, message: e.message }; }
};

FN.listerFichiersGeneres = function () {
  // Même forme que Code.js : { success, fichiers: [{ id, nom (sans ".pdf"), type (PEC|AUTORISATION|MACARON), date }] }.
  const fichiers = db.prepare('SELECT * FROM fichiers_generes ORDER BY id DESC LIMIT 60').all()
    .map(f => ({ id: String(f.id), nom: f.nom_fichier.replace(/\.pdf$/i, ''), type: moteur.CodeJs.typeFichier_(f.nom_fichier), date: f.cree_le }));
  return { success: true, fichiers };
};
FN.supprimerFichierGenere = function (fileId) {
  const l = db.prepare('SELECT * FROM fichiers_generes WHERE id = ?').get(Number(fileId));
  if (!l) return { success: false, error: 'Fichier introuvable.' };
  try { fs.unlinkSync(l.chemin); } catch (e) { /* déjà absent */ }
  db.prepare('DELETE FROM fichiers_generes WHERE id = ?').run(Number(fileId));
  return { success: true };
};
FN.lireFichierPourImpression = function (fileId) {
  const l = db.prepare('SELECT * FROM fichiers_generes WHERE id = ?').get(Number(fileId));
  if (!l || !fs.existsSync(l.chemin)) return { success: false, error: 'Fichier introuvable.' };
  return { success: true, nom: l.nom_fichier, base64: fs.readFileSync(l.chemin).toString('base64') };
};

// ----- Sites concernés par contrat : table sites_memo (remplace SITES_PAR_CONTRAT de PropertiesService en ligne) -----
function sitesDuContratLocal_(cle) {
  const l = db.prepare('SELECT coches_json FROM sites_memo WHERE cle = ?').get(cle);
  return l ? JSON.parse(l.coches_json) : null;
}
FN.lireSitesContrat = function (prestataire) {
  const cle = moteur.cleSitesPrestataire_(prestataire);
  return { success: true, cle, liste: moteur.SITES_AUTORISATION, coches: cle ? sitesDuContratLocal_(cle) : null };
};
FN.definirSitesContrat = function (prestataire, sites) {
  const cle = moteur.cleSitesPrestataire_(prestataire);
  if (!cle) return { success: false, error: 'Contrat inconnu.' };
  const coches = moteur.SITES_AUTORISATION.filter(s => (Array.isArray(sites) ? sites : []).indexOf(s) !== -1);
  db.prepare('INSERT INTO sites_memo (cle, coches_json) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET coches_json = excluded.coches_json').run(cle, JSON.stringify(coches));
  return { success: true, cle, coches };
};

// ----- Hors du périmètre de ce prototype (nécessitent Gmail, OCR Gemini, ou l'édition de Google Docs) : réponses neutres, jamais de crash. -----
const NON_DISPONIBLE = () => ({ success: false, message: 'Non disponible dans le prototype local pour l’instant.' });
['rechercherPersonnes', 'verifierEnquetes', 'historiquePEC', 'memoirePEC', 'actualiserPdfDepuisDoc', 'ouvrirDocPourModification',
  'envoyerFichierParMail', 'traiterPDFUploadPECWeb', 'effacerToutWeb', 'definirSitesFichier', 'lireSitesFichier', 'verifierAutorisationsVehicules']
  .forEach(fn => { FN[fn] = NON_DISPONIBLE; });

app.post('/api/pec', async (req, res) => {
  const { fn, args } = req.body || {};
  const f = FN[fn];
  if (!f) return res.json({ success: false, error: "Fonction inconnue dans le prototype local : « " + fn + " »." });
  try { res.json({ r: await f.apply(null, args || []) }); }
  catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

app.get('/api/pec/fichiers', (req, res) => {
  res.json(db.prepare('SELECT * FROM fichiers_generes ORDER BY id DESC').all());
});
app.get('/api/pec/fichier/:nom', (req, res) => {
  const ligne = db.prepare('SELECT * FROM fichiers_generes WHERE nom_fichier = ?').get(req.params.nom);
  if (!ligne || !fs.existsSync(ligne.chemin)) return res.status(404).send('Fichier introuvable');
  res.sendFile(ligne.chemin);
});

const PORT = process.env.PORT || 3800;
app.listen(PORT, () => console.log('Prototype local Prise en charge : http://localhost:' + PORT + '  (et http://<ip-du-poste>:' + PORT + ' depuis le réseau local)'));
