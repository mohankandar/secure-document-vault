# SDV scripts

The scripts run on Windows (PowerShell) and on macOS (`pwsh`). Since 2026-12-06 the work runs on the Mac; its set-up
and commands are in `docs/development/MAC-SETUP.md` and the repository's `CLAUDE.md`.

## Day-to-day commands

Build:

```powershell
.\build-all.cmd
```

Start backend/frontend with Vault support:

```powershell
.\Start-SDV-Local.ps1 -WithVault
```

On the Mac: `pwsh ./Start-SDV-Local.ps1 '-WithVault:$false'` (see `docs/development/MAC-SETUP.md`).

Stop:

```powershell
.\Stop-SDV-Local.ps1
```

R3 UI/static preflight:

```powershell
.\Test-SDV-UI-ADMIN-R2.ps1 -SkipBuild
```

Local demo fixture:

```powershell
.\Seed-SDV-Demo-Records.ps1
```

## Retained regression/release scripts

The root `Test-SDV-*`, Unit 25, and packaging scripts are retained because they are part of the historical V1 acceptance chain and will be used as the basis for the final R3 regression/re-freeze.

They are not disposable historical clutter. Do not remove them until the replacement R3 release gate has been accepted.

Generated logs/evidence belong under ignored runtime/release directories, not in source control.
