// Exécute la VRAIE logique de la passerelle (Droits.gs) sur les mêmes cas que la version PHP.
const D = require(process.argv[2]);
const cas = JSON.parse(require('fs').readFileSync(process.argv[3], 'utf8'));
const sortie = { roleCanon: cas.roles.map(r => D.roleCanon(r)), visionDe: cas.visions.map(v => D.visionDe(v)), rolesDe: cas.listes.map(l => D.rolesDe(l)), configs: [] };
cas.configs.forEach(cfg => {
  D.configurer(cfg.defs);
  sortie.configs.push({
    resolve: cas.utilisateurs.map(u => D.resolve(u, cas.droits_role, cas.exceptions)),
    menu: cas.utilisateurs.map(u => D.menu(D.resolve(u, cas.droits_role, cas.exceptions), cas.modules, cas.applications, u.role)),
  });
});
console.log(JSON.stringify(sortie));
