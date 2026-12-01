<?php

declare(strict_types=1);

namespace Tests\Unit\Runtime;

use App\Infrastructure\Observability\EvalLog;
use PHPUnit\Framework\TestCase;
use RuntimeException;

final class EvalLogTest extends TestCase
{
    private string $dir;

    protected function setUp(): void
    {
        $this->dir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'eval-log-'.bin2hex(random_bytes(6));
        mkdir($this->dir);
        putenv('EVAL_LOG_DIR='.$this->dir);
        putenv('EVAL_LOG_RETENTION_DAYS');
    }

    protected function tearDown(): void
    {
        foreach (glob($this->dir.DIRECTORY_SEPARATOR.'*') ?: [] as $file) {
            unlink($file);
        }
        rmdir($this->dir);
        putenv('EVAL_LOG_DIR');
        putenv('EVAL_LOG_RETENTION_DAYS');
    }

    public function test_error_line_carries_correlation_id_and_full_exception_chain(): void
    {
        $cause = new RuntimeException('database down');
        EvalLog::error('abc123', 'database_unavailable', new RuntimeException('wrapper', 0, $cause));
        $lines = file($this->dir.DIRECTORY_SEPARATOR.'error-'.gmdate('Y-m-d').'.log', FILE_IGNORE_NEW_LINES);
        $this->assertCount(1, $lines);
        $record = json_decode($lines[0], true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame('abc123', $record['correlation_id']);
        $this->assertSame('database_unavailable', $record['category']);
        $this->assertSame(['wrapper', 'database down'], array_column($record['exception'], 'message'));
        $this->assertSame(RuntimeException::class, $record['exception'][0]['class']);
        $this->assertNotEmpty($record['exception'][0]['trace']);
    }

    public function test_trace_never_contains_call_arguments(): void
    {
        $secret = 'Sup3r-Secret-Value';
        try {
            (static function (string $password): void {
                throw new RuntimeException('login failed');
            })($secret);
        } catch (RuntimeException $error) {
            EvalLog::error('id', 'login', $error);
        }
        $this->assertStringNotContainsString($secret, file_get_contents($this->dir.DIRECTORY_SEPARATOR.'error-'.gmdate('Y-m-d').'.log'));
    }

    public function test_access_line_has_method_path_without_query_status_and_ms(): void
    {
        EvalLog::access('POST', '/auth/login?user=ana&password=x', 401, 12.345);
        $record = json_decode(file_get_contents($this->dir.DIRECTORY_SEPARATOR.'access-'.gmdate('Y-m-d').'.log'), true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame(['POST', '/auth/login', 401, 12.3], [$record['method'], $record['path'], $record['status'], $record['ms']]);
        $this->assertArrayNotHasKey('correlation_id', $record);
    }

    public function test_new_daily_file_purges_files_older_than_retention(): void
    {
        $old = $this->dir.DIRECTORY_SEPARATOR.'error-'.gmdate('Y-m-d', time() - 31 * 86400).'.log';
        $kept = $this->dir.DIRECTORY_SEPARATOR.'error-'.gmdate('Y-m-d', time() - 29 * 86400).'.log';
        file_put_contents($old, "{}\n");
        file_put_contents($kept, "{}\n");
        EvalLog::error('id', 'probe');
        $this->assertFileDoesNotExist($old);
        $this->assertFileExists($kept);
    }

    public function test_without_directory_falls_back_to_error_log(): void
    {
        putenv('EVAL_LOG_DIR='.$this->dir.DIRECTORY_SEPARATOR.'missing');
        $target = $this->dir.DIRECTORY_SEPARATOR.'php-error.log';
        $previous = ini_set('error_log', $target);
        try {
            EvalLog::error('fallback-id', 'probe');
        } finally {
            ini_set('error_log', (string) $previous);
        }
        $this->assertStringContainsString('fallback-id', (string) file_get_contents($target));
    }
}
