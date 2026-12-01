<?php

declare(strict_types=1);

namespace App\Http;

use App\Infrastructure\Authentication\AccessCertificateCache;
use App\Infrastructure\Authentication\AccessTokenVerifier;
use Closure;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * The teacher subdomain (EVAL_EXTERNAL_HOSTS) is reached from the Internet through Cloudflare.
 * There, every request needs a valid Cloudflare Access token, and only the teacher workflow
 * answers: anything else is 404, so director, vice-principal, catalog and student routes do not
 * exist from outside the school. Teacher-only login is enforced by LocalSessionAuthentication.
 */
final class ExternalTeacherGate
{
    /** Anonymous session routes the login screen needs. */
    private const PUBLIC_ROUTES = ['GET /auth/session', 'POST /auth/login', 'POST /auth/logout'];

    /** Teacher workflow (approved allowlist; /student-access stays on the school LAN). */
    private const TEACHER_PATHS = [
        '#^/account(/(bootstrap|role|overview|password))?$#D',
        '#^/academic/navigation$#D',
        '#^/academic/my-courses(/[1-9][0-9]*(/.*)?)?$#D',
        '#^/academic/my-course-classrooms$#D',
        '#^/academic/materials/[1-9][0-9]*(/.*)?$#D',
        '#^/academic/resource-weeks/(material|activity)/[1-9][0-9]*(/history)?$#D',
        '#^/education/.+$#D',
        '#^/notifications(/read)?$#D',
        '#^/supervision/.+$#D',
        '#^/reports/classroom$#D',
    ];

    /**
     * @param  list<string>  $hosts  lower-case host names, no port
     * @param  (Closure(string): bool)|null  $verify  null when Access is not configured: every request is refused
     */
    public function __construct(private array $hosts, private ?Closure $verify) {}

    public static function fromEnvironment(): self
    {
        $hosts = self::hostsFrom(getenv('EVAL_EXTERNAL_HOSTS') ?: '');
        $team = trim(getenv('EVAL_ACCESS_TEAM_DOMAIN') ?: '');
        $audience = trim(getenv('EVAL_ACCESS_AUD') ?: '');
        if ($hosts === [] || $team === '' || $audience === '') {
            return new self($hosts, null);
        }
        $directory = getenv('EVAL_LOG_DIR') ?: sys_get_temp_dir();
        $verifier = new AccessTokenVerifier($team, $audience, Closure::fromCallable(new AccessCertificateCache($team, $directory.DIRECTORY_SEPARATOR.'access-certs.json')));

        return new self($hosts, $verifier->verify(...));
    }

    /** @return list<string> */
    public static function hostsFrom(string $list): array
    {
        $hosts = [];
        foreach (explode(',', $list) as $entry) {
            $host = strtolower(trim(preg_replace('/:\d+$/', '', trim($entry)) ?? ''));
            if ($host !== '' && ! in_array($host, $hosts, true)) {
                $hosts[] = $host;
            }
        }

        return $hosts;
    }

    public function isExternal(Request $request): bool
    {
        return $this->hosts !== [] && in_array(strtolower($request->getHost()), $this->hosts, true);
    }

    /** A response that ends the request on the external host, or null to let it through. */
    public function refuse(Request $request): ?Response
    {
        $token = $request->headers->get('Cf-Access-Jwt-Assertion');
        if ($this->verify === null || ! is_string($token) || $token === '' || ! ($this->verify)($token)) {
            return new JsonResponse(['error' => 'access_required'], 403, ['Cache-Control' => 'no-store, private']);
        }

        return self::allows($request->getMethod(), $request->getPathInfo())
            ? null : new JsonResponse(['error' => 'not_found'], 404, ['Cache-Control' => 'no-store, private']);
    }

    /**
     * The visitor's address as Cloudflare saw it; read only after the Access token is valid and only
     * when the connection comes from cloudflared on this server (a loopback peer).
     */
    public static function clientAddress(Request $request): ?string
    {
        if (! in_array($request->server->get('REMOTE_ADDR'), ['127.0.0.1', '::1'], true)) {
            return null;
        }
        $value = $request->headers->get('Cf-Connecting-IP');

        return is_string($value) && filter_var($value, FILTER_VALIDATE_IP) !== false ? $value : null;
    }

    private static function allows(string $method, string $path): bool
    {
        if (str_starts_with($path, '/auth/')) {
            return in_array($method.' '.$path, self::PUBLIC_ROUTES, true);
        }
        foreach (self::TEACHER_PATHS as $pattern) {
            if (preg_match($pattern, $path) === 1) {
                return true;
            }
        }

        return false;
    }
}
