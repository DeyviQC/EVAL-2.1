<?php

declare(strict_types=1);
use Illuminate\Database\Migrations\DatabaseMigrationRepository;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Filesystem\Filesystem;

/**
 * EVAL Migration Runner for All Database Migrations
 * Executes all 20 migrations in sequence using Illuminate Database Migrator.
 */
$stage = 'init';
try {
    require_once dirname(__DIR__).'/bootstrap.php';
    require_once __DIR__.'/config.php';

    if (! evalDevBinding(getenv())) {
        throw new RuntimeException('Invalid dev environment binding. Check EVAL_UNIT, host, port, user.');
    }
    if (getenv('EVAL_DB_ROLE') !== 'migration') {
        throw new RuntimeException('Migration execution requires EVAL_DB_ROLE=migration.');
    }

    $stage = 'connect';
    $capsule = require dirname(__DIR__).'/scripts/database.php';
    $db = $capsule->getConnection();

    $stage = 'repository';
    $repository = new DatabaseMigrationRepository($capsule->getDatabaseManager(), 'migrations');
    if (! $repository->repositoryExists()) {
        $repository->createRepository();
    }

    $stage = 'migrator';
    $migrator = new Migrator(
        $repository,
        $capsule->getDatabaseManager(),
        new Filesystem,
        $capsule->getEventDispatcher()
    );

    $migrationDir = dirname(__DIR__).'/database/migrations';
    $files = glob($migrationDir.'/*.php');
    sort($files);

    $stage = 'run';
    $migrator->run($files);

    $stage = 'student_access_grants';
    if ($db->getSchemaBuilder()->hasTable('student_access_cards')) {
        foreach (explode(';', (string) file_get_contents(dirname(__DIR__).'/scripts/student-access-runtime-grants.sql')) as $statement) {
            $statement = trim(preg_replace('/^--.*$/m', '', $statement));
            $name = getenv('EVAL_DB_NAME') ?: 'eval_dev';
            if (str_starts_with($statement, 'GRANT ')) {
                $db->unprepared(str_replace(['eval_dev.', "'eval_dev_runtime'"], [$name.'.', "'".$name."_runtime'"], $statement));
            }
        }
    }

    // Count tables and migrations
    $tables = $db->select('SHOW TABLES');
    $migrationRows = $db->table('migrations')->count();

    echo json_encode([
        'status' => 'OK',
        'tables_count' => count($tables),
        'migrations_count' => $migrationRows,
        'files_found' => count($files),
    ]).PHP_EOL;

} catch (Throwable $e) {
    fwrite(STDERR, "Migration failed at stage '$stage': ".$e->getMessage().PHP_EOL);
    exit(1);
}
