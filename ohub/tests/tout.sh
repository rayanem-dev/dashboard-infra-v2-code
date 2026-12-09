#!/bin/sh
# Lance tous les tests d'O-Hub. Code de sortie non nul au premier échec.
cd "$(dirname "$0")/.." || exit 1
for t in importer auth profil droits_diff serveur e2e_front; do
  echo "== $t"; php tests/${t}_test.php || exit 1
done
for f in $(find src public outils -name '*.php'); do php -l "$f" >/dev/null || exit 1; done
echo "== syntaxe PHP : ok"
