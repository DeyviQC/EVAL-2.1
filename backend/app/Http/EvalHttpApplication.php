<?php

declare(strict_types=1);

namespace App\Http;

use App\Application\Accounts\StudentAccess\StudentQrResolvers;
use App\Http\Controllers\Academic\FoundationController;
use App\Infrastructure\Authentication\LocalSessionAuthentication;
use App\Infrastructure\Authentication\StudentQuickLogin;
use App\Infrastructure\Observability\EvalLog;
use App\Infrastructure\Persistence\Academic\LocalIdentityLabels;
use App\Infrastructure\Persistence\Academic\PersistedAcademicReferences;
use Illuminate\Config\Repository;
use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Database\Capsule\Manager;
use Illuminate\Encryption\Encrypter;
use Illuminate\Filesystem\Filesystem;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Bootstrap\BootProviders;
use Illuminate\Foundation\Bootstrap\RegisterFacades;
use Illuminate\Foundation\Http\Kernel;
use Illuminate\Foundation\PackageManifest;
use Illuminate\Hashing\BcryptHasher;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Application composition shared by the development upstream (dev-runtime/router.php) and the
 * production entry point (public/index.php). The caller validates its own transport (proxy key
 * or IIS) and must have loaded bootstrap.php with a database binding.
 */
final class EvalHttpApplication
{
    /** Sent on every response; HSTS is deliberately absent (self-signed LAN certificate). */
    public const SECURITY_HEADERS = [
        'X-Content-Type-Options' => 'nosniff',
        'Referrer-Policy' => 'no-referrer',
        // SAMEORIGIN, not DENY: the classroom presentation frames same-origin PDF materials.
        'X-Frame-Options' => 'SAMEORIGIN',
        'Permissions-Policy' => 'camera=(self), microphone=(), geolocation=()',
    ];

    /** Handles the captured request, sends the response and writes the access log line. */
    public static function run(Request $request, string $origin): void
    {
        $started = hrtime(true);
        $terminate = null;
        try {
            [$response, $terminate] = self::handle($request, $origin);
        } catch (Throwable $error) {
            $response = self::unavailable($error, 'composition_failed');
        }
        foreach (self::SECURITY_HEADERS as $name => $value) {
            $response->headers->set($name, $value);
        }
        if ($terminate === null) {
            $response->prepare($request);   // responses built outside the kernel (health, failures)
        }
        if (! headers_sent()) {
            header_remove('X-Powered-By');   // no PHP version on the wire
        }
        $response->send();
        if ($terminate !== null) {
            $terminate($response);
        }
        EvalLog::access($request->getMethod(), $request->getPathInfo(), $response->getStatusCode(),
            (hrtime(true) - $started) / 1e6, self::correlationOf($response));
    }

    /** JSON 503 with a logged correlation id; used for any unexpected failure. */
    public static function unavailable(?Throwable $error, string $category): JsonResponse
    {
        $id = EvalLog::newCorrelationId();
        EvalLog::error($id, $category, $error);

        return new JsonResponse(['error' => 'local_runtime_unavailable', 'correlation_id' => $id, 'automatic_retry' => false], 503,
            ['Cache-Control' => 'no-store, private']);
    }

    public static function environment(): string
    {
        $env = getenv('EVAL_APP_ENV') ?: 'production';

        return in_array($env, ['production', 'local', 'testing'], true) ? $env : 'production';
    }

    /** @return array{0: Response, 1: ?Closure} */
    private static function handle(Request $request, string $origin): array
    {
        // Teacher subdomain from the Internet: Cloudflare Access token and teacher routes only,
        // checked before anything else (including /health) answers.
        $gate = ExternalTeacherGate::fromEnvironment();
        $external = $gate->isExternal($request);
        if ($external) {
            if (($refusal = $gate->refuse($request)) !== null) {
                return [$refusal, null];
            }
            if (($address = ExternalTeacherGate::clientAddress($request)) !== null) {
                $request->server->set('REMOTE_ADDR', $address);   // cloudflared connects from loopback
            }
        }
        $db = Manager::connection();
        if ($request->getPathInfo() === '/health' && in_array($request->getMethod(), ['GET', 'HEAD'], true)) {
            return [HealthCheck::fromEnvironment(static function () use ($db): void {
                $db->select('SELECT 1');
            })->response(), null];
        }
        $sessionMinutes = (int) (getenv('EVAL_SESSION_MINUTES') ?: 30);
        $origins = array_values(array_filter(array_map('trim', explode(',', $origin))));
        $externalHosts = array_map('trim', explode(',', getenv('EVAL_EXTERNAL_HOSTS') ?: ''));
        $auth = new LocalSessionAuthentication($db,
            new Encrypter(base64_decode(getenv('EVAL_RUNTIME_KEY') ?: '', true) ?: '', 'AES-256-CBC'),
            $origin, $sessionMinutes, 5, 300, new BcryptHasher(['rounds' => 4]),
            // Student QR/PIN sign-in: only on school LAN origins (defaults to every runtime origin except the
            // EVAL_EXTERNAL_HOSTS teacher subdomain). Cloudflare requests are always refused.
            new StudentQuickLogin($db,
                StudentQrResolvers::fromConfiguration($db, getenv('EVAL_STUDENT_QR_SOURCES') ?: 'eval'),
                getenv('EVAL_STUDENT_LOGIN_ORIGINS') ? explode(',', getenv('EVAL_STUDENT_LOGIN_ORIGINS'))
                    : array_values(array_filter($origins, static fn ($o) => ! in_array(parse_url($o, PHP_URL_HOST), $externalHosts, true))), null,
                getenv('EVAL_STUDENT_PASSWORD_LOGIN') ?: 'until_card'),
            requiredRole: $external ? 'teacher' : null);
        // Retained local profiles support authorized history; no public U10/U11 writer is exposed.
        $compose = require dirname(__DIR__, 2).'/routes/academic.php';
        $handler = $compose($auth, new FoundationController($db,
            new PersistedAcademicReferences($db),
            new LocalIdentityLabels($db)));
        $app = new Application(dirname(__DIR__, 2));
        // Explicit providers only; do not auto-discover packages or write repository caches.
        $manifest = new PackageManifest(new Filesystem, dirname(__DIR__, 2), null);
        $manifest->manifest = [];
        $app->instance(PackageManifest::class, $manifest);
        $app->instance('config', new Repository(['app' => ['name' => 'EVAL', 'env' => self::environment(),
            'debug' => filter_var(getenv('EVAL_APP_DEBUG') ?: '0', FILTER_VALIDATE_BOOLEAN), 'providers' => []]]));
        $app->instance(ExceptionHandler::class, new class implements ExceptionHandler
        {
            private ?string $lastCorrelation = null;

            public function report(Throwable $e)
            {
                $this->lastCorrelation = EvalLog::newCorrelationId();
                EvalLog::error($this->lastCorrelation, 'unhandled_exception', $e);
            }

            public function shouldReport(Throwable $e)
            {
                return true;
            }

            public function render($request, Throwable $e)
            {
                $id = $this->lastCorrelation ?? EvalLog::newCorrelationId();
                $this->lastCorrelation = null;

                return new JsonResponse(['error' => 'local_runtime_unavailable', 'correlation_id' => $id, 'automatic_retry' => false], 503);
            }

            public function renderForConsole($output, Throwable $e)
            {
                $output->writeln('EVAL runtime unavailable');
            }
        });
        $router = $app->make('router');
        $router->any('/{path?}', static fn (Request $request) => $handler($request))->where('path', '.*');
        $kernel = new class($app, $router) extends Kernel
        {
            protected $bootstrappers = [RegisterFacades::class, BootProviders::class];
        };
        $response = $kernel->handle($request);

        return [$response, static function (Response $sent) use ($kernel, $request): void {
            $kernel->terminate($request, $sent);
        }];
    }

    private static function correlationOf(Response $response): ?string
    {
        if ($response->getStatusCode() < 500 || ! $response instanceof JsonResponse) {
            return null;
        }
        $body = json_decode((string) $response->getContent(), true);

        return is_array($body) && is_string($body['correlation_id'] ?? null) ? $body['correlation_id'] : null;
    }
}
