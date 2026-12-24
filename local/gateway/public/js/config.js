// Passerelle locale (local/gateway/server.js), sur le même poste : chemin relatif, marche depuis n'importe quel
// poste du réseau local tant qu'il ouvre cette page depuis ce même serveur (voir README). Seul fichier local de
// ce dossier : tout le reste (*.html, css/, js/, img/) est servi DIRECTEMENT depuis la racine du dépôt par
// server.js (aucune copie — un seul exemplaire des vrais fichiers, jamais deux versions à tenir à jour).
window.GATEWAY_URL = '/api/gw';

// Adresse publique de Sijil (lien « Propulsé par Sijil » du module Planning) : inchangé, lien externe informatif.
window.SIJIL_URL = 'https://rayanem-dev.github.io/pointage-app/';

// Couleur de chaque employeur (colonne « dépendance » de BDDORGA) : fond et texte. Copié de la racine (js/config.js)
// le temps qu'un import réel des utilisateurs existe en local (voir README, « Pas encore fait »).
window.EMPLOYEURS = {
  'ACOSCO': { fond: '#D9D2E9', texte: '#4A3B6B' },
  'GTP': { fond: '#D9EAD3', texte: '#2F5D2A' },
  'SETER SUD': { fond: '#CFE2F3', texte: '#1C4587' },
  'SETERSUD': { fond: '#CFE2F3', texte: '#1C4587' }
};

// Adresse du secrétariat : lien « Mot de passe oublié ? » — sans objet en local (pas d'envoi d'e-mail, voir README).
window.SECRETARIAT_EMAIL = '';
