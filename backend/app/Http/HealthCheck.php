<?php
declare(strict_types=1);
namespace App\Http;

use App\Infrastructure\Observability\EvalLog;
use Closure;
use Symfony\Component\HttpFoundation\JsonResponse;
use Throwable;

/**
 * GET /health without a session: database (SELECT 1), writable materials/deliveries
 * storage and free disk space. The body only says ok/fail per check; no paths or versions.
 */
final class HealthCheck
{
    public const MIN_FREE_BYTES = 2 * 1024 * 1024 * 1024;

    /** @param Closure():void $database runs SELECT 1 and throws on failure */
    public function __construct(private readonly Closure $database, private readonly ?string $materialRoot,
        private readonly int $minFreeBytes = self::MIN_FREE_BYTES)
    {
    }

    public static function fromEnvironment(Closure $database): self
    {
        $min = getenv('EVAL_HEALTH_MIN_FREE_BYTES');
        return new self($database, getenv('EVAL_MATERIAL_ROOT') ?: null,
            $min !== false && ctype_digit($min) ? (int) $min : self::MIN_FREE_BYTES);
    }

    /** @return array{database:string,storage:string,disk:string} */
    public function run(): array
    {
        $checks = ['database' => 'fail', 'storage' => 'fail', 'disk' => 'fail'];
        try {
            ($this->database)();
            $checks['database'] = 'ok';
        } catch (Throwable $error) {
            EvalLog::error(EvalLog::newCorrelationId(), 'health_database', $error);
        }
        if ($this->materialRoot !== null) {
            $roots = [$this->materialRoot, dirname($this->materialRoot).DIRECTORY_SEPARATOR.'deliveries'];
            $checks['storage'] = $this->writable($roots) ? 'ok' : 'fail';
            $free = @disk_free_space($this->materialRoot);
            $checks['disk'] = $free !== false && $free >= $this->minFreeBytes ? 'ok' : 'fail';
        }
        if ($checks['storage'] !== 'ok' || $checks['disk'] !== 'ok') {
            EvalLog::error(EvalLog::newCorrelationId(), 'health_storage', null, ['checks' => $checks]);
        }
        return $checks;
    }

    public function response(): JsonResponse
    {
        $checks = $this->run();
        $ok = !in_array('fail', $checks, true);
        $response = new JsonResponse(['status' => $ok ? 'ok' : 'fail', 'checks' => $checks], $ok ? 200 : 503);
        $response->headers->set('Cache-Control', 'no-store');
        return $response;
    }

    private function writable(array $roots): bool
    {
        foreach ($roots as $root) {
            if (!is_dir($root)) {
                return false;
            }
            $probe = rtrim($root, '\\/').DIRECTORY_SEPARATOR.'.health-'.bin2hex(random_bytes(6));
            if (@file_put_contents($probe, 'ok') !== 2) {
                @unlink($probe);
                return false;
            }
            @unlink($probe);
        }
        return true;
    }
}
