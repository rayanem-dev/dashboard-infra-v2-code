/**
 * API JSON de la passerelle. Le site (GitHub Pages) appelle  POST <url /exec>  avec un corps texte/JSON
 * (Content-Type: text/plain, pour éviter la pré-requête CORS) :  { action, token?, ...paramètres }
 * Réponse : { ok: true, ... } ou { ok: false, erreur, code }.
 *
 * Planning (module « planning ») : situation, rotation_enregistrer (soi-même : niveau 1 ; autrui : niveau 3), planning (niveau 2 : tout le monde).
 * Organigramme dynamique (module « rh », voir Organigramme.gs) : organigramme.
 * Affectation du personnel (module « affectation », voir Affectations.gs) : aff_personnes, aff_changer, aff_historique.
 * Simulation de planning (module « simulation », voir Modifications.gs) : simu_agents, simu_donnees, simu_valider, simu_liste, simu_demande, simu_decider.
 * Rapports journaliers (module « rapports ») : rapports_chantiers, rapport_enregistrer, rapports_liste, rapport_viser, rapports_synthese (niveau 3).
 * Administration (niveau 3 sur le module « securite ») : admin_etat, admin_role, admin_actif, admin_droit, admin_exception, emettreCode.
 * Actions : liste (recherche : { q } — 3 lettres minimum, 8 résultats au plus), demanderCode, login, activer, reprendre (rester connecté), me, menu, logout, admin_app, emettreCode (admin).
 * `ident` = identifiant opaque (uid) choisi dans le sélecteur ; l'e-mail est aussi accepté.
 * Les données métier ne sortent QUE par cette passerelle, jamais par un lien public.
 */
// Applications fusionnées dont le point d'entrée ({ fn, args }) peut renvoyer N'IMPORTE QUEL type JS (tableau compris,
// ex. getServices() d'une liste de chaînes) : leur résultat est transporté tel quel sous out.r, jamais fusionné
// champ par champ dans out (un for...in sur un tableau casserait le tableau : {ok:true,"0":"A","1":"B"} au lieu de ["A","B"]).
var ACTIONS_RESULTAT_BRUT_ = { pec: 1, rt: 1, bs: 1, fe: 1, dt: 1, cp: 1 };
function doPost(e) {
  var out;
  try {
    var req = JSON.parse(e.postData.contents || '{}');
    out = { ok: true };
    var r = route_(req);
    if (ACTIONS_RESULTAT_BRUT_[String(req.action)]) out.r = r;
    else for (var k in r) out[k] = r[k];
  } catch (err) {
    out = { ok: false, erreur: err.message, code: err.code || 'ERR' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, service: 'DashBoard-Infra gateway' })).setMimeType(ContentService.MimeType.JSON);
}

function route_(req) {
  chargerRoles_();
  pauseControler_(req);   // portail en pause : refus (code PAUSE) sauf pour les administrateurs
  // Mode support : pas de changement de mot de passe, d'e-mail de contact ni d'administration au nom du compte emprunté
  if (req.token && /^(admin_|changer_mdp$|email_contact_)/.test(String(req.action)) && Auth.estUsurpation(req.token)) throw new Error('Action interdite en mode support : revenez à votre compte.');
  if (req.token && !/^(liste|demanderCode|login|activer|reprendre|logout)$/.test(String(req.action))) {
    // Prestataire : uniquement ses données (menu, profil, mot de passe, Badges limités à ses entreprises) ; tout le reste est refusé quels que soient ses droits de module.
    var up = null; try { up = Auth.userFromToken(req.token); } catch (e0) { up = null; }
    if (up && Droits.roleCanon(up.role) === 'prestataire' && !ACTIONS_PRESTATAIRE_.test(String(req.action))) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  }
  switch (req.action) {
    case 'rapport_regles_lire': return rapportReglesLire_(req);
    case 'envoi_externe': return envoiExterne_(req);   // appels des applications séparées (clé partagée, sans session)
    case 'envoi_externe_destinataire': return envoiExterneDestinataire_(req);   // adresse du secrétariat réglée dans Paramètres, pour une application séparée (clé partagée, sans session)
    case 'envoi_externe_autorise': return envoiExterneAutorise_(req);   // autorisation de pré-envoi (sans adresse) pour une application séparée, ex. vers une boîte de service (clé partagée, sans session)
    case 'envoi_externe_sortie': return envoiExterneSortie_(req);   // identifiant du dossier de sortie commun, pour qu'une application séparée y dépose une copie de chaque document généré (clé partagée, sans session)
    case 'liste':        return Auth.liste(req.q);
    case 'demanderCode': return Auth.demanderCode(req.ident);
    case 'login':   return pauseApresConnexion_(Auth.login(req.ident, req.mdp, req.remember));
    case 'activer': return pauseApresConnexion_(Auth.activer(req.ident, req.code, req.mdp, req.remember));
    case 'reprendre': return pauseApresConnexion_(Auth.reprendre(req.rt));
    case 'pause_etat': return pauseEtatPublic_();
    case 'pause_details': return pauseDetails_(req);
    case 'pause_changer': return pauseChanger_(req);
    case 'sortie_liste': return sortieListe_(req);
    case 'sortie_imprimer': return sortieImprimer_(req);
    case 'sortie_envoyer': return sortieEnvoyer_(req);
    case 'sortie_supprimer': return sortieSupprimer_(req);
    case 'sortie_tout_supprimer': return sortieToutSupprimer_(req);
    case 'logout':  Auth.logout(req.token, req.rt); return {};
    case 'changer_mdp': return Auth.changerMdp(req.token, req.ancien, req.nouveau);
    case 'me':      { var um = Auth.userFromToken(req.token); return { user: pubUser_(um), acces: acces_(um) }; }
    case 'menu': {
      var u = Auth.userFromToken(req.token);
      if (typeof preparerStructure_ === 'function') preparerStructure_();
      if (typeof preparerSimulation_ === 'function') preparerSimulation_();
      if (typeof preparerAffectation_ === 'function') preparerAffectation_();
      if (typeof preparerPages_ === 'function') preparerPages_();
      if (typeof preparerAnnuaire_ === 'function') preparerAnnuaire_();
      if (typeof preparerLiens_ === 'function') preparerLiens_();
      if (typeof preparerLiensRapport_ === 'function') preparerLiensRapport_();
      if (typeof preparerCarteBadges_ === 'function') preparerCarteBadges_();
      if (typeof preparerCartesNouvelles_ === 'function') preparerCartesNouvelles_();
      if (typeof preparerJournalCpm_ === 'function') preparerJournalCpm_();
      if (typeof coordSynchroniser_ === 'function' && !Auth.estUsurpation(req.token)) coordSynchroniser_(u);   // chambre et vis-à-vis de l'agent → BDDORGA, à sa connexion (jamais bloquant ; pas en mode support)
      var usage = usagePourMenu_(u);   // « Mes applications » : compteurs de la personne (suivent son compte, pas son navigateur) et applications populaires de son rôle
      return { user: pubUser_(u), mdp_par_defaut: Auth.estParDefaut(u.email), epi_manquants: epiRappel_(u), accueil_message: (function () { try { return String(parametre_('accueil.message') || ''); } catch (e) { return ''; } })(), tc_attente: (typeof tcAttente_ === 'function' ? tcAttente_(u) : 0), inventaire: (typeof invSituationAccueil_ === 'function' ? invSituationAccueil_(u) : null), vis_propositions: (function () { try { return visavisPropositions_(visavisCarte_(), String(u.uid)).length; } catch (e) { return 0; } })(), menu: Droits.menu(acces_(u), Store.table('Modules'), Store.table('Applications'), u.role), rubriques: orgRubriques_(), organiser: peutOrganiser_(u), usages: usage.usages, populaires: usage.populaires };
    }
    case 'emettreCode': {
      var admin = Auth.userFromToken(req.token);
      if ((acces_(admin).securite || 0) < 3) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
      Store.journal('code_active', admin.email, req.email);
      return { code: Auth.emettreCode(req.email) };
    }
    case 'profil_enregistrer': return profilEnregistrer_(req);
    case 'profil_moi': return profilMoi_(req);
    case 'perso_moi': return persoMoi_(req);
    case 'perso_moi_maj': return persoMoiMaj_(req);
    case 'perso_importer': return persoImporter_(req);
    case 'perso_exporter': return persoExporter_(req);
    case 'epi_moi': return epiMoi_(req);
    case 'epi_enregistrer': return epiEnregistrer_(req);
    case 'epi_liste': return epiListe_(req);
    case 'epi_remplacer_base': return epiRemplacerBase_(req);
    case 'epi_envoyer_lien': return epiEnvoyerLien_(req);
    case 'profil_maj': return profilMaj_(req);
    case 'profil_photo': return profilPhoto_(req);
    case 'photos_mini': return photosMini_(req);
    case 'acces_demander': return accesDemander_(req);
    case 'profil_correction': return profilCorrection_(req);
    case 'acces_demandes': return accesDemandes_(req);
    case 'acces_traiter': return accesTraiter_(req);
    case 'situation': return situationDe_(Auth.userFromToken(req.token));
    case 'rotation_enregistrer': return rotationEnregistrer_(req);
    case 'reliquat_enregistrer': return reliquatEnregistrer_(req);
    case 'planning': return planning_(req);
    case 'organigramme': return organigramme_(req);
    case 'visavis_liste': return visavisListe_(req);
    case 'visavis_enregistrer': return visavisEnregistrer_(req);
    case 'visavis_moi': return visavisMoi_(req);
    case 'visavis_moi_enregistrer': return visavisMoiEnregistrer_(req);
    case 'visavis_moi_repondre': return visavisMoiRepondre_(req);
    case 'aff_personnes': return affPersonnes_(req);
    case 'aff_changer': return affChanger_(req);
    case 'aff_historique': return affHistorique_(req);
    case 'aff_chantiers_sup': return affChantiersSupLire_(req);
    case 'aff_chantiers_sup_maj': return affChantiersSupMaj_(req);
    case 'simu_agents': return simuAgents_(req);
    case 'simu_donnees': return simuDonnees_(req);
    case 'simu_valider': return simuValider_(req);
    case 'simu_liste': return simuListe_(req);
    case 'simu_demande': return simuDemande_(req);
    case 'simu_decider': return simuDecider_(req);
    case 'simu_annuler': return simuAnnuler_(req);
    case 'simu_supprimer': return simuSupprimer_(req);
    case 'simu_envoyer': return simuEnvoyer_(req);
    case 'modif_moi_donnees': return modifMoiDonnees_(req);
    case 'modif_moi': return modifMoi_(req);
    case 'planning_initial': return planningInitial_(req);
    case 'planning_effacer': return planningEffacer_(req);
    case 'modif_agent_donnees': return modifAgentDonnees_(req);
    case 'modif_moi_annuler': return modifMoiAnnuler_(req);
    case 'modif_alertes': return modifAlertes_(req);
    case 'donnees': return donneesCsv_(req);
    case 'badges_donnees': return badgesDonnees_(req);
    case 'badges_enquetes_fonctions': return badgesEnquetesFonctions_(req);
    case 'badges_enquetes_chercher': return badgesEnquetesChercher_(req);
    case 'badges_enquetes_verifier': return badgesEnquetesVerifier_(req);
    case 'badges_enquetes_saisir': return badgesEnquetesSaisir_(req);
    case 'badges_fiche': return badgesFiche_(req);
    case 'badges_enquetes_export': return badgesEnquetesExport_(req);
    case 'badges_fiche_maj': return badgesFicheMaj_(req);
    case 'badges_photo_archiver': return badgesPhotoArchiver_(req);
    case 'badges_photos_profils': return badgesPhotosProfils_(req);
    case 'video_formation': return videoFormation_(req);
    case 'habilitations_donnees': return habilitationsDonnees_(req);
    case 'pec': return pecAppeler_(req);
    case 'rt': return rtAppeler_(req);
    case 'bs': return bsAppeler_(req);
    case 'fe': return feAppeler_(req);
    case 'dt': return dtAppeler_(req);
    case 'cp': return cpAppeler_(req);
    case 'reservation_orga': return reservationOrga_(req);
    case 'reservation_envoyer': return reservationEnvoyer_(req);
    case 'reservation_trajet_supprimer': return reservationTrajetSupprimer_(req);
    case 'reservation_bus_orga': return reservationBusOrga_(req);
    case 'reservation_bus_envoyer': return reservationBusEnvoyer_(req);
    case 'reservation_bus_trajet_supprimer': return reservationBusTrajetSupprimer_(req);
    case 'cpm_v6_lire': return cpmV6Lire_(req);
    case 'cpm_v6_enregistrer': return cpmV6Enregistrer_(req);
    case 'sante_etat': return santeEtat_(req);
    case 'sante_optimiser': return santeOptimiser_(req);
    case 'sante_drive_purger': return santeDrivePurger_(req);
    case 'puits_liste': return puitsListe_(req);
    case 'puits_importer': return puitsImporter_(req);
    case 'puits_enregistrer': return puitsEnregistrer_(req);
    case 'signal_creer': return signalCreer_(req);
    case 'signal_liste': return signalListe_(req);
    case 'signal_statut': return signalStatut_(req);
    case 'signal_prestataire': return signalPrestataire_(req);
    case 'puits_supprimer': return puitsSupprimer_(req);
    case 'puits_tuiles': return puitsTuiles_(req);
    case 'vivier_liste': return vivierListe_(req);
    case 'vivier_enregistrer': return vivierEnregistrer_(req);
    case 'vivier_supprimer': return vivierSupprimer_(req);
    case 'badges_personnes_sauver': return badgesPersonnesSauver_(req);
    case 'badges_entreprises_sauver': return badgesEntreprisesSauver_(req);
    case 'badges_numeroter': return badgesNumeroter_(req);
    case 'contacts_divergences': return contactsDivergences_(req);
    case 'contacts_confirmer': return contactsConfirmer_(req);
    case 'contacts_completer': return contactsCompleter_(req);
    case 'admin_connexions': return connexionsListe_(req);
    case 'admin_diagnostic': return connexionsDiagnostic_(req);
    case 'admin_mdp': return connexionsMdp_(req);
    case 'admin_mdp_defaut': return connexionsMdpDefautTous_(req);
    case 'admin_emails': return emailsControle_(req);
    case 'admin_email_contact': return emailContactAdmin_(req);
    case 'admin_bddorga_fiche': return bddFicheLire_(req);
    case 'admin_bddorga_ecrire': return bddFicheEcrire_(req);
    case 'admin_bddorga_ajouter': return bddFicheAjouter_(req);
    case 'admin_utilisateur_modifier': {
      // Modifie les champs d'un compte : écrits dans BDDORGA quand la colonne existe, sinon dans Gateway_DB. Les champs que BDDORGA impose (ex. le nom) sont signalés.
      var a12 = admin_(req); cible_(req.email);
      var LONG12 = { nom: 120, service: 120, fonction: 120, dependance: 120, section: 60, telephone: 40, matricule: 30, sap: 30, sona: 30, civilite: 20, wifi_user: 60, date_integration: 10, nin: 18 };
      var ch12 = req.champs || {}, v12 = {};
      Object.keys(LONG12).forEach(function (k) { if (ch12[k] !== undefined) v12[k] = String(ch12[k]).replace(/\s+/g, ' ').trim().slice(0, LONG12[k]); });
      if (v12.nom !== undefined && !v12.nom) throw new Error('Le nom est obligatoire');
      if (v12.date_integration && !/^\d{4}-\d{2}-\d{2}$/.test(v12.date_integration)) throw new Error('Date d\'intégration : AAAA-MM-JJ');
      if (v12.nin !== undefined) { v12.nin = v12.nin.replace(/\s+/g, ''); if (v12.nin && !/^\d{18}$/.test(v12.nin)) throw new Error('NIN : 18 chiffres'); }
      Object.keys(v12).forEach(function (k) { if (/^[=+@<>]/.test(v12[k])) throw new Error('Valeur invalide pour « ' + k + ' »'); });
      // Compte prestataire : « portee » (ses entreprises, tous contrats confondus) pilote ce qu'il voit ; « dépendance » en est le reflet affiché. Les deux restent alignées.
      var cib12 = Store.utilisateur(req.email) || {};
      if (Droits.roleCanon(cib12.role) === 'prestataire') {
        var por12 = ch12.portee !== undefined ? (Array.isArray(ch12.portee) ? ch12.portee : String(ch12.portee).split(/[;\n]+/)).map(function (x) { return String(x).replace(/\s+/g, ' ').trim().slice(0, 120); }).filter(Boolean).slice(0, 30) : null;
        if (por12 === null && v12.dependance !== undefined) por12 = v12.dependance ? [v12.dependance] : [];
        if (por12 !== null) { por12.forEach(function (x) { if (/^[=+@<>]/.test(x)) throw new Error('Valeur invalide pour « entreprise »'); }); v12.portee = por12.join(' ; '); if (ch12.portee !== undefined) v12.dependance = por12[0] || ''; }
      }
      if (!Object.keys(v12).length) return { ignores: [] };
      Store.maj('Utilisateurs', { email: req.email }, v12);
      var ap12 = Store.utilisateur(req.email) || {}, ign12 = Object.keys(v12).filter(function (k) { return String(ap12[k] == null ? '' : ap12[k]) !== v12[k]; });
      Store.journal('utilisateur_modifie', a12.email, req.email + ' : ' + Object.keys(v12).join(', ') + (ign12.length ? ' (imposé par BDDORGA : ' + ign12.join(', ') + ')' : ''));
      return { ignores: ign12 };
    }
    case 'admin_utilisateur_supprimer': {
      var a13 = admin_(req), em13 = String(req.email || '').trim().toLowerCase(); cible_(em13);
      if (em13 === String(a13.email).toLowerCase()) throw new Error('Vous ne pouvez pas supprimer votre propre compte');
      if (String(req.confirmation || '').trim().toUpperCase() !== 'SUPPRIMER') throw new Error('Confirmation manquante');
      var cible13 = Store.utilisateur(em13);
      if (Droits.roleCanon(cible13.role) === 'chef_division') throw new Error('Un chef de division ne se supprime pas ici : changez d\'abord son rôle');
      Store.supprimerCompte(em13); Store.journal('utilisateur_supprime', a13.email, em13 + ' (' + (cible13.nom || '') + ')'); return {};
    }
    case 'admin_email_changer': {
      var a10 = admin_(req), ancien = String(req.email || '').trim().toLowerCase(), nouveau = String(req.nouveau || '').trim().toLowerCase();
      if (!Courriel.valide(nouveau)) throw new Error('Adresse e-mail invalide');
      if (!Store.utilisateur(ancien)) throw new Error('Compte inconnu');
      if (nouveau === ancien) throw new Error('C\'est déjà cette adresse');
      if (Store.utilisateur(nouveau)) throw new Error('Cette adresse est déjà utilisée par un autre compte');
      if (ancien === String(a10.email).toLowerCase()) throw new Error('Vous ne pouvez pas changer votre propre adresse ici : demandez à un autre administrateur');
      var lock10 = LockService.getScriptLock(); lock10.waitLock(30000);
      try { var n10 = Store.renommerEmail(ancien, nouveau); Store.journal('email_change', a10.email, ancien + ' → ' + nouveau + ' (' + n10 + ' cellule(s))'); return { cellules: n10, email: nouveau }; }
      finally { lock10.releaseLock(); }
    }
    case 'email_contact_demander': { var ue = Auth.userFromToken(req.token); if (typeof preparerStructure_ === 'function') preparerStructure_(); return Auth.demanderEmailContact(ue, req.adresse); }
    case 'email_contact_confirmer': { var uc = Auth.userFromToken(req.token); if (typeof preparerStructure_ === 'function') preparerStructure_(); return Auth.confirmerEmailContact(uc, req.code); }
    case 'admin_test_mail': return connexionsTestMail_(req);
    case 'annuaire_personnes': return annuairePersonnes_(req);
    case 'annuaire_entreprises': return annuaireEntreprises_(req);
    case 'transport_telephone': return transportTelephone_(req);
    case 'activite_documents': return activiteDocumentsLire_(req);
    case 'doc_trace': return documentTracer_(req);
    case 'tc_liste': return tcListe_(req);
    case 'tc_enregistrer': return tcEnregistrer_(req);
    case 'tc_demander': return tcDemander_(req);
    case 'tc_decider': return tcDecider_(req);
    case 'tc_supprimer': return tcSupprimer_(req);
    case 'ni_options': return niOptions_(req);
    case 'ni_liste': return niListe_(req);
    case 'ni_generer': return niGenerer_(req);
    case 'ni_ouvrir': return niOuvrir_(req);
    case 'ni_imprimer': return niImprimer_(req);
    case 'ni_envoyer': return niEnvoyer_(req);
    case 'ni_supprimer': return niSupprimer_(req);
    case 'inv_exercices': return invExercicesLire_(req);
    case 'inv_lire': return invLire_(req);
    case 'inv_creer': return invCreer_(req);
    case 'inv_photo': return invPhotoEnvoyer_(req);
    case 'inv_photo_lire': return invPhotoLire_(req);
    case 'inv_photo_suppr': return invPhotoSuppr_(req);
    case 'inv_ecrire': return invEcrire_(req);
    case 'inv_supprimer': return invSupprimer_(req);
    case 'inv_cloturer': return invCloturer_(req);
    case 'inv_injecter': return invInjecter_(req);
    case 'inv_global_lire': return invGlobalLire_(req);
    case 'inv_global_charger': return invGlobalCharger_(req);
    case 'vh_lire': return vhVisitesLire_(req);
    case 'vh_visite_maj': return vhVisiteMaj_(req);
    case 'vh_visite_relancer': return vhVisiteRelancer_(req);
    case 'vh_maj': return vhMaj_(req);
    case 'vh_ajouter': return vhAjouterAction_(req);
    case 'vh_supprimer': return vhSupprimer_(req);
    case 'vh_rattraper': return vhRattraperAction_(req);
    case 'stats_st_lire': return statsStLire_(req);
    case 'stats_st_recalculer': return statsStRecalculer_(req);
    case 'stats_st_maj': return statsStMaj_(req);
    case 'stats_st_supprimer': return statsStSupprimer_(req);
    case 'stats_st_ajouter': return statsStAjouter_(req);
    case 'benchmark_liste': return benchmarkListe_(req);
    case 'benchmark_lire': return benchmarkLire_(req);
    case 'benchmark_enregistrer': return benchmarkEnregistrer_(req);
    case 'benchmark_supprimer': return benchmarkSupprimer_(req);
    case 'pointage_effectif': { Auth.userFromToken(req.token); if ((acces_(Auth.userFromToken(req.token)).planning || 0) < 1) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' }); return { groupes: POINTAGE_EFFECTIF }; }   // effectif de la division : réservé aux personnes connectées ayant le module planning
    case 'annuaire_fiches': { Auth.userFromToken(req.token); return { groupes: ANNUAIRE_DATA.groupes, rows: ANNUAIRE_DATA.rows }; }   // fiches contact : réservées aux personnes connectées (le fichier n'est plus publié sur le site)
    case 'cpm_journal': return cpmJournalListe_(req);
    case 'cpm_journal_supprimer': return cpmJournalSupprimer_(req);
    case 'cpm_instantane': return cpmInstantaneMaintenant_(req);
    case 'donnees_multi': return donneesMulti_(req);
    case 'rapport_diapos': return rapportDiaposInjecter_(req);
    case 'rapports_chantiers': return rapportsChantiers_(req);
    case 'pv_projets': return pvProjets_(req);
    case 'rapport_chantier_ouvrir': return rapportChantierOuvrir_(req);
    case 'tableau_bord': return tableauBord_(req);
    case 'diffusion_options': return diffusionOptions_(req);
    case 'diffusion_envoyer': return diffusionEnvoyer_Action_(req);
    case 'menu_organisation_lire': return menuOrgLire_(req);
    case 'menu_organisation_enregistrer': return menuOrgEnregistrer_(req);
    case 'rapport_enregistrer': return rapportEnregistrer_(req);
    case 'rapports_liste': return rapportsListe_(req);
    case 'usage_app': return usageEnregistrer_(req);
    case 'fiches_relancer': return fichesRelancer_(req);
    case 'fiches_ignorer': return fichesIgnorer_(req);
    case 'fiches_manuelle': return fichesManuelle_(req);
    case 'fiches_annuler': return fichesAnnuler_(req);
    case 'rapport_media_envoyer': return rapportMediaEnvoyer_(req);
    case 'rapport_media_lire': return rapportMediaLire_(req);
    case 'rapport_envois_journal': {
      parametresSecretariat_(req); var shJ = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Journal'), nJ = shJ.getLastRow(), debutJ = Math.max(2, nJ - 1500), vJ = nJ >= 2 ? shJ.getRange(debutJ, 1, nJ - debutJ + 1, 4).getValues() : [];
      var sortie = vJ.filter(function (r) { return /^consolide/.test(String(r[1])); }).slice(-60).reverse().map(function (r) { return { date: r[0] instanceof Date ? Utilities.formatDate(r[0], 'Africa/Algiers', 'dd/MM HH:mm') : String(r[0]), action: String(r[1]), par: String(r[2]), detail: String(r[3]) }; });
      return { lignes: sortie, auto: consoAutoConfig_() };
    }
    case 'mail_quota': { parametresSecretariat_(req); var qr = MailApp.getRemainingDailyQuota(); return { restant: qr, heure: Utilities.formatDate(new Date(), 'Africa/Algiers', 'HH:mm') }; }   // destinataires qu'on peut encore atteindre aujourd'hui (la limite dépend du compte : 100 pour un compte Gmail gratuit, 1 500 pour Google Workspace)
    case 'parametres_lire': return parametresLire_(req);
    case 'parametres_enregistrer': return parametresEnregistrer_(req);
    case 'enquetes_personnes': return enquetesPersonnes_(req);
    case 'stats_rapports_lire': return statsRapportsLire_(req);
    case 'rapport_corriger': return rapportCorriger_(req);
    case 'rapport_viser': return rapportViser_(req);
    case 'rapports_synthese': return rapportsSynthese_(req);
    case 'rapports_consolide_generer': return rapportsConsolideGenerer_(req);
    case 'rapports_consolide_lire': return rapportsConsolideLire_(req);
    case 'rapports_consolide_envoyer': return rapportsConsolideEnvoyer_(req);
    case 'rapports_conso_destinataires': return consoDestinataires_(req);
    case 'rapports_conso_personnes': return consoPersonnes_(req);
    case 'rapports_conso_auto_lire': return consoAutoLire_(req);
    case 'rapports_conso_auto_maj': return consoAutoMaj_(req);
    case 'rapports_consolides_liste': return rapportsConsolidesListe_(req);
    case 'admin_etat': {
      admin_(req);
      var us = Store.table('Utilisateurs'); var nb = {};
      us.forEach(function (u) { var c = Droits.roleCanon(u.role); nb[c] = (nb[c] || 0) + 1; });
      return {
        roles: ROLES_INFO_.map(function (r) { return { id: r.id, libelle: r.libelle, niveau_max: r.niveau_max, interdits: r.interdits, nb_utilisateurs: nb[r.id] || 0, rang: Droits.rang(r.id) }; }),
        modules: Store.table('Modules'), droitsRole: Store.table('DroitsRole'), exceptions: Store.table('Exceptions'),
        applications: Store.table('Applications').map(function (x) { return { module: x.module, titre: x.titre, niveau_min: Number(x.niveau_min) || 1, roles: Droits.rolesDe(x.roles), rubrique: String(x.rubrique || ''), ordre: x.ordre === '' || x.ordre == null || isNaN(Number(x.ordre)) ? '' : Number(x.ordre), actif: String(x.actif) === '0' ? 0 : 1, vision: Droits.visionDe(x.vision) }; }),
        rubriques: orgRubriques_(),
        utilisateurs: us.map(function (u) { return { email: u.email, nom: Annuaire.nomAffichable(u.nom, u.email), service: u.service, fonction: u.fonction, dependance: u.dependance || '', role: Droits.roleCanon(u.role), actif: String(u.actif) !== '0', portee: String(u.portee || ''), section: String(u.section || ''), telephone: String(u.telephone || ''), matricule: String(u.matricule || ''), sap: String(u.sap || ''), sona: String(u.sona || ''), civilite: String(u.civilite || ''), wifi_user: String(u.wifi_user || ''), date_integration: String(u.date_integration || ''), hors: !!u.horsBDDORGA }; })
      };
    }
    case 'admin_utilisateurs_export': {
      // Extraction complète (Excel côté page) : toutes les colonnes des comptes, sans secrets ni NIN ; le rôle est complété de son libellé
      var ue = admin_(req), ex = Annuaire.extractionComptes(Store.table('Utilisateurs')), lib = {}; ROLES_INFO_.forEach(function (r) { lib[r.id] = r.libelle; });
      ex.lignes.forEach(function (l) { l.role_libelle = lib[Droits.roleCanon(l.role)] || ''; });
      if (ex.colonnes.indexOf('role_libelle') < 0) ex.colonnes.push('role_libelle');
      Store.journal('export_utilisateurs', ue.email, ex.lignes.length + ' comptes');
      return ex;
    }
    case 'rapports_chantiers_admin': return rapportsChantiersAdmin_(req);
    case 'rapports_chantier_maj': return rapportsChantierMaj_(req);
    case 'chantiers_tableau': return chantiersTableau_(req);
    case 'rapports_chantiers_sync': return rapportsChantiersSync_(req);
    case 'admin_inviter': {
      // Invitation par e-mail : lien, première connexion et applications accordées. { emails: [...] } ou { email }
      var ai = admin_(req), cibles = Array.isArray(req.emails) ? req.emails : (req.email ? [req.email] : []);
      var lienSite = parametre_('portail.site_url');
      lienSite = lienSite.replace(/\/?$/, '/') + 'connexion.html';
      var envoyes = [], echecs = [], quota = typeof MailApp !== 'undefined' && MailApp.getRemainingDailyQuota ? MailApp.getRemainingDailyQuota() : 100;
      cibles.slice(0, 60).forEach(function (em) {
        try {
          var ui = Store.utilisateur(em); if (!ui || String(ui.actif) === '0') { echecs.push(em + ' : compte inactif ou inconnu'); return; }
          var dest = Auth.adresseEnvoi(ui); if (!dest) { echecs.push(em + ' : pas d\'adresse e-mail valide'); return; }
          if (envoyes.length >= quota) { echecs.push(em + ' : quota d\'envoi du jour atteint'); return; }
          Mail.envoyerInvitation(dest, Annuaire.nomAffichable(ui.nom, ui.email), Droits.menu(acces_(ui), Store.table('Modules'), Store.table('Applications'), ui.role), lienSite, Auth.estParDefaut(ui.email));
          Store.journal('invitation', ai.email, ui.email); envoyes.push(ui.email);
        } catch (e) { echecs.push(em + ' : ' + e.message); }
      });
      return { envoyes: envoyes, echecs: echecs };
    }
    case 'admin_usurper': {
      var au = admin_(req); cible_(req.email);
      // SUPER_ADMINS (propriété du script, e-mails séparés par des virgules) : si elle est renseignée, seuls ces comptes peuvent ouvrir une session de support
      var sa = String(PropertiesService.getScriptProperties().getProperty('SUPER_ADMINS') || '').toLowerCase().split(/[,;\s]+/).filter(Boolean);
      if (sa.length && sa.indexOf(String(au.email).toLowerCase()) === -1) throw Object.assign(new Error('Réservé aux super-administrateurs'), { code: 'DROITS' });
      return Auth.usurper(au, req.email);
    }
    case 'admin_role_enregistrer': return roleEnregistrer_(req);
    case 'admin_role_supprimer': return roleSupprimer_(req);
    case 'admin_role': {
      var a1 = admin_(req); var e1 = Droits.verifier(req.role); if (e1) throw new Error(e1);
      cible_(req.email);
      if (String(req.email).toLowerCase() === String(a1.email).toLowerCase()) throw new Error('Vous ne pouvez pas modifier votre propre rôle');
      Store.maj('Utilisateurs', { email: req.email }, { role: Droits.roleCanon(req.role) });
      Store.journal('role', a1.email, req.email + ' -> ' + req.role); return {};
    }
    case 'admin_utilisateur_ajouter': {
      // Nouveau compte (ex. chef d'équipe d'un prestataire, stagiaire) créé dans Gateway_DB ; les personnes de la division restent à inscrire aussi dans BDDORGA (organigramme, annuaire).
      var a7 = admin_(req), em = String(req.email || '').trim().toLowerCase(), nm = String(req.nom || '').replace(/\s+/g, ' ').trim();
      if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(em)) throw new Error('Adresse e-mail invalide');
      if (!nm) throw new Error('Le nom est obligatoire');
      var rl = Droits.roleCanon(req.role); var e7 = Droits.verifier(rl); if (e7) throw new Error(e7);
      var dep = String(req.dependance || '').replace(/\s+/g, ' ').trim();
      if (rl === 'prestataire' && !dep) throw new Error('Choisissez l\'entreprise du prestataire (champ « Dépendance / entreprise »)');
      if (Store.utilisateur(em)) throw new Error('Un compte existe déjà avec cette adresse');
      // champs facultatifs (les mêmes que « Modifier ») : mêmes longueurs et mêmes contrôles
      var LONG7 = { telephone: 40, matricule: 30, sap: 30, sona: 30, civilite: 20, wifi_user: 60, date_integration: 10, nin: 18 }, sup7 = {};
      Object.keys(LONG7).forEach(function (k) { var x = String(req[k] == null ? '' : req[k]).replace(/\s+/g, ' ').trim().slice(0, LONG7[k]); if (/^[=+@<>]/.test(x)) throw new Error('Valeur invalide pour « ' + k + ' »'); if (x) sup7[k] = x; });
      if (sup7.date_integration && !/^\d{4}-\d{2}-\d{2}$/.test(sup7.date_integration)) throw new Error('Date d\'intégration : AAAA-MM-JJ');
      if (sup7.nin && !/^\d{18}$/.test(sup7.nin)) throw new Error('NIN : 18 chiffres');
      var base7 = { uid: uidPour_(em), nom: nm.slice(0, 120), service: String(req.service || '').trim().slice(0, 120), fonction: String(req.fonction || '').trim().slice(0, 120), dependance: dep.slice(0, 120), portee: rl === 'prestataire' ? dep.slice(0, 120) : '', section: String(req.section || '').trim().slice(0, 60), role: rl, actif: 1, email_contact: em };
      Object.keys(sup7).forEach(function (k) { base7[k] = sup7[k]; });
      Store.maj('Utilisateurs', { email: em }, base7);
      Store.journal('utilisateur_ajout', a7.email, em + ' (' + rl + ')'); return { email: em };
    }
    case 'admin_portee': {
      // Entreprises d'un compte prestataire : il ne verra et ne créera que ce qui les concerne (Badges, et toute application qui lui sera ouverte)
      var a8 = admin_(req); cible_(req.email);
      var liste8 = (Array.isArray(req.entreprises) ? req.entreprises : String(req.entreprises || '').split(/[;\n]+/)).map(function (x) { return String(x).replace(/\s+/g, ' ').trim(); }).filter(Boolean).slice(0, 30);
      Store.maj('Utilisateurs', { email: req.email }, { portee: liste8.join(' ; ') });
      Store.journal('portee', a8.email, req.email + ' -> ' + (liste8.join(' ; ') || 'aucune')); return {};
    }
    case 'admin_section': {
      // Section d'un service (ex. Froid / Électricité pour l'Électromécanique, Hydraulique) : simple regroupement d'affichage dans l'organigramme, aucun droit.
      var a9 = admin_(req); cible_(req.email); var sec = String(req.section || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      Store.maj('Utilisateurs', { email: req.email }, { section: sec }); Store.journal('section', a9.email, req.email + ' -> ' + (sec || 'aucune')); return {};
    }
    case 'admin_portee_choix': { admin_(req); var noms9 = {}; badgesCharger_().entreprises.forEach(function (e) { noms9[e.nom] = 1; }); pecEntreprisesConfig_().forEach(function (n) { noms9[n] = 1; }); return { entreprises: Object.keys(noms9).sort() }; }
    case 'admin_actif': {
      var a2 = admin_(req); cible_(req.email);
      if (String(req.email).toLowerCase() === String(a2.email).toLowerCase()) throw new Error('Vous ne pouvez pas désactiver votre propre compte');
      Store.maj('Utilisateurs', { email: req.email }, { actif: req.actif ? 1 : 0 });
      Store.journal(req.actif ? 'activation' : 'desactivation', a2.email, req.email); return {};
    }
    case 'admin_droit': {
      var a3 = admin_(req); module_(req.module); var e3 = Droits.verifier(req.role, Number(req.niveau), req.module); if (e3) throw new Error(e3);
      if (String(req.role) === 'secretariat' && String(req.module) === 'securite' && Number(req.niveau) < 3) throw new Error('Le secrétariat doit garder l\'administration de la sécurité');
      var rc3 = Droits.roleCanon(req.role);
      if (Number(req.niveau) === 0) Store.supprimer('DroitsRole', { role: rc3, module: req.module });
      else Store.maj('DroitsRole', { role: rc3, module: req.module }, { niveau: Number(req.niveau) });
      Store.journal('droit_role', a3.email, req.role + '/' + req.module + '=' + req.niveau); return {};
    }
    case 'admin_exception': {
      var a4 = admin_(req); cible_(req.email); module_(req.module);
      if (req.niveau === null || req.niveau === undefined || req.niveau === '') Store.supprimer('Exceptions', { email: req.email, module: req.module });
      else { var rc4 = Droits.roleCanon(Store.utilisateur(req.email).role); var e4 = Droits.verifier(Droits.ROLES.indexOf(rc4) === -1 ? undefined : rc4, Number(req.niveau), req.module); if (e4) throw new Error(e4); Store.maj('Exceptions', { email: req.email, module: req.module }, { niveau: Number(req.niveau) }); }
      Store.journal('exception', a4.email, req.email + '/' + req.module + '=' + req.niveau); return {};
    }
    case 'admin_app': {
      var a5 = admin_(req);
      var ap = Store.table('Applications').filter(function (x) { return String(x.titre) === String(req.titre); })[0];
      if (!ap) throw new Error('Application inconnue');
      var nm = Number(req.niveau_min); if (!(nm === 1 || nm === 2 || nm === 3)) throw new Error('Niveau minimal invalide (1 à 3)');
      var liste = (req.roles || []).map(Droits.roleCanon);
      liste.forEach(function (r) { if (Droits.ROLES.indexOf(r) === -1) throw new Error('Rôle inconnu : ' + r); });
      Store.maj('Applications', { titre: req.titre }, { niveau_min: nm, roles: liste.join(',') });
      Store.journal('application', a5.email, req.titre + ' niveau>=' + nm + ' roles=' + (liste.join(',') || 'tous')); return {};
    }
    case 'admin_rubrique': {
      // Déplace une carte d'une catégorie d'affichage à une autre ; ne change aucun droit. rubrique vide = rangement automatique d'après le titre.
      var a6 = admin_(req);
      var ap6 = Store.table('Applications').filter(function (x) { return String(x.titre) === String(req.titre); })[0];
      if (!ap6) throw new Error('Application inconnue');
      var rb = String(req.rubrique || '');
      if (rb && RUBRIQUES_IDS_.concat(orgRubriques_().map(function (x) { return x.id; })).indexOf(rb) === -1) throw new Error('Catégorie inconnue');
      Store.maj('Applications', { titre: req.titre }, { rubrique: rb });
      Store.journal('rubrique', a6.email, req.titre + ' -> ' + (rb || 'automatique')); return {};
    }
    default: throw new Error('Action inconnue');
  }
}
var ACTIONS_PRESTATAIRE_ = /^(changer_mdp|me|menu|profil_moi|profil_enregistrer|profil_maj|profil_photo|photos_mini|acces_demander|profil_correction|email_contact_\w+|badges_donnees|badges_numeroter|badges_personnes_sauver|badges_entreprises_sauver|badges_enquetes_saisir|pec|diffusion_options|planning\w*|situation|rotation_enregistrer|reliquat_enregistrer|modif_\w+|simu_\w+|visavis_\w+)$/;
var RUBRIQUES_IDS_ = ['pilotage', 'marches', 'acces', 'personnel', 'logistique', 'admin', 'it'];

function acces_(user) { return Droits.resolve(user, Store.table('DroitsRole'), Store.table('Exceptions')); }

function admin_(req) {
  var u = Auth.userFromToken(req.token);
  if ((acces_(u).securite || 0) < 3) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  return u;
}
function cible_(email) { if (!Store.utilisateur(email)) throw new Error('Utilisateur inconnu'); }
function module_(id) {
  if (!Store.table('Modules').some(function (m) { return String(m.id).toLowerCase() === String(id).toLowerCase(); })) throw new Error('Module inconnu');
}

// ---------- Planning (rotations) ----------
/** Personnes visibles dans le planning d'un agent sans droit « équipes » : ses vis-à-vis (déclarés dans l'outil Vis-à-vis). */
function visibilitePlanning_(u) {
  try { return (typeof simuVisibles_ === 'function') ? simuVisibles_(u) : null; } catch (e) { return {}; }
}
function jour_(v) {
  var s = String(v == null ? '' : v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  var d = new Date(v); return isNaN(d.getTime()) ? '' : Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}
function rotationDe_(email) {
  var l = Store.table('Rotations'); email = String(email).toLowerCase();
  for (var i = 0; i < l.length; i += 1) if (String(l[i].email).toLowerCase() === email) {
    var rq = l[i].reliquat;
    return { statut: String(l[i].statut), depuis: jour_(l[i].depuis), jours_travail: Number(l[i].jours_travail), jours_repos: Number(l[i].jours_repos), reliquat: (rq === '' || rq == null || isNaN(Number(rq))) ? null : Number(rq) };
  }
  return null;
}
/** Carte « Planning de la division » du tableau de bord : combien en poste / à la maison aujourd'hui, reprises de la semaine, et l'effectif en poste des 14 prochains jours. Droit « équipes » (niveau 2 : son équipe) ou « tout le monde » (3 : la division). Jamais bloquant. */
function planningDivisionBloc_(u, a, auj, detail) {
  try {
    var niv = (a && a.planning) || 0, interne = statsInterne_(u); if ((!interne && niv < 2) || !optionActive_('accueil.planning_equipe')) return null;
    var cache = CacheService.getScriptCache(), k = 'PLAN_DIV' + (detail ? 'D' : '') + '_' + (interne || niv >= 3 ? 'tous' : String(u.uid)) + '_' + auj, hit = cache.get(k); if (hit) return JSON.parse(hit);
    var tous = interne || niv >= 3, mods = correctionsParEmail_(), sit = [], serie = [], pers = [], i;
    for (i = 0; i < 14; i += 1) serie.push(0);
    Store.table('Utilisateurs').forEach(function (x) {
      if (String(x.actif) === '0' || !x.email || !(tous || planningPortee_(u, x))) return;
      var rx = rotationDe_(x.email); if (!rx) return; var cx = mods[String(x.email).toLowerCase()] || [];
      var sx = Planning.situation(rx, cx, auj); sit.push(sx);
      if (detail && sx && !sx.avant) pers.push({ nom: Annuaire.nomAffichable(x.nom, x.email), service: String(x.service || ''), statut: sx.statut, jour: sx.jour, total: sx.total, restants: sx.restants, prochain: sx.prochain ? sx.prochain.date : '', ruban: Planning.grille(rx, cx, auj, 28) });
      var g = Planning.grille(rx, cx, auj, 14); for (i = 0; i < 14; i += 1) if (g.charAt(i) === 'T') serie[i] += 1;
    });
    var r = Planning.compter(sit, auj); if (!(r.travail + r.repos + r.conge)) return null;
    r.serie = serie; r.portee = tous ? 'la division' : 'votre équipe'; r.debut = auj; if (detail) r.personnes = pers.sort(function (p, q) { return p.statut === q.statut ? p.nom.localeCompare(q.nom, 'fr') : p.statut < q.statut ? 1 : -1; });
    try { cache.put(k, JSON.stringify(r), 600); } catch (e) { /* pas de cache */ }
    return r;
  } catch (e) { return null; }
}
function situationDe_(u) {
  if ((acces_(u).planning || 0) < 1) return { acces: false };
  var rot = rotationDe_(u.email);
  if (!rot) return { acces: true, configuree: false, nom: u.nom };
  return { acces: true, configuree: true, nom: u.nom, rotation: rot, reliquat: rot.reliquat, solde: soldeDe_(u.email).solde, reliquat_renseigne: rot.reliquat !== null, situation: Planning.situation(rot, correctionsDe_(u.email), Dates.today()) };
}
function rotationEnregistrer_(req) {
  var u = Auth.userFromToken(req.token); var niv = acces_(u).planning || 0;
  var email = String(req.email || u.email).toLowerCase();
  if (email !== String(u.email).toLowerCase()) { if (niv < 3) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' }); cible_(email); }
  else if (niv < 1) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var rot = { statut: String(req.statut), depuis: String(req.depuis), jours_travail: Number(req.jours_travail), jours_repos: Number(req.jours_repos) };
  var err = Planning.valider(rot, Dates.today()); if (err) throw new Error(err);
  var champsRot = { statut: rot.statut, depuis: rot.depuis, jours_travail: rot.jours_travail, jours_repos: rot.jours_repos, maj_par: u.email, maj_le: new Date().toISOString() };
  if (req.reliquat !== undefined && req.reliquat !== null && req.reliquat !== '') champsRot.reliquat = reliquatValide_(req.reliquat); // sinon le reliquat déjà saisi est conservé
  Store.maj('Rotations', { email: email }, champsRot);
  Store.journal('rotation', u.email, email + ' ' + rot.statut + ' depuis ' + rot.depuis + ' (' + rot.jours_travail + '/' + rot.jours_repos + ')');
  return situationDe_(Store.utilisateur(email));
}
/** Reliquat initial : entier de jours (+ : jours de congé dus, − : jours pris en avance). */
function reliquatValide_(x) {
  var n = Number(x);
  if (x === '' || x === null || x === undefined || !isFinite(n) || Math.floor(n) !== n || Math.abs(n) > 365) throw new Error('Reliquat : un nombre entier de jours entre −365 et 365 (0 si vous n\'en avez pas)');
  return n;
}
function reliquatEnregistrer_(req) {
  var u = Auth.userFromToken(req.token), niv = acces_(u).planning || 0;
  var email = String(req.email || u.email).toLowerCase();
  if (email !== String(u.email).toLowerCase()) { if (niv < 3) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' }); cible_(email); } // un autre agent : droit de modification (niveau 3)
  else if (niv < 1) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  if (!rotationDe_(email)) throw new Error(email === String(u.email).toLowerCase() ? 'Renseignez d\'abord votre rotation' : 'Cet agent n\'a pas encore de rotation');
  var v = reliquatValide_(req.reliquat);
  Store.maj('Rotations', { email: email }, { reliquat: v, maj_par: u.email, maj_le: new Date().toISOString() });
  Store.journal('reliquat', u.email, email + ' reliquat initial : ' + v);
  return email === String(u.email).toLowerCase() ? situationDe_(u) : { reliquat: v };
}
function planning_(req) {
  var u = Auth.userFromToken(req.token); var niv = acces_(u).planning || 0;
  if (niv < 1) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  var auj = Dates.today();
  var debut = Dates.isDate(req.debut) ? req.debut : Dates.addDays(auj, -7);
  var n = Math.max(7, Math.min(370, Number(req.jours) || 35));
  var tous = niv >= 3; // 1 = son planning + ses vis-à-vis ; 2 = son service + la cellule CPM (le CPM : les gens de la cellule) ; 3 = tout le monde + modification
  var moi = String(u.email).toLowerCase();
  var mods = correctionsParEmail_(); // demandes de modification approuvées
  var vis = tous ? null : visibilitePlanning_(u);   // niveau 1 et 2 : son planning + ses vis-à-vis (travail et chambre) quand ils existent
  var lignes = Store.table('Utilisateurs').filter(function (x) {
    return String(x.actif) !== '0' && x.email && (tous || String(x.email).toLowerCase() === moi || (vis && vis[String(x.uid)]) || (niv >= 2 && planningPortee_(u, x)));
  }).map(function (x) {
    var l = { uid: String(x.uid || ''), nom: Annuaire.nomAffichable(x.nom, x.email), service: x.service, fonction: x.fonction, dependance: x.dependance || '', configuree: false, moi: String(x.email).toLowerCase() === moi };
    if (niv >= 3) l.email = x.email;
    var rot = rotationDe_(x.email);
    if (!rot) return l;
    var corr = mods[String(x.email).toLowerCase()] || [];
    var s = Planning.situation(rot, corr, auj);
    l.configuree = true; l.rotation = { jours_travail: rot.jours_travail, jours_repos: rot.jours_repos, statut: rot.statut, depuis: rot.depuis, reliquat: rot.reliquat };
    l.situation = s; l.grille = Planning.grille(rot, corr, debut, n);
    return l;
  });
  return { aujourdhui: auj, debut: debut, jours: n, peutVoirTous: niv >= 2, portee: niv >= 3 ? 'division' : niv >= 2 ? 'equipe' : 'moi', peutModifier: niv >= 3, lignes: lignes };
}
// ---------- Rôles modifiables (onglet « Roles ») ----------
var ROLES_INFO_ = [];

/** Charge les rôles de l'onglet « Roles » ; à défaut (onglet absent ou vide), les rôles d'origine. Le secrétariat est toujours présent (anti-verrouillage). */
function chargerRoles_() {
  var l = [];
  try { l = Store.table('Roles'); } catch (e) { l = []; }
  var defs = l.map(function (r) {
    return { id: Droits.roleCanon(r.id), libelle: String(r.libelle || r.id), niveau_max: Number(r.niveau_max) || 0,
             interdits: String(r.interdits || '').split(/[,;]/).map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean) };
  }).filter(function (r) { return r.id; });
  if (defs.length && !defs.some(function (r) { return r.id === 'secretariat'; })) defs.push({ id: 'secretariat', libelle: 'Secrétariat', niveau_max: 0, interdits: [] });
  Droits.configurer(defs);
  ROLES_INFO_ = defs.length ? defs : Droits.rolesParDefaut();
}
function libelleRole_(role) {
  var c = Droits.roleCanon(role);
  for (var i = 0; i < ROLES_INFO_.length; i += 1) if (ROLES_INFO_[i].id === c) return ROLES_INFO_[i].libelle;
  return role || '';
}
function pubUser_(u) { var p = Auth.publique(u); p.uid = String(u.uid || ''); p.role_libelle = libelleRole_(u.role); try { if (typeof profilFusion_ === 'function') p = profilFusion_(p, profilDe_(u.email)); } catch (e) { /* onglet Profils absent : fiche sans corrections */ } return p; }

/** Si l'onglet « Roles » est vide, y recopie d'abord les rôles d'origine (sinon le premier rôle créé ferait disparaître les autres). */
function semerRoles_() {
  var l = []; try { l = Store.table('Roles'); } catch (e) { throw new Error('Onglet « Roles » absent : exécutez mettreAJourStructure dans l\'éditeur Apps Script'); }
  if (l.length) return;
  Droits.rolesParDefaut().forEach(function (r) { Store.maj('Roles', { id: r.id }, { libelle: r.libelle, niveau_max: r.niveau_max, interdits: r.interdits.join(',') }); });
}
function roleEnregistrer_(req) {
  var a = admin_(req); semerRoles_(); chargerRoles_();
  var def = { id: req.id, libelle: req.libelle, niveau_max: Number(req.niveau_max) || 0, interdits: req.interdits || [] };
  var mods = Store.table('Modules').map(function (x) { return String(x.id).toLowerCase(); });
  var err = Droits.validerRole(def, Droits.ROLES, mods, !!req.creation); if (err) throw new Error(err);
  var id = Droits.roleCanon(def.id || def.libelle);
  if (!req.creation && Droits.ROLES.indexOf(id) === -1) throw new Error('Rôle inconnu');
  if (id === 'secretariat' && (def.niveau_max || def.interdits.length)) throw new Error('Le rôle secrétariat ne peut pas être restreint');
  Store.maj('Roles', { id: id }, { libelle: String(def.libelle).trim(), niveau_max: def.niveau_max, interdits: def.interdits.map(function (x) { return String(x).toLowerCase(); }).join(',') });
  Store.journal(req.creation ? 'role_cree' : 'role_modifie', a.email, id);
  return { id: id };
}
function roleSupprimer_(req) {
  var a = admin_(req); semerRoles_(); chargerRoles_();
  var id = Droits.roleCanon(req.id);
  if (id === 'secretariat') throw new Error('Le rôle secrétariat ne peut pas être supprimé');
  if (Droits.ROLES.indexOf(id) === -1) throw new Error('Rôle inconnu');
  var nb = Store.table('Utilisateurs').filter(function (u) { return Droits.roleCanon(u.role) === id; }).length;
  if (nb) throw new Error('Impossible : ' + nb + ' utilisateur' + (nb > 1 ? 's ont' : ' a') + ' ce rôle. Changez d\'abord leur rôle.');
  // Droits et limitations d'applications qui le mentionnent
  var vus = {};
  Store.table('DroitsRole').forEach(function (d) { if (Droits.roleCanon(d.role) === id) vus[String(d.role)] = true; });
  Object.keys(vus).forEach(function (r) { Store.supprimerTout('DroitsRole', { role: r }); });
  Store.table('Applications').forEach(function (x) {
    var l = Droits.rolesDe(x.roles);
    if (l.indexOf(id) !== -1) Store.maj('Applications', { titre: x.titre }, { roles: l.filter(function (r) { return r !== id; }).join(',') });
  });
  Store.supprimer('Roles', { id: id });
  Store.journal('role_supprime', a.email, id);
  return {};
}

// ---------- Rapports journaliers ----------
function niveauRapports_(u, min) {
  var n = acces_(u).rapports || 0;
  if (n < (min || 1)) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  return n;
}
/** Ajoute à l'onglet les colonnes qui manquent (en-têtes seulement ; jamais de donnée touchée). Une seule vérification par colonne et par version. */
function assurerColonnes_(nom, colonnes) {
  var props = PropertiesService.getScriptProperties(), cle = 'COL_' + nom + '_' + colonnes.join('_');
  if (props.getProperty(cle) === '1') return;
  var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName(nom); if (!sh) return;
  var h = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(String);
  colonnes.forEach(function (c) { if (h.indexOf(c) < 0) { sh.getRange(1, h.length + 1).setValue(c); h.push(c); } });
  try { CacheService.getScriptCache().remove('TBL_' + nom); } catch (e) { /* rien */ }
  props.setProperty(cle, '1');
}
function chantiersTous_() {
  assurerColonnes_('Chantiers', ['contrat', 'entreprise', 'source', 'fiche', 'suivi']); assurerColonnes_('Chantiers', ['phase', 'ouvert_jusqu']);
  var auj = Dates.today();
  return Store.table('Chantiers').filter(function (c) { return c.id; })
    .map(function (c) {
      var o = { id: String(c.id).toLowerCase(), nom: c.nom, service: c.service || '', actif: String(c.actif) === '0' ? 0 : 1, contrat: c.contrat || '', entreprise: c.entreprise || '', source: c.source || '', fiche: c.fiche || '', suivi: c.suivi || '',
        phase: String(c.phase || ''), ouvert_jusqu: c.ouvert_jusqu instanceof Date ? Utilities.formatDate(c.ouvert_jusqu, 'Africa/Algiers', 'yyyy-MM-dd') : String(c.ouvert_jusqu || '') };
      if (!Rapports.ouvert(o, auj)) o.actif = 0;   // préparation / levée des réserves arrivée à sa date de fin : fermé sans écriture
      return o;
    });
}
function chantiersActifs_() { return chantiersTous_().filter(function (c) { return c.actif; }); }
function lignesLues_(v) { if (Array.isArray(v)) return v; try { var l = JSON.parse(String(v || '[]')); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
function rapportsLus_() {
  assurerColonnes_('Rapports', ['lignes', 'corrige_par', 'corrige_le']); assurerColonnes_('Rapports', ['medias']);
  return Store.table('Rapports').map(function (r) {
    return { id: String(r.id), date: jour_(r.date), chantier: String(r.chantier).toLowerCase(), auteur_email: String(r.auteur_email), auteur_nom: r.auteur_nom, service: r.service,
      effectif: Number(r.effectif) || 0, travaux: String(r.travaux || ''), lignes: lignesLues_(r.lignes), difficultes: String(r.difficultes || ''), commentaire: String(r.commentaire || ''),
      avancement: r.avancement === '' || r.avancement == null ? '' : Number(r.avancement),
      visa_par: String(r.visa_par || ''), visa_note: String(r.visa_note || ''), visa_le: String(r.visa_le || ''), corrige_par: String(r.corrige_par || ''), corrige_le: String(r.corrige_le || ''), medias: RapportMedias.listeDe(r.medias) };
  });
}
/** Projets (chantiers en cours) et leur entreprise, pour la page « PV de réception coffrage et ferraillage » : mêmes chantiers que les rapports journaliers (droit rapports niveau 1). */
function pvProjets_(req) {
  var u = Auth.userFromToken(req.token), niv = niveauRapports_(u, 1);
  assurerColonnes_('Utilisateurs', ['chantiers_sup']); u = Auth.userFromToken(req.token);
  var vis = Rapports.chantiersVisibles(chantiersActifs_(), u, niv);
  return { projets: vis.map(function (c) {
    var ent = String(c.entreprise || '').trim(), nom = String(c.nom || '').trim();
    if (ent && nom.toLowerCase().slice(-ent.length) === ent.toLowerCase()) nom = nom.slice(0, nom.length - ent.length).replace(/\s*[—–-]\s*$/, '').trim();   // « Intitulé — Entreprise » → « Intitulé »
    return { nom: nom, entreprise: ent, contrat: String(c.contrat || '') };
  }).filter(function (x) { return x.nom; }) };
}
function rapportsChantiers_(req) {
  var u = Auth.userFromToken(req.token), niv = niveauRapports_(u, 1);
  assurerColonnes_('Utilisateurs', ['chantiers_sup']); u = Auth.userFromToken(req.token);
  var role = Droits.roleCanon(u.role), peut = Rapports.peutCorriger(u, role), vis = Rapports.chantiersVisibles(chantiersActifs_(), u, niv), hors = [];
  if (peut) {
    var tous = chantiersTous_(), ouverts = {}; vis.forEach(function (c) { ouverts[c.id] = 1; });
    try { hors = Rapports.horsExecution(cpmEnregistrements_(lignesSource_('cpm'))); } catch (e) { hors = []; }   // Suivi CPM illisible : on garde la saisie manuelle
    hors = hors.filter(function (h) { return !ouverts[h.id]; });
    var connus = {}; hors.forEach(function (h) { connus[h.id] = 1; });
    tous.forEach(function (c) { if (!c.actif && c.phase && !connus[c.id] && !ouverts[c.id]) hors.push({ id: c.id, nom: c.nom, contrat: c.contrat, entreprise: c.entreprise, statut: 'Période terminée', phase: c.phase }); });
  }
  return { chantiers: vis.map(function (c) { return { id: c.id, nom: Rapports.etiquette(c), service: c.service, phase: c.phase }; }), niveau: niv, peut_ouvrir: peut, peut_envoyer: niv >= 3 && optionPermise_(u, 'rapports.envoi_consolide'), peut_toute_division: niv >= 3 && optionPermise_(u, 'rapports.envoi_consolide') && optionPermise_(u, 'rapports.toute_division'), peut_medias: niv >= 2 && optionPermise_(u, 'rapports.medias'), hors_contrat: hors };
}
/** Ouvre (ou rouvre) un chantier hors contrat : préparation avant le contrat, levée des réserves après ; chef de division, secrétariat et chefs de service, sans validation. */
function rapportChantierOuvrir_(req) {
  var u = Auth.userFromToken(req.token); niveauRapports_(u, 1);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var existants = chantiersTous_(), id = String(req.id || '').toLowerCase();
    if (id && !existants.some(function (c) { return c.id === id; })) {   // contrat du Suivi CPM pas encore chantier : créé (fermé) puis ouvert avec la phase demandée
      var h = Rapports.horsExecution(cpmEnregistrements_(lignesSource_('cpm'))).filter(function (x) { return x.id === id; })[0];
      if (!h) throw new Error('Ce contrat n\'est pas ouvrable hors contrat (en exécution, infructueux ou inconnu)');
      var neuf = { id: id, nom: h.nom, service: '', actif: 0, contrat: h.contrat, entreprise: h.entreprise, source: 'cpm', fiche: '', suivi: '', phase: '', ouvert_jusqu: '' };
      Store.maj('Chantiers', { id: id }, neuf); existants.push(neuf);
    }
    var v = Rapports.ouvrirChantier(req, u, Droits.roleCanon(u.role), Dates.today(), existants); if (v.erreur) throw new Error(v.erreur);
    Store.maj('Chantiers', { id: v.id }, v.valeurs);
    Store.journal('chantier_ouvert', u.email, v.id + ' ' + v.valeurs.phase + ' jusqu\'au ' + v.valeurs.ouvert_jusqu);
    return { id: v.id, neuf: v.neuf, phase: v.valeurs.phase, jusqu: v.valeurs.ouvert_jusqu };
  } finally { lock.releaseLock(); }
}
function rapportEnregistrer_(req) {
  var u = Auth.userFromToken(req.token); var niv = niveauRapports_(u, 2);
  assurerColonnes_('Utilisateurs', ['chantiers_sup']); assurerColonnes_('Rapports', ['medias']); u = Auth.userFromToken(req.token);
  var ids = Rapports.chantiersVisibles(chantiersActifs_(), u, niv).map(function (c) { return c.id; }); // seulement les chantiers de son service
  var v = Rapports.valider(req, Dates.today(), niv, ids); if (v.erreur) throw new Error(v.erreur);
  var r = v.rapport; var id = Rapports.cle(r.date, r.chantier, u.email);
  var maintenant = new Date().toISOString();
  var ancien = Store.table('Rapports').filter(function (x) { return String(x.id) === id; })[0], existe = !!ancien;
  var valeurs = { date: r.date, chantier: r.chantier, auteur_email: u.email, auteur_nom: Annuaire.nomAffichable(u.nom, u.email), service: serviceDuRapport_(u, r.chantier), effectif: r.effectif, travaux: r.travaux, lignes: JSON.stringify(r.lignes || []),
                  difficultes: r.difficultes, commentaire: r.commentaire, avancement: r.avancement, modifie_le: maintenant };
  if (req.medias !== undefined || (ancien && String(ancien.medias || '') !== '')) valeurs.medias = JSON.stringify(mediasDuRapport_(ancien ? ancien.medias : [], req.medias === undefined ? RapportMedias.listeDe(ancien && ancien.medias).map(function (m) { return m.id; }) : req.medias, u.email, r.date, r.chantier));   // pas de médias envoyés = on garde ceux déjà joints
  if (!existe) valeurs.cree_le = maintenant;
  Store.maj('Rapports', { id: id }, valeurs);
  Store.journal(existe ? 'rapport_modifie' : 'rapport_cree', u.email, id);
  return { id: id, modifie: existe };
}
/** Service rattaché au rapport : celui de l'auteur ; pour un projet d'un autre service ouvert à l'agent (Affectation du personnel), celui du chantier, pour que son chef de service le voie et le vise. */
function serviceDuRapport_(u, chantierId) {
  if (Rapports.idsSup(u).indexOf(String(chantierId).toLowerCase()) < 0) return u.service || '';
  var c = chantiersTous_().filter(function (x) { return x.id === String(chantierId).toLowerCase(); })[0];
  return (c && c.service) || u.service || '';
}
function rapportsListe_(req) {
  var u = Auth.userFromToken(req.token); var niv = niveauRapports_(u, 1);
  var auj = Dates.today();
  var du = Dates.isDate(req.du) ? req.du : Dates.addDays(auj, -6);
  var au = Dates.isDate(req.au) ? req.au : auj;
  var voitTout = Rapports.peutCorriger(u, Droits.roleCanon(u.role));   // chef de division, secrétariat, chefs de service : tous les rapports (pour les corriger) ; le visa reste limité à la portée habituelle
  var liste = Rapports.filtrer(rapportsLus_(), u, voitTout ? 3 : niv, { du: du, au: au, chantier: req.chantier || '', auteur: niv >= 2 || voitTout ? (req.auteur || '') : '', q: String(req.q || '').slice(0, 80) });
  var out = liste.slice(0, 300).map(function (r) { r.peut_viser = Rapports.peutViser(u, niv, r); r.peut_corriger = voitTout; r.le_mien = String(r.auteur_email).toLowerCase() === String(u.email).toLowerCase(); return r; });
  return { du: du, au: au, niveau: niv, rapports: out, tronque: liste.length > 300 };
}
/** Statistiques des rapports journaliers sur une période (page « Statistiques », onglet Rapports journaliers) : mêmes droits de lecture que la liste des rapports. */
function statsRapportsLire_(req) {
  var u = Auth.userFromToken(req.token), niv = niveauRapports_(u, 1), auj = Dates.today();
  if (!optionPermise_(u, 'stats.rapports')) throw Object.assign(new Error('Les statistiques des rapports ne sont pas ouvertes à votre rôle (réglage « Paramètres » du secrétariat)'), { code: 'DROITS' });
  var du = Dates.isDate(req.du) ? req.du : Dates.addDays(auj, -29), au = Dates.isDate(req.au) ? req.au : auj;
  if (du > au) throw new Error('La période est à l\'envers');
  if (Dates.diffDays(du, au) > 400) throw new Error('Période trop longue (400 jours au plus)');
  var voitTout = Rapports.peutCorriger(u, Droits.roleCanon(u.role));
  var liste = Rapports.filtrer(rapportsLus_(), u, voitTout ? 3 : niv, { du: du, au: au, chantier: req.chantier || '' });
  var chs = (voitTout || niv >= 3 ? chantiersActifs_() : Rapports.chantiersVisibles(chantiersActifs_(), u, niv)).map(function (c) { return { id: c.id, nom: Rapports.etiquette(c), service: c.service }; });
  return Rapports.statistiques(liste, chs, du, au, auj);
}
/** Corrige un rapport d'un jour passé (chef de division, secrétariat, chef de service de son service) ; l'auteur, la date et le chantier restent, la correction est tracée. */
function rapportCorriger_(req) {
  var u = Auth.userFromToken(req.token);
  var r = rapportsLus_().filter(function (x) { return x.id === String(req.id); })[0];
  if (!r) throw new Error('Rapport introuvable');
  if (!Rapports.peutCorriger(u, Droits.roleCanon(u.role))) throw Object.assign(new Error('Vous ne pouvez pas corriger ce rapport'), { code: 'DROITS' });
  var v = Rapports.corriger(req, r); if (v.erreur) throw new Error(v.erreur);
  var x = v.rapport, maintenant = new Date().toISOString();
  Store.maj('Rapports', { id: r.id }, { effectif: x.effectif, travaux: x.travaux, lignes: JSON.stringify(x.lignes || []), difficultes: x.difficultes, commentaire: x.commentaire, avancement: x.avancement,
    modifie_le: maintenant, corrige_par: Annuaire.nomAffichable(u.nom, u.email), corrige_le: maintenant });
  Store.journal('rapport_corrige', u.email, r.id + ' (avancement ' + (r.avancement === '' ? '—' : r.avancement) + ' → ' + (x.avancement === '' ? '—' : x.avancement) + ')');
  return { id: r.id };
}
function rapportViser_(req) {
  var u = Auth.userFromToken(req.token); var niv = niveauRapports_(u, 2);
  var r = rapportsLus_().filter(function (x) { return x.id === String(req.id); })[0];
  if (!r) throw new Error('Rapport introuvable');
  if (!Rapports.peutViser(u, niv, r)) throw Object.assign(new Error('Vous ne pouvez pas viser ce rapport'), { code: 'DROITS' });
  Store.maj('Rapports', { id: r.id }, { visa_par: Annuaire.nomAffichable(u.nom, u.email), visa_note: Rapports.nettoyer(req.note, 500), visa_le: new Date().toISOString() });
  Store.journal('rapport_vise', u.email, r.id);
  return {};
}
/** Chantiers (tous, actifs ou non) pour la page d'administration du niveau 3. */
function rapportsChantiersAdmin_(req) {
  var u = Auth.userFromToken(req.token); niveauRapports_(u, 3);
  return { chantiers: chantiersTous_() };
}
/** Service et état d'un chantier (niveau 3). */
function rapportsChantierMaj_(req) {
  var u = Auth.userFromToken(req.token); niveauRapports_(u, 3);
  var id = String(req.id || '').toLowerCase(), c = chantiersTous_().filter(function (x) { return x.id === id; })[0];
  if (!c) throw new Error('Chantier inconnu');
  var v = {};
  if (req.service !== undefined) v.service = Rapports.nettoyer(req.service, 60);
  if (req.actif !== undefined) v.actif = req.actif ? 1 : 0;
  if (req.fiche !== undefined) {
    var f = Rapports.nettoyer(req.fiche, 500);
    if (f && !/^https:\/\//i.test(f)) throw new Error('Le lien de la fiche doit commencer par https://');
    v.fiche = f;
  }
  if (req.suivi !== undefined) {
    if (['', 'forage', 'terrassement', 'electricite'].indexOf(String(req.suivi)) < 0) throw new Error('Suivi inconnu');
    v.suivi = String(req.suivi);
  }
  if (!Object.keys(v).length) return {};
  Store.maj('Chantiers', { id: id }, v); Store.journal('chantier_maj', u.email, id + ' ' + JSON.stringify(v));
  return {};
}
var CHANTIERS_ROUTINE_ = [['routine-electromecanique', 'Travaux de routine — Électromécanique', 'Électromécanique'], ['routine-entretien', 'Travaux de routine — Entretien', 'Travaux Entretien']];
/** Synchronise les chantiers avec les contrats « en exécution » du Suivi CPM (LECTURE SEULE du CPM) ; ajoute les chantiers de routine manquants. */
function rapportsChantiersSync_(req) {
  var u = Auth.userFromToken(req.token); niveauRapports_(u, 3);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var existants = chantiersTous_(), plan = Rapports.chantiersDepuisCpm(cpmEnregistrements_(lignesSource_('cpm')), existants, Dates.today());
    plan.ajouter.forEach(function (c) { Store.maj('Chantiers', { id: c.id }, c); });
    plan.maj.forEach(function (c) { Store.maj('Chantiers', { id: c.id }, { nom: c.nom }); });
    plan.reserves.forEach(function (x) { Store.maj('Chantiers', { id: x.id }, { phase: 'reserves', ouvert_jusqu: x.jusqu }); });
    plan.reactiver.forEach(function (id) { Store.maj('Chantiers', { id: id }, { actif: 1, phase: '', ouvert_jusqu: '' }); });
    var routines = 0;
    CHANTIERS_ROUTINE_.forEach(function (r) { if (!existants.some(function (c) { return c.id === r[0]; })) { Store.maj('Chantiers', { id: r[0] }, { id: r[0], nom: r[1], service: r[2], actif: 1, source: 'manuel', contrat: '', entreprise: '' }); routines += 1; } });
    Store.journal('chantiers_sync', u.email, plan.ajouter.length + ' ajoutés, ' + plan.maj.length + ' renommés, ' + plan.reserves.length + ' en levée des réserves, ' + plan.reactiver.length + ' réactivés, ' + routines + ' routine(s)');
    return { ajoutes: plan.ajouter.length, renommes: plan.maj.length, desactives: plan.reserves.length, reactives: plan.reactiver.length, routines: routines, total: chantiersTous_().filter(function (c) { return c.actif; }).length };
  } finally { lock.releaseLock(); }
}
/** Pages Avancement et Suivi chantier : un élément par chantier actif ayant un contrat (voir Rapports.tableau). Lecture : pilotage ou module rapports. */
function chantiersTableau_(req) {
  var u = Auth.userFromToken(req.token);
  var a = acces_(u);
  if ((a.pilotage || 0) < 1 && (a.rapports || 0) < 1) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  return { auj: Dates.today(), chantiers: Rapports.tableau(chantiersActifs_(), cpmEnregistrements_(lignesSource_('cpm')), rapportsLus_(), Dates.today()) };
}
function rapportsSynthese_(req) {
  var u = Auth.userFromToken(req.token); niveauRapports_(u, 3);
  var auj = Dates.today(); var date = Dates.isDate(req.date) ? req.date : auj;
  return Rapports.synthese(chantiersActifs_(), rapportsLus_(), date);
}

/**
 * Rapport journalier CONSOLIDÉ : un seul par jour, enregistré (onglet « RapportsConsolides ») à partir de la synthèse du jour (niveau 3).
 * Le régénérer écrase la version précédente (la version s'incrémente) ; il reste consultable à tout moment, comme les rapports de chantier.
 */
var CONSOLIDES_ENTETES_ = ['date', 'version', 'genere_par', 'genere_le', 'nb_chantiers', 'nb_rapports', 'p1', 'p2', 'p3', 'p4'];
var CONSOLIDE_MORCEAU_ = 45000;
function consolidesLignes_() {
  var v = cpmFeuille_('RapportsConsolides', CONSOLIDES_ENTETES_).getDataRange().getValues(), h = v[0].map(String), out = [];
  for (var i = 1; i < v.length; i += 1) { if (!v[i][0]) continue; var o = { ligne: i + 1 }; h.forEach(function (c, k) { o[c] = v[i][k]; });
    o.date = jour_(o.date); if (o.genere_le instanceof Date) o.genere_le = o.genere_le.toISOString();   // Sheets a pu convertir le texte en date : on le remet en AAAA-MM-JJ
    if (o.date) out.push(o); }
  return out;   // une date peut avoir plusieurs lignes si un doublon a été créé par erreur : supprimer et lister gardent la dernière
}
function consolideDe_(o) {
  var texte = [o.p1, o.p2, o.p3, o.p4].map(function (x) { return String(x || ''); }).join('');
  var donnees = null; try { donnees = JSON.parse(texte); } catch (e) { donnees = null; }
  return { date: String(o.date), version: Number(o.version) || 1, genere_par: String(o.genere_par), genere_le: String(o.genere_le), nb_chantiers: Number(o.nb_chantiers) || 0, nb_rapports: Number(o.nb_rapports) || 0, donnees: donnees };
}
function rapportsConsolideGenerer_(req) {
  var u = Auth.userFromToken(req.token); niveauRapports_(u, 3);
  var auj = Dates.today(), date = Dates.isDate(req.date) ? req.date : auj;
  if (date > auj) throw new Error('La date ne peut pas être dans le futur');
  return consolideGenererCore_(date, Annuaire.nomAffichable(u.nom, u.email), u.email);
}
/** Enregistre (ou écrase) le consolidé d'un jour. Utilisée par le bouton et par l'envoi automatique du soir. */
function consolideGenererCore_(date, parNom, parEmail) {
  var s = Rapports.synthese(chantiersActifs_(), rapportsLus_(), date);
  var nbR = s.chantiers.reduce(function (n, c) { return n + c.rapports.length; }, 0);
  if (typeof invSituation_ === 'function') { var inv = invSituation_(date); if (inv) s.inventaire = inv; }   // point de situation de l'inventaire en cours (léger)
  if (!nbR) throw new Error('Aucun rapport de chantier ce jour-là : rien à consolider.');
  var texte = JSON.stringify(s);
  if (texte.length > CONSOLIDE_MORCEAU_ * 4) throw new Error('Rapport consolidé trop volumineux pour être enregistré.');
  var p = ['', '', '', '']; for (var k = 0; k < 4; k += 1) p[k] = texte.slice(k * CONSOLIDE_MORCEAU_, (k + 1) * CONSOLIDE_MORCEAU_);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = cpmFeuille_('RapportsConsolides', CONSOLIDES_ENTETES_), ex = consolidesLignes_().filter(function (o) { return String(o.date) === date; }).pop();
    var version = ex ? (Number(ex.version) || 1) + 1 : 1, maintenant = new Date().toISOString();
    var ligne = [date, version, parNom, maintenant, s.chantiers.length, nbR, p[0], p[1], p[2], p[3]];
    var ligneCible = ex ? ex.ligne : sh.getLastRow() + 1;
    if (ex) {   // un doublon créé par erreur pour ce jour est absorbé : une seule ligne par date, écrasée à chaque génération
      consolidesLignes_().filter(function (o) { return o.date === date && o.ligne !== ex.ligne; }).map(function (o) { return o.ligne; }).sort(function (x, y) { return y - x; })
        .forEach(function (n) { sh.deleteRow(n); if (n < ligneCible) ligneCible -= 1; });
    }
    var cible = sh.getRange(ligneCible, 1, 1, ligne.length); cible.setNumberFormat('@'); cible.setValues([ligne]);   // texte brut : la date reste « AAAA-MM-JJ »
    Store.journal(ex ? 'consolide_regenere' : 'consolide_cree', parEmail, date + ' v' + version);
    return { consolide: consolideDe_({ date: date, version: version, genere_par: ligne[2], genere_le: maintenant, nb_chantiers: ligne[4], nb_rapports: nbR, p1: p[0], p2: p[1], p3: p[2], p4: p[3] }), remplace: !!ex };
  } finally { lock.releaseLock(); }
}
/** Génération, aperçu, envoi et réglage automatique du consolidé : réservés au rôle secrétariat (décision du propriétaire). */
function niveauConsolide_(u) {
  var n = niveauRapports_(u, 3);
  if (!optionPermise_(u, 'rapports.envoi_consolide')) throw Object.assign(new Error('L\'envoi du consolidé n\'est pas ouvert à votre rôle (réglage « Paramètres » du secrétariat)'), { code: 'DROITS' });
  return n;
}
/** Envoie par e-mail le consolidé enregistré d'un jour aux groupes choisis. Jamais appelée sans clic, ni sans l'option automatique cochée. */
function consolideEnvoyerCore_(date, groupes, parEmail, personnes, toute, copies, rolesService) {
  var c = consolidesLignes_().filter(function (o) { return String(o.date) === date; }).pop();
  var cons = c ? consolideDe_(c) : null;
  if (!cons || !cons.donnees) throw new Error('Aucun consolidé enregistré pour le ' + date + ' : générez-le d\'abord.');
  var destObjs = consoDestinatairesTous_(groupes, personnes, toute), dest = destObjs.map(function (b) { return b.email; }), noms = {}, liste = [], exclus = [];
  destObjs.forEach(function (b) { noms[String(b.email).toLowerCase()] = b.nom; liste.push({ email: b.email, nom: b.nom, type: 'consolidé complet' }); });
  var copiesActives = !!copies;   // le tableau Paramètres › Rapport journalier décide seul : un rôle réglé « Rapport de son service » reçoit sa copie (plus d'autre interrupteur)
  if (!dest.length && !copiesActives) throw new Error('Aucun destinataire pour ce choix (voir le tableau dans Paramètres › Rapport journalier).');
  var quand = ''; try { quand = Utilities.formatDate(new Date(cons.genere_le), 'Africa/Algiers', 'dd/MM/yyyy HH:mm'); } catch (e) { quand = ''; }
  var meta = { genere_par: cons.genere_par, genere_le: quand }, mm = { plan: { cid: {} }, blobs: {}, data: {}, liens: {} };
  try { mm = mediasPourMail_(cons.donnees, parEmail); } catch (e) { Logger.log('Médias du consolidé : ' + e.message); }   // sans l'autorisation Drive, le consolidé part sans images
  var lien = function (id) { return mm.liens[id] || null; };
  /** Message et PDF d'une synthèse (complète ou restreinte à quelques chantiers) ; les images inutiles ne sont pas jointes. */
  function rendu(donnees) {
    var m = Rapports.consolideMail(donnees, cons.version, meta, { photo: function (id) { return mm.plan.cid[id] ? 'cid:' + mm.plan.cid[id] : ''; }, lien: lien }), pieces = [], blobs = {};
    (donnees.chantiers || []).forEach(function (ch) { (ch.rapports || []).forEach(function (r) { (r.medias || []).forEach(function (x) { var k = mm.plan.cid[x.id]; if (k && mm.blobs[k]) blobs[k] = mm.blobs[k]; }); }); });
    try { var mp = Rapports.consolideMail(donnees, cons.version, meta, { photo: function (id) { return mm.data[id] || ''; }, lien: lien, pdf: true });
      pieces.push(Utilities.newBlob('<html><head><meta charset="utf-8"></head><body>' + mp.html + '</body></html>', 'text/html', 'consolide.html').getAs('application/pdf').setName('Rapport-consolide-' + date + '.pdf')); } catch (e) { /* le corps du message contient déjà tout le détail */ }
    return { m: m, pieces: pieces, blobs: blobs };
  }
  var nbOk = 0, echecs = [];
  // Encadré « Activité du secrétariat » (et point de situation de l'inventaire en cours, déjà dans le consolidé) : dans TOUS les envois, consolidé complet comme copies par service
  var activite = null; try { activite = typeof secretariatActivite_ === 'function' ? secretariatActivite_(date) : null; } catch (ea) { activite = null; }
  if (dest.length) {
    var destSec = activite ? dest.slice() : [], destAutres = dest.filter(function (e) { return destSec.indexOf(e) < 0; });
    if (destSec.length) { var avecSec = rendu(Object.assign({}, cons.donnees, { secretariat: activite })); var rs0 = Rapports.envoyerParPaquets(destSec, 50, function (lot) { Mail.envoyer({ to: lot.join(','), name: 'Division Infrastructure RNS', subject: avecSec.m.sujet, htmlBody: avecSec.m.html, inlineImages: avecSec.blobs, attachments: avecSec.pieces }); }); nbOk += rs0.ok; echecs = echecs.concat(rs0.echecs); }
    var tout = destAutres.length ? rendu(cons.donnees) : null;
    if (destAutres.length) {   // paquets de 50 ; « toute la division » : en copie cachée (les adresses ne sont pas exposées entre destinataires). Une adresse refusée n'empêche jamais les autres.
      var rs1 = Rapports.envoyerParPaquets(destAutres, 50, function (lot) { Mail.envoyer(toute ? { to: parEmail, bcc: lot.join(','), name: 'Division Infrastructure RNS', subject: tout.m.sujet, htmlBody: tout.m.html, inlineImages: tout.blobs, attachments: tout.pieces } : { to: lot.join(','), name: 'Division Infrastructure RNS', subject: tout.m.sujet, htmlBody: tout.m.html, inlineImages: tout.blobs, attachments: tout.pieces }); });
      nbOk += rs1.ok; echecs = echecs.concat(rs1.echecs);
    }
    Store.journal('consolide_envoye', parEmail, date + ' v' + cons.version + ' → ' + dest.length + ' destinataire(s)' + (toute ? ' [TOUTE LA DIVISION]' : ''));
  }
  var nbCopies = 0;
  if (copiesActives) {
    try {
      var groupesCopie = Rapports.copiesAgents(cons.donnees, Store.table('Utilisateurs'), visavisCarte_(), dest, Array.isArray(rolesService) ? rolesService : rapportRegles_().service), total = groupesCopie.reduce(function (n, g) { return n + g.emails.length; }, 0), manque = 0;
      var nomDe = {}; Store.table('Utilisateurs').forEach(function (x) { var k = String(x.email_contact || x.email).toLowerCase(); nomDe[k] = Annuaire.nomAffichable(x.nom, x.email); });
      groupesCopie.forEach(function (g) { g.emails.forEach(function (e) { liste.push({ email: e, nom: nomDe[String(e).toLowerCase()] || e, type: 'rapport de son service' }); }); });
      try { exclus = Rapports.copiesExclus(cons.donnees, Store.table('Utilisateurs'), dest, Array.isArray(rolesService) ? rolesService : rapportRegles_().service); } catch (e0) { exclus = []; }
      groupesCopie.forEach(function (g) {
        try {   // un groupe qui échoue (rendu, adresse refusée) ne prive jamais les groupes suivants
          var restant = MailApp.getRemainingDailyQuota() - 3;   // on garde une petite réserve pour les envois manuels
          var cibles = g.emails.slice(0, Math.max(0, restant)); manque += g.emails.length - cibles.length; if (!cibles.length) return;
          var sub = { date: cons.donnees.date, chantiers: cons.donnees.chantiers.filter(function (ch) { return g.chantiers.indexOf(ch.id) >= 0; }), inventaire: cons.donnees.inventaire, secretariat: activite };
          if (!sub.chantiers.length && !sub.inventaire && !sub.secretariat) return;   // rien à montrer (ni rapport, ni activité du secrétariat, ni inventaire) : pas de message vide
          var r = rendu(sub);
          var rc = Rapports.envoyerParPaquets(cibles, 40, function (lot) { var corps = { name: 'Division Infrastructure RNS', subject: 'Votre rapport journalier — ' + r.m.sujet.replace(/^Rapport journalier consolidé — /, ''), htmlBody: r.m.html, inlineImages: r.blobs, attachments: r.pieces }, tete = parametreAdresses_('rapports.boites_secretariat')[0];   // pas de Session.getEffectiveUser (autorisation « userinfo.email » absente du manifeste) : la boîte du secrétariat sert de destinataire visible, les agents sont en copie cachée
            if (tete) { corps.to = tete.email; corps.bcc = lot.join(','); } else { corps.to = lot[0]; if (lot.length > 1) corps.bcc = lot.slice(1).join(','); }
            Mail.envoyer(corps); });
          nbCopies += rc.ok; echecs = echecs.concat(rc.echecs);
        } catch (eg) { echecs.push({ email: (g.emails || []).join(' ; ').slice(0, 120), erreur: String(eg && eg.message || eg).slice(0, 100) }); }
      });
      if (manque) Store.journal('consolide_copies_echec', parEmail, 'quota d\'e-mails insuffisant : ' + manque + ' copie(s) sur ' + total + ' non envoyée(s)');
    } catch (e) { Store.journal('consolide_copies_echec', parEmail, e.message); }
    if (nbCopies) Store.journal('consolide_copies', parEmail, date + ' → ' + nbCopies + ' copie(s) : rapport de leur service (ou de ce qu\'ils ont écrit)');
  }
  if (echecs.length) Store.journal('consolide_adresses_refusees', parEmail, date + ' : ' + echecs.length + ' non envoyé(s) — ' + echecs.slice(0, 8).map(function (x) { return x.email + ' (' + x.erreur + ')'; }).join(' ; '));
  var refuses = {}; echecs.forEach(function (x) { String(x.email).split(' ; ').forEach(function (e) { refuses[e.toLowerCase()] = x.erreur; }); });
  liste = liste.filter(function (x) { return !refuses[String(x.email).toLowerCase()]; });
  var quota = -1; try { quota = MailApp.getRemainingDailyQuota(); } catch (eq) { /* illisible */ }
  var raison = (dest.length + nbCopies) ? '' : (!dest.length && !copiesActives ? 'Aucun destinataire pour ce choix (voir le tableau).' : !dest.length && !(rolesService || []).length ? 'Aucun destinataire pour ce choix (voir le tableau).' : 'Personne n\'a de rapport à recevoir ce jour-là (aucun rapport dans leur service, ou service non renseigné dans leur compte).');
  Store.journal('consolide_resultat', parEmail, date + ' : ' + (dest.length) + ' complet, ' + nbCopies + ' copie(s), ' + echecs.length + ' refusé(s), quota restant ' + quota + (raison ? ' — ' + raison : ''));
  return { destinataires: dest.length, copies: nbCopies, version: cons.version, echecs: echecs.length, refuses: echecs.slice(0, 20), liste: liste.slice(0, 200), exclus: exclus.slice(0, 40), quota: quota, raison: raison, date: date };
}
/** Personnes (comptes actifs avec e-mail : secrétariat, chefs de service, chef de division) proposées à cocher en plus des boîtes. */
function consoPersonnesListe_() {
  var lib = { secretariat: 'Secrétariat', chef_service: 'Chef de service', interim_chef_service: 'Chef de service (intérim)', chef_division: 'Chef de division' };
  return Rapports.destinatairesDetail(Store.table('Utilisateurs'), { secretariat: true, chef_service: true, chef_division: true }).map(function (d) {
    return { nom: Annuaire.nomAffichable(d.nom, d.email), email: d.email, role: lib[d.role] || d.role, service: d.service };
  });
}
function personnesNettoyees_(l) { var o = [], vus = {}; (Array.isArray(l) ? l : []).forEach(function (e) { e = String(e || '').toLowerCase().trim(); if (e && e.length <= 120 && !vus[e]) { vus[e] = 1; o.push(e); } }); return o.slice(0, 60); }
/**
 * Destinataires du consolidé COMPLET : boîtes des rôles « boîtes » (secrétariat, chef de division, chefs de service) cochés « Consolidé complet » dans Paramètres › Rapport journalier,
 * comptes (adresse du compte) des autres rôles réglés « Consolidé complet », adresses supplémentaires du réglage, et — envoi manuel exceptionnel — toute la division.
 * groupes = { secretariat, chef_service, chef_division, comptes: [rôles] } (voir Rapports.groupesDepuisMatrice) ; personnes = adresses supplémentaires déjà validées.
 */
function consoDestinatairesTous_(groupes, personnes, toute) {
  var out = Rapports.boitesDestinataires(groupes, boitesParametrees_()), vus = {}; out.forEach(function (b) { vus[b.email] = 1; });
  var LIB_G = { chef_atelier: 'Chef d\'atelier', cadre_sup: 'Cadre supérieur', cpm: 'Cellule Passation de marché', ordonnateur: 'Ordonnateur', interim_chef_service: 'Chef de service (intérim)', ingenieur: 'Ingénieur', dessinateur: 'Dessinateur', conducteur: 'Conducteur des travaux', agent: 'Agent', stagiaire: 'Stagiaire', dsp: 'DSP' };
  if (groupes && groupes.comptes && groupes.comptes.length) Rapports.destinatairesDetail(Store.table('Utilisateurs'), { roles: groupes.comptes }).forEach(function (d) { if (!vus[d.email]) { vus[d.email] = 1; out.push({ nom: Annuaire.nomAffichable(d.nom, d.email), email: d.email, role: d.role, libelle: LIB_G[d.role] || d.role, service: d.service }); } });
  if (toute) Rapports.tousLesComptes(Store.table('Utilisateurs')).forEach(function (d) { if (!vus[d.email]) { vus[d.email] = 1; out.push({ nom: Annuaire.nomAffichable(d.nom, d.email), email: d.email, role: d.role, libelle: d.role + (d.service ? ', ' + d.service : '') }); } });
  personnesNettoyees_(personnes).forEach(function (e) { if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !vus[e]) { vus[e] = 1; out.push({ nom: e, email: e, role: 'supplémentaire', libelle: 'Adresse supplémentaire (Paramètres)' }); } });
  return out;
}
/** Règles d'envoi en vigueur (Paramètres › Rapport journalier) : groupes de destinataires du consolidé complet, rôles qui reçoivent le rapport de leur service, adresses supplémentaires. */
function rapportRegles_(roles) {
  var d = Rapports.groupesDepuisMatrice(rapportMatrice_()), g = d.groupes, service = d.service, extra = parametreAdresses_('rapport_envoi.extra').map(function (a) { return String(a.email).toLowerCase(); });
  if (Array.isArray(roles) && roles.length) {   // un ou plusieurs rôles seulement (envoi manuel ou aperçu « par rôle ») : les adresses supplémentaires ne sont jointes que pour « extra »
    var r = roles.map(String), dans = function (x) { return r.indexOf(x) >= 0; };
    g = { secretariat: g.secretariat && dans('secretariat'), chef_division: g.chef_division && dans('chef_division'), chef_service: g.chef_service && dans('chef_service'), comptes: g.comptes.filter(dans) };
    service = service.filter(dans); extra = dans('extra') ? extra : [];
  }
  return { groupes: g, service: service, extra: extra };
}
/** Migration unique : l'ancienne configuration de l'envoi automatique (propriété CONSO_AUTO : actif, heure, personnes) est reprise dans Paramètres sans jamais écraser une valeur déjà enregistrée. */
function rapportEnvoiMigrer_() {
  var props = PropertiesService.getScriptProperties(); if (props.getProperty('RAPPORT_ENVOI_MIGRE_V1') === '1') return;
  try {
    var c = JSON.parse(props.getProperty('CONSO_AUTO') || '{}');
    if (c.actif) parametreEcrireSiAbsent_('rapport_envoi.actif', 'oui', 'migration');
    if (Number(c.heure) >= 0 && Number(c.heure) <= 23) parametreEcrireSiAbsent_('rapport_envoi.heure', String(Math.floor(Number(c.heure))), 'migration');
    var extra = personnesNettoyees_(c.personnes); if (extra.length) parametreEcrireSiAbsent_('rapport_envoi.extra', extra.join('\n'), 'migration');
    props.setProperty('RAPPORT_ENVOI_MIGRE_V1', '1');
  } catch (e) { /* on réessaiera à la prochaine lecture */ }
}
/** Boîtes des groupes d'envoi du consolidé, telles que réglées dans la page Paramètres (valeurs d'origine si rien n'est enregistré). */
function boitesParametrees_() {
  return { secretariat: parametreAdresses_('rapports.boites_secretariat'), chef_service: parametreAdresses_('rapports.boites_chef_service'), chef_division: parametreAdresses_('rapports.boites_chef_division') };
}
function toutDivisionPermise_(u) { if (!optionPermise_(u, 'rapports.toute_division')) throw Object.assign(new Error('L\'envoi à toute la division n\'est pas ouvert à votre rôle (réglage « Paramètres » du secrétariat)'), { code: 'DROITS' }); }
function consoPersonnes_(req) { var u = Auth.userFromToken(req.token); niveauConsolide_(u); return { personnes: consoPersonnesListe_() }; }
/** Qui recevrait le consolidé avec les groupes cochés (aperçu, rien n'est envoyé). */
function consoDestinataires_(req) {
  var u = Auth.userFromToken(req.token); niveauConsolide_(u);
  if (req.toute_division === true) toutDivisionPermise_(u);
  var regles = rapportRegles_(req.roles), l = consoDestinatairesTous_(regles.groupes, regles.extra, req.toute_division === true).map(function (b) { return { nom: b.nom, email: b.email, role: b.libelle }; });
  // copies du soir (envoi automatique) : agents qui ont rapporté ce jour-là et leurs vis-à-vis de travail, d'après les rapports actuels
  var date = Dates.isDate(req.date) ? req.date : Dates.today(), actives = true, copies = [], exclus = [];
  if (actives) { try { copies = Rapports.copiesListe(Rapports.synthese(chantiersActifs_(), rapportsLus_(), date), Store.table('Utilisateurs'), visavisCarte_(), l.map(function (x) { return x.email; }), regles.service).map(function (x) { return { nom: Annuaire.nomAffichable(x.nom, x.email), email: x.email, role: x.roles.join(' + '), chantiers: x.chantiers }; }); } catch (e) { copies = []; } }
  try { exclus = Rapports.copiesExclus(Rapports.synthese(chantiersActifs_(), rapportsLus_(), date), Store.table('Utilisateurs'), l.map(function (x) { return x.email; }), regles.service); } catch (e) { exclus = []; }
  return { destinataires: l, copies: copies, copies_actives: actives, exclus: exclus, date: date };
}
function rapportsConsolideEnvoyer_(req) {
  var u = Auth.userFromToken(req.token); niveauConsolide_(u);
  var date = Dates.isDate(req.date) ? String(req.date) : Dates.today(); if (!Dates.isDate(date)) throw new Error('Date invalide');
  if (req.toute_division === true) toutDivisionPermise_(u);
  var regles = rapportRegles_(req.roles);
  if (req.generer === true) consolideGenererCore_(date, Annuaire.nomAffichable(u.nom, u.email), u.email);   // depuis Paramètres : le consolidé du jour est régénéré avec les derniers rapports, puis envoyé
  Store.journal('consolide_envoi_manuel', u.email, date + ' → ' + (Array.isArray(req.roles) && req.roles.length ? req.roles.join(', ') : 'tous les rôles du tableau') + (req.copies === true ? ' + copies par service' : ''));
  return consolideEnvoyerCore_(date, regles.groupes, u.email, regles.extra, req.toute_division === true, req.copies === true, regles.service);
}
// ----- Envoi automatique du soir (option cochée dans Rapports journaliers ; désactivée par défaut)
function consoAutoConfig_() {
  rapportEnvoiMigrer_();
  var c = {}; try { c = JSON.parse(PropertiesService.getScriptProperties().getProperty('CONSO_AUTO') || '{}'); } catch (e) { c = {}; }
  var h = Number(parametre_('rapport_envoi.heure')), regles = rapportRegles_();
  return { actif: parametre_('rapport_envoi.actif') === 'oui', heure: h >= 0 && h <= 23 && Math.floor(h) === h ? h : 20, groupes: regles.groupes, service: regles.service, dernier: String(c.dernier || ''), essai: String(c.essai || ''), erreur: String(c.erreur || ''), personnes: regles.extra };
}
function consoAutoEnregistrer_(c) { var p = PropertiesService.getScriptProperties(), o = {}; try { o = JSON.parse(p.getProperty('CONSO_AUTO') || '{}'); } catch (e) { o = {}; } o.dernier = c.dernier; o.essai = c.essai; o.erreur = c.erreur; p.setProperty('CONSO_AUTO', JSON.stringify(o)); }   // seuls le dernier envoi et l'état sont gardés ici : le réglage est dans Paramètres
/** Le déclencheur du soir doit exister (toutes les 15 minutes) tant que l'envoi automatique est coché ; recréé s'il a disparu ou s'il date de l'ancienne version (toutes les heures). */
function consoAutoAssurerDeclencheur_(force) {
  var cache = CacheService.getScriptCache(); if (!force && cache.get('CONSO_TRIG_OK')) return false;   // vérifié il y a moins d'une demi-heure
  var props = PropertiesService.getScriptProperties(), c = consoAutoConfig_(), presentes = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'consoAutoTick'; });
  if (!c.actif) { presentes.forEach(function (t) { ScriptApp.deleteTrigger(t); }); cache.put('CONSO_TRIG_OK', '1', 1800); return false; }
  if (presentes.length === 1 && props.getProperty('CONSO_TRIG_V2') === '1') { cache.put('CONSO_TRIG_OK', '1', 1800); return false; }
  presentes.forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('consoAutoTick').timeBased().everyMinutes(15).create(); props.setProperty('CONSO_TRIG_V2', '1'); cache.put('CONSO_TRIG_OK', '1', 1800);
  return true;
}
function consoAutoLire_(req) {
  var u = Auth.userFromToken(req.token); niveauConsolide_(u);
  try { if (consoAutoAssurerDeclencheur_(true)) Store.journal('consolide_auto_declencheur', u.email, 'déclencheur recréé'); } catch (e) { /* lecture seule si l'autorisation manque */ }
  return consoAutoConfig_();
}
function consoAutoMaj_(req) { throw new Error('Ce réglage se trouve maintenant dans Paramètres › Rapport journalier (secrétariat).'); }
/** Déclencheur (toutes les 15 min) : à partir de l'heure réglée, une seule fois par jour, génère (écrase) le consolidé du jour et l'envoie. Sans rapport ce jour-là, rien n'est envoyé. Chaque échec est noté (journal + réglage affiché dans Rapports journaliers). */
function consoAutoTick() {
  if (typeof pauseActive_ === 'function' && pauseActive_()) return;   // portail en pause : aucun envoi automatique
  var c = consoAutoConfig_(); if (!c.actif) return;
  var auj = Dates.today(), heure = Number(Utilities.formatDate(new Date(), 'Africa/Algiers', 'H'));
  if (heure < c.heure || c.dernier === auj) return;
  var maintenant = Utilities.formatDate(new Date(), 'Africa/Algiers', 'yyyy-MM-dd HH:mm');
  var r; try { r = consolideGenererCore_(auj, 'Envoi automatique', ''); } catch (e) { c.essai = maintenant; c.erreur = 'Génération : ' + e.message; consoAutoEnregistrer_(c); Store.journal('consolide_auto_echec', 'auto', c.erreur); return; }
  try { consolideEnvoyerCore_(auj, c.groupes, 'auto', c.personnes, false, true); } catch (e2) { c.essai = maintenant; c.erreur = 'Envoi : ' + e2.message; consoAutoEnregistrer_(c); Store.journal('consolide_auto_echec', 'auto', c.erreur); return; }
  c.dernier = auj; c.essai = maintenant; c.erreur = ''; consoAutoEnregistrer_(c);
}
function rapportsConsolideLire_(req) {
  var u = Auth.userFromToken(req.token); niveauRapports_(u, 3);
  var date = String(req.date || ''); if (!Dates.isDate(date)) throw new Error('Date invalide');
  var ex = consolidesLignes_().filter(function (o) { return String(o.date) === date; }).pop();
  return { consolide: ex ? consolideDe_(ex) : null };
}
function rapportsConsolidesListe_(req) {
  var u = Auth.userFromToken(req.token); niveauRapports_(u, 3);
  var vus = {};
  var l = consolidesLignes_().filter(function (o) { var d = o.date; vus[d] = o; return true; }).filter(function (o) { return vus[o.date] === o; }).map(function (o) { return { date: String(o.date), version: Number(o.version) || 1, genere_par: String(o.genere_par), genere_le: String(o.genere_le), nb_chantiers: Number(o.nb_chantiers) || 0, nb_rapports: Number(o.nb_rapports) || 0 }; });
  l.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  return { consolides: l.slice(0, 90) };
}

/**
 * L'agent complète lui-même sa fiche (matricule, matricule SAP, NIN). Une valeur DÉJÀ renseignée n'est jamais écrasée :
 * pour la corriger, il passe par le secrétariat. Le NIN n'est jamais renvoyé en entier ni écrit dans le journal.
 */
function profilEnregistrer_(req) {
  var u = Auth.userFromToken(req.token);
  var regles = { matricule: /^[A-Za-z0-9\-]{3,15}$/, sap: /^[A-Za-z0-9\-]{3,15}$/, nin: /^\d{18}$/ };
  var noms = { matricule: 'Matricule', sap: 'Matricule SAP', nin: 'NIN (18 chiffres)' };
  var champs = {}, faits = [];
  Object.keys(regles).forEach(function (k) {
    var v = String(req[k] == null ? '' : req[k]).replace(/\s+/g, '');
    if (!v) return;
    if (String(u[k] || '').trim()) return; // déjà renseigné : on ne touche pas
    if (!regles[k].test(v)) throw new Error(noms[k] + ' : format invalide.');
    champs[k] = v; faits.push(k);
  });
  if (!faits.length) throw new Error('Rien à enregistrer : ces champs sont déjà renseignés (pour les corriger, contactez le secrétariat).');
  Store.maj('Utilisateurs', { email: u.email }, champs);
  Store.journal('profil', u.email, 'champs renseignés : ' + faits.join(', '));
  var versOrga = {}; faits.forEach(function (k) { versOrga[k] = champs[k]; });
  try { var n = ecrireDansBddorga_(u.email, versOrga); Store.journal('profil_bddorga', u.email, n + ' cellule(s) écrite(s) dans BDDORGA'); }
  catch (err) { Store.journal('profil_bddorga_echec', u.email, String(err.message || err)); } // l'agent n'est pas bloqué : la valeur est déjà dans la passerelle
  return { user: pubUser_(Store.utilisateur(u.email)) };
}

// ----- Organisation du menu (catégories et ordre des applications) : réservée au rôle secrétariat ; ne change aucun droit, seulement le rangement affiché (barre latérale ET cartes de l'accueil)
var RUBRIQUES_ENTETES_ = ['id', 'titre', 'icone', 'ordre'];
/** Catégories choisies par le secrétariat, dans l'ordre : [{ id, titre, icone }] ; vide tant que rien n'a été organisé (le portail utilise alors ses catégories d'origine). */
function orgRubriques_() {
  try {
    return Store.table('Rubriques').filter(function (x) { return x.id && x.titre; })
      .sort(function (a, b) { return (Number(a.ordre) || 0) - (Number(b.ordre) || 0); })
      .map(function (x) { return { id: String(x.id), titre: String(x.titre), icone: String(x.icone || '📁') }; });
  } catch (e) { return []; }   // onglet pas encore créé
}
/** Rôle secrétariat, ou plein pouvoir (module Sécurité niveau 3 : gestion des privilèges). */
function peutOrganiser_(u) { return Droits.roleCanon(u.role) === 'secretariat' || (acces_(u).securite || 0) >= 3; }
function menuOrgSecretariat_(req) {
  var u = Auth.userFromToken(req.token);
  if (!peutOrganiser_(u)) throw Object.assign(new Error('L\'organisation du menu est réservée au secrétariat'), { code: 'DROITS' });
  return u;
}
function menuOrgLire_(req) {
  menuOrgSecretariat_(req); assurerColonnes_('Applications', ['rubrique', 'ordre', 'actif', 'vision', 'nom']);
  var mods = {}; Store.table('Modules').forEach(function (m) { mods[String(m.id).toLowerCase()] = m.titre; });
  var niveaux = Object.keys(Droits.RANGS).sort(function (x, y) { return Droits.RANGS[x] - Droits.RANGS[y]; }).map(function (id) { return { id: id, rang: Droits.RANGS[id], nom: Droits.LIBELLES_RANGS[id] || id }; });
  return { niveaux: niveaux, rangs: Droits.RANGS, rubriques: orgRubriques_(), apps: Store.table('Applications').filter(function (x) { return x.titre; }).map(function (x) {
    return { module: x.module, module_titre: mods[String(x.module).toLowerCase()] || x.module, titre: x.titre, nom: String(x.nom || ''), description: x.description, emoji: x.emoji, url: x.url, rubrique: String(x.rubrique || ''), actif: String(x.actif) === '0' ? 0 : 1, vision: Droits.visionDe(x.vision), ordre: x.ordre === '' || x.ordre == null || isNaN(Number(x.ordre)) ? '' : Number(x.ordre) }; }) };
}
function menuOrgEnregistrer_(req) {
  var u = menuOrgSecretariat_(req); assurerColonnes_('Applications', ['rubrique', 'ordre', 'actif', 'vision', 'nom']);
  var cats = Array.isArray(req.rubriques) ? req.rubriques : [], apps = Array.isArray(req.apps) ? req.apps : [];
  if (cats.length > 30) throw new Error('30 catégories au plus');
  var ids = {}, propres = cats.map(function (c, i) {
    var id = String(c.id || '').toLowerCase(), titre = Rapports.nettoyer(c.titre, 40), icone = Rapports.nettoyer(c.icone, 8) || '📁';
    if (!/^[a-z0-9][a-z0-9_-]{1,29}$/.test(id)) throw new Error('Identifiant de catégorie invalide');
    if (titre.length < 2 || /^[=+@\-]/.test(titre)) throw new Error('Nom de catégorie invalide (2 caractères au moins)');
    if (ids[id]) throw new Error('Catégorie en double : ' + titre); ids[id] = 1;
    return [id, titre, icone, i + 1];
  });
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = cpmFeuille_('Rubriques', RUBRIQUES_ENTETES_);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 4).clearContent();
    if (propres.length) { var z = sh.getRange(2, 1, propres.length, 4); z.setNumberFormat('@'); z.setValues(propres.map(function (l) { return l.map(String); })); }
    var ap = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Applications'), v = ap.getDataRange().getValues(), h = v[0].map(String), iT = h.indexOf('titre'), iR = h.indexOf('rubrique'), iO = h.indexOf('ordre'), iA = h.indexOf('actif'), iV = h.indexOf('vision'), iN = h.indexOf('nom');
    if (iT < 0 || iR < 0 || iO < 0 || iA < 0 || iV < 0 || iN < 0) throw new Error('Colonnes « rubrique » / « ordre » / « actif » / « vision » introuvables dans Applications');
    var voulu = {}; apps.forEach(function (a) { var rb = String(a.rubrique || ''); if (rb && !ids[rb]) throw new Error('Une application est rangée dans une catégorie inconnue'); var nm = Rapports.nettoyer(a.nom, 60); if (nm && (nm.length < 2 || /^[=+@\-]/.test(nm))) throw new Error('Nom d\'application invalide (2 caractères au moins) : ' + nm); voulu[String(a.titre)] = { nom: nm, rubrique: rb, ordre: Number(a.ordre) || '', actif: a.actif === 0 || a.actif === '0' || a.actif === false ? 0 : 1, vision: a.vision === undefined ? undefined : Droits.visionDe(a.vision) }; });
    var colR = [], colO = [], colA = [], colV = [], colN = [], n = 0;
    for (var i = 1; i < v.length; i += 1) { var w = voulu[String(v[i][iT])]; if (w) { colR.push([w.actif ? w.rubrique : '']); colO.push([w.ordre]); colA.push([w.actif]); colV.push([w.vision === undefined ? v[i][iV] : (w.vision === null ? '' : w.vision)]); colN.push([w.nom]); n += 1; } else { colN.push([v[i][iN]]); colR.push([v[i][iR]]); colO.push([v[i][iO]]); colA.push([v[i][iA]]); colV.push([v[i][iV]]); } }
    if (v.length > 1) { ap.getRange(2, iR + 1, v.length - 1, 1).setValues(colR); ap.getRange(2, iO + 1, v.length - 1, 1).setValues(colO); ap.getRange(2, iA + 1, v.length - 1, 1).setValues(colA); ap.getRange(2, iV + 1, v.length - 1, 1).setValues(colV); ap.getRange(2, iN + 1, v.length - 1, 1).setValues(colN); }
    ['TBL_Applications', 'TBL_Rubriques'].forEach(function (k) { try { CacheService.getScriptCache().remove(k); } catch (e) { /* rien */ } });
    Store.journal('menu_organise', u.email, propres.length + ' catégories, ' + n + ' applications rangées');
    return { categories: propres.length, applications: n };
  } finally { lock.releaseLock(); }
}

/** Règles d'envoi du rapport journalier en lecture seule, pour le secrétariat, le chef de division, les cadres et les chefs de service (et intérims) : page « Règles d'envoi ». */
function rapportReglesLire_(req) {
  var u = Auth.userFromToken(req.token), rc = Droits.roleCanon(u.role);
  if (Droits.rang(rc) > Droits.rang('interim_chef_service')) throw Object.assign(new Error('Réservé aux chefs de service et au-dessus'), { code: 'DROITS' });
  var m = rapportMatrice_(), c = consoAutoConfig_();
  return { peut_modifier: rc === 'secretariat', actif: c.actif, heure: c.heure, copies: true, extra: c.personnes.length,
    roles: Parametres.ENVOI_ROLES.map(function (r) { return { role: r[0], libelle: r[1], choix: m[r[0]] || r[2], note: r[4] }; }) };
}
