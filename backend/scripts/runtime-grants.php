<?php

declare(strict_types=1);

/**
 * Column-level privileges of the EVAL runtime account.
 * Single source for the institutional bootstrap and CI, so both enforce the same least privilege.
 */
function evalRuntimeGrants(string $dbName, string $account): array
{
    return [
        "GRANT INSERT (`actor_id`, `assignment_id`, `correlation_id`, `effective_on`, `enrollment_id`, `entity_type`, `entry_id`, `event_type`, `grade_id`, `metadata`, `new_state`, `operation_key`, `period_id`, `previous_state`, `recorded_at`, `section_id`) ON `$dbName`.`academic_lifecycle_events` TO {$account}",
        "GRANT INSERT (`activity_id`, `created_at`, `event`, `operation_key`, `recipient_id`, `submission_id`), UPDATE (`read_at`) ON `$dbName`.`academic_notifications` TO {$account}",
        "GRANT INSERT (`end_on`, `name`, `name_key`, `start_on`, `state`), UPDATE (`state`) ON `$dbName`.`academic_periods` TO {$account}",
        "GRANT UPDATE (`last_ordinal`) ON `$dbName`.`academic_write_guard` TO {$account}",
        "GRANT INSERT (`activity_id`, `due_on`, `instructions`, `publication_key`, `published_at`, `state`, `title`), UPDATE (`state`) ON `$dbName`.`activity_contents` TO {$account}",
        "GRANT INSERT (`activity_id`, `student_id`, `submission_id`), UPDATE (`current_assessment_id`, `current_version_id`) ON `$dbName`.`activity_deliveries` TO {$account}",
        "GRANT INSERT (`teaching_assignment_id`), UPDATE (`teaching_assignment_id`) ON `$dbName`.`activity_references` TO {$account}",
        "GRANT SELECT, INSERT (`actor_id`, `calendar_revision_id`, `operation_key`, `period_id`, `recorded_at`, `resource_id`, `version`, `week_id`) ON `$dbName`.`activity_week_changes` TO {$account}",
        "GRANT SELECT, INSERT (`change_id`, `resource_id`), UPDATE (`change_id`) ON `$dbName`.`activity_week_states` TO {$account}",
        "GRANT SELECT, INSERT (`bimester_number`, `closed_at`, `closed_by`, `created_at`, `justification`, `operation_key`, `period_id`, `recorded_at`, `reopened_at`, `reopened_by`, `state`, `updated_at`), UPDATE (`closed_at`, `closed_by`, `justification`, `operation_key`, `recorded_at`, `reopened_at`, `reopened_by`, `state`, `updated_at`) ON `$dbName`.`bimester_grade_closures` TO {$account}",
        "GRANT INSERT (`assignment_id`, `author_id`, `bytes`, `description`, `filename`, `mime`, `publication_key`, `published_at`, `sha256`, `storage_key`, `title`) ON `$dbName`.`course_materials` TO {$account}",
        "GRANT INSERT (`feedback`, `grade`, `operation_key`, `recorded_at`, `submission_id`, `teacher_id`, `version_id`) ON `$dbName`.`delivery_assessments` TO {$account}",
        "GRANT INSERT (`answer`, `bytes`, `filename`, `mime`, `operation_key`, `recorded_at`, `sha256`, `storage_key`, `submission_id`) ON `$dbName`.`delivery_versions` TO {$account}",
        "GRANT INSERT (`is_active`, `name`, `name_key`), UPDATE (`is_active`, `name`, `name_key`) ON `$dbName`.`grades` TO {$account}",
        "GRANT INSERT (`is_active`, `kind`, `name`, `name_key`), UPDATE (`is_active`, `name`, `name_key`) ON `$dbName`.`instructional_entries` TO {$account}",
        "GRANT INSERT (`actor_id`, `operation`, `operation_key`, `recorded_at`, `target_id`) ON `$dbName`.`local_account_events` TO {$account}",
        "GRANT INSERT (`id`, `login`, `password`), UPDATE (`password`) ON `$dbName`.`local_credentials` TO {$account}",
        "GRANT INSERT, UPDATE ON `$dbName`.`local_login_limits` TO {$account}",
        "GRANT INSERT (`identity_id`, `role`) ON `$dbName`.`local_role_grants` TO {$account}",
        "GRANT INSERT, UPDATE ON `$dbName`.`local_sessions` TO {$account}",
        "GRANT INSERT (`bytes`, `filename`, `material_id`, `mime`, `revision_id`, `sha256`, `storage_key`) ON `$dbName`.`material_file_versions` TO {$account}",
        "GRANT INSERT (`actor_id`, `body`, `created_at`, `material_revision_id`, `observation_id`, `operation`, `operation_key`, `previous_event_id`) ON `$dbName`.`material_observation_events` TO {$account}",
        "GRANT INSERT (`current_event_id`, `observation_id`), UPDATE (`current_event_id`) ON `$dbName`.`material_observation_states` TO {$account}",
        "GRANT INSERT (`body`, `created_at`, `creator_id`, `material_id`, `observed_revision_id`, `operation_key`, `recipient_id`) ON `$dbName`.`material_observations` TO {$account}",
        "GRANT INSERT (`actor_id`, `description`, `material_id`, `operation`, `operation_key`, `previous_revision_id`, `recorded_at`, `state`, `title`) ON `$dbName`.`material_revisions` TO {$account}",
        "GRANT INSERT (`current_revision_id`, `material_id`), UPDATE (`current_revision_id`) ON `$dbName`.`material_states` TO {$account}",
        "GRANT SELECT, INSERT (`actor_id`, `calendar_revision_id`, `operation_key`, `period_id`, `recorded_at`, `resource_id`, `version`, `week_id`) ON `$dbName`.`material_week_changes` TO {$account}",
        "GRANT SELECT, INSERT (`change_id`, `resource_id`), UPDATE (`change_id`) ON `$dbName`.`material_week_states` TO {$account}",
        "GRANT INSERT (`credential_status`), UPDATE (`credential_status`) ON `$dbName`.`retained_identities` TO {$account}",
        "GRANT INSERT (`display_name`, `identity_id`) ON `$dbName`.`retained_identity_profiles` TO {$account}",
        "GRANT SELECT, INSERT (`actor_id`, `base_revision_id`, `blocks`, `period_id`, `state`, `version`), UPDATE (`blocks`, `state`, `version`) ON `$dbName`.`school_calendar_drafts` TO {$account}",
        "GRANT SELECT, INSERT (`actor_id`, `blocks`, `operation_key`, `period_id`, `recorded_at`, `source`) ON `$dbName`.`school_calendar_revisions` TO {$account}",
        "GRANT SELECT, INSERT (`period_id`, `revision_id`), UPDATE (`revision_id`) ON `$dbName`.`school_calendar_states` TO {$account}",
        "GRANT INSERT (`grade_id`, `is_active`, `name`, `name_key`), UPDATE (`is_active`, `name`, `name_key`) ON `$dbName`.`sections` TO {$account}",
        "GRANT INSERT (`academic_period_id`, `effective_from`, `effective_until`, `grade_id`, `operational_start_key`, `section_id`, `state`, `student_id`), UPDATE (`effective_until`, `operational_end_key`, `state`) ON `$dbName`.`student_enrollments` TO {$account}",
        "GRANT INSERT (`acceptance_operation_key`, `accepted_at`, `accepted_under_enrollment_id`, `activity_id`, `student_id`, `teaching_assignment_id`), UPDATE (`accepted_at`) ON `$dbName`.`submission_references` TO {$account}",
        "GRANT INSERT (`academic_period_id`, `effective_from`, `effective_until`, `grade_id`, `instructional_entry_id`, `operational_start_key`, `replaces_assignment_id`, `section_id`, `state`, `teacher_id`), UPDATE (`effective_until`, `operational_end_key`, `operational_start_key`, `state`) ON `$dbName`.`teaching_assignments` TO {$account}",
        "GRANT INSERT (`activity_id`, `author_id`, `bytes`, `created_at`, `filename`, `mime`, `operation_key`, `sha256`, `storage_key`) ON `$dbName`.`activity_attachments` TO {$account}",
        // Student QR/PIN access (migration 000023); see scripts/student-access-runtime-grants.sql.
        "GRANT INSERT (`identity_id`, `token_hash`, `source`, `issued_by`, `issued_at`), UPDATE (`revoked_at`) ON `$dbName`.`student_access_cards` TO {$account}",
        "GRANT INSERT (`identity_id`, `pin_hash`, `failed_attempts`, `locked_until`, `issued_by`, `issued_at`), UPDATE (`pin_hash`, `failed_attempts`, `locked_until`, `issued_by`, `issued_at`) ON `$dbName`.`student_access_pins` TO {$account}",
    ];
}

// CLI: php runtime-grants.php <database> <account> prints the SQL (base SELECT plus column grants).
if (PHP_SAPI === 'cli' && realpath((string) ($argv[0] ?? '')) === __FILE__) {
    [$dbName, $account] = [$argv[1] ?? '', $argv[2] ?? ''];
    if (! preg_match('/^[a-z_]+$/', $dbName) || ! preg_match("/^'[a-z_]+'@'[A-Za-z0-9.%_-]+'$/", $account)) {
        fwrite(STDERR, "Usage: php runtime-grants.php <database> '<user>'@'<host>'".PHP_EOL);
        exit(2);
    }
    echo "GRANT SELECT ON `$dbName`.* TO $account;".PHP_EOL;
    foreach (evalRuntimeGrants($dbName, $account) as $grant) {
        echo $grant.';'.PHP_EOL;
    }
}
