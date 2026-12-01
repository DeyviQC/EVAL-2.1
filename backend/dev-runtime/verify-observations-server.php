<?php

declare(strict_types=1);
use App\Application\Academic\AcademicCommandFailure;
use App\Application\Academic\Commands\AcademicCatalogCommands;
use App\Application\Academic\Commands\AcademicPeriodCommands;
use App\Application\Academic\Commands\CourseMaterials;
use App\Application\Academic\Commands\EnrollmentCommands;
use App\Application\Academic\Commands\MaterialMaintenance;
use App\Application\Academic\Commands\MaterialObservations;
use App\Application\Academic\Commands\ReplaceTeacher;
use App\Application\Academic\Commands\TeachingAssignmentCommands;
use App\Application\Accounts\LocalAccountService;
use App\Http\Controllers\Academic\MaterialObservationsController;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Authentication\CredentialRevision;
use App\Infrastructure\Persistence\Academic\AcademicLockSet;
use App\Infrastructure\Persistence\Academic\AcademicMutationResult;
use App\Infrastructure\Persistence\Academic\AcademicTransactionFailure;
use App\Infrastructure\Persistence\Academic\AcademicWriteTransaction;
use App\Infrastructure\Persistence\Academic\LocalMaterialStorage;
use App\Infrastructure\Persistence\Academic\MaterialFileValidator;
use Illuminate\Database\Capsule\Manager;
use Illuminate\Database\QueryException;
use Symfony\Component\HttpFoundation\Request;

require __DIR__.'/config.php';
if (! evalDevBinding(getenv()) || getenv('EVAL_DB_ROLE') !== 'runtime') {
    exit(2);
}require dirname(__DIR__).'/bootstrap.php';
try {
    $db = Manager::connection();
    $checks = 0;
    $assert = function (bool $ok) use (&$checks) {
        if (! $ok) {
            fwrite(STDERR, 'Observation assertion '.($checks + 1).' failed'.PHP_EOL);
            throw new RuntimeException('Observation assertion failed');
        }$checks++;
    };
    $actorFor = function (string $login) use ($db) {
        $r = $db->table('local_credentials')->where('login', $login)->first();

        return new AuthenticatedActor((string) $r->id, $db->table('local_role_grants')->where('identity_id', $r->id)->pluck('role')->all(), CredentialRevision::current($db, (string) $r->id, $r->password));
    };
    $director = $actorFor('director');
    $teacher = $actorFor('docente');
    $vice = $actorFor('subdirector');
    $suffix = bin2hex(random_bytes(5));
    $accounts = new LocalAccountService($db);
    $students = [];
    $logins = [];
    foreach (['owner', 'other', 'inactive', 'late'] as $name) {
        $login = 'observation.'.$suffix.'.'.$name;
        $accounts->execute($vice, 'created', null, ['name' => 'Observation verification '.$name, 'username' => $login, 'role' => 'student']);
        $logins[$name] = $login;
        $students[$name] = $actorFor($login);
    }
    $accounts->execute($vice, 'created', null, ['name' => 'Observation verification successor', 'username' => 'observation.teacher.'.$suffix, 'role' => 'teacher']);
    $successor = $actorFor('observation.teacher.'.$suffix);
    $period = (string) $db->table('academic_periods')->where('state', 'active')->value('id');
    $today = (new DateTimeImmutable('now', new DateTimeZone('America/Lima')))->format('Y-m-d');
    $catalog = new AcademicCatalogCommands($db);
    $grade = $catalog->create($vice, 'grade', ['name' => 'Observation verification '.$suffix]);
    $section = $catalog->create($vice, 'section', ['name' => 'A', 'grade_id' => $grade]);
    $otherSection = $catalog->create($vice, 'section', ['name' => 'B', 'grade_id' => $grade]);
    $entry = $catalog->create($vice, 'entry', ['name' => 'Observation verification '.$suffix, 'kind' => 'subject']);
    $assignments = new TeachingAssignmentCommands($db);
    $assignment = $assignments->create($vice, ['teacher_id' => $teacher->identityId, 'academic_period_id' => $period, 'instructional_entry_id' => $entry, 'grade_id' => $grade, 'section_id' => $section, 'effective_from' => $today, 'effective_until' => '2026-12-31']);
    $assignments->activate($vice, $assignment);
    $enrollments = new EnrollmentCommands($db);
    $ids = [];
    foreach (['owner', 'inactive', 'other'] as $name) {
        $ids[$name] = $enrollments->create($vice, ['student_id' => $students[$name]->identityId, 'academic_period_id' => $period, 'grade_id' => $grade, 'section_id' => $name === 'other' ? $otherSection : $section, 'effective_from' => $today]);
    }$accounts->execute($vice, 'deactivated', $students['inactive']->identityId, []);
    $root = dirname(__DIR__, 2).'/.local/eval-dev/materials';
    $storage = new LocalMaterialStorage($root);
    $materials = new CourseMaterials($db, $storage);
    $service = new MaterialObservations($db, $storage);
    $maintenance = new MaterialMaintenance($db);
    $pdf = "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n";
    $input = tempnam(dirname($root), 'observation-input-');
    file_put_contents($input, $pdf);
    try {
        $material = $materials->publish($teacher, $assignment, ['title' => 'Observation original snapshot', 'description' => 'Original retained description'], $input, 'observation.pdf');
        $original = (array) $db->table('course_materials')->where('id', $material)->first();
        $notifications = $db->table('academic_notifications')->count();
        $snapshot = fn () => [$db->table('material_observations')->count(), $db->table('material_observation_events')->count(), $db->table('material_observation_states')->orderBy('observation_id')->pluck('current_event_id')->all(), $db->table('academic_lifecycle_events')->count(), (string) $db->table('academic_write_guard')->value('last_ordinal')];
        $denied = function (string $category, callable $fn) use ($snapshot, $assert) {
            $before = $snapshot();
            try {
                $fn();
                throw new RuntimeException('Expected private denial');
            } catch (AcademicCommandFailure|AcademicTransactionFailure $e) {
                $assert($e->category === $category);
            }$assert($snapshot() === $before);
        };
        $create = ['expected_revision_id' => null, 'body' => 'Private observation body token'];
        foreach ([$director, $teacher, $students['owner']] as $actor) {
            $denied('not_found', fn () => $service->execute($actor, $material, 'observe', $create));
        }foreach ([['body' => ' '], ['body' => str_repeat('a', 5001)], ['recipient_id' => $successor->identityId], ['expected_revision_id' => 1]] as $bad) {
            $denied('invalid_input', fn () => $service->execute($vice, $material, 'observe', array_replace($create, $bad)));
        }
        $denied('integrity_conflict', fn () => $service->execute($vice, $material, 'observe', array_replace($create, ['body' => 'EVAL observation create rollback probe'])));
        $first = $service->execute($vice, $material, 'observe', $create)['id'];
        $view = $service->detail($teacher, $first);
        $assert($view['state'] === 'observada' && $view['can_reply'] && $view['observed_revision_id'] === null);
        $assert($view['observed_title'] === $original['title']);
        $assert($db->table('material_observations')->where('id', $first)->value('recipient_id') == $teacher->identityId);
        foreach ([$director, $students['owner'], $students['other'], $successor] as $actor) {
            $denied('not_found', fn () => $service->detail($actor, $first));
        }$denied('not_found', fn () => $service->file($teacher, $material));
        $denied('not_found', fn () => $service->file($students['owner'], $material));
        [$file] = $service->file($vice, $material);
        $assert(file_get_contents($file) === $pdf);
        $denied('not_found', fn () => $materials->file($vice, $material));
        $edit = $maintenance->execute($teacher, $material, 'edited', ['expected_revision_id' => null, 'title' => 'Updated after private observation', 'description' => 'Current metadata snapshot']);
        $assert($service->detail($vice, $first)['observed_title'] === $original['title']);
        $assert($service->detail($teacher, $first)['current_title'] === 'Updated after private observation');
        $denied('stale_material_revision', fn () => $service->execute($vice, $material, 'observe', $create));
        $reply = ['expected_event_id' => null, 'expected_revision_id' => $edit['revision_id'], 'body' => 'Private teacher response token'];
        $denied('stale_material_revision', fn () => $service->execute($teacher, $first, 'reply', array_replace($reply, ['expected_revision_id' => null])));
        $denied('integrity_conflict', fn () => $service->execute($teacher, $first, 'reply', array_replace($reply, ['body' => 'EVAL observation reply rollback probe'])));
        $responded = $service->execute($teacher, $first, 'reply', $reply);
        $view = $service->detail($vice, $first);
        $assert($view['state'] === 'respondida' && $view['can_review'] && $view['reply']['revision_id'] === $edit['revision_id']);
        $assert($view['reply']['title'] === 'Updated after private observation');
        $denied('stale_observation', fn () => $service->execute($teacher, $first, 'reply', $reply));
        $denied('not_found', fn () => $service->execute($teacher, $first, 'review', ['expected_event_id' => $responded['event_id']]));
        $done = $service->execute($vice, $first, 'review', ['expected_event_id' => $responded['event_id']]);
        $assert($service->detail($teacher, $first)['state'] === 'revisada');
        $assert(! $service->detail($vice, $first)['can_review']);
        $denied('stale_observation', fn () => $service->execute($vice, $first, 'review', ['expected_event_id' => $responded['event_id']]));
        $assert($db->table('academic_notifications')->count() === $notifications);
        $public = json_encode($materials->view($materials->material($students['owner'], $material)));
        foreach (['Private observation body token', 'Private teacher response token', 'can_reply', 'observed_revision_id'] as $private) {
            $assert(! str_contains($public, $private));
        }
        $probe = $service->execute($vice, $material, 'observe', ['expected_revision_id' => $edit['revision_id'], 'body' => 'EVAL observation review rollback probe'])['id'];
        $response = $service->execute($teacher, $probe, 'reply', $reply);
        $denied('integrity_conflict', fn () => $service->execute($vice, $probe, 'review', ['expected_event_id' => $response['event_id']]));
        $assert($service->detail($vice, $probe)['state'] === 'respondida');
        $race = function (array $jobs) use ($assert) {
            $workers = [];
            foreach ($jobs as $job) {
                $pipes = [];
                $proc = proc_open(array_merge([...evalWorkerPhp(), __DIR__.'/observation-race-worker.php'], $job), [0 => ['file', evalNullDevice(), 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
                if (! is_resource($proc)) {
                    throw new RuntimeException('Private race process unavailable');
                }$workers[] = [$proc, $pipes];
            }$results = [];
            foreach ($workers as [$proc,$pipes]) {
                $out = stream_get_contents($pipes[1]);
                $err = stream_get_contents($pipes[2]);
                fclose($pipes[1]);
                fclose($pipes[2]);
                $assert(proc_close($proc) === 0 && $err === '');
                $results[] = $out;
            }sort($results);
            $assert($results === ['COMMITTED', 'stale_observation']);
        };
        $raceId = $service->execute($vice, $material, 'observe', ['expected_revision_id' => $edit['revision_id'], 'body' => 'Concurrent private workflow fixture'])['id'];
        $race([[$teacher->identityId, 'reply', $raceId, 'none', $edit['revision_id']], [$teacher->identityId, 'reply', $raceId, 'none', $edit['revision_id']]]);
        $event = $service->detail($vice, $raceId)['event_id'];
        $race([[$vice->identityId, 'review', $raceId, $event, 'none'], [$vice->identityId, 'review', $raceId, $event, 'none']]);
        $assert($service->detail($vice, $raceId)['state'] === 'revisada');
        for ($i = 0; $i < 51; $i++) {
            $service->execute($vice, $material, 'observe', ['expected_revision_id' => $edit['revision_id'], 'body' => 'Private pagination '.$i]);
        }$page = $service->page($teacher, $material, null);
        $second = $service->page($teacher, $material, $page['next_after']);
        $assert(count($page['items']) === 50 && count($second['items']) === 4 && $second['next_after'] === null);
        $assert(array_intersect(array_column($page['items'], 'id'), array_column($second['items'], 'id')) === []);
        $withdraw = $maintenance->execute($teacher, $material, 'withdrawn', ['expected_revision_id' => $edit['revision_id']]);
        [$file] = $service->file($vice, $material);
        $assert(file_get_contents($file) === $pdf);
        $denied('not_found', fn () => $materials->file($students['owner'], $material));
        $assert($service->materials($vice, $assignment, null)['items'][0]['state'] === 'withdrawn');
        $maintenance->execute($teacher, $material, 'restored', ['expected_revision_id' => $withdraw['revision_id']]);
        (new ReplaceTeacher($db))->execute($vice, $assignment, ['teacher_id' => $successor->identityId]);
        $pending = $second['items'][0];
        $assert($service->detail($teacher, $pending['id'])['body'] === $pending['body']);
        $assert(! $service->detail($teacher, $pending['id'])['can_reply']);
        $denied('not_found', fn () => $service->detail($successor, $first));
        $denied('invalid_transition', fn () => $service->execute($teacher, $pending['id'], 'reply', ['expected_event_id' => null, 'expected_revision_id' => $maintenance->current($material)['id'].'', 'body' => 'Denied replaced reply']));
        $denied('invalid_transition', fn () => $service->execute($vice, $probe, 'review', ['expected_event_id' => $response['event_id']]));
        $newAssignment = (string) $db->table('teaching_assignments')->where('replaces_assignment_id', $assignment)->value('id');
        $newMaterial = $materials->publish($successor, $newAssignment, ['title' => 'Revoked original teacher observation', 'description' => null], $input, 'revoked.pdf');
        $revoked = $service->execute($vice, $newMaterial, 'observe', ['expected_revision_id' => null, 'body' => 'Revoked identity fixture'])['id'];
        $accounts->execute($vice, 'deactivated', $successor->identityId, []);
        $denied('forbidden', fn () => $service->detail($successor, $revoked));
        // Retained synthetic closed-period evidence under the guard; not normal creation.
        $closedPeriod = (new AcademicPeriodCommands($db))->create($vice, ['name' => 'Closed private observation fixture '.$suffix, 'start_on' => '2026-01-01', 'end_on' => '2026-12-31']);
        $closedAssignment = $assignments->create($vice, ['teacher_id' => $teacher->identityId, 'academic_period_id' => $closedPeriod, 'instructional_entry_id' => $entry, 'grade_id' => $grade, 'section_id' => $section, 'effective_from' => $today, 'effective_until' => '2026-12-31']);
        $meta = (new MaterialFileValidator)->validate($input, 'closed-private.pdf');
        [$fileKey,$lock] = $storage->finalize($input);
        try {
            $fixture = (new AcademicWriteTransaction($db))->execute($vice->identityId, fn () => new AcademicLockSet(['academic_periods' => [$closedPeriod], 'teaching_assignments' => [$closedAssignment], 'retained_identities' => [$teacher->identityId]]), fn () => true, function ($context, $boundary) use ($db, $closedPeriod, $closedAssignment, $teacher, $vice, $meta, $fileKey) {
                $key = $boundary->toServerKey();
                $stamp = $boundary->timestamp->format('Y-m-d H:i:s.u');
                $db->table('academic_periods')->where('id', $closedPeriod)->update(['state' => 'closed']);
                $db->table('teaching_assignments')->where('id', $closedAssignment)->update(['state' => 'active', 'operational_start_key' => $key]);
                $material = (string) $db->table('course_materials')->insertGetId($meta + ['assignment_id' => $closedAssignment, 'author_id' => $teacher->identityId, 'title' => 'Closed private material', 'description' => null, 'filename' => 'closed-private.pdf', 'storage_key' => $fileKey, 'publication_key' => $key, 'published_at' => $stamp]);
                $id = (string) $db->table('material_observations')->insertGetId(['material_id' => $material, 'creator_id' => $vice->identityId, 'recipient_id' => $teacher->identityId, 'observed_revision_id' => null, 'body' => 'Closed private historical fixture', 'operation_key' => $key, 'created_at' => $stamp]);

                return new AcademicMutationResult(['material' => $material, 'observation' => $id], []);
            });
        } finally {
            $storage->release($fileKey, $lock);
        }$closedMaterial = $fixture['material'];
        $seed = $fixture['observation'];
        $assert($service->detail($teacher, $seed)['body'] === 'Closed private historical fixture');
        $assert(! $service->detail($teacher, $seed)['can_reply']);
        $denied('invalid_transition', fn () => $service->execute($teacher, $seed, 'reply', ['expected_event_id' => null, 'expected_revision_id' => null, 'body' => 'Closed denied']));
        $denied('invalid_transition', fn () => $service->execute($vice, $closedMaterial, 'observe', ['expected_revision_id' => null, 'body' => 'Closed denied']));
        foreach ([fn () => $db->table('material_observations')->where('id', $first)->update(['body' => 'Forged']), fn () => $db->table('material_observation_events')->where('id', $responded['event_id'])->delete(), fn () => $db->table('material_observation_states')->where('observation_id', $first)->update(['current_event_id' => $responded['event_id']])] as $bad) {
            try {
                $bad();
                throw new RuntimeException('Private retained evidence mutated');
            } catch (QueryException) {
                $assert(true);
            }
        }
        $controller = new MaterialObservationsController($db, $storage);
        $assert($controller->handle(Request::create('/supervision/observations/'.$first, 'GET', ['recipient_id' => $teacher->identityId]), $vice)->getStatusCode() === 422);
        $assert((array) $db->table('course_materials')->where('id', $material)->first() === $original);
        echo json_encode(['checks' => $checks, 'privateScope' => true, 'revisionSnapshots' => true, 'workflow' => true, 'rollback' => true, 'concurrentStaleDenial' => true, 'pagination' => true, 'historicalReadOnly' => true]).PHP_EOL;
    } finally {
        if (is_file($input)) {
            unlink($input);
        }
    }
} catch (Throwable $error) {
    while ($error) {
        fwrite(STDERR, get_class($error).' at '.basename($error->getFile()).':'.$error->getLine().($error instanceof QueryException ? ' MySQL '.($error->errorInfo[1] ?? 'unknown') : '').PHP_EOL);
        $error = $error->getPrevious();
    }exit(2);
}
