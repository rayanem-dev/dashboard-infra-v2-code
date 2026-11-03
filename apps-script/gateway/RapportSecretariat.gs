/**
 * Encadré « Activité du secrétariat — aujourd'hui » du rapport journalier consolidé, envoyé AU SECRÉTARIAT SEULEMENT (jamais aux chefs de service, au chef de division ni aux copies des agents).
 * Lignes (chacune réglable dans Paramètres › Options, groupe « Rapport journalier — secrétariat ») : prises en charge établies (avec le détail par entreprise),
 * autorisations d'accès (avec les véhicules comptés), documents reçus au secrétariat. Toujours affiché, même à zéro ; « aujourd'hui » seulement.
 * Partie PURE testée en Node (test/rapportsecretariat.test.js), puis la lecture des journaux.
 */
var RapportSecretariat = (function () {
  function immat(s) { var t = String(s == null ? '' : s).toUpperCase().replace(/[^0-9A-Z]/g, ''); return /^\d{4,}/.test(t) ? t : ''; }
  function entreprise(p) { var m = String(p || '').split(' - ').map(function (x) { return x.trim(); }); return (m.length > 1 ? m[1] : m[0]) || '(sans nom)'; }
  /**
   * pec = Journal_PEC en texte (en-tête comprise : date, prestataire, base, documents, nom, prenom, fonction, vehicule, immatriculation…) ;
   * envois = [{ date 'AAAA-MM-JJ', action, email, detail }] du journal du portail ; jour = 'AAAA-MM-JJ' ;
   * o = { boites: [adresses du secrétariat en minuscules], estPrestataire: function (email) → booléen, lignes: { pec, autorisations, recus } (booléens) }.
   */
  function calculer(pec, envois, jour, o) {
    o = o || {}; var l = o.lignes || { pec: true, autorisations: true, recus: true }, r = { pec: null, autorisations: null, recus: null };
    var groupes = {}, ordre = [], v = pec || [], h = (v[0] || []).map(function (x) { return String(x).toLowerCase(); });
    var iD = h.indexOf('date'), iP = h.indexOf('prestataire'), iDoc = h.indexOf('documents'), iI = h.indexOf('immatriculation');
    for (var i = 1; i < v.length; i += 1) {
      var x = v[i]; if (!x || String(x[iD] == null ? '' : x[iD]).slice(0, 10) !== jour) continue;
      var cle = String(x[iD]) + '|' + x[iP], g = groupes[cle]; if (!g) { g = groupes[cle] = { entreprise: entreprise(x[iP]), docs: String(x[iDoc] || ''), personnes: 0, immats: {} }; ordre.push(cle); }
      g.personnes += 1; if (iI >= 0 && immat(x[iI])) g.immats[immat(x[iI])] = 1;
    }
    if (l.pec) {
      var ent = {}, total = 0, pers = 0; ordre.forEach(function (k) { var g = groupes[k]; if (!/PEC/i.test(g.docs)) return; total += 1; pers += g.personnes; var e = ent[g.entreprise] || (ent[g.entreprise] = { nom: g.entreprise, demandes: 0, personnes: 0 }); e.demandes += 1; e.personnes += g.personnes; });
      r.pec = { total: total, personnes: pers, entreprises: Object.keys(ent).map(function (k) { return ent[k]; }).sort(function (a, b) { return b.demandes - a.demandes || b.personnes - a.personnes || a.nom.localeCompare(b.nom, 'fr'); }) };
    }
    if (l.autorisations) {
      var nb = 0, veh = {}; ordre.forEach(function (k) { var g = groupes[k]; if (!/Autorisation/i.test(g.docs)) return; nb += 1; Object.keys(g.immats).forEach(function (m) { veh[m] = 1; }); });
      r.autorisations = { demandes: nb, vehicules: Object.keys(veh).length };
    }
    if (l.recus) {
      var rc = { total: 0, prestataires: 0, division: 0, pec: 0, autorisations: 0, macarons: 0, autres: 0 }, bo = (o.boites || []).map(function (b) { return String(b).toLowerCase(); });
      (envois || []).forEach(function (e) {
        if (!e || e.action !== 'diffusion' || String(e.date).slice(0, 10) !== jour) return;
        var det = String(e.detail || '').toLowerCase(); if (!bo.some(function (b) { return det.indexOf(b) >= 0; })) return;
        var nom = String(e.detail || '').split(' → ')[0].replace(/^.*—\s*/, '').trim();
        rc.total += 1; if (o.estPrestataire && o.estPrestataire(e.email)) rc.prestataires += 1; else rc.division += 1;
        if (/^PEC_/i.test(nom)) rc.pec += 1; else if (/^Autorisation_/i.test(nom)) rc.autorisations += 1; else if (/^Macaron_/i.test(nom)) rc.macarons += 1; else rc.autres += 1;
      });
      r.recus = rc;
    }
    return r;
  }
  return { calculer: calculer };
})();
if (typeof module !== 'undefined') module.exports = RapportSecretariat;

/** Lit les journaux et calcule l'encadré du jour ; null si l'encadré est coupé dans Paramètres ou si rien ne peut être lu. Ne bloque jamais l'envoi. */
function secretariatActivite_(jour) {
  try {
    if (!optionActive_('rapport_sec.encadre')) return null;
    var l = { pec: optionActive_('rapport_sec.pec'), autorisations: optionActive_('rapport_sec.autorisations'), recus: optionActive_('rapport_sec.recus') };
    if (!l.pec && !l.autorisations && !l.recus) return null;
    var pec = [], shp = SpreadsheetApp.openById(PEC_SS_ID).getSheetByName('Journal_PEC'); if (shp && shp.getLastRow() > 1) pec = shp.getDataRange().getDisplayValues();
    var envois = [], shj = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Journal');
    if (shj && shj.getLastRow() > 1) { var debut = Math.max(2, shj.getLastRow() - 3999); shj.getRange(debut, 1, shj.getLastRow() - debut + 1, 4).getValues().forEach(function (x) { if (x[1] === 'diffusion') envois.push({ date: x[0] instanceof Date ? Utilities.formatDate(x[0], 'Africa/Algiers', 'yyyy-MM-dd') : String(x[0]).slice(0, 10), action: 'diffusion', email: String(x[2] || '').toLowerCase(), detail: String(x[3] || '') }); }); }
    var presta = {}; Store.table('Utilisateurs').forEach(function (u) { if (Droits.roleCanon(u.role) === 'prestataire') presta[String(u.email || '').toLowerCase()] = 1; });
    diffusionConfig_();
    var boites = Diffusion.SECRETARIAT.map(function (b) { return b.email; }).concat(parametreAdresses_('rapports.boites_secretariat').map(function (b) { return b.email; }));
    return RapportSecretariat.calculer(pec, envois, jour, { boites: boites, estPrestataire: function (e) { return !!presta[String(e).toLowerCase()]; }, lignes: l });
  } catch (e) { return null; }
}
