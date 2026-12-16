<?php

declare(strict_types=1);

namespace Tests\Feature\Authentication;

use App\Application\Academic\AcademicCommandFailure;
use App\Application\Accounts\StudentAccess\StudentAccessService;
use App\Application\Accounts\StudentAccess\StudentQrResolver;
use App\Application\Accounts\StudentAccess\StudentQrResolvers;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Authentication\CredentialRevision;
use App\Infrastructure\Authentication\LocalSessionAuthentication;
use App\Infrastructure\Authentication\StudentQuickLogin;
use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Connection;
use Illuminate\Encryption\Encrypter;
use Illuminate\Hashing\BcryptHasher;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

final class StudentQuickLoginTest extends TestCase
{
    private Connection $db;

    private Connection $migration;

    private LocalSessionAuthentication $app;

    private ?string $cookie = null;

    private ?string $csrf = null;

    private string $student;

    private string $dni;

    private string $vice;

    private string $teacher;

    private string $section;

    private int $now;

    protected function setUp(): void
    {
        $this->db = DB::connection();
        $this->migration = DB::connection('migration');
        $this->assertSame('eval_auth_test', $this->db->getDatabaseName());
        $hasher = new BcryptHasher(['rounds' => 4]);
        $this->now = time();
        $this->app = new LocalSessionAuthentication($this->db, new Encrypter(random_bytes(32), 'AES-256-CBC'), 'https://eval.test,https://docentes.test', 5, 3, 60, $hasher,
            new StudentQuickLogin($this->db, StudentQrResolvers::fromConfiguration($this->db, 'eval'), ['https://eval.test'], fn () => $this->now));
        $person = function (string $role, ?string $login = null) use ($hasher): string {
            $id = (string) $this->migration->table('retained_identities')->insertGetId(['credential_status' => 'active']);
            $this->migration->table('local_credentials')->insert(['id' => $id, 'login' => $login ?? ('fx-'.bin2hex(random_bytes(6))), 'password' => $hasher->make($login ?? 'secret')]);
            $this->migration->table('local_role_grants')->insert(['identity_id' => $id, 'role' => $role]);
            $this->migration->table('retained_identity_profiles')->insert(['identity_id' => $id, 'display_name' => ucfirst($role).' '.$id]);

            return $id;
        };
        $this->dni = (string) random_int(10000000, 99999999);
        $this->student = $person('student', $this->dni);
        $this->vice = $person('vice_principal');
        $this->teacher = $person('teacher');
        $period = $this->migration->table('academic_periods')->where('state', 'active')->value('id')
            ?? $this->migration->table('academic_periods')->insertGetId(['name' => 'P', 'name_key' => 'p'.bin2hex(random_bytes(4)), 'start_on' => '2026-01-01', 'end_on' => '2026-12-31', 'state' => 'active']);
        $grade = $this->migration->table('grades')->insertGetId(['name' => '1', 'name_key' => 'g'.bin2hex(random_bytes(6)), 'is_active' => 1]);
        $this->section = (string) $this->migration->table('sections')->insertGetId(['name' => 'A', 'name_key' => 's'.bin2hex(random_bytes(6)), 'is_active' => 1, 'grade_id' => $grade]);
        $this->migration->table('student_enrollments')->insert(['student_id' => $this->student, 'academic_period_id' => $period, 'grade_id' => $grade,
            'section_id' => $this->section, 'state' => 'active', 'effective_from' => '2026-01-01', 'operational_start_key' => random_int(1, PHP_INT_MAX)]);
    }

    private function actor(string $id): AuthenticatedActor
    {
        return new AuthenticatedActor($id, [], CredentialRevision::current($this->db, $id, (string) $this->db->table('local_credentials')->where('id', $id)->value('password')));
    }

    private function request(string $path, string $method = 'GET', array $body = [], string $host = 'eval.test', array $server = []): Response
    {
        $request = Request::create('https://'.$host.$path, $method, [], $this->cookie === null ? [] : [LocalSessionAuthentication::COOKIE => $this->cookie], [],
            array_replace(['CONTENT_TYPE' => 'application/json', 'HTTP_ORIGIN' => 'https://'.$host, 'HTTP_X_CSRF_TOKEN' => $this->csrf ?? '', 'REMOTE_ADDR' => '10.0.0.'.random_int(1, 250)], $server), json_encode($body));
        $response = $this->app->handle($request, fn ($actor) => new JsonResponse(['id' => $actor->identityId, 'roles' => $actor->roles]));
        foreach ($response->headers->getCookies() as $cookie) {
            $this->cookie = $cookie->getValue();
        }
        $data = json_decode((string) $response->getContent(), true);
        if (isset($data['csrf_token'])) {
            $this->csrf = $data['csrf_token'];
        }

        return $response;
    }

    private function issue(): array
    {
        $cards = (new StudentAccessService($this->db))->issue($this->actor($this->vice), $this->section, [])['cards'];
        $this->assertCount(1, $cards);
        $this->assertSame($this->student, $cards[0]['id']);
        $this->assertSame($this->dni, $cards[0]['dni']);

        return $cards[0];
    }

    public function test_qr_card_signs_in_the_student_and_only_hash_is_stored(): void
    {
        $card = $this->issue();
        $this->assertMatchesRegularExpression('/^EVAL1:[A-Za-z0-9_-]{43}$/', $card['code']);
        $this->assertFalse($this->db->table('student_access_cards')->where('token_hash', $card['code'])->exists());
        $this->request('/auth/session');
        $this->assertSame(200, $this->request('/auth/qr-login', 'POST', ['code' => $card['code']])->getStatusCode());
        $me = json_decode((string) $this->request('/protected')->getContent(), true);
        $this->assertSame($this->student, $me['id']);
        $this->assertSame(['student'], $me['roles']);
    }

    public function test_reissue_and_revoke_invalidate_old_cards(): void
    {
        $first = $this->issue();
        $second = $this->issue();
        $this->request('/auth/session');
        $this->assertSame(401, $this->request('/auth/qr-login', 'POST', ['code' => $first['code']])->getStatusCode());
        (new StudentAccessService($this->db))->revoke($this->actor($this->vice), $this->student);
        $this->request('/auth/session');
        $this->assertSame(401, $this->request('/auth/qr-login', 'POST', ['code' => $second['code']])->getStatusCode());
        $this->request('/auth/session');
        $this->assertSame(401, $this->request('/auth/pin-login', 'POST', ['dni' => $this->dni, 'pin' => $second['pin']])->getStatusCode());
    }

    public function test_qr_and_pin_are_refused_outside_the_school_network(): void
    {
        $card = $this->issue();
        $this->request('/auth/session', 'GET', [], 'docentes.test');
        $this->assertSame(403, $this->request('/auth/qr-login', 'POST', ['code' => $card['code']], 'docentes.test')->getStatusCode());
        $this->request('/auth/session');
        $this->assertSame(403, $this->request('/auth/qr-login', 'POST', ['code' => $card['code']], 'eval.test', ['HTTP_CF_RAY' => 'abc'])->getStatusCode());
        $this->assertSame(403, $this->request('/auth/pin-login', 'POST', ['dni' => $this->dni, 'pin' => $card['pin']], 'eval.test', ['HTTP_CF_CONNECTING_IP' => '1.2.3.4'])->getStatusCode());
    }

    public function test_pin_fallback_locks_after_repeated_failures(): void
    {
        $card = $this->issue();
        $wrong = $card['pin'] === '5827' ? '5828' : '5827';
        $this->request('/auth/session');
        for ($i = 0; $i < StudentQuickLogin::PIN_FAILURES_BEFORE_LOCK; $i++) {
            $this->assertSame(401, $this->request('/auth/pin-login', 'POST', ['dni' => $this->dni, 'pin' => $wrong])->getStatusCode());
            $this->request('/auth/session');
        }
        $locked = $this->request('/auth/pin-login', 'POST', ['dni' => $this->dni, 'pin' => $card['pin']]);
        $this->assertSame(429, $locked->getStatusCode());
        $this->assertSame((string) StudentQuickLogin::PIN_LOCK_SECONDS, $locked->headers->get('Retry-After'));
        $this->now += StudentQuickLogin::PIN_LOCK_SECONDS + 1;
        $this->request('/auth/session');
        $this->assertSame(200, $this->request('/auth/pin-login', 'POST', ['dni' => $this->dni, 'pin' => $card['pin']])->getStatusCode());
        $this->assertSame($this->student, json_decode((string) $this->request('/protected')->getContent(), true)['id']);
    }

    public function test_pin_guessing_is_limited_per_device_not_for_the_whole_school(): void
    {
        $card = $this->issue();
        $guesser = ['REMOTE_ADDR' => '10.50.'.random_int(0, 250).'.'.random_int(1, 250)];
        $this->request('/auth/session', 'GET', [], 'eval.test', $guesser);
        for ($i = 0; $i < StudentQuickLogin::PIN_DEVICE_FAILURES; $i++) {
            $unknown = (string) random_int(10000000, 99999999);
            $this->assertSame(401, $this->request('/auth/pin-login', 'POST', ['dni' => $unknown, 'pin' => '0000'], 'eval.test', $guesser)->getStatusCode());
            $this->request('/auth/session', 'GET', [], 'eval.test', $guesser);
        }
        $refused = $this->request('/auth/pin-login', 'POST', ['dni' => $this->dni, 'pin' => $card['pin']], 'eval.test', $guesser);
        $this->assertSame(429, $refused->getStatusCode());
        $this->assertSame((string) StudentQuickLogin::PIN_DEVICE_WINDOW, $refused->headers->get('Retry-After'));
        // Every other tablet in the school keeps signing in with DNI + PIN.
        $this->cookie = null;
        $this->csrf = null;
        $this->request('/auth/session');
        $this->assertSame(200, $this->request('/auth/pin-login', 'POST', ['dni' => $this->dni, 'pin' => $card['pin']])->getStatusCode());
    }

    public function test_student_password_login_closes_once_a_card_is_issued(): void
    {
        $this->request('/auth/session');
        $this->assertSame(200, $this->request('/auth/login', 'POST', ['login' => $this->dni, 'password' => $this->dni])->getStatusCode());
        $this->request('/auth/logout', 'POST');
        $this->issue();
        $this->request('/auth/session');
        $this->assertSame(403, $this->request('/auth/login', 'POST', ['login' => $this->dni, 'password' => $this->dni])->getStatusCode());
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
    }

    public function test_staff_accounts_cannot_use_quick_login(): void
    {
        $this->expectException(AcademicCommandFailure::class);
        (new StudentAccessService($this->db))->issue($this->actor($this->teacher), $this->section, []);
    }

    public function test_teacher_with_active_assignment_cannot_manage_cards(): void
    {
        $section = $this->db->table('sections')->where('id', $this->section)->first();
        $period = $this->db->table('academic_periods')->where('state', 'active')->value('id');
        $entry = $this->migration->table('instructional_entries')->insertGetId(['name' => 'Mat', 'name_key' => 'e'.bin2hex(random_bytes(6)), 'is_active' => 1, 'kind' => 'subject']);
        $this->migration->table('teaching_assignments')->insert(['teacher_id' => $this->teacher, 'academic_period_id' => $period, 'instructional_entry_id' => $entry,
            'grade_id' => $section->grade_id, 'section_id' => $this->section, 'state' => 'active', 'effective_from' => '2026-01-01', 'operational_start_key' => random_int(1, PHP_INT_MAX)]);
        $service = new StudentAccessService($this->db);
        $actor = $this->actor($this->teacher);
        foreach ([fn () => $service->sections($actor), fn () => $service->classroom($actor, $this->section),
            fn () => $service->issue($actor, $this->section, []), fn () => $service->revoke($actor, $this->student)] as $command) {
            try {
                $command();
                $this->fail('Teacher must not manage student credentials');
            } catch (AcademicCommandFailure $failure) {
                $this->assertSame('forbidden', $failure->category);
            }
        }
    }

    public function test_vice_principal_lists_every_active_section_ordered_by_grade(): void
    {
        $items = (new StudentAccessService($this->db))->sections($this->actor($this->vice))['items'];
        $this->assertContains($this->section, array_column($items, 'id'));
        $this->assertSame(count($items), count(array_unique(array_column($items, 'id'))), 'each section once');
    }

    private function withSchoolCards(): void
    {
        $this->app = new LocalSessionAuthentication($this->db, new Encrypter(random_bytes(32), 'AES-256-CBC'), 'https://eval.test,https://docentes.test', 5, 3, 60, new BcryptHasher(['rounds' => 4]),
            new StudentQuickLogin($this->db, StudentQrResolvers::fromConfiguration($this->db, 'school,eval'), ['https://eval.test'], fn () => $this->now));
        $this->cookie = null;
        $this->csrf = null;
    }

    private function schoolNumber(): string
    {
        return (string) random_int(100000, 999999);
    }

    private function issueSchoolCard(string $number, ?string $dni = null, bool $dryRun = false): array
    {
        return (new StudentAccessService($this->db))->issueSchoolCards($this->actor($this->vice),
            [['line' => 2, 'number' => $number, 'dni' => $dni ?? $this->dni, 'name' => 'Roster name', 'grade' => 'PRIMERO', 'section' => 'A']], $dryRun);
    }

    private function signInWithCard(string $scanned, array $server = []): Response
    {
        $this->cookie = null;
        $this->csrf = null;
        $this->request('/auth/session', 'GET', [], 'eval.test', $server);

        return $this->request('/auth/qr-login', 'POST', ['code' => $scanned], 'eval.test', $server);
    }

    public function test_school_card_signs_in_the_student_with_or_without_leading_zeros(): void
    {
        $number = $this->schoolNumber();
        $result = $this->issueSchoolCard($number);
        $this->assertSame([['line' => 2, 'number' => $number, 'student_id' => $this->student, 'name' => 'Student '.$this->student]], $result['issued']);
        $this->assertSame([], $result['rejected']);
        $this->assertTrue($this->db->table('student_access_cards')->where('identity_id', $this->student)->whereNull('revoked_at')
            ->where('source', 'school')->where('token_hash', hash('sha256', 'school:'.$number))->exists());
        $this->withSchoolCards();
        foreach ([$number, '0'.$number] as $scanned) {
            $this->assertSame(200, $this->signInWithCard($scanned)->getStatusCode(), $scanned);
            $this->assertSame($this->student, json_decode((string) $this->request('/protected')->getContent(), true)['id']);
        }
    }

    public function test_school_card_sign_in_is_audited(): void
    {
        $dir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'eval-card-audit-'.bin2hex(random_bytes(4));
        mkdir($dir);
        putenv('EVAL_LOG_DIR='.$dir);
        try {
            $number = $this->schoolNumber();
            $this->issueSchoolCard($number);
            $this->withSchoolCards();
            $this->assertSame(200, $this->signInWithCard($number, ['REMOTE_ADDR' => '192.168.100.151'])->getStatusCode());
            $events = array_map(fn ($l) => json_decode($l, true), file($dir.DIRECTORY_SEPARATOR.'audit-'.gmdate('Y-m-d').'.log', FILE_IGNORE_NEW_LINES) ?: []);
            $logins = array_values(array_filter($events, fn ($e) => $e['event'] === 'school_card_login'));
            $this->assertCount(1, $logins);
            $this->assertSame($this->student, $logins[0]['student_id']);
            $this->assertSame('192.168.100.151', $logins[0]['client_ip']);
            $this->assertCount(1, array_filter($events, fn ($e) => $e['event'] === 'school_card_issued' && $e['student_id'] === $this->student));
        } finally {
            array_map('unlink', glob($dir.DIRECTORY_SEPARATOR.'*') ?: []);
            rmdir($dir);
            putenv('EVAL_LOG_DIR');
        }
    }

    public function test_school_cards_work_only_when_the_source_is_enabled(): void
    {
        $number = $this->schoolNumber();
        $this->issueSchoolCard($number);
        $this->assertSame(401, $this->signInWithCard($number)->getStatusCode(), 'default sources accept EVAL cards only');
        $this->withSchoolCards();
        $this->assertSame(200, $this->signInWithCard($number)->getStatusCode());
    }

    public function test_unknown_or_revoked_school_cards_are_refused(): void
    {
        $number = $this->schoolNumber();
        $this->issueSchoolCard($number);
        $this->withSchoolCards();
        $this->assertSame(401, $this->signInWithCard((string) ((int) $number + 1))->getStatusCode());
        (new StudentAccessService($this->db))->revoke($this->actor($this->vice), $this->student);
        $this->assertSame(401, $this->signInWithCard($number)->getStatusCode());
    }

    public function test_school_card_is_refused_outside_the_school_network(): void
    {
        $number = $this->schoolNumber();
        $this->issueSchoolCard($number);
        $this->withSchoolCards();
        $this->assertSame(403, $this->signInWithCard($number, ['HTTP_CF_RAY' => 'abc'])->getStatusCode());
    }

    public function test_school_card_keeps_student_password_login_open(): void
    {
        $this->issueSchoolCard($this->schoolNumber());
        $this->request('/auth/session');
        $this->assertSame(200, $this->request('/auth/login', 'POST', ['login' => $this->dni, 'password' => $this->dni])->getStatusCode());
    }

    public function test_school_card_issue_dry_run_writes_nothing(): void
    {
        $result = $this->issueSchoolCard($this->schoolNumber(), null, true);
        $this->assertCount(1, $result['issued']);
        $this->assertFalse($this->db->table('student_access_cards')->where('identity_id', $this->student)->exists());
    }

    public function test_school_card_issue_rejects_unknown_staff_and_taken_numbers(): void
    {
        $number = $this->schoolNumber();
        $this->issueSchoolCard($number);
        $other = (string) random_int(10000000, 99999999);
        $otherId = (string) $this->migration->table('retained_identities')->insertGetId(['credential_status' => 'active']);
        $this->migration->table('local_credentials')->insert(['id' => $otherId, 'login' => $other, 'password' => 'x']);
        $this->migration->table('local_role_grants')->insert(['identity_id' => $otherId, 'role' => 'student']);
        $this->migration->table('student_enrollments')->insert(['student_id' => $otherId, 'academic_period_id' => $this->db->table('academic_periods')->where('state', 'active')->value('id'),
            'grade_id' => $this->db->table('sections')->where('id', $this->section)->value('grade_id'), 'section_id' => $this->section, 'state' => 'active',
            'effective_from' => '2026-01-01', 'operational_start_key' => random_int(1, PHP_INT_MAX)]);
        $teacherDni = (string) random_int(10000000, 99999999);
        $teacherId = (string) $this->migration->table('retained_identities')->insertGetId(['credential_status' => 'active']);
        $this->migration->table('local_credentials')->insert(['id' => $teacherId, 'login' => $teacherDni, 'password' => 'x']);
        $this->migration->table('local_role_grants')->insert(['identity_id' => $teacherId, 'role' => 'teacher']);
        $result = (new StudentAccessService($this->db))->issueSchoolCards($this->actor($this->vice), [
            ['line' => 2, 'number' => $this->schoolNumber(), 'dni' => '00000001', 'name' => 'Nobody', 'grade' => 'PRIMERO', 'section' => 'A'],
            ['line' => 3, 'number' => $this->schoolNumber(), 'dni' => $teacherDni, 'name' => 'Teacher', 'grade' => 'PRIMERO', 'section' => 'A'],
            ['line' => 4, 'number' => $number, 'dni' => $other, 'name' => 'Other student', 'grade' => 'PRIMERO', 'section' => 'A'],
        ]);
        $this->assertSame([], $result['issued']);
        $this->assertSame([['line' => 2, 'reason' => 'student_not_found'], ['line' => 3, 'reason' => 'not_a_student'], ['line' => 4, 'reason' => 'number_in_use']], $result['rejected']);
    }

    public function test_school_card_replaces_an_eval_card_and_reissuing_is_idempotent(): void
    {
        $card = $this->issue();
        $number = $this->schoolNumber();
        $this->issueSchoolCard($number);
        $this->assertCount(1, $this->issueSchoolCard($number)['issued'], 'running the roster again keeps the same card');
        $this->withSchoolCards();
        $this->assertSame(401, $this->signInWithCard($card['code'])->getStatusCode(), 'the EVAL card was replaced');
        $this->assertSame(200, $this->signInWithCard($number)->getStatusCode());
    }

    public function test_a_revoked_school_card_number_cannot_be_issued_again(): void
    {
        $number = $this->schoolNumber();
        $this->issueSchoolCard($number);
        (new StudentAccessService($this->db))->revoke($this->actor($this->vice), $this->student);
        $this->assertSame([['line' => 2, 'reason' => 'number_revoked']], $this->issueSchoolCard($number)['rejected']);
        $this->withSchoolCards();
        $this->assertSame(401, $this->signInWithCard($number)->getStatusCode());
    }

    public function test_school_card_issue_requires_the_roster_class_to_match_the_current_enrollment(): void
    {
        $result = (new StudentAccessService($this->db))->issueSchoolCards($this->actor($this->vice),
            [['line' => 9, 'number' => $this->schoolNumber(), 'dni' => $this->dni, 'name' => 'Moved', 'grade' => 'SEGUNDO', 'section' => 'A']]);
        $this->assertSame([['line' => 9, 'reason' => 'wrong_section']], $result['rejected']);
        $this->assertFalse($this->db->table('student_access_cards')->where('identity_id', $this->student)->exists());
    }

    public function test_school_card_stops_working_when_the_enrollment_ends(): void
    {
        $number = $this->schoolNumber();
        $this->issueSchoolCard($number);
        $this->migration->table('student_enrollments')->where('student_id', $this->student)->update(['state' => 'closed', 'effective_until' => '2026-06-30', 'operational_end_key' => $this->migration->raw('operational_start_key + 1')]);
        $this->withSchoolCards();
        $this->assertSame(401, $this->signInWithCard($number)->getStatusCode());
    }

    public function test_school_card_audit_never_records_the_card_number(): void
    {
        $dir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'eval-card-audit-'.bin2hex(random_bytes(4));
        mkdir($dir);
        putenv('EVAL_LOG_DIR='.$dir);
        try {
            $number = $this->schoolNumber();
            $this->issueSchoolCard($number, null, true);
            $this->assertFileDoesNotExist($dir.DIRECTORY_SEPARATOR.'audit-'.gmdate('Y-m-d').'.log', 'a dry run writes no audit');
            $this->issueSchoolCard($number);
            $this->withSchoolCards();
            $this->signInWithCard($number);
            $log = (string) file_get_contents($dir.DIRECTORY_SEPARATOR.'audit-'.gmdate('Y-m-d').'.log');
            $this->assertStringNotContainsString($number, $log);
            $this->assertStringNotContainsString($this->dni, $log);
            $issued = json_decode(explode(PHP_EOL, trim($log))[0], true);
            $this->assertSame((string) $this->db->table('student_access_cards')->where('identity_id', $this->student)->whereNull('revoked_at')->value('id'), $issued['card_id']);
        } finally {
            array_map('unlink', glob($dir.DIRECTORY_SEPARATOR.'*') ?: []);
            rmdir($dir);
            putenv('EVAL_LOG_DIR');
        }
    }

    public function test_only_vice_principals_issue_school_cards(): void
    {
        $this->expectException(AcademicCommandFailure::class);
        (new StudentAccessService($this->db))->issueSchoolCards($this->actor($this->teacher), [['line' => 2, 'number' => '1', 'dni' => $this->dni, 'name' => 'x', 'grade' => 'PRIMERO', 'section' => 'A']]);
    }

    public function test_resolver_can_be_swapped_for_another_qr_source(): void
    {
        $school = new class($this->student) implements StudentQrResolver
        {
            public function __construct(private string $id) {}

            public function source(): string
            {
                return 'school';
            }

            public function resolve(string $scanned): ?string
            {
                return $scanned === 'COLEGIO-QR-DEMO' ? $this->id : null;
            }
        };
        $this->app = new LocalSessionAuthentication($this->db, new Encrypter(random_bytes(32), 'AES-256-CBC'), 'https://eval.test', 5, 3, 60, new BcryptHasher(['rounds' => 4]),
            new StudentQuickLogin($this->db, new StudentQrResolvers([$school]), ['https://eval.test']));
        $this->cookie = null;
        $this->request('/auth/session');
        $this->assertSame(200, $this->request('/auth/qr-login', 'POST', ['code' => 'COLEGIO-QR-DEMO'])->getStatusCode());
        $this->assertSame($this->student, json_decode((string) $this->request('/protected')->getContent(), true)['id']);
    }
}
