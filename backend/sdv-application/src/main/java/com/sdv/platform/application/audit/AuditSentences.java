package com.sdv.platform.application.audit;

import com.sdv.platform.application.json.VeroJson;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.Locale;
import java.util.Map;

/**
 * Task 0011 export: each audit event as the same sentence the Audit screen shows. This is the server copy of
 * {@code frontend/sdv-ui/src/r7/auditWords.ts}; the two must say the same thing (the screen tour compares the
 * exported sentences with the screen's). A code not listed here reads "who · Humanized code".
 */
public final class AuditSentences {
    private static final ObjectMapper JSON = VeroJson.mapper();

    /** What a refused permission would have allowed, in words. */
    private static final Map<String, String> CAPABILITY_WORDS = Map.ofEntries(
            Map.entry("SEARCH_RECORDS", "search records"),
            Map.entry("VIEW_PDF", "open a document"),
            Map.entry("DOWNLOAD_CURRENT_PDF", "download a document"), // task 0131 (#33): the capability's real name
            Map.entry("PRINT_DOCUMENT", "print a document"),
            Map.entry("ADD_DOCUMENT_TAG", "tag a document"),
            Map.entry("ADD_DOCUMENT_COMMENT", "comment on a document"),
            Map.entry("PERMANENT_REDACTION", "permanently redact a document"),
            Map.entry("CONFIGURE_ROLE_PERMISSIONS", "change roles & permissions"),
            Map.entry("CONFIGURE_RETENTION", "change how long documents are kept"),
            Map.entry("CONFIGURE_METADATA_SEARCH", "change search fields"),
            Map.entry("CONFIGURE_INGESTION_SOURCES", "change sending systems"),
            Map.entry("CONFIGURE_STORAGE_KEY_PROVIDER", "change storage"),
            Map.entry("VIEW_INTAKE_REPORTS", "see the reports"),
            Map.entry("QUARANTINE_DOCUMENTS", "quarantine documents"),
            Map.entry("QUARANTINE_BY_FILTER", "quarantine documents by filter"),
            Map.entry("GENERATE_AUDIT_REPORT", "generate the sealed audit report"),
            Map.entry("VIEW_RESTRICTIONS", "see the Restrictions page"),
            Map.entry("CONFIGURE_TENANT_AUTH", "change the sign-in settings"), // task 0131 (#40)
            Map.entry("VIEW_TECHNICAL_FAILURES", "see problems and the audit"));

    /**
     * Task 0124 (Q-23): why a download failed, by its code, word for word as {@code DOWNLOAD_FAILURE_WORDS} in
     * {@code auditWords.ts} (docs/api/error-codes.md). {@code auditWords.test.ts} reads both tables and fails when they
     * differ. A code not listed reads "but it failed".
     */
    static final Map<String, String> DOWNLOAD_FAILURE_WORDS = Map.of(
            "SDV-DOC-007", "Vero couldn’t verify it, so nothing was sent",
            "SDV-DOC-008", "it had just been changed",
            "SDV-DOC-009", "it stopped part-way");

    /** Task 0026: what a refused DOCUMENT_ACCESS_REFUSED tried, in words. */
    private static final Map<String, String> ATTEMPT_WORDS = Map.ofEntries(
            Map.entry("OPEN", "open"), Map.entry("PAGE", "load a page of"), Map.entry("PREVIEWS", "see the pages of"),
            Map.entry("TEXT_SEARCH", "search in"), Map.entry("TAGS", "see the tags of"), Map.entry("ADD_TAG", "tag"),
            Map.entry("COMMENTS", "see the comments on"), Map.entry("ADD_COMMENT", "comment on"),
            Map.entry("ACTIVITY", "see the activity of"), Map.entry("PRINT", "print"),
            Map.entry("DOWNLOAD", "download"), Map.entry("REDACT", "redact"),
            Map.entry("CHANGE_LEVEL", "change the level of"), Map.entry("REQUEST_ACCESS", "ask to print or download"),
            Map.entry("LEVEL_HISTORY", "see the level history of"));

    private AuditSentences() { }

    /** The name from the event; older events and background work show the subject ID ("Vero" for system work). */
    public static String actorName(AuditQueryService.AuditEntry e) {
        if (e.actorDisplayName() != null && !e.actorDisplayName().isEmpty()) return e.actorDisplayName();
        return "SYSTEM".equals(e.actorType()) ? "Vero" : e.actorId();
    }

    public static String resultWords(String outcome) {
        return switch (outcome) {
            case "SUCCESS" -> "Done";
            case "DENIED" -> "Refused";
            case "FAILED" -> "Failed";
            default -> outcome;
        };
    }

    public static String sentence(AuditQueryService.AuditEntry e) {
        String w = actorName(e);
        // Task 0027 (0.4): admin views never name a file; the Record, Level, Received and Pages columns say which.
        String f = "a document";
        JsonNode d = details(e.safeDetailsJson());
        return switch (e.action()) {
            case "DOCUMENT_VIEW_OPENED" -> w + " opened " + f;
            case "DOCUMENT_PAGE_VIEWED" -> number(d, "page") != null ? w + " loaded page " + number(d, "page") + " of " + f : w + " loaded a page of " + f;
            // Task 0112 (Q-9): the first-page picture in Records is not an opening.
            case "DOCUMENT_PREVIEWED" -> d.path("inPlace").asBoolean(false) ? w + " saw the first page of " + f + " in Records" : w + " looked at the page previews of " + f;
            case "DOCUMENT_TEXT_SEARCHED" -> w + " searched the text of " + f;
            case "DOCUMENT_DOWNLOADED" -> w + " downloaded " + f;
            case "DOCUMENT_DOWNLOAD_FAILED" -> {
                // Task 0124 (Q-23): the failure's code says why, as on the screen.
                String code = d.path("code").isString() ? d.path("code").asString() : null;
                String why = code == null ? null : DOWNLOAD_FAILURE_WORDS.get(code);
                yield why != null ? w + " tried to download " + f + ", but " + why + " (" + code + ")" : w + " tried to download " + f + ", but it failed";
            }
            case "DOCUMENT_PRINTED" -> w + " printed " + f;
            case "DOCUMENT_TAG_ADDED" -> w + " tagged " + f;
            case "DOCUMENT_COMMENT_ADDED" -> w + " commented on " + f;
            case "DOCUMENT_PERMANENTLY_REDACTED" -> w + " permanently redacted part of " + f;
            case "SEALED_ORIGINAL_DESTROYED" -> "The sealed original of " + f + " was destroyed, because no legal hold keeps it any more";
            case "DOCUMENT_REDACTION_FAILED" -> w + " tried to redact part of " + f + ", but it failed";
            case "DOCUMENT_RETENTION_DELETED" -> "Vero deleted " + f + " for good, as the keeping rule says";
            // Task 0080.
            case "DOCUMENT_ERASED_AFTER_RESTORE" -> "Vero erased " + f + " again, because a restored backup brought its original back";
            case "RECORD_VALUES_ERASED" -> "Vero erased the search field values of a record whose last document was erased";
            case "DOCUMENT_RETENTION_DELETE_FAILED" -> "Vero couldn't delete " + f + " when its time was up";
            case "BUSINESS_RECORD_OPENED" -> w + " opened a record";
            // Task 0112: a live match (while typing) says so.
            // Task 0132: a search across all fields says so, as the screen does.
            case "BUSINESS_SEARCH" -> {
                String what = d.path("anywhere").asBoolean(false) ? " searched all fields" : " searched records";
                yield (number(d, "resultCount") != null ? w + what + " and found " + number(d, "resultCount") : w + what)
                        + (d.path("live").asBoolean(false) ? " while typing" : "");
            }
            case "BUSINESS_RECENT_RECORDS_LISTED" -> w + " looked at Recently viewed";
            // Task 0077.
            case "FIELD_SENSITIVITY_CHANGED" -> w + (d.path("sensitive").asBoolean(false) ? " made a search field sensitive" : " made a search field not sensitive");
            case "FIELD_LIST_EXPORTED" -> w + " exported the field list";
            case "FIELD_LIST_IMPORTED" -> w + " imported a field list" + (number(d, "created") != null ? " (" + number(d, "created") + " new)" : "");
            // Task 0075.
            case "USAGE_EXPORTED" -> w + " exported the usage file" + (d.path("startedAgain").asBoolean(false) ? " and started a new series" : "");
            // Task 0074.
            case "DIAGNOSTIC_BUNDLE_DOWNLOADED" -> w + " downloaded the diagnostic bundle for support";
            // Task 0133: the sealed audit chain (docs/design/AUDIT-INTEGRITY.md); the screen says the same (auditWords.ts).
            case "AUDIT_CHAIN_STARTED" -> w + " started sealing the audit (" + d.path("earlierRows").asLong(0) + " earlier records counted)";
            case "AUDIT_INTEGRITY_CHECKED" -> d.path("findings").asLong(0) == 0 ? w + " checked the audit: no problem found"
                    : w + " checked the audit: " + d.path("findings").asLong(0) + " problem(s) found";
            case "AUDIT_INTEGRITY_FAILED" -> w + " found a problem in the audit (" + d.path("kind").asText("") + ", " + d.path("where").asText("") + ")";
            case "AUDIT_INTEGRITY_ACKNOWLEDGED" -> w + " acknowledged an audit check finding (" + d.path("kind").asText("") + ", " + d.path("where").asText("") + ")";
            case "AUDIT_VIEWED" -> w + " looked at the audit";
            case "AUDIT_EXPORTED" -> number(d, "rowCount") != null ? w + " exported the audit (" + events(number(d, "rowCount")) + ")" : w + " exported the audit";
            case "AUTHORIZATION_DENIED" -> w + " tried to " + refusedWords(d) + " without permission";
            case "SUBMISSION_CREATED" -> w + " delivered " + docs(number(d, "expectedDocumentCount"));
            case "DOCUMENT_RECEIVED" -> w + " sent " + f;
            // Task 0031: an exact duplicate; nothing was stored a second time.
            case "DOCUMENT_DUPLICATE_RECEIVED" -> w + " sent " + f + " again; Vero kept the copy it already had";
            // Task 0032: what a document was before a permanent correction; only the corrected version is kept.
            case "DOCUMENT_UNCORRECTED_COPY_RECEIVED" -> w + " sent an uncorrected copy of a corrected document; nothing was stored";
            case "INTAKE_REFUSED" -> d.hasNonNull("code")
                    ? w + " sent a delivery that Vero refused (" + text(d, "code") + ")" : w + " sent a delivery that Vero refused";
            case "INTAKE_REPORT_EXPORTED" -> number(d, "rowCount") != null
                    ? w + " exported the Daily intake report (" + number(d, "rowCount") + (number(d, "rowCount") == 1L ? " line)" : " lines)")
                    : w + " exported the Daily intake report";
            case "SENSITIVITY_REPORT_EXPORTED" -> number(d, "rowCount") != null
                    ? w + " exported the Sensitivity report (" + number(d, "rowCount") + (number(d, "rowCount") == 1L ? " line)" : " lines)")
                    : w + " exported the Sensitivity report";
            // Task 0053.
            case "STORAGE_REPORT_EXPORTED" -> number(d, "rowCount") != null
                    ? w + " exported the Storage and retention report (" + number(d, "rowCount") + (number(d, "rowCount") == 1L ? " line)" : " lines)")
                    : w + " exported the Storage and retention report";
            // Task 0054.
            case "ACTIVITY_REPORT_EXPORTED" -> number(d, "rowCount") != null
                    ? w + " exported the Activity report (" + number(d, "rowCount") + (number(d, "rowCount") == 1L ? " line)" : " lines)")
                    : w + " exported the Activity report";
            case "STEWARD_NOTICE_READ" -> number(d, "markedCount") != null && number(d, "markedCount") != 1L
                    ? w + " marked " + number(d, "markedCount") + " notices of corrected documents sent again as read"
                    : w + " marked a notice of a corrected document sent again as read";
            case "DOCUMENT_AVAILABLE" -> f + " is stored and ready to open";
            case "DOCUMENT_PROCESSING_FAILED" -> "Vero couldn't store " + f;
            case "ROLE_CAPABILITIES_UPDATED" -> w + " changed what business roles may do";
            case "ROLE_CAPABILITIES_UPDATE_REFUSED" -> w + " tried to change what a role may do; Vero refused it";
            case "ROLE_CONFLICT_DETECTED" -> w + " signed in with roles that can't be held together; Vero gave neither";
            case "ROLE_CONFLICT_ENDED" -> w + " signed in with roles that no longer conflict";
            case "DOCUMENT_ACCESS_REFUSED" -> w + " tried to " + ATTEMPT_WORDS.getOrDefault(text(d, "attempt"), "use")
                    + " " + f + ("SDV-SEN-009".equals(text(d, "code")) ? ", but that needs an approval"
                            : "SDV-QUA-001".equals(text(d, "code")) ? ", but it is temporarily unavailable (quarantined)"
                            : ", but its level is restricted");
            case "LEGAL_HOLD_PLACED" -> w + " put " + f + " on legal hold";
            case "LEGAL_HOLD_RELEASED" -> w + " released the legal hold on " + f;
            case "LEGAL_HOLD_RELEASE_REFUSED" -> w + " tried to release a legal hold that was already released";
            // Task 0048: quarantine. The incident name and reasons stay in the quarantine tables, never here.
            case "QUARANTINE_INCIDENT_CREATED" -> w + " started a quarantine incident" + (number(d, "documentCount") != null ? " of " + number(d, "documentCount") + (Long.valueOf(1).equals(number(d, "documentCount")) ? " document" : " documents") : "");
            case "DOCUMENT_QUARANTINED" -> w + " quarantined " + f;
            case "DOCUMENT_QUARANTINE_RELEASED" -> d.hasNonNull("requestId") ? w + " released " + f + " from quarantine, as approved" : w + " released " + f + " from quarantine";
            case "QUARANTINE_INCIDENT_CLOSED" -> "A quarantine incident ended: every document in it was released";
            case "QUARANTINE_RELEASE_REQUESTED" -> w + " asked to release a whole quarantine incident";
            case "QUARANTINE_RELEASE_APPROVED" -> w + " approved releasing a whole quarantine incident";
            case "QUARANTINE_RELEASE_DECLINED" -> w + " declined releasing a whole quarantine incident";
            case "QUARANTINE_RELEASE_EXPIRED" -> "A request to release a quarantine incident expired";
            case "QUARANTINE_EXPOSURE_EXPORT_STARTED" -> w + " started exporting a quarantine exposure report";
            case "QUARANTINE_EXPOSURE_EXPORTED" -> w + " exported a quarantine exposure report";
            // Task 0050: the sealed audit report.
            case "AUDIT_REPORT_GENERATED" -> w + " generated a sealed audit report" + (number(d, "rowCount") != null ? " of " + number(d, "rowCount") + (Long.valueOf(1).equals(number(d, "rowCount")) ? " event" : " events") : "");
            case "AUDIT_REPORT_DOWNLOADED" -> w + " downloaded a copy of a sealed audit report" + ("PDF".equals(text(d, "format")) ? " (PDF)" : "CSV".equals(text(d, "format")) ? " (CSV)" : "");
            case "AUDIT_REPORT_VERIFIED" -> d.path("matches").asBoolean(false) ? w + " verified a file: it matches a sealed audit report" : w + " checked a file: it matches no sealed audit report";
            // Task 0028: level changes and approvals. Levels in words; the reason stays in the details.
            case "DOCUMENT_SENSITIVITY_RAISED" -> w + " raised " + f + " to " + levelWords(text(d, "to"));
            case "DOCUMENT_SENSITIVITY_LOWERED" -> w + " approved lowering " + f + " to " + levelWords(text(d, "to"));
            case "RECORD_SENSITIVITY_RAISED" -> w + " raised a record to " + levelWords(text(d, "to"));
            case "RECORD_SENSITIVITY_LOWERED" -> w + " approved lowering a record to " + levelWords(text(d, "to"));
            case "ACCESS_REQUEST_CREATED" -> w + " asked " + requestWords(text(d, "kind"), text(d, "requestedLevel"), f);
            case "ACCESS_REQUEST_APPROVED" -> w + " approved a request " + requestWords(text(d, "kind"), text(d, "requestedLevel"), f);
            case "ACCESS_REQUEST_DECLINED" -> w + " declined a request " + requestWords(text(d, "kind"), text(d, "requestedLevel"), f);
            case "ACCESS_REQUEST_DECISION_REFUSED" -> w + " tried to decide a request; Vero refused it";
            case "ACCESS_REQUEST_EXPIRED" -> "A request " + requestWords(text(d, "kind"), null, f) + " expired";
            case "SENSITIVE_ACCESS_GRANT_USED" -> w + " used an approval to " + ("DOWNLOAD".equals(text(d, "kind")) ? "download " : "print ") + f;
            // Task 0132: as the screen says it (auditWords.ts).
            case "SENSITIVE_ACCESS_GRANT_RETURNED" -> w + "’s approval to " + ("PRINT".equals(text(d, "kind")) ? "print " : "download ") + f
                    + " was given back, because nothing left Vero";
            // Task 0110b: grants ended early, "Let IT look", support sessions, IT's technical view. Reasons stay in the details.
            case "SENSITIVE_ACCESS_GRANT_ENDED" -> w + " ended an approval to " + ("DOWNLOAD".equals(text(d, "kind")) ? "download " : "print ") + f + " before it was used";
            case "IT_LOOK_GRANTED" -> w + " let an IT Admin look at " + f + (number(d, "minutes") != null ? " for " + number(d, "minutes") + " minutes" : "");
            case "IT_LOOK_OPENED" -> w + " opened " + f + " through \"Let IT look\" (read-only)";
            case "IT_LOOK_ENDED" -> "EXPIRED".equals(text(d, "endReason")) ? "An IT Admin's look at " + f + " ended by itself" : w + " ended an IT Admin's look at " + f;
            case "IT_LOOK_REFUSED" -> w + " tried to use \"Let IT look\" on " + f + "; Vero refused it";
            case "SUPPORT_SESSION_GRANTED" -> w + " opened a support session" + (number(d, "minutes") != null ? " for " + number(d, "minutes") + " minutes" : "");
            case "SUPPORT_SESSION_ENDED" -> "EXPIRED".equals(text(d, "endReason")) ? "A support session ended by itself" : w + " ended the support session";
            case "SUPPORT_SESSION_USED" -> w + " used the support session";
            case "DOCUMENT_TECHNICAL_VIEWED" -> w + " looked at the technical details of " + f;
            case "RETENTION_POLICY_UPDATED" -> d.path("indefinite").asBoolean(false) && d.path("indefinite").isBoolean()
                    ? w + " changed how long to keep new documents: keep them forever"
                    : w + " changed how long to keep new documents to " + ruleWords(d);
            case "METADATA_BEHAVIOR_REVISED" -> w + " changed how a search field works";
            case "METADATA_DISPLAY_ORDER_UPDATED" -> w + " changed the order of the search fields";
            case "RECORD_TITLE_FIELDS_UPDATED" -> w + " changed what records are called";
            case "METADATA_FIELD_CREATED", "SOURCE_FIELD_DEFINED" -> w + " added a field a sending system sends";
            case "METADATA_FIELD_REVISED", "SOURCE_FIELD_REVISED" -> w + " changed a field a sending system sends";
            case "INGESTION_SOURCE_CREATED" -> w + " added a sending system";
            case "INGESTION_SOURCE_UPDATED" -> w + " changed a sending system";
            case "STORAGE_VOLUME_CREATED" -> w + " added a storage volume";
            case "STORAGE_VOLUME_UPDATED" -> w + " changed a storage volume";
            case "STORAGE_LEFTOVERS_REMOVED" -> w + " cleaned up a storage volume: " + d.path("partFiles").asInt() + " unfinished and "
                    + d.path("orphanFiles").asInt() + " unused files removed" + (d.path("failed").asInt() > 0 ? ", " + d.path("failed").asInt() + " not done" : "");
            case "STORAGE_FOLDER_CHECKED" -> d.path("writable").isBoolean() && !d.path("writable").asBoolean()
                    ? w + " checked a folder for a new volume; Vero couldn't write there"
                    : w + " checked a folder for a new volume";
            case "ENTITY_ACTIVATED" -> w + " activated this entity";
            case "ENTITY_SWITCHED" -> w + " switched to this entity";
            default -> w + " · " + humanize(e.action());
        };
    }

    static String humanize(String code) {
        String lower = code.toLowerCase(Locale.ROOT).replace('_', ' ');
        return lower.isEmpty() ? lower : Character.toUpperCase(lower.charAt(0)) + lower.substring(1);
    }

    private static JsonNode details(String json) {
        if (json == null || json.isBlank()) return JSON.createObjectNode();
        try {
            JsonNode node = JSON.readTree(json);
            return node != null && node.isObject() ? node : JSON.createObjectNode();
        } catch (Exception ex) {
            return JSON.createObjectNode();
        }
    }

    private static Long number(JsonNode d, String key) {
        JsonNode v = d.get(key);
        return v != null && v.isNumber() ? Long.valueOf(v.numberValue().longValue()) : null;
    }

    /** Task 0131 (#40): when any one of several capabilities would have done ({@code anyOf}), all of them, joined by "or". */
    private static String refusedWords(JsonNode d) {
        JsonNode anyOf = d.get("anyOf");
        if (anyOf == null || !anyOf.isArray() || anyOf.isEmpty()) return CAPABILITY_WORDS.getOrDefault(text(d, "capability"), "do something");
        java.util.List<String> words = new java.util.ArrayList<>();
        for (JsonNode c : anyOf) words.add(CAPABILITY_WORDS.getOrDefault(VeroJson.text(c), "do something"));
        return String.join(" or ", words);
    }

    private static String text(JsonNode d, String key) {
        JsonNode v = d.get(key);
        return v == null ? "null" : VeroJson.text(v);
    }

    /** Task 0028: a level in words, as the screens say it. */
    private static String levelWords(String level) {
        if (level == null) return "another level";
        return switch (level) {
            case "STANDARD" -> "Standard";
            case "CONFIDENTIAL" -> "Confidential";
            case "HIGHLY_CONFIDENTIAL" -> "Highly Confidential";
            default -> "another level";
        };
    }

    /** Task 0028: what a request asks for, in words ("to print a document", "to lower a record to Standard"). */
    private static String requestWords(String kind, String requestedLevel, String document) {
        if (kind == null) return "for approval";
        return switch (kind) {
            case "PRINT" -> "to print " + document;
            case "DOWNLOAD" -> "to download " + document;
            case "LOWER_LEVEL" -> "to lower " + document + (requestedLevel == null ? "" : " to " + levelWords(requestedLevel));
            case "REDACT_HELD" -> "to redact " + document + " on legal hold";
            case "RELEASE_HOLD" -> "to release the legal hold on " + document;
            case "LOWER_RECORD_LEVEL" -> "to lower a record" + (requestedLevel == null ? "" : " to " + levelWords(requestedLevel));
            default -> "for approval";
        };
    }

    private static String docs(Long k) {
        return k == null ? "documents" : k + " document" + (k == 1 ? "" : "s");
    }

    private static String events(Long k) {
        return k + " event" + (k == 1 ? "" : "s");
    }

    private static String ruleWords(JsonNode d) {
        Long days = number(d, "defaultRetentionDays");
        if (days == null) return "a new rule";
        if (days % 365 == 0) return days / 365 + " year" + (days == 365 ? "" : "s");
        if (days % 30 == 0) return days / 30 + " month" + (days == 30 ? "" : "s");
        return String.format(Locale.US, "%,d", days) + " days";
    }
}
