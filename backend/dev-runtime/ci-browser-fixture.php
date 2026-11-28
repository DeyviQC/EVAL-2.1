<?php

declare(strict_types=1);

use App\Application\Academic\Commands\ActivityDelivery;
use App\Application\Academic\Commands\EnrollmentCommands;
use App\Application\Academic\Commands\TeachingAssignmentCommands;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Authentication\CredentialRevision;
use App\Infrastructure\Persistence\Academic\LocalMaterialStorage;
use Illuminate\Database\Capsule\Manager;

/**
 * Browser-check fixture for the CI smoke job: after ci-prepare.php, gives the seeded teacher one
 * active assignment (2.º B, Matemática), enrolls the seeded student there, publishes one activity
 * and submits one text delivery, so the accessibility check can open those screens.
 * Uses the same domain commands as the server verifiers. Idempotent.
 */
require __DIR__.'/config.php';
if (! evalDevBinding(getenv()) || getenv('EVAL_DB_ROLE') !== 'runtime') {
    throw new RuntimeException('Invalid browser fixture binding');
}
require dirname(__DIR__).'/bootstrap.php';

$stage = 'actors';
try {
    $db = Manager::connection();
    $actorFor = function (string $login) use ($db): AuthenticatedActor {
        $row = $db->table('local_credentials')->where('login', $login)->first();
        if (! $row) {
            throw new RuntimeException("Seeded account $login not found; run ci-prepare.php first");
        }

        return new AuthenticatedActor((string) $row->id, $db->table('local_role_grants')->where('identity_id', $row->id)->pluck('role')->all(), CredentialRevision::current($db, (string) $row->id, $row->password));
    };
    $vice = $actorFor('subdirector');
    $teacher = $actorFor('docente');
    $student = $actorFor('estudiante');
    $title = 'Actividad de verificación de accesibilidad';

    $stage = 'lookup';
    $period = (string) $db->table('academic_periods')->where('state', 'active')->value('id');
    $grade = (string) $db->table('grades')->where('name', '2.º')->value('id');
    $section = (string) $db->table('sections')->where('grade_id', $grade)->where('name', 'B')->value('id');
    $entry = (string) $db->table('instructional_entries')->where('name', 'Matemática')->value('id');
    if ($period === '' || $grade === '' || $section === '' || $entry === '') {
        throw new RuntimeException('Catalog seed missing; run ci-prepare.php first');
    }
    $today = (new DateTimeImmutable('now', new DateTimeZone('America/Lima')))->format('Y-m-d');
    $periodEnd = (string) $db->table('academic_periods')->where('id', $period)->value('end_on');

    $stage = 'assignment';
    $assignment = (string) $db->table('teaching_assignments')->where('teacher_id', $teacher->identityId)->where('section_id', $section)->where('instructional_entry_id', $entry)->where('state', 'active')->value('id');
    if ($assignment === '') {
        $commands = new TeachingAssignmentCommands($db);
        $assignment = $commands->create($vice, ['teacher_id' => $teacher->identityId, 'academic_period_id' => $period, 'instructional_entry_id' => $entry, 'grade_id' => $grade, 'section_id' => $section, 'effective_from' => $today, 'effective_until' => $periodEnd]);
        $commands->activate($vice, $assignment);
    }

    $stage = 'enrollment';
    if (! $db->table('student_enrollments')->where('student_id', $student->identityId)->where('section_id', $section)->exists()) {
        (new EnrollmentCommands($db))->create($vice, ['student_id' => $student->identityId, 'academic_period_id' => $period, 'grade_id' => $grade, 'section_id' => $section, 'effective_from' => $today]);
    }

    $stage = 'activity';
    $service = new ActivityDelivery($db, new LocalMaterialStorage(dirname(__DIR__, 2).'/.local/eval-dev/deliveries'));
    $activity = (string) $db->table('activity_contents')->where('title', $title)->value('activity_id');
    if ($activity === '') {
        $activity = (string) $service->write($teacher, 'publish', $assignment, ['title' => $title, 'instructions' => 'Responde en una oración.', 'due_on' => $periodEnd])['id'];
        $service->write($student, 'submit', $activity, ['answer' => 'Respuesta de verificación.']);
    }

    echo json_encode(['status' => 'OK', 'assignment' => $assignment, 'activity' => $activity]).PHP_EOL;
} catch (Throwable $e) {
    fwrite(STDERR, "Browser fixture failed at stage '$stage': ".$e->getMessage().PHP_EOL);
    exit(1);
}
