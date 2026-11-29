<?php

declare(strict_types=1);

namespace Tests\Feature\Authentication;

use App\Domain\Academic\AcademicNameKey;
use App\Domain\Academic\AcademicWriteGuard;
use App\Infrastructure\Authentication\LocalSessionAuthentication;
use App\Infrastructure\Authentication\LocalSessionHandler;
use App\Infrastructure\Authentication\LoginLimits;
use App\Infrastructure\Persistence\Academic\AcademicLockSet;
use App\Infrastructure\Persistence\Academic\AcademicMutationResult;
use App\Infrastructure\Persistence\Academic\AcademicTransactionFailure;
use App\Infrastructure\Persistence\Academic\AcademicWriteTransaction;
use App\Infrastructure\Persistence\Academic\LifecycleEvent;
use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Connection;
use Illuminate\Database\QueryException;
use Illuminate\Encryption\Encrypter;
use Illuminate\Hashing\BcryptHasher;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

final class LocalSessionAuthenticationTest extends TestCase
{
    private Connection $db;

    private Connection $migration;

    private LocalSessionAuthentication $app;

    private Encrypter $encrypter;

    private int $actor;

    private string $login;

    private string $password;

    private ?string $cookie = null;

    private ?string $csrf = null;

    private string $ip;

    protected function setUp(): void
    {
        $this->db = DB::connection();
        $this->migration = DB::connection('migration');
        $this->assertSame('eval_auth_test', $this->db->getDatabaseName());
        $this->encrypter = new Encrypter(random_bytes(32), 'AES-256-CBC');
        // Explicit test-only settings; no institutional timeout/throttle policy is selected.
        $hasher = new BcryptHasher(['rounds' => 4]);
        $this->app = new LocalSessionAuthentication($this->db, $this->encrypter, 'https://eval.test', 5, 3, 60, $hasher);
        $this->actor = $this->migration->table('retained_identities')->insertGetId(['credential_status' => 'active']);
        $this->ip = '127.1.'.intdiv($this->actor % 65536, 256).'.'.($this->actor % 256);
        $this->login = 'fixture-'.bin2hex(random_bytes(8));
        $this->password = bin2hex(random_bytes(24));
        $this->migration->table('local_credentials')->insert(['id' => $this->actor, 'login' => $this->login, 'password' => $hasher->make($this->password)]);
        $this->migration->table('local_role_grants')->insert(['identity_id' => $this->actor, 'role' => 'teacher']);
    }

    private function request(string $path, string $method = 'GET', array $body = [], ?string $csrf = null, ?\Closure $next = null, ?string $ip = null): Response
    {
        $request = Request::create('https://eval.test'.$path, $method, [],
            $this->cookie === null ? [] : [LocalSessionAuthentication::COOKIE => $this->cookie], [],
            ['CONTENT_TYPE' => 'application/json', 'HTTP_ORIGIN' => 'https://eval.test', 'HTTP_X_CSRF_TOKEN' => $csrf ?? $this->csrf ?? '', 'REMOTE_ADDR' => $ip ?? $this->ip], json_encode($body));
        $response = $this->app->handle($request, $next ?? fn ($actor) => new JsonResponse(['id' => $actor->identityId, 'roles' => $actor->roles]));
        foreach ($response->headers->getCookies() as $cookie) {
            $this->cookie = $cookie->getValue();
        }
        $data = json_decode($response->getContent(), true);
        if (isset($data['csrf_token'])) {
            $this->csrf = $data['csrf_token'];
        }

        return $response;
    }

    private function authenticate(): Response
    {
        $this->assertSame(200, $this->request('/auth/session')->getStatusCode());
        $response = $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password]);
        $this->assertSame(200, $response->getStatusCode());

        return $response;
    }

    public function test_real_credentials_establish_rotated_local_session_and_server_role(): void
    {
        $this->assertSame(200, $this->request('/auth/session')->getStatusCode());
        $old = $this->cookie;
        $response = $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password, 'actor_id' => PHP_INT_MAX, 'role' => 'director_admin']);
        $this->assertSame(200, $response->getStatusCode());
        $this->assertNotSame($old, $this->cookie);
        $data = json_decode($this->request('/protected')->getContent(), true);
        $this->assertSame((string) $this->actor, $data['id']);
        $this->assertSame(['teacher'], $data['roles']);
    }

    public function test_invalid_credentials_do_not_authenticate(): void
    {
        $this->assertSame(200, $this->request('/auth/session')->getStatusCode());
        $this->assertSame(401, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => 'wrong'])->getStatusCode());
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
    }

    public function test_missing_csrf_rejects_login_and_protected_writes(): void
    {
        $this->assertSame(200, $this->request('/auth/session')->getStatusCode());
        $this->assertSame(419, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password], 'invalid')->getStatusCode());
        $this->authenticate();
        $this->assertSame(419, $this->request('/protected', 'POST', [], 'invalid')->getStatusCode());
    }

    public function test_logout_revokes_old_session_and_prevents_replay(): void
    {
        $this->authenticate();
        $old = $this->cookie;
        $this->assertSame(200, $this->request('/auth/logout', 'POST')->getStatusCode());
        $this->cookie = $old;
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
    }

    public function test_credential_deactivation_revokes_existing_session_without_deleting_identity(): void
    {
        $this->authenticate();
        $this->migration->table('retained_identities')->where('id', $this->actor)->update(['credential_status' => 'deactivated']);
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
        $this->assertTrue($this->db->table('retained_identities')->where('id', $this->actor)->exists());
    }

    public function test_cookie_and_payload_are_protected_and_response_is_not_cacheable(): void
    {
        $response = $this->authenticate();
        $cookie = $response->headers->getCookies()[0];
        $this->assertSame(LocalSessionAuthentication::COOKIE, $cookie->getName());
        $this->assertTrue($cookie->isSecure());
        $this->assertTrue($cookie->isHttpOnly());
        $this->assertSame('lax', $cookie->getSameSite());
        $this->assertNull($cookie->getDomain());
        $this->assertSame('/', $cookie->getPath());
        $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        $id = $this->encrypter->decryptString($this->cookie);
        $this->assertMatchesRegularExpression('/^[A-Za-z0-9]{40}$/', $id);
        $raw = $this->db->table('local_sessions')->where('id', $id)->value('payload');
        $this->assertStringNotContainsString('credential_revision', $raw);
        $this->assertStringNotContainsString($this->password, $raw);
    }

    public function test_tampered_cookie_and_client_actor_parameters_cannot_authenticate(): void
    {
        $this->authenticate();
        $this->cookie = 'tampered-'.$this->cookie;
        $this->assertSame(401, $this->request('/protected?actor_id='.$this->actor.'&role=director_admin')->getStatusCode());
        $this->cookie = (string) $this->actor;
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
    }

    public function test_expired_server_session_does_not_authenticate(): void
    {
        $this->authenticate();
        $id = $this->encrypter->decryptString($this->cookie);
        $this->migration->table('local_sessions')->where('id', $id)->update(['last_activity' => time() - 301]);
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
    }

    public function test_password_change_revokes_existing_session(): void
    {
        $this->authenticate();
        $this->migration->table('local_credentials')->where('id', $this->actor)->update(['password' => (new BcryptHasher(['rounds' => 4]))->make('different fixture password')]);
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
    }

    public function test_credential_removal_denies_login_and_existing_session_but_retains_identity(): void
    {
        $this->authenticate();
        $this->migration->table('local_credentials')->where('id', $this->actor)->update(['password' => null]);
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
        $this->request('/auth/session'); // Revocation rotates CSRF; refresh before testing credentials again.
        $this->assertSame(401, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password])->getStatusCode());
        $this->assertTrue($this->db->table('retained_identities')->where('id', $this->actor)->exists());
    }

    public function test_role_facts_are_reloaded_for_each_request(): void
    {
        $this->authenticate();
        $this->migration->table('local_role_grants')->where('identity_id', $this->actor)->delete();
        $this->migration->table('local_role_grants')->insert(['identity_id' => $this->actor, 'role' => 'student']);
        $data = json_decode($this->request('/protected')->getContent(), true);
        $this->assertSame(['student'], $data['roles']);
    }

    public function test_all_four_approved_role_facts_resolve_from_server_storage(): void
    {
        $this->authenticate();
        foreach (['director_admin', 'vice_principal', 'teacher', 'student'] as $role) {
            $this->migration->table('local_role_grants')->where('identity_id', $this->actor)->delete();
            $this->migration->table('local_role_grants')->insert(['identity_id' => $this->actor, 'role' => $role]);
            $this->assertSame([$role], json_decode($this->request('/protected')->getContent(), true)['roles']);
        }
    }

    /** A second account with its own password, for limits shared on one address. */
    private function otherAccount(): array
    {
        $id = $this->migration->table('retained_identities')->insertGetId(['credential_status' => 'active']);
        $login = 'fixture-'.bin2hex(random_bytes(8));
        $password = bin2hex(random_bytes(24));
        $this->migration->table('local_credentials')->insert(['id' => $id, 'login' => $login, 'password' => (new BcryptHasher(['rounds' => 4]))->make($password)]);
        $this->migration->table('local_role_grants')->insert(['identity_id' => $id, 'role' => 'student']);

        return [$login, $password];
    }

    public function test_a_student_who_mistypes_does_not_lock_others_on_the_same_address(): void
    {
        [$other,$otherPassword] = $this->otherAccount();
        $this->request('/auth/session');
        for ($i = 0; $i < 3; $i++) {
            $this->assertSame(401, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => 'wrong'])->getStatusCode());
        }
        $locked = $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password]);
        $this->assertSame(429, $locked->getStatusCode());
        $this->assertSame('{"error":"too_many_attempts"}', $locked->getContent());
        $wait = (int) $locked->headers->get('Retry-After');
        $this->assertGreaterThanOrEqual(1, $wait);
        $this->assertLessThanOrEqual(60, $wait);
        // Same address, another account: still able to sign in.
        $this->cookie = null;
        $this->csrf = null;
        $this->request('/auth/session');
        $this->assertSame(200, $this->request('/auth/login', 'POST', ['login' => $other, 'password' => $otherPassword])->getStatusCode());
    }

    public function test_successful_logins_do_not_count_and_clear_the_account(): void
    {
        $this->request('/auth/session');
        // A whole classroom signing in from one address never reaches the limit.
        for ($i = 0; $i < 8; $i++) {
            $this->assertSame(200, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password])->getStatusCode());
        }
        for ($i = 0; $i < 2; $i++) {
            $this->assertSame(401, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => 'wrong'])->getStatusCode());
        }
        $this->assertSame(200, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password])->getStatusCode());
        for ($i = 0; $i < 3; $i++) {
            $this->assertSame(401, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => 'wrong'])->getStatusCode());
        }
        $this->assertSame(429, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password])->getStatusCode());
    }

    public function test_one_device_spraying_accounts_is_limited_without_affecting_other_devices(): void
    {
        $this->app = new LocalSessionAuthentication($this->db, $this->encrypter, 'https://eval.test', 5, 3, 60, new BcryptHasher(['rounds' => 4]), deviceAttempts: 4, deviceWindow: 60);
        $this->request('/auth/session');
        for ($i = 0; $i < 4; $i++) {
            $this->assertSame(401, $this->request('/auth/login', 'POST', ['login' => 'nobody-'.bin2hex(random_bytes(4)), 'password' => 'x'])->getStatusCode());
        }
        $refused = $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password]);
        $this->assertSame(429, $refused->getStatusCode());
        $this->assertTrue($refused->headers->has('Retry-After'));
        $this->cookie = null;
        $this->csrf = null;
        $this->request('/auth/session', ip: '10.77.0.9');
        $this->assertSame(200, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password], ip: '10.77.0.9')->getStatusCode());
    }

    public function test_external_host_accepts_only_teacher_accounts(): void
    {
        [$student,$studentPassword] = $this->otherAccount();
        $this->app = new LocalSessionAuthentication($this->db, $this->encrypter, 'https://eval.test', 5, 3, 60, new BcryptHasher(['rounds' => 4]), requiredRole: 'teacher');
        $this->request('/auth/session');
        $refused = $this->request('/auth/login', 'POST', ['login' => $student, 'password' => $studentPassword]);
        $this->assertSame(401, $refused->getStatusCode());
        $this->assertSame('{"error":"invalid_credentials"}', $refused->getContent(), 'same answer as a wrong password');
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
        $this->assertSame(200, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password])->getStatusCode());
        $this->assertSame(['teacher'], json_decode($this->request('/protected')->getContent(), true)['roles']);
    }

    public function test_session_responses_report_the_channel_so_the_sign_in_screen_offers_only_working_methods(): void
    {
        $session = json_decode($this->request('/auth/session')->getContent(), true);
        $this->assertSame('school', $session['channel']);
        $this->assertFalse($session['authenticated']);
        $login = json_decode($this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password])->getContent(), true);
        $this->assertSame(['authenticated' => true, 'csrf_token' => $login['csrf_token'], 'channel' => 'school'], $login);
        $this->app = new LocalSessionAuthentication($this->db, $this->encrypter, 'https://eval.test', 5, 3, 60, new BcryptHasher(['rounds' => 4]), requiredRole: 'teacher');
        $this->cookie = null;
        $this->csrf = null;
        $external = json_decode($this->request('/auth/session')->getContent(), true);
        $this->assertSame('external', $external['channel']);
        $this->assertSame('external', json_decode($this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password])->getContent(), true)['channel']);
    }

    public function test_external_host_refuses_a_session_without_the_teacher_role(): void
    {
        [$student,$studentPassword] = $this->otherAccount();
        $this->request('/auth/session');
        $this->assertSame(200, $this->request('/auth/login', 'POST', ['login' => $student, 'password' => $studentPassword])->getStatusCode());
        $this->app = new LocalSessionAuthentication($this->db, $this->encrypter, 'https://eval.test', 5, 3, 60, new BcryptHasher(['rounds' => 4]), requiredRole: 'teacher');
        $refused = $this->request('/protected');
        $this->assertSame(403, $refused->getStatusCode());
        $this->assertSame('{"error":"teacher_role_required"}', $refused->getContent());
    }

    public function test_external_host_refuses_teachers_who_also_hold_another_role(): void
    {
        // Supervision and account commands re-read role grants, so a teacher who is also a vice
        // principal would bring those powers to the Internet: only single-role teachers sign in there.
        $this->migration->table('local_role_grants')->insert(['identity_id' => $this->actor, 'role' => 'vice_principal']);
        $this->app = new LocalSessionAuthentication($this->db, $this->encrypter, 'https://eval.test', 5, 3, 60, new BcryptHasher(['rounds' => 4]), requiredRole: 'teacher');
        $this->request('/auth/session');
        $refused = $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password]);
        $this->assertSame(401, $refused->getStatusCode());
        $this->assertSame('{"error":"invalid_credentials"}', $refused->getContent());
        // A session opened on the LAN does not carry the extra role outside either.
        $this->app = new LocalSessionAuthentication($this->db, $this->encrypter, 'https://eval.test', 5, 3, 60, new BcryptHasher(['rounds' => 4]));
        $this->cookie = null;
        $this->csrf = null;
        $this->request('/auth/session');
        $this->assertSame(200, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password])->getStatusCode());
        $this->app = new LocalSessionAuthentication($this->db, $this->encrypter, 'https://eval.test', 5, 3, 60, new BcryptHasher(['rounds' => 4]), requiredRole: 'teacher');
        $this->assertSame(403, $this->request('/protected')->getStatusCode());
    }

    public function test_attempts_are_reserved_before_the_password_is_checked(): void
    {
        // Concurrent guesses must not all pass the check before any of them is counted.
        $limits = new LoginLimits($this->db);
        $key = LoginLimits::key('login-account', 'race-'.bin2hex(random_bytes(6)));
        for ($i = 0; $i < 3; $i++) {
            $this->assertNull($limits->attempt($key, 3, 60));
        }
        $this->assertGreaterThanOrEqual(1, $limits->attempt($key, 3, 60));
        $limits->release($key);
        $this->assertNull($limits->attempt($key, 3, 60), 'a released attempt frees its place');
        $this->assertGreaterThanOrEqual(1, $limits->attempt($key, 3, 60));
    }

    public function test_configured_throttle_and_window_are_applied(): void
    {
        $this->request('/auth/session');
        for ($i = 0; $i < 3; $i++) {
            $this->assertSame(401, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => 'wrong'])->getStatusCode());
        }
        $this->assertSame(429, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password])->getStatusCode());
        $key = hash('sha256', 'login-account|'.$this->login);
        $this->migration->table('local_login_limits')->where('id', $key)->update(['window_started' => time() - 61]);
        $this->assertSame(200, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password])->getStatusCode());
    }

    public function test_cross_origin_and_insecure_requests_never_reach_protected_callback(): void
    {
        $this->authenticate();
        $calls = 0;
        foreach (['http://eval.test/protected', 'https://other.test/protected'] as $url) {
            $request = Request::create($url, 'GET', [], [LocalSessionAuthentication::COOKIE => $this->cookie]);
            $response = $this->app->handle($request, function () use (&$calls) {
                $calls++;

                return new JsonResponse([]);
            });
            $this->assertSame(403, $response->getStatusCode());
        }
        $request = Request::create('https://eval.test/protected', 'POST', [], [LocalSessionAuthentication::COOKIE => $this->cookie], [],
            ['HTTP_ORIGIN' => 'https://other.test', 'HTTP_X_CSRF_TOKEN' => $this->csrf]);
        $this->assertSame(403, $this->app->handle($request, function () use (&$calls) {
            $calls++;

            return new JsonResponse([]);
        })->getStatusCode());
        $this->assertSame(0, $calls);
    }

    public function test_stale_writer_cannot_restore_logged_out_session(): void
    {
        $this->authenticate();
        $id = $this->encrypter->decryptString($this->cookie);
        $stale = new LocalSessionHandler($this->db, 'local_sessions', 5);
        $payload = $stale->read($id);
        $this->assertSame(200, $this->request('/auth/logout', 'POST')->getStatusCode());
        try {
            $stale->write($id, $payload);
            $this->fail('Revoked session restored.');
        } catch (\RuntimeException $error) {
            $this->assertSame('Session was revoked or expired.', $error->getMessage());
        }
        $this->assertFalse($stale->usable($id));
    }

    public function test_runtime_cannot_write_credentials_roles_identities_or_schema(): void
    {
        foreach ([
            fn () => $this->db->table('local_credentials')->where('id', $this->actor)->update(['password' => 'forbidden']),
            fn () => $this->db->table('local_role_grants')->where('identity_id', $this->actor)->delete(),
            fn () => $this->db->table('retained_identities')->where('id', $this->actor)->delete(),
            fn () => $this->db->statement('ALTER TABLE local_sessions ADD COLUMN forbidden INT'),
        ] as $operation) {
            try {
                $operation();
                $this->fail('Forbidden runtime privilege accepted.');
            } catch (QueryException $error) {
                $this->assertContains((int) $error->errorInfo[1], [1142, 1143]);
            }
        }
    }

    public function test_credentials_and_role_facts_have_restrictive_retained_identity_foreign_keys(): void
    {
        foreach ([
            fn () => $this->migration->table('local_credentials')->insert(['id' => PHP_INT_MAX, 'login' => bin2hex(random_bytes(8)), 'password' => 'fixture']),
            fn () => $this->migration->table('local_role_grants')->insert(['identity_id' => PHP_INT_MAX, 'role' => 'teacher']),
        ] as $operation) {
            try {
                $operation();
                $this->fail('Missing retained identity accepted.');
            } catch (QueryException $error) {
                $this->assertSame(1452, (int) $error->errorInfo[1]);
            }
        }
    }

    public function test_explicit_secure_configuration_is_required(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        new LocalSessionAuthentication($this->db, $this->encrypter, 'http://eval.test', 5, 3, 60, new BcryptHasher);
    }

    public function test_session_persistence_failure_cannot_acknowledge_successful_login(): void
    {
        $this->request('/auth/session');
        $old = $this->cookie;
        $trigger = 'auth_test_failure_'.$this->actor;
        $this->migration->unprepared("CREATE TRIGGER $trigger BEFORE INSERT ON local_sessions FOR EACH ROW BEGIN IF NEW.revoked_at IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Injected test persistence failure'; END IF; END");
        try {
            $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password]);
            $this->fail('Persistence failure acknowledged as successful login.');
        } catch (QueryException $error) {
            $this->assertSame(1644, (int) $error->errorInfo[1]);
        } finally {
            $this->migration->unprepared("DROP TRIGGER $trigger");
        }
        $this->assertSame($old, $this->cookie);
        $this->assertFalse($this->db->getPdo()->inTransaction());
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
    }

    public function test_inactive_identity_cannot_establish_session(): void
    {
        $this->migration->table('retained_identities')->where('id', $this->actor)->update(['credential_status' => 'removed']);
        $this->request('/auth/session');
        $this->assertSame(401, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password])->getStatusCode());
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
    }

    public function test_malformed_credential_input_and_unapproved_auth_endpoints_fail_closed(): void
    {
        $this->request('/auth/session');
        $this->assertSame(400, $this->request('/auth/login', 'POST', ['login' => [$this->login], 'password' => $this->password])->getStatusCode());
        $this->assertSame(404, $this->request('/auth/register', 'POST')->getStatusCode());
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
    }

    private function protocolProbe(bool $revokeBeforeLocking): Response
    {
        $label = 'Authenticated fixture '.bin2hex(random_bytes(6));
        $grade = $this->migration->table('grades')->insertGetId(['name' => $label,
            'name_key' => AcademicNameKey::generate($label), 'is_active' => true]);

        return $this->request('/protocol-fixture', 'POST', [], null, function ($actor) use ($grade, $revokeBeforeLocking) {
            if ($revokeBeforeLocking) {
                $this->migration->table('local_role_grants')->where('identity_id', $this->actor)->delete();
            }
            (new AcademicWriteTransaction($this->db))->execute($actor->identityId,
                fn () => new AcademicLockSet(['grades' => [$grade]]),
                // Re-read authority while the common guard and retained identity are locked, not from request role snapshots.
                fn ($context) => $this->db->table('local_role_grants')->where('identity_id', $context->actorId)->where('role', 'director_admin')->exists(),
                function () use ($grade) {
                    $this->db->table('grades')->where('id', $grade)->update(['is_active' => false]);

                    return new AcademicMutationResult('fixture', [
                        new LifecycleEvent('grade', $grade, 'deactivated', 'active', 'inactive'),
                    ]);
                });

            return new JsonResponse(['verified' => true]);
        });
    }

    public function test_authenticated_permanent_identity_flows_through_u3_to_retained_ledger(): void
    {
        $this->migration->table('local_role_grants')->where('identity_id', $this->actor)->delete();
        $this->migration->table('local_role_grants')->insert(['identity_id' => $this->actor, 'role' => 'director_admin']);
        $this->authenticate();
        $before = (new AcademicWriteGuard($this->db))->getCurrentOrdinal();
        $this->assertSame(200, $this->protocolProbe(false)->getStatusCode());
        $this->assertSame($before + 1, (new AcademicWriteGuard($this->db))->getCurrentOrdinal());
        $this->assertSame($this->actor, (int) $this->db->table('academic_lifecycle_events')->where('actor_id', $this->actor)->value('actor_id'));
        $this->migration->table('retained_identities')->where('id', $this->actor)->update(['credential_status' => 'removed']);
        $this->assertSame(401, $this->request('/protected')->getStatusCode());
        $this->assertSame(1, $this->db->table('academic_lifecycle_events')->where('actor_id', $this->actor)->count());
    }

    public function test_role_revoked_after_authentication_is_denied_under_u3_locks(): void
    {
        $this->migration->table('local_role_grants')->where('identity_id', $this->actor)->delete();
        $this->migration->table('local_role_grants')->insert(['identity_id' => $this->actor, 'role' => 'director_admin']);
        $this->authenticate();
        $before = (new AcademicWriteGuard($this->db))->getCurrentOrdinal();
        try {
            $this->protocolProbe(true);
            $this->fail('Stale authenticated role authorized mutation.');
        } catch (AcademicTransactionFailure $error) {
            $this->assertSame('validation_denied', $error->category);
        }
        $this->assertSame($before, (new AcademicWriteGuard($this->db))->getCurrentOrdinal());
        $this->assertSame(0, $this->db->table('academic_lifecycle_events')->where('actor_id', $this->actor)->count());
    }

    public function test_bcrypt_suffix_truncation_cannot_authenticate_different_input(): void
    {
        $this->password = bin2hex(random_bytes(36));
        $this->migration->table('local_credentials')->where('id', $this->actor)->update([
            'password' => (new BcryptHasher(['rounds' => 4]))->make($this->password),
        ]);
        $this->request('/auth/session');
        $this->assertSame(401, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password.'suffix'])->getStatusCode());
        $this->assertSame(200, $this->request('/auth/login', 'POST', ['login' => $this->login, 'password' => $this->password])->getStatusCode());
    }
}
