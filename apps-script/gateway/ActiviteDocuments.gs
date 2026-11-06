/**
 * Activité des documents : qui a établi quoi, jour par jour (page Paramètres › 🗂️ Documents établis ; secrétariat et chef de division).
 * Sources : le journal de la passerelle (prise en charge / autorisation d'accès, note d'intérim, titre de congé, document administratif imprimé, document envoyé par e-mail, inventaire)
 * et les rapports journaliers (un par chantier et par jour). Partie PURE testée en Node (test/activitedocuments.test.js).
 */
var ActiviteDocs = (function () {
  /** Action du journal → type affiché ('' = ne compte pas comme un document établi). */
  var TYPES = { pec: 'Prise en charge / autorisation d\'accès', note_interim: 'Note d\'intérim', titre_conge: 'Titre de congé', document_imprime: 'Document administratif imprimé', diffusion: 'Document envoyé par e-mail', inv_saisie: 'Inventaire (saisie)', rapport: 'Rapport journalier', diffusion_externe: 'Envoi depuis une application séparée' };
  /** Applications séparées (requête de transport, dotation…) : elles ne disent pas QUI a établi le document, seulement quelle application l'a envoyé au secrétariat. */
  var APPS_SEPAREES = { 'requete-transport': 'Requête de transport (appli séparée, personne inconnue)', 'dotation': 'Dotation (appli séparée, personne inconnue)', 'bon-sortie': 'Bon de sortie (appli séparée, personne inconnue)', 'fiche-evaluation': 'Fiche d\'évaluation (appli séparée, personne inconnue)', 'commande-pieces': 'Commande de pièces (appli séparée, personne inconnue)' };
  function typeDe(action, detail) { var t = TYPES[String(action)]; if (!t) return ''; if (String(action) === 'pec' && /\(échec\)\s*$/.test(String(detail || ''))) return ''; return t; }
  /**
   * lignes = [{ date: 'AAAA-MM-JJ', action, email, detail }] ; noms = { email: nom } ; borne [du, au].
   * Retourne { jours: [{ date, total, personnes: [{ email, nom, total, types: { type: n } }] }], types: { type: n } } : jours du plus récent au plus ancien, personnes de la plus active à la moins active.
   */
  function agreger(lignes, noms, du, au) {
    var jours = {}, types = {};
    (lignes || []).forEach(function (l) {
      var d = String(l.date || '').slice(0, 10); if (!d || d < du || d > au) return;
      var t = typeDe(l.action, l.detail); if (!t) return;
      var e = String(l.email || '').toLowerCase(); if (!e) return;
      if (String(l.action) === 'diffusion_externe' && noms && !noms[e] && APPS_SEPAREES[e]) noms = Object.assign({}, noms, (function () { var o = {}; o[e] = APPS_SEPAREES[e]; return o; })());
      var j = jours[d] = jours[d] || { date: d, total: 0, par: {} }, p = j.par[e] = j.par[e] || { email: e, nom: (noms && noms[e]) || e, total: 0, types: {} };
      p.total += 1; p.types[t] = (p.types[t] || 0) + 1; j.total += 1; types[t] = (types[t] || 0) + 1;
    });
    return { jours: Object.keys(jours).sort().reverse().map(function (d) { var j = jours[d]; return { date: d, total: j.total, personnes: Object.keys(j.par).map(function (e) { return j.par[e]; }).sort(function (a, b) { return b.total - a.total || a.nom.localeCompare(b.nom, 'fr'); }) }; }), types: types };
  }
  return { TYPES: TYPES, typeDe: typeDe, agreger: agreger };
})();
if (typeof module !== 'undefined') module.exports = ActiviteDocs;

// ---------- passerelle ----------
function adAdmin_(req) {
  var u = Auth.userFromToken(req.token), r = Droits.roleCanon(u.role);
  if (r !== 'secretariat' && r !== 'chef_division') throw Object.assign(new Error('Réservé au secrétariat et au chef de division'), { code: 'DROITS' });
  return u;
}
function activiteDocumentsLire_(req) {
  adAdmin_(req);
  var auj = Dates.today(), au = Dates.isDate(req.au) ? req.au : auj, du = Dates.isDate(req.du) ? req.du : Dates.addDays(au, -6);
  if (du > au) throw new Error('La période est à l\'envers'); if (Dates.diffDays(du, au) > 120) throw new Error('Période trop longue (120 jours au plus)');
  var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Journal'), n = sh.getLastRow(), debut = Math.max(2, n - 6000), v = n >= 2 ? sh.getRange(debut, 1, n - debut + 1, 4).getValues() : [], lignes = [];
  v.forEach(function (r) { lignes.push({ date: r[0] instanceof Date ? Utilities.formatDate(r[0], 'Africa/Algiers', 'yyyy-MM-dd') : String(r[0]).slice(0, 10), action: String(r[1]), email: String(r[2]), detail: String(r[3]) }); });
  try { rapportsLus_().forEach(function (r) { lignes.push({ date: String(r.date), action: 'rapport', email: String(r.auteur_email), detail: '' }); }); } catch (e) { /* rapports illisibles : le journal seul */ }
  var noms = {}; Store.table('Utilisateurs').forEach(function (x) { noms[String(x.email).toLowerCase()] = Annuaire.nomAffichable(x.nom, x.email); });
  var r = ActiviteDocs.agreger(lignes, noms, du, au); r.du = du; r.au = au; r.complet = debut === 2; return r;
}
/** Trace l'impression d'un document administratif (page Documents : la fabrication se fait dans le navigateur, le serveur ne la voit pas autrement). */
function documentTracer_(req) {
  var u = Auth.userFromToken(req.token); if (badgesPortee_(u) !== null) throw Object.assign(new Error('Non ouvert aux prestataires'), { code: 'DROITS' });
  var titre = String(req.titre || '').replace(/\s+/g, ' ').trim().slice(0, 80); if (/^[=+@<>]/.test(titre)) titre = '';
  Store.journal('document_imprime', u.email, titre || String(req.modele || '').slice(0, 40)); return { ok: true };
}
