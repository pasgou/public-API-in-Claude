#!/usr/bin/env bash
# Construit le paquet d'installation en ligne de commande : dist/api-publiques-fr-<version>-cli.zip
# (app/ = serveur compilé + package.json/package-lock.json ; install.sh ; install.ps1 ; LISEZ-MOI.txt).
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
NAME="api-publiques-fr-$VERSION-cli"
STAGE="$(mktemp -d)/$NAME"
npm run build >/dev/null
mkdir -p "$STAGE/app"
cp -R dist "$STAGE/app/dist"
rm -rf "$STAGE/app/dist/"*.mcpb "$STAGE/app/dist/"*.zip
cp package.json package-lock.json LICENSE "$STAGE/app/"
cp -R public "$STAGE/app/public"   # logo et polices de la page de connexion locale
cp install/install.sh install/install.ps1 install/LISEZ-MOI.txt "$STAGE/"
# install.ps1 doit commencer par le BOM UTF-8 (EF BB BF).
[ "$(head -c 3 "$STAGE/install.ps1" | od -An -tx1 | tr -d ' \n')" = "efbbbf" ] || { echo "install.ps1 sans BOM UTF-8" >&2; exit 1; }
for f in app/dist/index.js app/dist/cli-config.js app/dist/register-claude.js app/package-lock.json; do
  [ -f "$STAGE/$f" ] || { echo "fichier manquant : $f" >&2; exit 1; }
done
mkdir -p dist
rm -f "dist/$NAME.zip"
(cd "$(dirname "$STAGE")" && zip -qr "$OLDPWD/dist/$NAME.zip" "$NAME")
SHA=$(sha256sum "dist/$NAME.zip" 2>/dev/null | cut -d' ' -f1 || shasum -a 256 "dist/$NAME.zip" | cut -d' ' -f1)
echo "Paquet : dist/$NAME.zip"
echo "SHA-256 : $SHA"
