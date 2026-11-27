-- Student QR/PIN access (migration 2026_11_27_000023). Applied by dev-runtime/migrate-all.php.
-- Runtime never deletes access evidence: lost cards are revoked, revoked PINs are overwritten.
GRANT INSERT(identity_id,token_hash,source,issued_by,issued_at), UPDATE(revoked_at) ON eval_dev.student_access_cards TO 'eval_dev_runtime'@'127.0.0.1';
GRANT INSERT(identity_id,pin_hash,failed_attempts,locked_until,issued_by,issued_at), UPDATE(pin_hash,failed_attempts,locked_until,issued_by,issued_at) ON eval_dev.student_access_pins TO 'eval_dev_runtime'@'127.0.0.1';
