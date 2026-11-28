# Upload Security and Malware-Scanning Posture

**Status:** November 28, 2026
**Scope:** borrower and partner evidence uploads that may later be included in lender-facing packages.

## Current controls now enforced

The two direct borrower evidence upload entry points are:

- `app/api/loan-packaging/documents/upload/route.ts`
- `app/api/client/document-requests/[requestId]/evidence/route.ts`

Both now enforce these controls before storing a file:

1. Authenticated user and ownership/workspace authorization.
2. Partner workspace upload permission checks where applicable.
3. Requirement-specific MIME-type allowlists from `document_requirements`.
4. Requirement-specific maximum file size.
5. File-name sanitization before object-key construction.
6. Magic-byte/content validation in `lib/server/upload-validation.ts`:
   - PDF header detection
   - PNG/JPEG signature validation
   - DOCX/XLSX ZIP-container family validation
   - UTF-8 validation for text/CSV
   - rejection of empty files and unsupported/mismatched content
7. Private Supabase storage in `loan-package-documents`.
8. SHA-256 integrity hashes stored in document metadata for future scan correlation, incident response, and file identity checks.

These controls are meaningful prevention against accidental or simple masqueraded uploads, but they are **not** a substitute for malware detection. A valid PDF or Office document can still contain malicious active content.

## Target malware-scanning architecture

Use asynchronous scanning in infrastructure controlled by BLA rather than sending lender-bound financial documents to a public scanning API.

Recommended flow:

1. Store the uploaded object in private storage exactly as today.
2. Record scan state on the document:
   - `pending`
   - `clean`
   - `infected`
   - `scan_error`
3. Enqueue a scan job containing only the object path, document id, SHA-256 hash, and metadata needed for correlation.
4. A private scanner worker downloads the object through the service role, scans it with ClamAV or a commercial scanner operating under an appropriate data-processing agreement, and writes the verdict back.
5. Infected files are quarantined, excluded from packages, audit-logged, and surfaced to internal operations without exposing unsafe content.
6. Scan errors are retried with backoff. Persistent scan errors are treated as not cleared for external distribution.
7. Once the scanner is operational, package generation, broker submission snapshots, and lender-link generation should include only `clean` files. During rollout, run in observation mode first, then enforce after false-positive rates are understood.

## Privacy and operational requirements

- Prefer a scanner deployed inside BLA-controlled infrastructure. Financial documents should not be sent to a public multi-tenant malware API unless legal, privacy, retention, and customer-disclosure requirements are explicitly approved.
- Scanner logs should contain hashes, object paths, verdicts, and engine versions — not document contents.
- Store the scanner engine/version and scan timestamp with each verdict for auditability.
- Keep synchronous upload validation in place even after malware scanning launches. Validation is a cheap first layer; scanning is the deeper second layer.
- Re-scan stored files when scan engines or signatures are materially updated, especially files that remain eligible for lender distribution.

## Remaining implementation work

The remaining work is infrastructure-backed scanning, not more upload MIME validation:

1. Add scan verdict fields or a scan verdict table.
2. Provision the private scanner worker/service.
3. Add scan-job enqueueing and retry behavior.
4. Add package/lender-distribution enforcement for clean files.
5. Add internal alerting for infected or repeatedly failing scans.

Until that work is complete, the honest posture is: **strong content validation is live; malware scanning is specified but not yet active.**
