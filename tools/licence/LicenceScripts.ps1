# Task 0093: what New-SDV-ReleaseLicenceKey.ps1 and New-SDV-Licence.ps1 share. Dot-sourced by them; does nothing by itself.
# Task 0134: they also run in PowerShell 7 on macOS and Linux. Windows does what it did before.

$script:OnWindows = [Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT

function Refuse([string]$Why) { Write-Host "REFUSED: $Why" -ForegroundColor Red; Write-Host 'Nothing was changed.'; exit 1 }

# A full path to a folder that is there, is no link, and is outside every repository and synchronised folder.
# On macOS and Linux, -OwnerOnly also asks that the folder is this user's and nobody else may read or enter it.
function Assert-SafeFolder([string]$Folder, [string]$What, [switch]$OwnerOnly) {
    if (-not $script:OnWindows) { return (Assert-SafeUnixFolder $Folder $What -OwnerOnly:$OwnerOnly) }
    if (-not [IO.Path]::IsPathRooted($Folder) -or $Folder -notmatch '^[A-Za-z]:[\\/]') { Refuse "$What must be a full path on this computer, such as D:\keys." }
    $full = [IO.Path]::GetFullPath($Folder)
    if (-not (Test-Path -LiteralPath $full -PathType Container)) { Refuse "The folder $full isn't there. Make it first." }
    if ((New-Object IO.DriveInfo ([IO.Path]::GetPathRoot($full))).DriveType -eq 'Network') { Refuse "$What must not be on a network drive." }
    foreach ($sync in @($env:OneDrive, $env:OneDriveCommercial, $env:OneDriveConsumer)) {
        if ($sync -and ($full.TrimEnd('\') + '\').StartsWith($sync.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { Refuse "$What must not be in a folder that is copied to the cloud ($sync)." }
    }
    for ($d = New-Object IO.DirectoryInfo $full; $null -ne $d; $d = $d.Parent) {
        if ($null -ne $d.Parent -and ($d.Attributes -band [IO.FileAttributes]::ReparsePoint)) { Refuse "$What goes through a link ($($d.FullName)). Give the real folder." }
        if (Test-Path -LiteralPath (Join-Path $d.FullName '.git')) { Refuse "$What is inside the repository $($d.FullName)." }
    }
    $full
}

# The folders under the home folder that macOS or a sync app copies to the cloud: iCloud Drive (Library/Mobile Documents),
# the File Provider apps (Library/CloudStorage: OneDrive, Dropbox, Google Drive, Box), the older app folders, and Desktop and
# Documents, which iCloud copies when "Desktop & Documents Folders" is on (it can't be read from here, so they are refused).
$script:SyncedUnderHome = @('Library/Mobile Documents', 'Library/CloudStorage', 'Desktop', 'Documents', 'Dropbox', 'Google Drive', 'Box', 'Box Sync', 'iCloud Drive')

function Get-UnixOwner([string]$Path) {
    if ($IsMacOS) { (& stat -f '%u' -- $Path) } else { (& stat -c '%u' -- $Path) }
}

function Assert-SafeUnixFolder([string]$Folder, [string]$What, [switch]$OwnerOnly) {
    if (-not $Folder.StartsWith('/')) { Refuse "$What must be a full path on this computer, such as /Volumes/VeroKeys/keys." }
    $full = [IO.Path]::GetFullPath($Folder)
    if ($full.Length -gt 1) { $full = $full.TrimEnd('/') }
    if (-not (Test-Path -LiteralPath $full -PathType Container)) { Refuse "The folder $full isn't there. Make it first." }
    for ($d = New-Object IO.DirectoryInfo $full; $null -ne $d; $d = $d.Parent) {
        if ($null -ne $d.Parent -and $null -ne $d.LinkTarget) { Refuse "$What goes through a link ($($d.FullName)). Give the real folder." }
        if (Test-Path -LiteralPath (Join-Path $d.FullName '.git')) { Refuse "$What is inside the repository $($d.FullName)." }
    }
    # Case is ignored: macOS's disks usually ignore it.
    $userHome = $env:HOME
    if ($userHome) {
        $userHome = $userHome.TrimEnd('/')
        foreach ($name in $script:SyncedUnderHome) {
            $synced = "$userHome/$name"
            if (($full + '/').StartsWith($synced + '/', [StringComparison]::OrdinalIgnoreCase)) { Refuse "$What must not be in a folder that is copied to the cloud ($synced)." }
        }
        foreach ($entry in @(Get-ChildItem -LiteralPath $userHome -Directory -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'OneDrive*' -or $_.Name -like 'Dropbox*' })) {
            if (($full + '/').StartsWith($entry.FullName.TrimEnd('/') + '/', [StringComparison]::OrdinalIgnoreCase)) { Refuse "$What must not be in a folder that is copied to the cloud ($($entry.FullName))." }
        }
    }
    Assert-LocalDisk $full $What
    if ($OwnerOnly) {
        if ((Get-UnixOwner $full) -ne (& id -u)) { Refuse "The folder $full isn't yours. Make your own folder for the key." }
        $mode = [int][IO.File]::GetUnixFileMode($full)
        if ($mode -band 0x3F) { Refuse "Other people on this computer may read or enter $full. Make it yours alone: chmod 700 '$full'." }
    }
    $full
}

# Refuses a folder on a network share. The mount it is on is read from df and mount; anything not understood is refused.
function Assert-LocalDisk([string]$Full, [string]$What) {
    $line = @(& df -P -- $Full 2>$null)[-1]
    if ($line -notmatch '^.*?\s\d+%\s+(/.*)$') { Refuse "Can't tell which disk $Full is on." }
    $mountPoint = $Matches[1]
    $mounts = @(& mount)
    if ($IsMacOS) {
        # /dev/disk3s1 on /System/Volumes/Data (apfs, local, journaled)
        $entry = $mounts | Where-Object { $_.Contains(" on $mountPoint (") } | Select-Object -Last 1
        if (-not $entry) { Refuse "Can't tell which disk $Full is on." }
        $options = ($entry.Substring($entry.LastIndexOf(' on ' + $mountPoint + ' (') + $mountPoint.Length + 6).TrimEnd(')') -split ',\s*')
        if ($options -notcontains 'local') { Refuse "$What must not be on a network drive ($mountPoint)." }
    } else {
        # /dev/root on / type ext4 (rw,relatime)
        $entry = $mounts | Where-Object { $_.Contains(" on $mountPoint type ") } | Select-Object -Last 1
        if (-not $entry) { Refuse "Can't tell which disk $Full is on." }
        $type = ($entry.Substring($entry.LastIndexOf(' on ' + $mountPoint + ' type ') + $mountPoint.Length + 10) -split ' ')[0]
        if ($type -match '^(nfs\d*|cifs|smb\d*|smbfs|afs|9p|ceph|glusterfs|davfs|fuse\.sshfs|sshfs|fuse\.rclone)$') { Refuse "$What must not be on a network drive ($mountPoint, $type)." }
    }
}

# Opens a new, empty file that only this user may read and write. On macOS and Linux the file is made with mode 600, so it is
# never readable by others, not even for a moment; CreateNew never replaces a file.
function New-OwnerOnlyUnixFile([string]$Path) {
    $options = New-Object IO.FileStreamOptions
    $options.Mode = [IO.FileMode]::CreateNew
    $options.Access = [IO.FileAccess]::Write
    $options.Share = [IO.FileShare]::None
    $options.UnixCreateMode = [IO.UnixFileMode]'UserRead, UserWrite'
    [IO.File]::Open($Path, $options)
}

# True when the file is this user's and nobody else may read or write it (mode 600).
function Test-OwnerOnlyUnixFile([string]$Path) {
    ([IO.File]::GetUnixFileMode($Path) -eq [IO.UnixFileMode]'UserRead, UserWrite') -and ((Get-UnixOwner $Path) -eq (& id -u))
}

# Runs the Java tool with the platform-licensing version that backend/pom.xml names. Returns its exit code.
function Invoke-LicenceTool([string]$Root, [string[]]$ToolArguments) {
    if (-not (Get-Command java -ErrorAction SilentlyContinue)) { Refuse 'Java 21 is needed, and java was not found.' }
    [xml]$pom = Get-Content -LiteralPath ([IO.Path]::Combine($Root, 'backend', 'pom.xml')) -Raw
    $version = $pom.project.properties.'platform.core.version'
    $userHome = if ($script:OnWindows) { $env:USERPROFILE } else { $env:HOME }
    $repository = [IO.Path]::Combine($userHome, '.m2', 'repository', 'com', 'documentplatform', 'platform')
    $jars = foreach ($module in 'platform-licensing', 'platform-errors') {
        $jar = [IO.Path]::Combine($repository, $module, $version, "$module-$version.jar")
        if (-not (Test-Path -LiteralPath $jar)) { Refuse "$module $version isn't on this computer yet. Build Vero once (Build-SDV-All.ps1)." }
        $jar
    }
    # cmd.exe would not be needed, but Windows PowerShell 5.1 makes an error of a program's error output otherwise.
    $before = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { & java -cp ($jars -join [IO.Path]::PathSeparator) ([IO.Path]::Combine($Root, 'tools', 'licence', 'VeroLicenceTool.java')) @ToolArguments 2>&1 | ForEach-Object { Write-Host "$_" } }
    finally { $ErrorActionPreference = $before }
    $LASTEXITCODE
}
