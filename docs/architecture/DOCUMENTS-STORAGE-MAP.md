# Documents and storage map

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

## What it is for

Vero keeps every document as an encrypted file in a folder the IT Admin chose (a "storage volume"). The key that locks each file comes from the key service (Vault Transit), and each encrypted file is bound to its entity, its document and its version, so a file swapped or copied on disk is refused. People never get the stored file directly: the viewer draws pages as pictures, and download and print are separate, checked and audited actions. People can also add tags and comments to a document, and Restricted Stewards can read a "sealed original" kept while a document was redacted on legal hold.

## Who uses it

| Role | What they do here | Screen |
|---|---|---|
| Business User | Open documents (Standard), read tags, comments and activity; print, download, tag and comment only when the Business Admin allows it | `frontend/sdv-ui/src/r7/Viewer.tsx` |
| Document Steward | Same, plus Confidential documents; print, download, tag, comment | `Viewer.tsx` |
| Restricted Steward | Same, plus Highly Confidential documents (print or download only with an approval) and sealed originals | `Viewer.tsx`, `frontend/sdv-ui/src/r7/SealedOriginal.tsx` |
| IT Admin | Adds and changes storage volumes, checks a folder before adding it | `frontend/sdv-ui/src/r7/Storage.tsx` (IT area, tab `storage`, in `TenantAdmin.tsx`) |
| Business Admin | Reads the "Storage and retention" report (words from `storageWords.ts`) | `Reports.tsx` (report map) |
| Sending system | Delivers the PDF that gets encrypted and stored | none (API only; ingestion map) |

Capabilities (from `RoleCapabilities`): `VIEW_PDF`, `DOWNLOAD_CURRENT_PDF`, `PRINT_DOCUMENT`, `ADD_DOCUMENT_TAG`, `ADD_DOCUMENT_COMMENT`, `SEARCH_RECORDS` (activity), `CONFIGURE_STORAGE_KEY_PROVIDER` (storage volumes, IT Admin). On top of the capability, every document action checks the document's effective sensitivity level first (`DocumentAccessGuard`, sensitivity map).

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Receive a PDF from a sending system, check it, encrypt it into a volume, record it | `DocumentIntakeService.receive`; `ValidatedPdfInputStream`; `PdfInspector.check`; `LocalFilesystemStorageProvider.store`; `BoundStreamCrypto.encrypt` | `POST /api/v1/ingestion/submissions/{submissionId}/documents` (controller in ingestion map) | `documents`, `document_storage_refs`, `document_crypto_metadata`, `submissions`, `submission_expected_documents`, `document_duplicate_receipts`, `steward_notices` | `DOCUMENT_RECEIVED`; for a duplicate `DOCUMENT_DUPLICATE_RECEIVED` or `DOCUMENT_UNCORRECTED_COPY_RECEIVED`; `DOCUMENT_SENSITIVITY_RAISED` when a duplicate raises the level |
| Make the document available: decrypt the stored file once, check size, checksums and PDF header, count pages | `DocumentFinalizationService.finalizeDocument`, `verifyDurableObject`; `PdfPageCount.of` | same upload; `POST .../documents/{documentId}/retry-finalization` (`DocumentIntakeService.retryFinalization`) | `documents` (`status`, `page_count`) | `DOCUMENT_AVAILABLE` or `DOCUMENT_PROCESSING_FAILED` (actor `document-finalizer`) |
| Open a document in the viewer (page count and a viewing ID) | `DocumentViewerService.metadata`; `SecurePdfViewerController.metadata`; `Viewer.tsx` (`viewerMetadata`) | `GET /api/v1/business/documents/{documentId}/viewer` | `documents`, `document_storage_refs`, `document_crypto_metadata`, `storage_volumes` | `DOCUMENT_VIEW_OPENED` (its ID is the viewing ID) |
| Draw one page as a PNG; Highly Confidential pages capped at screen quality, marked with name and time when zoomed or printed | `DocumentViewerService.renderPage`, `drawing`, `draw`; `PageWatermark`; `SecurePage` in `ViewerPages.tsx` (asked for only near the screen; scale rounded up to the next 0.25 step by `viewerRules.ts` `renderScale`, task 0113) | `GET .../viewer/pages/{pageNumber}?scale=&viewingId=&printId=` | as above; `audit_events` (viewing lookup) | `DOCUMENT_PAGE_VIEWED` (once per page per viewing) |
| Small page previews for the page list | `DocumentViewerService.previews`; `Viewer.tsx` (`viewerPreviews`, chunks of 12), shown as the rail's page thumbnails in `ViewerRail.tsx` (task 0113) | `GET .../viewer/previews?first=&count=&viewingId=` | as above | `DOCUMENT_PREVIEWED` (once per viewing) |
| Find text in the document, with highlight boxes | `DocumentViewerService.search`; `Viewer.tsx` (`viewerSearch`) | `GET .../viewer/search?q=&viewingId=` | as above | `DOCUMENT_TEXT_SEARCHED` |
| Download the current PDF (checked, streamed, never written to a server file) | `ControlledDownloadService.prepare`, `stream`; `ControlledDownloadController.download`; `Viewer.tsx` (`secureDownload`) | `GET /api/v1/business/documents/{documentId}/download` | `documents`, `document_storage_refs`, `document_crypto_metadata`, `storage_volumes`; access grants (sensitivity map) | `DOCUMENT_DOWNLOADED` or `DOCUMENT_DOWNLOAD_FAILED` (with `code`, `bytesSent`, grant state) |
| Record a print before the screen prints; Highly Confidential uses the approval and returns a `printId` for print-quality pages (15 minutes) | `DocumentActionService.recordPrint`; `DocumentActionController.print`; `Viewer.tsx` (`print`, `recordPrintEvent`) | `POST /api/v1/business/documents/{documentId}/print-event` | access grants (sensitivity map) | `DOCUMENT_PRINTED` |
| List and add tags | `DocumentActionService.tags`, `addTag`; `JdbcDocumentActionRepository`; `DocInfo` in `ViewerInfo.tsx` | `GET`/`POST .../documents/{documentId}/tags` | `document_tags` | `DOCUMENT_TAG_ADDED` (reading is not audited) |
| List and add comments | `DocumentActionService.comments`, `addComment`; `JdbcDocumentCommentRepository`; `DocInfo` in `ViewerInfo.tsx` | `GET`/`POST .../documents/{documentId}/comments` | `document_comments` | `DOCUMENT_COMMENT_ADDED` (reading is not audited) |
| A document's own activity (audit events about it; view events optional; redaction reasons and regions removed) | `DocumentActionService.activity`; `JdbcDocumentActionRepository.findDocumentActivity`; `ViewerInfo.tsx` (`documentActivity`) | `GET .../documents/{documentId}/activity?from=&to=&action=&actorId=&includeViewEvents=&limit=` | `audit_events` | none |
| List, open and read a sealed original (Restricted Stewards; read only, drawn as Highly Confidential) | `SealedOriginalController`; `SealedOriginalService` (redaction map); `DocumentViewerService.sealedMetadata`, `sealedPage`; `SealedOriginal.tsx` | `GET .../documents/{documentId}/sealed-originals`, `GET .../sealed-originals/{sealedId}/viewer`, `GET .../sealed-originals/{sealedId}/viewer/pages/{pageNumber}` | `sealed_originals`, `audit_events` | `DOCUMENT_VIEW_OPENED` and `DOCUMENT_PAGE_VIEWED` with `sealedOriginalId` |
| List storage volumes with how full each is | `StorageVolumeAdminService.list`, `get`, `view`; `LocalFilesystemVolumeProbe.inspect`; `Storage.tsx` (`liveStorage`) | `GET /api/v1/admin/storage-volumes`, `GET /api/v1/admin/storage-volumes/{volumeId}` (`StorageAdminController`, ingestion package) | `storage_volumes` | none |
| Check a folder before adding a volume (writes and removes a test file) | `StorageVolumeAdminService.checkFolder`; `LocalFilesystemVolumeProbe.check`; `AddVolume` in `Storage.tsx` | `POST /api/v1/admin/storage-volumes/check` | `storage_volumes` (overlap) | `STORAGE_FOLDER_CHECKED` (target is the SHA-256 of the folder, not the folder) |
| Daily clean-up of left-over files (task 0108): on every LOCAL volume of every active entity (not OFFLINE, folder there), `.staging/sdv-*.part` files and stored `objects/xx/yy/<hex>.sdvobj` files older than `min-age-hours` are found; a stored file is removed only when no `document_storage_refs`, pending `document_redaction_operations` (old or new file) or `sealed_originals` row of that entity names it. Behind `WorkGate`; one audit event per volume; one log line with the counts. Several instances may both run (removing is idempotent) | `WEB/storage/LeftoverFilesJob.run`, `sweep`; `STO/local/LocalFilesystemLeftovers` (`oldParts`, `deletePart`, `oldObjectKeys`); `LocalFilesystemStorageProvider.delete` | none (scheduled, `sdv.storage.leftovers.cron`, default 03:30 server time) | reads `document_storage_refs`, `document_redaction_operations`, `sealed_originals` | `STORAGE_LEFTOVERS_REMOVED` |
| Add a volume | `StorageVolumeAdminService.create`; `LocalFilesystemVolumeProbe.prepare`; `Storage.tsx` (`createStorageVolume`) | `POST /api/v1/admin/storage-volumes` | `storage_volumes` (table lock while adding) | `STORAGE_VOLUME_CREATED` |
| Change a volume (name, state, priority, warning and stop levels; never the folder or provider) | `StorageVolumeAdminService.update`; `EditVolume` in `Storage.tsx` | `PUT /api/v1/admin/storage-volumes/{volumeId}` | `storage_volumes` | `STORAGE_VOLUME_UPDATED` |
| Pick the volume for a new document: ACTIVE, writable, below its stop level after the file; lowest priority, then least full, then ID | `StoragePlacementService.select`; preview by `StorageVolumeAdminService.previewPlacement` | `GET /api/v1/admin/storage-volumes/placement-preview?requiredBytes=` | `storage_volumes` | none |
| Encrypt and decrypt through the key service, with a binding header checked before any byte is handed out | `BoundStreamCrypto`; `CryptoConfiguration` (switches it off when `platform.crypto.enabled=false`) | none | none | none |
| Tell health whether the key service answers | `KeyServiceHealthProbe` bean in `CryptoConfiguration` (used by `OperationsService`, operations map) | none here | none | none |
| Limit PDF work: places per process and per person, time limit, encrypted working space | `PdfWork`, `EncryptedScratch`, `SourcePageLimit` | none | `tenants`, `ingestion_sources` (page limits) | none |
| Words of the Storage and retention report (bytes, retention rule, month, "counted … ago") | `storageWords.ts` (used by `Reports.tsx`) | none | none | none |
| Store, hash and read back JSON exactly as before Jackson 3 | `VeroJson` (used in about 39 main files) | none | none | none |

## Rules and limits

| Rule | Enforced in |
|---|---|
| Upload must be `application/pdf` (`SDV-INT-013`); `X-SDV-Filename` required, at most 500 characters, no `/`, `\` or control characters (`SDV-INT-013`); `X-SDV-Source-Document-Id` and `Idempotency-Key` at most 200 characters | `DocumentIntakeService` (`normalizeMediaType`, `requireFilename`, `optionalText`) |
| One of source document ID or `Idempotency-Key` is required; with a complete manifest the source document ID must be in it (`SDV-INT-012`) | `DocumentIntakeService.validateIdentityAgainstManifest` |
| PDF larger than the smaller of entity and sending-system limit: `SDV-INT-014` (413); empty, cut short or no `%PDF-` header: `SDV-INT-015` (400) | `ValidatedPdfInputStream`, `PdfTooLargeException`, `InvalidPdfException` |
| Unreadable `SDV-INT-019`, encrypted `SDV-INT-020`, active content (scripts, actions, attached files, XFA, media) `SDV-INT-021`, too many pages `SDV-INT-022`; at most 2,000,000 objects and nesting 200; a sending system can be let through per kind by `sdv.pdf.accept` | `PdfInspector` |
| Submission already has its declared number of documents, or would pass its total size limit: `SDV-INT-016` | `DocumentIntakeService.commitReceipt` |
| Retry with other content or file name: `SDV-INT-017`; retry with another level: `SDV-SEN-003`; retry-finalization of an unknown document or in the wrong state: `SDV-INT-018` | `DocumentIntakeService` |
| A refused or failed upload leaves no stored file (deleted at once, errors ignored) | `DocumentIntakeService.safeDelete` |
| No ACTIVE volume can take the file: `SDV-STO-001` (503); the volume names a provider this install lacks: `SDV-STO-004` (503) | `StoragePlacementService`, `NoWritableStorageException`, `StorageProviderMissingException` |
| Only `LOCAL_FILESYSTEM` exists; object keys are random `objects/xx/yy/<id>.sdvobj`, written to `.staging` then moved atomically (a file system without atomic move is refused); keys with `..`, `\` or an absolute path are refused; volume of another entity is refused | `LocalFilesystemStorageProvider` |
| Only ACTIVE volumes take new files; OFFLINE volumes can't be read; delete refuses when the volume folder isn't there | `LocalFilesystemStorageProvider` |
| Volume folder must be inside `sdv.storage.allowed-roots` (default `data`), not a network share or device path, not reached through a link, not overlapping the erase log or another volume (any entity): `SDV-STO-008`, one message for all cases | `StorageVolumeAdminService.requireAllowed`, `rejectOverlappingRoot`; `LocalFilesystemVolumeProbe.allowed` |
| Volume name required, at most 200 characters; state required; priority 0 or more; warning 1 to 99; stop 2 to 100 and above warning; defaults from the entity's guardrails. Folder and provider never change after creation | `StorageVolumeAdminService` (`validateName`, `validateThresholds`, `update`); also checks in changeset `004-secure-ingestion-checkpoint-a.sql` |
| Placement preview size must be 0 or more: `SDV-STO-005` | `StorageVolumeAdminService.previewPlacement` |
| Ciphertext carries a header (`VERODOC` v2, kind, version, entity, document, sealed ID); a mismatch, wrong key, wrong customer or unknown format is a failed check, anything else is the key service | `BoundStreamCrypto`, `StreamingCryptoPort.Binding` |
| Every document action checks the level first (`SDV-SEN-008`), then: no document `SDV-DOC-001` (404), not AVAILABLE `SDV-DOC-002` (409, state in plain words) | `DocumentRefusals`; `DocumentActionService`, `ControlledDownloadService`, `DocumentViewerService` (`requireAvailable`/`requireViewable`) |
| Viewer: storage or key service can't be read `SDV-DOC-003` (503); stored copy fails a check `SDV-DOC-004` (500; 422 when too large); page can't be drawn `SDV-DOC-005` (422); bad page, scale (0.5 to 2.5), preview range (1 to 24), search text (1 to 100 characters) or zoom over 24,000,000 pixels `SDV-DOC-006` (400) | `DocumentViewerService` |
| Pages, previews and search need this person's own opening from the last 8 hours: `SDV-DOC-011`; drawing took longer than allowed `SDV-DOC-012`; more pages than the sending system's limit or a picture over 60,000,000 pixels `SDV-DOC-013`; print-quality pages need an approved print from the last 15 minutes `SDV-DOC-014` | `DocumentViewerService` (`requireViewing`, `onPdf`, `requireDrawable`, `drawing`); `SourcePageLimit` |
| Highly Confidential on screen is drawn at most at scale 1.5 and marked with name and UTC time when more is asked; sealed originals are always drawn as Highly Confidential and never for print | `DocumentViewerService.drawing`, `PageWatermark` |
| Download: whole encrypted file is re-measured before headers are sent; nothing sent yet `SDV-DOC-007` (500 for a failed check, else 503); changed between preparing and sending `SDV-DOC-008` (409); stopped after bytes left `SDV-DOC-009` | `ControlledDownloadService` |
| Highly Confidential print or download needs a one-use grant; download uses it just before decrypting and gives it back if nothing was sent; print gives it back if the print event can't be written | `ControlledDownloadService.stream`, `failed`; `DocumentActionService.recordPrint` |
| Download answer: `attachment`, safe file name (control characters, `/`, `\` replaced, `.pdf` added, at most 240 characters), `no-store`, `nosniff`, `no-referrer`, same-origin; viewer adds `Content-Security-Policy: default-src 'none'` | `ControlledDownloadController.safeFilename`, `SecurePdfViewerController.viewerHeaders` |
| Tag 1 to 80 characters, comment 1 to 2,000 characters (trimmed): `SDV-DOC-010`; same tag twice is stored once | `DocumentActionService`; `JdbcDocumentActionRepository.add` (`on conflict`) |
| Activity: limit 100 by default, at most 200 | `DocumentActionService.activity` |
| PDF work: busy `SDV-SYS-018` when no place within the wait; at most 64 waiting overall and 16 per person; out of memory ends that work only | `PdfWork` |
| Working space beyond memory goes to a temporary file encrypted with AES-CTR and a key kept only in memory; deleted on close | `EncryptedScratch` |
| Bad `sdv.pdf.*` or `sdv.storage.allowed-roots` stops the start: `SDV-SYS-005` | `PdfWork`, `PdfInspector.parse`, `LocalFilesystemVolumeProbe` |
| Screen: Download and Print shown only for Standard and Confidential and not while quarantined; Highly Confidential shows "Request download/print" or the approved button; sealed-original bar only for `REQUEST_SENSITIVE_ACCESS` | `Viewer.tsx`, `SealedOriginal.tsx` |

## Settings

| Setting (environment variable) | Default | Effect |
|---|---|---|
| `sdv.storage.leftovers.enabled` (`SDV_STORAGE_LEFTOVERS_ENABLED`) | `true` | `false` switches the daily clean-up of left-over files off |
| `sdv.storage.leftovers.min-age-hours` (`SDV_STORAGE_LEFTOVERS_MIN_AGE_HOURS`) | `24` | Only files older than this are removed; below 1 stops the start |
| `sdv.storage.leftovers.cron` (`SDV_STORAGE_LEFTOVERS_CRON`) | `0 30 3 * * *` | When the clean-up runs (server time) |
| `platform.crypto.enabled` (`SDV_CRYPTO_ENABLED`) | `true` | `false` puts in a crypto that refuses every encrypt and decrypt and a key-service probe that says `NOT_CONFIGURED` (`CryptoConfiguration`) |
| `platform.crypto.vault.address` (`SDV_KEY_SERVICE_ADDRESS`) | empty | Key service address (platform-core) |
| `platform.crypto.vault.transit-mount` (`SDV_KEY_SERVICE_MOUNT`) | `vero-transit` | Transit mount used for document keys |
| `SDV_VAULT_LOGIN_FILE` | `./vero-vault-login.properties` | File with the key service login (never printed) |
| `sdv.storage.allowed-roots` (`SDV_STORAGE_ALLOWED_ROOTS`) | empty, meaning `data` under the working folder | Folders new volumes may use, `;`-separated |
| `platform.erase-log.location` (`SDV_ERASE_LOG_FOLDER`) | empty | Volumes may not overlap it (`LocalFilesystemVolumeProbe`) |
| `sdv.pdf.max-concurrent` (`SDV_PDF_MAX_CONCURRENT`) | `0` (from heap and processors, 1 to 256) | PDF works at once |
| `sdv.pdf.max-per-person` (`SDV_PDF_MAX_PER_PERSON`) | `3` (1 to 64) | PDF works per person or sending system |
| `sdv.pdf.wait-seconds` (`SDV_PDF_WAIT_SECONDS`) | `8` (0 to 60) | Wait for a place before `SDV-SYS-018` |
| `sdv.pdf.limit-seconds` (`SDV_PDF_LIMIT_SECONDS`) | `30` (5 to 600) | Time limit of one PDF work |
| `sdv.pdf.scratch-folder` (`SDV_PDF_SCRATCH_FOLDER`) | system temp folder | Where encrypted working files go |
| `sdv.pdf.scratch-memory-bytes` (`SDV_PDF_SCRATCH_MEMORY_BYTES`) | `16777216` | Working space kept in memory |
| `sdv.pdf.scratch-total-bytes` (`SDV_PDF_SCRATCH_TOTAL_BYTES`) | `2147483648` | Most working space for one PDF |
| `sdv.pdf.accept` (`SDV_PDF_ACCEPT`) | empty | Per sending system, PDF kinds let through: `source-key=encrypted,active-content,unreadable;...` |
| Entity guardrails `maxPdfBytes`, `maxPagesPerPdf`, `maxAggregateSubmissionBytes`, `defaultRetentionDays`, `storageWarningPercent`, `storageStopWritePercent`; sending-system limits override with the smaller value | database (`tenants`, `ingestion_sources`) | Intake and viewer limits, volume defaults |
| Fixed in code: viewing lifetime 8 hours, print lifetime 15 minutes, screen scale 1.5, scale 0.5 to 2.5, preview width 120 px (height at most 400), 24 previews per request, watermark opacity 0.16 | `DocumentViewerService`, `PageWatermark` | |

## Tests

Backend (`backend/*/src/test`): `LocalFilesystemLeftoversTest`, `LeftoverFilesJobTest`, `LeftoverFilesPostgresTest` (task 0108), `BoundStreamCryptoTest`, `LocalFilesystemStorageProviderTest`, `StorageFolderCheckTest`, `StoragePlacementServiceTest`, `PdfInspectorTest`, `PdfWorkTest`, `PdfPageCountTest`, `ValidatedPdfInputStreamTest`, `ValidatedPdfInputCheckTest`, `DocumentViewerCodesTest`, `DocumentViewerServicePageViewTest` (also `PageWatermark`, print ID), `DocumentViewerServicePreviewsTest`, `SecurePdfViewerControllerPreviewsTest`, `DownloadGrantFirstByteTest`, `DocumentCodesAnswerTest`, `DocumentLevelEnforcementTest`, `DocumentSensitivityReadTest`, `IngestionContractTest`, `IntakeCodesTest`, `IntakeRefusalsTest`, `DocumentDuplicateIntakeTest`, `DocumentSensitivityIntakeTest`, `DuplicateIntakePostgresTest`, `HeldRedactionPostgresTest` (sealed originals), `EraseGateTest`, `InternalChecksTest`, `ErrorCodesDocumentedTest`; helper `TestPdfs`.

Frontend: `frontend/sdv-ui/src/r7/storageWords.test.ts`; end-to-end `frontend/sdv-ui/e2e/sdv-comment-persistence.spec.ts`, `frontend/sdv-ui/e2e/sdv-screen-tour.spec.ts`.

No test found that names `SourcePageLimit`, `CryptoConfiguration`, `JdbcDocumentCommentRepository`, the `/tags` endpoints, or `Storage.tsx` (`storageRoles`, `onPurposeWord`).

## Source files

Application:
`backend/sdv-application/src/main/java/com/sdv/platform/application/document/DocumentActionService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/document/DocumentFinalizationService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/document/DocumentIntakeService.java` (also ingestion map)
`backend/sdv-application/src/main/java/com/sdv/platform/application/document/DocumentReceipt.java` (also ingestion map)
`backend/sdv-application/src/main/java/com/sdv/platform/application/document/DocumentRefusals.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/document/InvalidPdfException.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/document/PdfPageCount.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/document/PdfTooLargeException.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/document/ValidatedPdfInputStream.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/download/ControlledDownloadService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/download/DocumentDownloadUnavailableException.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/pdf/EncryptedScratch.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/pdf/PdfInspector.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/pdf/PdfIntakeChecks.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/pdf/PdfWork.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/viewer/DocumentViewerService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/viewer/DocumentViewerUnavailableException.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/viewer/PageWatermark.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/viewer/SourcePageLimit.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/storage/CreateStorageVolumeCommand.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/storage/NoWritableStorageException.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/storage/StoragePlacementService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/storage/StorageProviderMissingException.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/storage/StorageVolumeAdminService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/storage/StorageVolumeView.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/storage/UpdateStorageVolumeCommand.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/json/VeroJson.java` (shared by many areas)
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/StorageProvider.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/StorageVolumeProbe.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/StorageVolumeRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/StreamingCryptoPort.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/KeyServiceHealthProbe.java` (also operations map)
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/DocumentCommentRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/DocumentTagRepository.java`

Domain:
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/document/BusinessMetadataValue.java` (records map)
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/document/Document.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/document/DocumentCryptoMetadata.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/document/DocumentStatus.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/document/DocumentStorageRef.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/document/SensitivityLevel.java` (also sensitivity map)
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/storage/StorageCapacitySnapshot.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/storage/StorageVolume.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/storage/StorageVolumeState.java`

Storage module:
`backend/sdv-storage/src/main/java/com/sdv/platform/storage/StorageModule.java`
`backend/sdv-storage/src/main/java/com/sdv/platform/storage/local/LocalFilesystemLeftovers.java`
`backend/sdv-storage/src/main/java/com/sdv/platform/storage/local/LocalFilesystemStorageProvider.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/storage/LeftoverFilesJob.java`
`backend/sdv-storage/src/main/java/com/sdv/platform/storage/local/LocalFilesystemVolumeProbe.java`

Persistence:
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/JdbcDocumentActionRepository.java` (also roles map: role capability overrides)
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/JdbcDocumentCommentRepository.java`

Web:
`backend/sdv-web/src/main/java/com/sdv/platform/web/crypto/BoundStreamCrypto.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/crypto/CryptoConfiguration.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/ControlledDownloadController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/SecurePdfViewerController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/SealedOriginalController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/DocumentActionController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/AccessRequestController.java` (sensitivity and approvals map)
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/BusinessExperienceController.java` (records and search map)
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/CorrectiveRedactionController.java` (redaction map)
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/IntakeNoticeController.java` (ingestion map)
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/SensitivityLevelController.java` (sensitivity map)

Of `web/business`, the controllers that serve documents here are `ControlledDownloadController` (download), `SecurePdfViewerController` (viewer, previews, text search), `SealedOriginalController` (sealed original) and `DocumentActionController` (tags, comments, print event, activity). The other five are listed for coverage and belong to the maps named next to them.

Frontend:
`frontend/sdv-ui/src/r7/Viewer.tsx`
`frontend/sdv-ui/src/r7/ViewerPages.tsx`
`frontend/sdv-ui/src/r7/ViewerRail.tsx`
`frontend/sdv-ui/src/r7/ViewerInfo.tsx`
`frontend/sdv-ui/src/r7/viewerRules.ts`
`frontend/sdv-ui/src/r7/SealedOriginal.tsx`
`frontend/sdv-ui/src/r7/Storage.tsx`
`frontend/sdv-ui/src/r7/storageWords.ts` (reports map: Storage and retention report)

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-storage/src/main/java/com/sdv/platform/storage/StorageModule.java:7` | unused | Empty "Unit 0 module boundary" class with no reference anywhere. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/document/PdfPageCount.java:14` | unused | `of(byte[])` is called only by `PdfPageCountTest`; main code uses the scratch-space overload. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/download/ControlledDownloadService.java:115` | fixed | The comment says `SDV-DOC-007` is "answered 422", but `failed`/`unverified` answer 500 (failed check) or 503 (lines 214-217, 339). **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/document/DocumentFinalizationService.java:132` | fixed | Working space is fixed (`null` folder, 16 MB, 4 GB) and ignores `sdv.pdf.scratch-*`, and the page count at line 160 runs outside `PdfWork`, so it has no time or concurrency limit. **Fixed in task 0131:** the working space is `PdfWork.scratch()` (the `sdv.pdf.scratch-*` settings) and the page count runs in `PdfWork.run` (`intake:<entity>:<source>`); too long or not workable leaves the count unknown, the document still available (`FinalizationPageCountTest`). |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/document/DocumentActionService.java:71` | fixed | **Fixed in task 0107 item 7:** `on conflict do nothing`; an existing tag writes no event. Was: Adding a tag the document already has returns the existing row (`JdbcDocumentActionRepository.java:45`, `on conflict`) but still writes `DOCUMENT_TAG_ADDED`. |
| `frontend/sdv-ui/src/r7/ViewerInfo.tsx:102` | later | The screen refuses a duplicate tag ignoring case, while the table's unique key (`011-business-ui-actions.sql:22`) is case-sensitive, so the API accepts "Tax" and "tax". **Later (task 0132):** BACKLOG item 9. |
| `frontend/sdv-ui/src/r7/ViewerInfo.tsx:94` | fixed | A new comment is added at the end of the list, but the server lists newest first (`JdbcDocumentCommentRepository.java:27`), so the order changes on reload. **Fixed in task 0131:** a new comment goes first (`viewerRules.withNewComment`, tested), as the server lists them. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/storage/StorageVolumeAdminService.java:215` | fixed | Volume validation (name, state, priority, thresholds, lines 215-222, 80-81) and "not found" (line 211) throw uncoded `IllegalArgumentException`/`NoSuchElementException`; `FoundationExceptionHandler` answers a generic `BAD_REQUEST`/`NOT_FOUND` and hides the reason from IT. **Fixed in task 0131:** settings refusals are `SDV-STO-005`, an unknown volume `SDV-STO-006` (released; catalog and screen words) (`StorageFolderCheckTest.storageRefusalsCarryTheirCodes`). |
| `backend/sdv-domain/src/main/java/com/sdv/platform/domain/storage/StorageVolumeState.java:7` | fixed | `DRAINING` is shown as "Being emptied" (`Storage.tsx:35`) but no code moves documents off a volume (`StorageVolumeAdminService.java:124`: no migration); it only stops new writes. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/viewer/DocumentViewerService.java:529` | fixed | **Fixed in task 0107 item 8:** the event carries `sensitivityLevel` and `roles` like opening. Was: `DOCUMENT_TEXT_SEARCHED` details carry no `sensitivityLevel` or roles, unlike opening, page and preview events, so the audit's level filter misses searches. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/viewer/DocumentViewerService.java:552` | fixed | "Too large for the in-memory viewer" (`Integer.MAX_VALUE - 8`) is left over: the viewer now uses `EncryptedScratch`, not memory (also comment at line 536). **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/document/DocumentIntakeService.java:711` | fixed | **Fixed in task 0108 item 2:** `LeftoverFilesJob` removes both once old and unnamed; the comment points to it. Was: A failed delete of a refused upload is ignored and "later operational reconciliation" is promised, but no orphan clean-up exists in code; `.staging/*.part` files left by a crash (`LocalFilesystemStorageProvider.java:44`) are not cleaned either. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/download/ControlledDownloadService.java:538` | later | `DigestingCountingInputStream` is copied in three classes (also `DocumentFinalizationService.java:182`, `DocumentViewerService.java:868`), and `StorageReadStream` in two (`DocumentViewerService.java:738`). **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/download/ControlledDownloadService.java:460` | later | The decrypted-PDF check (size, `%PDF-` header, SHA-256) is written four times: here, `DocumentFinalizationService.java:219`, `DocumentViewerService.java:803`, `ValidatedPdfInputStream.java:55`; the provider lookup by ID is also repeated in four services. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/JdbcDocumentActionRepository.java:20` | later | One "document action" repository also holds role capability overrides (`tenant_role_capability_overrides`) and document activity, so its name hides two other areas. **Later (task 0132):** BACKLOG item 9. |
| `frontend/sdv-ui/src/r7/Storage.tsx:19` | later | The screen breaks priority ties by current fullness; the server (`StoragePlacementService.java:32`) uses fullness after the new file and then volume ID, so on a tie the screen may name a different "in use" volume. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/download/ControlledDownloadService.java:226` | later | Each download reads the whole encrypted file twice (once to re-measure in `prepare`, once to decrypt in `stream`), doubling disk reads for large files. **Kept in task 0131 (into the backlog):** the first read is the integrity check before the first byte, so a damaged file is refused cleanly (`SDV-DOC-007`) instead of cut short; a cheaper check (for example a stored check of the object) is a design change, in BACKLOG.md. |
