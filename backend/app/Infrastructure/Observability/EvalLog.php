<?php

declare(strict_types=1);

namespace App\Infrastructure\Observability;

use Throwable;

/**
 * JSON-lines logs: one file per channel and day in EVAL_LOG_DIR ("error-YYYY-MM-DD.log",
 * "access-YYYY-MM-DD.log"), kept EVAL_LOG_RETENTION_DAYS days (30). Without a usable
 * directory every line goes to PHP's error_log(). Never logs request bodies, cookies,
 * headers or call arguments.
 */
final class EvalLog
{
    private const DEFAULT_RETENTION_DAYS = 30;

    public static function newCorrelationId(): string
    {
        return bin2hex(random_bytes(16));
    }

    public static function error(string $correlationId, string $category, ?Throwable $error = null, array $context = []): void
    {
        $record = ['level' => 'error', 'correlation_id' => $correlationId, 'category' => $category] + $context;
        if ($error !== null) {
            $record['exception'] = self::describe($error);
        }
        self::write('error', $record);
    }

    public static function access(string $method, string $path, int $status, float $milliseconds, ?string $correlationId = null): void
    {
        $record = ['method' => $method, 'path' => self::cleanPath($path), 'status' => $status, 'ms' => round($milliseconds, 1)];
        if ($correlationId !== null) {
            $record['correlation_id'] = $correlationId;
        }
        self::write('access', $record);
    }

    /** Security-relevant events ("audit-YYYY-MM-DD.log"), e.g. a student signing in with the school card. */
    public static function audit(string $event, array $context = []): void
    {
        self::write('audit', ['event' => $event] + $context);
    }

    /** Path without query string or fragment, limited in length. */
    public static function cleanPath(string $path): string
    {
        $path = explode('#', explode('?', $path, 2)[0], 2)[0];
        $path = preg_replace('/[^\x21-\x7E]/', '?', $path) ?? '';

        return substr($path, 0, 512);
    }

    /** Exception chain with class, message, file, line and a trace without arguments. */
    public static function describe(Throwable $error): array
    {
        $chain = [];
        for ($current = $error, $depth = 0; $current !== null && $depth < 5; $current = $current->getPrevious(), $depth++) {
            $trace = [];
            foreach (array_slice($current->getTrace(), 0, 25) as $frame) {
                $trace[] = (isset($frame['class']) ? $frame['class'].($frame['type'] ?? '::') : '').($frame['function'] ?? '?')
                    .(isset($frame['file']) ? ' '.$frame['file'].':'.($frame['line'] ?? 0) : '');
            }
            $chain[] = ['class' => $current::class, 'message' => substr($current->getMessage(), 0, 2000),
                'file' => $current->getFile(), 'line' => $current->getLine(), 'trace' => $trace];
        }

        return $chain;
    }

    private static function write(string $channel, array $record): void
    {
        $record = ['time' => gmdate('Y-m-d\TH:i:s\Z'), 'channel' => $channel] + $record;
        $line = json_encode($record, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR);
        if ($line === false) {
            $line = '{"channel":"'.$channel.'","level":"error","category":"log_encoding_failed"}';
        }
        $directory = getenv('EVAL_LOG_DIR') ?: '';
        if ($directory !== '' && is_dir($directory)) {
            $file = rtrim($directory, '\\/').DIRECTORY_SEPARATOR.$channel.'-'.gmdate('Y-m-d').'.log';
            $isNew = ! is_file($file);
            if (@file_put_contents($file, $line.PHP_EOL, FILE_APPEND | LOCK_EX) !== false) {
                if ($isNew) {
                    self::purge($directory, $channel);
                }

                return;
            }
        }
        error_log('EVAL '.$line);
    }

    private static function purge(string $directory, string $channel): void
    {
        $days = (int) (getenv('EVAL_LOG_RETENTION_DAYS') ?: self::DEFAULT_RETENTION_DAYS);
        if ($days < 1) {
            return;
        }
        $oldest = gmdate('Y-m-d', time() - $days * 86400);
        foreach (glob(rtrim($directory, '\\/').DIRECTORY_SEPARATOR.$channel.'-*.log') ?: [] as $file) {
            if (preg_match('/-(\d{4}-\d{2}-\d{2})\.log$/', $file, $match) && $match[1] < $oldest) {
                @unlink($file);
            }
        }
    }
}
