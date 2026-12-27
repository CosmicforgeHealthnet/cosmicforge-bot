# Read-only production history coverage audit

The existing signed monitor writes sanitized UTC-day JSONL history under its root-owned history directory. The latest restricted Actions verdict is not a continuous record, and a delayed Actions read is not proof of a host collection outage.

The standalone `scripts/inspect_production_history.py` helper reviews **only an explicitly authorized copy of that monitor history or the existing history directory under already-authorized read access**. It is not installed into the privileged supervisor, does not alter permissions, uses no credentials, makes no network requests and reads no runtime database, broker account or research data.

For an authorized local copy of the JSONL files:

```sh
python3 scripts/inspect_production_history.py --history /path/to/authorized-history-copy
```

The optional `--as-of` takes a UTC ISO timestamp at or before the current time, so a saved copy can be reviewed using the correct cutoff. The report never prints file paths, raw snapshot content, private identifiers, or account and order details. Keep it as private operations evidence, not a public status page.

## Coverage, not certification

- Counts separate periodic and supervised release observations; repeat rows are deduplicated and conflicting observations at a timestamp cannot provide coverage.
- Only a uniquely timestamped periodic observation with an accepted exact revision and stable observation window contributes to the stable coverage series. Other per-check results remain visible, including unavailable fields.
- The 5-minute monitor cadence is reviewed using a 600-second gap-reporting tolerance. This is an analysis convention, **not an authorization, strategy threshold, service level, or acceptance rule**. Initial, internal and trailing gaps are included.
- UTC daily files are bounded by the collector payload limit and a fixed maximum record count. Missing, unreadable, malformed, oversized, changed and partial-day input is reported. A file changed during the read contributes no rows. Valid bounded rows from an unchanged incomplete day can show observed timestamps but not complete coverage. A completed host export or other authenticated provenance remains necessary; the script cannot authenticate a local copy. It does not repair or delete history.
- Revision changes, decreased scheduler/uptime/PostgreSQL counters, and changes of known service restart totals are indications for investigation, not attribution of a restart or failure. Rate-limit/protection-log windows can overlap; observation counts are **not incident counts**. Unavailable log fields are counted as unavailable rather than an observed zero. The bounded log counts aggregate every sampled container in the existing five-service scope; positive partial counts are lower bounds, while a zero requires complete inventory coverage. Legacy single-container log zeros are accepted only with matching running inventory; legacy multi-container zeros cannot prove warning absence. Open critical-alert observations are not proof that an incident subsequently cleared.
- Fixed backup-header and denied-operation classifications, DEMO configuration/effective gate states and runtime SQLite integrity states are counted only from distinct, non-conflicting periodic snapshots. Earlier snapshots without these fields retain `UNAVAILABLE`. A denial at directory enumeration does not identify ownership or prove the archive is invalid or restorable.
- Both 7-day and 28-day result objects always state `NOT_CERTIFIED`. Even a complete series of successful samples cannot establish daily organic shadow decisions, matching rules, account-close evidence, complete reconciliation and incident chronology, actual restore capability, research authorization, or strategy profitability. Retain those sources separately.

No production data was used in the regression tests. The synthetic 28-day complete-coverage test demonstrates that coverage never becomes an acceptance or trading authorization result.
