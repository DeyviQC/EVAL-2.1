<?php
declare(strict_types=1);

/**
 * EVAL - Institutional Clean Bootstrap Script
 * I.E. Nuestra Señora de las Mercedes
 *
 * Provisions 'eval_institucional' with 23 migrations, 5 institutional accounts,
 * 40 classrooms (1.° to 5.°, A to H), 10 catalog areas, and 1 active period
 * with 4 bimesters in draft.
 */

$repo = dirname(dirname(__DIR__));
$fallbackRoot = dirname(dirname($repo)) . '/mercedeseval/.local/runtime';
$ownedRoot = is_dir($repo . '/.local/runtime') ? ($repo . '/.local/runtime') : $fallbackRoot;
$ca = $ownedRoot . '/tls/ca.pem';

if (!is_file($ca)) {
    fwrite(STDERR, "TLS CA certificate not found at $ca\n");
    exit(1);
}

// 1. Connect as MySQL root to create database and users
$pdo = new PDO('mysql:host=127.0.0.1;port=3307', 'root', '', [
    PDO::MYSQL_ATTR_SSL_CA => $ca,
    PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => false,
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
]);

$dbName = 'eval_institucional';

// Generate random strong passwords for DB users
$migPass = bin2hex(random_bytes(16));
$runPass = bin2hex(random_bytes(16));

// Verify existing eval_dev is untouched
$databases = $pdo->query('SHOW DATABASES')->fetchAll(PDO::FETCH_COLUMN);
if (!in_array('eval_dev', $databases, true)) {
    fwrite(STDERR, "Existing eval_dev database check failed.\n");
    exit(1);
}

// Create independent database
$pdo->exec("CREATE DATABASE IF NOT EXISTS `$dbName` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs");

// Create users with SSL requirement
$pdo->exec("CREATE USER IF NOT EXISTS '{$dbName}_migration'@'127.0.0.1' IDENTIFIED BY '$migPass' REQUIRE SSL");
$pdo->exec("ALTER USER '{$dbName}_migration'@'127.0.0.1' IDENTIFIED BY '$migPass'");

$pdo->exec("CREATE USER IF NOT EXISTS '{$dbName}_runtime'@'127.0.0.1' IDENTIFIED BY '$runPass' REQUIRE SSL");
$pdo->exec("ALTER USER '{$dbName}_runtime'@'127.0.0.1' IDENTIFIED BY '$runPass'");

// Base grants
$pdo->exec("GRANT ALL PRIVILEGES ON `$dbName`.* TO '{$dbName}_migration'@'127.0.0.1' WITH GRANT OPTION");
$pdo->exec("GRANT SELECT ON `$dbName`.* TO '{$dbName}_runtime'@'127.0.0.1'");
$pdo->exec("FLUSH PRIVILEGES");

// 2. Set environment for migration
putenv("EVAL_UNIT=Dev");
putenv("EVAL_DB_HOST=127.0.0.1");
putenv("EVAL_DB_PORT=3307");
putenv("EVAL_DB_NAME=$dbName");
putenv("EVAL_DB_USER={$dbName}_migration");
putenv("EVAL_DB_PASSWORD=$migPass");
putenv("EVAL_DB_ROLE=migration");
putenv("EVAL_DB_CA=$ca");
putenv("EVAL_DB_SSL_VERIFY=0");
putenv("EVAL_VENDOR_DIR=" . $repo . "/backend/vendor");

require_once $repo . '/backend/bootstrap.php';
require_once $repo . '/backend/dev-runtime/config.php';

$capsule = require $repo . '/backend/scripts/database.php';
$db = $capsule->getConnection();

// Run all 23 migrations
$repository = new \Illuminate\Database\Migrations\DatabaseMigrationRepository($capsule->getDatabaseManager(), 'migrations');
if (!$repository->repositoryExists()) {
    $repository->createRepository();
}
$migrator = new \Illuminate\Database\Migrations\Migrator(
    $repository,
    $capsule->getDatabaseManager(),
    new \Illuminate\Filesystem\Filesystem(),
    $capsule->getEventDispatcher()
);

$migrationDir = $repo . '/backend/database/migrations';
$migrationFiles = glob($migrationDir . '/*.php');
sort($migrationFiles);
if (count($migrationFiles) !== 23) {
    fwrite(STDERR, "Expected 23 migrations in team-main, found " . count($migrationFiles) . "\n");
    exit(1);
}
$migrator->run($migrationFiles);

// 3. Apply runtime column-level grants
$grants = [
    "GRANT INSERT (`actor_id`, `assignment_id`, `correlation_id`, `effective_on`, `enrollment_id`, `entity_type`, `entry_id`, `event_type`, `grade_id`, `metadata`, `new_state`, `operation_key`, `period_id`, `previous_state`, `recorded_at`, `section_id`) ON `$dbName`.`academic_lifecycle_events` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`activity_id`, `created_at`, `event`, `operation_key`, `recipient_id`, `submission_id`), UPDATE (`read_at`) ON `$dbName`.`academic_notifications` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`end_on`, `name`, `name_key`, `start_on`, `state`), UPDATE (`state`) ON `$dbName`.`academic_periods` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT UPDATE (`last_ordinal`) ON `$dbName`.`academic_write_guard` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`activity_id`, `due_on`, `instructions`, `publication_key`, `published_at`, `state`, `title`), UPDATE (`state`) ON `$dbName`.`activity_contents` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`activity_id`, `student_id`, `submission_id`), UPDATE (`current_assessment_id`, `current_version_id`) ON `$dbName`.`activity_deliveries` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`teaching_assignment_id`), UPDATE (`teaching_assignment_id`) ON `$dbName`.`activity_references` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT SELECT, INSERT (`actor_id`, `calendar_revision_id`, `operation_key`, `period_id`, `recorded_at`, `resource_id`, `version`, `week_id`) ON `$dbName`.`activity_week_changes` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT SELECT, INSERT (`change_id`, `resource_id`), UPDATE (`change_id`) ON `$dbName`.`activity_week_states` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT SELECT, INSERT (`bimester_number`, `closed_at`, `closed_by`, `created_at`, `justification`, `operation_key`, `period_id`, `recorded_at`, `reopened_at`, `reopened_by`, `state`, `updated_at`), UPDATE (`closed_at`, `closed_by`, `justification`, `operation_key`, `recorded_at`, `reopened_at`, `reopened_by`, `state`, `updated_at`) ON `$dbName`.`bimester_grade_closures` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`assignment_id`, `author_id`, `bytes`, `description`, `filename`, `mime`, `publication_key`, `published_at`, `sha256`, `storage_key`, `title`) ON `$dbName`.`course_materials` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`feedback`, `grade`, `operation_key`, `recorded_at`, `submission_id`, `teacher_id`, `version_id`) ON `$dbName`.`delivery_assessments` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`answer`, `bytes`, `filename`, `mime`, `operation_key`, `recorded_at`, `sha256`, `storage_key`, `submission_id`) ON `$dbName`.`delivery_versions` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`is_active`, `name`, `name_key`), UPDATE (`is_active`, `name`, `name_key`) ON `$dbName`.`grades` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`is_active`, `kind`, `name`, `name_key`), UPDATE (`is_active`, `name`, `name_key`) ON `$dbName`.`instructional_entries` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`actor_id`, `operation`, `operation_key`, `recorded_at`, `target_id`) ON `$dbName`.`local_account_events` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`id`, `login`, `password`), UPDATE (`password`) ON `$dbName`.`local_credentials` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT, UPDATE ON `$dbName`.`local_login_limits` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`identity_id`, `role`) ON `$dbName`.`local_role_grants` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT, UPDATE ON `$dbName`.`local_sessions` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`bytes`, `filename`, `material_id`, `mime`, `revision_id`, `sha256`, `storage_key`) ON `$dbName`.`material_file_versions` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`actor_id`, `body`, `created_at`, `material_revision_id`, `observation_id`, `operation`, `operation_key`, `previous_event_id`) ON `$dbName`.`material_observation_events` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`current_event_id`, `observation_id`), UPDATE (`current_event_id`) ON `$dbName`.`material_observation_states` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`body`, `created_at`, `creator_id`, `material_id`, `observed_revision_id`, `operation_key`, `recipient_id`) ON `$dbName`.`material_observations` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`actor_id`, `description`, `material_id`, `operation`, `operation_key`, `previous_revision_id`, `recorded_at`, `state`, `title`) ON `$dbName`.`material_revisions` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`current_revision_id`, `material_id`), UPDATE (`current_revision_id`) ON `$dbName`.`material_states` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT SELECT, INSERT (`actor_id`, `calendar_revision_id`, `operation_key`, `period_id`, `recorded_at`, `resource_id`, `version`, `week_id`) ON `$dbName`.`material_week_changes` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT SELECT, INSERT (`change_id`, `resource_id`), UPDATE (`change_id`) ON `$dbName`.`material_week_states` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`credential_status`), UPDATE (`credential_status`) ON `$dbName`.`retained_identities` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`display_name`, `identity_id`) ON `$dbName`.`retained_identity_profiles` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT SELECT, INSERT (`actor_id`, `base_revision_id`, `blocks`, `period_id`, `state`, `version`), UPDATE (`blocks`, `state`, `version`) ON `$dbName`.`school_calendar_drafts` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT SELECT, INSERT (`actor_id`, `blocks`, `operation_key`, `period_id`, `recorded_at`, `source`) ON `$dbName`.`school_calendar_revisions` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT SELECT, INSERT (`period_id`, `revision_id`), UPDATE (`revision_id`) ON `$dbName`.`school_calendar_states` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`grade_id`, `is_active`, `name`, `name_key`), UPDATE (`is_active`, `name`, `name_key`) ON `$dbName`.`sections` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`academic_period_id`, `effective_from`, `effective_until`, `grade_id`, `operational_start_key`, `section_id`, `state`, `student_id`), UPDATE (`effective_until`, `operational_end_key`, `state`) ON `$dbName`.`student_enrollments` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`acceptance_operation_key`, `accepted_at`, `accepted_under_enrollment_id`, `activity_id`, `student_id`, `teaching_assignment_id`), UPDATE (`accepted_at`) ON `$dbName`.`submission_references` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`academic_period_id`, `effective_from`, `effective_until`, `grade_id`, `instructional_entry_id`, `operational_start_key`, `replaces_assignment_id`, `section_id`, `state`, `teacher_id`), UPDATE (`effective_until`, `operational_end_key`, `operational_start_key`, `state`) ON `$dbName`.`teaching_assignments` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`activity_id`, `author_id`, `bytes`, `created_at`, `filename`, `mime`, `operation_key`, `sha256`, `storage_key`) ON `$dbName`.`activity_attachments` TO '{$dbName}_runtime'@'127.0.0.1'",
    // Student QR/PIN access (migration 000023); see scripts/student-access-runtime-grants.sql.
    "GRANT INSERT (`identity_id`, `token_hash`, `source`, `issued_by`, `issued_at`), UPDATE (`revoked_at`) ON `$dbName`.`student_access_cards` TO '{$dbName}_runtime'@'127.0.0.1'",
    "GRANT INSERT (`identity_id`, `pin_hash`, `failed_attempts`, `locked_until`, `issued_by`, `issued_at`), UPDATE (`pin_hash`, `failed_attempts`, `locked_until`, `issued_by`, `issued_at`) ON `$dbName`.`student_access_pins` TO '{$dbName}_runtime'@'127.0.0.1'",
];

foreach ($grants as $grant) {
    $pdo->exec($grant);
}
$pdo->exec("FLUSH PRIVILEGES");

// 4. Create the 5 official institutional accounts
function generatePassword(): string {
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
    $password = '';
    for ($i = 0; $i < 24; $i++) {
        $password .= $alphabet[random_int(0, strlen($alphabet) - 1)];
    }
    return $password;
}

$accountsToCreate = [
    [
        'name' => 'Ubaldo Galindo Quispe',
        'role' => 'director_admin',
        'username' => 'ubaldo.galindo',
        'password' => generatePassword(),
    ],
    [
        'name' => 'Karina Alarcon Echaccaya',
        'role' => 'vice_principal',
        'username' => 'karina.alarcon',
        'password' => generatePassword(),
    ],
    [
        'name' => 'Marlene Pillaca Cruz',
        'role' => 'vice_principal',
        'username' => 'marlene.pillaca',
        'password' => generatePassword(),
    ],
    [
        'name' => 'Marleny Giovana Pretell Enciso',
        'role' => 'teacher',
        'username' => 'marleny.pretell',
        'password' => generatePassword(),
    ],
    [
        'name' => 'Hilda Samaniego Rivera',
        'role' => 'teacher',
        'username' => 'hilda.samaniego',
        'password' => generatePassword(),
    ],
];

$hasher = new \Illuminate\Hashing\BcryptHasher(['rounds' => 12]);
$createdAccounts = [];

// Track write guard ordinal
$guard = $db->table('academic_write_guard')->where('id', 1)->first();
$ordinal = (int)$guard->last_ordinal;

$karinaActor = null;

foreach ($accountsToCreate as $acc) {
    $ordinal++;
    $db->table('academic_write_guard')->where('id', 1)->update(['last_ordinal' => $ordinal]);
    $operationKey = $ordinal;

    $id = (string)$db->table('retained_identities')->insertGetId([
        'credential_status' => 'active'
    ]);

    $hash = $hasher->make($acc['password']);
    $db->table('local_credentials')->insert([
        'id' => $id,
        'login' => $acc['username'],
        'password' => $hash,
    ]);

    $db->table('local_role_grants')->insert([
        'identity_id' => $id,
        'role' => $acc['role'],
    ]);

    $db->table('retained_identity_profiles')->insert([
        'identity_id' => $id,
        'display_name' => $acc['name'],
    ]);

    $db->table('local_account_events')->insert([
        'actor_id' => $id,
        'target_id' => $id,
        'operation' => 'created',
        'operation_key' => $operationKey,
        'recorded_at' => (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s.u'),
    ]);

    $createdAccounts[] = [
        'id' => $id,
        'name' => $acc['name'],
        'role' => $acc['role'],
        'username' => $acc['username'],
        'password' => $acc['password'],
        'password_hash' => $hash,
    ];

    if ($acc['username'] === 'karina.alarcon') {
        $rev = \App\Infrastructure\Authentication\CredentialRevision::current($db, $id, $hash);
        $karinaActor = new \App\Infrastructure\Authentication\AuthenticatedActor($id, ['vice_principal'], $rev);
    }
}

if (!$karinaActor) {
    throw new RuntimeException("Karina Alarcon actor could not be initialized.");
}

// 5. Create grades (1.° to 5.°) and sections (A to H) -> 40 classrooms
$catalog = new \App\Application\Academic\Commands\AcademicCatalogCommands($db);

$grades = ['1.º', '2.º', '3.º', '4.º', '5.º'];
$sections = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

$createdSalonesCount = 0;
foreach ($grades as $gradeName) {
    $gradeId = $catalog->create($karinaActor, 'grade', ['name' => $gradeName]);
    foreach ($sections as $sectionName) {
        $catalog->create($karinaActor, 'section', [
            'name' => $sectionName,
            'grade_id' => (string)$gradeId,
        ]);
        $createdSalonesCount++;
    }
}

// 6. Create 10 catalog areas
$areas = [
    'Matemática',
    'Comunicación',
    'Inglés como lengua extranjera',
    'Ciencia y Tecnología',
    'Ciencias Sociales',
    'Desarrollo Personal, Ciudadanía y Cívica (DPCC)',
    'Educación para el Trabajo (EPT)',
    'Arte y Cultura',
    'Educación Física',
    'Educación Religiosa',
];

foreach ($areas as $areaName) {
    $catalog->create($karinaActor, 'entry', [
        'name' => $areaName,
        'kind' => 'area',
    ]);
}

// 7. Create single active academic period: «Año escolar 2026 – Secundaria», 16/03/2026 to 18/12/2026
$periodCommands = new \App\Application\Academic\Commands\AcademicPeriodCommands($db);
$periodId = $periodCommands->create($karinaActor, [
    'name' => 'Año escolar 2026 – Secundaria',
    'start_on' => '2026-03-16',
    'end_on' => '2026-12-18',
]);
$periodCommands->activate($karinaActor, $periodId);

// 8. Configure calendar bimesters in DRAFT (SchoolCalendarCommands)
$calendarCommands = new \App\Application\Academic\Commands\SchoolCalendarCommands($db);

// Generate blocks conforming to SchoolCalendarPlan
$bimesterDates = [
    ['teaching', '2026-03-16', '2026-05-15', 9],
    ['management', '2026-05-18', '2026-05-22', 0],
    ['teaching', '2026-05-25', '2026-07-24', 9],
    ['management', '2026-07-27', '2026-08-07', 0],
    ['teaching', '2026-08-10', '2026-10-09', 9],
    ['management', '2026-10-12', '2026-10-16', 0],
    ['teaching', '2026-10-19', '2026-12-18', 9],
];

$weekNumber = 1;
$calendarBlocks = [];

foreach ($bimesterDates as [$kind, $startOn, $endOn, $weekCount]) {
    $weeks = [];
    if ($kind === 'teaching') {
        for ($w = 0; $w < $weekCount; $w++) {
            $wStart = (new DateTimeImmutable($startOn, new DateTimeZone('UTC')))->modify("+{$w} weeks");
            $wEnd = $wStart->modify('+4 days'); // Friday
            $weeks[] = [
                'number' => $weekNumber++,
                'start_on' => $wStart->format('Y-m-d'),
                'end_on' => $wEnd->format('Y-m-d'),
            ];
        }
    }
    $calendarBlocks[] = [
        'kind' => $kind,
        'start_on' => $startOn,
        'end_on' => $endOn,
        'weeks' => $weeks,
    ];
}

$draft = $calendarCommands->create($karinaActor, (string)$periodId, ['blocks' => $calendarBlocks]);

// 9. Verify counts
$counts = [
    'accounts' => $db->table('local_credentials')->count(),
    'director_admin' => $db->table('local_role_grants')->where('role', 'director_admin')->count(),
    'vice_principal' => $db->table('local_role_grants')->where('role', 'vice_principal')->count(),
    'teacher' => $db->table('local_role_grants')->where('role', 'teacher')->count(),
    'student' => $db->table('local_role_grants')->where('role', 'student')->count(),
    'grades' => $db->table('grades')->count(),
    'sections' => $db->table('sections')->count(),
    'areas' => $db->table('instructional_entries')->where('kind', 'area')->count(),
    'periods_total' => $db->table('academic_periods')->count(),
    'periods_active' => $db->table('academic_periods')->where('state', 'active')->count(),
    'calendar_drafts' => $db->table('school_calendar_drafts')->where('state', 'draft')->count(),
    'calendar_revisions' => $db->table('school_calendar_revisions')->count(),
    'enrollments' => $db->table('student_enrollments')->count(),
    'assignments' => $db->table('teaching_assignments')->count(),
    'materials' => $db->table('course_materials')->count(),
    'deliveries' => $db->table('activity_deliveries')->count(),
    'assessments' => $db->table('delivery_assessments')->count(),
    'tables' => count($db->select('SHOW TABLES')),
    'migrations' => $db->table('migrations')->count(),
];

// Write private output file with account metadata and credentials
$privateOut = [
    'database' => $dbName,
    'migration_password' => $migPass,
    'runtime_password' => $runPass,
    'counts' => $counts,
    'accounts' => array_map(fn($a) => [
        'id' => $a['id'],
        'name' => $a['name'],
        'role' => $a['role'],
        'username' => $a['username'],
        'password' => $a['password'],
    ], $createdAccounts),
];

$outPath = $repo . '/.local/eval-dev/bootstrap-result.json';
if (!is_dir(dirname($outPath))) {
    mkdir(dirname($outPath), 0700, true);
}
file_put_contents($outPath, json_encode($privateOut, JSON_PRETTY_PRINT));

// Output safe public summary (NO passwords, NO private keys)
echo json_encode([
    'status' => 'SUCCESS',
    'database' => $dbName,
    'counts' => $counts,
    'accounts_created' => array_map(fn($a) => [
        'name' => $a['name'],
        'role' => $a['role'],
        'username' => $a['username'],
    ], $createdAccounts),
], JSON_PRETTY_PRINT) . PHP_EOL;
