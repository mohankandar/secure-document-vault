# 0134 report: release licence key scripts on the Mac

Branch `feature/licence-scripts-mac`, from `staging`, one PR into `staging`. The task file says `main`. The queue row
and the branch model since task 0135 (`docs/development/BRANCHES.md`) say `staging`, so this went into `staging`.
No real key was made or opened: every check used throwaway keys in a temporary folder that is deleted at the end.

## What changed

1. **The scripts run in PowerShell 7.4 on macOS (and Linux).** These are `New-SDV-ReleaseLicenceKey.ps1`,
   `New-SDV-Licence.ps1` and `tools/licence/LicenceScripts.ps1`.
   - Paths are built without backslashes. The Java tool's class path uses the system's separator. The Maven repository
     is found under `$HOME`.
   - **The private key file** is opened with `CreateNew` and Unix mode 600 (`FileStreamOptions.UnixCreateMode`), so
     other people can never read it, not even for a moment and whatever the umask. The script then checks that the file
     is 600 and yours before the key is written into it.
   - **The key folder** is refused when it:
     - is not a full path;
     - goes through a link;
     - is inside a repository;
     - is on a network drive (read from `df` and `mount`, refused if unclear);
     - is in a folder copied to the cloud: iCloud Drive (`~/Library/Mobile Documents`), `~/Library/CloudStorage`
       (OneDrive, Dropbox, Google Drive, Box), `~/Desktop` and `~/Documents` (iCloud may copy them, and that can't be
       read from here), or `~/Dropbox*` and `~/OneDrive*`;
     - isn't yours;
     - can be read or entered by others (anything but 700).
   - `New-SDV-Licence.ps1` also refuses a private key file that others may read.
   - **Windows is unchanged.** Every Windows branch is the code as it was; only the way the paths are joined changed,
     and that gives the same string on Windows.
2. **`Test-SDV-ReleaseLicenceKey.ps1` runs on macOS and Linux.**
   - It uses `pwsh` instead of `powershell.exe`, checks the private key's mode rather than its Windows ACL, and uses a
     symbolic link instead of a junction.
   - New checks on Unix:
     - The key is made with mode 600 even when the script starts under umask 000.
     - A folder others can read is refused.
     - Four folders copied to the cloud are refused, using a home folder of the check's own, so nothing touches the
       real iCloud Drive.
     - A private key others can read can't sign.
   - **CI runs it on Linux** in the backend job, after the full build (`.github/workflows/ci.yml`, "The release licence
     key scripts, with throwaway keys").
3. **Runbook** (`docs/operations/SDV_OWNER_RUNBOOK.md`, "Release licence keys"): Mac steps next to the Windows ones.
   - The key folder is an encrypted disk image (Disk Utility, APFS (Encrypted), the password kept apart), and inside it
     `mkdir -m 700`.
   - Two APFS (Encrypted) USB sticks hold the offline copies, compared with `shasum -a 256`.
   - The commands are the same, run with `pwsh`.
4. **`~/dev/sdv/queue/OWNER-QUESTIONS-2026-12-07.md`, item 8:** the owner's Mac steps, 13 numbered steps.
5. **Maps:** `docs/architecture/SETUP-INSTALL-MAP.md` gains the owner licence steps' platforms and a rule row for the key
   folder.

## Checks run

| Command | Result |
|---|---|
| `pwsh ./Test-SDV-ReleaseLicenceKey.ps1` (macOS, PowerShell 7.7) | 34 passed, 0 failed (it runs the setup command's `ReleaseLicenceKeyTest` too) |
| The PowerShell parser on the four scripts | 0 errors each |
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 506 of 506 files mapped |
| CI on PR #128 | Green; the Linux run of the check: 34 passed, 0 failed |

No Java code changed, so `Build-SDV-All.ps1` wasn't run. There is no changeset, so the schema check wasn't needed.
**Not run: Windows.** No Windows computer is in use since task 0104. The Windows code is unchanged apart from how the
paths are joined. The next time the check runs on Windows, it confirms that.

0134 done
