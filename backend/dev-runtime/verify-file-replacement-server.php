<?php

declare(strict_types=1);
use App\Application\Academic\AcademicCommandFailure;
use App\Application\Academic\Commands\AcademicCatalogCommands;
use App\Application\Academic\Commands\AcademicPeriodCommands;
use App\Application\Academic\Commands\CourseMaterials;
use App\Application\Academic\Commands\EnrollmentCommands;
use App\Application\Academic\Commands\MaterialFiles;
use App\Application\Academic\Commands\MaterialMaintenance;
use App\Application\Academic\Commands\MaterialObservations;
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
use App\Infrastructure\Persistence\Academic\MaterialFileValidator;
use Illuminate\Database\Capsule\Manager;
use Illuminate\Database\QueryException;

require __DIR__.'/config.php';
if (! evalDevBinding(getenv()) || getenv('EVAL_DB_ROLE') !== 'runtime') {
    exit(2);
}require dirname(__DIR__).'/bootstrap.php';
try {
    $db = Manager::connection();
    $checks = 0;
    $assert = function (bool $ok) use (&$checks) {
        if (! $ok) {
            fwrite(STDERR, 'File assertion '.($checks + 1).' failed'.PHP_EOL);
            throw new RuntimeException('File assertion failed');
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
        $login = 'files.'.$suffix.'.'.$name;
        $accounts->execute($vice, 'created', null, ['name' => 'File verification '.$name, 'username' => $login, 'role' => 'student']);
        $logins[$name] = $login;
        $students[$name] = $actorFor($login);
    }
    $accounts->execute($vice, 'created', null, ['name' => 'File verification successor', 'username' => 'files.teacher.'.$suffix, 'role' => 'teacher']);
    $successor = $actorFor('files.teacher.'.$suffix);
    $period = (string) $db->table('academic_periods')->where('state', 'active')->value('id');
    $today = (new DateTimeImmutable('now', new DateTimeZone('America/Lima')))->format('Y-m-d');
    $catalog = new AcademicCatalogCommands($db);
    $grade = $catalog->create($vice, 'grade', ['name' => 'File verification '.$suffix]);
    $section = $catalog->create($vice, 'section', ['name' => 'A', 'grade_id' => $grade]);
    $otherSection = $catalog->create($vice, 'section', ['name' => 'B', 'grade_id' => $grade]);
    $entry = $catalog->create($vice, 'entry', ['name' => 'File verification '.$suffix, 'kind' => 'subject']);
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
    $input = tempnam(dirname($root), 'file-input-');
    file_put_contents($input, $pdf);
    try {
        $files = new MaterialFiles($db, $storage);
        $observations = new MaterialObservations($db, $storage);
        $id = $service->publish($teacher, $assignment, ['title' => 'Retained file verification', 'description' => null], $input, 'original.pdf');
        $original = (array) $db->table('course_materials')->where('id', $id)->first();
        $snapshot = fn () => [$db->table('material_file_versions')->count(), $db->table('material_revisions')->count(), $db->table('material_states')->orderBy('material_id')->pluck('current_revision_id')->all(), $db->table('academic_lifecycle_events')->count(), (string) $db->table('academic_write_guard')->value('last_ordinal')];
        $denied = function (string $category, callable $fn) use ($snapshot, $assert) {
            $before = $snapshot();
            try {
                $fn();
                throw new RuntimeException('Expected file denial');
            } catch (AcademicCommandFailure|AcademicTransactionFailure $e) {
                $assert($e->category === $category);
            }$assert($snapshot() === $before);
        };
        $denied('no_change', fn () => $files->replace($teacher, $id, ['expected_revision_id' => null], $input, 'identical.pdf'));
        file_put_contents($input, str_replace('%PDF-1.4', '%PDF-1.5', $pdf));
        $new = file_get_contents($input);
        foreach ([$students['owner'], $students['inactive'], $director, $vice, $successor] as $actor) {
            $denied(in_array($actor, [$director, $vice, $successor], true) ? 'not_found' : 'forbidden', fn () => $files->replace($actor, $id, ['expected_revision_id' => null], $input, 'new.pdf'));
        }
        foreach ([['expected_revision_id' => 1], ['expected_revision_id' => null, 'author_id' => $teacher->identityId]] as $bad) {
            $denied('invalid_input', fn () => $files->replace($teacher, $id, $bad, $input, 'new.pdf'));
        }$denied('invalid_file', fn () => $files->replace($teacher, $id, ['expected_revision_id' => null], $input, 'forged.exe'));
        $observation = $observations->execute($vice, $id, 'observe', ['expected_revision_id' => null, 'body' => 'Observed original retained file'])['id'];
        $beforeProbes = glob($root.'/*');
        foreach (['revision rollback probe.pdf', 'file rollback probe.pdf', 'pointer rollback probe.pdf'] as $probe) {
            $denied('integrity_conflict', fn () => $files->replace($teacher, $id, ['expected_revision_id' => null], $input, $probe));
        }
        foreach (array_diff(glob($root.'/*'), $beforeProbes) as $candidate) {
            if (preg_match('/^[a-f0-9]{64}$/', basename($candidate))) {
                $assert(file_get_contents($candidate) === $new);
                $assert($storage->reconcile(basename($candidate), $db) === 'orphan_removed');
            }
        }
        $first = $files->replace($teacher, $id, ['expected_revision_id' => null], $input, 'before-transfer.pdf');
        $assert((array) $db->table('course_materials')->where('id', $id)->first() === $original);
        $assert($service->material($students['owner'], $id)['filename'] === 'before-transfer.pdf');
        [$path] = $service->file($students['owner'], $id);
        $assert(file_get_contents($path) === $new);
        [$path] = $files->file($teacher, $id, null);
        $assert(file_get_contents($path) === $pdf);
        [$path] = $files->file($vice, $id, null, true);
        $assert(file_get_contents($path) === $pdf);
        $denied('stale_material_revision', fn () => $files->replace($teacher, $id, ['expected_revision_id' => null], $input, 'stale.pdf'));
        $denied('stale_material_revision', fn () => $observations->execute($teacher, $observation, 'reply', ['expected_event_id' => null, 'expected_revision_id' => null, 'body' => 'Stale file response']));
        $assert($observations->detail($vice, $observation)['observed_revision_id'] === null);
        (new TransferStudent($db))->execute($vice, $ids['owner'], ['grade_id' => $grade, 'section_id' => $otherSection]);
        file_put_contents($input, str_replace('%PDF-1.4', '%PDF-1.6', $pdf));
        $later = file_get_contents($input);
        $second = $files->replace($teacher, $id, ['expected_revision_id' => $first['revision_id']], $input, 'private-after-transfer.pdf');
        $assert($service->material($students['owner'], $id)['filename'] === 'before-transfer.pdf');
        [$path] = $service->file($students['owner'], $id);
        $assert(file_get_contents($path) === $new);
        $assert($service->search($students['owner'], $assignment, 'private-after-transfer', null)['items'] === []);
        $assert($service->search($students['owner'], $assignment, 'before-transfer', null)['items'][0]['id'] === $id);
        $assert($service->search($teacher, $assignment, 'private-after-transfer', null)['items'][0]['id'] === $id);
        $denied('not_found', fn () => $files->file($students['owner'], $id, $second['revision_id']));
        [$path] = $files->file($students['owner'], $id, $first['revision_id']);
        $assert(file_get_contents($path) === $new);
        $denied('not_found', fn () => $files->page($students['owner'], $id, null));
        $denied('not_found', fn () => $files->file($director, $id, null));
        $denied('not_found', fn () => $files->file($teacher, $id, null, true));
        $reply = $observations->execute($teacher, $observation, 'reply', ['expected_event_id' => null, 'expected_revision_id' => $second['revision_id'], 'body' => 'Response references replacement'])['event_id'];
        $assert($observations->detail($vice, $observation)['reply']['revision_id'] === $second['revision_id']);
        [$path] = $files->file($vice, $id, $second['revision_id'], true);
        $assert(file_get_contents($path) === $later);
        $withdraw = $maintenance->execute($teacher, $id, 'withdrawn', ['expected_revision_id' => $second['revision_id']]);
        $denied('not_found', fn () => $files->file($students['owner'], $id, $first['revision_id']));
        $denied('invalid_transition', fn () => $files->replace($teacher, $id, ['expected_revision_id' => $withdraw['revision_id']], $input, 'withdrawn.pdf'));
        [$path] = $observations->file($vice, $id);
        $assert(file_get_contents($path) === $later);
        $restore = $maintenance->execute($teacher, $id, 'restored', ['expected_revision_id' => $withdraw['revision_id']]);
        [$path] = $service->file($students['owner'], $id);
        $assert(file_get_contents($path) === $new);
        $edited = $maintenance->execute($teacher, $id, 'edited', ['expected_revision_id' => $restore['revision_id'], 'title' => 'Metadata keeps current replacement', 'description' => null]);
        [$path] = $service->file($teacher, $id);
        $assert(file_get_contents($path) === $later);
        file_put_contents($input, str_replace('%PDF-1.4', '%PDF-1.7', $pdf));
        $workers = [];
        foreach (['A', 'B'] as $letter) {
            $pipes = [];
            $proc = proc_open([...evalWorkerPhp(), __DIR__.'/file-race-worker.php', $teacher->identityId, $id, $edited['revision_id'], $input, $letter], [0 => ['file', evalNullDevice(), 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
            if (! is_resource($proc)) {
                throw new RuntimeException('File race unavailable');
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
        $assert($results === ['COMMITTED', 'stale_material_revision']);
        $current = $maintenance->current($id);
        for ($i = 0; $i < 49; $i++) {
            file_put_contents($input, str_replace('%PDF-1.4', '%PDF-1.4\n% version '.$i, $pdf));
            $result = $files->replace($teacher, $id, ['expected_revision_id' => (string) $current['id']], $input, 'paged-'.$i.'.pdf');
            $current = $maintenance->current($id);
        }$page = $files->page($teacher, $id, null);
        $next = $files->page($teacher, $id, $page['next_after']);
        $assert(count($page['items']) === 50 && count($next['items']) === 2 && $next['next_after'] === null);
        $assert(array_intersect(array_column($page['items'], 'revision_id'), array_column($next['items'], 'revision_id')) === []);
        $assert($files->page($vice, $id, null, true)['original']['filename'] === 'original.pdf');
        foreach ($db->table('material_file_versions')->where('material_id', $id)->get() as $f) {
            $assert($storage->reconcile($f->storage_key, $db) === 'retained');
        }$assert($storage->verify($original) !== '');
        $assert((array) $db->table('course_materials')->where('id', $id)->first() === $original);
        (new ReplaceTeacher($db))->execute($vice, $assignment, ['teacher_id' => $successor->identityId]);
        $denied('forbidden', fn () => $files->replace($teacher, $id, ['expected_revision_id' => (string) $current['id']], $input, 'closed.pdf'));
        $denied('forbidden', fn () => $files->replace($successor, $id, ['expected_revision_id' => (string) $current['id']], $input, 'successor.pdf'));
        [$path] = $files->file($successor, $id, null);
        $assert(file_get_contents($path) === $pdf);
        $denied('not_found', fn () => $observations->detail($successor, $observation));
        $assert($observations->detail($teacher, $observation)['reply']['revision_id'] === $second['revision_id']);
        $accounts->execute($vice, 'deactivated', $successor->identityId, []);
        $denied('forbidden', fn () => $files->file($successor, $id, null));
        foreach ([fn () => $db->table('material_file_versions')->where('material_id', $id)->update(['filename' => 'Forged']), fn () => $db->table('material_file_versions')->where('material_id', $id)->delete()] as $bad) {
            try {
                $bad();
                throw new RuntimeException('Retained file mutated');
            } catch (QueryException) {
                $assert(true);
            }
        }
        // Guarded synthetic closed-parent fixture, not normal publication into a closed period.
        $closedPeriod = (new AcademicPeriodCommands($db))->create($vice, ['name' => 'Closed file verification '.$suffix, 'start_on' => '2026-01-01', 'end_on' => '2026-12-31']);
        $closedAssignment = $assignments->create($vice, ['teacher_id' => $teacher->identityId, 'academic_period_id' => $closedPeriod, 'instructional_entry_id' => $entry, 'grade_id' => $grade, 'section_id' => $section, 'effective_from' => $today, 'effective_until' => '2026-12-31']);
        $meta = (new MaterialFileValidator)->validate($input, 'closed.pdf');
        [$fileKey,$lock] = $storage->finalize($input);
        try {
            $closed = (new AcademicWriteTransaction($db))->execute($vice->identityId, fn () => new AcademicLockSet(['academic_periods' => [$closedPeriod], 'teaching_assignments' => [$closedAssignment]]), fn () => true, function ($context, $boundary) use ($db, $closedPeriod, $closedAssignment, $meta, $fileKey, $teacher) {
                $db->table('academic_periods')->where('id', $closedPeriod)->update(['state' => 'closed']);
                $db->table('teaching_assignments')->where('id', $closedAssignment)->update(['state' => 'active', 'operational_start_key' => $boundary->toServerKey()]);
                $id = (string) $db->table('course_materials')->insertGetId($meta + ['assignment_id' => $closedAssignment, 'author_id' => $teacher->identityId, 'title' => 'Closed parent file fixture', 'description' => null, 'filename' => 'closed.pdf', 'storage_key' => $fileKey, 'publication_key' => $boundary->toServerKey(), 'published_at' => $boundary->timestamp->format('Y-m-d H:i:s.u')]);

                return new AcademicMutationResult($id, []);
            });
        } finally {
            $storage->release($fileKey, $lock);
        }$denied('forbidden', fn () => $files->replace($teacher, $closed, ['expected_revision_id' => null], $input, 'closed-denied.pdf'));
        [$path] = $files->file($teacher, $closed, null);
        $assert(file_get_contents($path) === file_get_contents($input));
        echo json_encode(['checks' => $checks, 'retainedFiles' => true, 'historicalPrivacy' => true, 'observedFileContext' => true, 'rollback' => true, 'concurrentStaleDenial' => true, 'pagination' => true, 'reconciliation' => true]).PHP_EOL;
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
