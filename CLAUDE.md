# SDV (Vero): working instructions for Claude Code

These instructions apply to every session in this repository. The owner (Kr) makes the business decisions and approves every merge. Claude writes the code.

## What this repository is

Secure Document Vault (product name currently **Vero**, may change) stores redacted documents from producer systems and lets authorized people search, view, and, for stewards, permanently correct them. Java backend under `backend/`; React, TypeScript and Vite frontend under `frontend/sdv-ui/`. The UI is the R7 design in `frontend/sdv-ui/src/r7/`.

Related repositories on this machine:

| Repository | Location | Branch |
|---|---|---|
| SDV (this one) | `C:\dev\sdv\secure-document-vault` | `staging` (the integration branch, owner 2026-12-09, task 0135) |
| LexaVault | `C:\dev\lexavault\secure-document-platform` | `feature/lexavault-r1b-tenant-identity` |

The agreed UI changes are in the Lexavault project document `SDV-UI-Review-Findings.md`; each one reaches this repository as a task in `docs/work/`.

## Rules

**Proof before commit**
- Never commit code that has not been built and tested. Report the exact commands run and what passed or failed.
- If something fails, show the failure and stop. Do not change tests to make them pass without saying so.
- Add or adjust tests with each change. Anything unclear must be refused, not guessed (fail closed).

**Branches**
- One branch per piece of work, taken from `staging`; one PR into `staging`, merged on green `ci-passed`. `staging` is the integration branch the owner tests (owner, 2026-12-09, task 0135). The whole model: `docs/development/BRANCHES.md`.
- `main` holds only what the owner tested and approved; release tags are on `main`. A PR `staging` → `main` is opened only when the design chat says the owner approved, and merged with a merge commit. CI's `main-source` check fails any other PR into `main`.
- If `staging` moved, merge `staging` into the branch; never rebase a pushed branch. Two sessions at once: each on its own branch, the second in its own worktree.
- `release/vero-v2` (the v2 line until 0129) and `release/vero-r7` (the fallback) are kept as markers: no new work goes to them, and no branch is deleted.
- Do not commit to `main` or `staging`. Do not push, merge or rewrite history unless the owner says so in the session.

**Independence.** Vero carries no other product's name or behaviour in code, tests, scripts or install guides. Other products reach Vero only through its published APIs. The product-name guard (`ProductNameGuardTest`) enforces it.

**Secrets**
- No secrets in the repository, in logs or in the chat.
- Never open, print or copy anything under `C:\dev\sdv\secrets`.
- Never print database passwords or tokens. Refer to where they are stored.

**Local services.** These Docker containers hold real development data: `sdv-postgres`, `sdv-vault`, `securedoc-postgres`, `lexa-keycloak`, `lexa-keycloak-db`.
- Do not remove or recreate them, and do not delete their volumes. Do not run `docker compose down` against them.
- Never initialize, reset or reseal the Vault.

**Files**
- `Start-SDV-Local.ps1` and `Stop-SDV-Local.ps1` have uncommitted local changes (seen 2026-11-17). Leave them as they are unless a task says otherwise.
- Do not delete untracked runtime folders such as `.runtime`.

**Ask before**
- Any database schema change.
- Adding or upgrading a dependency.
- Deleting files.
- Any backend change in a task that is described as UI only.

**How to report.** Short, plain answers: what changed, what was run, what passed, what is next.

## Work routine

Tasks and reports live in `docs/work/`. When the owner says "do the next SDV task", follow `docs/work/README.md`.

**Work from the maps** (owner, 2026-12-06). Before starting a task, read `docs/architecture/README.md` and the map of each area the task touches. Work from the map; open the code (or other docs) only for the lines you change, or when the map leaves a doubt. Every change to the code updates its map in the same change, and a map found wrong is corrected in the same change.

## Environment (Windows)

| Task | Command (from the repository root) |
|---|---|
| Full build with tests | `.\Build-SDV-All.ps1` |
| Start locally | `.\start-local.cmd` (or `.\Start-SDV-Local.ps1`) |
| Stop locally | `.\stop-local.cmd` |
| Frontend type check | `cd frontend/sdv-ui; npm run typecheck` |
| Frontend build | `cd frontend/sdv-ui; npm run build` |
| UI screen tour (app must be running) | `cd frontend/sdv-ui; npm run ui:capture` |

## Environment (macOS)

Since 2026-12-06 Vero's work runs on the MacBook (task 0104). Every `C:\dev\sdv\...` path in these instructions, the queue and the task files means `~/dev/sdv/...` there. First-time set-up, owner steps and "after a restart": `docs/development/MAC-SETUP.md`.

| Windows | Mac |
|---|---|
| `C:\dev\sdv\secure-document-vault` | `~/dev/sdv/secure-document-vault` |
| `C:\dev\sdv\queue` | `~/dev/sdv/queue` |
| `C:\dev\sdv\secrets` | `~/dev/sdv/secrets` (same rule: never open, print or copy) |
| `C:\dev\sdv\dev-test-users.properties` | `~/dev/sdv/dev-test-users.properties` |

| Task | Command (from the repository root) |
|---|---|
| Full build with tests | `pwsh ./Build-SDV-All.ps1` |
| Start locally | `pwsh ./Start-SDV-Local.ps1 '-WithVault:$false'` (the Mac's Vault has no older `transit/` mount; see MAC-SETUP.md) |
| Stop locally | `pwsh ./Stop-SDV-Local.ps1` |
| Owner test start / stop | `pwsh ./Start-SDV-OwnerTest.ps1` / `pwsh ./Stop-SDV-OwnerTest.ps1` |
| Frontend type check | `cd frontend/sdv-ui; npm run typecheck` |
| Frontend build | `cd frontend/sdv-ui; npm run build` |
| UI screen tour (app must be running) | `cd frontend/sdv-ui; npm run ui:capture` |

On the Mac the local containers are `sdv-postgres`, `sdv-vault`, `vero-keycloak` and `vero-keycloak-db` (no `securedoc-postgres`, `lexa-keycloak` or `lexa-keycloak-db`); the container rules above apply to them. The backend and frontend run in the background, their output in `.runtime/*.out.log`.

The UI is at http://localhost:5183 and the backend at http://localhost:8280.
