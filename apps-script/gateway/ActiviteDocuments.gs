/**
 * Activité des documents : qui a établi quoi, jour par jour (page Paramètres › 🗂️ Documents établis ; secrétariat et chef de division).
 * Sources : le journal de la passerelle (prise en charge / autorisation d'accès, note d'intérim, titre de congé, document administratif imprimé, document envoyé par e-mail, inventaire)
 * et les rapports journaliers (un par chantier et par jour). Partie PURE testée en Node (test/activitedocuments.test.js).
 */
var ActiviteDocs = (function () {
  /** Action du journal → type affiché ('' = ne compte pas comme un document établi). */
  var TYPES = { pec: 'Prise en charge / autorisation d\'accès', note_interim: 'Note d\'intérim', titre_conge: 'Titre de congé', document_imprime: 'Document administratif imprimé', diffusion: 'Document envoyé par e-mail', inv_saisie: 'Inventaire (saisie)', rapport: 'Rapport journalier' };
  /** Documents GÉNÉRÉS par une application séparée (elle prévient le portail et dit pour qui) : libellé par application. */
  var GENERES = { 'requete-transport': 'Requête de transport générée', 'dotation': 'Dotation générée', 'bon-sortie': 'Bon de sortie généré', 'fiche-evaluation': 'Fiche d\'évaluation générée', 'commande-pieces': 'Commande de pièces générée' };
  function typeDe(action, detail, app) { if (String(action) === 'document_genere') return GENERES[String(app)] || 'Document généré (application séparée)'; var t = TYPES[String(action)]; if (!t) return ''; if (String(action) === 'pec' && /\(échec\)\s*$/.test(String(detail || ''))) return ''; return t; }
  /**
   * lignes = [{ date: 'AAAA-MM-JJ', action, email, detail }] ; noms = { email: nom } ; borne [du, au].
   * Retourne { jours: [{ date, total, personnes: [{ email, nom, total, types: { type: n } }] }], types: { type: n } } : jours du plus récent au plus ancien, personnes de la plus active à la moins active.
   */
  function agreger(lignes, noms, du, au, exclure) {
    var jours = {}, types = {};
    (lignes || []).forEach(function (l) {
      var d = String(l.date || '').slice(0, 10); if (!d || d < du || d > au) return;
      var t = typeDe(l.action, l.detail, l.email); if (!t || (exclure && exclure.indexOf(t) >= 0)) return;
      var e = String(l.email || '').toLowerCase(); if (!e) return;
      if (String(l.action) === 'document_genere') { var m = /\| par: (.+)$/.exec(String(l.detail || '')), qui = m ? m[1].trim() : ''; var memeNom = ''; Object.keys(noms || {}).forEach(function (k) { if (!memeNom && qui && String(noms[k]).trim().toLowerCase() === qui.toLowerCase()) memeNom = k; }); e = memeNom || ('ext:' + (qui || e).toLowerCase()); noms = Object.assign({}, noms); noms[e] = qui && qui !== '?' ? qui : 'Application ' + (GENERES[String(l.email)] || String(l.email)).replace(/ généré(e)?$/, '').toLowerCase(); }
      if (String(l.action) === 'diffusion_externe' && noms && !noms[e] && APPS_SEPAREES[e]) noms = Object.assign({}, noms, (function () { var o = {}; o[e] = APPS_SEPAREES[e]; return o; })());
      var j = jours[d] = jours[d] || { date: d, total: 0, par: {} }, p = j.par[e] = j.par[e] || { email: e, nom: (noms && noms[e]) || e, total: 0, types: {} };
      p.total += 1; p.types[t] = (p.types[t] || 0) + 1; j.total += 1; types[t] = (types[t] || 0) + 1;
    });
    return { jours: Object.keys(jours).sort().reverse().map(function (d) { var j = jours[d]; return { date: d, total: j.total, personnes: Object.keys(j.par).map(function (e) { return j.par[e]; }).sort(function (a, b) { return b.total - a.total || a.nom.localeCompare(b.nom, 'fr'); }) }; }), types: types };
  }
  /** Extrait d'un jour pour le rapport journalier : documents établis (hors rapports journaliers et envois par e-mail, qui doublonnent), par personne : { total, personnes: [{ nom, total, types }] }. */
  function extrait(lignes, noms, jour) {
    var r = agreger(lignes, noms, jour, jour, [TYPES.rapport, TYPES.diffusion]), j = r.jours[0];
    return { total: j ? j.total : 0, personnes: j ? j.personnes.map(function (p) { return { nom: p.nom, total: p.total, types: p.types }; }) : [] };
  }
  return { TYPES: TYPES, GENERES: GENERES, typeDe: typeDe, agreger: agreger, extrait: extrait };
})();
if (typeof module !== 'undefined') module.exports = ActiviteDocs;

// ---------- passerelle ----------
/** Lignes récentes du journal du portail (6000 au plus) : { lignes: [{ date, action, email, detail }], complet }. */
function activiteJournalLignes_() {
  var sh = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Journal'), n = sh.getLastRow(), debut = Math.max(2, n - 6000), v = n >= 2 ? sh.getRange(debut, 1, n - debut + 1, 4).getValues() : [], lignes = [];
  v.forEach(function (r) { lignes.push({ date: r[0] instanceof Date ? Utilities.formatDate(r[0], 'Africa/Algiers', 'yyyy-MM-dd') : String(r[0]).slice(0, 10), action: String(r[1]), email: String(r[2]), detail: String(r[3]) }); });
  return { lignes: lignes, complet: debut === 2 };
}
function activiteNoms_() { var noms = {}; Store.table('Utilisateurs').forEach(function (x) { noms[String(x.email).toLowerCase()] = Annuaire.nomAffichable(x.nom, x.email); }); return noms; }
/** Extrait du jour (cache 5 minutes) pour le carré d'accueil et le rapport journalier. */
function activiteExtraitJour_(jour) {
  var cache = CacheService.getScriptCache(), k = 'AD_EXTRAIT_' + jour, hit = cache.get(k); if (hit) return JSON.parse(hit);
  var r = ActiviteDocs.extrait(activiteJournalLignes_().lignes, activiteNoms_(), jour); try { cache.put(k, JSON.stringify(r), 300); } catch (e) { /* trop gros : pas de cache */ } return r;
}
function adAdmin_(req) {
  var u = Auth.userFromToken(req.token);
  if (!statsInterne_(u)) throw Object.assign(new Error('Réservé au personnel de la division'), { code: 'DROITS' });
  return u;
}
/** Action « activite_documents » : documents établis par jour et par personne sur une période (120 jours au plus). */
function activiteDocumentsLire_(req) {
  adAdmin_(req);
  var auj = Dates.today(), au = Dates.isDate(req.au) ? req.au : auj, du = Dates.isDate(req.du) ? req.du : Dates.addDays(au, -6);
  if (du > au) throw new Error('La période est à l\'envers'); if (Dates.diffDays(du, au) > 120) throw new Error('Période trop longue (120 jours au plus)');
  var jr = activiteJournalLignes_(), lignes = jr.lignes;
  try { rapportsLus_().forEach(function (r) { lignes.push({ date: String(r.date), action: 'rapport', email: String(r.auteur_email), detail: '' }); }); } catch (e) { /* rapports illisibles : le journal seul */ }
  var r = ActiviteDocs.agreger(lignes, activiteNoms_(), du, au); r.du = du; r.au = au; r.complet = jr.complet; return r;
}
/** Trace l'impression d'un document administratif (page Documents : la fabrication se fait dans le navigateur, le serveur ne la voit pas autrement). */
function documentTracer_(req) {
  var u = Auth.userFromToken(req.token); if (badgesPortee_(u) !== null) throw Object.assign(new Error('Non ouvert aux prestataires'), { code: 'DROITS' });
  var titre = String(req.titre || '').replace(/\s+/g, ' ').trim().slice(0, 80); if (/^[=+@<>]/.test(titre)) titre = '';
  Store.journal('document_imprime', u.email, titre || String(req.modele || '').slice(0, 40)); return { ok: true };
}
