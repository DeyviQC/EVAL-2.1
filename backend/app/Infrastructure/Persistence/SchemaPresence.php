<?php

declare(strict_types=1);

namespace App\Infrastructure\Persistence;

use Illuminate\Database\Connection;

/**
 * A4: the Dev and Production runtimes serve a fully migrated schema (checked by inspect.php and the
 * migration count), so they set EVAL_SCHEMA_COMPLETE=1 and no request asks information_schema.
 * Isolated per-unit test schemas (U2..U11, Auth) do not set it and keep the real check.
 */
final class SchemaPresence
{
    public static function has(Connection $db, string $table): bool
    {
        if (getenv('EVAL_SCHEMA_COMPLETE') === '1') {
            return true;
        }

        return $db->getSchemaBuilder()->hasTable($table);
    }
}
