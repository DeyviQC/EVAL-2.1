# C5: the global write lock (analysis)

## What `academic_write_guard` guarantees

`AcademicWriteTransaction::execute()` locks the single row `academic_write_guard(id=1)` FOR UPDATE first, then:

1. reads `last_ordinal` and computes the *prospective* ordinal `last_ordinal + 1`;
2. discovers and locks the entity rows (`AcademicLockSet`, fixed table order) and re-discovers them to detect drift (`rediscovery_required`);
3. validates the command **against the prospective ordinal**. For example, an enrollment is active when `operational_start_key <= ordinal < operational_end_key`, and teaching assignments use the same rule;
4. allocates the ordinal (`AcademicWriteGuard::allocateNextBoundary`) and fails with `allocation_changed` if it differs from the prospective one;
5. writes the mutation and its `academic_lifecycle_events` with `operation_key = ordinal`.

So the ordinal is:

- **gapless and strictly increasing per committed write.** Rolled-back attempts never commit an ordinal, because the update of `last_ordinal` is rolled back with them;
- **the serialization order of every academic write.** Validation in step 3 sees exactly the state that existed just before that ordinal;
- **the time axis** of `operational_start_key`/`operational_end_key`, `publication_key`, `acceptance_operation_key` and the audit ledger (`AuditLedgerQuery` and the classroom reports order and filter by it).

Tests that cover it: `tests/Unit/Academic/WriteGuardPreconditionTest.php`, `TemporalBoundaryTest.php` and `AcademicLockSetTest.php` (Unit suite), plus the race workers in `tests/Support/*-race-worker.php` and `dev-runtime/*-race-worker.php` (feature suites U3–U11, which need their own test databases; they cannot run on this laptop).

## Why not AUTO_INCREMENT

An AUTO_INCREMENT ordinal is allocated at insert time, has gaps after rollbacks, and does not serialize validation. Two concurrent writers could each validate against "the state before me" and commit in an order different from their keys. That breaks the "validated at this ordinal" property that enrollments, assignments and the audit trail rely on. Getting the same guarantees back would need per-scope locks plus a separate ordering mechanism. That is a redesign of the domain model, not a performance fix, and it risks audit integrity. **Decision: keep the global guard.**

## What changed (keep the lock short)

- No file reads, copies or hashes run inside the transaction:
  - uploads (material, attachment, delivery) already validated, copied and hashed the file before `execute()`;
  - `MaterialFiles::replace` used to hash the current file inside the locked validation. It now checks the existence and size of the replaced revision before the lock (the hash was removed by C4);
  - `LocalMaterialStorage::reconcile` used to check the file while holding the guard. It now checks after commit, while still holding the per-key file lock.
- Downloads never take the guard.

The remaining critical section is pure database work: lock rows, validate, insert, emit notifications. Its cost is measured in the timbre scenario (see the results file).
