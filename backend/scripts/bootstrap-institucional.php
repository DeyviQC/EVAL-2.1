<?php

declare(strict_types=1);
use App\Application\Academic\Commands\AcademicCatalogCommands;
use App\Application\Academic\Commands\AcademicPeriodCommands;
use App\Application\Academic\Commands\SchoolCalendarCommands;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Authentication\CredentialRevision;
use Illuminate\Database\Migrations\DatabaseMigrationRepository;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Filesystem\Filesystem;
use Illuminate\Hashing\BcryptHasher;

/**
 * EVAL - Institutional Clean Bootstrap Script
 * I.E. Nuestra Señora de las Mercedes
 *
 * Provisions 'eval_institucional' with 23 migrations, 5 institutional accounts,
 * 40 classrooms (1.° to 5.°, A to H), 10 catalog areas, and 1 active period
 * with 4 bimesters in draft.
 */
$repo = dirname(dirname(__DIR__));
$fallbackRoot = dirname(dirname($repo)).'/mercedeseval/.local/runtime';
$ownedRoot = is_dir($repo.'/.local/runtime') ? ($repo.'/.local/runtime') : $fallbackRoot;
$ca = $ownedRoot.'/tls/ca.pem';

if (! is_file($ca)) {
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
if (! in_array('eval_dev', $databases, true)) {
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
$pdo->exec('FLUSH PRIVILEGES');

// 2. Set environment for migration
putenv('EVAL_UNIT=Dev');
putenv('EVAL_DB_HOST=127.0.0.1');
putenv('EVAL_DB_PORT=3307');
putenv("EVAL_DB_NAME=$dbName");
putenv("EVAL_DB_USER={$dbName}_migration");
putenv("EVAL_DB_PASSWORD=$migPass");
putenv('EVAL_DB_ROLE=migration');
putenv("EVAL_DB_CA=$ca");
putenv('EVAL_DB_SSL_VERIFY=0');
putenv('EVAL_VENDOR_DIR='.$repo.'/backend/vendor');

require_once $repo.'/backend/bootstrap.php';
require_once $repo.'/backend/dev-runtime/config.php';

$capsule = require $repo.'/backend/scripts/database.php';
$db = $capsule->getConnection();

// Run all 23 migrations
$repository = new DatabaseMigrationRepository($capsule->getDatabaseManager(), 'migrations');
if (! $repository->repositoryExists()) {
    $repository->createRepository();
}
$migrator = new Migrator(
    $repository,
    $capsule->getDatabaseManager(),
    new Filesystem,
    $capsule->getEventDispatcher()
);

$migrationDir = $repo.'/backend/database/migrations';
$migrationFiles = glob($migrationDir.'/*.php');
sort($migrationFiles);
if (count($migrationFiles) !== 23) {
    fwrite(STDERR, 'Expected 23 migrations in team-main, found '.count($migrationFiles)."\n");
    exit(1);
}
$migrator->run($migrationFiles);

// 3. Apply runtime column-level grants
require_once __DIR__.'/runtime-grants.php';
$grants = evalRuntimeGrants($dbName, "'{$dbName}_runtime'@'127.0.0.1'");

foreach ($grants as $grant) {
    $pdo->exec($grant);
}
$pdo->exec('FLUSH PRIVILEGES');

// 4. Create the 5 official institutional accounts
function generatePassword(): string
{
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

$hasher = new BcryptHasher(['rounds' => 12]);
$createdAccounts = [];

// Track write guard ordinal
$guard = $db->table('academic_write_guard')->where('id', 1)->first();
$ordinal = (int) $guard->last_ordinal;

$karinaActor = null;

foreach ($accountsToCreate as $acc) {
    $ordinal++;
    $db->table('academic_write_guard')->where('id', 1)->update(['last_ordinal' => $ordinal]);
    $operationKey = $ordinal;

    $id = (string) $db->table('retained_identities')->insertGetId([
        'credential_status' => 'active',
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
        $rev = CredentialRevision::current($db, $id, $hash);
        $karinaActor = new AuthenticatedActor($id, ['vice_principal'], $rev);
    }
}

if (! $karinaActor) {
    throw new RuntimeException('Karina Alarcon actor could not be initialized.');
}

// 5. Create grades (1.° to 5.°) and sections (A to H) -> 40 classrooms
$catalog = new AcademicCatalogCommands($db);

$grades = ['1.º', '2.º', '3.º', '4.º', '5.º'];
$sections = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

$createdSalonesCount = 0;
foreach ($grades as $gradeName) {
    $gradeId = $catalog->create($karinaActor, 'grade', ['name' => $gradeName]);
    foreach ($sections as $sectionName) {
        $catalog->create($karinaActor, 'section', [
            'name' => $sectionName,
            'grade_id' => (string) $gradeId,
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
$periodCommands = new AcademicPeriodCommands($db);
$periodId = $periodCommands->create($karinaActor, [
    'name' => 'Año escolar 2026 – Secundaria',
    'start_on' => '2026-03-16',
    'end_on' => '2026-12-18',
]);
$periodCommands->activate($karinaActor, $periodId);

// 8. Configure calendar bimesters in DRAFT (SchoolCalendarCommands)
$calendarCommands = new SchoolCalendarCommands($db);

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

$draft = $calendarCommands->create($karinaActor, (string) $periodId, ['blocks' => $calendarBlocks]);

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
    'accounts' => array_map(fn ($a) => [
        'id' => $a['id'],
        'name' => $a['name'],
        'role' => $a['role'],
        'username' => $a['username'],
        'password' => $a['password'],
    ], $createdAccounts),
];

$outPath = $repo.'/.local/eval-dev/bootstrap-result.json';
if (! is_dir(dirname($outPath))) {
    mkdir(dirname($outPath), 0700, true);
}
file_put_contents($outPath, json_encode($privateOut, JSON_PRETTY_PRINT));

// Output safe public summary (NO passwords, NO private keys)
echo json_encode([
    'status' => 'SUCCESS',
    'database' => $dbName,
    'counts' => $counts,
    'accounts_created' => array_map(fn ($a) => [
        'name' => $a['name'],
        'role' => $a['role'],
        'username' => $a['username'],
    ], $createdAccounts),
], JSON_PRETTY_PRINT).PHP_EOL;
