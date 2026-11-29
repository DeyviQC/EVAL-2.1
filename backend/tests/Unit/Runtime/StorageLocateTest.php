<?php

declare(strict_types=1);

namespace Tests\Unit\Runtime;

use App\Application\Academic\AcademicCommandFailure;
use App\Infrastructure\Persistence\Academic\LocalMaterialStorage;
use PHPUnit\Framework\TestCase;

final class StorageLocateTest extends TestCase
{
    private string $root;

    private LocalMaterialStorage $storage;

    private array $row;

    protected function setUp(): void
    {
        $this->root = sys_get_temp_dir().DIRECTORY_SEPARATOR.'eval-locate-'.bin2hex(random_bytes(6));
        $this->storage = new LocalMaterialStorage($this->root);
        $source = $this->root.DIRECTORY_SEPARATOR.'source.bin';
        file_put_contents($source, str_repeat('a', 4096));
        [$key, $lock] = $this->storage->finalize($source);
        $this->storage->release($key, $lock);
        $this->row = ['storage_key' => $key, 'bytes' => 4096, 'sha256' => hash('sha256', str_repeat('a', 4096))];
    }

    protected function tearDown(): void
    {
        foreach (glob($this->root.DIRECTORY_SEPARATOR.'*') ?: [] as $file) {
            @unlink($file);
        }
        @rmdir($this->root);
    }

    private function rejects(callable $call): void
    {
        try {
            $call();
            $this->fail('expected storage_unavailable');
        } catch (AcademicCommandFailure $e) {
            $this->assertSame('storage_unavailable', $e->category);
        }
    }

    public function test_locate_returns_the_path_of_an_intact_file(): void
    {
        $this->assertSame($this->storage->path($this->row['storage_key']), $this->storage->locate($this->row));
        $this->assertSame($this->storage->path($this->row['storage_key']), $this->storage->verify($this->row));
    }

    public function test_locate_rejects_missing_files_and_size_changes_without_hashing(): void
    {
        $this->rejects(fn () => $this->storage->locate(array_replace($this->row, ['storage_key' => str_repeat('0', 64)])));
        file_put_contents($this->storage->path($this->row['storage_key']), 'short');
        $this->rejects(fn () => $this->storage->locate($this->row));
    }

    public function test_same_size_corruption_is_left_to_the_full_verify(): void
    {
        file_put_contents($this->storage->path($this->row['storage_key']), str_repeat('b', 4096));
        $this->assertNotSame('', $this->storage->locate($this->row), 'download path does not hash');
        $this->rejects(fn () => $this->storage->verify($this->row));
    }
}
