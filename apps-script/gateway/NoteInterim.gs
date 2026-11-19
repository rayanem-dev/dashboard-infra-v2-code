/**
 * Note d'intérim (page note-interim.html) : application à part entière (plus un document administratif de la page Documents).
 * La personne qui part en congé établit sa note ; le secrétariat peut en établir pour tous. Le document est une copie du MODÈLE Google Docs de la division
 * (identifiant réglé dans Paramètres), dont les zones {{…}} sont remplies ; plus aucune mention « Édité par ».
 * Ensuite : ✏️ Modifier (ouvre le document Google), 🖨️ Imprimer (PDF refait au moment du clic : toute correction est prise en compte), ✉️ Envoyer au secrétariat.
 * Droits : module « interim » (1 = ses notes · 2 = toutes les notes). Jamais de prestataire. Partie PURE testée en Node (test/noteinterim.test.js), puis les actions.
 */
var NoteInterim = (function () {
  function sans(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function propre(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  /** Postes pouvant faire l'objet d'un intérim dans la division (modèles fournis par le secrétariat) : libellé du poste et code fonction SAP. */
  var POSTES = {
    division: { cle: 'division', libelle: 'CHEF DIVISION INFRASTRUCTURE', code: '4300045000', reconnaitre: /chef de? division|chef division|division infra/ },
    electromecanique: { cle: 'electromecanique', libelle: 'CHEF SERVICE ELECTROMECANIQUE', code: '4300045100', reconnaitre: /electromec|chef sce electro/ },
    entretien: { cle: 'entretien', libelle: 'CHEF SERVICE TRAVAUX ENTRETIEN', code: '4300045200', reconnaitre: /entretien/ },
    construction: { cle: 'construction', libelle: 'CHEF SERVICE CONSTRUCTION', code: '4300045300', reconnaitre: /construction/ }
  };
  function liste() { return Object.keys(POSTES).map(function (k) { return { cle: k, libelle: POSTES[k].libelle, code: POSTES[k].code }; }); }
  /** Poste le plus probable d'après une fonction ou un service (« Chef Service Construction », « CHEF SCE ELECTROMECAN N3 »…) ; '' si aucun. */
  function posteDe(texte) { var t = sans(texte); if (!/chef|sce|service|division/.test(t)) return ''; var ordre = ['electromecanique', 'entretien', 'construction', 'division']; for (var i = 0; i < ordre.length; i += 1) if (POSTES[ordre[i]].reconnaitre.test(t)) return ordre[i]; return ''; }
  var ISO = /^\d{4}-\d{2}-\d{2}$/;
  function frDate(iso) { return ISO.test(String(iso || '')) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : ''; }
  /** Contrôle et normalise la saisie. Retourne { note } ou { erreur }. */
  function valider(d, aujourdhui) {
    d = d || {}; var n = {
      poste: String(d.poste || ''), absent_nom: propre(d.absent_nom), absent_fonction: propre(d.absent_fonction), absent_structure: propre(d.absent_structure) || 'INFRASTRUCTURES',
      interim_nom: propre(d.interim_nom), interim_fonction: propre(d.interim_fonction), interim_structure: propre(d.interim_structure) || 'INFRASTRUCTURES', du: String(d.du || ''), au: String(d.au || ''), date_fait: String(d.date_fait || aujourdhui || '')
    };
    if (!POSTES[n.poste]) return { erreur: 'Choisissez le poste dont l\'intérim est assuré' };
    if (!n.absent_nom) return { erreur: 'Indiquez la personne qui part en congé' };
    if (!n.interim_nom) return { erreur: 'Indiquez la personne qui assure l\'intérim' };
    if (sans(n.absent_nom).split(' ').sort().join(' ') === sans(n.interim_nom).split(' ').sort().join(' ')) return { erreur: 'La personne qui assure l\'intérim ne peut pas être celle qui part' };
    if (!ISO.test(n.du) || !ISO.test(n.au)) return { erreur: 'Dates « Du » et « Au » : AAAA-MM-JJ' };
    if (n.au < n.du) return { erreur: 'La date « Au » doit être égale ou postérieure à la date « Du »' };
    if (!ISO.test(n.date_fait)) n.date_fait = aujourdhui || '';
    if (!n.absent_fonction) n.absent_fonction = POSTES[n.poste].libelle;
    var champs = ['absent_nom', 'absent_fonction', 'absent_structure', 'interim_nom', 'interim_fonction', 'interim_structure'];
    for (var i = 0; i < champs.length; i += 1) { if (n[champs[i]].length > 120) return { erreur: 'Texte trop long (120 caractères au plus)' }; if (/^[=+@<>]/.test(n[champs[i]])) return { erreur: 'Valeur invalide' }; }
    if (!n.interim_fonction) return { erreur: 'Indiquez la fonction de la personne qui assure l\'intérim' };
    return { note: n };
  }
  /** Zones du modèle → texte. « Édité par » = la personne qui part en congé (en majuscules, comme sur les modèles). */
  function remplacements(n) {
    var p = POSTES[n.poste];
    return { '{{ABSENT_NOM}}': n.absent_nom, '{{ABSENT_FONCTION}}': n.absent_fonction, '{{ABSENT_STRUCTURE}}': n.absent_structure, '{{INTERIM_NOM}}': n.interim_nom, '{{INTERIM_FONCTION}}': n.interim_fonction, '{{INTERIM_STRUCTURE}}': n.interim_structure,
      '{{POSTE}}': p.libelle, '{{CODE}}': p.code, '{{DU}}': frDate(n.du), '{{AU}}': frDate(n.au), '{{DATE}}': frDate(n.date_fait), '{{EDITE_PAR}}': '' };
  }
  /** « Note d'intérim HADJADJ 2026-10-15 » : nom de famille (premier mot) de la personne absente + date de début. */
  var PARTICULES = ['ben', 'bel', 'bou', 'abd', 'abdel', 'abdal', 'el', 'al', 'ait', 'ath', 'ould', 'ouled', 'ibn', 'de', 'di', 'da', 'mc'];
  /** Nom de famille : premier mot, joint au suivant s'il s'agit d'une particule (« BEN MESSAOUD Elfarouk » → « BEN MESSAOUD »). */
  function nomFamille(nom) {
    var m = propre(nom).split(' ').filter(Boolean); if (!m.length) return 'Agent';
    var n = 1; while (n < m.length - 1 && PARTICULES.indexOf(sans(m[n - 1])) >= 0) n += 1; if (n === 1 && PARTICULES.indexOf(sans(m[0])) >= 0 && m.length > 1) n = 2;
    return m.slice(0, n).join(' ');
  }
  function nomFichier(n) { var nom = nomFamille(n.absent_nom); return ("Note d'intérim " + nom.toUpperCase() + ' ' + n.du).replace(/[\\/:*?"<>|]/g, ' '); }
  /**
   * Modèle SANS zones {{…}} (le modèle d'origine de la division) : repère, ligne par ligne (texte brut des paragraphes), la valeur à remplacer après chaque libellé.
   * Retourne [{ para, debut, fin, texte }] (positions dans le texte du paragraphe ; fin exclue), à appliquer du plus loin au plus proche dans chaque paragraphe.
   * La mise en page (tabulations, espaces d'alignement) reste en place : seul le texte de la valeur est remplacé.
   */
  function planParLibelles(paragraphes, n) {
    var r = remplacements(n), edits = [], vu = { fonction: 0, structure: 0 };
    function apres(t) { var i = t.lastIndexOf('\t'), d; if (i >= 0) { d = i + 1; while (d < t.length && t.charAt(d) === ' ') d += 1; } else { var m = /:\s*/.exec(t); if (!m) return -1; d = m.index + m[0].length; } return d; }
    function fin(t) { return t.replace(/[\s\u00a0]+$/, '').length; }
    (paragraphes || []).forEach(function (t, i) {
      var l = sans(t), d, e, valeur = null;
      if (/^durant/.test(l)) valeur = r['{{ABSENT_NOM}}'];
      else if (/^fonction/.test(l)) valeur = vu.fonction++ === 0 ? r['{{ABSENT_FONCTION}}'] : r['{{INTERIM_FONCTION}}'];
      else if (/^structure/.test(l)) valeur = vu.structure++ === 0 ? r['{{ABSENT_STRUCTURE}}'] : r['{{INTERIM_STRUCTURE}}'];
      else if (/^monsieur/.test(l)) valeur = r['{{INTERIM_NOM}}'];
      else if (/^est charge/.test(l)) valeur = r['{{POSTE}}'];
      else if (/^code fonction/.test(l)) valeur = r['{{CODE}}'];
      else if (/^fait/.test(l)) { d = apres(t); if (d >= 0) edits.push({ para: i, debut: d, fin: Math.max(d, fin(t)), texte: r['{{DATE}}'] }); return; }
      else if (/^du( |$)/.test(l)) {
        var mDu = /^\s*Du\s*:\s*/i.exec(t), mAu = /\bAu\s*:\s*/i.exec(t); if (!mDu || !mAu) return;
        var finDu = t.slice(0, mAu.index).replace(/[\s\u00a0]+$/, '').length, finAu = fin(t);
        edits.push({ para: i, debut: mAu.index + mAu[0].length, fin: Math.max(finAu, mAu.index + mAu[0].length), texte: r['{{AU}}'] }, { para: i, debut: mDu[0].length, fin: Math.max(finDu, mDu[0].length), texte: r['{{DU}}'] }); return;
      }
      if (valeur === null) return;
      d = apres(t); if (d < 0) return; e = fin(t); edits.push({ para: i, debut: d, fin: Math.max(d, e), texte: valeur });
    });
    return edits;
  }
  /** Même personne ? (mots du nom dans n'importe quel ordre, accents et casse indifférents). */
  function memePersonne(a, b) { var k = function (s) { return sans(s).split(' ').filter(Boolean).sort().join(' '); }; return !!k(a) && k(a) === k(b); }
  /** Vrai si le texte d'un paragraphe est la mention « Édité par : … » du modèle (espaces insécables et casse tolérés : la lecture par RE2 de \s ne couvre pas les espaces insécables). */
  function mentionEdite(texte) { return /^[\s\u00A0\u200B]*[ÉEé]dit[ée][\s\u00A0]+par\b/i.test(String(texte == null ? '' : texte)) || /\bHAMZA[\s\u00A0]+LO?UCIF\b/i.test(String(texte == null ? '' : texte)) && /dit[ée][\s\u00A0]+par/i.test(String(texte)); }
  return { mentionEdite: mentionEdite, POSTES: POSTES, liste: liste, posteDe: posteDe, valider: valider, remplacements: remplacements, nomFichier: nomFichier, nomFamille: nomFamille, planParLibelles: planParLibelles, memePersonne: memePersonne, frDate: frDate };
})();
if (typeof module !== 'undefined') module.exports = NoteInterim;

// ---------- passerelle ----------
var NI_ENTETES_ = ['id', 'doc_id', 'pdf_id', 'nom', 'absent', 'interim', 'poste', 'du', 'au', 'cree_par_email', 'cree_par', 'cree_le'];
function niFeuille_() { return cpmFeuille_('NotesInterim', NI_ENTETES_); }
function niLignes_() {
  var v = niFeuille_().getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i += 1) if (v[i][0]) out.push({ ligne: i + 1, id: String(v[i][0]), doc_id: String(v[i][1]), pdf_id: String(v[i][2]), nom: String(v[i][3]), absent: String(v[i][4]), interim: String(v[i][5]), poste: String(v[i][6]), du: String(v[i][7]), au: String(v[i][8]), cree_par_email: String(v[i][9]).toLowerCase(), cree_par: String(v[i][10]), cree_le: String(v[i][11]) });
  return out;
}
function niUtilisateur_(req) {
  var u = Auth.userFromToken(req.token); if (badgesPortee_(u) !== null) throw Object.assign(new Error('La note d\'intérim n\'est pas ouverte aux comptes prestataires'), { code: 'DROITS' });
  var niveau = acces_(u).interim || 0; if (niveau < 1) throw Object.assign(new Error('Droits insuffisants'), { code: 'DROITS' });
  return { u: u, niveau: niveau, nom: Annuaire.nomAffichable(u.nom, u.email) };
}
/** Établir la note d'une autre personne : intérimaire de service et au-dessus (chef de service, cadre supérieur, chef de division, secrétariat). */
function niPeutPourAutrui_(c) { return ['interim_chef_service', 'chef_service', 'cadre_sup', 'chef_division', 'secretariat'].indexOf(Droits.roleCanon(c.u.role)) >= 0; }
function niMienne_(c, n) { return n.cree_par_email === String(c.u.email).toLowerCase() || NoteInterim.memePersonne(n.absent, c.nom); }
function niNote_(c, id) {
  var n = niLignes_().filter(function (x) { return x.id === String(id || ''); })[0]; if (!n) throw new Error('Note introuvable');
  if (c.niveau < 2 && !niMienne_(c, n)) throw Object.assign(new Error('Cette note ne fait pas partie de vos notes'), { code: 'DROITS' });
  return n;
}
function niPublic_(n) { return { id: n.id, nom: n.nom, absent: n.absent, interim: n.interim, poste: n.poste, du: n.du, au: n.au, cree_par: n.cree_par, cree_le: n.cree_le }; }
/** Dossier Drive « Notes d'intérim » (créé au besoin, identifiant gardé). */
function niDossier_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('NI_DOSSIER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* supprimé : on le recrée */ } }
  var d = DriveApp.createFolder('Notes d\'intérim'); p.setProperty('NI_DOSSIER_ID', d.getId()); return d;
}
function niOptions_(req) {
  var c = niUtilisateur_(req), us = Store.table('Utilisateurs').filter(function (x) { return String(x.actif) !== '0' && Droits.roleCanon(x.role) !== 'prestataire' && Droits.roleCanon(x.role) !== 'guest' && x.email; })
    .map(function (x) { return { nom: Annuaire.nomAffichable(x.nom, x.email), fonction: String(x.fonction || ''), service: String(x.service || '') }; }).sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
  var moi = { nom: c.nom, fonction: String(c.u.fonction || ''), service: String(c.u.service || '') };
  return { niveau: c.niveau, autrui: niPeutPourAutrui_(c) || c.niveau >= 2, moi: moi, poste_moi: NoteInterim.posteDe(moi.fonction + ' ' + moi.service), postes: NoteInterim.liste(), personnes: us, modele: !!parametre_('note_interim.modele_id') };
}
function niListe_(req) {
  var c = niUtilisateur_(req);
  return { niveau: c.niveau, notes: niLignes_().filter(function (n) { return c.niveau >= 2 || niMienne_(c, n); }).sort(function (a, b) { return b.cree_le.localeCompare(a.cree_le); }).slice(0, 200).map(niPublic_) };
}
function niGenerer_(req) {
  var c = niUtilisateur_(req), v = NoteInterim.valider(req.note, Dates.today()); if (v.erreur) throw new Error(v.erreur);
  var n = v.note;
  // Niveau 1 : sa propre note ; intérimaire de service, chef de service ou cadre supérieur : aussi celle d'une personne de son service (secrétariat et chef de division : toutes).
  if (c.niveau < 2 && !NoteInterim.memePersonne(n.absent_nom, c.nom)) {
    if (!niPeutPourAutrui_(c)) throw Object.assign(new Error('Vous ne pouvez établir que votre propre note d\'intérim (la personne qui part en congé, c\'est vous). Les notes des autres sont établies par les intérimaires de service, chefs de service, cadres supérieurs, chef de division et secrétariat.'), { code: 'DROITS' });
    var monService = String(c.u.service || '').trim().toLowerCase();
    var duService = monService && Store.table('Utilisateurs').some(function (x) { return String(x.actif) !== '0' && String(x.service || '').trim().toLowerCase() === monService && NoteInterim.memePersonne(n.absent_nom, Annuaire.nomAffichable(x.nom, x.email)); });
    if (!duService) throw Object.assign(new Error('Vous pouvez établir votre propre note d\'intérim, ou celle d\'une personne de votre service'), { code: 'DROITS' });
  }
  var modele = parametre_('note_interim.modele_id'); if (!modele) throw new Error('Le modèle de la note n\'est pas encore chargé : le secrétariat doit coller son identifiant dans Paramètres › Réglages › Note d\'intérim.');
  var lock = LockService.getScriptLock(); lock.waitLock(60000);
  try {
    var nom = NoteInterim.nomFichier(n), dossier = niDossier_(), copie = DriveApp.getFileById(modele).makeCopy(nom, dossier), doc = DocumentApp.openById(copie.getId()), rempl = NoteInterim.remplacements(n), body = doc.getBody();
    var parties = [body, doc.getFooter(), doc.getHeader()].filter(function (x) { return x; });
    if (body.getText().indexOf('{{ABSENT_NOM}}') >= 0) {   // modèle à zones {{…}} (modele-note-interim.docx) : remplacement exact
      Object.keys(rempl).forEach(function (k) { var re = k.replace(/[{}]/g, '\\$&'), val = String(rempl[k]).replace(/\$/g, ''); parties.forEach(function (p) { p.replaceText(re, val); }); });
    } else {   // modèle d'origine de la division, sans zones : la valeur après chaque libellé est remplacée, la mise en page reste intacte
      var paras = body.getParagraphs(), edits = NoteInterim.planParLibelles(paras.map(function (x) { return x.getText(); }), n);
      if (!edits.length) throw new Error('Le modèle n\'a pas la forme attendue (libellés « Durant l\'absence de Monsieur », « Fonction », « Code Fonction »…). Utilisez le modèle fourni (modele-note-interim.docx).');
      edits.sort(function (a, b) { return a.para !== b.para ? a.para - b.para : b.debut - a.debut; }).forEach(function (ed) { var tx = paras[ed.para].editAsText(); if (ed.fin > ed.debut) tx.deleteText(ed.debut, ed.fin - 1); if (ed.texte) tx.insertText(ed.debut, ed.texte); });
    }
    // mention « Édité par : … » : on vide le paragraphe qui la porte (en-tête, corps, pied, tableaux), quel que soit le nom et même avec des espaces insécables
    parties.forEach(function (p) {   // findText parcourt aussi les tableaux et les cadres : on collecte d'abord les paragraphes, puis on les vide
      try {
        var trouves = [], r = p.findText('dit[ée][\\s\\x{00A0}]+par');
        while (r) { var par = r.getElement().getParent(); if (par && par.getType() === DocumentApp.ElementType.PARAGRAPH && NoteInterim.mentionEdite(par.asParagraph().getText())) trouves.push(par.asParagraph()); r = p.findText('dit[ée][\\s\\x{00A0}]+par', r); }
        trouves.forEach(function (t) { t.editAsText().setText(''); });
      } catch (x) { /* mise en forme facultative */ }
    });
    parties.forEach(function (p) { p.replaceText('[ÉEé]dit[ée][\\s\\x{00A0}]+par[\\s\\x{00A0}]*:?[\\s\\x{00A0}]*HAMZA[\\s\\x{00A0}]+LOUCIF', ''); p.replaceText('HAMZA\\s+LOUCIF', ''); p.replaceText('[ÉEé]dit[ée]\\s+par\\s*:?\\s*$', ''); });   // plus de mention « Édité par » (ni nom de l'ancien éditeur)
    doc.saveAndClose();
    var pdf = dossier.createFile(DriveApp.getFileById(copie.getId()).getAs('application/pdf').setName(nom + '.pdf'));
    if (typeof sortieDeposer_ === 'function') sortieDeposer_(pdf);
    var id = Utilities.getUuid().slice(0, 12), sh = niFeuille_(), r = sh.getRange(sh.getLastRow() + 1, 1, 1, NI_ENTETES_.length); r.setNumberFormat('@');
    r.setValues([[id, copie.getId(), pdf.getId(), nom, n.absent_nom, n.interim_nom, n.poste, n.du, n.au, String(c.u.email).toLowerCase(), c.nom, new Date().toISOString()]]);
    Store.journal('note_interim', c.u.email, nom + ' → ' + n.interim_nom);
    return { note: niPublic_({ id: id, nom: nom, absent: n.absent_nom, interim: n.interim_nom, poste: n.poste, du: n.du, au: n.au, cree_par: c.nom, cree_le: new Date().toISOString() }) };
  } finally { lock.releaseLock(); }
}
/** Ouvre le document Google pour correction : par compte (éditeur ajouté) ou par lien, selon le réglage « Comment donner l'accès au document à modifier » de la prise en charge. */
function niOuvrir_(req) {
  var c = niUtilisateur_(req), n = niNote_(c, req.id), doc = DriveApp.getFileById(n.doc_id);
  if (parametre_('pec.doc_acces') === 'lien') doc.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.EDIT);
  else { try { doc.addEditor(String(c.u.email)); } catch (e) { throw new Error('Impossible de vous donner l\'accès en modification (adresse non Google ?). Le secrétariat peut choisir « toute personne ayant le lien » dans Paramètres.'); } }
  Store.journal('note_interim_ouvrir', c.u.email, n.nom); return { url: doc.getUrl(), nom: n.nom };
}
/** PDF refait à partir du document au moment du clic (corrections comprises). */
function niPdfFrais_(n) { return DriveApp.getFileById(n.doc_id).getAs('application/pdf').setName(n.nom + '.pdf'); }
function niImprimer_(req) { var c = niUtilisateur_(req), n = niNote_(c, req.id); return { nom: n.nom, base64: Utilities.base64Encode(niPdfFrais_(n).getBytes()) }; }
function niEnvoyer_(req) {
  var c = niUtilisateur_(req), n = niNote_(c, req.id);
  var env = diffusionEnvoyer_(c.u, { sujet: 'Note d\'intérim — ' + n.absent + ' → ' + n.interim, nom: n.nom, octets: niPdfFrais_(n).getBytes(), message: 'Note d\'intérim du ' + NoteInterim.frDate(n.du) + ' au ' + NoteInterim.frDate(n.au) + ' : ' + n.interim + ' assure l\'intérim de ' + n.absent + '.' }, { secretariat: true });
  Store.journal('note_interim_envoi', c.u.email, n.nom); return { destinataires: env.destinataires };
}
function niSupprimer_(req) {
  var c = niUtilisateur_(req), n = niNote_(c, req.id), lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { [n.doc_id, n.pdf_id].forEach(function (f) { try { DriveApp.getFileById(f).setTrashed(true); } catch (e) { /* déjà supprimé */ } }); niFeuille_().deleteRow(n.ligne); Store.journal('note_interim_suppr', c.u.email, n.nom); } finally { lock.releaseLock(); }
  return { ok: true };
}
