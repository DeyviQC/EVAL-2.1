<?php

declare(strict_types=1);
use App\Application\Academic\AcademicCommandFailure;
use App\Application\Academic\Commands\AcademicCatalogCommands;
use App\Application\Academic\Commands\AcademicPeriodCommands;
use App\Application\Academic\Commands\CourseMaterials;
use App\Application\Academic\Commands\EnrollmentCommands;
use App\Application\Academic\Commands\MaterialMaintenance;
use App\Application\Academic\Commands\ReplaceTeacher;
use App\Application\Academic\Commands\TeachingAssignmentCommands;
use App\Application\Academic\Commands\TransferStudent;
use App\Application\Accounts\LocalAccountService;
use App\Http\Controllers\Academic\MaterialController;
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
            fwrite(STDERR, 'Maintenance assertion '.($checks + 1).' failed'.PHP_EOL);
            throw new RuntimeException('Maintenance assertion failed');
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
        $login = 'maintenance.'.$suffix.'.'.$name;
        $accounts->execute($vice, 'created', null, ['name' => 'Maintenance verification '.$name, 'username' => $login, 'role' => 'student']);
        $logins[$name] = $login;
        $students[$name] = $actorFor($login);
    }
    $accounts->execute($vice, 'created', null, ['name' => 'Maintenance verification successor', 'username' => 'maintenance.teacher.'.$suffix, 'role' => 'teacher']);
    $successor = $actorFor('maintenance.teacher.'.$suffix);
    $period = (string) $db->table('academic_periods')->where('state', 'active')->value('id');
    $today = (new DateTimeImmutable('now', new DateTimeZone('America/Lima')))->format('Y-m-d');
    $catalog = new AcademicCatalogCommands($db);
    $grade = $catalog->create($vice, 'grade', ['name' => 'Maintenance verification '.$suffix]);
    $section = $catalog->create($vice, 'section', ['name' => 'A', 'grade_id' => $grade]);
    $otherSection = $catalog->create($vice, 'section', ['name' => 'B', 'grade_id' => $grade]);
    $entry = $catalog->create($vice, 'entry', ['name' => 'Maintenance verification '.$suffix, 'kind' => 'subject']);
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
    $service = new CourseMaterials($db, $storage);
    $maintenance = new MaterialMaintenance($db);
    $pdf = "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n";
    $input = tempnam(dirname($root), 'maintenance-input-');
    file_put_contents($input, $pdf);
    try {
        $id = $service->publish($teacher, $assignment, ['title' => 'Original immutable publication', 'description' => 'Original description'], $input, 'immutable-resource.pdf');
        $original = (array) $db->table('course_materials')->where('id', $id)->first();
        $status = $maintenance->status($teacher, $original);
        $assert($status['revision_id'] === null && $status['can_manage'] && $status['state'] === 'active');
        $snapshot = fn () => [$db->table('material_revisions')->count(), $db->table('material_states')->count(), $db->table('academic_lifecycle_events')->count(), (string) $db->table('academic_write_guard')->value('last_ordinal'), $db->table('material_states')->orderBy('material_id')->pluck('current_revision_id')->all()];
        $denied = function (string $category, callable $fn) use ($assert, $snapshot) {
            $before = $snapshot();
            try {
                $fn();
                throw new RuntimeException('Expected material maintenance denial');
            } catch (AcademicCommandFailure|AcademicTransactionFailure $e) {
                $assert($e->category === $category);
            }$assert($snapshot() === $before);
        };
        $edit = ['expected_revision_id' => null, 'title' => 'Historical permitted metadata', 'description' => 'Before transfer description'];
        foreach ([$students['owner'], $director, $actorFor('subdirector'), $successor] as $actor) {
            $denied('forbidden', fn () => $maintenance->execute($actor, $id, 'edited', $edit));
        }
        foreach ([['title' => ' '], ['title' => str_repeat('a', 256)], ['description' => str_repeat('a', 10001)], ['expected_revision_id' => 1], ['author_id' => $teacher->identityId]] as $bad) {
            $denied('invalid_input', fn () => $maintenance->execute($teacher, $id, 'edited', array_replace($edit, $bad)));
        }
        $first = $maintenance->execute($teacher, $id, 'edited', $edit);
        $assert($service->material($students['owner'], $id)['title'] === $edit['title']);
        $assert((array) $db->table('course_materials')->where('id', $id)->first() === $original);
        [$path] = $service->file($students['owner'], $id);
        $assert(file_get_contents($path) === $pdf);
        $assert($service->search($students['owner'], $assignment, 'Original immutable', null)['items'] === []);
        $assert($service->search($students['owner'], $assignment, 'Historical permitted', null)['items'][0]['id'] === $id);
        $denied('stale_material_revision', fn () => $maintenance->execute($teacher, $id, 'edited', $edit));
        $denied('no_change', fn () => $maintenance->execute($teacher, $id, 'edited', array_replace($edit, ['expected_revision_id' => $first['revision_id']])));
        $withdraw = $maintenance->execute($teacher, $id, 'withdrawn', ['expected_revision_id' => $first['revision_id']]);
        $assert($service->page($students['owner'], $assignment, null)['items'] === []);
        $assert($service->search($students['owner'], $assignment, '', null)['items'] === []);
        $denied('not_found', fn () => $service->file($students['owner'], $id));
        $assert($service->material($teacher, $id)['title'] === $edit['title']);
        $denied('invalid_transition', fn () => $maintenance->execute($teacher, $id, 'withdrawn', ['expected_revision_id' => $withdraw['revision_id']]));
        $restore = $maintenance->execute($teacher, $id, 'restored', ['expected_revision_id' => $withdraw['revision_id']]);
        $assert($service->material($students['owner'], $id)['title'] === $edit['title']);
        $history = $maintenance->revisions($teacher, $original, null);
        $assert(count($history['items']) === 3 && $history['original']['title'] === $original['title']);
        (new TransferStudent($db))->execute($vice, $ids['owner'], ['grade_id' => $grade, 'section_id' => $otherSection]);
        $current = $maintenance->execute($teacher, $id, 'edited', ['expected_revision_id' => $restore['revision_id'], 'title' => 'Private after transfer metadata', 'description' => 'New private unique token']);
        $assert($service->material($students['owner'], $id)['title'] === $edit['title']);
        $assert($service->search($students['owner'], $assignment, 'Private after transfer', null)['items'] === []);
        $assert($service->search($students['owner'], $assignment, 'New private unique', null)['items'] === []);
        $assert($service->search($students['owner'], $assignment, 'Historical permitted', null)['items'][0]['id'] === $id);
        $assert($service->search($teacher, $assignment, 'Private after transfer', null)['items'][0]['id'] === $id);
        $withdraw = $maintenance->execute($teacher, $id, 'withdrawn', ['expected_revision_id' => $current['revision_id']]);
        $denied('not_found', fn () => $service->file($students['owner'], $id));
        $restore = $maintenance->execute($teacher, $id, 'restored', ['expected_revision_id' => $withdraw['revision_id']]);
        $assert($service->material($students['owner'], $id)['description'] === 'Before transfer description');
        $assert((array) $db->table('course_materials')->where('id', $id)->first() === $original);
        $denied('integrity_conflict', fn () => $maintenance->execute($teacher, $id, 'edited', ['expected_revision_id' => $restore['revision_id'], 'title' => 'EVAL atomic material rollback verification', 'description' => null]));
        $baseRollback = $service->publish($teacher, $assignment, ['title' => 'Pointer insert rollback fixture', 'description' => null], $input, 'rollback.pdf');
        $denied('integrity_conflict', fn () => $maintenance->execute($teacher, $baseRollback, 'edited', ['expected_revision_id' => null, 'title' => 'EVAL atomic material rollback verification', 'description' => null]));
        $workers = [];
        foreach (['A', 'B'] as $letter) {
            $pipes = [];
            $process = proc_open([...evalWorkerPhp(), __DIR__.'/material-race-worker.php', $teacher->identityId, $id, $restore['revision_id'], $letter], [0 => ['file', evalNullDevice(), 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
            if (! is_resource($process)) {
                throw new RuntimeException('Race worker unavailable');
            }$workers[] = [$process, $pipes];
        }$results = [];
        foreach ($workers as [$process,$pipes]) {
            $out = stream_get_contents($pipes[1]);
            $err = stream_get_contents($pipes[2]);
            fclose($pipes[1]);
            fclose($pipes[2]);
            $assert(proc_close($process) === 0 && $err === '');
            $results[] = $out;
        }sort($results);
        $assert($results === ['COMMITTED', 'stale_material_revision']);
        $historyId = $service->publish($teacher, $assignment, ['title' => 'Material revision pagination fixture', 'description' => null], $input, 'history.pdf');
        $expected = null;
        for ($i = 0; $i < 52; $i++) {
            $expected = $maintenance->execute($teacher, $historyId, 'edited', ['expected_revision_id' => $expected, 'title' => 'Revision pagination '.$i, 'description' => null])['revision_id'];
        }$baseHistory = (array) $db->table('course_materials')->where('id', $historyId)->first();
        $page = $maintenance->revisions($teacher, $baseHistory, null);
        $next = $maintenance->revisions($teacher, $baseHistory, $page['next_after']);
        $assert(count($page['items']) === 50 && count($next['items']) === 2 && $next['next_after'] === null);
        $assert(array_intersect(array_column($page['items'], 'id'), array_column($next['items'], 'id')) === []);
        // Named synthetic closed-period setup under the guard, not normal publication.
        $fixturePeriod = (new AcademicPeriodCommands($db))->create($vice, ['name' => 'Closed maintenance fixture '.$suffix, 'start_on' => '2026-01-01', 'end_on' => '2026-12-31']);
        $fixtureAssignment = $assignments->create($vice, ['teacher_id' => $teacher->identityId, 'academic_period_id' => $fixturePeriod, 'instructional_entry_id' => $entry, 'grade_id' => $grade, 'section_id' => $section, 'effective_from' => $today, 'effective_until' => '2026-12-31']);
        $meta = (new MaterialFileValidator)->validate($input, 'closed.pdf');
        [$key,$lock] = $storage->finalize($input);
        try {
            $closed = (new AcademicWriteTransaction($db))->execute($vice->identityId, fn () => new AcademicLockSet(['academic_periods' => [$fixturePeriod], 'teaching_assignments' => [$fixtureAssignment], 'retained_identities' => [$teacher->identityId]]), fn () => true, function ($context, $boundary) use ($db, $fixturePeriod, $fixtureAssignment, $teacher, $meta, $key) {
                $db->table('academic_periods')->where('id', $fixturePeriod)->update(['state' => 'closed']);
                $db->table('teaching_assignments')->where('id', $fixtureAssignment)->update(['state' => 'active', 'operational_start_key' => $boundary->toServerKey()]);
                $material = (string) $db->table('course_materials')->insertGetId($meta + ['assignment_id' => $fixtureAssignment, 'author_id' => $teacher->identityId, 'title' => 'Closed maintenance material', 'description' => null, 'filename' => 'closed.pdf', 'storage_key' => $key, 'publication_key' => $boundary->toServerKey(), 'published_at' => $boundary->timestamp->format('Y-m-d H:i:s.u')]);

                return new AcademicMutationResult($material, []);
            });
        } finally {
            $storage->release($key, $lock);
        }
        $denied('forbidden', fn () => $maintenance->execute($teacher, $closed, 'edited', ['expected_revision_id' => null, 'title' => 'Denied closed-parent edit', 'description' => null]));
        $assert($service->material($teacher, $closed)['title'] === 'Closed maintenance material');
        (new ReplaceTeacher($db))->execute($vice, $assignment, ['teacher_id' => $successor->identityId]);
        $latest = $maintenance->current($id);
        $denied('forbidden', fn () => $maintenance->execute($teacher, $id, 'withdrawn', ['expected_revision_id' => (string) $latest['id']]));
        $denied('forbidden', fn () => $maintenance->execute($successor, $id, 'withdrawn', ['expected_revision_id' => (string) $latest['id']]));
        $assert((string) $service->material($successor, $id)['author_id'] === $teacher->identityId);
        $assert(! $maintenance->status($teacher, $original)['can_manage']);
        $assert(! $maintenance->status($successor, $original)['can_manage']);
        $controller = new MaterialController($db, $storage);
        $assert($controller->handle(Request::create('/academic/materials/'.$id.'/maintenance', 'GET'), $students['owner'])->getStatusCode() === 404);
        $assert($controller->handle(Request::create('/academic/materials/'.$id.'/maintenance', 'GET', ['author_id' => $teacher->identityId]), $teacher)->getStatusCode() === 422);
        $accounts->execute($vice, 'deactivated', $successor->identityId, []);
        $denied('forbidden', fn () => $service->material($successor, $id));
        foreach ([fn () => $db->table('material_revisions')->where('id', $first['revision_id'])->update(['title' => 'Forged']), fn () => $db->table('material_revisions')->where('id', $first['revision_id'])->delete(), fn () => $db->table('material_states')->where('material_id', $id)->update(['current_revision_id' => $first['revision_id']])] as $bad) {
            try {
                $bad();
                throw new RuntimeException('Protected revision changed');
            } catch (QueryException) {
                $assert(true);
            }
        }
        $assert((array) $db->table('course_materials')->where('id', $id)->first() === $original);
        echo json_encode(['checks' => $checks, 'retainedOriginal' => true, 'historicalMetadata' => true, 'withdrawRestore' => true, 'atomicRollback' => true, 'concurrentStaleDenial' => true, 'historyPagination' => true]).PHP_EOL;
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
