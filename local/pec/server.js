// Prototype local « Prise en charge » : serveur Node.js + SQLite + PDF (Chromium), aucun service Google.
// Démarrage : node server.js (port 3800 par défaut, ou PORT=xxxx node server.js). Accessible sur le réseau local
// à l'adresse http://<ip-du-poste>:3800 depuis les autres postes du même réseau.
'use strict';
const express = require('express');
const path = require('path');
const fs = require('fs');
const { ouvrir } = require('./db/init.js');
const moteur = require('./lib/moteur.js');
const { remplir, htmlVersPdf } = require('./lib/pdf.js');

const db = ouvrir();
const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const DOSSIER_PDF = path.join(__dirname, 'data', 'pdf');
fs.mkdirSync(DOSSIER_PDF, { recursive: true });

const GABARIT_AUTO = fs.readFileSync(path.join(__dirname, 'templates', 'autorisation.html'), 'utf8');
const GABARIT_MACARON = fs.readFileSync(path.join(__dirname, 'templates', 'macaron.html'), 'utf8');

function nettoyerNomFichier(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'x'; }
function dateDuJour() { const d = new Date(), p = n => String(n).padStart(2, '0'); return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear(); }

// ---------- Suivi CPM (saisie manuelle pour le prototype ; un import Excel/CSV viendra ensuite si cette approche est retenue) ----------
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

// ---------- Aperçu du macaron (question posée avant génération — même logique que le portail en ligne) ----------
app.post('/api/pec/apercu-macaron', (req, res) => {
  try { res.json(Object.assign({ success: true }, moteur.apercuMacaron(db, req.body || {}))); }
  catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// ---------- Soumission : écrit la demande, génère l'autorisation + le macaron (PDF locaux) ----------
app.post('/api/pec/soumettre', async (req, res) => {
  const b = req.body || {};
  try {
    const prestataire = String(b.prestataire || '');
    const numContrat = (prestataire.split(' - ')[0] || '').trim();
    const entreprise = (prestataire.split(' - ')[1] || '').trim();
    const intituleContrat = (prestataire.split(' - ').slice(2).join(' - ') || '').trim();
    const estVisiteSurSite = moteur.pecSansContrat_(prestataire);
    const vehicules = Array.isArray(b.vehicules) ? b.vehicules : [];
    if (!vehicules.length) return res.status(400).json({ success: false, message: 'Aucun véhicule renseigné.' });

    const infoDemande = db.prepare(`INSERT INTO pec_demandes (prestataire, numero_contrat, entreprise, intitule_contrat, date_depart, valable_2_mois, travail_nuit, personnes_json, vehicules_json)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      prestataire, numContrat, entreprise, intituleContrat, b.dateDepart || '', b.valable2Mois ? 1 : 0, b.travailNuit ? 1 : 0,
      JSON.stringify(b.personnes || []), JSON.stringify(vehicules));
    const demandeId = infoDemande.lastInsertRowid;

    const depart = moteur.dateLue_(b.dateDepart || '');
    const df = moteur.datesFin_({
      aujourdhui: new Date(), depart, visite: estVisiteSurSite && !!depart,
      deuxMois: !!b.valable2Mois, finContrat: estVisiteSurSite ? null : moteur.lireFinContratLocal_(db, numContrat)
    });
    const fmt = d => { const p2 = n => String(n).padStart(2, '0'); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear(); };
    const jour = dateDuJour(), fin = fmt(df.autorisation), finMacaron = fmt(df.macaron);

    const liens = [], macarons = [];
    for (let idx = 0; idx < vehicules.length; idx++) {
      const veh = vehicules[idx];
      const numeroAutorisation = 'VEH' + String(idx + 1).padStart(3, '0');
      const numeroMacaron = 'MAC' + String(idx + 1).padStart(3, '0');
      const baseRemplacements = Object.assign({}, moteur.pecRemplacementContrat_(estVisiteSurSite, entreprise), {
        '{{Entreprise}}': entreprise, '{{Numero de contrat}}': numContrat, '{{IntituleContrat}}': intituleContrat || '',
        '{{MotifAcces}}': estVisiteSurSite ? 'VISITE SUR SITE' : 'exécution du contrat prestation', '{{Date}}': jour
      });

      const htmlAuto = remplir(GABARIT_AUTO, Object.assign({}, baseRemplacements, {
        '{{Numero}}': numeroAutorisation, '{{Periode}}': 'Du ' + jour + ' Au ' + fin,
        '{{Nom1}}': veh.chauffeurs?.[0]?.nom || '', '{{Prénom1}}': veh.chauffeurs?.[0]?.prenom || '',
        '{{Nom2}}': veh.chauffeurs?.[1]?.nom || '', '{{Prénom2}}': veh.chauffeurs?.[1]?.prenom || '',
        '{{Nom3}}': veh.chauffeurs?.[2]?.nom || '', '{{Prénom3}}': veh.chauffeurs?.[2]?.prenom || '',
        '{{TypeVehicule1}}': veh.typeVehicule || '', '{{Immatriculation1}}': veh.immatriculation || ''
      }));
      const nomAuto = 'Autorisation_' + nettoyerNomFichier(entreprise) + '_' + nettoyerNomFichier(jour) + '_' + nettoyerNomFichier(veh.immatriculation) + '.pdf';
      const cheminAuto = path.join(DOSSIER_PDF, nomAuto);
      await htmlVersPdf(htmlAuto, cheminAuto);
      db.prepare('INSERT INTO fichiers_generes (demande_id, type, nom_fichier, chemin) VALUES (?, ?, ?, ?)').run(demandeId, 'autorisation', nomAuto, cheminAuto);
      liens.push({ nom: 'Autorisation (PDF)', url: '/api/pec/fichier/' + encodeURIComponent(nomAuto) });

      const htmlMacaron = remplir(GABARIT_MACARON, Object.assign({}, baseRemplacements, {
        '{{Numero}}': numeroMacaron, '{{Periode}}': 'Du ' + jour + ' Au ' + finMacaron,
        '{{TypeVehicule}}': veh.typeVehicule || '', '{{Immatriculation}}': veh.immatriculation || ''
      }));
      const nomMacaron = 'Macaron_' + nettoyerNomFichier(entreprise) + '_' + nettoyerNomFichier(jour) + '_' + nettoyerNomFichier(veh.immatriculation) + '.pdf';
      const cheminMacaron = path.join(DOSSIER_PDF, nomMacaron);
      await htmlVersPdf(htmlMacaron, cheminMacaron);
      db.prepare('INSERT INTO fichiers_generes (demande_id, type, nom_fichier, chemin, source_macaron) VALUES (?, ?, ?, ?, ?)').run(demandeId, 'macaron', nomMacaron, cheminMacaron, df.source);
      liens.push({ nom: 'Macaron (PDF)', url: '/api/pec/fichier/' + encodeURIComponent(nomMacaron) });
      macarons.push({ nomFichier: nomMacaron, source: df.source });
    }

    res.json({ success: true, message: 'Génération terminée avec succès (locale).', liens, macarons });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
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
