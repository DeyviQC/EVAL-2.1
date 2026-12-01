<?php

declare(strict_types=1);

namespace App\Infrastructure\Persistence\Academic;

use App\Infrastructure\Observability\EvalLog;
use Illuminate\Database\Connection;
use Throwable;

/**
 * Nightly full SHA-256 check of every stored file (C4). Downloads only check existence, link and
 * size; this audit finds silent corruption and writes one error line per discrepancy.
 */
final class StorageIntegrityAudit
{
    /** Table => which root holds its files. */
    private const SOURCES = ['course_materials' => 'materials', 'material_file_versions' => 'materials',
        'activity_attachments' => 'materials', 'delivery_versions' => 'deliveries'];

    public function __construct(private readonly Connection $db, private readonly LocalMaterialStorage $materials,
        private readonly LocalMaterialStorage $deliveries) {}

    /** @return array{checked:int,mismatched:int} */
    public function run(): array
    {
        $checked = 0;
        $mismatched = 0;
        foreach (self::SOURCES as $table => $root) {
            $storage = $root === 'materials' ? $this->materials : $this->deliveries;
            $rows = $this->db->table($table)->whereNotNull('storage_key')->orderBy('id')->get(['id', 'storage_key', 'bytes', 'sha256']);
            foreach ($rows as $row) {
                $checked++;
                try {
                    $storage->verify((array) $row);
                } catch (Throwable $error) {
                    $mismatched++;
                    EvalLog::error(EvalLog::newCorrelationId(), 'storage_integrity_mismatch', null, ['table' => $table, 'row_id' => (string) $row->id]);
                }
            }
        }

        return ['checked' => $checked, 'mismatched' => $mismatched];
    }
}
