<#
Task 0104: what the local scripts need on macOS (and Linux) in place of Windows' Win32_Process, taskkill, Get-NetTCPConnection
and icacls. Dot-sourced by those scripts only when they do not run on Windows; the Windows lines stay as they were.
Only programs every Mac has: ps, pgrep, lsof, kill, nohup.
#>

# The process with this number: its program name and its whole command line, or $null when there is none.
function Get-SdvUnixProcess([int]$Id) {
    if ($Id -le 0) { return $null }
    $name = (& ps -p $Id -o comm= 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or -not $name) { return $null }
    $line = (& ps -p $Id -o args= 2>$null | Out-String).Trim()
    [pscustomobject]@{ Id = $Id; Name = (Split-Path -Leaf $name); CommandLine = $line }
}

# The process and everything it started, deepest first.
function Get-SdvUnixProcessTree([int]$Id) {
    $all = New-Object System.Collections.Generic.List[int]
    foreach ($child in @(& pgrep -P $Id 2>$null)) {
        $n = 0
        if ([int]::TryParse([string]$child, [ref]$n)) { foreach ($c in (Get-SdvUnixProcessTree $n)) { $all.Add($c) } }
    }
    $all.Add($Id)
    $all
}

# Like taskkill /T /F: the process and its children. They are asked to end first (a Java server closes cleanly), and
# whatever is still there after -Seconds is ended for good.
function Stop-SdvUnixProcessTree([int]$Id, [int]$Seconds = 15) {
    $tree = @(Get-SdvUnixProcessTree $Id)
    foreach ($one in $tree) { & kill -TERM $one 2>$null }
    for ($i = 0; $i -lt $Seconds * 2; $i++) {
        if (-not @($tree | Where-Object { Get-SdvUnixProcess $_ }).Count) { return }
        Start-Sleep -Milliseconds 500
    }
    foreach ($one in $tree) { if (Get-SdvUnixProcess $one) { & kill -KILL $one 2>$null } }
}

# The numbers of the processes that listen on this TCP port of this computer (none: an empty list).
function Get-SdvUnixListener([int]$Port) {
    @(& lsof -nP "-iTCP:$Port" -sTCP:LISTEN -t 2>$null | ForEach-Object { [int]$_ } | Sort-Object -Unique)
}

# Starts a program in the background, in a session of its own (SdvDetached.ps1): it keeps running when the terminal or
# the command that started it ends, as the Windows scripts' own windows do. The process returned is the pwsh that runs
# it; its command line holds the whole command. The output goes straight into the two log files (sh opens them, then
# execs): not through Start-Process -RedirectStandardOutput, whose pipe ends with this pwsh and then stops the program
# at its next line of output.
function Start-SdvUnixBackground([string]$FilePath, [string[]]$Arguments, [string]$WorkingDirectory, [string]$OutLog, [string]$ErrLog) {
    $start = New-Object System.Diagnostics.ProcessStartInfo
    $start.FileName = '/bin/sh'
    $start.WorkingDirectory = $WorkingDirectory
    $start.UseShellExecute = $false
    $all = @('-c', 'o=$1; e=$2; shift 2; exec nohup "$@" </dev/null >>"$o" 2>>"$e"', 'sh', $OutLog, $ErrLog,
        (Get-Process -Id $PID).Path, '-NoProfile', '-File', (Join-Path $PSScriptRoot 'SdvDetached.ps1'), $FilePath) + @($Arguments)
    foreach ($a in $all) { $start.ArgumentList.Add([string]$a) }
    Set-Content -LiteralPath $OutLog -Value $null; Set-Content -LiteralPath $ErrLog -Value $null  # a new log each start
    [System.Diagnostics.Process]::Start($start)
}

# A file only this user may read and write (chmod 600), made empty when it is not there. In place of icacls.
function Protect-SdvUnixFile([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { [IO.File]::WriteAllBytes($Path, [byte[]]@()) }
    [IO.File]::SetUnixFileMode($Path, [IO.UnixFileMode]'UserRead, UserWrite')
    $mode = [IO.File]::GetUnixFileMode($Path)
    if ($mode -ne [IO.UnixFileMode]'UserRead, UserWrite') { throw "Could not limit who may read $Path." }
}

# Docker Desktop must be running: a plain message instead of Docker's own.
function Assert-SdvDocker {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker is required on PATH. Install Docker Desktop.' }
    & docker info --format '{{.ServerVersion}}' *> $null
    if ($LASTEXITCODE -ne 0) { throw 'Docker is not running. Start Docker Desktop first.' }
}
