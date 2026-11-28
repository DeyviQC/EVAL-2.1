<?php

declare(strict_types=1);
use App\Application\Academic\AcademicCommandFailure;
use App\Application\Academic\Commands\AcademicCatalogCommands;
use App\Application\Academic\Commands\AcademicPeriodCommands;
use App\Application\Academic\Commands\ActivityDelivery;
use App\Application\Academic\Commands\DeliveryAssessment;
use App\Application\Academic\Commands\EnrollmentCommands;
use App\Application\Academic\Commands\ReplaceTeacher;
use App\Application\Academic\Commands\TeachingAssignmentCommands;
use App\Application\Academic\Commands\TransferStudent;
use App\Application\Accounts\LocalAccountService;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Authentication\CredentialRevision;
use App\Infrastructure\Persistence\Academic\AcademicLockSet;
use App\Infrastructure\Persistence\Academic\AcademicMutationResult;
use App\Infrastructure\Persistence\Academic\AcademicTransactionFailure;
use App\Infrastructure\Persistence\Academic\AcademicWriteTransaction;
use App\Infrastructure\Persistence\Academic\LocalMaterialStorage;
use Illuminate\Database\Capsule\Manager;
use Illuminate\Database\QueryException;

require __DIR__.'/config.php';
if (! evalDevBinding(getenv()) || getenv('EVAL_DB_ROLE') !== 'runtime') {
    throw new RuntimeException('Invalid assessment verification binding');
}
require dirname(__DIR__).'/bootstrap.php';
try {
    $db = Manager::connection();
    $checks = 0;
    $assert = function (bool $ok) use (&$checks) {
        if (! $ok) {
            throw new RuntimeException('Assessment assertion failed');
        }$checks++;
    };
    $actorFor = function (string $login) use ($db) {
        $r = $db->table('local_credentials')->where('login', $login)->first();

        return new AuthenticatedActor((string) $r->id, $db->table('local_role_grants')->where('identity_id', $r->id)->pluck('role')->all(), CredentialRevision::current($db, (string) $r->id, $r->password));
    };
    $teacher = $actorFor('docente');
    $director = $actorFor('director');
    $vice = $actorFor('subdirector');
    $suffix = bin2hex(random_bytes(5));
    $accounts = new LocalAccountService($db);
    $accounts->execute($vice, 'created', null, ['name' => 'Estudiante de verificación de calificaciones', 'username' => 'nota.'.$suffix, 'role' => 'student']);
    $student = $actorFor('nota.'.$suffix);
    $accounts->execute($vice, 'created', null, ['name' => 'Docente de verificación de calificaciones', 'username' => 'nota.docente.'.$suffix, 'role' => 'teacher']);
    $foreignTeacher = $actorFor('nota.docente.'.$suffix);
    $period = (string) $db->table('academic_periods')->where('state', 'active')->value('id');
    $today = (new DateTimeImmutable('now', new DateTimeZone('America/Lima')))->format('Y-m-d');
    $catalog = new AcademicCatalogCommands($db);
    $grade = $catalog->create($vice, 'grade', ['name' => 'Verificación notas '.$suffix]);
    $section = $catalog->create($vice, 'section', ['name' => 'A', 'grade_id' => $grade]);
    $other = $catalog->create($vice, 'section', ['name' => 'B', 'grade_id' => $grade]);
    $entry = $catalog->create($vice, 'entry', ['name' => 'Verificación notas '.$suffix, 'kind' => 'subject']);
    $assignments = new TeachingAssignmentCommands($db);
    $assignment = $assignments->create($vice, ['teacher_id' => $teacher->identityId, 'academic_period_id' => $period, 'instructional_entry_id' => $entry, 'grade_id' => $grade, 'section_id' => $section, 'effective_from' => $today, 'effective_until' => '2026-12-31']);
    $assignments->activate($vice, $assignment);
    $enrollment = (new EnrollmentCommands($db))->create($vice, ['student_id' => $student->identityId, 'academic_period_id' => $period, 'grade_id' => $grade, 'section_id' => $section, 'effective_from' => $today]);
    $activityService = new ActivityDelivery($db, new LocalMaterialStorage(dirname(__DIR__, 2).'/.local/eval-dev/deliveries'));
    $service = new DeliveryAssessment($db);
    $activity = $activityService->write($teacher, 'publish', $assignment, ['title' => 'Actividad de verificación de notas', 'instructions' => 'Evaluar una versión confirmada.'])['id'];
    $first = $activityService->write($student, 'submit', $activity, ['answer' => 'Primera respuesta']);
    $snapshot = fn () => [$db->table('delivery_assessments')->count(), $db->table('delivery_versions')->count(), $db->table('activity_deliveries')->where('submission_id', $first['id'])->value('current_assessment_id'), $db->table('academic_lifecycle_events')->count(), $db->table('academic_write_guard')->value('last_ordinal')];
    $denied = function (string $category, callable $call) use ($assert, $snapshot) {
        $before = $snapshot();
        try {
            $call();
            throw new RuntimeException('Expected assessment denial');
        } catch (AcademicCommandFailure|AcademicTransactionFailure $e) {
            $assert($e->category === $category);
        }$assert($before === $snapshot());
    };
    $input = ['grade' => 'A', 'feedback' => 'Respuesta bien fundamentada.', 'expected_version_id' => $first['version_id'], 'expected_assessment_id' => null];
    foreach ([$student, $director, $vice, $foreignTeacher] as $actor) {
        $denied('forbidden', fn () => $service->assess($actor, $first['id'], $input));
    }
    foreach ([['grade' => '20'], ['feedback' => ' '], ['feedback' => str_repeat('x', 5001)], ['teacher_id' => $teacher->identityId], ['expected_version_id' => 4]] as $invalid) {
        $denied('invalid_input', fn () => $service->assess($teacher, $first['id'], array_replace($input, $invalid)));
    }
    $second = $activityService->write($student, 'submit', $activity, ['answer' => 'Versión actualizada']);
    $denied('stale_delivery_version', fn () => $service->assess($teacher, $first['id'], $input));
    $input['expected_version_id'] = $second['version_id'];
    $denied('integrity_conflict', fn () => $service->assess($teacher, $first['id'], array_replace($input, ['feedback' => 'EVAL atomic assessment rollback verification'])));
    $initial = $service->assess($teacher, $first['id'], $input);
    $assert($service->projection($student, $first['id'])['assessment']['grade'] === 'A');
    $assert(! $activityService->view($student, $activityService->activity($student, $activity))['can_submit']);
    $denied('already_assessed', fn () => $activityService->write($student, 'submit', $activity, ['answer' => 'No debe reemplazar evidencia calificada']));
    $denied('stale_assessment', fn () => $service->assess($teacher, $first['id'], $input));
    $input['expected_assessment_id'] = $initial['assessment_id'];
    $input['grade'] = 'AD';
    $input['feedback'] = 'Corrección justificada y conservada.';
    $corrected = $service->assess($teacher, $first['id'], $input);
    $history = $service->history($student, $first['id'], null)['items'];
    $assert(count($history) === 2 && $history[0]['grade'] === 'A' && $history[1]['grade'] === 'AD');
    $assert($history[0]['version_id'] === $second['version_id'] && $history[1]['version_id'] === $second['version_id']);
    foreach ([$director, $vice, $foreignTeacher, $actorFor('estudiante')] as $actor) {
        $denied('not_found', fn () => $service->history($actor, $first['id'], null));
    }

    $raceWorkers = function (array $arguments) use ($assert) {
        $workers = [];
        foreach ($arguments as $args) {
            $pipes = [];
            $process = proc_open(array_merge([...evalWorkerPhp(), __DIR__.'/assessment-race-worker.php'], $args), [0 => ['file', evalNullDevice(), 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
            if (! is_resource($process)) {
                throw new RuntimeException('Race process unavailable');
            }$workers[] = [$process, $pipes];
        }$results = [];
        foreach ($workers as [$process,$pipes]) {
            $out = stream_get_contents($pipes[1]);
            $err = stream_get_contents($pipes[2]);
            fclose($pipes[1]);
            fclose($pipes[2]);
            $assert(proc_close($process) === 0 && $err === '');
            $results[] = $out;
        }

        return $results;
    };
    $beforeCount = count($service->history($student, $first['id'], null)['items']);
    $raceResults = $raceWorkers([[$teacher->identityId, 'assess', $first['id'], $second['version_id'], $corrected['assessment_id']], [$teacher->identityId, 'assess', $first['id'], $second['version_id'], $corrected['assessment_id']]]);
    sort($raceResults);
    $assert($raceResults === ['COMMITTED', 'stale_assessment']);
    $assert(count($service->history($student, $first['id'], null)['items']) === $beforeCount + 1);
    $corrected['assessment_id'] = $service->projection($teacher, $first['id'])['assessment']['id'];
    $raceActivity = $activityService->write($teacher, 'publish', $assignment, ['title' => 'Verificación carrera de calificación', 'instructions' => 'Serialize update and assessment.'])['id'];
    $raceDelivery = $activityService->write($student, 'submit', $raceActivity, ['answer' => 'Evidence before race']);
    $outcomes = $raceWorkers([[$teacher->identityId, 'assess', $raceDelivery['id'], $raceDelivery['version_id'], 'none'], [$student->identityId, 'submit', $raceActivity]]);
    $current = $service->projection($teacher, $raceDelivery['id'])['assessment'];
    $versions = $activityService->versions($student, $raceDelivery['id'], null)['items'];
    $assert(in_array('COMMITTED', $outcomes, true));
    if ($current !== null) {
        $assert(count($versions) === 1 && $current['version_id'] === $raceDelivery['version_id'] && in_array('already_assessed', $outcomes, true));
    } else {
        $assert(count($versions) === 2 && in_array('stale_delivery_version', $outcomes, true));
    }
    (new ReplaceTeacher($db))->execute($vice, $assignment, ['teacher_id' => $foreignTeacher->identityId]);
    $denied('forbidden', fn () => $service->assess($foreignTeacher, $first['id'], array_replace($input, ['expected_assessment_id' => $corrected['assessment_id']])));
    $activityService->write($teacher, 'close', $activity, []);
    $third = $service->assess($teacher, $first['id'], array_replace($input, ['expected_assessment_id' => $corrected['assessment_id'], 'grade' => 'B']));
    $assert($third['assessment_id'] !== $corrected['assessment_id']);
    (new TransferStudent($db))->execute($vice, $enrollment, ['grade_id' => $grade, 'section_id' => $other]);
    $assert(count($service->history($student, $first['id'], null)['items']) === 4);
    foreach ([fn () => $db->table('delivery_assessments')->where('id', $initial['assessment_id'])->update(['grade' => 'C']), fn () => $db->table('delivery_assessments')->where('id', $initial['assessment_id'])->delete()] as $mutation) {
        try {
            $mutation();
            throw new RuntimeException('Assessment unexpectedly changed');
        } catch (QueryException) {
            $assert(true);
        }
    }
    // Construct a named historical fixture under the guard. This is test setup,
    // not a normal admission/lifecycle journey; the institution's active period is untouched.
    $fixturePeriod = (new AcademicPeriodCommands($db))->create($vice, ['name' => 'Closed assessment fixture '.$suffix, 'start_on' => '2026-01-01', 'end_on' => '2026-12-31']);
    $fixtureAssignment = $assignments->create($vice, ['teacher_id' => $teacher->identityId, 'academic_period_id' => $fixturePeriod, 'instructional_entry_id' => $entry, 'grade_id' => $grade, 'section_id' => $section, 'effective_from' => $today, 'effective_until' => '2026-12-31']);
    $fixture = (new AcademicWriteTransaction($db))->execute($vice->identityId,
        fn () => new AcademicLockSet(['academic_periods' => [$fixturePeriod], 'retained_identities' => [$teacher->identityId, $student->identityId], 'teaching_assignments' => [$fixtureAssignment]]),
        fn () => true,
        function ($context, $boundary) use ($db, $teacher, $student, $fixturePeriod, $fixtureAssignment, $grade, $section, $today) {
            $key = $boundary->toServerKey();
            $stamp = $boundary->timestamp->format('Y-m-d H:i:s.u');
            $db->table('academic_periods')->where('id', $fixturePeriod)->update(['state' => 'closed']);
            $db->table('teaching_assignments')->where('id', $fixtureAssignment)->update(['state' => 'active', 'operational_start_key' => $key]);
            $enrollment = (string) $db->table('student_enrollments')->insertGetId(['student_id' => $student->identityId, 'academic_period_id' => $fixturePeriod, 'grade_id' => $grade, 'section_id' => $section, 'state' => 'active', 'effective_from' => $today, 'operational_start_key' => $key]);
            $activity = (string) $db->table('activity_references')->insertGetId(['teaching_assignment_id' => $fixtureAssignment]);
            $db->table('activity_contents')->insert(['activity_id' => $activity, 'title' => 'Closed assessment historical fixture', 'instructions' => 'Retained test evidence.', 'state' => 'closed', 'publication_key' => $key, 'published_at' => $stamp]);
            $delivery = (string) $db->table('submission_references')->insertGetId(['student_id' => $student->identityId, 'activity_id' => $activity, 'teaching_assignment_id' => $fixtureAssignment, 'accepted_under_enrollment_id' => $enrollment, 'accepted_at' => $stamp, 'acceptance_operation_key' => $key]);
            $db->table('activity_deliveries')->insert(['submission_id' => $delivery, 'student_id' => $student->identityId, 'activity_id' => $activity]);
            $version = (string) $db->table('delivery_versions')->insertGetId(['submission_id' => $delivery, 'answer' => 'Retained historical answer.', 'operation_key' => $key, 'recorded_at' => $stamp]);
            $revision = (string) $db->table('delivery_assessments')->insertGetId(['submission_id' => $delivery, 'version_id' => $version, 'teacher_id' => $teacher->identityId, 'grade' => 'A', 'feedback' => 'Retained historical feedback.', 'operation_key' => $key, 'recorded_at' => $stamp]);
            $db->table('activity_deliveries')->where('submission_id', $delivery)->update(['current_version_id' => $version, 'current_assessment_id' => $revision]);

            return new AcademicMutationResult(['id' => $delivery, 'version' => $version, 'revision' => $revision], []);
        });
    $denied('period_not_active', fn () => $service->assess($teacher, $fixture['id'], ['grade' => 'AD', 'feedback' => 'Denied closed-period correction.', 'expected_version_id' => $fixture['version'], 'expected_assessment_id' => $fixture['revision']]));
    $assert(! $service->projection($teacher, $fixture['id'])['can_assess']);
    $assert($service->history($student, $fixture['id'], null)['items'][0]['feedback'] === 'Retained historical feedback.');
    echo json_encode(['checks' => $checks, 'retainedCorrections' => true, 'assessedEvidenceLocked' => true, 'originalTeacher' => true, 'privateHistory' => true, 'closedPeriodDenial' => true]).PHP_EOL;
} catch (Throwable $error) {
    while ($error) {
        fwrite(STDERR, get_class($error).' at '.basename($error->getFile()).':'.$error->getLine().($error instanceof QueryException ? ' MySQL '.($error->errorInfo[1] ?? 'unknown') : '').PHP_EOL);
        $error = $error->getPrevious();
    }exit(2);
}
