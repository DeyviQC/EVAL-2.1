<?php

declare(strict_types=1);

namespace App\Infrastructure\Authentication;

use Closure;
use Illuminate\Auth\SessionGuard;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Cookie\CookieJar;
use Illuminate\Database\Connection;
use Illuminate\Encryption\Encrypter;
use Illuminate\Hashing\BcryptHasher;
use Illuminate\Session\EncryptedStore;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/** Request-scoped authentication adapter; no listener, registration or academic endpoint. */
final class LocalSessionAuthentication
{
    public const COOKIE = '__Host-eval_session';

    /** @var list<string> */
    private array $allowedOrigins;

    public function __construct(private Connection $db, private Encrypter $encrypter, private string $origin,
        private int $minutes, private int $loginAttempts, private int $loginWindow, private BcryptHasher $hasher,
        private ?StudentQuickLogin $studentLogin = null, private int $deviceAttempts = 30, private int $deviceWindow = 300,
        /** On the external teacher host: only accounts with this role sign in or use a session. */
        private ?string $requiredRole = null)
    {
        $origins = array_values(array_filter(array_map('trim', explode(',', $origin))));
        if (empty($origins)) {
            throw new \InvalidArgumentException('Explicit HTTPS origin and positive session/throttle settings required.');
        }
        foreach ($origins as $orig) {
            $parts = parse_url($orig);
            if (($parts['scheme'] ?? null) !== 'https' || empty($parts['host']) || isset($parts['user']) || isset($parts['pass'])
                || isset($parts['path']) || isset($parts['query']) || isset($parts['fragment'])
                || $minutes < 1 || $loginAttempts < 1 || $loginWindow < 1 || $deviceAttempts < 1 || $deviceWindow < 1) {
                throw new \InvalidArgumentException('Explicit HTTPS origin and positive session/throttle settings required.');
            }
        }
        $this->allowedOrigins = $origins;
    }

    public function handle(Request $request, Closure $next): Response
    {
        if (! in_array($request->getSchemeAndHttpHost(), $this->allowedOrigins, true)) {
            return $this->error('invalid_origin', 403);
        }
        $unsafe = ! in_array($request->getMethod(), ['GET', 'HEAD', 'OPTIONS'], true);
        if ($unsafe && ! in_array($request->headers->get('Origin'), $this->allowedOrigins, true)) {
            return $this->error('invalid_origin', 403);
        }
        $handler = new LocalSessionHandler($this->db, 'local_sessions', $this->minutes);
        $id = null;
        try {
            $cookie = $request->cookies->get(self::COOKIE);
            if (is_string($cookie)) {
                $candidate = $this->encrypter->decryptString($cookie);
                if (preg_match('/^[A-Za-z0-9]{40}$/', $candidate) && $handler->usable($candidate)) {
                    $id = $candidate;
                }
            }
        } catch (DecryptException) {
        } // Untrusted cookie has no authority.
        $session = new EncryptedStore(self::COOKIE, $handler, $this->encrypter, $id, 'json');
        $session->start();
        $provider = new LocalUserProvider($this->db, $this->hasher, 'local_credentials');
        $guard = new SessionGuard('eval_local', $provider, $session, $request, rehashOnLogin: false);
        $guard->setCookieJar(new CookieJar);
        $user = $guard->user();
        // A4: roles and credential revision are read once per request and reused for the dispatch.
        $actor = $user ? $provider->actor($user) : null;
        if ($session->has($guard->getName()) && (! $actor || ! hash_equals(
            (string) $session->get('credential_revision', ''), $actor->credentialRevision()))) {
            $guard->logoutCurrentDevice();
            $session->invalidate();
            $session->regenerateToken();
            $user = null;
            $actor = null;
        }
        if ($unsafe && (! is_string($token = $request->headers->get('X-CSRF-TOKEN')) || ! hash_equals($session->token(), $token))) {
            return $this->finish($session, $this->error('csrf_mismatch', 419));
        }
        $path = $request->getPathInfo();
        if ($path === '/auth/session' && $request->isMethod('GET')) {
            $response = new JsonResponse(['authenticated' => $user !== null, 'csrf_token' => $session->token(), 'channel' => $this->channel()]);
        } elseif ($path === '/auth/login' && $request->isMethod('POST')) {
            $response = $this->login($request, $guard, $session, $provider);
        } elseif ($this->studentLogin !== null && $this->studentLogin->handles($path)) {
            $response = $this->studentLogin->handle($request, $guard, $session, $provider);
        } elseif ($path === '/auth/logout' && $request->isMethod('POST')) {
            $guard->logoutCurrentDevice();
            $session->invalidate();
            $session->regenerateToken();
            $response = new JsonResponse(['authenticated' => false, 'csrf_token' => $session->token(), 'channel' => $this->channel()]);
        } elseif (str_starts_with($path, '/auth/')) {
            $response = $this->error('not_found', 404);
        } elseif ($actor && ! $this->rolesAllowed($actor->roles)) {
            $response = $this->error($this->requiredRole.'_role_required', 403);
        } else {
            $response = $actor ? $next($actor) : $this->error('unauthenticated', 401);
        }

        return $this->finish($session, $response);
    }

    private function login(Request $request, SessionGuard $guard, EncryptedStore $session, LocalUserProvider $provider): Response
    {
        // Only failures stay counted: per device (spraying many accounts) and per account (one student
        // mistyping), so one student's mistakes never lock out the rest of the classroom. Each attempt
        // is reserved before the password check, so parallel guesses cannot exceed the limits. The
        // address is the TCP peer (or the proxy-owned one); no forwarded IP header is trusted.
        $limits = new LoginLimits($this->db);
        $device = LoginLimits::key('login-device', $request->getClientIp() ?? 'unknown');
        if (($wait = $limits->attempt($device, $this->deviceAttempts, $this->deviceWindow)) !== null) {
            return $this->tooMany($wait);
        }
        try {
            $body = json_decode($request->getContent(), true, flags: JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return $this->error('invalid_request', 400);
        }
        if (! is_array($body) || ! is_string($body['login'] ?? null) || ! is_string($body['password'] ?? null)) {
            return $this->error('invalid_request', 400);
        }
        $account = LoginLimits::key('login-account', $body['login']);
        if (($wait = $limits->attempt($account, $this->loginAttempts, $this->loginWindow)) !== null) {
            $limits->release($device);   // refused before any guess: not a device failure

            return $this->tooMany($wait);
        }
        // Client actor IDs and roles never reach the credential provider. On the external teacher host
        // an account that is not a single-role teacher gets the same answer as a wrong password.
        $credentials = ['login' => $body['login'], 'password' => $body['password']];
        $user = $provider->retrieveByCredentials($credentials);
        if ($user === null || ! $provider->validateCredentials($user, $credentials) || ! $this->rolesAllowed($provider->actor($user)->roles)) {
            return $this->error('invalid_credentials', 401);
        }
        $guard->login($user, false);
        $limits->clear($account);
        $limits->release($device);
        if ($this->studentLogin !== null && $this->studentLogin->blocksPasswordLogin((string) $guard->user()->getAuthIdentifier())) {
            // Students with a printed card use QR or DNI+PIN; their old DNI=password credential no longer opens a session.
            $guard->logoutCurrentDevice();
            $session->invalidate();
            $session->regenerateToken();

            return $this->error('student_card_required', 403);
        }
        $session->put('credential_revision', CredentialRevision::current($this->db, (string) $guard->user()->getAuthIdentifier(), $guard->user()->getAuthPassword()));
        $session->regenerateToken();

        return new JsonResponse(['authenticated' => true, 'csrf_token' => $session->token(), 'channel' => $this->channel()]);
    }

    /** Where the request came from: the school network, or the external teacher host (password sign-in only). */
    private function channel(): string
    {
        return $this->requiredRole === null ? 'school' : 'external';
    }

    private function finish(EncryptedStore $session, Response $response): Response
    {
        // Persist before issuing an authentication response/cookie; failures propagate without acknowledgement.
        $session->save();
        $response->headers->setCookie(Cookie::create(self::COOKIE, $this->encrypter->encryptString($session->getId()),
            0, '/', null, true, true, false, Cookie::SAMESITE_LAX));
        // A6: authorized stored files (immutable content addressed by SHA-256) keep their private cache policy.
        if (! ($response->headers->has('ETag') && $response->headers->hasCacheControlDirective('immutable') && $response->headers->hasCacheControlDirective('private'))) {
            $response->headers->set('Cache-Control', 'no-store, private');
        }

        return $response;
    }

    private function error(string $category, int $status): Response
    {
        return new JsonResponse(['error' => $category], $status);
    }

    /**
     * On the external teacher host only accounts whose single role is the required one: supervision
     * and account commands re-read role grants, so any extra role would come along to the Internet.
     *
     * @param  list<string>  $roles
     */
    private function rolesAllowed(array $roles): bool
    {
        return $this->requiredRole === null || $roles === [$this->requiredRole];
    }

    private function tooMany(int $seconds): Response
    {
        $response = $this->error('too_many_attempts', 429);
        $response->headers->set('Retry-After', (string) max(1, $seconds));

        return $response;
    }
}
