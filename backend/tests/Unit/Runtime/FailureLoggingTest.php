<?php

declare(strict_types=1);

namespace Tests\Unit\Runtime;

use App\Http\Controllers\Academic\FoundationController;
use App\Infrastructure\Persistence\Academic\AcademicTransactionFailure;
use PHPUnit\Framework\TestCase;
use RuntimeException;

final class FailureLoggingTest extends TestCase
{
    private string $dir;

    protected function setUp(): void
    {
        $this->dir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'eval-fail-'.bin2hex(random_bytes(6));
        mkdir($this->dir);
        putenv('EVAL_LOG_DIR='.$this->dir);
    }

    protected function tearDown(): void
    {
        foreach (glob($this->dir.DIRECTORY_SEPARATOR.'*') ?: [] as $file) {
            unlink($file);
        }
        rmdir($this->dir);
        putenv('EVAL_LOG_DIR');
    }

    private function lines(): array
    {
        $file = $this->dir.DIRECTORY_SEPARATOR.'error-'.gmdate('Y-m-d').'.log';

        return is_file($file) ? array_map(fn ($l) => json_decode($l, true), file($file, FILE_IGNORE_NEW_LINES)) : [];
    }

    public function test_unavailable_failure_logs_its_cause_with_the_response_correlation_id(): void
    {
        $response = FoundationController::failure(new AcademicTransactionFailure('storage_unavailable', 'cid-1', new RuntimeException('disk gone')));
        $this->assertSame(503, $response->getStatusCode());
        $this->assertSame('cid-1', json_decode($response->getContent(), true)['correlation_id']);
        [$line] = $this->lines();
        $this->assertSame(['cid-1', 'storage_unavailable', 'disk gone'], [$line['correlation_id'], $line['category'], $line['exception'][0]['message']]);
    }

    public function test_unavailable_failure_without_id_gets_one_in_both_places(): void
    {
        $response = FoundationController::failure(new AcademicTransactionFailure('retry_exhausted'));
        $id = json_decode($response->getContent(), true)['correlation_id'];
        $this->assertMatchesRegularExpression('/^[0-9a-f]{32}$/', $id);
        $this->assertSame($id, $this->lines()[0]['correlation_id']);
    }

    public function test_client_errors_are_not_logged(): void
    {
        $this->assertSame(409, FoundationController::failure(new AcademicTransactionFailure('integrity_conflict'))->getStatusCode());
        $this->assertSame([], $this->lines());
    }
}
