<#
.SYNOPSIS
  Checks that every source file is named in at least one functionality map (task 0105).

.DESCRIPTION
  Every .java file under backend/*/src/main/java and every non-test file under
  frontend/sdv-ui/src must appear, by its repository path, in a file in docs/architecture.
  Prints the count and the files left out. Exit code 1 when any file is left out.
  Reads files only; builds and starts nothing.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    $files = @(Get-ChildItem -Path backend -Recurse -File -Filter *.java |
            Where-Object { ($_.FullName -replace '\\', '/') -match '/src/main/java/' }) +
        @(Get-ChildItem -Path frontend/sdv-ui/src -Recurse -File |
            Where-Object { $_.Name -notmatch '\.test\.' })
    $paths = $files | ForEach-Object {
        [IO.Path]::GetRelativePath($root, $_.FullName) -replace '\\', '/'
    } | Sort-Object
    $maps = (Get-ChildItem -Path docs/architecture -Filter *.md | ForEach-Object { Get-Content -Raw $_.FullName }) -join "`n"
    $missing = @($paths | Where-Object { -not $maps.Contains($_) })
    Write-Host "files total:  $($paths.Count)"
    Write-Host "files mapped: $($paths.Count - $missing.Count)"
    Write-Host "left out:     $($missing.Count)"
    $missing | ForEach-Object { Write-Host "  $_" }
    if ($missing.Count -gt 0) { exit 1 }
}
finally {
    Pop-Location
}
