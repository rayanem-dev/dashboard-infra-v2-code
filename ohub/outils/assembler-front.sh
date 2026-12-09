#!/bin/sh
# Assemble le site actuel (pages, scripts, styles, images) dans le dossier public d'O-Hub, branché sur l'API d'O-Hub (/api/).
# AUCUN fichier du site actuel n'est modifié : on copie, puis on remplace seulement l'adresse de la passerelle dans la COPIE de js/config.js.
# Mêmes règles que la publication du site (deploy-site.yml) : pas de .gs/.md/.env, pas d'annuaire-data.js, pas de *-ancien.html.
# Usage : sh ohub/outils/assembler-front.sh [dossier-destination]      (défaut : ohub/public)
set -e
RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="${1:-$RACINE/ohub/public}"
mkdir -p "$DEST"
cd "$RACINE"
cp -r ./*.html ./*.json ./*.png sw.js sw-puits.js css js img badges "$DEST"/
rm -f "$DEST"/js/annuaire-data.js "$DEST"/*-ancien.html
find "$DEST" -name '*.md' -delete
printf 'User-agent: *\nDisallow: /\n' > "$DEST/robots.txt"
# Adresse de l'API : même site que les pages (pas de CORS nécessaire).
node -e "
const fs = require('fs'), f = process.argv[1];
let s = fs.readFileSync(f, 'utf8');
const n = s.replace(/^window\.GATEWAY_URL\s*=.*\$/m, \"window.GATEWAY_URL = '/api/';   // O-Hub : API du même site\");
if (n === s) { console.error('GATEWAY_URL introuvable dans js/config.js'); process.exit(1); }
fs.writeFileSync(f, n);
" "$DEST/js/config.js"
if find "$DEST" \( -name '*.gs' -o -name '.env*' \) | grep -q .; then echo "Fichier non public dans l'assemblage" >&2; exit 1; fi
echo "Front assemblé dans $DEST ($(find "$DEST" -type f | wc -l) fichiers)"
