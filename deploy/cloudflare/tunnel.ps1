# Publie MatchingCV sur Internet via Cloudflare Tunnel (aucun port à ouvrir sur la box).
# Usage (depuis la racine du projet, l'application étant démarrée) :
#   powershell -ExecutionPolicy Bypass -File deploy\cloudflare\tunnel.ps1
#
# - Avec CLOUDFLARE_TUNNEL_TOKEN dans .env : tunnel nommé, sur votre domaine (adresse stable).
# - Sans jeton : tunnel rapide gratuit en https://xxxx.trycloudflare.com (adresse temporaire, pour une démo).
#   Pensez alors à mettre cette adresse dans PUBLIC_URL (.env) et chez Google / GitHub, puis à redémarrer.

$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$envFile = Join-Path $root '.env'
$vars = @{}
if (Test-Path $envFile) {
    foreach ($line in Get-Content $envFile -Encoding UTF8) {
        if ($line -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)$') { $vars[$Matches[1]] = $Matches[2].Trim() }
    }
}
$port = if ($vars['PORT']) { $vars['PORT'] } else { '8080' }
$token = $vars['CLOUDFLARE_TUNNEL_TOKEN']

$cloudflared = Get-Command cloudflared -ErrorAction SilentlyContinue
if (-not $cloudflared) {
    Write-Host "cloudflared n'est pas installé. Installez-le puis relancez ce script :" -ForegroundColor Yellow
    Write-Host "  winget install --id Cloudflare.cloudflared"
    Write-Host "  (ou https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)"
    exit 1
}

try { Invoke-WebRequest -UseBasicParsing "http://localhost:$port/api/health" -TimeoutSec 5 | Out-Null }
catch { Write-Host "L'application ne répond pas sur http://localhost:$port : démarrez-la d'abord (.\mvnw spring-boot:run)." -ForegroundColor Yellow; exit 1 }

if ($token) {
    Write-Host "Tunnel nommé Cloudflare vers http://localhost:$port (Ctrl+C pour arrêter)" -ForegroundColor Green
    & cloudflared tunnel --no-autoupdate run --token $token
} else {
    Write-Host "Tunnel rapide temporaire vers http://localhost:$port — l'adresse https://…trycloudflare.com s'affiche ci-dessous." -ForegroundColor Green
    & cloudflared tunnel --no-autoupdate --url "http://localhost:$port"
}
