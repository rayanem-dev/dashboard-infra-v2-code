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
/** Immatriculation rendue avec des tirets : 00164/216/30 → 00164-216-30 (une année seule reste telle quelle). */
function pecImmatTexte_(t) { return String(t || '').replace(/\s+/g, '').replace(/[\/.]/g, '-'); }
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
/** En-tête de colonne seule (« nom prénom », « Type de véhicule », « accompagné »…) : met fin au bloc de titre du formulaire. */
function pecEnteteStricte_(l) {
  var n = pecNorm_(l); return !!n && n.split(' ').every(function (w) { return /^(nom|prenom|prenoms|fonction|type|de|du|vehicule|vehicules|immatriculation|immat|accompagne|accompagnes)$/.test(w); });
}
function pecLireVehicules_(lignes) {
  var cellules = [], titre = false, out = [], i;
  lignes.forEach(function (l) {
    var ligne = String(l).replace(/\s+/g, ' ').trim().replace(/(\d{2,6})\s*([\/\-.])\s*(\d{3})\s*\2\s*(\d{2})\b/g, '$1/$3/$4');   // « 00164 / 216 / 30 » → « 00164/216/30 »
    if (!ligne) return;
    if (/formulaire/.test(pecNorm_(ligne))) { titre = true; return; }   // titre, entreprise, n° du contrat : ignorés jusqu'à l'en-tête du tableau (chaque page recommence par son titre)
    if (pecEnteteStricte_(ligne)) { titre = false; return; }
    if (titre || pecEnteteVehicule_(ligne)) return;
    cellules.push(ligne);
  });
  // colonne après colonne : une série d'au moins 2 immatriculations seules, précédée de 4 colonnes de même longueur
  var estSeule = function (x) { return pecEstImmat_(x); }, run = false;
  for (i = 0; i + 1 < cellules.length; i += 1) if (estSeule(cellules[i]) && estSeule(cellules[i + 1])) run = true;
  if (run) {
    i = 0;
    while (i < cellules.length) {
      var j = i; while (j < cellules.length && !estSeule(cellules[j])) j += 1;
      var k = j; while (k < cellules.length && estSeule(cellules[k])) k += 1;
      var n = k - j; if (n < 1) break;
      var avant = cellules.slice(i, j);
      if (n >= 2 && avant.length >= 4 * n) {
        var bl = avant.slice(avant.length - 4 * n);
        for (var q = 0; q < n; q += 1) { var rc = pecRangeeBrute_(bl[q], bl[n + q], bl[2 * n + q], bl[3 * n + q]); if (rc) { rc.immatriculation = pecImmatTexte_(cellules[j + q]); out.push(rc); } }
      } else if (n === 1) { var r1 = pecRangeeVehicule_(avant); if (r1) { r1.immatriculation = pecImmatTexte_(cellules[j]); out.push(r1); } }
      i = k;
    }
    return out;
  }
  // flot de mots : l'OCR colle parfois deux cellules sur une ligne (« Mohamed amine chauffeur », « Camion hyundai 00270/217/30 ») ; chaque rangée finit à son immatriculation
  var mots = cellules.join(' ').split(' ').filter(Boolean), seg = [];
  mots.forEach(function (t) {
    var immat = PEC_IMMAT_.test(t) || (PEC_ANNEE_.test(t) && seg.length >= 3);
    if (!immat) { seg.push(t); return; }
    var f = -1; for (var x = 2; x < seg.length && f < 0; x += 1) if (PEC_FONCTIONS_.test(pecNorm_(seg[x]))) f = x;
    var r = f > 0 ? pecRangeeBrute_(seg[0], seg.slice(1, f).join(' '), seg[f], seg.slice(f + 1).join(' ')) : (seg.length >= 3 ? pecRangeeBrute_(seg[0], seg[1], seg[2], seg.slice(3).join(' ')) : null);
    if (r) { r.immatriculation = pecImmatTexte_(t); out.push(r); }
    seg = [];
  });
  return out;
}
/**
 * Prise en charge : une personne n'a droit qu'à UNE ligne, même saisie deux fois (nom et prénom identiques, accents et casse indifférents, nom et prénom inversés compris).
 * La première ligne est gardée ; ses cases vides (fonction, base…) sont complétées par la répétition. Retourne { personnes, ignores: [« NOM Prénom »] }.
 * (Règle propre à la prise en charge : pour les autorisations d'accès, un chauffeur peut figurer sur plusieurs véhicules.)
 */
function pecDedoublonner_(personnes) {
  var vus = {}, out = [], ignores = [];
  (personnes || []).forEach(function (p) {
    var cle = pecNorm_(String(p.nom || '') + ' ' + String(p.prenom || '')).split(' ').filter(Boolean).sort().join(' ');
    if (!cle) { out.push(p); return; }
    var i = vus[cle];
    if (i === undefined) { vus[cle] = out.length; out.push(Object.assign({}, p)); return; }
    var a = out[i]; Object.keys(p).forEach(function (k) { if (!String(a[k] == null ? '' : a[k]).trim() && String(p[k] == null ? '' : p[k]).trim()) a[k] = p[k]; });
    ignores.push((String(p.nom || '').trim() + ' ' + String(p.prenom || '').trim()).trim());
  });
  return { personnes: out, ignores: ignores };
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

if (typeof module !== 'undefined') module.exports = { pecNorm_, pecDedoublonner_, pecSansContrat_, PEC_ORGANISME };
