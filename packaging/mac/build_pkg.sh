#!/bin/bash
# Construit dist/api-publiques-fr-<version>-macos.pkg : application « API publiques françaises » (SwiftUI)
# et son moteur Node.js embarqué (Contents/Helpers/moteur.app), universels (Apple Silicon et Intel).
#
#   ./packaging/mac/build_pkg.sh
#
# Prérequis : Xcode (licence acceptée) et accès Internet ; Node.js est téléchargé par le script
# (nodejs.org, registry.npmjs.org). Variables optionnelles pour diffuser (compte Apple Developer de Khétys) :
#   SIGN_APP_ID        "Developer ID Application: …"
#   SIGN_INSTALLER_ID  "Developer ID Installer: …"
#   NOTARY_PROFILE     profil « xcrun notarytool store-credentials »
# Sans signature, le paquet ne sert qu'aux essais : Gatekeeper le bloque une fois téléchargé, et le trousseau
# redemande l'autorisation après chaque mise à jour (signature ad hoc).
# Modèle : skill app-mac-simple (moteur PyInstaller remplacé par Node.js, voir « moteur qui n'est pas en Python »).
set -euo pipefail

# ── Paramètres ───────────────────────────────────────────────────────────────
NODE_VERSION="22.23.5"
ENGINE=moteur
SWIFT_PRODUCT=ApiPubliquesFR
APP_DIR="API publiques FR"                 # dossier sur le disque, SANS accent
DISPLAY_NAME="API publiques françaises"    # nom affiché
SHORT_NAME="API publiques FR"              # Dock et barre de menus
BUNDLE_ID="fr.khetys.api-publiques-fr"
PKG_ID="$BUNDLE_ID.pkg"
PKG_NAME="api-publiques-fr"
ICON="macos/Resources/icone.png"
# ─────────────────────────────────────────────────────────────────────────────

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
WORK="$ROOT/build/pkg"

if [[ -n "${NOTARY_PROFILE:-}" && -z "${SIGN_INSTALLER_ID:-}" ]]; then echo "NOTARY_PROFILE exige SIGN_APP_ID et SIGN_INSTALLER_ID." >&2; exit 1; fi
if [[ -n "${SIGN_INSTALLER_ID:-}" && -z "${SIGN_APP_ID:-}" ]]; then echo "SIGN_INSTALLER_ID exige SIGN_APP_ID." >&2; exit 1; fi
if [[ -n "${SIGN_APP_ID:-}" ]]; then
  SIGN=(--force --options runtime --timestamp --sign "$SIGN_APP_ID")
  SIGN_ENGINE=(--force --options runtime --timestamp --entitlements "$ROOT/packaging/mac/entitlements.plist" --sign "$SIGN_APP_ID")
else
  SIGN=(--force --sign -)
  SIGN_ENGINE=(--force --sign -)
fi

rm -rf "$WORK"
mkdir -p "$WORK" "$ROOT/dist"

# ── 0. Node.js officiel (arm64 + x64), empreintes vérifiées ──────────────────
# Il sert à la construction (aucun Node.js requis sur le Mac) puis devient le moteur universel.
NODE_DL="$WORK/node"
mkdir -p "$NODE_DL"
curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt" -o "$NODE_DL/SHASUMS256.txt"
for arch in arm64 x64; do
  name="node-v$NODE_VERSION-darwin-$arch"
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/$name.tar.gz" -o "$NODE_DL/$name.tar.gz"
  expected="$(grep " $name.tar.gz\$" "$NODE_DL/SHASUMS256.txt" | cut -d' ' -f1)"
  actual="$(shasum -a 256 "$NODE_DL/$name.tar.gz" | cut -d' ' -f1)"
  [[ -n "$expected" && "$expected" == "$actual" ]] || { echo "Empreinte de $name incorrecte." >&2; exit 1; }
  tar -xzf "$NODE_DL/$name.tar.gz" -C "$NODE_DL"
done
HOST_ARCH="$(uname -m)"; [[ "$HOST_ARCH" == "x86_64" ]] && HOST_ARCH=x64
export PATH="$NODE_DL/node-v$NODE_VERSION-darwin-$HOST_ARCH/bin:$PATH"
VERSION="$(node -p 'require("./package.json").version')"
PKG="$ROOT/dist/$PKG_NAME-$VERSION-macos.pkg"

# ── 1. Code TypeScript ───────────────────────────────────────────────────────
npm ci --no-audit --no-fund --loglevel=error
npm run build >/dev/null

# ── 2. Moteur : application imbriquée (Helpers n'accepte que du code signé) ────
ENGINE_APP="$WORK/$ENGINE.app"
mkdir -p "$ENGINE_APP/Contents/MacOS" "$ENGINE_APP/Contents/Resources/app"

lipo -create "$NODE_DL/node-v$NODE_VERSION-darwin-arm64/bin/node" "$NODE_DL/node-v$NODE_VERSION-darwin-x64/bin/node" \
  -output "$ENGINE_APP/Contents/MacOS/$ENGINE"
chmod +x "$ENGINE_APP/Contents/MacOS/$ENGINE"

# Application Node : code compilé, page de connexion, dépendances de production + trousseau natif des deux architectures.
APPRES="$ENGINE_APP/Contents/Resources/app"
cp -R dist "$APPRES/dist"
rm -f "$APPRES/dist/"*.mcpb "$APPRES/dist/"*.zip "$APPRES/dist/"*.pkg "$APPRES/dist/"*.sha256
cp -R public package.json package-lock.json LICENSE "$APPRES/"
KEYRING_VERSION="$(node -p 'require("./node_modules/@napi-rs/keyring/package.json").version')"
(cd "$APPRES" && npm ci --omit=dev --no-audit --no-fund --loglevel=error \
  && npm install --no-save --force --no-audit --no-fund --loglevel=error \
     "@napi-rs/keyring-darwin-arm64@$KEYRING_VERSION" "@napi-rs/keyring-darwin-x64@$KEYRING_VERSION")

cat > "$ENGINE_APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID.engine</string>
  <key>CFBundleExecutable</key><string>$ENGINE</string>
  <key>CFBundleName</key><string>$ENGINE</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSBackgroundOnly</key><true/>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
</dict></plist>
PLIST

# Signature : modules natifs d'abord, puis l'exécutable, puis le paquet du moteur.
find "$APPRES/node_modules" -name '*.node' -print0 | while IFS= read -r -d '' f; do codesign "${SIGN_ENGINE[@]}" "$f"; done
codesign "${SIGN_ENGINE[@]}" "$ENGINE_APP/Contents/MacOS/$ENGINE"
codesign "${SIGN_ENGINE[@]}" "$ENGINE_APP"
codesign --verify --deep --strict "$ENGINE_APP"

smoke() {  # contrôle d'un moteur : self-check et état
  local moteur="$1" script
  script="$(dirname "$moteur")/../Resources/app/dist/moteur.js"
  "$moteur" "$script" api self-check | grep -q '"ok":true' || { echo "self-check du moteur en échec : $moteur" >&2; "$moteur" "$script" api self-check >&2; exit 1; }
  "$moteur" "$script" api etat | grep -q '"modules"' || { echo "api etat en échec" >&2; exit 1; }
}
smoke "$ENGINE_APP/Contents/MacOS/$ENGINE"

# ── 3. Application SwiftUI (universelle) ─────────────────────────────────────
swift build --package-path macos -c release --arch arm64 --arch x86_64 --scratch-path "$WORK/swift"
(cd macos && swift test --scratch-path "$WORK/swift-test")
SWIFT_BIN="$(swift build --package-path macos -c release --arch arm64 --arch x86_64 --scratch-path "$WORK/swift" --show-bin-path)/$SWIFT_PRODUCT"

APP="$WORK/$APP_DIR.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$APP/Contents/Helpers"
cp "$SWIFT_BIN" "$APP/Contents/MacOS/$SWIFT_PRODUCT"
ditto "$ENGINE_APP" "$APP/Contents/Helpers/$ENGINE.app"
cp macos/Resources/logo.png "$APP/Contents/Resources/logo.png"
ditto macos/Resources/docs "$APP/Contents/Resources/docs"

ICONSET="$WORK/AppIcon.iconset"
mkdir -p "$ICONSET"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$ICON" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
  sips -z $((size * 2)) $((size * 2)) "$ICON" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"

sed -e "s|@VERSION@|$VERSION|g" -e "s|@BUNDLE_ID@|$BUNDLE_ID|g" -e "s|@EXECUTABLE@|$SWIFT_PRODUCT|g" \
    -e "s|@DISPLAY_NAME@|$DISPLAY_NAME|g" -e "s|@SHORT_NAME@|$SHORT_NAME|g" \
    macos/Info.plist.in > "$APP/Contents/Info.plist"
plutil -lint "$APP/Contents/Info.plist" >/dev/null
mkdir -p "$APP/Contents/Resources/fr.lproj"
printf 'CFBundleDisplayName = "%s";\nCFBundleName = "%s";\n' "$DISPLAY_NAME" "$SHORT_NAME" > "$APP/Contents/Resources/fr.lproj/InfoPlist.strings"

codesign "${SIGN[@]}" "$APP"
codesign --verify --deep --strict "$APP"

# ── 4. Paquet ────────────────────────────────────────────────────────────────
PAYLOAD="$WORK/payload"
mkdir -p "$PAYLOAD/Applications"
ditto "$APP" "$PAYLOAD/Applications/$APP_DIR.app"
find "$PAYLOAD" -name .DS_Store -delete

COMPONENTS="$WORK/components.plist"
pkgbuild --analyze --root "$PAYLOAD" "$COMPONENTS" >/dev/null
plutil -replace 0.BundleIsRelocatable -bool NO "$COMPONENTS"

mkdir -p "$WORK/scripts"
sed "s|@APP_DIR@|$APP_DIR|g" packaging/mac/postinstall > "$WORK/scripts/postinstall"
chmod +x "$WORK/scripts/postinstall"
RAW_PKG="$WORK/raw.pkg"
CLEAN_PKG="$WORK/clean.pkg"
if ! COPYFILE_DISABLE=1 pkgbuild --quiet --root "$PAYLOAD" --identifier "$PKG_ID" \
    --version "$VERSION" --install-location / --ownership recommended \
    --component-plist "$COMPONENTS" --scripts "$WORK/scripts" "$RAW_PKG" 2>"$WORK/pkgbuild.log"; then
  grep -v "write: Permission denied" "$WORK/pkgbuild.log" >&2
  exit 1
fi
python3 packaging/mac/strip_appledouble.py "$RAW_PKG" "$CLEAN_PKG"

# Installation simulée : le moteur extrait du paquet final doit passer les mêmes contrôles.
EXTRACTED="$WORK/extracted"
mkdir -p "$EXTRACTED/expanded" "$EXTRACTED/root"
pkgutil --expand "$CLEAN_PKG" "$EXTRACTED/expanded/pkg"
(cd "$EXTRACTED/root" && gunzip -c "$EXTRACTED/expanded/pkg/Payload" | cpio -id 2>/dev/null)
EXTRACTED_APP="$EXTRACTED/root/Applications/$APP_DIR.app"
codesign --verify --deep --strict "$EXTRACTED_APP"
smoke "$EXTRACTED_APP/Contents/Helpers/$ENGINE.app/Contents/MacOS/$ENGINE"

rm -f "$PKG"
if [[ -n "${SIGN_INSTALLER_ID:-}" ]]; then
  productsign --sign "$SIGN_INSTALLER_ID" --timestamp "$CLEAN_PKG" "$PKG"
else
  cp "$CLEAN_PKG" "$PKG"
fi

if [[ -n "${NOTARY_PROFILE:-}" ]]; then
  xcrun notarytool submit "$PKG" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$PKG"
  spctl --assess --type install --verbose "$PKG"
else
  echo "Paquet non notarisé : réservé aux essais, Gatekeeper le bloquera une fois téléchargé."
fi
echo "Paquet : $PKG"
shasum -a 256 "$PKG"
