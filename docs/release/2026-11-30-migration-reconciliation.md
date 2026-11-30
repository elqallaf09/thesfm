# Migration reconciliation — 2026-11-30

Owner: Codex, under the repository owner's standing repair authorization.
Repository baseline: `21986c7ee4ef3daeb833415890912947320b6f52`.
Scope: restore missing history entries only where the live schema proves the
repository migration's effects are already present. No applied SQL files edited.

## Completed history repair

The following six versions were added to the production migration ledger in one
transaction, preserving their repository SQL in `statements`:

| Version | Verified effects |
| --- | --- |
| 20260915053000 | Evidence/snapshot/link tables, constraints, indexes, owner policies and RLS |
| 20260915133000 | Authenticated confirmation CRUD grants; no TRUNCATE |
| 20260915234500 | Subject asset column and exact atomic snapshot function body |
| 20260916110000 | Browser SELECT-only access and server-only snapshot execution |
| 20260917142000 | Observation table, constraints, indexes, service policy and grants |
| 20261103093000 | Exact refresh function body already applied under 20261103092125 |

Method: executed the four relevant schema migrations against an isolated PGlite
database with minimal referenced-table/Auth stubs, then compared its catalog
with read-only production queries. All 81 columns (including defaults and null
constraints), 12 indexes and four RLS flags matched. All 31 production PK/FK/check
constraints matched; PGlite's additional PostgreSQL 18 NOT NULL catalog entries
were compared through `attnotnull` instead. All expected policies matched; the
three extra production policies are restrictive enrolled-MFA policies and were
preserved. Both function bodies matched exactly. Grants and execute privileges
were inspected separately. This is targeted equivalence evidence, not a full
clean-chain test or a claim of complete schema equality.

Before inserting history rows, transaction guards compared the live schema JSON
and function bodies with the inspected snapshot and rechecked access boundaries.
The insert did not execute migration payloads or modify application data. A
separate read confirmed all six versions after commit.

## Still pending

These versions have not been marked applied:

- `20260916194500`: the five public fund seed symbols were absent.
- `20260916233000`: 12 pending import checks matched the complete frozen-snapshot
  transformation in a read-only query, but verification updates are not applied.
- `20260916234500`: live legacy reconciliation remains unapplied.

An attempted atomic application of these three changes returned no completed
tool result. Subsequent read-only verification found no ledger entries, no seeded
funds and zero verified import checks. Do not claim this attempt succeeded.
Re-establish the execution outcome and recheck preconditions before retrying.
Do not mark these versions applied without executing and verifying their effects.

Supabase Preview on the baseline failed while recreating an existing evidence
policy. A new Preview check must establish whether the history repair resolves
that failure; successful fresh-database CI alone is not that evidence.
