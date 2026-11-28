<?php

declare(strict_types=1);
use App\Application\Academic\AcademicCommandFailure;
use App\Application\Academic\Commands\AcademicCatalogCommands;
use App\Application\Academic\Commands\AcademicPeriodCommands;
use App\Application\Academic\Commands\ActivityDelivery;
use App\Application\Academic\Commands\EnrollmentCommands;
use App\Application\Academic\Commands\ReplaceTeacher;
use App\Application\Academic\Commands\TeachingAssignmentCommands;
use App\Application\Academic\Commands\TransferStudent;
use App\Application\Accounts\LocalAccountService;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Authentication\CredentialRevision;
use App\Infrastructure\Persistence\Academic\AcademicTransactionFailure;
use App\Infrastructure\Persistence\Academic\LocalMaterialStorage;
use Illuminate\Database\Capsule\Manager;
use Illuminate\Database\QueryException;

require __DIR__.'/config.php';
if (! evalDevBinding(getenv()) || getenv('EVAL_DB_ROLE') !== 'runtime') {
    throw new RuntimeException('Invalid activity verification binding');
}
require dirname(__DIR__).'/bootstrap.php';
try {
    $db = Manager::connection();
    $checks = 0;
    $assert = function (bool $ok) use (&$checks) {
        if (! $ok) {
            throw new RuntimeException('Activity assertion failed');
        }$checks++;
    };
    $actorFor = function (string $login) use ($db) {
        $r = $db->table('local_credentials')->where('login', $login)->first();

        return new AuthenticatedActor((string) $r->id, $db->table('local_role_grants')->where('identity_id', $r->id)->pluck('role')->all(), CredentialRevision::current($db, (string) $r->id, $r->password));
    };
    $teacher = $actorFor('docente');
    $student = $actorFor('estudiante');
    $director = $actorFor('director');
    $vice = $actorFor('subdirector');
    $root = dirname(__DIR__, 2).'/.local/eval-dev';
    $storage = new LocalMaterialStorage($root.'/deliveries');
    $service = new ActivityDelivery($db, $storage);
    $snapshot = fn () => [$db->table('activity_references')->count(), $db->table('activity_contents')->count(), $db->table('submission_references')->count(), $db->table('delivery_versions')->count(), $db->table('academic_lifecycle_events')->count(), $db->table('academic_write_guard')->value('last_ordinal')];
    $denied = function (string $category, callable $call) use ($snapshot, $assert) {
        $before = $snapshot();
        try {
            $call();
            throw new RuntimeException('Expected activity denial');
        } catch (AcademicCommandFailure|AcademicTransactionFailure $e) {
            $assert($e->category === $category);
        }$assert($before === $snapshot());
    };
    $suffix = bin2hex(random_bytes(5));
    $today = (new DateTimeImmutable('now', new DateTimeZone('America/Lima')))->format('Y-m-d');
    $periods = new AcademicPeriodCommands($db);
    $catalog = new AcademicCatalogCommands($db);
    $period = (string) $db->table('academic_periods')->where('state', 'active')->value('id');
    $newStudent = (new LocalAccountService($db))->execute($vice, 'created', null, ['name' => 'Estudiante de verificación de actividades', 'username' => 'estudiante.actividad.'.$suffix, 'role' => 'student']);
    $student = $actorFor('estudiante.actividad.'.$suffix);
    $grade = $catalog->create($vice, 'grade', ['name' => 'Verificación actividades '.$suffix]);
    $section = $catalog->create($vice, 'section', ['name' => 'A', 'grade_id' => $grade]);
    $otherSection = $catalog->create($vice, 'section', ['name' => 'B', 'grade_id' => $grade]);
    $entry = $catalog->create($vice, 'entry', ['name' => 'Verificación actividades '.$suffix, 'kind' => 'subject']);
    $assignments = new TeachingAssignmentCommands($db);
    $assignment = $assignments->create($vice, ['teacher_id' => $teacher->identityId, 'academic_period_id' => $period, 'instructional_entry_id' => $entry, 'grade_id' => $grade, 'section_id' => $section, 'effective_from' => $today, 'effective_until' => '2026-12-31']);
    $assignments->activate($vice, $assignment);
    $enrollment = (new EnrollmentCommands($db))->create($vice, ['student_id' => $student->identityId, 'academic_period_id' => $period, 'grade_id' => $grade, 'section_id' => $section, 'effective_from' => $today]);
    $input = ['title' => 'Actividad de verificación de protocolo', 'instructions' => 'Texto confirmado.', 'due_on' => $today];
    foreach ([$student, $director, $vice] as $actor) {
        $denied('forbidden', fn () => $service->write($actor, 'publish', $assignment, $input));
    }
    $denied('integrity_conflict', fn () => $service->write($teacher, 'publish', $assignment, ['title' => 'EVAL atomic rollback verification', 'instructions' => 'Probe atomic content rollback.']));
    $activity = $service->write($teacher, 'publish', $assignment, $input)['id'];
    $temp = tempnam($root, 'evidence-');
    file_put_contents($temp, "Evidencia local retenida.\n");
    try {
        $denied('invalid_file', fn () => $service->write($student, 'submit', $activity, ['answer' => 'Invalid disguised file'], $temp, 'fake.pdf'));
        $denied('invalid_input', fn () => $service->write($student, 'submit', $activity, ['answer' => '', 'teacher_id' => $teacher->identityId]));
        $first = $service->write($student, 'submit', $activity, ['answer' => 'Primera respuesta'], $temp, 'evidencia.txt');
        $second = $service->write($student, 'submit', $activity, ['answer' => 'Segunda respuesta']);
        $assert($first['id'] === $second['id']);
        $assert(count($service->versions($student, $first['id'], null)['items']) === 2);
        [$file,$meta] = $service->file($teacher, $first['version_id']);
        $assert(hash_file('sha256', $temp) === hash_file('sha256', $file));
        $assert($db->table('submission_references')->where('id', $first['id'])->value('teaching_assignment_id') === $assignment || (string) $db->table('submission_references')->where('id', $first['id'])->value('teaching_assignment_id') === $assignment);
        foreach ([$director, $vice] as $actor) {
            $denied('not_found', fn () => $service->file($actor, $first['version_id']));
            $denied('forbidden', fn () => $service->write($actor, 'close', $activity, []));
        }
        $newTeacher = (new LocalAccountService($db))->execute($vice, 'created', null, ['name' => 'Docente sucesor de verificación de actividades', 'username' => 'sucesor.actividad.'.$suffix, 'role' => 'teacher']);
        $successor = $actorFor('sucesor.actividad.'.$suffix);
        (new ReplaceTeacher($db))->execute($vice, $assignment, ['teacher_id' => $successor->identityId]);
        $denied('not_found', fn () => $service->file($successor, $first['version_id']));
        $third = $service->write($student, 'submit', $activity, ['answer' => 'Conserva docente original']);
        $assert($third['id'] === $first['id']);
        $assert((string) $db->table('submission_references')->where('id', $first['id'])->value('teaching_assignment_id') === $assignment);
        $transfer = new TransferStudent($db);
        $next = $transfer->execute($vice, $enrollment, ['grade_id' => $grade, 'section_id' => $otherSection]);
        $denied('scope_mismatch', fn () => $service->write($student, 'submit', $activity, ['answer' => 'Fuera del aula'], $temp, 'evidencia.txt'));
        $transfer->execute($vice, $next['successor_id'], ['grade_id' => $grade, 'section_id' => $section]);
        $denied('historical_read_only', fn () => $service->write($student, 'submit', $activity, ['answer' => 'Matrícula histórica']));
        $assert(count($service->versions($student, $first['id'], null)['items']) === 3);
        $service->write($teacher, 'close', $activity, []);
        $denied('activity_closed', fn () => $service->write($student, 'submit', $activity, ['answer' => 'Después del cierre']));
        $race = $service->write($successor, 'publish', (string) $db->table('teaching_assignments')->where('replaces_assignment_id', $assignment)->value('id'), ['title' => 'Concurrencia de entrega', 'instructions' => 'Two serialized real connections.'])['id'];
        $workers = [];
        for ($i = 0; $i < 2; $i++) {
            $pipes = [];
            $process = proc_open([...evalWorkerPhp(), __DIR__.'/activity-race-worker.php', $student->identityId, $race], [0 => ['file', evalNullDevice(), 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
            if (! is_resource($process)) {
                throw new RuntimeException('Race process unavailable');
            }$workers[] = [$process, $pipes];
        }
        foreach ($workers as [$process,$pipes]) {
            $out = stream_get_contents($pipes[1]);
            $err = stream_get_contents($pipes[2]);
            fclose($pipes[1]);
            fclose($pipes[2]);
            $assert(proc_close($process) === 0 && $out === 'COMMITTED' && $err === '');
        }$raced = $service->deliveries($student, $race, null)['items'];
        $assert(count($raced) === 1);
        $assert(count($service->versions($student, $raced[0]['id'], null)['items']) === 2);
        $fixturePeriod = $periods->create($vice, ['name' => 'Período cerrado de verificación '.$suffix, 'start_on' => '2026-01-01', 'end_on' => '2026-12-31']);
        $fixtureAssignment = $assignments->create($vice, ['teacher_id' => $teacher->identityId, 'academic_period_id' => $fixturePeriod, 'instructional_entry_id' => $entry, 'grade_id' => $grade, 'section_id' => $section, 'effective_from' => $today, 'effective_until' => '2026-12-31']);
        $db->table('academic_periods')->where('id', $fixturePeriod)->update(['state' => 'closed']);
        $denied('period_not_active', fn () => $service->write($teacher, 'publish', $fixtureAssignment, ['title' => 'Closed fixture period', 'instructions' => 'Denied']));
        $assert(count($service->versions($student, $first['id'], null)['items']) === 3);
        foreach ([fn () => $db->table('submission_references')->where('id', $first['id'])->update(['accepted_at' => gmdate('Y-m-d H:i:s')]), fn () => $db->table('delivery_versions')->where('id', $first['version_id'])->update(['answer' => 'Forged']), fn () => $db->table('delivery_versions')->where('id', $first['version_id'])->delete()] as $operation) {
            try {
                $operation();
                throw new RuntimeException('Immutable evidence unexpectedly changed');
            } catch (QueryException) {
                $assert(true);
            }
        }
    } finally {
        if (is_file($temp)) {
            unlink($temp);
        }
    }
    echo json_encode(['checks' => $checks, 'atomicRollback' => true, 'originalRouting' => true, 'transferDenial' => true, 'closedPeriod' => true, 'concurrentVersions' => true, 'privateEvidence' => true]).PHP_EOL;
} catch (Throwable $error) {
    while ($error) {
        fwrite(STDERR, get_class($error).' at '.basename($error->getFile()).':'.$error->getLine().($error instanceof QueryException ? ' MySQL '.($error->errorInfo[1] ?? 'unknown') : '').PHP_EOL);
        $error = $error->getPrevious();
    }exit(2);
}
