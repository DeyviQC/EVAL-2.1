<?php

declare(strict_types=1);
/**
 * Permission matrix verification (tests/permissions/matrix.php).
 *
 * 1. Coverage (no database): every route pattern found in routes/academic.php and
 *    app/Http/Controllers must be matched by the sample path of a matrix row or an excluded entry.
 *    `--coverage-only` stops here.
 * 2. Probes: every row is called through the real session and routes/academic.php composition as
 *    director_admin, vice_principal, teacher, student and an anonymous visitor. "Denied" is
 *    401/403/404; anything else is "allowed". Any difference from the matrix fails.
 *
 * Writes that a role is allowed to make are forced to roll back: probe triggers make the academic
 * write guard and the student access tables refuse every change while the probes run. The small
 * reusable fixture (assignment, enrollment, material, activity, delivery, observation, calendar) is
 * created through domain commands before the triggers and is reused on later runs.
 *
 * Disposable or local development databases only (EVAL_UNIT=Dev, migration role); never
 * eval_institucional.
 */
const PM_ROLES = ['director_admin', 'vice_principal', 'teacher', 'student'];
const PM_LOGINS = ['director_admin' => 'director', 'vice_principal' => 'subdirector', 'teacher' => 'docente', 'student' => 'estudiante'];
const PM_PDF = "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n";

/** Static sample path of a row: placeholders become a positive ID, the query string is dropped. */
function pmSamplePath(string $path): string
{
    return (string) parse_url(preg_replace('/\{[a-z_]+\}/', '1', $path), PHP_URL_PATH);
}

/** @return list<array{pattern:string,file:string}> route patterns that no row sample path matches */
function pmUncovered(array $matrix, string $backend): array
{
    $sources = [$backend.'/routes/academic.php'];
    $files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($backend.'/app/Http/Controllers', FilesystemIterator::SKIP_DOTS));
    foreach ($files as $file) {
        if ($file->getExtension() === 'php') {
            $sources[] = $file->getPathname();
        }
    }
    sort($sources);
    $samples = [];
    foreach (array_merge($matrix['rows'], $matrix['excluded']) as $row) {
        $samples[] = pmSamplePath($row['path']);
    }
    $samples = array_values(array_unique($samples));
    $uncovered = [];
    foreach ($sources as $source) {
        $code = (string) file_get_contents($source);
        $relative = str_replace('\\', '/', substr($source, strlen($backend) + 1));
        $patterns = [];
        preg_match_all("/'(#\\^\\/[^']*#[A-Za-z]*)'/", $code, $regexes);
        foreach ($regexes[1] as $regex) {
            $patterns[$regex] = static fn (string $sample): bool => @preg_match($regex, $sample) === 1;
        }
        preg_match_all("/'(\\/[a-z][a-z0-9\\/_-]*)'/", $code, $literals);
        foreach ($literals[1] as $literal) {
            $patterns[$literal] = str_ends_with($literal, '/')
                ? static fn (string $sample): bool => str_starts_with($sample, $literal)
                : static fn (string $sample): bool => $sample === $literal;
        }
        foreach ($patterns as $pattern => $matches) {
            $covered = false;
            foreach ($samples as $sample) {
                if ($matches($sample)) {
                    $covered = true;
                    break;
                }
            }
            if (! $covered) {
                $uncovered[] = ['pattern' => (string) $pattern, 'file' => $relative];
            }
        }
    }

    return $uncovered;
}

/** Replaces {placeholders} in strings (recursively); unknown or null values are collected in $missing. */
function pmResolve(mixed $value, array $vars, array &$missing): mixed
{
    if (is_array($value)) {
        $resolved = [];
        foreach ($value as $key => $item) {
            $resolved[$key] = pmResolve($item, $vars, $missing);
        }

        return $resolved;
    }
    if (! is_string($value)) {
        return $value;
    }

    return preg_replace_callback('/\{([a-z_]+)\}/', static function (array $m) use ($vars, &$missing): string {
        if (! isset($vars[$m[1]])) {
            $missing[] = $m[1];

            return '0';
        }

        return (string) $vars[$m[1]];
    }, $value);
}

function pmFail(string $message): never
{
    fwrite(STDERR, 'Permission matrix verification failed: '.$message.PHP_EOL);
    exit(2);
}

$backend = dirname(__DIR__);
$matrixFile = getenv('EVAL_PERMISSION_MATRIX') ?: $backend.'/tests/permissions/matrix.php';
$matrix = require $matrixFile;
if (! is_array($matrix) || ! is_array($matrix['rows'] ?? null) || ! is_array($matrix['excluded'] ?? null)) {
    pmFail('matrix file must return rows and excluded');
}
foreach ($matrix['rows'] as $index => $row) {
    if (! is_string($row['method'] ?? null) || ! is_string($row['path'] ?? null) || ! is_array($row['allowed'] ?? null)
        || array_diff($row['allowed'], PM_ROLES) !== []) {
        pmFail('invalid matrix row '.$index);
    }
}
$uncovered = pmUncovered($matrix, $backend);
foreach ($uncovered as $item) {
    fwrite(STDERR, 'Route without a matrix row: '.$item['pattern'].' ('.$item['file'].')'.PHP_EOL);
}
if (in_array('--coverage-only', $argv ?? [], true)) {
    echo json_encode(['passed' => $uncovered === [], 'checks' => count($matrix['rows']), 'uncovered' => $uncovered], JSON_UNESCAPED_SLASHES).PHP_EOL;
    exit($uncovered === [] ? 0 : 2);
}

require __DIR__.'/config.php';
if (! evalDevBinding(getenv()) || getenv('EVAL_DB_ROLE') !== 'migration' || (getenv('EVAL_DB_NAME') ?: 'eval_dev') === 'eval_institucional') {
    pmFail('requires a Dev binding with the migration role on a non-institutional database');
}
if (! getenv('EVAL_MATERIAL_ROOT')) {
    putenv('EVAL_MATERIAL_ROOT='.dirname($backend).'/.local/eval-dev/materials');
}
$materialRoot = (string) getenv('EVAL_MATERIAL_ROOT');
$deliveryRoot = dirname($materialRoot).DIRECTORY_SEPARATOR.'deliveries';
if (! is_dir($materialRoot) || ! is_dir($deliveryRoot)) {
    pmFail('material and delivery storage directories are missing');
}
require $backend.'/bootstrap.php';

use App\Application\Academic\Commands\AcademicCatalogCommands;
use App\Application\Academic\Commands\ActivityDelivery;
use App\Application\Academic\Commands\CourseMaterials;
use App\Application\Academic\Commands\EnrollmentCommands;
use App\Application\Academic\Commands\MaterialObservations;
use App\Application\Academic\Commands\SchoolCalendarCommands;
use App\Application\Academic\Commands\TeachingAssignmentCommands;
use App\Http\Controllers\Academic\FoundationController;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Authentication\CredentialRevision;
use App\Infrastructure\Authentication\LocalSessionAuthentication;
use App\Infrastructure\Persistence\Academic\LocalIdentityLabels;
use App\Infrastructure\Persistence\Academic\LocalMaterialStorage;
use App\Infrastructure\Persistence\Academic\PersistedAcademicReferences;
use Illuminate\Database\Capsule\Manager;
use Illuminate\Encryption\Encrypter;
use Illuminate\Hashing\BcryptHasher;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\Request;

$db = Manager::connection();
$triggers = [];
$temporary = [];
$exitCode = 0;
$pdfFile = static function () use ($materialRoot, &$temporary): string {
    $path = tempnam(dirname($materialRoot), 'permission-matrix-');
    file_put_contents($path, PM_PDF);
    $temporary[] = $path;

    return $path;
};

try {
    // Actors (CI fixture accounts from ci-prepare.php).
    $actors = [];
    foreach (PM_LOGINS as $role => $login) {
        $row = $db->table('local_credentials')->where('login', $login)->first();
        if (! $row) {
            throw new RuntimeException('fixture account '.$login.' is missing; run ci-prepare.php');
        }
        $actors[$role] = new AuthenticatedActor((string) $row->id, $db->table('local_role_grants')->where('identity_id', $row->id)->pluck('role')->all(),
            CredentialRevision::current($db, (string) $row->id, $row->password));
    }
    $vice = $actors['vice_principal'];
    $teacher = $actors['teacher'];
    $student = $actors['student'];
    $suffix = bin2hex(random_bytes(4));
    $today = (new DateTimeImmutable('now', new DateTimeZone('America/Lima')))->format('Y-m-d');

    // Minimal reusable fixture, created through domain commands and found again by name.
    $catalog = new AcademicCatalogCommands($db);
    $period = $db->table('academic_periods')->where('state', 'active')->orderBy('id')->first();
    if (! $period) {
        throw new RuntimeException('no active academic period; run ci-prepare.php');
    }
    $periodId = (string) $period->id;
    $enrollment = $db->table('student_enrollments')->where('student_id', $student->identityId)->where('academic_period_id', $periodId)
        ->where('state', 'active')->orderBy('id')->first();
    if ($enrollment) {
        $gradeId = (string) $enrollment->grade_id;
        $sectionId = (string) $enrollment->section_id;
        $enrollmentId = (string) $enrollment->id;
    } else {
        $gradeId = (string) ($db->table('grades')->where('name', '2.º')->value('id') ?? $catalog->create($vice, 'grade', ['name' => 'Permission matrix grade']));
        $sectionId = (string) ($db->table('sections')->where('grade_id', $gradeId)->where('name', 'B')->value('id')
            ?? $catalog->create($vice, 'section', ['name' => 'B', 'grade_id' => $gradeId]));
        $enrollmentId = (string) (new EnrollmentCommands($db))->create($vice, ['student_id' => $student->identityId,
            'academic_period_id' => $periodId, 'grade_id' => $gradeId, 'section_id' => $sectionId, 'effective_from' => $today]);
    }
    $assignment = $db->table('teaching_assignments')->where('teacher_id', $teacher->identityId)->where('academic_period_id', $periodId)
        ->where('grade_id', $gradeId)->where('section_id', $sectionId)->where('state', 'active')->orderBy('id')->first();
    if ($assignment) {
        $assignmentId = (string) $assignment->id;
        $entryId = (string) $assignment->instructional_entry_id;
    } else {
        $entryId = (string) ($db->table('instructional_entries')->where('name', 'Matemática')->where('kind', 'subject')->value('id')
            ?? $catalog->create($vice, 'entry', ['name' => 'Permission matrix entry', 'kind' => 'subject']));
        $assignments = new TeachingAssignmentCommands($db);
        $assignmentId = (string) $assignments->create($vice, ['teacher_id' => $teacher->identityId, 'academic_period_id' => $periodId,
            'instructional_entry_id' => $entryId, 'grade_id' => $gradeId, 'section_id' => $sectionId,
            'effective_from' => $today, 'effective_until' => (string) $period->end_on]);
        $assignments->activate($vice, $assignmentId);
    }
    $materialStorage = new LocalMaterialStorage($materialRoot);
    $materialId = $db->table('course_materials')->where('assignment_id', $assignmentId)->where('title', 'Permission matrix material')->value('id')
        ?? (new CourseMaterials($db, $materialStorage))->publish($teacher, $assignmentId,
            ['title' => 'Permission matrix material', 'description' => null], $pdfFile(), 'permission-matrix.pdf');
    $delivery = new ActivityDelivery($db, new LocalMaterialStorage($deliveryRoot), $materialStorage);
    $activityId = $db->table('activity_references as r')->join('activity_contents as c', 'c.activity_id', '=', 'r.id')
        ->where('r.teaching_assignment_id', $assignmentId)->where('c.title', 'Permission matrix activity')->value('r.id')
        ?? $delivery->write($teacher, 'publish', $assignmentId, ['title' => 'Permission matrix activity', 'instructions' => 'Permission matrix fixture.', 'due_on' => $today])['id'];
    $attachmentId = null;
    if ($db->getSchemaBuilder()->hasTable('activity_attachments')) {
        $attachmentId = $db->table('activity_attachments')->where('activity_id', $activityId)->orderBy('id')->value('id');
        if ($attachmentId === null) {
            $delivery->addAttachment($teacher, (string) $activityId, $pdfFile(), 'permission-matrix.pdf');
            $attachmentId = $db->table('activity_attachments')->where('activity_id', $activityId)->orderBy('id')->value('id');
        }
    }
    $deliveryId = $db->table('activity_deliveries')->where('student_id', $student->identityId)->where('activity_id', $activityId)->value('submission_id');
    if ($deliveryId === null) {
        $delivery->write($student, 'submit', (string) $activityId, ['answer' => 'Permission matrix fixture delivery']);
        $deliveryId = $db->table('activity_deliveries')->where('student_id', $student->identityId)->where('activity_id', $activityId)->value('submission_id');
    }
    $versionId = $db->table('delivery_versions')->where('submission_id', $deliveryId)->max('id');
    $observationId = $db->table('material_observations')->where('material_id', $materialId)->orderBy('id')->value('id');
    if ($observationId === null) {
        (new MaterialObservations($db, $materialStorage))->execute($vice, (string) $materialId, 'observe',
            ['expected_revision_id' => null, 'body' => 'Permission matrix fixture observation']);
        $observationId = $db->table('material_observations')->where('material_id', $materialId)->orderBy('id')->value('id');
    }
    $calendar = new SchoolCalendarCommands($db);
    $blocks = (static function (string $start, string $end): array {
        // Four teaching bimesters with one week each, inside the period.
        $from = new DateTimeImmutable($start);
        $span = max(28, (int) $from->diff(new DateTimeImmutable($end))->days + 1);
        $quarter = intdiv($span, 4);
        $blocks = [];
        for ($i = 0; $i < 4; $i++) {
            $blockStart = $from->modify('+'.($i * $quarter).' days');
            $blockEnd = $i === 3 ? new DateTimeImmutable($end) : $blockStart->modify('+'.($quarter - 1).' days');
            $blocks[] = ['kind' => 'teaching', 'start_on' => $blockStart->format('Y-m-d'), 'end_on' => $blockEnd->format('Y-m-d'),
                'weeks' => [['number' => $i + 1, 'start_on' => $blockStart->format('Y-m-d'), 'end_on' => $blockStart->modify('+4 days')->format('Y-m-d')]]];
        }

        return $blocks;
    })((string) $period->start_on, (string) $period->end_on);
    $revisionId = $db->table('school_calendar_states')->where('period_id', $periodId)->value('revision_id');
    if ($revisionId === null) {
        $draft = $calendar->create($vice, $periodId, ['blocks' => $blocks]);
        $calendar->publish($vice, $draft['id'], ['expected_version' => 1, 'source' => 'Permission matrix fixture', 'confirmed' => true]);
        $revisionId = $db->table('school_calendar_states')->where('period_id', $periodId)->value('revision_id');
    }
    $draftId = $db->table('school_calendar_drafts')->where('period_id', $periodId)->orderByDesc('id')->value('id')
        ?? $calendar->create($vice, $periodId, ['blocks' => $blocks])['id'];
    $ids = ['period' => $periodId, 'period_end' => (string) $period->end_on, 'grade' => $gradeId, 'section' => $sectionId, 'entry' => $entryId,
        'enrollment' => $enrollmentId, 'assignment' => $assignmentId, 'material' => $materialId, 'activity' => $activityId,
        'attachment' => $attachmentId, 'delivery' => $deliveryId, 'version' => $versionId, 'observation' => $observationId,
        'draft' => $draftId, 'revision' => $revisionId, 'student' => $student->identityId, 'teacher' => $teacher->identityId,
        'today' => $today, 'suffix' => $suffix];
    $notifications = [];
    foreach (PM_ROLES as $role) {
        $notifications[$role] = $db->table('academic_notifications')->where('recipient_id', $actors[$role]->identityId)->max('id');
    }

    // Sessions through the real authentication and route composition.
    $hasher = new BcryptHasher(['rounds' => 4]);
    $authentication = new LocalSessionAuthentication($db, new Encrypter(random_bytes(32), 'AES-256-CBC'), 'https://eval.test', 30, 5, 60, $hasher);
    $compose = require $backend.'/routes/academic.php';
    $app = $compose($authentication, new FoundationController($db,
        new PersistedAcademicReferences($db), new LocalIdentityLabels($db)));
    $client = static function () use ($app, $pdfFile): Closure {
        $state = new stdClass;
        $state->cookie = null;
        $state->csrf = null;

        return static function (string $method, string $path, array $query = [], ?array $json = null, ?array $multipart = null) use ($app, $state, $pdfFile): array {
            $uri = 'https://eval.test'.$path.($query === [] ? '' : '?'.http_build_query($query));
            $cookies = $state->cookie === null ? [] : [LocalSessionAuthentication::COOKIE => $state->cookie];
            $server = ['HTTP_ORIGIN' => 'https://eval.test', 'HTTP_X_CSRF_TOKEN' => $state->csrf ?? '', 'REMOTE_ADDR' => '127.3.0.1'];
            if ($multipart !== null) {
                $files = isset($multipart['file']) ? ['file' => new UploadedFile($pdfFile(), 'permission-matrix.pdf', 'application/pdf', null, true)] : [];
                $server['CONTENT_TYPE'] = 'multipart/form-data; boundary=permission-matrix';
                $request = Request::create($uri, $method, $multipart['fields'] ?? [], $cookies, $files, $server, '');
            } elseif ($json !== null) {
                $server['CONTENT_TYPE'] = 'application/json';
                $request = Request::create($uri, $method, [], $cookies, [], $server, json_encode((object) $json, JSON_THROW_ON_ERROR));
            } else {
                $request = Request::create($uri, $method, [], $cookies, [], $server, '');
            }
            $response = $app($request);
            foreach ($response->headers->getCookies() as $cookie) {
                $state->cookie = $cookie->getValue();
            }
            $content = $response->getContent();
            $data = is_string($content) ? json_decode($content, true) : null;
            if (is_array($data) && is_string($data['csrf_token'] ?? null)) {
                $state->csrf = $data['csrf_token'];
            }

            return [$response->getStatusCode(), is_array($data) && is_string($data['error'] ?? null) ? $data['error'] : null];
        };
    };
    $password = getenv('EVAL_SEED_PASSWORD') ?: 'DefaultDevPassword2026!';
    $clients = [];
    foreach ([...PM_ROLES, 'anonymous'] as $role) {
        $clients[$role] = $client();
        if ($clients[$role]('GET', '/auth/session')[0] !== 200) {
            throw new RuntimeException('session probe failed');
        }
        if ($role !== 'anonymous') {
            [$status] = $clients[$role]('POST', '/auth/login', [], ['login' => PM_LOGINS[$role], 'password' => $password]);
            if ($status !== 200) {
                throw new RuntimeException('sign-in failed for '.PM_LOGINS[$role].' ('.$status.'); check EVAL_SEED_PASSWORD');
            }
        }
    }

    // A killed or fatally failed earlier run cannot drop its triggers; remove any leftovers first.
    foreach ($db->select("SELECT TRIGGER_NAME AS name FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME LIKE 'perm\_matrix\_%'") as $left) {
        $db->unprepared('DROP TRIGGER IF EXISTS `'.str_replace('`', '', $left->name).'`');
    }
    // Probe triggers: allowed writes reach the database and are refused, so nothing is retained.
    $signal = "SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Permission matrix rollback probe'";
    $guarded = [['academic_write_guard', 'UPDATE'], ['student_access_cards', 'INSERT'], ['student_access_cards', 'UPDATE'],
        ['student_access_pins', 'INSERT'], ['student_access_pins', 'UPDATE']];
    foreach ($guarded as [$table, $event]) {
        if (! $db->getSchemaBuilder()->hasTable($table)) {
            continue;
        }
        $name = 'perm_matrix_'.$suffix.'_'.count($triggers);
        $db->unprepared("CREATE TRIGGER $name BEFORE $event ON $table FOR EACH ROW $signal");
        $triggers[] = $name;
    }
    $installed = (int) $db->table('information_schema.TRIGGERS')->whereRaw('TRIGGER_SCHEMA = DATABASE()')
        ->where('TRIGGER_NAME', 'like', 'perm\\_matrix\\_'.$suffix.'\\_%')->count();
    if ($installed !== count($triggers) || $installed < 1) {
        throw new RuntimeException('probe triggers were not installed');
    }
    $snapshot = static fn () => [$db->table('academic_write_guard')->value('last_ordinal'),
        $db->getSchemaBuilder()->hasTable('student_access_cards') ? $db->table('student_access_cards')->count() : 0];
    $before = $snapshot();

    $checks = 0;
    $mismatches = [];
    $unconfirmed = [];
    foreach ($matrix['rows'] as $row) {
        foreach ([...PM_ROLES, 'anonymous'] as $role) {
            $expectedAllowed = $role === 'anonymous' ? (bool) ($row['anonymous'] ?? false) : in_array($role, $row['allowed'], true);
            $vars = $ids + ['own_notification' => $notifications[$role] ?? null];
            $missing = [];
            $path = pmResolve($row['path'], $vars, $missing);
            $query = pmResolve($row['query'] ?? [], $vars, $missing);
            $body = array_key_exists('body', $row) ? pmResolve($row['body'], $vars, $missing) : null;
            $multipart = isset($row['multipart']) ? pmResolve($row['multipart'], $vars, $missing) : null;
            $label = $role.' '.$row['method'].' '.$row['path'];
            if ($missing !== [] && $expectedAllowed) {
                // A denied role is still probed with a placeholder ID; an allowed role needs the real one.
                $message = $label.' -> not probed: fixture value '.implode(', ', array_unique($missing)).' is missing';
                if ($row['optional'] ?? false) {
                    $unconfirmed[] = $message;
                } else {
                    $mismatches[] = $message;
                }

                continue;
            }
            if ($body === null && $multipart === null && $row['method'] !== 'GET') {
                $body = [];
            }
            [$status, $error] = $clients[$role]($row['method'], $path, $query, $body, $multipart);
            $checks++;
            $denied = in_array($status, [401, 403, 404], true);
            $message = sprintf('%s -> %d%s (expected %s)', $label, $status, $error === null ? '' : ' '.$error, $expectedAllowed ? 'allowed' : 'denied');
            if ($status === 419) {
                $mismatches[] = $message.' [csrf]';
            } elseif ($expectedAllowed === $denied) {
                if (($row['optional'] ?? false) && $expectedAllowed && $status === 404) {
                    $unconfirmed[] = $message;
                } else {
                    $mismatches[] = $message;
                }
            }
        }
    }
    if ($snapshot() !== $before) {
        $mismatches[] = 'an allowed write was retained: the academic write guard or student access cards changed';
    }
    $passed = $mismatches === [] && $uncovered === [];
    foreach ($mismatches as $message) {
        fwrite(STDERR, 'Mismatch: '.$message.PHP_EOL);
    }
    echo json_encode(['passed' => $passed, 'checks' => $checks, 'rows' => count($matrix['rows']), 'excluded' => count($matrix['excluded']),
        'mismatches' => $mismatches, 'uncovered' => $uncovered, 'unconfirmed' => $unconfirmed, 'retained_test_writes' => 0], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE).PHP_EOL;
    $exitCode = $passed ? 0 : 2;
} catch (Throwable $e) {
    fwrite(STDERR, 'Permission matrix verification failed ('.get_class($e).': '.substr($e->getMessage(), 0, 300).').'.PHP_EOL);
    $exitCode = 2;
} finally {
    foreach (array_reverse($triggers) as $name) {
        $db->unprepared('DROP TRIGGER IF EXISTS '.$name);
    }
    foreach ($temporary as $path) {
        if (is_file($path)) {
            @unlink($path);
        }
    }
}
exit($exitCode);
