<#
Task 0104: runs a command in a session of its own (setsid), so it keeps running when the terminal or the command that
started it ends, as the Windows scripts' own windows do. Used by Start-SdvUnixBackground (SdvUnix.ps1) on macOS and Linux.
The whole command stays on this process's command line, so the stop scripts can still tell which process is Vero's.

The command is read from the process's own command line, everything after this script's path, and not from PowerShell's
parameters: pwsh -File splits an argument such as --spring.datasource.url=jdbc:postgresql://… at its first colon (the
-name:value form), so Vero got no database address (task 0097, the owner test's seed Vero).
#>
$argv = [Environment]::GetCommandLineArgs()
$at = -1
for ($i = 1; $i -lt $argv.Count; $i++) {
    try { if ([IO.Path]::GetFullPath($argv[$i]) -eq $PSCommandPath) { $at = $i; break } } catch { }
}
if ($at -lt 0 -or $at -ge $argv.Count - 1) { throw 'SdvDetached.ps1: no command after the script path on the command line.' }
$command = @($argv | Select-Object -Skip ($at + 1))
Add-Type -Namespace SdvLocal -Name Posix -MemberDefinition '[System.Runtime.InteropServices.DllImport("libc")] public static extern int setsid();'
$null = [SdvLocal.Posix]::setsid()
$rest = @($command | Select-Object -Skip 1)
& $command[0] @rest
exit $LASTEXITCODE
