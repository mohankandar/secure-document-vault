<#
.SYNOPSIS
  Vero's own local login system (task 0104): containers vero-keycloak and vero-keycloak-db, for a computer that has no other.

.DESCRIPTION
      pwsh ./scripts/local/New-SdvLocalKeycloak.ps1

  Makes, once:
    - the network vero-keycloak-net and the database container vero-keycloak-db (PostgreSQL 16, volume
      vero-keycloak-db-data). Its password is made here at random and goes only into the two containers' settings;
    - the container vero-keycloak (Keycloak 26) on http://localhost:8181, which loads the realm document-platform-local
      from dev/keycloak/document-platform-local-realm.json the first time it starts (realm only: no client, no person).
      It also mounts dev/keycloak/themes/vero (read-only), Vero's sign-in page look (task 0111).
  Then the owner runs Set-SDV-DevKeycloak.ps1 for the client sdv-web and the test people.

  The Keycloak admin's password is the owner's: asked for here (not shown), or taken from VERO_KEYCLOAK_ADMIN_PASSWORD for
  this run. It is never stored or printed; it reaches Docker only through this process's environment.
  It refuses when any of these containers is there already: it never changes, removes or makes one again. Local computer
  only (127.0.0.1). -Name and -Port are for proving this script on a scratch one.
#>
[CmdletBinding()]
param(
    [ValidatePattern('^vero-keycloak(-scratch-[0-9]{4})?$')][string]$Name = 'vero-keycloak',
    [ValidateRange(1024, 65535)][int]$Port = 8181,
    [string]$AdminUser = 'admin'
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$realmFile = Join-Path $root 'dev/keycloak/document-platform-local-realm.json'
# Task 0111: the sign-in page theme (Vero's look), mounted read-only; Set-SDV-DevKeycloak.ps1 turns it on for the realm.
$themeFolder = Join-Path $root 'dev/keycloak/themes/vero'
$keycloakImage = 'quay.io/keycloak/keycloak:26.8.2'
$databaseImage = 'postgres:16.4-alpine'
$database = "$Name-db"
$network = "$Name-net"
$volume = "$Name-db-data"

function Refuse([string]$Why) { Write-Host "REFUSED: $Why" -ForegroundColor Red; Write-Host 'Nothing was changed.'; exit 1 }
function Exists([string]$Kind, [string]$What) {
    $found = switch ($Kind) {
        'container' { & docker ps -a --filter "name=^/$What$" --format '{{.Names}}' }
        'network' { & docker network ls --filter "name=^$What$" --format '{{.Name}}' }
        'volume' { & docker volume ls --filter "name=^$What$" --format '{{.Name}}' }
    }
    [bool](($found | Out-String).Trim())
}
function Invoke-Docker([string[]]$Arguments, [string]$What) {
    $before = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    $out = & docker @Arguments 2>&1
    $code = $LASTEXITCODE; $ErrorActionPreference = $before
    if ($code -ne 0) { throw "$What failed (exit $code): $(($out | Out-String).Trim())" }
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Refuse 'Docker is required on PATH. Install Docker Desktop.' }
& docker info --format '{{.ServerVersion}}' *> $null
if ($LASTEXITCODE -ne 0) { Refuse 'Docker is not running. Start Docker Desktop first.' }
if (-not (Test-Path -LiteralPath $realmFile -PathType Leaf)) { Refuse "The realm file is missing: $realmFile" }
foreach ($c in $Name, $database) { if (Exists 'container' $c) { Refuse "The container $c is there already. This script never changes one; start it with: docker start $database $Name" } }
if (Exists 'volume' $volume) { Refuse "The volume $volume is there already, without its container. Its password is not known here." }

$secret = $env:VERO_KEYCLOAK_ADMIN_PASSWORD
if (-not $secret) {
    $first = Read-Host "Password for the Keycloak admin '$AdminUser' (your choice, at least 12 characters; not shown)" -AsSecureString
    $again = Read-Host 'The same password again' -AsSecureString
    $a = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($first); $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($again)
    try {
        $secret = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($a)
        if ($secret -cne [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)) { Refuse 'The two passwords differ.' }
    } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($a); [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
if ($secret.Length -lt 12) { Refuse 'The admin password must have at least 12 characters.' }

$bytes = New-Object byte[] 24
$random = [Security.Cryptography.RandomNumberGenerator]::Create()
try { $random.GetBytes($bytes) } finally { $random.Dispose() }
$databasePassword = ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()

$settings = 'POSTGRES_PASSWORD', 'KC_DB_PASSWORD', 'KC_BOOTSTRAP_ADMIN_USERNAME', 'KC_BOOTSTRAP_ADMIN_PASSWORD'
try {
    if (-not (Exists 'network' $network)) { Invoke-Docker @('network', 'create', $network) "The network $network"; Write-Host "[ADDED] network $network" }
    $env:POSTGRES_PASSWORD = $databasePassword
    Invoke-Docker @('run', '-d', '--name', $database, '--network', $network, '--restart', 'unless-stopped',
        '-e', 'POSTGRES_DB=keycloak', '-e', 'POSTGRES_USER=keycloak', '-e', 'POSTGRES_PASSWORD',
        '-v', "${volume}:/var/lib/postgresql/data", '--health-cmd', 'pg_isready -U keycloak -d keycloak', '--health-interval', '3s',
        $databaseImage) "The database container $database"
    Write-Host "[ADDED] container $database (volume $volume)"
    $ready = $false
    for ($i = 0; $i -lt 60; $i++) { if ((& docker inspect --format '{{.State.Health.Status}}' $database | Out-String).Trim() -eq 'healthy') { $ready = $true; break }; Start-Sleep -Seconds 1 }
    if (-not $ready) { throw "$database did not become healthy." }

    $env:KC_DB_PASSWORD = $databasePassword
    $env:KC_BOOTSTRAP_ADMIN_USERNAME = $AdminUser; $env:KC_BOOTSTRAP_ADMIN_PASSWORD = $secret
    Invoke-Docker @('run', '-d', '--name', $Name, '--network', $network, '--restart', 'unless-stopped',
        '-e', 'KC_DB=postgres', '-e', "KC_DB_URL=jdbc:postgresql://${database}:5432/keycloak", '-e', 'KC_DB_USERNAME=keycloak', '-e', 'KC_DB_PASSWORD',
        '-e', 'KC_BOOTSTRAP_ADMIN_USERNAME', '-e', 'KC_BOOTSTRAP_ADMIN_PASSWORD', '-e', 'KC_HEALTH_ENABLED=true',
        '-v', "${realmFile}:/opt/keycloak/data/import/document-platform-local-realm.json:ro",
        '-v', "${themeFolder}:/opt/keycloak/themes/vero:ro",
        '-p', "127.0.0.1:${Port}:8080", $keycloakImage, 'start-dev', '--import-realm') "The container $Name"
    Write-Host "[ADDED] container $Name on http://localhost:$Port"
} finally {
    foreach ($s in $settings) { Remove-Item "Env:$s" -ErrorAction SilentlyContinue }
    $secret = $null; $databasePassword = $null
}

$issuer = "http://localhost:$Port/realms/document-platform-local"
$up = $false
for ($i = 0; $i -lt 180; $i++) {
    try { if ((Invoke-WebRequest "$issuer/.well-known/openid-configuration" -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200) { $up = $true; break } } catch { }
    Start-Sleep -Seconds 1
}
if (-not $up) { Write-Host "Keycloak did not answer at $issuer within 3 minutes. See: docker logs $Name" -ForegroundColor Red; exit 2 }
Write-Host "Keycloak answers: $issuer" -ForegroundColor Green
Write-Host 'Next: pwsh ./Set-SDV-DevKeycloak.ps1 (it asks for this admin) for the client sdv-web and the test people.'
exit 0
