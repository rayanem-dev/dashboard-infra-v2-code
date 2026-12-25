// Benchmark des prix (apps-script/gateway/Benchmark.gs) : partie pure (BenchmarkDoc.nettoyer) réutilisée telle
// quelle, table SQLite (benchmarks) à la place de l'onglet « Benchmarks » du classeur Marchés.
'use strict';
const path = require('path');
const BenchmarkDoc = require(path.join(__dirname, '..', '..', '..', 'apps-script', 'gateway', 'Benchmark.gs'));

function erreur(msg, code) { return Object.assign(new Error(msg), { code: code || 'ERR' }); }

function creerBenchmark(db, Store, Auth, Droits, Annuaire, Parametres) {
  function acces(u) { return Droits.resolve(u, Store.table('DroitsRole'), Store.table('Exceptions')); }
  function droit(req, min) {
    const u = Auth.userFromToken(req.token);
    if ((acces(u).benchmark || 0) < min) throw erreur('Droits insuffisants', 'DROITS');
    return u;
  }
  function lignes() { return db.prepare('SELECT * FROM benchmarks').all(); }
  function defauts() {
    return { taux: Parametres.parametreNombre('benchmark.taux', 9) / 100, seuil: Parametres.parametreNombre('benchmark.seuil', 20) / 100, nMin: Parametres.parametreNombre('benchmark.nmin', 2), dispersion: Parametres.parametreNombre('benchmark.dispersion', 3), couvertureMin: Parametres.parametreNombre('benchmark.couverture', 50) / 100 };
  }
  function liste(req) {
    const u = droit(req, 1), niv = acces(u).benchmark || 0;
    const l = lignes().map(x => ({ id: String(x.id), titre: String(x.titre), reference: String(x.reference), nb_articles: Number(x.nb_articles) || 0, nb_sources: Number(x.nb_sources) || 0, maj_par: String(x.maj_par), maj_le: String(x.maj_le) }));
    l.sort((a, b) => (a.maj_le < b.maj_le ? 1 : a.maj_le > b.maj_le ? -1 : 0));
    return { benchmarks: l, peut_modifier: niv >= 2, peut_supprimer: niv >= 3, defauts: defauts() };
  }
  function lire(req) {
    droit(req, 1);
    const l = db.prepare('SELECT * FROM benchmarks WHERE id = ?').get(String(req.id));
    if (!l) throw erreur('Benchmark introuvable');
    let doc; try { doc = JSON.parse(String(l.json)); } catch (e) { throw erreur('Benchmark illisible'); }
    doc.id = String(l.id); doc.maj_par = String(l.maj_par); doc.maj_le = String(l.maj_le);
    return { doc };
  }
  function enregistrer(req) {
    const u = droit(req, 2), doc = BenchmarkDoc.nettoyer(req.doc), par = Annuaire.nomAffichable(u.nom, u.email), maintenant = new Date().toISOString();
    const id = String(req.id || ''), ex = id ? db.prepare('SELECT id FROM benchmarks WHERE id = ?').get(id) : null;
    if (id && !ex) throw erreur('Benchmark introuvable');
    const idFinal = ex ? id : require('crypto').randomUUID().slice(0, 8);
    db.prepare(`INSERT INTO benchmarks (id, titre, reference, nb_articles, nb_sources, maj_par, maj_le, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET titre = excluded.titre, reference = excluded.reference, nb_articles = excluded.nb_articles, nb_sources = excluded.nb_sources, maj_par = excluded.maj_par, maj_le = excluded.maj_le, json = excluded.json`)
      .run(idFinal, doc.titre, doc.reference, doc.items.length, doc.sources.length, par, maintenant, JSON.stringify(doc));
    Store.journal(ex ? 'benchmark_maj' : 'benchmark_creation', u.email, doc.titre + ' (' + doc.items.length + ' articles, ' + doc.sources.length + ' source(s))');
    return { id: idFinal, maj_par: par, maj_le: maintenant };
  }
  function supprimer(req) {
    const u = droit(req, 3), id = String(req.id || '');
    const l = db.prepare('SELECT titre FROM benchmarks WHERE id = ?').get(id);
    if (!l) throw erreur('Benchmark introuvable');
    db.prepare('DELETE FROM benchmarks WHERE id = ?').run(id);
    Store.journal('benchmark_suppr', u.email, String(l.titre));
    return {};
  }
  return { liste, lire, enregistrer, supprimer };
}

module.exports = { creerBenchmark };
