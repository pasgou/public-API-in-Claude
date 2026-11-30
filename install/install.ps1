# Installe le connecteur local « API publiques françaises » pour Claude sous Windows (sans droits administrateur).
# CE FICHIER DOIT RESTER EN UTF-8 AVEC BOM (Windows PowerShell 5.1 lit sinon les accents de travers).
#
# Usage, dans PowerShell, depuis le dossier dézippé :
#   powershell -ExecutionPolicy Bypass -File .\install.ps1
#
# Télécharge une copie privée de Node.js (site officiel, empreinte SHA-256 vérifiée), installe le serveur dans
# %LOCALAPPDATA%\api-publiques-fr, ajoute les commandes au PATH de l'utilisateur, déclare le serveur dans
# Claude Desktop et, si la commande « claude » est présente, dans Claude Code. Les deux lisent les mêmes
# identifiants, rangés une seule fois dans le gestionnaire d'identifiants Windows (api-publiques-fr-config).
# Relancer le script met à jour l'installation. Aucun secret n'est demandé ici.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# ── Paramètres ───────────────────────────────────────────────────────────────
$NodeVersion = '22.23.5'
$ServerKey   = 'api-publiques-fr'
$NodeDist    = if ($env:APF_NODE_DIST) { $env:APF_NODE_DIST } else { 'https://nodejs.org/dist' }
# ─────────────────────────────────────────────────────────────────────────────

function Fail([string]$Message) { Write-Host "Erreur : $Message" -ForegroundColor Red; exit 1 }

$here = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
if (-not (Test-Path (Join-Path $here 'app\package.json'))) { Fail 'dossier « app » introuvable à côté du script (extraire tout le dossier).' }

$appHome = Join-Path $env:LOCALAPPDATA 'api-publiques-fr'
$binDir  = Join-Path $appHome 'bin'
New-Item -ItemType Directory -Force -Path $appHome, $binDir | Out-Null
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }

# ── 1. Node.js privé ───────────────────────────────────────────────────────────
$nodeDir = Join-Path $appHome 'node'
$node = Join-Path $nodeDir 'node.exe'
$current = if (Test-Path $node) { (& $node --version) } else { '' }
if ($current -ne "v$NodeVersion") {
    $name = "node-v$NodeVersion-win-$arch"
    $tmp = Join-Path $env:TEMP ("apf-" + [guid]::NewGuid())
    New-Item -ItemType Directory -Path $tmp | Out-Null
    Write-Host "Téléchargement de Node.js $NodeVersion (win-$arch)…"
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest "$NodeDist/v$NodeVersion/$name.zip" -OutFile (Join-Path $tmp "$name.zip") -UseBasicParsing
    $sums = (Invoke-WebRequest "$NodeDist/v$NodeVersion/SHASUMS256.txt" -UseBasicParsing).Content
    $expected = ($sums -split "`n" | Where-Object { $_ -match " $([regex]::Escape("$name.zip"))$" }) -replace '\s.*$', ''
    $actual = (Get-FileHash (Join-Path $tmp "$name.zip") -Algorithm SHA256).Hash.ToLower()
    if (-not $expected -or $expected.Trim().ToLower() -ne $actual) { Fail 'empreinte SHA-256 de Node.js incorrecte : téléchargement refusé.' }
    Expand-Archive (Join-Path $tmp "$name.zip") -DestinationPath $tmp -Force
    if (Test-Path $nodeDir) { Remove-Item $nodeDir -Recurse -Force }
    Move-Item (Join-Path $tmp $name) $nodeDir
    Remove-Item $tmp -Recurse -Force
}
$env:Path = "$nodeDir;$env:Path"
$npm = Join-Path $nodeDir 'npm.cmd'

# ── 2. Serveur ─────────────────────────────────────────────────────────────────
$app = Join-Path $appHome 'app'
$appNew = Join-Path $appHome 'app.new'
Write-Host "Installation du serveur dans : $app"
if (Test-Path $appNew) { Remove-Item $appNew -Recurse -Force }
Copy-Item (Join-Path $here 'app') $appNew -Recurse
Push-Location $appNew
& $npm ci --omit=dev --no-audit --no-fund --loglevel=error | Out-Null
$code = $LASTEXITCODE
Pop-Location
if ($code -ne 0) { Fail 'installation des dépendances impossible (accès à registry.npmjs.org ?).' }
if (Test-Path $app) { Remove-Item $app -Recurse -Force }
Move-Item $appNew $app

# ── 3. Commandes et PATH ───────────────────────────────────────────────────────
foreach ($c in @(@('config','cli-config'), @('register-claude','register-claude'), @('mcp-server','index'))) {
    $cmd = "@echo off`r`n`"$node`" `"$app\dist\$($c[1]).js`" %*`r`n"
    Set-Content -Path (Join-Path $binDir "api-publiques-fr-$($c[0]).cmd") -Value $cmd -Encoding ASCII
}
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not ($userPath -split ';' | Where-Object { $_ -eq $binDir })) {
    [Environment]::SetEnvironmentVariable('Path', ($(if ($userPath) { "$userPath;" } else { '' }) + $binDir), 'User')
}
$env:Path = "$binDir;$env:Path"
$register = Join-Path $binDir 'api-publiques-fr-register-claude.cmd'

# ── 4. Clients Claude ──────────────────────────────────────────────────────────
& $register
if ($LASTEXITCODE -ne 0) { Fail 'déclaration dans Claude Desktop impossible.' }
if (Get-Command claude -ErrorAction SilentlyContinue) {
    $launch = (& $register --print).Trim()
    & claude mcp remove --scope user $ServerKey *> $null
    # PowerShell 5 retire les guillemets des arguments passés aux exécutables : on les échappe.
    $launchArg = if ($PSVersionTable.PSVersion.Major -lt 7) { $launch -replace '"', '\"' } else { $launch }
    & claude mcp add-json --scope user $ServerKey $launchArg *> $null
    if ($LASTEXITCODE -eq 0) { Write-Host 'Claude Code : serveur déclaré (portée utilisateur).' }
    else {
        Write-Host 'Claude Code présent mais non déclaré ; à faire à la main :' -ForegroundColor Yellow
        Write-Host "    claude mcp add-json --scope user $ServerKey '$launch'"
    }
}

# ── 5. Trousseau ───────────────────────────────────────────────────────────────
$state = (& (Join-Path $binDir 'api-publiques-fr-config.cmd') afficher | Select-Object -First 1)
$version = & $node -p "require('$($app -replace '\\','/')/package.json').version"
Write-Host ''
Write-Host "Installation terminée (Node.js $(& $node --version), serveur $version)." -ForegroundColor Green
Write-Host $state
Write-Host ''
Write-Host 'Ensuite :'
Write-Host '  1. Enregistrez vos clés INSEE et PISTE (facultatives) une seule fois, dans une nouvelle fenêtre PowerShell (la page de connexion s''ouvre dans le navigateur) :'
Write-Host '         api-publiques-fr-config'
Write-Host '  2. Quittez Claude Desktop (icône près de l''horloge > Quitter), puis rouvrez-le.'
Write-Host '  3. Demandez à Claude : « Quel est l''état des API publiques ? »'
Write-Host ''
Write-Host 'Si l''extension .mcpb « API publiques françaises » est installée dans Claude Desktop, désactivez-la (doublon).'
Write-Host 'Mise à jour : relancez ce script avec la nouvelle version du dossier.'
Write-Host "Désinstallation : api-publiques-fr-register-claude --remove ; claude mcp remove --scope user $ServerKey ;"
Write-Host "                  api-publiques-fr-config supprimer ; supprimer le dossier $appHome"
