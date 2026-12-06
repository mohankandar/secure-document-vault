<#
Task 0104: runs a command in a session of its own (setsid), so it keeps running when the terminal or the command that
started it ends, as the Windows scripts' own windows do. Used by Start-SdvUnixBackground (SdvUnix.ps1) on macOS and Linux.
The whole command stays on this process's command line, so the stop scripts can still tell which process is Vero's.
#>
param([Parameter(Mandatory = $true, ValueFromRemainingArguments = $true)][string[]]$Command)
Add-Type -Namespace SdvLocal -Name Posix -MemberDefinition '[System.Runtime.InteropServices.DllImport("libc")] public static extern int setsid();'
$null = [SdvLocal.Posix]::setsid()
$rest = @($Command | Select-Object -Skip 1)
& $Command[0] @rest
exit $LASTEXITCODE
