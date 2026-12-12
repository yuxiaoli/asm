# Scan receipts

The normal Weekly Content Refresh GitHub Actions job records each preindex attempt in
`logs/weekly-scan-<GitHub run ID>-<attempt>.json` on `develop`, including when preindex
fails. The log commit does not publish the refreshed catalogue or approve its content PR.
The explicit provenance-only workflow retains its read-only behavior.

`duration_ms` is monotonic wall-clock time spent in preindex (excluding dependency
installation, bundle generation, build, catalogue PR, and log publication).
`total_items` is the number of distinct indexed skills in enabled repositories.
`new_items` counts candidate skill identities not present in the before-scan
index files on `develop` for those repositories, not net catalogue size change.
An unmerged catalogue candidate can therefore be rediscovered on a later run. An identity
uses the same repository, relative path and name as `build-catalog.ts`.
Failed or incomplete measurements are represented by JSON `null`, not zero.
No identities, scanned text, or credentials are stored in the receipt.
