/**
 * Titre de congé (modèle « Titre de congé » de la page Documents administratifs) : enregistrement, demande d'injection au planning, validation par l'administrateur.
 *  - Toute personne connectée (hors prestataires) enregistre un titre ; il reste modifiable tant qu'il n'est pas injecté.
 *  - « Demander l'injection » : l'administrateur (secrétariat, chef de division, droit Planning niveau 3) le voit (page Documents et accueil) et le VALIDE ou le REFUSE.
 *  - Validé : les jours de congé (du départ au jour AVANT le retour) deviennent des absences « ABS » dans le planning de l'agent ; le cycle de rotation n'est pas décalé
 *    (le moteur de rotation fait avancer le calendrier sans changer le cycle). L'administrateur peut retirer l'injection.
 * Partie PURE testée en Node (test/titreconge.test.js), puis les actions de la passerelle.
 */
var TitreConge = (function () {
  var ISO = /^\d{4}-\d{2}-\d{2}$/;
  function propre(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function sans(s) { return propre(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function cleNom(s) { return sans(s).split(' ').filter(Boolean).sort().join(' '); }
  /** Nombre de jours de congé : du départ au jour AVANT le retour (08/06 → 11/06 = 3 jours). */
  function jours(depart, retour) { return ISO.test(depart) && ISO.test(retour) ? Dates.diffDays(depart, retour) : NaN; }
  /** Dates des jours de congé (départ … retour − 1). */
  function datesConge(t) { var n = jours(t.depart, t.retour), out = [], i; if (!(n >= 1)) return out; for (i = 0; i < n; i += 1) out.push(Dates.addDays(t.depart, i)); return out; }
  /** Contrôle et normalise la saisie (valeurs du formulaire du document). Retourne { titre } ou { erreur }. */
  function valider(v, auj) {
    v = v || {};
    var t = { agent: propre(v.agent), fonction: propre(v.fonction), structure: propre(v.structure) || 'INFRASTRUCTURES', depart: String(v.depart || ''), retour: String(v.retour || ''), destination: propre(v.destination), date_doc: ISO.test(String(v.date || '')) ? String(v.date) : (auj || '') };
    if (!t.agent) return { erreur: 'Indiquez le nom de l\'agent' };
    if (!ISO.test(t.depart) || !ISO.test(t.retour)) return { erreur: 'Dates de départ et de retour : AAAA-MM-JJ' };
    var n = jours(t.depart, t.retour);
    if (!(n >= 1)) return { erreur: 'La date de retour doit être après la date de départ' };
    if (n > 120) return { erreur: 'Congé de plus de 120 jours : vérifiez les dates' };
    t.jours = n;
    var champs = ['agent', 'fonction', 'structure', 'destination'];
    for (var i = 0; i < champs.length; i += 1) { if (t[champs[i]].length > 120) return { erreur: 'Texte trop long (120 caractères au plus)' }; if (/^[=+@<>]/.test(t[champs[i]])) return { erreur: 'Valeur invalide' }; }
    return { titre: t };
  }
  function chevauche(a, b) { return a.depart < b.retour && b.depart < a.retour; }
  /** Compte du portail correspondant à un nom (mots dans n'importe quel ordre) : { email } si un seul compte actif ; sinon { email: '', raison }. */
  function trouverCompte(nom, utilisateurs, noms) {
    var k = cleNom(nom), trouves = [];
    (utilisateurs || []).forEach(function (u) { if (String(u.actif) === '0' || !u.email) return; var n = noms ? noms(u) : u.nom; if (k && cleNom(n) === k) trouves.push(String(u.email).toLowerCase()); });
    if (trouves.length === 1) return { email: trouves[0] };
    return { email: '', raison: trouves.length ? 'plusieurs comptes portent ce nom' : 'aucun compte du portail ne porte ce nom' };
  }
  /** Corrections de planning [{ date, statut: 'ABS' }] des titres INJECTÉS d'une personne. */
  function corrections(titres, email) {
    var out = [], e = String(email || '').toLowerCase();
    (titres || []).forEach(function (t) { if (String(t.statut) === 'injecte' && String(t.agent_email).toLowerCase() === e) datesConge(t).forEach(function (d) { out.push({ date: d, statut: 'ABS' }); }); });
    return out;
  }
  return { jours: jours, datesConge: datesConge, valider: valider, chevauche: chevauche, trouverCompte: trouverCompte, corrections: corrections, cleNom: cleNom };
})();
if (typeof module !== 'undefined') module.exports = TitreConge;

// ---------- passerelle ----------
var TC_ENTETES_ = ['id', 'numero', 'cree_le', 'cree_par_email', 'cree_par', 'agent', 'agent_email', 'fonction', 'structure', 'depart', 'retour', 'jours', 'destination', 'date_doc', 'statut', 'demande_le', 'decide_par', 'decide_le', 'commentaire', 'valeurs'];
function tcLignes_() { try { return Store.table('TitresConge'); } catch (e) { return []; } }
function tcFeuille_() { return cpmFeuille_('TitresConge', TC_ENTETES_); }
function tcInvalider_() { try { CacheService.getScriptCache().remove('TBL_TitresConge'); } catch (e) { /* le cache expire seul */ } }
function tcAdmin_(u) { var r = Droits.roleCanon(u.role); return r === 'secretariat' || r === 'chef_division' || (acces_(u).planning || 0) >= 3; }
function tcUtilisateur_(req) {
  var u = Auth.userFromToken(req.token); if (badgesPortee_(u) !== null) throw Object.assign(new Error('Le titre de congé n\'est pas ouvert aux comptes prestataires'), { code: 'DROITS' });
  return { u: u, admin: tcAdmin_(u), email: String(u.email).toLowerCase(), nom: Annuaire.nomAffichable(u.nom, u.email) };
}
function tcVisible_(c, t) { return c.admin || String(t.cree_par_email).toLowerCase() === c.email || String(t.agent_email).toLowerCase() === c.email; }
function tcPublic_(t) {
  var v = {}; try { v = JSON.parse(t.valeurs || '{}'); } catch (e) { v = {}; }
  return { id: String(t.id), numero: String(t.numero), agent: String(t.agent), agent_email: String(t.agent_email), fonction: String(t.fonction), structure: String(t.structure), depart: String(t.depart), retour: String(t.retour), jours: Number(t.jours) || 0, destination: String(t.destination), statut: String(t.statut), cree_par: String(t.cree_par), cree_le: String(t.cree_le), demande_le: String(t.demande_le || ''), decide_par: String(t.decide_par || ''), decide_le: String(t.decide_le || ''), commentaire: String(t.commentaire || ''), valeurs: v };
}
/** Titres à décider (demandes d'injection) : pour l'accueil de l'administrateur. */
function tcAttente_(u) { try { if (!tcAdmin_(u)) return 0; return tcLignes_().filter(function (t) { return String(t.statut) === 'demande'; }).length; } catch (e) { return 0; } }
function tcListe_(req) {
  var c = tcUtilisateur_(req), l = tcLignes_().filter(function (t) { return t.id && tcVisible_(c, t); }).sort(function (a, b) { return String(b.cree_le).localeCompare(String(a.cree_le)); }).slice(0, 300);
  return { admin: c.admin, titres: l.map(tcPublic_), attente: tcAttente_(c.u) };
}
function tcTrouver_(c, id) {
  var l = tcLignes_(), i; for (i = 0; i < l.length; i += 1) if (String(l[i].id) === String(id || '')) { if (!tcVisible_(c, l[i])) throw Object.assign(new Error('Ce titre ne fait pas partie de vos titres'), { code: 'DROITS' }); return l[i]; }
  throw new Error('Titre introuvable');
}
function tcLigneDe_(id) { var v = tcFeuille_().getDataRange().getValues(), i; for (i = 1; i < v.length; i += 1) if (String(v[i][0]) === String(id)) return i + 1; return 0; }
function tcEcrire_(id, champs) {
  var sh = tcFeuille_(), n = tcLigneDe_(id); if (!n) throw new Error('Titre introuvable');
  Object.keys(champs).forEach(function (k) { var j = TC_ENTETES_.indexOf(k); if (j < 0) return; var cell = sh.getRange(n, j + 1); cell.setNumberFormat('@'); cell.setValue(String(champs[k] == null ? '' : champs[k])); });
  tcInvalider_();
}
function tcEnregistrer_(req) {
  var c = tcUtilisateur_(req), v = TitreConge.valider(req.valeurs, Dates.today()); if (v.erreur) throw new Error(v.erreur);
  var t = v.titre, compte = TitreConge.trouverCompte(t.agent, Store.table('Utilisateurs'), function (u) { return Annuaire.nomAffichable(u.nom, u.email); });
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var valeurs = JSON.stringify(req.valeurs || {}).slice(0, 4000);
    if (req.id) {
      var ex = tcTrouver_(c, req.id);
      if (String(ex.statut) === 'injecte') throw new Error('Ce titre est déjà dans le planning : l\'administrateur doit d\'abord le retirer pour le modifier');
      if (!c.admin && String(ex.cree_par_email).toLowerCase() !== c.email) throw Object.assign(new Error('Seul son auteur modifie ce titre'), { code: 'DROITS' });
      tcEcrire_(ex.id, { agent: t.agent, agent_email: compte.email, fonction: t.fonction, structure: t.structure, depart: t.depart, retour: t.retour, jours: t.jours, destination: t.destination, date_doc: t.date_doc, statut: String(ex.statut) === 'refuse' ? 'enregistre' : ex.statut, valeurs: valeurs });
      Store.journal('titre_conge_modifie', c.email, ex.numero + ' ' + t.agent);
      return { titre: tcPublic_(tcLignes_().filter(function (x) { return String(x.id) === String(ex.id); })[0] || ex), compte: compte };
    }
    var sh = tcFeuille_(), an = t.depart.slice(0, 4), n = tcLignes_().filter(function (x) { return String(x.numero).indexOf('TC-' + an + '-') === 0; }).length + 1;
    var id = Utilities.getUuid().slice(0, 12), numero = 'TC-' + an + '-' + ('000' + n).slice(-4), r = sh.getRange(sh.getLastRow() + 1, 1, 1, TC_ENTETES_.length); r.setNumberFormat('@');
    r.setValues([[id, numero, new Date().toISOString(), c.email, c.nom, t.agent, compte.email, t.fonction, t.structure, t.depart, t.retour, t.jours, t.destination, t.date_doc, 'enregistre', '', '', '', '', valeurs]]);
    tcInvalider_(); Store.journal('titre_conge', c.email, numero + ' ' + t.agent + ' ' + t.depart + '→' + t.retour);
    return { titre: { id: id, numero: numero, agent: t.agent, agent_email: compte.email, fonction: t.fonction, structure: t.structure, depart: t.depart, retour: t.retour, jours: t.jours, destination: t.destination, statut: 'enregistre', cree_par: c.nom, cree_le: new Date().toISOString(), valeurs: req.valeurs || {} }, compte: compte };
  } finally { lock.releaseLock(); }
}
function tcDemander_(req) {
  var c = tcUtilisateur_(req), t = tcTrouver_(c, req.id);
  if (['enregistre', 'refuse'].indexOf(String(t.statut)) < 0) throw new Error(String(t.statut) === 'injecte' ? 'Ce titre est déjà dans le planning' : 'Une demande est déjà en attente');
  if (!t.agent_email) throw new Error('Cet agent n\'est pas rattaché à un compte du portail (nom introuvable ou en double) : choisissez-le dans la liste de BDDORGA, puis enregistrez de nouveau.');
  tcEcrire_(t.id, { statut: 'demande', demande_le: new Date().toISOString(), decide_par: '', decide_le: '', commentaire: '' });
  Store.journal('titre_conge_demande', c.email, t.numero + ' ' + t.agent); return { ok: true };
}
function tcDecider_(req) {
  var c = tcUtilisateur_(req); if (!c.admin) throw Object.assign(new Error('Réservé à l\'administrateur du planning (secrétariat, chef de division)'), { code: 'DROITS' });
  var t = tcTrouver_(c, req.id), d = String(req.decision || ''), maintenant = new Date().toISOString(), com = String(req.commentaire || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (/^[=+@<>]/.test(com)) throw new Error('Commentaire invalide');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    if (d === 'valider') {
      if (['demande', 'enregistre'].indexOf(String(t.statut)) < 0) throw new Error('Ce titre ne peut pas être validé dans son état actuel');
      if (!t.agent_email) throw new Error('Agent non rattaché à un compte du portail : impossible de l\'injecter dans son planning');
      var autre = tcLignes_().filter(function (x) { return String(x.statut) === 'injecte' && String(x.agent_email).toLowerCase() === String(t.agent_email).toLowerCase() && String(x.id) !== String(t.id) && TitreConge.chevauche({ depart: String(x.depart), retour: String(x.retour) }, { depart: String(t.depart), retour: String(t.retour) }); })[0];
      if (autre) throw new Error('Ces dates chevauchent un autre congé déjà dans son planning (' + autre.numero + ' : du ' + autre.depart + ' au ' + autre.retour + ')');
      tcEcrire_(t.id, { statut: 'injecte', decide_par: c.nom, decide_le: maintenant, commentaire: com });
      Store.journal('titre_conge_injecte', c.email, t.numero + ' ' + t.agent + ' ' + t.depart + '→' + t.retour);
    } else if (d === 'refuser') {
      if (['demande', 'enregistre'].indexOf(String(t.statut)) < 0) throw new Error('Ce titre ne peut pas être refusé dans son état actuel');
      tcEcrire_(t.id, { statut: 'refuse', decide_par: c.nom, decide_le: maintenant, commentaire: com }); Store.journal('titre_conge_refuse', c.email, t.numero + ' ' + t.agent);
    } else if (d === 'retirer') {
      if (String(t.statut) !== 'injecte') throw new Error('Ce titre n\'est pas dans le planning');
      tcEcrire_(t.id, { statut: 'enregistre', decide_par: c.nom, decide_le: maintenant, commentaire: com || 'Retiré du planning' }); Store.journal('titre_conge_retire', c.email, t.numero + ' ' + t.agent);
    } else throw new Error('Décision inconnue');
  } finally { lock.releaseLock(); }
  return { ok: true, attente: tcAttente_(c.u) };
}
function tcSupprimer_(req) {
  var c = tcUtilisateur_(req), t = tcTrouver_(c, req.id);
  if (String(t.statut) === 'injecte') throw new Error('Ce titre est dans le planning : l\'administrateur doit d\'abord le retirer');
  if (!c.admin && String(t.cree_par_email).toLowerCase() !== c.email) throw Object.assign(new Error('Seul son auteur le supprime'), { code: 'DROITS' });
  var n = tcLigneDe_(t.id); if (n) tcFeuille_().deleteRow(n); tcInvalider_(); Store.journal('titre_conge_suppr', c.email, t.numero + ' ' + t.agent); return { ok: true };
}
/** Fusionne dans les corrections de planning les absences des titres de congé injectés (appelée par correctionsParEmail_). */
function tcFusionnerCorrections_(out) {
  try {
    var l = tcLignes_().filter(function (t) { return String(t.statut) === 'injecte' && t.agent_email; }), vus = {};
    l.forEach(function (t) { vus[String(t.agent_email).toLowerCase()] = 1; });
    Object.keys(vus).forEach(function (e) { out[e] = (out[e] || []).concat(TitreConge.corrections(l, e)); });
  } catch (e) { /* sans titres, le planning reste tel quel */ }
  return out;
}
