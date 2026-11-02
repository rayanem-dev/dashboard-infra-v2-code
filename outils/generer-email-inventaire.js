// Génère docs/emails/email-saisie-inventaire.html (images en ligne sur le portail) et ...-autonome.html (images intégrées, à coller dans la messagerie).
// Usage : node outils/generer-email-inventaire.js
const fs = require('fs'), path = require('path');
const SITE = 'https://rayanem-dev.github.io/DashBoard-Infra-v2/', DOSSIER = path.join(__dirname, '..', 'img', 'inventaire'), SORTIE = path.join(__dirname, '..', 'docs', 'emails');
const FICHIER_ECARTS = 'https://docs.google.com/spreadsheets/d/15wZpv2gsN9Jbq8xSEvvvOqwK2eseFFp1/edit';
const img = (nom, mode) => mode === 'autonome' ? 'data:image/png;base64,' + fs.readFileSync(path.join(DOSSIER, nom)).toString('base64') : SITE + 'img/inventaire/' + nom;
const etape = (n, titre, texte, nom, alt, mode, rtl) => `
<tr><td style="padding:14px 0 4px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
  <td width="38" valign="top" style="padding-${rtl ? 'left' : 'right'}:10px"><div style="width:32px;height:32px;line-height:32px;border-radius:16px;background:#E85D04;color:#fff;font:800 16px Arial;text-align:center">${n}</div></td>
  <td valign="top" style="font:700 15px Arial,sans-serif;color:#1A1A2E">${titre}<div style="font:400 14px/1.5 Arial,sans-serif;color:#374151;margin-top:3px">${texte}</div></td></tr></table></td></tr>
<tr><td style="padding:4px 0 8px"><img src="${img(nom, mode)}" alt="${alt}" width="560" style="width:100%;max-width:560px;border:1px solid #E5E7EB;border-radius:10px;display:block"></td></tr>`;
const bloc = (rtl, mode) => {
  const t = rtl ? {
    h: 'تعليمات تسجيل المعدّات التي تمّ العثور عليها', bj: 'السلام عليكم جميعًا،',
    intro: 'تكملةً لرسالتنا السابقة حول متابعة الجرد على مستوى قسم البنية التحتية، أصبح تسجيل المعدّات <b>مباشرةً في تطبيق « الجرد » (Inventaire) على البوابة</b> بدلًا من التعديل بالألوان في الملف. يظهر ما تسجّلونه فورًا لدى الجميع ويُحفظ في سجلّ كل معدّة.',
    coord: 'السيد <b>فخار عبد المجيد</b> هو <b>المنسّق الرئيسي</b> للعملية، ويمكنه مساعدتكم <b>في جميع مراحلها</b> (الدخول إلى التطبيق، البحث عن المعدّة، التسجيل، تصحيح الأخطاء). لا تترددوا في الاتصال به.',
    e: [['افتحوا التطبيق', 'ادخلوا إلى البوابة بحسابكم المعتاد ثم اختاروا بطاقة <b>« Inventaire »</b>. تأكدوا من أن السنة المالية المعروضة هي <b>2026</b>.'], ['ابحثوا عن المعدّة', 'اكتبوا رقم الجرد أو التسمية أو الرقم التسلسلي في خانة البحث. تظهر المعدّات غير الموجودة بعلامة حمراء <b>non trouvé 2026</b>.'], ['سجّلوا المعدّة الموجودة', 'تحقّقوا من وجود المعدّة فعليًا ثم اضغطوا على <b dir="ltr">✅ Trouvé : où ?</b> واكتبوا <b>مكانها الحالي</b> (اختاروا من القائمة لتفادي تكرار الأسماء، أو اكتبوه). أضيفوا ملاحظة عند الحاجة ثم اضغطوا <b dir="ltr">Enregistrer</b>. سجّلوا المكان حتى لو لم تتغيّر المعدّة.'], ['تأكّدوا من التسجيل', 'يظهر المكان الجديد في السطر ولدى الجميع، ويُحفظ المكان القديم في السجلّ.']],
    note: 'معدّة لم تجدوها: لا تسجّلوا شيئًا، فتبقى « non trouvé ». وفي حالة الخطأ في التسجيل، أبلغوا المنسّق أو الأمانة لتصحيحه (وحدهما يستطيعان ذلك).',
    delai: '⚠️ الأجل المحدّد: <b>48 ساعة</b> من تاريخ هذه الرسالة لتسجيل نتائجكم حتى نتمكن من إعداد التقرير الشامل.',
    pour: 'للتذكير، سجّل قسم البنية التحتية <b>0 فارق</b> خلال سنة 2025. أعتمد على التزام الجميع لتجديد هذا الإنجاز وبلوغ هدفنا.',
    btn: 'فتح تطبيق الجرد', vid: '▶ شاهدوا الفيديو القصير (حوالي دقيقة)', fic: 'ملف الفوارق (للاطلاع)', fin: 'أبقى تحت تصرفكم لتنسيق هذه العملية.', sig: 'مداني'
  } : {
    h: 'Comment saisir les articles retrouvés', bj: 'Bonjour à tous,',
    intro: 'En complément de notre message précédent sur le suivi de l\'inventaire de la Division Infrastructure, les retours se font désormais <b>directement dans l\'application « Inventaire » du portail</b>, à la place de la modification en couleur dans le fichier. Ce que vous saisissez est visible immédiatement par tous et conservé dans l\'historique de chaque article.',
    coord: '<b>M. Fekhar Abdelmadjid</b> est le <b>coordinateur principal</b> de l\'opération. Il peut vous <b>assister à toutes les étapes</b> (connexion, recherche d\'un article, saisie, correction d\'une erreur). N\'hésitez pas à le solliciter.',
    e: [['Ouvrir l\'application', 'Connectez-vous au portail avec votre compte habituel, puis ouvrez la carte <b>« Inventaire »</b>. Vérifiez que l\'exercice affiché est <b>2026</b>.'], ['Rechercher l\'article', 'Tapez le n° d\'inventaire, la désignation ou le n° de série dans la zone de recherche. Les articles à retrouver portent la pastille rouge <b>non trouvé 2026</b>.'], ['Indiquer où il se trouve', 'Après avoir vérifié sa présence physique, cliquez sur <b>✅ Trouvé : où ?</b> et indiquez son <b>emplacement actuel</b> (choisissez-le dans la liste pour éviter les doublons d\'écriture, ou saisissez-le). Ajoutez un motif si utile, puis <b>Enregistrer</b>. Indiquez l\'emplacement même si l\'article n\'a pas bougé.'], ['Vérifier l\'enregistrement', 'Le nouvel emplacement s\'affiche sur la ligne et chez tous les utilisateurs ; l\'ancien est conservé dans l\'historique.']],
    note: 'Article introuvable : ne saisissez rien, il reste « non trouvé ». En cas d\'erreur de saisie, prévenez le coordinateur ou le secrétariat : eux seuls peuvent corriger.',
    delai: '⚠️ <b>Délai strict : 48 heures</b> à compter de ce message pour saisir vos retours, afin de nous permettre d\'établir le compte rendu global.',
    pour: 'Pour rappel, la Division Infrastructure a réalisé <b>0 écart</b> lors de l\'exercice 2025. Je compte sur l\'implication de chacun pour renouveler cette performance et atteindre notre objectif.',
    btn: 'Ouvrir l\'application Inventaire', vid: '▶ Voir la vidéo (environ 1 minute)', fic: 'Fichier des écarts (consultation)', fin: 'Je reste à votre entière disposition pour coordonner cette opération.', sig: 'Madani'
  };
  const dir = rtl ? ' dir="rtl" lang="ar"' : ' lang="fr"', al = rtl ? 'right' : 'left';
  const alts = rtl ? ['الدخول إلى التطبيق', 'البحث', 'تسجيل المكان', 'النتيجة'] : ['Ouvrir l\'application', 'Rechercher l\'article', 'Indiquer l\'emplacement', 'Résultat'];
  const imgs = ['etape1.png', 'etape2.png', 'etape3.png', 'etape4.png'];
  return `
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"${dir} style="text-align:${al}"><tr><td style="font:400 14.5px/1.55 Arial,Tahoma,sans-serif;color:#1F2937;${rtl ? 'font-size:16px;' : ''}">
  <h2 style="margin:0 0 10px;font:800 20px Arial,Tahoma,sans-serif;color:#1A1A2E">${t.h}</h2>
  <p style="margin:0 0 10px">${t.bj}</p><p style="margin:0 0 12px">${t.intro}</p>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="background:#FFF4EA;border-${rtl ? 'right' : 'left'}:4px solid #E85D04;padding:10px 14px;border-radius:8px">👤 ${t.coord}</td></tr></table>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">${t.e.map((x, i) => etape(i + 1, x[0], x[1], imgs[i], alts[i], mode, rtl)).join('')}</table>
  <p style="margin:6px 0 12px">💡 ${t.note}</p>
  <table role="presentation" cellspacing="0" cellpadding="0" style="margin:6px 0 10px"><tr>
    <td style="background:#E85D04;border-radius:10px"><a href="${SITE}inventaire.html" style="display:inline-block;padding:12px 20px;font:700 15px Arial,Tahoma,sans-serif;color:#fff;text-decoration:none">📦 ${t.btn}</a></td>
    <td width="10"></td><td style="border:2px solid #E85D04;border-radius:10px"><a href="${SITE}img/inventaire/saisie-inventaire.mp4" style="display:inline-block;padding:10px 16px;font:700 14px Arial,Tahoma,sans-serif;color:#E85D04;text-decoration:none">${t.vid}</a></td></tr></table>
  <p style="margin:0 0 10px;font-size:13px">🔗 <a href="${FICHIER_ECARTS}" style="color:#1D4ED8">${t.fic}</a></p>
  <p style="margin:12px 0 8px;padding:10px 14px;background:#FEF3C7;border-radius:8px">${t.delai}</p>
  <p style="margin:0 0 8px">${t.pour}</p><p style="margin:0 0 4px">${t.fin}</p><p style="margin:0;font-weight:700">${t.sig}</p>
</td></tr></table>`;
};
const page = mode => `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Inventaire — comment saisir les articles retrouvés / الجرد — تسجيل المعدّات</title></head>
<body style="margin:0;padding:0;background:#F3F4F6">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F3F4F6"><tr><td align="center" style="padding:18px 8px">
<table role="presentation" width="640" cellspacing="0" cellpadding="0" style="max-width:640px;width:100%;background:#fff;border-radius:14px;overflow:hidden">
  <tr><td style="background:#1A1A2E;padding:16px 24px;font:800 18px Arial,Tahoma,sans-serif;color:#fff">📦 Division Infrastructure RNS — Inventaire 2026 <span style="float:right;font-weight:600">الجرد 2026</span></td></tr>
  <tr><td style="padding:22px 24px">${bloc(false, mode)}</td></tr>
  <tr><td style="padding:0 24px"><hr style="border:0;border-top:2px dashed #D1D5DB;margin:6px 0"></td></tr>
  <tr><td style="padding:22px 24px">${bloc(true, mode)}</td></tr>
  <tr><td style="background:#F9FAFB;padding:12px 24px;font:12px Arial,sans-serif;color:#6B7280;text-align:center">Division Infrastructure RNS · Sonatrach</td></tr>
</table></td></tr></table></body></html>`;
fs.mkdirSync(SORTIE, { recursive: true });
fs.writeFileSync(path.join(SORTIE, 'email-saisie-inventaire.html'), page('ligne')); fs.writeFileSync(path.join(SORTIE, 'email-saisie-inventaire-autonome.html'), page('autonome'));
console.log('ok');
