<?php

declare(strict_types=1);
use App\Infrastructure\Persistence\Academic\LocalMaterialStorage;
use App\Infrastructure\Persistence\Academic\StorageIntegrityAudit;

// Nightly storage audit (C4): full SHA-256 of every stored file against the database.
// Run with the runtime database environment (EVAL_DB_*, EVAL_MATERIAL_ROOT, EVAL_LOG_DIR), e.g. from
// the "EVAL Mantenimiento" scheduled task. Prints a JSON summary; exit 1 when any file mismatches.
$database = require __DIR__.'/database.php';
$root = getenv('EVAL_MATERIAL_ROOT');
if (! $root) {
    fwrite(STDERR, "EVAL_MATERIAL_ROOT is required\n");
    exit(2);
}
$storage = static fn (string $dir) => new LocalMaterialStorage($dir);
$result = (new StorageIntegrityAudit($database->getConnection(), $storage($root),
    $storage(dirname($root).DIRECTORY_SEPARATOR.'deliveries')))->run();
echo json_encode($result), PHP_EOL;
exit($result['mismatched'] > 0 ? 1 : 0);
