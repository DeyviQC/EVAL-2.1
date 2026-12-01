<?php

declare(strict_types=1);

namespace Tests\Unit\Runtime;

use App\Http\HealthCheck;
use PHPUnit\Framework\TestCase;
use RuntimeException;

final class HealthCheckTest extends TestCase
{
    private string $root;

    protected function setUp(): void
    {
        $this->root = sys_get_temp_dir().DIRECTORY_SEPARATOR.'eval-health-'.bin2hex(random_bytes(6));
        mkdir($this->root.DIRECTORY_SEPARATOR.'materials', 0777, true);
        mkdir($this->root.DIRECTORY_SEPARATOR.'deliveries');
        putenv('EVAL_LOG_DIR='.$this->root);
    }

    protected function tearDown(): void
    {
        foreach (['materials', 'deliveries'] as $dir) {
            @rmdir($this->root.DIRECTORY_SEPARATOR.$dir);
        }
        foreach (glob($this->root.DIRECTORY_SEPARATOR.'*.log') ?: [] as $file) {
            unlink($file);
        }
        putenv('EVAL_LOG_DIR');
        @rmdir($this->root);
    }

    public function test_healthy_server_answers200_with_only_ok_flags(): void
    {
        $response = (new HealthCheck(static function (): void {}, $this->root.DIRECTORY_SEPARATOR.'materials', 1))->response();
        $this->assertSame(200, $response->getStatusCode());
        $this->assertSame('{"status":"ok","checks":{"database":"ok","storage":"ok","disk":"ok"}}', $response->getContent());
        $this->assertSame('no-store, private', $response->headers->get('Cache-Control'));
        $this->assertSame([], array_diff(scandir($this->root.DIRECTORY_SEPARATOR.'materials'), ['.', '..']), 'probe file removed');
    }

    public function test_database_failure_answers503_without_details(): void
    {
        $response = (new HealthCheck(static function (): void {
            throw new RuntimeException('SQLSTATE secret host');
        }, $this->root.DIRECTORY_SEPARATOR.'materials', 1))->response();
        $this->assertSame(503, $response->getStatusCode());
        $this->assertSame('{"status":"fail","checks":{"database":"fail","storage":"ok","disk":"ok"}}', $response->getContent());
    }

    public function test_missing_deliveries_folder_fails_storage(): void
    {
        rmdir($this->root.DIRECTORY_SEPARATOR.'deliveries');
        $checks = (new HealthCheck(static function (): void {}, $this->root.DIRECTORY_SEPARATOR.'materials', 1))->run();
        $this->assertSame('fail', $checks['storage']);
    }

    public function test_less_free_space_than_the_minimum_fails_disk(): void
    {
        $checks = (new HealthCheck(static function (): void {}, $this->root.DIRECTORY_SEPARATOR.'materials', PHP_INT_MAX))->run();
        $this->assertSame(['database' => 'ok', 'storage' => 'ok', 'disk' => 'fail'], $checks);
    }

    public function test_default_minimum_is_two_gigabytes(): void
    {
        $this->assertSame(2147483648, HealthCheck::MIN_FREE_BYTES);
    }
}
