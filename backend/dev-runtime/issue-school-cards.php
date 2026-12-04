<?php

declare(strict_types=1);

// Registers the school's own student ID cards from the roster export. Run through
// `manage-dev.ps1 -Command issue-school-cards` (docs/student-qr-access.md); prints a JSON summary.
require __DIR__.'/config.php';
if (! evalDevBinding(getenv()) || getenv('EVAL_DB_ROLE') !== 'runtime') {
    exit(2);
}
require dirname(__DIR__).'/bootstrap.php';

use App\Application\Academic\AcademicCommandFailure;
use App\Application\Accounts\StudentAccess\SchoolRoster;
use App\Application\Accounts\StudentAccess\StudentAccessService;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Authentication\CredentialRevision;
use App\Infrastructure\Observability\EvalLog;

$fail = function (string $category, ?Throwable $error = null): never {
    $correlation = EvalLog::newCorrelationId();
    EvalLog::error($correlation, 'school_cards_'.$category, $error);
    fwrite(STDERR, "School cards not issued: {$category} (correlation {$correlation}).".PHP_EOL);
    exit(1);
};
try {
    $csvPath = (string) getenv('EVAL_ROSTER_CSV');
    $sections = array_values(array_filter(array_map('trim', explode(',', (string) getenv('EVAL_ROSTER_SECTIONS')))));
    $issuedBy = (string) getenv('EVAL_ROSTER_ISSUED_BY');
    $expected = (string) getenv('EVAL_ROSTER_EXPECTED_DATABASE');
    $dryRun = getenv('EVAL_ROSTER_DRY_RUN') === '1';
    if ($csvPath === '' || ! is_file($csvPath) || $sections === [] || $issuedBy === '' || $expected === '') {
        $fail('missing_input');
    }
    $db = Illuminate\Database\Capsule\Manager::connection();
    // The server's saved state decides the database; the operator must name it so a write never lands elsewhere.
    if ($expected !== $db->getDatabaseName()) {
        $fail('database_mismatch');
    }
    $credential = $db->table('local_credentials')->where('login', $issuedBy)->first(['id', 'password']);
    if (! $credential) {
        $fail('unknown_issuer');
    }
    $actor = new AuthenticatedActor((string) $credential->id, $db->table('local_role_grants')->where('identity_id', $credential->id)->pluck('role')->all(),
        CredentialRevision::current($db, (string) $credential->id, (string) $credential->password));
    try {
        $roster = SchoolRoster::parse((string) file_get_contents($csvPath), $sections);
    } catch (InvalidArgumentException $error) {
        $fail('invalid_roster', $error);
    }
    $result = (new StudentAccessService($db))->issueSchoolCards($actor, $roster['rows'], $dryRun);
    echo json_encode([
        'database' => $db->getDatabaseName(),
        'dry_run' => $dryRun,
        'sections' => $sections,
        'roster_rows' => count($roster['rows']) + count($roster['rejected']),
        'issued' => count($result['issued']),
        'rejected' => array_merge($roster['rejected'], $result['rejected']),
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), PHP_EOL;
} catch (AcademicCommandFailure $error) {
    $fail($error->category, $error);
} catch (Throwable $error) {
    $fail('failed', $error);
}
