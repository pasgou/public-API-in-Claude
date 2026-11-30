#!/bin/sh
# Installe le connecteur local « API publiques françaises » pour Claude (macOS, Linux).
#
# Usage, depuis le dossier dézippé :   sh install.sh
#
# Sans droits administrateur et sans prérequis : télécharge une copie privée de Node.js (site officiel,
# empreinte SHA-256 vérifiée), installe le serveur dans votre profil, ajoute les commandes au PATH, déclare
# le serveur dans Claude Desktop et, si la commande « claude » est présente, dans Claude Code.
# Claude Desktop et Claude Code lancent le même programme : ils lisent les mêmes identifiants, rangés une
# seule fois dans le trousseau du système (commande api-publiques-fr-config).
# Relancer le script met à jour l'installation. Aucun secret n'est demandé ici.
set -eu

# ── Paramètres ───────────────────────────────────────────────────────────────
NODE_VERSION="22.23.5"                 # Node.js LTS embarqué (exige ≥ 20.3)
SERVER_KEY="api-publiques-fr"          # clé mcpServers (= SERVER_KEY de register-claude.ts)
NODE_DIST="${APF_NODE_DIST:-https://nodejs.org/dist}"
# ─────────────────────────────────────────────────────────────────────────────

say()  { printf '%s\n' "$*"; }
fail() { printf 'Erreur : %s\n' "$*" >&2; exit 1; }

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
[ -f "$SCRIPT_DIR/app/package.json" ] || fail "dossier « app » introuvable à côté du script (dézipper tout le dossier)."

case "$(uname -s)" in
  Darwin) OS=darwin; APP_HOME="$HOME/Library/Application Support/api-publiques-fr" ;;
  Linux)  OS=linux;  APP_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/api-publiques-fr" ;;
  *) fail "système non pris en charge : $(uname -s) (Windows : install.ps1)." ;;
esac
case "$(uname -m)" in
  arm64|aarch64) ARCH=arm64 ;;
  x86_64|amd64)  ARCH=x64 ;;
  *) fail "processeur non pris en charge : $(uname -m)." ;;
esac
BIN_DIR="$HOME/.local/bin"
mkdir -p "$APP_HOME" "$BIN_DIR"

# ── 1. Node.js privé ───────────────────────────────────────────────────────────
NODE_DIR="$APP_HOME/node"
if [ -n "${APF_NODE:-}" ]; then
  NODE="$APF_NODE"                       # tests : Node existant
else
  NODE="$NODE_DIR/bin/node"
  if [ "$("$NODE" --version 2>/dev/null || true)" != "v$NODE_VERSION" ]; then
    command -v curl >/dev/null 2>&1 || fail "curl est requis."
    NAME="node-v$NODE_VERSION-$OS-$ARCH"
    TMP="$(mktemp -d)"
    say "Téléchargement de Node.js $NODE_VERSION ($OS-$ARCH)…"
    curl -fsSL "$NODE_DIST/v$NODE_VERSION/$NAME.tar.gz" -o "$TMP/$NAME.tar.gz"
    curl -fsSL "$NODE_DIST/v$NODE_VERSION/SHASUMS256.txt" -o "$TMP/SHASUMS256.txt"
    EXPECTED="$(grep " $NAME.tar.gz\$" "$TMP/SHASUMS256.txt" | cut -d' ' -f1)"
    if command -v sha256sum >/dev/null 2>&1; then ACTUAL="$(sha256sum "$TMP/$NAME.tar.gz" | cut -d' ' -f1)"
    else ACTUAL="$(shasum -a 256 "$TMP/$NAME.tar.gz" | cut -d' ' -f1)"; fi
    [ -n "$EXPECTED" ] && [ "$EXPECTED" = "$ACTUAL" ] || fail "empreinte SHA-256 de Node.js incorrecte : téléchargement refusé."
    tar -xzf "$TMP/$NAME.tar.gz" -C "$TMP"
    rm -rf "$NODE_DIR" && mv "$TMP/$NAME" "$NODE_DIR"
    rm -rf "$TMP"
  fi
fi
NODE_BIN_DIR="$(dirname "$NODE")"
export PATH="$NODE_BIN_DIR:$PATH"        # npm a besoin de « node » dans le PATH
NPM="$NODE_BIN_DIR/npm"; [ -x "$NPM" ] || NPM="npm"

# ── 2. Serveur ─────────────────────────────────────────────────────────────────
say "Installation du serveur dans : $APP_HOME/app"
rm -rf "$APP_HOME/app.new"
cp -R "$SCRIPT_DIR/app" "$APP_HOME/app.new"
(cd "$APP_HOME/app.new" && "$NPM" ci --omit=dev --no-audit --no-fund --loglevel=error >/dev/null) || fail "installation des dépendances impossible (accès à registry.npmjs.org ?)."
rm -rf "$APP_HOME/app" && mv "$APP_HOME/app.new" "$APP_HOME/app"
APP="$APP_HOME/app"

# ── 3. Commandes et PATH ───────────────────────────────────────────────────────
for c in config:cli-config register-claude:register-claude mcp-server:index; do
  name="api-publiques-fr-${c%%:*}"; js="${c##*:}"
  printf '#!/bin/sh\nexec "%s" "%s/dist/%s.js" "$@"\n' "$NODE" "$APP" "$js" > "$BIN_DIR/$name"
  chmod +x "$BIN_DIR/$name"
done
case ":$PATH:" in *":$BIN_DIR:"*) ;; *)
  for rc in "$HOME/.zshrc" "$HOME/.bashrc" "$HOME/.profile"; do
    { [ -f "$rc" ] || [ "$rc" = "$HOME/.zshrc" -a "$OS" = darwin ]; } || continue
    grep -q 'api-publiques-fr (PATH)' "$rc" 2>/dev/null || printf '\n# api-publiques-fr (PATH)\nexport PATH="$HOME/.local/bin:$PATH"\n' >> "$rc"
  done ;;
esac
export PATH="$BIN_DIR:$PATH"

# ── 4. Clients Claude ──────────────────────────────────────────────────────────
"$BIN_DIR/api-publiques-fr-register-claude"
if command -v claude >/dev/null 2>&1; then
  LAUNCH="$("$BIN_DIR/api-publiques-fr-register-claude" --print)"
  claude mcp remove --scope user "$SERVER_KEY" >/dev/null 2>&1 || true
  if claude mcp add-json --scope user "$SERVER_KEY" "$LAUNCH" >/dev/null 2>&1; then
    say "Claude Code : serveur déclaré (portée utilisateur)."
  else
    say "Claude Code présent mais non déclaré ; à faire à la main :"
    say "    claude mcp add-json --scope user $SERVER_KEY '$LAUNCH'"
  fi
fi

# ── 5. Trousseau ───────────────────────────────────────────────────────────────
STATE="$("$BIN_DIR/api-publiques-fr-config" afficher 2>/dev/null | head -n 1 || true)"
say ""
say "Installation terminée (Node.js $("$NODE" --version), serveur $(cd "$APP" && "$NODE" -p 'require("./package.json").version'))."
say "$STATE"
[ "$OS" = linux ] && case "$STATE" in *indisponible*) say "Linux : installez gnome-keyring ou KWallet (Secret Service) pour stocker les clés." ;; esac
say ""
say "Ensuite :"
say "  1. Enregistrez vos clés INSEE et PISTE (facultatives) dans le trousseau, une seule fois ; la page de connexion s'ouvre dans le navigateur :"
say "         $BIN_DIR/api-publiques-fr-config"
say "  2. Quittez puis rouvrez Claude Desktop (et Claude Code)."
say "  3. Demandez à Claude : « Quel est l'état des API publiques ? »"
say ""
say "Si l'extension .mcpb « API publiques françaises » est installée dans Claude Desktop, désactivez-la :"
say "elle ferait doublon avec ce serveur."
say "Mise à jour : relancez ce script avec la nouvelle version du dossier."
say "Désinstallation : $BIN_DIR/api-publiques-fr-register-claude --remove ; claude mcp remove --scope user $SERVER_KEY ;"
say "                  $BIN_DIR/api-publiques-fr-config supprimer ; supprimer « $APP_HOME » et $BIN_DIR/api-publiques-fr-*"
