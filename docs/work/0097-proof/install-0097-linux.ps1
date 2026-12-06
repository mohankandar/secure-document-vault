# Task 0097, the Linux run (on the Mac, task 0104): Vero installed from the package on a plain Linux server (Ubuntu 24.04 with
# systemd, container vero-install-server), following the runbook's Linux lines word for word. Scratch containers only
# (vero-install-*). The login system (Keycloak, https), the dev Vault and the web server (nginx) share the server's network,
# so https://localhost:18298 and https://localhost:18299 are the same addresses for the browser on the Mac and for Vero.
# Secrets are made at random in .runtime/install-0097/secrets (never in git) and none is printed.
param([ValidateSet('net', 'db', 'server', 'vault', 'keycloak', 'install', 'schema', 'setup', 'service', 'web', 'backup', 'restore', 'signin-change', 'signin-rollback', 'fix-proof', 'all')][string[]]$Phase = @('all'))
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$pkgName = 'vero-1.0.0-rc1-DEVELOPMENT'
$pkgZip = Join-Path $repo ".runtime/package/$pkgName.zip"
$run = Join-Path $repo '.runtime/install-0097'
$secrets = Join-Path $run 'secrets'
New-Item -ItemType Directory -Force -Path $secrets | Out-Null
[IO.File]::SetUnixFileMode($secrets, [IO.UnixFileMode]'UserRead, UserWrite, UserExecute')
$timing = Join-Path $PSScriptRoot 'install-0097-times-linux.txt'
$all = $Phase -contains 'all'

function Step([string]$Name, [scriptblock]$Body) {
    $w = [Diagnostics.Stopwatch]::StartNew()
    & $Body
    $line = '{0}  {1,-62} {2,7:N1} s' -f (Get-Date -Format 'HH:mm:ss'), $Name, $w.Elapsed.TotalSeconds
    Add-Content -Path $timing -Value $line; Write-Host "PASS  $line" -ForegroundColor Green
}
function Secret([string]$Name) {
    $f = Join-Path $secrets $Name
    if (-not (Test-Path $f)) {
        $b = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Fill($b)
        [IO.File]::WriteAllText($f, ([Convert]::ToBase64String($b) -replace '[^A-Za-z0-9]', 'x'))
        [IO.File]::SetUnixFileMode($f, [IO.UnixFileMode]'UserRead, UserWrite')
    }
    [IO.File]::ReadAllText($f).Trim()
}
function Exists([string]$Name) { [bool]((& docker ps -a --filter "name=^/$Name$" --format '{{.Names}}' | Out-String).Trim()) }
function Invoke-Docker([string[]]$ArgList) {
    $before = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    $out = & docker @ArgList 2>&1 | Out-String
    $code = $LASTEXITCODE; $ErrorActionPreference = $before
    if ($code -ne 0) { throw "docker $($ArgList[0..1] -join ' ') failed: $out" }
    $out
}
# A bash script on the server, as root, in a login shell. -Env names environment variables of this process to pass on.
function OnServer([string]$Script, [string[]]$Env = @(), [string]$Log = 'install-0097-linux-server.log') {
    $envArgs = @(); foreach ($e in $Env) { $envArgs += @('-e', $e) }
    $before = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    $out = ("set -euo pipefail`n" + $Script) | & docker exec -i @envArgs vero-install-server bash -l -s 2>&1 | Out-String
    $code = $LASTEXITCODE; $ErrorActionPreference = $before
    Add-Content -Path (Join-Path $PSScriptRoot $Log) -Value $out
    if ($code -ne 0) { throw "on the server: exit $code (log: $Log)`n$($out.Trim().Split("`n") | Select-Object -Last 8 | Out-String)" }
    $out
}
function Psql([string]$Db, [string]$Sql) {
    $before = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    $out = $Sql | & docker exec -i vero-install-postgres psql -X -q -v ON_ERROR_STOP=1 -U postgres -d $Db 2>&1 | Out-String
    $code = $LASTEXITCODE; $ErrorActionPreference = $before
    if ($code -ne 0) { throw "psql failed: $out" }
    $out
}

if ($all -or $Phase -contains 'net') {
    Step 'A. Network vero-install-net' { if (-not ((& docker network ls --filter 'name=^vero-install-net$' --format '{{.Name}}' | Out-String).Trim())) { $null = Invoke-Docker @('network', 'create', 'vero-install-net') } }
}
if ($all -or $Phase -contains 'db') {
    Step 'A. PostgreSQL 16 (vero-install-postgres, its own host)' {
        if (-not (Exists 'vero-install-postgres')) {
            $env:POSTGRES_PASSWORD = Secret 'pg-superuser'
            try { $null = Invoke-Docker @('run', '-d', '--name', 'vero-install-postgres', '--network', 'vero-install-net', '-e', 'POSTGRES_PASSWORD', 'postgres:16') }
            finally { Remove-Item Env:POSTGRES_PASSWORD }
        }
        for ($i = 0; $i -lt 60; $i++) { & docker exec vero-install-postgres pg_isready -U postgres *> $null; if ($LASTEXITCODE -eq 0) { break }; Start-Sleep 1 }
        Start-Sleep 2
    }
    Step 'A. Runbook "Two database users" (word for word)' {
        $owner = Secret 'pg-vero-owner'; $app = Secret 'pg-vero-app'
        if ("$(Psql 'postgres' '\l vero')" -notmatch 'vero_owner') {
            $null = Psql 'postgres' "create role vero_owner login password '$owner'; create role vero_app login password '$app'; create database vero owner vero_owner; revoke all on database vero from public; grant connect on database vero to vero_app;"
            $null = Psql 'vero' "revoke create on schema public from public; grant usage on schema public to vero_app; alter default privileges for role vero_owner in schema public grant select, insert, update, delete on tables to vero_app;"
        }
        if ("$(Psql 'postgres' '\l vero')" -notmatch 'vero_owner') { throw 'check: \l vero does not name vero_owner' }
        if ("$(Psql 'vero' '\ddp')" -notmatch 'vero_app=arwd/vero_owner') { throw 'check: \ddp does not show vero_app=arwd/vero_owner' }
    }
}
if ($all -or $Phase -contains 'server') {
    Step 'B. The Linux server (vero-install-server: Ubuntu 24.04, systemd)' {
        if (-not (Exists 'vero-install-server')) {
            $null = Invoke-Docker @('run', '-d', '--name', 'vero-install-server', '--hostname', 'vero01', '--privileged', '--cgroupns=private', '--tmpfs', '/run', '--tmpfs', '/run/lock',
                '--network', 'vero-install-net', '-p', '127.0.0.1:18295:18295', '-p', '127.0.0.1:18298:18298', '-p', '127.0.0.1:18299:80', 'vero-install-linux:0097')
        }
        for ($i = 0; $i -lt 60; $i++) { $s = (& docker exec vero-install-server systemctl is-system-running 2>$null | Out-String).Trim(); if ($s -in 'running', 'degraded') { break }; Start-Sleep 1 }
        if ($s -notin 'running', 'degraded') { throw "systemd is not up in the server: $s" }
    }
}
if ($all -or $Phase -contains 'vault') {
    Step 'C. Vault 1.17 dev (vero-install-vault, on the server''s network)' {
        if (-not (Exists 'vero-install-vault')) {
            $env:VAULT_DEV_ROOT_TOKEN_ID = Secret 'vault-root'
            try { $null = Invoke-Docker @('run', '-d', '--name', 'vero-install-vault', '--network', 'container:vero-install-server', '-e', 'VAULT_DEV_ROOT_TOKEN_ID',
                    '-e', 'VAULT_DEV_LISTEN_ADDRESS=0.0.0.0:18295', '--cap-add', 'IPC_LOCK', 'hashicorp/vault:1.17.6') }
            finally { Remove-Item Env:VAULT_DEV_ROOT_TOKEN_ID }
        }
        for ($i = 0; $i -lt 60; $i++) { try { if ((Invoke-WebRequest 'http://127.0.0.1:18295/v1/sys/health' -TimeoutSec 2).StatusCode -eq 200) { break } } catch { }; Start-Sleep -Milliseconds 500 }
    }
    Step 'C. Runbook "Keys for a customer": Setup-SDV-VaultTransit.ps1 (pwsh, Mac)' {
        $login = Join-Path $secrets 'vero-vault-login.properties'
        if (Test-Path $login) { return }
        $pkgFolder = Join-Path $run 'pkg-mac'
        if (-not (Test-Path $pkgFolder)) { Expand-Archive -LiteralPath $pkgZip -DestinationPath $pkgFolder }
        $env:VAULT_TOKEN = Secret 'vault-root'
        try {
            $before = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
            # Vero runs on the same host as this Vault here, so Vault sees it come from 127.0.0.1.
            $out = & pwsh -NoProfile -File (Join-Path $pkgFolder "$pkgName/Setup-SDV-VaultTransit.ps1") -VaultAddress 'http://127.0.0.1:18295' `
                -VeroAddresses '127.0.0.1/32' -OutFile $login 2>&1 | Out-String
            $code = $LASTEXITCODE; $ErrorActionPreference = $before
        } finally { Remove-Item Env:VAULT_TOKEN }
        Add-Content -Path (Join-Path $PSScriptRoot 'install-0097-linux-vault.log') -Value $out
        if ($code -ne 0) { throw "Setup-SDV-VaultTransit.ps1 exit $code (log: install-0097-linux-vault.log)" }
        if (([IO.File]::GetUnixFileMode($login)) -ne [IO.UnixFileMode]'UserRead, UserWrite') { throw 'check: the login file is not this user''s only' }
    }
}

function Kc([string[]]$KcArgs) {
    $before = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    $out = & docker exec vero-install-keycloak /opt/keycloak/bin/kcadm.sh @KcArgs 2>&1 | Out-String
    $code = $LASTEXITCODE; $ErrorActionPreference = $before
    if ($code -ne 0) { throw "kcadm $($KcArgs[0..1] -join ' ') failed: $out" }
    $out
}
$certs = Join-Path $secrets 'certs'
if ($all -or $Phase -contains 'keycloak') {
    Step 'D. A test certificate authority and the login system''s certificate' {
        if (Test-Path (Join-Path $certs 'tls.crt')) { return }
        New-Item -ItemType Directory -Force -Path $certs | Out-Null
        $ext = Join-Path $certs 'leaf.ext'
        Set-Content -Path $ext -Value "subjectAltName=DNS:localhost,IP:127.0.0.1`nextendedKeyUsage=serverAuth`nbasicConstraints=CA:FALSE"
        $before = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        & openssl req -x509 -newkey rsa:2048 -nodes -keyout (Join-Path $certs 'ca.key') -out (Join-Path $certs 'ca.pem') -days 30 -subj '/CN=Acme test CA (Vero install proof)' *> $null
        & openssl req -newkey rsa:2048 -nodes -keyout (Join-Path $certs 'tls.key') -out (Join-Path $certs 'tls.csr') -subj '/CN=localhost' *> $null
        & openssl x509 -req -in (Join-Path $certs 'tls.csr') -CA (Join-Path $certs 'ca.pem') -CAkey (Join-Path $certs 'ca.key') -CAcreateserial -days 30 -extfile $ext -out (Join-Path $certs 'tls.crt') *> $null
        $ErrorActionPreference = $before
        if (-not (Test-Path (Join-Path $certs 'tls.crt'))) { throw 'openssl did not make the certificate' }
        # Keycloak reads the key as its own user.
        [IO.File]::SetUnixFileMode((Join-Path $certs 'tls.key'), [IO.UnixFileMode]'UserRead, UserWrite, GroupRead, OtherRead')
    }
    Step 'D. Keycloak 26 with https (vero-install-keycloak, on the server''s network)' {
        if (-not (Exists 'vero-install-keycloak')) {
            $env:KC_BOOTSTRAP_ADMIN_USERNAME = 'admin'; $env:KC_BOOTSTRAP_ADMIN_PASSWORD = Secret 'kc-admin'
            try { $null = Invoke-Docker @('run', '-d', '--name', 'vero-install-keycloak', '--network', 'container:vero-install-server',
                    '-e', 'KC_BOOTSTRAP_ADMIN_USERNAME', '-e', 'KC_BOOTSTRAP_ADMIN_PASSWORD', '-e', 'JAVA_OPTS_APPEND=-Djava.net.preferIPv4Stack=true',
                    '-e', 'KC_HTTPS_CERTIFICATE_FILE=/certs/tls.crt', '-e', 'KC_HTTPS_CERTIFICATE_KEY_FILE=/certs/tls.key', '-v', "${certs}:/certs:ro",
                    'quay.io/keycloak/keycloak:26.8.2', 'start-dev', '--https-port=18298', '--http-host=0.0.0.0') }
            finally { Remove-Item Env:KC_BOOTSTRAP_ADMIN_USERNAME, Env:KC_BOOTSTRAP_ADMIN_PASSWORD }
        }
        $ok = $false
        for ($i = 0; $i -lt 180; $i++) { if ((& curl -s --cacert (Join-Path $certs 'ca.pem') -o /dev/null -w '%{http_code}' https://localhost:18298/realms/master) -eq '200') { $ok = $true; break }; Start-Sleep 1 }
        if (-not $ok) { throw 'Keycloak does not answer on https://localhost:18298' }
    }
    Step 'D. The login system, from SETUP.md section 2 (realm acme)' {
        $null = Kc @('config', 'credentials', '--server', 'http://localhost:8080', '--realm', 'master', '--user', 'admin', '--password', (Secret 'kc-admin'))
        if (-not ((Kc @('get', 'realms', '--fields', 'realm')) -match '"acme"')) { $null = Kc @('create', 'realms', '-s', 'realm=acme', '-s', 'enabled=true', '-s', 'accessTokenLifespan=900') }
        $aud = @{ name = 'vero-api audience'; protocol = 'openid-connect'; protocolMapper = 'oidc-audience-mapper'
            config = @{ 'included.custom.audience' = 'vero-api'; 'access.token.claim' = 'true'; 'id.token.claim' = 'false' } }
        $groups = @{ name = 'groups'; protocol = 'openid-connect'; protocolMapper = 'oidc-group-membership-mapper'
            config = @{ 'claim.name' = 'groups'; 'full.path' = 'false'; 'access.token.claim' = 'true'; 'id.token.claim' = 'false'; 'userinfo.token.claim' = 'false' } }
        $browserClient = { param($id) @{ clientId = $id; publicClient = $true; standardFlowEnabled = $true; implicitFlowEnabled = $false; directAccessGrantsEnabled = $false
               redirectUris = @('https://localhost:18299/'); webOrigins = @('https://localhost:18299')
               attributes = @{ 'pkce.code.challenge.method' = 'S256'; 'post.logout.redirect.uris' = 'https://localhost:18299/' }; protocolMappers = @($aud, $groups) } }
        $clients = @(
            (& $browserClient 'vero-web'),
            # Item 6: a second browser client, for the sign-in change and its rollback.
            (& $browserClient 'vero-web-b'),
            @{ clientId = 'acme-loans'; publicClient = $false; serviceAccountsEnabled = $true; standardFlowEnabled = $false; directAccessGrantsEnabled = $false
               protocolMappers = @($aud) })
        foreach ($c in $clients) {
            if ((Kc @('get', 'clients', '-r', 'acme', '-q', "clientId=$($c.clientId)", '--fields', 'id')) -match '"id"') { continue }
            $json = $c | ConvertTo-Json -Depth 6 -Compress
            $before = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
            $out = $json | & docker exec -i vero-install-keycloak /opt/keycloak/bin/kcadm.sh create clients -r acme -f - 2>&1 | Out-String
            $code = $LASTEXITCODE; $ErrorActionPreference = $before
            if ($code -ne 0) { throw "client $($c.clientId): $out" }
        }
        $loans = ((Kc @('get', 'clients', '-r', 'acme', '-q', 'clientId=acme-loans', '--fields', 'id')) | ConvertFrom-Json)[0].id
        $f = Join-Path $secrets 'kc-acme-loans'
        [IO.File]::WriteAllText($f, ((Kc @('get', "clients/$loans/client-secret", '-r', 'acme')) | ConvertFrom-Json).value)
        [IO.File]::SetUnixFileMode($f, [IO.UnixFileMode]'UserRead, UserWrite')
        foreach ($g in 'Vero IT', 'Vero Admins', 'Finance Readers') {
            if (-not ((Kc @('get', 'groups', '-r', 'acme', '--fields', 'name')) -match [regex]::Escape("""$g"""))) { $null = Kc @('create', 'groups', '-r', 'acme', '-s', "name=$g") }
        }
        $allGroups = (Kc @('get', 'groups', '-r', 'acme', '--fields', 'id,name')) | ConvertFrom-Json
        foreach ($u in @(@('it.admin', 'Ivo', 'Tech', 'Vero IT'), @('ba.admin', 'Bea', 'Admin', 'Vero Admins'), @('reader', 'Rae', 'Reader', 'Finance Readers'))) {
            if (-not ((Kc @('get', 'users', '-r', 'acme', '-q', "username=$($u[0])", '--fields', 'id')) -match '"id"')) {
                $null = Kc @('create', 'users', '-r', 'acme', '-s', "username=$($u[0])", '-s', 'enabled=true', '-s', "firstName=$($u[1])", '-s', "lastName=$($u[2])",
                    '-s', "email=$($u[0])@acme.example", '-s', 'emailVerified=true')
            }
            $null = Kc @('set-password', '-r', 'acme', '--username', $u[0], '--new-password', (Secret "kc-user-$($u[0])"))
            $uid = ((Kc @('get', 'users', '-r', 'acme', '-q', "username=$($u[0])", '--fields', 'id')) | ConvertFrom-Json)[0].id
            $gid = ($allGroups | Where-Object { $_.name -eq $u[3] })[0].id
            $null = Kc @('update', "users/$uid/groups/$gid", '-r', 'acme', '-s', 'realm=acme', '-s', "userId=$uid", '-s', "groupId=$gid", '-n')
        }
    }
}
if ($all -or $Phase -contains 'install') {
    Step 'E. "Files from us": copy, check the checksum, unpack to /opt/vero' {
        $null = Invoke-Docker @('cp', $pkgZip, 'vero-install-server:/root/')
        $null = Invoke-Docker @('cp', "$pkgZip.sha256", 'vero-install-server:/root/')
        $null = Invoke-Docker @('cp', (Join-Path $certs 'ca.pem'), 'vero-install-server:/root/company-ca.pem')
        $null = OnServer @"
cd /root
sha256sum -c $pkgName.zip.sha256
rm -rf $pkgName && unzip -q $pkgName.zip
mkdir -p /opt/vero && cp -r $pkgName/. /opt/vero/
cd /opt/vero && sha256sum --quiet -c SHA256SUMS.txt
cp /root/company-ca.pem /opt/vero/company-ca.pem
"@
    }
    Step 'E. "Your own certificate authority" (Linux lines, word for word)' {
        $null = OnServer @'
JAVA_HOME="${JAVA_HOME:-$(dirname "$(dirname "$(readlink -f "$(command -v java)")")")}"
cp "$JAVA_HOME/lib/security/cacerts" /opt/vero/vero-trust.jks
"$JAVA_HOME/bin/keytool" -importcert -noprompt -alias company-ca -file /opt/vero/company-ca.pem -keystore /opt/vero/vero-trust.jks -storepass changeit
'@ -Log 'install-0097-linux-trust.log'
    }
}
if ($all -or $Phase -contains 'schema') {
    Step 'F. "The schema step" (Linux: update-sdv-schema.sh)' {
        $env:SDV_SCHEMA_DB_PASSWORD = Secret 'pg-vero-owner'
        try { $null = OnServer 'cd /opt/vero && chmod +x update-sdv-schema.sh setup.sh && ./update-sdv-schema.sh update --url jdbc:postgresql://vero-install-postgres:5432/vero --username vero_owner' -Env @('SDV_SCHEMA_DB_PASSWORD') -Log 'install-0097-linux-schema.log' }
        finally { Remove-Item Env:SDV_SCHEMA_DB_PASSWORD }
    }
}
$signinJson = {
    param([string]$BrowserClient)
    [ordered]@{ format = 'platform-signin/1'; tenantId = 'TEN-VERO-DEMO-0001'; mode = 'direct'
        loginSystem = [ordered]@{ type = 'OIDC'; issuer = 'https://localhost:18298/realms/acme'; providerId = 'customer-oidc' }
        products = @{ SDV = [ordered]@{ browserClientId = $BrowserClient; apiAudience = 'vero-api'; roleMappingFile = 'role-mapping-SDV.csv'
            clientBindingsFile = 'client-bindings-SDV.csv'; sources = @(@{ key = 'loan-system'; name = 'Loan servicing system' }) } }
        timeZone = 'America/New_York' } | ConvertTo-Json -Depth 6
}
if ($all -or $Phase -contains 'setup') {
    Step 'G. SETUP.md section 2: the files you write' {
        $files = Join-Path $run 'setup-files'
        New-Item -ItemType Directory -Force -Path $files | Out-Null
        Copy-Item (Join-Path $repo 'dev/setup/licence-vero-demo.json') (Join-Path $files 'licence.json')   # stands in for "your licence"
        Set-Content -Path (Join-Path $files 'signin.json') -Value (& $signinJson 'vero-web')
        Set-Content -Path (Join-Path $files 'signin-b.json') -Value (& $signinJson 'vero-web-b')
        Set-Content -Path (Join-Path $files 'role-mapping-SDV.csv') -Value "# Format: platform-role-mapping/1`n# Product: SDV`nentity_id,entity_name,group,role`nENT-VERO-DEMO-0001,,Vero IT,IT_ADMIN`nENT-VERO-DEMO-0001,,Vero Admins,BUSINESS_ADMIN`nENT-VERO-DEMO-0001,,Finance Readers,BUSINESS_USER"
        Set-Content -Path (Join-Path $files 'client-bindings-SDV.csv') -Value "client_id,entity_slot,source,description`nacme-loans,ENT-VERO-DEMO-0001,loan-system,Loan servicing system"
        $null = OnServer 'mkdir -p /opt/vero/setup-files'
        foreach ($f in Get-ChildItem $files) { $null = Invoke-Docker @('cp', $f.FullName, "vero-install-server:/opt/vero/setup-files/$($f.Name)") }
    }
    Step 'G. Setup: plan, then apply (setup.sh, in /opt/vero)' {
        $env:SETUP_TOKEN = (Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:18295/v1/auth/token/create' -Headers @{ 'X-Vault-Token' = (Secret 'vault-root') } `
            -Body (@{ policies = @('platform-crypto-setup'); ttl = '15m'; no_default_policy = $true } | ConvertTo-Json) -ContentType 'application/json').auth.client_token
        $env:APP_PASSWORD = Secret 'pg-vero-app'
        try {
            $null = OnServer @'
cd /opt/vero
export PLATFORM_SETUP_DB_URL=jdbc:postgresql://vero-install-postgres:5432/vero PLATFORM_SETUP_DB_USER=vero_app PLATFORM_SETUP_DB_PASSWORD="$APP_PASSWORD"
export PLATFORM_SETUP_VAULT_ADDR=http://127.0.0.1:18295 PLATFORM_SETUP_VAULT_TRANSIT_MOUNT=vero-transit PLATFORM_SETUP_VAULT_TOKEN="$SETUP_TOKEN"
export JAVA_TOOL_OPTIONS="-Djavax.net.ssl.trustStore=/opt/vero/vero-trust.jks"
./setup.sh plan --licence setup-files/licence.json --signin setup-files/signin.json
./setup.sh apply --licence setup-files/licence.json --signin setup-files/signin.json
test -f /opt/vero/platform-tenant.properties
'@ -Env @('SETUP_TOKEN', 'APP_PASSWORD') -Log 'install-0097-linux-setup.log'
        } finally { Remove-Item Env:SETUP_TOKEN, Env:APP_PASSWORD }
    }
}
if ($all -or $Phase -contains 'service') {
    Step 'H. "The first start": Linux, as a service (systemd)' {
        $null = Invoke-Docker @('cp', (Join-Path $secrets 'vero-vault-login.properties'), 'vero-install-server:/root/vero-vault-login.properties')
        $env:APP_PASSWORD = Secret 'pg-vero-app'
        try {
            $null = OnServer @'
id vero >/dev/null 2>&1 || useradd --system --home-dir /opt/vero --shell /usr/sbin/nologin vero
mkdir -p /etc/vero /var/lib/vero/documents /var/lib/vero/erase-log
chown -R vero:vero /var/lib/vero /opt/vero
install -o root -g vero -m 640 /root/vero-vault-login.properties /etc/vero/vero-vault-login.properties && rm /root/vero-vault-login.properties
umask 077
sed -e "s|^SDV_DB_URL=.*|SDV_DB_URL=jdbc:postgresql://vero-install-postgres:5432/vero|" \
    -e "s|^SDV_DB_USERNAME=.*|SDV_DB_USERNAME=vero_app|" \
    -e "s|^SDV_DB_PASSWORD=.*|SDV_DB_PASSWORD=$APP_PASSWORD|" \
    -e "s|^SDV_KEY_SERVICE_ADDRESS=.*|SDV_KEY_SERVICE_ADDRESS=http://127.0.0.1:18295|" \
    -e "s|^SDV_AUTH_JWT_ISSUER=.*|SDV_AUTH_JWT_ISSUER=https://localhost:18298/realms/acme|" \
    -e "s|^SDV_AUTH_JWT_JWK_SET_URI=.*|SDV_AUTH_JWT_JWK_SET_URI=https://localhost:18298/realms/acme/protocol/openid-connect/certs|" \
    -e "s|^SDV_AUTH_JWT_AUDIENCE=.*|SDV_AUTH_JWT_AUDIENCE=vero-api|" \
    -e "s|^SDV_PUBLIC_URL=.*|SDV_PUBLIC_URL=https://localhost:18299|" \
    -e "s|^#SDV_OUTBOUND_ALLOW_INTERNAL_ADDRESSES=|SDV_OUTBOUND_ALLOW_INTERNAL_ADDRESSES=|" \
    -e "s|^#JAVA_TOOL_OPTIONS=|JAVA_TOOL_OPTIONS=|" \
    -e "s|^#PLATFORM_OUTBOUND_PRIVATE_CA_FILE=|PLATFORM_OUTBOUND_PRIVATE_CA_FILE=|" \
    /opt/vero/service/vero.env.example > /etc/vero/vero.env
chown root:root /etc/vero/vero.env && chmod 600 /etc/vero/vero.env
cp /opt/vero/service/vero.service /etc/systemd/system/vero.service
systemctl daemon-reload
systemctl enable --now vero
for i in $(seq 1 120); do
  if curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8280/actuator/health/readiness | grep -q 200; then break; fi
  sleep 1
done
curl -si http://127.0.0.1:8280/actuator/health/readiness | sed -n 1p
curl -s http://127.0.0.1:8280/actuator/health/readiness | grep UP >/dev/null
journalctl -u vero --no-pager | grep 'the database matches this Vero version' >/dev/null
systemctl is-active vero
'@ -Env @('APP_PASSWORD') -Log 'install-0097-linux-service.log'
        } finally { Remove-Item Env:APP_PASSWORD }
    }
}
if ($all -or $Phase -contains 'web') {
    Step 'I. Web server (nginx, the runbook''s server block)' {
        if (-not (Exists 'vero-install-web')) {
            $null = Invoke-Docker @('run', '-d', '--name', 'vero-install-web', '--network', 'container:vero-install-server',
                '-v', "$(Join-Path $PSScriptRoot 'nginx-vero-linux.conf'):/etc/nginx/conf.d/default.conf:ro",
                '-v', "$(Join-Path $run "pkg-mac/$pkgName/screens"):/srv/vero/screens:ro", '-v', "${certs}:/etc/nginx/certs:ro", 'nginx:1.27')
        }
        $ok = $false
        for ($i = 0; $i -lt 30; $i++) { if ((& curl -s --cacert (Join-Path $certs 'ca.pem') -o /dev/null -w '%{http_code}' https://localhost:18299/) -eq '200') { $ok = $true; break }; Start-Sleep 1 }
        if (-not $ok) { throw 'the web server does not serve the screens on https://localhost:18299' }
        if ((& curl -s --cacert (Join-Path $certs 'ca.pem') -o /dev/null -w '%{http_code}' https://localhost:18299/actuator/health) -ne '404') { throw 'check: /actuator/ must not be passed on' }
        if ((& curl -s --cacert (Join-Path $certs 'ca.pem') https://localhost:18299/api/v1/session/sign-in) -notmatch 'vero-web') { throw 'check: /api/ is not passed to Vero' }
    }
}
if ($all -or $Phase -contains 'backup') {
    Step 'J. Backup (backup runbook 4, 5, 7): database, documents, settings' {
        $env:OWNER_PASSWORD = Secret 'pg-vero-owner'
        try {
            $null = OnServer @'
mkdir -p /root/backup && cd /root/backup
PGPASSWORD="$OWNER_PASSWORD" pg_dump -h vero-install-postgres -U vero_owner -Fc -f vero.dump vero
tar -C /var/lib/vero -czf documents.tgz documents
tar -C / -czf settings.tgz etc/vero opt/vero/platform-tenant.properties
ls -l /root/backup
'@ -Env @('OWNER_PASSWORD') -Log 'install-0097-linux-backup.log'
        } finally { Remove-Item Env:OWNER_PASSWORD }
    }
}
if ($all -or $Phase -contains 'restore') {
    Step 'K. Restore to a second database (vero_restore) and the document folder' {
        $null = Psql 'postgres' "create database vero_restore owner vero_owner; revoke all on database vero_restore from public; grant connect on database vero_restore to vero_app;"
        $env:OWNER_PASSWORD = Secret 'pg-vero-owner'
        try {
            $null = OnServer @'
systemctl stop vero
PGPASSWORD="$OWNER_PASSWORD" pg_restore -h vero-install-postgres -U vero_owner -d vero_restore --exit-on-error /root/backup/vero.dump
mv /var/lib/vero/documents /var/lib/vero/documents.before-restore
tar -C /var/lib/vero -xzf /root/backup/documents.tgz
sed -i 's|^SDV_DB_URL=.*|SDV_DB_URL=jdbc:postgresql://vero-install-postgres:5432/vero_restore|' /etc/vero/vero.env
'@ -Env @('OWNER_PASSWORD') -Log 'install-0097-linux-restore.log'
        } finally { Remove-Item Env:OWNER_PASSWORD }
    }
    Step 'K. Backup runbook 10: start paused, erase replay, start' {
        $null = OnServer @'
systemctl start vero
for i in $(seq 1 90); do code=$(curl -s -o /tmp/ready.json -w '%{http_code}' http://127.0.0.1:8280/actuator/health/readiness || true); [ "$code" = 200 ] || [ "$code" = 503 ] && break; sleep 1; done
echo "readiness after the restore: $code $(cat /tmp/ready.json)"
systemctl stop vero
# "Replay, once, with Vero's normal settings and the working folder, while no Vero runs" (as the service account).
systemd-run --quiet --wait --pipe --uid=vero --gid=vero -p WorkingDirectory=/opt/vero -p EnvironmentFile=/etc/vero/vero.env \
  /usr/bin/java -jar /opt/vero/sdv-web-1.0.0-rc1.jar --erase-replay
echo "erase replay: exit $?"
systemctl start vero
for i in $(seq 1 120); do curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8280/actuator/health/readiness | grep 200 >/dev/null && break; sleep 1; done
curl -si http://127.0.0.1:8280/actuator/health/readiness | sed -n 1p
'@ -Log 'install-0097-linux-restore.log'
    }
}
# Task item 6 (0099, Q-3): setup's sign-in change and its rollback, on the database Vero runs on now (vero_restore).
$setupEnv = @'
cd /opt/vero
export PLATFORM_SETUP_DB_URL=jdbc:postgresql://vero-install-postgres:5432/vero_restore PLATFORM_SETUP_DB_USER=vero_app PLATFORM_SETUP_DB_PASSWORD="$APP_PASSWORD"
export PLATFORM_SETUP_VAULT_ADDR=http://127.0.0.1:18295 PLATFORM_SETUP_VAULT_TRANSIT_MOUNT=vero-transit PLATFORM_SETUP_VAULT_TOKEN="${SETUP_TOKEN:-}"
export JAVA_TOOL_OPTIONS="-Djavax.net.ssl.trustStore=/opt/vero/vero-trust.jks"
set +e
'@
if ($Phase -contains 'signin-change') {
    Step 'L. SETUP.md "Changing the sign-in": plan, apply --replace-connection (signin-b.json)' {
        $env:SETUP_TOKEN = (Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:18295/v1/auth/token/create' -Headers @{ 'X-Vault-Token' = (Secret 'vault-root') } `
            -Body (@{ policies = @('platform-crypto-setup'); ttl = '15m'; no_default_policy = $true } | ConvertTo-Json) -ContentType 'application/json').auth.client_token
        $env:APP_PASSWORD = Secret 'pg-vero-app'
        try {
            $null = OnServer ($setupEnv + "`n" + @'
./setup.sh plan --licence setup-files/licence.json --signin setup-files/signin-b.json; echo "plan: exit $?"
./setup.sh apply --licence setup-files/licence.json --signin setup-files/signin-b.json --replace-connection; echo "apply --replace-connection: exit $?"
'@) -Env @('SETUP_TOKEN', 'APP_PASSWORD') -Log 'install-0097-linux-signin.log'
        } finally { Remove-Item Env:SETUP_TOKEN, Env:APP_PASSWORD }
    }
}
if ($Phase -contains 'signin-rollback') {
    Step 'L. SETUP.md "Going back to the previous sign-in": rollback-login-connection' {
        $env:APP_PASSWORD = Secret 'pg-vero-app'
        try {
            $null = OnServer ($setupEnv + "`n" + @'
java -jar sdv-setup-1.0.0-rc1.jar identity rollback-login-connection --tenant-id TEN-VERO-DEMO-0001 --product SDV; echo "rollback (look): exit $?"
java -jar sdv-setup-1.0.0-rc1.jar identity rollback-login-connection --tenant-id TEN-VERO-DEMO-0001 --product SDV --apply; echo "rollback --apply: exit $?"
'@) -Env @('APP_PASSWORD') -Log 'install-0097-linux-signin.log'
        } finally { Remove-Item Env:APP_PASSWORD }
    }
}
# The product fix (CachedIdentityLookup, SDV-AUT-007 right after the first activation), end to end: Vero's jar built with the
# fix put on the server, and a first start on a third scratch database (vero_fresh) made like the first one.
if ($Phase -contains 'fix-proof') {
    Step 'M. A third database (vero_fresh), its schema and setup' {
        $null = Psql 'postgres' "create database vero_fresh owner vero_owner; revoke all on database vero_fresh from public; grant connect on database vero_fresh to vero_app;"
        $null = Psql 'vero_fresh' "revoke create on schema public from public; grant usage on schema public to vero_app; alter default privileges for role vero_owner in schema public grant select, insert, update, delete on tables to vero_app;"
        $env:SDV_SCHEMA_DB_PASSWORD = Secret 'pg-vero-owner'
        try { $null = OnServer 'cd /opt/vero && ./update-sdv-schema.sh update --url jdbc:postgresql://vero-install-postgres:5432/vero_fresh --username vero_owner' -Env @('SDV_SCHEMA_DB_PASSWORD') -Log 'install-0097-linux-fix.log' }
        finally { Remove-Item Env:SDV_SCHEMA_DB_PASSWORD }
        $env:SETUP_TOKEN = (Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:18295/v1/auth/token/create' -Headers @{ 'X-Vault-Token' = (Secret 'vault-root') } `
            -Body (@{ policies = @('platform-crypto-setup'); ttl = '15m'; no_default_policy = $true } | ConvertTo-Json) -ContentType 'application/json').auth.client_token
        $env:APP_PASSWORD = Secret 'pg-vero-app'
        try {
            $null = OnServer @'
cd /opt/vero
export PLATFORM_SETUP_DB_URL=jdbc:postgresql://vero-install-postgres:5432/vero_fresh PLATFORM_SETUP_DB_USER=vero_app PLATFORM_SETUP_DB_PASSWORD="$APP_PASSWORD"
export PLATFORM_SETUP_VAULT_ADDR=http://127.0.0.1:18295 PLATFORM_SETUP_VAULT_TRANSIT_MOUNT=vero-transit PLATFORM_SETUP_VAULT_TOKEN="$SETUP_TOKEN"
export JAVA_TOOL_OPTIONS="-Djavax.net.ssl.trustStore=/opt/vero/vero-trust.jks"
./setup.sh apply --licence setup-files/licence.json --signin setup-files/signin.json
'@ -Env @('SETUP_TOKEN', 'APP_PASSWORD') -Log 'install-0097-linux-fix.log'
        } finally { Remove-Item Env:SETUP_TOKEN, Env:APP_PASSWORD }
    }
    Step 'M. Vero''s jar with the fix in place of the package''s, on vero_fresh' {
        $null = Invoke-Docker @('cp', (Join-Path $repo 'backend/sdv-web/target/sdv-web-0.1.0-SNAPSHOT.jar'), 'vero-install-server:/root/sdv-web-fixed.jar')
        $null = OnServer @'
systemctl stop vero
test -f /opt/vero/sdv-web-1.0.0-rc1.jar.package || cp -p /opt/vero/sdv-web-1.0.0-rc1.jar /opt/vero/sdv-web-1.0.0-rc1.jar.package
install -o root -g root -m 644 /root/sdv-web-fixed.jar /opt/vero/sdv-web-1.0.0-rc1.jar
sed -i 's|^SDV_DB_URL=.*|SDV_DB_URL=jdbc:postgresql://vero-install-postgres:5432/vero_fresh|' /etc/vero/vero.env
mkdir -p /var/lib/vero/fresh/documents /var/lib/vero/fresh/erase-log && chown -R vero:vero /var/lib/vero/fresh
sed -i 's|^SDV_ERASE_LOG_FOLDER=.*|SDV_ERASE_LOG_FOLDER=/var/lib/vero/fresh/erase-log|; s|^SDV_STORAGE_ALLOWED_ROOTS=.*|SDV_STORAGE_ALLOWED_ROOTS=/var/lib/vero/fresh/documents|' /etc/vero/vero.env
systemctl start vero
for i in $(seq 1 120); do curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8280/actuator/health/readiness | grep 200 >/dev/null && break; sleep 1; done
curl -si http://127.0.0.1:8280/actuator/health/readiness | sed -n 1p
'@ -Log 'install-0097-linux-fix.log'
    }
}
