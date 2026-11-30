# Supabase migration verification

Do not edit or re-run applied migrations to repair history. The
[November 30 reconciliation record](../docs/release/2026-11-30-migration-reconciliation.md)
describes the original discrepancy. A later read-back verified that the three
then-pending versions (`20260916194500`, `20260916233000`, and `20260916234500`)
exist in the production ledger with their expected effects.

A passing clean-chain test starts from an empty database and does not prove an
existing-schema preview can reconcile its history. For the follow-up check,
use the isolated Supabase Preview for this PR's exact head. Check the migration
stage for the earlier duplicate evidence-policy error. A skipped check, or a
preview URL that resolves to production, is not a pass. Do not use production
credentials or real customer data for smoke tests.
