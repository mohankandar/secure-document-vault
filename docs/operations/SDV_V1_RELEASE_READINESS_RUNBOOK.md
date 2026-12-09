# SDV V1 Release Readiness Runbook

## Frozen result

The V1 release gate is complete.

- Units 0–25: **VERIFIED / FROZEN**
- latest migration at the V1 freeze: **010** (history; today's latest is in `docs/architecture/DATA-MAP.md`)
- coordinated Unit 25 acceptance: **PASS**
- final independent freeze review: **PASS**
- SDV V1: **RELEASE BASELINE / FROZEN**

The Unit 25 orchestrator and the V1 source packagers (`New-SDV-V1-GAPackage.ps1`, `New-SDV-V1-ReleasePackage.ps1`) were
deleted in task 0136: they needed files that no longer exist. Today's customer package is made by `New-SDV-Package.ps1`
(`docs/architecture/SETUP-INSTALL-MAP.md`).

## Required clean-install proof

A package is not pilot-ready until that **exact archive/hash** passes the clean-install acceptance on a fresh Windows machine or VM.

Follow:

`docs/operations/SDV_V1_GA_CLEAN_INSTALL_RUNBOOK.md`

Do not replace the exact verified archive with a later rebuild unless the new archive repeats checksum and clean-install validation.
