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
      var rc = { total: 0, prestataires: 0, division: 0, pec: 0, autorisations: 0, macarons: 0, requetes: 0, dotations: 0, bons: 0, fiches: 0, autres: 0, liste: [] }, bo = (o.boites || []).map(function (b) { return String(b).toLowerCase(); }), par = {}, APPS = o.apps || {};
      (envois || []).forEach(function (e) {
        if (!e || (e.action !== 'diffusion' && e.action !== 'diffusion_externe') || String(e.date).slice(0, 10) !== jour) return;
        var det = String(e.detail || '').toLowerCase(); if (!bo.some(function (b) { return det.indexOf(b) >= 0; })) return;
        var ext = e.action === 'diffusion_externe', sujet = String(e.detail || '').split(' → ')[0], nom = sujet.replace(/^.*?—\s*/, '').trim();
        var id = ext ? { nom: APPS[e.email] || e.email, service: '', prestataire: false, entreprise: '', application: true } : ((o.identifier && o.identifier(e.email)) || { nom: e.email, service: '', prestataire: !!(o.estPrestataire && o.estPrestataire(e.email)), entreprise: '' });
        var type = ext ? (/^requ[eê]te transport/i.test(sujet) ? 'requetes' : /^dotation/i.test(sujet) ? 'dotations' : /^bon de sortie/i.test(sujet) ? 'bons' : /^fiche d.[ée]valuation/i.test(sujet) ? 'fiches' : 'autres')
          : /^PEC_/i.test(nom) ? 'pec' : /^Autorisation_/i.test(nom) ? 'autorisations' : /^Macaron_/i.test(nom) ? 'macarons' : 'autres', m = ext ? null : /^(?:PEC|Autorisation|Macaron)_(.+?)_\d{2}-\d{2}-\d{4}/i.exec(nom), conc = m ? m[1].replace(/_/g, ' ') : '';
        rc.total += 1; if (id.prestataire) rc.prestataires += 1; else rc.division += 1; rc[type] += 1;
        var k = (ext ? 'app:' : '') + String(e.email).toLowerCase(), x = par[k] || (par[k] = { nom: id.nom || e.email, prestataire: !!id.prestataire, application: !!id.application, detail: id.application ? 'application' : id.prestataire ? (id.entreprise || 'prestataire') : (id.service || 'Division'), n: 0, docs: {} });
        x.n += 1; var kd = type + '|' + conc; x.docs[kd] = x.docs[kd] || { type: type, entreprise: conc, n: 0 }; x.docs[kd].n += 1;
      });
      rc.liste = Object.keys(par).map(function (k) { var x = par[k]; return { nom: x.nom, prestataire: x.prestataire, application: x.application, detail: x.detail, n: x.n, docs: Object.keys(x.docs).map(function (d) { return x.docs[d]; }).sort(function (a, b) { return b.n - a.n; }) }; })
        .sort(function (a, b) { return b.n - a.n || a.nom.localeCompare(b.nom, 'fr'); });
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
    var docs = optionActive_('rapport_sec.documents');
    if (!l.pec && !l.autorisations && !l.recus && !docs) return null;
    var pec = [], shp = SpreadsheetApp.openById(PEC_SS_ID).getSheetByName('Journal_PEC'); if (shp && shp.getLastRow() > 1) pec = shp.getDataRange().getDisplayValues();
    var envois = [], shj = SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName('Journal');
    if (shj && shj.getLastRow() > 1) { var debut = Math.max(2, shj.getLastRow() - 3999); shj.getRange(debut, 1, shj.getLastRow() - debut + 1, 4).getValues().forEach(function (x) { if (x[1] === 'diffusion' || x[1] === 'diffusion_externe') envois.push({ date: x[0] instanceof Date ? Utilities.formatDate(x[0], 'Africa/Algiers', 'yyyy-MM-dd') : String(x[0]).slice(0, 10), action: String(x[1]), email: String(x[2] || '').toLowerCase(), detail: String(x[3] || '') }); }); }
    var comptes = {}; Store.table('Utilisateurs').forEach(function (u) { var em = String(u.email || '').toLowerCase(), p = Droits.roleCanon(u.role) === 'prestataire'; comptes[em] = { nom: Annuaire.nomAffichable(u.nom, u.email), service: String(u.service || ''), prestataire: p, entreprise: p ? String(u.portee || u.dependance || '').split(/[;\n]+/)[0].trim() : '' }; });
    diffusionConfig_();
    var boites = Diffusion.SECRETARIAT.map(function (b) { return b.email; }).concat(parametreAdresses_('rapports.boites_secretariat').map(function (b) { return b.email; }));
    var res = RapportSecretariat.calculer(pec, envois, jour, { boites: boites, apps: EnvoiExterne.APPS, estPrestataire: function (e) { return !!(comptes[String(e).toLowerCase()] || {}).prestataire; }, identifier: function (e) { return comptes[String(e).toLowerCase()] || { nom: e, service: '', prestataire: false, entreprise: '' }; }, lignes: l });
    if (docs) { try { res.documents = activiteExtraitJour_(jour); } catch (ed) { res.documents = null; } }   // extrait « Documents établis aujourd'hui » (qui, combien, quoi)
    return res;
  } catch (e) { return null; }
}
