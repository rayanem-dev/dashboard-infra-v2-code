/**
 * Annuaire des entreprises, alimenté AUTOMATIQUEMENT : suivi CPM (attributaires de contrats), vivier des entreprises, et fiches déjà présentes dans l'annuaire.
 * Partie pure (AnnEnt) testée en Node ; la passerelle ne fait que lire les sources et appeler fusionner / versFiches.
 * Rien n'est recopié dans une feuille : l'annuaire se recalcule à chaque ouverture (cache 5 minutes), donc il suit les sources.
 */
var AnnEnt = (function () {
  var FORMES = /\b(sarl|eurl|spa|snc|scs|epe|sas|e\.?t\.?b\.?e|ets|etablissements?|entreprise|groupement|sa)\b/g;
  function sansAccents(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  /** Clé d'une entreprise : sans accents, sans forme juridique ni ponctuation (« SARL GMS » = « GMS » = « Sarl G.M.S. »). */
  function cle(nom) { return sansAccents(nom).toLowerCase().replace(/[.']/g, '').replace(FORMES, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  /** Clé d'un numéro : les 9 derniers chiffres (0660 93 27 34 = +213 660 93 27 34 = 0660932734). */
  function cleTel(t) { var d = String(t || '').replace(/\D/g, ''); return d.length >= 8 ? d.slice(-9) : ''; }
  function propre(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  /** Sépare une cellule « 0660 93 27 34/35 » ou « 029 79 48 04 - 029 79 48 05 » en numéros ; ignore « — », « / », « ? ». */
  function numeros(brut) {
    var out = [];
    propre(brut).split(/\s*[;\/,\n]\s*|\s+-\s+|\s+ou\s+/i).forEach(function (x) {
      x = propre(x); if (!x || /^[-—?\/]+$/.test(x)) return;
      if (/^\d{2}$/.test(x) && out.length) { var p = out[out.length - 1].replace(/\D/g, ''); x = p.slice(0, p.length - 2) + x; }   // « …34/35 » : seule la fin change
      if (cleTel(x)) out.push(x);
    });
    return out;
  }
  function mails(brut) { return propre(brut).split(/[\s;,\/]+/).filter(function (m) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m); }); }
  /**
   * sources = [{ origine: 'cpm' | 'vivier', nom, tels: [brut…], mails: [brut…], fax, adresse, activite, contrat }] → entreprises fusionnées par clé de nom :
   * [{ nom, origines, tels, mails, fax, adresse, activite, contrats }] (numéros sans doublon, d'après leur clé).
   */
  function fusionner(sources) {
    var par = {}, ordre = [];
    (sources || []).forEach(function (s) {
      var k = cle(s.nom); if (!k || k.length < 2) return;
      var e = par[k]; if (!e) { e = par[k] = { nom: propre(s.nom), origines: [], tels: [], mails: [], fax: '', adresse: '', activite: '', contrats: [], _t: {} }; ordre.push(k); }
      if (e.origines.indexOf(s.origine) < 0) e.origines.push(s.origine);
      if (s.origine === 'cpm' && propre(s.nom) && e.nom !== propre(s.nom) && propre(s.nom).length > e.nom.length) e.nom = propre(s.nom);
      (s.tels || []).forEach(function (b) { numeros(b).forEach(function (t) { var c = cleTel(t); if (!e._t[c]) { e._t[c] = 1; e.tels.push(t); } }); });
      (s.mails || []).forEach(function (b) { mails(b).forEach(function (m) { if (e.mails.indexOf(m.toLowerCase()) < 0) e.mails.push(m.toLowerCase()); }); });
      if (!e.fax && propre(s.fax) && !/^[-—?\/]+$/.test(propre(s.fax))) e.fax = propre(s.fax);
      if (!e.adresse && propre(s.adresse)) e.adresse = propre(s.adresse);
      if (!e.activite && propre(s.activite)) e.activite = propre(s.activite);
      if (s.contrat && e.contrats.indexOf(propre(s.contrat)) < 0) e.contrats.push(propre(s.contrat));
    });
    return ordre.map(function (k) { var e = par[k]; delete e._t; return e; }).filter(function (e) { return e.tels.length || e.mails.length; });   // sans numéro ni adresse e-mail : rien à mettre dans un annuaire
  }
  /**
   * Fiches au format de l'annuaire du portail : [{ groupe, nom, details, poste }]. `deja` = clés de numéros déjà présents dans l'annuaire (fiches existantes) :
   * une entreprise dont TOUS les numéros y figurent déjà n'est pas répétée.
   */
  function versFiches(entreprises, deja) {
    var connus = {}; (deja || []).forEach(function (c) { connus[c] = 1; });
    var G_CPM = 'Entreprises — Prestataires & fournisseurs › Entreprises sous contrat', G_VIV = 'Entreprises — Prestataires & fournisseurs › Vivier des entreprises';
    return entreprises.filter(function (e) {
      if (!e.tels.length) return e.mails.length > 0;
      return e.tels.some(function (t) { return !connus[cleTel(t)]; });
    }).map(function (e) {
      var d = [];
      if (e.tels.length) d.push('📞 ' + e.tels.join(' / '));
      if (e.fax) d.push('📠 ' + e.fax);
      if (e.mails.length) d.push('✉️ ' + e.mails.join(' / '));
      if (e.adresse) d.push('📍 ' + e.adresse);
      var cpm = e.origines.indexOf('cpm') >= 0;
      return { groupe: cpm ? G_CPM : G_VIV, nom: e.nom, details: d.join(' | '), poste: cpm ? (e.contrats.length ? 'Contrat ' + e.contrats.slice(0, 3).join(', ') : 'Attributaire') + (e.activite ? ' · ' + e.activite : '') : (e.activite || 'Entreprise') };
    }).sort(function (a, b) { return a.groupe === b.groupe ? a.nom.localeCompare(b.nom, 'fr') : (a.groupe < b.groupe ? 1 : -1); });
  }
  return { cle: cle, cleTel: cleTel, numeros: numeros, fusionner: fusionner, versFiches: versFiches };
})();
if (typeof module !== 'undefined') module.exports = AnnEnt;

// ---------- passerelle ----------
/** Sources : attributaires du suivi CPM (colonnes du suivi : attribution, n° de contrat, adresse, ville, tél., autre tél., fax, e-mail) et vivier. Une source illisible n'empêche pas les autres. */
function annuaireEntreprisesSources_() {
  var out = [], avert = [];
  try {
    var l = lignesSource_('cpm'), h = -1, i;
    for (i = 0; i < l.length && h === -1; i += 1) if (l[i].some(function (c) { return cpmNorm_(c) === 'statut'; })) h = i;
    if (h === -1) h = 1;
    l.slice(h + 1).forEach(function (r) {
      var nom = String(r[12] || '').trim(); if (!nom || /^[-—?]+$/.test(nom)) return;
      out.push({ origine: 'cpm', nom: nom, tels: [r[23], r[24]], mails: [r[26]], fax: r[25], adresse: [r[21], r[22]].filter(Boolean).join(', '), contrat: String(r[13] || '').trim() });
    });
  } catch (e) { avert.push('Suivi CPM : ' + e.message); }
  try {
    vivierLire_().forEach(function (v) { out.push({ origine: 'vivier', nom: v.nom, tels: [v.telephone, v.telephone2], mails: [v.email, v.email2], fax: v.fax, adresse: v.adresse, activite: v.activite }); });
  } catch (e) { avert.push('Vivier : ' + e.message); }
  return { sources: out, avert: avert };
}
/** Action « annuaire_entreprises » : fiches des entreprises (personnel de la division seulement, jamais un prestataire). */
function annuaireEntreprises_(req) {
  var u = Auth.userFromToken(req.token);
  if (!statsInterne_(u)) throw Object.assign(new Error('Réservé au personnel de la division'), { code: 'DROITS' });
  var cache = CacheService.getScriptCache(), vu = cache.get('ANN_ENTREPRISES');
  if (vu) { try { return JSON.parse(vu); } catch (e) { /* recalcul */ } }
  var s = annuaireEntreprisesSources_(), deja = [];
  if (typeof ANNUAIRE_DATA !== 'undefined') ANNUAIRE_DATA.rows.forEach(function (r) { String(r[2] || '').split(/[|\/]/).forEach(function (seg) { AnnEnt.numeros(seg.replace(/[^\d\s.+\-]/g, ' ')).forEach(function (t) { var c = AnnEnt.cleTel(t); if (c) deja.push(c); }); }); });
  var fiches = AnnEnt.versFiches(AnnEnt.fusionner(s.sources), deja), res = { fiches: fiches, avertissements: s.avert };
  try { var j = JSON.stringify(res); if (j.length < 95000) cache.put('ANN_ENTREPRISES', j, 300); } catch (e) { /* trop gros : pas de cache */ }
  return res;
}
