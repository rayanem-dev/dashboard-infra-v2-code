/**
 * Lecture de la liste nominative d'une demande de prise en charge (texte issu de l'OCR) : nom, prénom, fonction.
 * Fonctions pures (pas de service Google) : testées avec Node (test/lecture.test.js).
 *
 * Reconnaît :
 *  - un vrai tableau (en-têtes NOM / PRÉNOM / FONCTION, dans n'importe quel ordre, fautes d'OCR d'une lettre tolérées) : pecLireTableau_(lignes) ;
 *  - des lignes de texte « 1  SIDHOUM  BADERDDINE  02/08/1985  MACON  1098… » (la date de naissance sépare les noms de la fonction),
 *    ou une cellule par ligne (le texte d'un tableau mal reconstruit) ;
 *  - de simples lignes « Nom Prénom ».
 */
function pecNorm_(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9' \-\/.]/g, ' ').replace(/\s+/g, ' ').trim(); }
function pecMot_(w) { return w.split(/([\-'’])/).map(function (x) { return x.length > 1 || /[A-Za-zÀ-ÿ]/.test(x) ? x.charAt(0).toUpperCase() + x.slice(1).toLowerCase() : x; }).join(''); }
function pecCap_(s) { return String(s || '').trim().replace(/\s+/g, ' ').split(' ').map(pecMot_).join(' '); }
function pecFonction_(s) { var t = String(s || '').replace(/[|_]+/g, ' ').replace(/\s+/g, ' ').trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : ''; }
/** Distance d'édition (OCR : « PRENQM » ≈ « PRENOM »). */
function pecDist_(a, b) {
  var m = [], i, j; for (i = 0; i <= a.length; i += 1) { m[i] = [i]; } for (j = 1; j <= b.length; j += 1) m[0][j] = j;
  for (i = 1; i <= a.length; i += 1) for (j = 1; j <= b.length; j += 1) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
  return m[a.length][b.length];
}
function pecEntete_(cellule) {
  var t = pecNorm_(cellule).replace(/[^a-z]/g, ''); if (!t) return '';
  if (t.indexOf('prenom') >= 0 || pecDist_(t, 'prenom') <= 1) return 'prenom';
  if (t.indexOf('fonction') >= 0 || t.indexOf('poste') >= 0 || t.indexOf('profession') >= 0 || (t.length >= 6 && pecDist_(t, 'fonction') <= 2)) return 'fonction';
  if (t === 'nom' || t.indexOf('nom') === 0 && t.length <= 6 || pecDist_(t, 'nom') <= 1 && t.length <= 4) return 'nom';
  return '';
}
/** `lignes` : tableau de lignes, chaque ligne = tableau de textes de cellules. Retourne [{ nom, prenom, fonction }]. */
function pecLireTableau_(lignes) {
  var out = [], h = -1, col = {}, i, c;
  for (i = 0; i < Math.min(4, lignes.length) && h < 0; i += 1) {
    var essai = {}; lignes[i].forEach(function (x, k) { var e = pecEntete_(x); if (e && essai[e] === undefined) essai[e] = k; });
    if (essai.nom !== undefined && essai.prenom !== undefined) { h = i; col = essai; }
  }
  if (h < 0) return out;
  for (i = h + 1; i < lignes.length; i += 1) {
    var l = lignes[i]; if (l.length <= Math.max(col.nom, col.prenom)) continue;
    var nom = String(l[col.nom] || '').replace(/\s+/g, ' ').trim(), prenom = String(l[col.prenom] || '').replace(/\s+/g, ' ').trim();
    if (!nom || !prenom || !/[A-Za-zÀ-ÿ]{2}/.test(nom + prenom) || pecEnteteMots_(nom + ' ' + prenom)) continue;
    out.push({ nom: pecCap_(nom), prenom: pecCap_(prenom), fonction: col.fonction !== undefined ? pecFonction_(l[col.fonction]) : '' });
  }
  return out;
}
var PEC_DATE_ = /(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{4})/;
/** Une date de naissance plausible : âge d'au moins 15 ans (écarte la date de la lettre, « Le : 21/10/2026 »). */
function pecNaissance_(m) { var a = Number(m[3]); return a >= 1930 && a <= new Date().getFullYear() - 15; }
function pecNumeros_(t) { return String(t).replace(/\b\d[\d\s]{7,}\b/g, ' ').replace(/\b\d{5,}\b/g, ' '); }
/** Mots d'en-tête de colonne (jamais un nom de personne). */
function pecEnteteMots_(txt) { var t = pecNorm_(txt).split(' ').filter(Boolean); return t.length > 0 && t.every(function (w) { return /^(mat|matricule|nom|prenom|prenoms|date|nais|nats|naits|naiss|naissance|fonction|poste|n|no|ntn|nin|num|numero|liste|nominative|n°)$/.test(w.replace(/[^a-z0-9°]/g, '')) || !/[a-z]{2}/.test(w); }); }
function pecIdentite_(avant, apres) {
  var mots = String(avant).replace(/^[\s|\-–•*]*(?:\d{1,3}\s*[.\-)]?\s+)?/, '').replace(/[|_]+/g, ' ').trim().split(/\s+/).filter(function (w) { return /[A-Za-zÀ-ÿ]/.test(w); });
  if (mots.length < 2 || pecEnteteMots_(mots.join(' '))) return null;
  return { nom: pecCap_(mots[0]), prenom: pecCap_(mots.slice(1).join(' ')), fonction: pecFonction_(pecNumeros_(apres)) };
}
/** Texte lu colonne par colonne (l'OCR vide d'abord toute la colonne NOM, puis PRÉNOM, puis FONCTION…) : on recolle les colonnes ligne à ligne. */
function pecLireColonnes_(lignes) {
  var marques = [], i;
  for (i = 0; i < lignes.length; i += 1) {
    var mots = lignes[i].split(/\s+/);
    if (mots.length <= 3 && pecEnteteMots_(lignes[i])) marques.push({ i: i, type: pecEntete_(lignes[i].replace(/\bnais\w*|\bdate\b/gi, '').trim()) || (pecEntete_(lignes[i]) || '') });
  }
  var cols = {}, k;
  for (k = 0; k < marques.length; k += 1) {
    var m = marques[k]; if (!m.type || cols[m.type]) continue;
    var fin = k + 1 < marques.length ? marques[k + 1].i : lignes.length, vals = lignes.slice(m.i + 1, fin).filter(function (x) { return /[A-Za-zÀ-ÿ]{2}/.test(x) && !pecEnteteMots_(x); });
    cols[m.type] = vals;
  }
  if (!cols.nom || !cols.prenom || cols.nom.length < 2 || cols.nom.length !== cols.prenom.length) return [];
  var fct = cols.fonction && cols.fonction.length === cols.nom.length ? cols.fonction : null;
  return cols.nom.map(function (n, j) { return { nom: pecCap_(n), prenom: pecCap_(cols.prenom[j]), fonction: fct ? pecFonction_(fct[j]) : '' }; });
}
/**
 * Formulations de liste en phrases (courriel d'une entreprise) : « 1- CHENNA ILYAS en qualité Manoeuvre ».
 * Pour apprendre une nouvelle formulation : ajouter ici une expression régulière à 2 groupes (identité, fonction).
 */
var PEC_FORMULES_ = [
  /^\s*(?:\d{1,2}\s*[-–—.)]\s*|[-–—•*]\s*)(.+?)\s+(?:en\s+qualit[ée](?:\s+d[e'’]\s*)?|en\s+tant\s+qu[e'’]\s*|comme)\s+(.+?)\s*$/i,
  /^\s*(?:\d{1,2}\s*[-–—.)]\s*|[-–—•*]\s*)([A-ZÀ-Ý][A-ZÀ-Ý'\- ]+?)\s*[:\-–—]\s*(?:fonction\s*:?\s*)?([A-Za-zÀ-ÿ][^,;]*)\s*$/
];
function pecLireFormules_(lignes) {
  var out = [];
  lignes.forEach(function (l) {
    for (var k = 0; k < PEC_FORMULES_.length; k += 1) {
      var m = PEC_FORMULES_[k].exec(l); if (!m) continue;
      var mots = m[1].replace(/\s+/g, ' ').trim().split(' ').filter(function (w) { return /[A-Za-zÀ-ÿ]/.test(w); });
      if (mots.length < 2 || mots.length > 5 || pecEnteteMots_(mots.join(' '))) continue;
      var fonction = m[2].split(/[,;(]/)[0].replace(/\.$/, '').trim();            // « Manoeuvre, en vue de la reprise… » → « Manoeuvre »
      out.push({ nom: pecCap_(mots[0]), prenom: pecCap_(mots.slice(1).join(' ')), fonction: pecFonction_(fonction) });
      return;
    }
  });
  return out;
}
/**
 * « Formulaire de demande autorisation d'accès de véhicule » : colonnes nom · prénom · fonction · type de véhicule · immatriculation · accompagné.
 * L'OCR rend ce tableau de trois façons : une ligne par rangée, une cellule par ligne (rangée après rangée), ou colonne après colonne (tous les noms, puis tous les prénoms…).
 * Une immatriculation (00164/216/30) ou une année (2022, engins) clôt chaque rangée. Retourne [{ nom, prenom, fonction, typeVehicule, immatriculation }].
 */
var PEC_IMMAT_ = /^\s*\d{2,6}\s*[\/\-.]\s*\d{3}\s*[\/\-.]\s*\d{2}\s*$/, PEC_ANNEE_ = /^\s*(?:19|20)\d{2}\s*$/;
var PEC_FONCTIONS_ = /^(chauffeur|conducteur|mecanicien|electricien|soudeur|macon|manoeuvre|operateur|technicien|gardien|peintre|plombier|ferrailleur|coffreur|grutier|pelliste|cariste|aide)/;
function pecEstImmat_(s) { return PEC_IMMAT_.test(s) || PEC_ANNEE_.test(s); }
function pecEstFormulaireVehicules_(texte) { var t = pecNorm_(texte); return t.indexOf('immatricul') >= 0 && (t.indexOf('type de v') >= 0 || t.indexOf('vehicule') >= 0); }
/** Ligne d'en-tête du tableau, de titre ou de rubrique : jamais une rangée. */
function pecEnteteVehicule_(l) {
  var n = pecNorm_(l); if (!n) return true;
  if (/formulaire|autorisation|entreprise|contrat|demande/.test(n)) return true;
  return n.split(' ').every(function (w) { return /^(nom|prenom|prenoms|fonction|type|de|du|vehicule|vehicules|immatriculation|immat|accompagne|accompagnes|n|no)$/.test(w); });
}
function pecRangeeBrute_(nom, prenom, fonction, type) {
  nom = String(nom || '').replace(/\s+/g, ' ').trim(); prenom = String(prenom || '').replace(/\s+/g, ' ').trim();
  if (!/[A-Za-zÀ-ÿ]{2}/.test(nom) || !/[A-Za-zÀ-ÿ]{2}/.test(prenom)) return null;
  return { nom: pecCap_(nom), prenom: pecCap_(prenom), fonction: pecFonction_(fonction), typeVehicule: String(type || '').replace(/\s+/g, ' ').trim(), immatriculation: '' };
}
function pecRangeeVehicule_(c) {
  c = c.map(function (x) { return String(x).replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  if (c.length < 3) return null;
  if (c.length >= 5) return pecRangeeBrute_(c[0], c[1], c[2], c.slice(3).join(' '));
  if (c.length === 4) return pecRangeeBrute_(c[0], c[1], c[2], c[3]);
  return pecRangeeBrute_(c[0], c[1], '', c[2]);
}
function pecLireVehicules_(lignes) {
  var out = [], cellules = [], i;
  lignes.forEach(function (l) {
    var ligne = String(l).replace(/\s+/g, ' ').trim(), m = /^(.+?)\s+(\d{2,6}\s*[\/\-.]\s*\d{3}\s*[\/\-.]\s*\d{2}|(?:19|20)\d{2})(?:\s+.*)?$/.exec(ligne);
    if (m && m[1].split(' ').length >= 3 && !pecEnteteVehicule_(m[1])) {   // une rangée entière sur une ligne : « messoudi omrane chauffeur Camion hino 00164/216/30 »
      var t = m[1].split(' '), f = -1; for (i = 2; i < t.length && f < 0; i += 1) if (PEC_FONCTIONS_.test(pecNorm_(t[i]))) f = i;
      var r = f > 0 ? pecRangeeBrute_(t[0], t.slice(1, f).join(' '), t[f], t.slice(f + 1).join(' ')) : pecRangeeBrute_(t[0], t[1], t[2], t.slice(3).join(' '));
      if (r) { r.immatriculation = m[2].replace(/\s+/g, ''); cellules.push({ rangee: r }); }
      return;
    }
    if (pecEnteteVehicule_(ligne)) return;
    cellules.push({ t: ligne });
  });
  i = 0;
  while (i < cellules.length) {
    if (cellules[i].rangee) { out.push(cellules[i].rangee); i += 1; continue; }
    var debut = i, j = i; while (j < cellules.length && cellules[j].t !== undefined && !pecEstImmat_(cellules[j].t)) j += 1;
    if (j >= cellules.length || cellules[j].t === undefined) { i = j; continue; }
    var k = j; while (k < cellules.length && cellules[k].t !== undefined && pecEstImmat_(cellules[k].t)) k += 1;   // série d'immatriculations consécutives
    var n = k - j, avant = cellules.slice(debut, j).map(function (x) { return x.t; });
    if (n >= 2) {   // colonne après colonne : noms, prénoms, fonctions, types, puis immatriculations
      if (avant.length >= 4 * n) {
        var b = avant.slice(avant.length - 4 * n);
        for (var q = 0; q < n; q += 1) { var rc = pecRangeeVehicule_([b[q], b[n + q], b[2 * n + q], b[3 * n + q]]); if (rc) { rc.immatriculation = cellules[j + q].t.replace(/\s+/g, ''); out.push(rc); } }
      }
    } else {        // cellule par cellule : la rangée se termine à son immatriculation
      var rr = pecRangeeVehicule_(avant); if (rr) { rr.immatriculation = cellules[j].t.replace(/\s+/g, ''); out.push(rr); }
    }
    i = k;
  }
  return out;
}
/** Texte brut (lignes) → personnes. */
function pecLireTexte_(texte) {
  var lignes = String(texte || '').split(/\r?\n/).map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean), out = [], i, m;
  // formulaire d'autorisation d'accès de véhicule (nom, prénom, fonction, type, immatriculation)
  if (pecEstFormulaireVehicules_(String(texte || ''))) { out = pecLireVehicules_(lignes); if (out.length) return out; }
  // 0) liste en phrases : « 1- NOM PRENOM en qualité Fonction »
  out = pecLireFormules_(lignes); if (out.length) return out;
  // 1) une ligne par personne, la date de naissance sépare identité et fonction
  lignes.forEach(function (l, k) {
    m = PEC_DATE_.exec(l); if (!m || m.index < 0 || !pecNaissance_(m)) return;
    var avant = l.slice(0, m.index), apres = l.slice(m.index + m[0].length);
    if (/:/.test(avant)) return;
    var p = avant.trim().length >= 3 ? pecIdentite_(avant, apres) : null;
    if (!p && k > 0 && /[A-Za-zÀ-ÿ]{3}/.test(pecNumeros_(apres))) {   // l'OCR a séparé l'identité (ligne précédente) de la date et de la fonction (qui suit sur la même ligne)
      var prec = lignes[k - 1]; if (!PEC_DATE_.test(prec)) p = pecIdentite_(prec, apres);
    }
    if (p) out.push(p);
  });
  if (out.length) return out;
  // 1 bis) lecture colonne par colonne
  out = pecLireColonnes_(lignes); if (out.length) return out;
  // 2) une cellule par ligne, dans l'ordre du tableau : [n°] nom, prénom, date de naissance, fonction, numéro (les en-têtes et les numéros égarés sont ignorés)
  for (i = 0; i < lignes.length; i += 1) {
    m = PEC_DATE_.exec(lignes[i]); if (!m || lignes[i].replace(PEC_DATE_, '').trim().length > 2 || !pecNaissance_(m)) continue;
    var j = i - 1, ident = [];
    while (j >= 0 && ident.length < 2 && !PEC_DATE_.test(lignes[j])) {
      if (/[A-Za-zÀ-ÿ]{2}/.test(lignes[j]) && !pecEnteteMots_(lignes[j])) ident.unshift(lignes[j]); else if (!pecEnteteMots_(lignes[j]) && !/^\d{1,3}$/.test(lignes[j])) break;
      else if (/^\d{1,3}$/.test(lignes[j]) && ident.length) break;
      j -= 1;
    }
    if (ident.length !== 2) continue;
    var f = '', q = i + 1; if (q < lignes.length && /[A-Za-zÀ-ÿ]{3}/.test(lignes[q]) && !PEC_DATE_.test(lignes[q]) && !pecEnteteMots_(lignes[q])) f = pecFonction_(lignes[q]);
    out.push({ nom: pecCap_(ident[0]), prenom: pecCap_(ident[1]), fonction: f });
  }
  if (out.length) return out;
  // 3) lignes « Nom Prénom » seules
  var re = /^\s*(?:[-–—•*]\s*|\d{1,2}[\.\)]\s*)?([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'\-]*)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'\-]*)\s*$/;
  lignes.forEach(function (l) { var x = re.exec(l); if (x) out.push({ nom: pecCap_(x[1]), prenom: pecCap_(x[2]), fonction: '' }); });
  return out;
}
/** Date de début : formules habituelles ; à défaut la date de la lettre (« Le : 21/10/2026 »). */
function pecLireDate_(texte) {
  var pats = [/pr[ée]vu\s+le\s*:?\s*(\d{1,2}\s*[\/\-]\s*\d{1,2}\s*[\/\-]\s*\d{4})/i, /ceci est du\s*:?\s*(\d{2}[\/\-]\d{2}[\/\-]\d{4})/i, /à compter du\s*:?\s*(\d{2}[\/\-]\d{2}[\/\-]\d{4})/i, /a compter du\s*:?\s*(\d{2}[\/\-]\d{2}[\/\-]\d{4})/i,
    /prise en charge[^\.]*?du\s*:?\s*(\d{2}[\/\-]\d{2}[\/\-]\d{4})/i, /\ble\s*:\s*(\d{1,2}\s*[\/\-]\s*\d{1,2}\s*[\/\-]\s*\d{4})/i];
  for (var k = 0; k < pats.length; k += 1) { var m = String(texte || '').match(pats[k]); if (m) return m[1].replace(/\s+/g, '').replace(/-/g, '/'); }
  return null;
}

/** Service du projet (colonne « Service » du Suivi CPM) → émputation de la liste (accents, casse et « Service » en tête indifférents), '' si aucune ne correspond. */
function pecServiceVersEmputation_(service, emputations) {
  var n = pecNorm_(service).replace(/^service\s+/, ''); if (!n) return '';
  for (var i = 0; i < emputations.length; i += 1) { var e = pecNorm_(emputations[i]).replace(/^service\s+/, ''); if (e === n || e.indexOf(n) >= 0 || n.indexOf(e) >= 0) return emputations[i]; }
  return '';
}

/** Clé d'une entreprise pour se souvenir de sa base : 2e partie de « N° - Entreprise - Intitulé », sans accents ni casse. */
function pecCleEntreprise_(prestataire) { var p = String(prestataire || '').split(' - '); return pecNorm_(p.length > 1 ? p[1] : p[0]); }

/** N° de contrat cité dans le texte (« Contrat N° I/80/RNS/INFRA/2026 »), '' si absent. */
function pecLireContrat_(texte) {
  var t = String(texte || '').replace(/\s*\n\s*/g, ' '), m = /contrat\s*(?:n[°ºo]?\.?)?\s*:?\s*([A-Z0-9][A-Z0-9\/.\-]*\d)/i.exec(t);
  if (m && /\d[\/.\-]/.test(m[1]) ) return m[1];
  var v = /contrat\s*:?\s*[A-Z]?\s*(\d{1,3})\s*\/\s*RNS\s*\/\s*INFRA\s*\/?\s*(\d{4})/i.exec(t);   // « N du contrat I 54 /RNS/INFRA 2025 » (écriture manuscrite d'entreprise)
  if (v) return 'I/' + v[1] + '/RNS/INFRA/' + v[2];
  return m ? m[1] : '';
}
/** Forme comparable d'un n° de contrat : « I/80/RNS/INFRA/2026 » et « 80.INFRA.26 » donnent tous deux « 80-26 ». */
function pecCleContrat_(c) {
  var g = String(c || '').match(/\d+/g); if (!g || g.length < 2) return '';
  var an = g[g.length - 1]; if (an.length === 4) an = an.slice(2);
  return String(Number(g[0])) + '-' + an;
}

/** Organismes hors Suivi CPM (ex. une division Sonatrach) : option « ORGANISME - Nom - Détail » ; le nom et le détail ne contiennent jamais « - » seul (c'est le séparateur de la liste). */
var PEC_ORGANISME = 'ORGANISME';
function pecOptionOrganisme_(nom, detail) {
  var net = function (t) { return String(t || '').replace(/\s+/g, ' ').replace(/\s-\s/g, ' – ').trim(); };
  nom = net(nom); detail = net(detail);
  if (!nom) return '';
  return PEC_ORGANISME + ' - ' + nom + (detail ? ' - ' + detail : '');
}
/** Une prise en charge sans contrat dans le Suivi CPM : « Visite sur site » ou un organisme (la date de fin vient de la date de départ saisie). */
function pecSansContrat_(option) { var t = String(option || '').trim(); return t.indexOf('Visite sur site') === 0 || t.indexOf(PEC_ORGANISME + ' - ') === 0; }
