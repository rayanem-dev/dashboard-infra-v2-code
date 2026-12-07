// Référence indépendante du calcul d'empreinte de Auth.gs (SHA-256 en base64, 2000 tours, poivre + sel + mot de passe), en Node.
const crypto = require('crypto');
const cas = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
const hash = (mdp, sel, poivre) => { let d = poivre + sel + mdp; for (let i = 0; i < 2000; i += 1) d = crypto.createHash('sha256').update(d, 'utf8').digest('base64'); return d; };
console.log(JSON.stringify(cas.map(c => hash(c.mdp, c.sel, c.poivre))));
